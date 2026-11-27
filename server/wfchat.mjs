// Workflow마다 대화 기록 (말로 고치기): 사용자와 AI가 한 Workflow를 두고 여러 번 주고받음. AI 답마다 새 연결도 초안(draft)이 붙을 수 있고, 화면 '적용'으로 반영
// 규격: docs/specs/wf-chat.md. 저장: <dataDir>/wfchat/<workflowId>.json (도메인 저장소 밖, 최근 MAX개만)
// 권한: Workflow 주인만 (신원은 다른 모듈처럼 as). 검사는 '말로 만들기'와 같은 규칙 (shared/workflow.mjs + 내 agent만 + sample fetch만 + 트리거 필수)
// 가짜 모드: WORKFLOW_AGENT_MOCK=1일 때만 Claude를 부르지 않고 정해진 답 + 작은 초안 (시험용, 답에 [가짜 답] 표시)
// claude 실행 파일이 없으면(가짜 모드 아님) 503 CLAUDE_UNAVAILABLE, 기록에 아무것도 남기지 않음
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WF_TRIGGERS, FILE_FORMATS, WF_COMMAND_GUIDE } from '../shared/workflow.mjs';
import { checkFlow } from './workflows.mjs';
import { COND_OPS } from '../shared/flow.mjs';
import { callModel as realCallModel } from './ai/llm.mjs';
import { CLAUDE_BIN } from './agents/claude.mjs';

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const TEXT_MAX = 2000, HISTORY_FOR_MODEL = 20;

const SYS = `너는 협업툴 Acora의 'Automation'(n8n식 자동화)를 사용자와 대화하며 고치는 도우미다. 사용자는 개발자가 아니다.
출력은 JSON 하나만: {"reply":"<한국어 짧은 답, 3문장 이하>","flow":<새 연결도 또는 null>}. 설명·마크다운 금지.
연결도를 바꿀 필요가 없으면(질문·설명) flow는 null. 바꾸면 지금 연결도 전체를 고친 완성본을 flow에 넣는다 (일부만 넣지 않음).
연결도 형식: {"nodes":[...],"edges":[...]}  화살표: {"from":["<노드id>","<출력>"],"to":["<노드id>","<입력>"],"map":{...선택}}
노드 종류 (type, 설정 config, 입력 → 출력):
- trigger.manual: {} · 입력 없음 → out
- trigger.schedule: {"mode":"daily","at":"HH:MM"} 또는 {"mode":"every","hours":N} · 입력 없음 → out  (요일 지정은 없음: 요일이 필요하면 그렇다고 답하고 가까운 방법을 제안)
- fetch: {"mode":"sample","path":"<경로>"} · run → result  (mode "http"는 절대 쓰지 않는다)
- map: {"map":{"<칸>":"<식>"}} · in → out
- condition: {"left":"<식>","op":"${COND_OPS.join('|')}","right":<식>} · in → true / false
- agent: {"projectId":"<agent id>","prompt":"<지시 글>"} · in → out ({"text": 답}). 고른 agent에게 한 턴 맡김. 이 agent의 아티팩트는 읽을 수 있다(dashboard_list·dashboard_read). 기존 아티팩트를 이어 쓰거나 누적할 때는 prompt에 '아티팩트 「제목」을 dashboard_read로 읽고 그 내용·디자인을 그대로 살려 새 내용만 더한다'처럼 쓴다. 누적용 복사본 파일을 따로 만들거나 명령 실행으로 앱 데이터 폴더를 읽고 쓰지 않는다 (아티팩트가 원본, 사람이 패널에서 고친 것도 거기 있음)
- save.dashboard: {"projectId":"<agent id>","title":"<제목>"} · in → out. 그 agent의 아티팩트로 저장
- save.file: {"format":"${FILE_FORMATS.join('|')}","name":"<파일 이름>"} · in → out
- notify: {"message":"<알림 글, {{...}} 틀 가능>"} · in → out  (앱 안 알림)
${WF_COMMAND_GUIDE}
경로 문법: $ 다음에 .이름 · [숫자] · ['이름'] 만. 식: "$", "$.a.b", "{{노드id.칸}}", 글자 틀. 임의 코드 금지
규칙: 트리거 노드 하나 이상. 순환 금지. 노드 id는 영문·숫자·_·- 만. projectId는 주어진 agent 목록의 id만. 기존 노드 id는 되도록 유지.`;

const parseJson = (s) => { const t = String(s || ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };

export function createWfChat({ dataDir, loadDomainStore, blocks = null, callModel = realCallModel, max = +(process.env.WFCHAT_MAX || 200),
  mock = () => process.env.WORKFLOW_AGENT_MOCK === '1', claudeReady = () => fs.existsSync(CLAUDE_BIN) }) {
  const err = (code, error, reason) => Object.assign(new Error(error), { statusCode: code, reason });
  const dir = path.join(dataDir, 'wfchat');
  const fileOf = (id) => { if (!SAFE_ID.test(id)) throw err(400, 'INVALID_ID', 'Automation 주소가 올바르지 않아요.'); return path.join(dir, `${id}.json`); };
  const read = (id) => { try { const j = JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); return Array.isArray(j.messages) ? j.messages : []; } catch (e) { if (e.statusCode) throw e; return []; } };
  const write = (id, messages) => { const f = fileOf(id); fs.mkdirSync(dir, { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ workflowId: id, messages })); fs.renameSync(tmp, f); };
  const queues = new Map(); // Workflow마다 쓰기 줄 세우기
  const edit = (id, fn) => { const q = (queues.get(id) || Promise.resolve()).then(async () => { const ms = read(id); const r = await fn(ms); write(id, ms.slice(-max)); return r; }); queues.set(id, q.catch(() => {})); return q; };
  // 줄 안에서 Workflow를 다시 읽어 주인·존재 확인 뒤에만 씀 (모델 답을 기다리는 동안 지워졌으면 파일을 만들지 않음)
  const editLive = (id, as, fn) => edit(id, async (ms) => {
    const d = await loadDomainStore();
    let w; try { w = own(d, id, as); } catch (e) { if (e.statusCode === 404) throw err(404, 'WORKFLOW_NOT_FOUND', '답을 만드는 동안 Automation이 지워졌어요.'); throw e; }
    return fn(ms, d, w);
  });
  const busy = new Set(); // 답을 만드는 중인 Workflow (한 번에 하나)
  const msgId = () => `M-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  // 주인 확인 (server/workflows.mjs own과 같은 오류 코드)
  const own = (d, id, as) => {
    if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS', '사용자를 확인할 수 없어요.');
    const w = (d.workflows || []).find((x) => x.id === id); if (!w) throw err(404, 'WORKFLOW_NOT_FOUND', '이 Automation을 찾을 수 없어요.');
    if (w.owner !== as) throw err(403, 'NOT_OWNER', '내 Automation이 아니라서 볼 수 없어요.'); return w;
  };
  // 초안 검사: '말로 만들기'·앱 도구와 같은 함수 (server/workflows.mjs checkFlow, AI 규칙). 명령 단계는 들어갈 수 있으나 승인은 화면에서 따로 (초안은 승인을 안 바꿈)
  const checkDraft = (d, flow, owner) => checkFlow(d, flow, owner, { ai: true });

  // 가짜 답: 지금 연결도에 알림 노드 하나를 붙인 초안 (트리거가 없으면 수동 트리거 + 알림)
  function mockTurn(w, text) {
    const flow = w.flow || { nodes: [], edges: [] }, nodes = [...flow.nodes], edges = [...flow.edges];
    let trig = nodes.find((n) => WF_TRIGGERS.includes(n.type));
    if (!trig) { trig = { id: 'go', type: 'trigger.manual', config: {} }; while (nodes.some((n) => n.id === trig.id)) trig.id += '_'; nodes.push(trig); }
    let k = 1; while (nodes.some((n) => n.id === `note${k}`)) k++;
    nodes.push({ id: `note${k}`, type: 'notify', config: { message: text.slice(0, 200) } });
    edges.push({ from: [trig.id, 'out'], to: [`note${k}`, 'in'] });
    return { reply: `[가짜 답] "${text.slice(0, 40)}" 요청을 받았어요. 알림 노드 note${k}를 붙인 초안이에요.`, flow: { nodes, edges } };
  }

  async function modelTurn(d, w, history, text) {
    const projs = (d.agents || []).filter((a) => a.owner === w.owner).map((a) => ({ id: a.id, name: a.name, role: a.role || '' }));
    const talk = history.slice(-HISTORY_FOR_MODEL).map((m) => `${m.role === 'user' ? '사용자' : 'AI'}: ${m.text}${m.draft ? ' (연결도 초안 제시함)' : ''}`).join('\n');
    let prompt = `Automation 이름: ${w.name}\n지금 저장된 연결도:\n${JSON.stringify(w.flow)}\n\n내 agent:\n${JSON.stringify(projs)}\n`
      + (blocks?.sampleShape ? `\n예시 데이터 (fetch sample 모드로 읽음, 모양만 일부):\n${JSON.stringify(blocks.sampleShape())}\n` : '')
      + `\n지난 대화:\n${talk || '(없음)'}\n\n사용자 새 말: ${text}\n\nJSON만 출력.`;
    let reply = '', reason = '';
    for (let i = 0; i < 2; i++) { // 초안이 검사에서 떨어지면 이유를 붙여 1번 더
      const r = await callModel({ model: 'sonnet', system: SYS, prompt, timeoutMs: 180000 });
      if (!r.ok) return { error: 'AI가 답하지 못했어요. 잠시 뒤 다시 보내 주세요.' };
      const j = parseJson(r.output);
      if (!j || typeof j.reply !== 'string') { reason = 'JSON이 아님'; prompt += `\n\n직전 답이 형식에서 떨어짐: ${reason}\n{"reply":..., "flow":...} JSON만 다시 출력.`; continue; }
      reply = j.reply.trim().slice(0, TEXT_MAX);
      if (j.flow == null) return { reply };
      const v = checkDraft(d, j.flow, w.owner);
      if (v.ok) return { reply, draft: v.flow };
      reason = v.reason;
      prompt += `\n\n직전 flow가 검사에서 떨어짐: ${reason}\n고쳐서 JSON만 다시 출력.`;
    }
    if (!reply) return { error: 'AI 답을 읽지 못했어요. 다시 보내 주세요.' };
    return { reply, draftError: `초안이 검사를 통과하지 못했어요: ${reason}` };
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const m = url.pathname.match(/^\/api\/workflows\/([^/]+)\/chat$/);
    if (!m) return false;
    const M = req.method;
    if (!['GET', 'POST', 'DELETE'].includes(M)) return false;
    const id = m[1]; fileOf(id); // 안전한 id만 (400)
    const body = M === 'POST' ? await readJsonBody(req) : null;
    const as = body?.as ?? url.searchParams.get('as') ?? '';
    const d = await loadDomainStore();
    const w = own(d, id, as);

    if (M === 'GET') { sendJson(res, 200, { ok: true, messages: read(id) }); return true; }
    if (M === 'DELETE') {
      if (busy.has(id)) throw err(409, 'CHAT_BUSY', 'AI가 답하는 중이라 지금은 지울 수 없어요.');
      await edit(id, (ms) => { ms.length = 0; }); sendJson(res, 200, { ok: true }); return true;
    }
    // POST
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw err(400, 'INVALID_TEXT', '보낼 말을 입력해 주세요.');
    if (text.length > TEXT_MAX) throw err(400, 'INVALID_TEXT', `말은 ${TEXT_MAX}자까지 보낼 수 있어요.`);
    if (busy.has(id)) throw err(409, 'CHAT_BUSY', 'AI가 앞 말에 답하는 중이에요. 답이 온 뒤 보내 주세요.');
    if (!mock() && !claudeReady()) throw err(503, 'CLAUDE_UNAVAILABLE', 'Claude가 연결되지 않았어요.'); // 사용자 말도 저장 안 함
    busy.add(id);
    try {
      const baseAt = w.updatedAt || null; // 초안이 바탕으로 삼은 저장 시각 (화면: 그 뒤 저장했으면 적용 전 경고)
      const user = { id: msgId(), role: 'user', text, at: new Date().toISOString() };
      const history = await editLive(id, as, (ms) => { const h = ms.slice(); ms.push(user); return h; });
      let r;
      if (mock()) { const t = mockTurn(w, text), v = checkDraft(d, t.flow, w.owner); r = v.ok ? { reply: t.reply, draft: v.flow } : { reply: t.reply, draftError: `초안이 검사를 통과하지 못했어요: ${v.reason}` }; }
      else { try { r = await modelTurn(d, w, history, text); } catch { r = { error: 'AI가 답하지 못했어요. 잠시 뒤 다시 보내 주세요.' }; } }
      const msg = await editLive(id, as, (ms, d2, w2) => { // 답을 기다리는 동안 바뀐 agent 목록으로 초안 다시 검사
        if (r.draft) { const v = checkDraft(d2, r.draft, w2.owner); if (!v.ok) r = { reply: r.reply, draftError: `초안이 검사를 통과하지 못했어요: ${v.reason}` }; }
        const x = r.error ? { id: msgId(), role: 'assistant', text: r.error, error: true, at: new Date().toISOString() }
          : { id: msgId(), role: 'assistant', text: r.reply, ...(r.draft ? { draft: r.draft, baseAt } : {}), ...(r.draftError ? { draftError: r.draftError } : {}), ...(mock() ? { mock: true } : {}), at: new Date().toISOString() };
        ms.push(x); return x;
      });
      if (r.error) sendJson(res, 502, { ok: false, error: 'CHAT_FAILED', reason: r.error, message: msg });
      else sendJson(res, 200, { ok: true, message: msg });
      return true;
    } finally { busy.delete(id); }
  }

  // Workflow를 지울 때 대화 기록도 지움 (createWorkflows의 onDelete로 부름). 쓰기 줄 뒤에 세워 쓰던 것이 끝난 다음 지움
  const drop = (id) => {
    if (!SAFE_ID.test(id)) return Promise.resolve();
    const q = (queues.get(id) || Promise.resolve()).then(() => fs.rmSync(fileOf(id), { force: true }));
    queues.set(id, q.catch(() => {})); return q.catch(() => {});
  };
  return { route, drop };
}
