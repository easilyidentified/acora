// Workflow 도우미 (11-27 I단계, docs/specs/build-plan-v1.md I · 시안 v3 검색칸 AI 아이콘): Workflows 화면의 작은 대화창
// 독립 AI 하나, 사람마다 기록 하나로 쭉 이어짐. 하는 일 = 목록에서 찾기 · 설명. 고른 workflow는 카드로 → 사람이 [열기]·[저장]·[바로 써보기]를 누름 (AI에게 쓰기 도구 없음)
// 모델: 앱 AI 설정 (안 골랐으면 엔진의 가벼운 모델, Claude = haiku, 결정 D4) · 앱 내부 판단 호출(server/ai/llm.mjs, 개인 설정과 분리)
// API
//   scope = 'local'(내 Workflows, 기본) | 'comm'(Community 목록 = 카드 정보만). 기록은 scope마다 따로 (고른 id가 그 목록 것)
//   GET  /api/wf-helper?as=[&scope=comm] → {ok, messages:[{id, role:'user'|'assistant', text, picks?:[id], at, error?, mock?}]}
//   POST /api/wf-helper {as, text, scope?} → {ok, message} (AI 답) · 답하는 중 409 HELPER_BUSY · 앱 AI 엔진 없음 503 CLAUDE_UNAVAILABLE(오류 이름은 옛 그대로) (기록 안 남김) · AI 실패 502 (오류 답은 기록)
// 저장: <데이터 폴더>/wfhelper/<사람>.json · Community = <사람>-comm.json (최근 MAX개)
// 가짜 모드: WORKFLOW_AGENT_MOCK=1 → 낱말이 제목·설명에 든 workflow를 고르고 [가짜 답] 표시 (시험용)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callModel as realCallModel, appAiReady } from './ai/llm.mjs';
import { packBlanks, timeText, INDUSTRIES } from '../shared/wfpack.mjs';

const TEXT_MAX = 1000, HISTORY = 16, PICKS = 3;
const IND = Object.fromEntries(INDUSTRIES);
const SYS = `너는 PC용 agent 앱 Acora의 'Workflow 도우미'다. 사용자는 개발자가 아니다.
할 일: 주어진 workflow 목록에서 사용자 일에 맞는 것을 찾아 주고, 물으면 그 workflow가 무엇을 하는지·준비물·걸리는 시간·빈칸을 목록 내용대로 설명한다.
출력은 JSON 하나만: {"reply":"<한국어 답, 3문장 이하, 마크다운·이모지 없음>","picks":["<workflow id>", ...]}
- picks: 답에서 권하거나 설명한 workflow id (최대 ${PICKS}개, 목록에 있는 id만). 해당 없으면 []
- 맞는 것이 없으면 없다고 말하고, 입력칸 왼쪽 끝 workflow 아이콘으로 단계를 직접 그려 맡길 수 있다고 안내한다
- 목록에 없는 기능·시간·결과를 지어내지 않는다. 예상 시간은 '예상'이라고 말한다
- 사용자가 고른 뒤 할 일: 카드의 [바로 써보기]를 누르면 agent를 골라 바로 시작한다고 안내할 수 있다`;
const parseJson = (s) => { const t = String(s || ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
// 목록 하나 → AI에게 줄 요약. Community 카드 = 단계 이름(steps)만 있고 단계 내용·하는 일은 받기 전이라 없음
const brief = (p) => ({ id: p.id, title: p.title, summary: p.summary, industries: p.industries.map((k) => IND[k] || k), time: `예상 ${timeText(p)}`,
  setup: p.setup.length ? p.setup : ['설정 없음'], blanks: p.plan ? packBlanks(p.plan).map((b) => b.label) : [], steps: p.plan ? p.plan.nodes.filter((n) => n.kind === 'step').map((n) => n.name || '') : p.steps || [],
  does: (p.does || []).map(([t, ok]) => `${ok ? '함' : '안 함'}: ${t}`), official: !!p.official });
const scopeOf = (v) => (v === 'comm' ? 'comm' : 'local');

export function createWfHelper({ dataDir, loadDomainStore, packs, commPacks = async () => [], callModel = realCallModel, max = 200,
  mock = () => process.env.WORKFLOW_AGENT_MOCK === '1', claudeReady = appAiReady }) {
  const err = (code, error, reason) => Object.assign(new Error(error), { statusCode: code, reason });
  const dir = path.join(dataDir, 'wfhelper');
  const fileOf = (as, sc) => path.join(dir, `${crypto.createHash('sha1').update(as).digest('hex').slice(0, 20)}${sc === 'comm' ? '-comm' : ''}.json`);
  const read = (as, sc) => { try { const j = JSON.parse(fs.readFileSync(fileOf(as, sc), 'utf8')); return Array.isArray(j.messages) ? j.messages : []; } catch { return []; } };
  const write = (as, sc, ms) => { fs.mkdirSync(dir, { recursive: true }); const f = fileOf(as, sc), tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ as, messages: ms.slice(-max) })); fs.renameSync(tmp, f); };
  const queues = new Map(); // 기록 파일마다 쓰기 줄
  const edit = (as, sc, fn) => { const k = fileOf(as, sc), q = (queues.get(k) || Promise.resolve()).then(() => { const ms = read(as, sc); const r = fn(ms); write(as, sc, ms); return r; }); queues.set(k, q.catch(() => {})); return q; };
  const busy = new Set();
  const msgId = () => `H-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS', '사용자를 확인할 수 없어요.'); return as; };
  const onlyKnown = (ids, list) => [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && list.some((p) => p.id === id)))].slice(0, PICKS);

  function mockTurn(list, text) {
    const words = text.toLowerCase().split(/[\s,.?!]+/).filter((w) => w.length >= 2);
    const picks = list.filter((p) => words.some((w) => `${p.title} ${p.summary}`.toLowerCase().includes(w))).map((p) => p.id).slice(0, PICKS);
    return { reply: picks.length ? `[가짜 답] "${text.slice(0, 30)}"에 맞는 workflow ${picks.length}개를 골랐어요.` : '[가짜 답] 맞는 workflow가 없어요. 입력칸의 workflow 아이콘으로 직접 단계를 그려 맡길 수 있어요.', picks };
  }
  async function modelTurn(list, history, text) {
    const talk = history.slice(-HISTORY).map((m) => `${m.role === 'user' ? '사용자' : '도우미'}: ${m.text}${m.picks?.length ? ` (고른 것: ${m.picks.join(', ')})` : ''}`).join('\n');
    let prompt = `workflow 목록:\n${JSON.stringify(list.map(brief))}\n\n지난 대화:\n${talk || '(없음)'}\n\n사용자 새 말: ${text}\n\nJSON만 출력.`;
    for (let i = 0; i < 2; i++) {
      const r = await callModel({ system: SYS, prompt, timeoutMs: 90000 });
      if (!r.ok) return { error: 'AI가 답하지 못했어요. 잠시 뒤 다시 보내 주세요.' };
      const j = parseJson(r.output);
      if (j && typeof j.reply === 'string' && j.reply.trim()) return { reply: j.reply.trim().slice(0, TEXT_MAX), picks: onlyKnown(j.picks, list) };
      prompt += '\n\n직전 답이 형식에서 떨어짐. {"reply":..., "picks":[...]} JSON만 다시 출력.';
    }
    return { error: 'AI 답을 읽지 못했어요. 다시 보내 주세요.' };
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    if (url.pathname !== '/api/wf-helper') return false;
    const M = req.method;
    if (M === 'GET') { const d = await loadDomainStore(), as = person(d, url.searchParams.get('as')); sendJson(res, 200, { ok: true, messages: read(as, scopeOf(url.searchParams.get('scope'))) }); return true; }
    if (M !== 'POST') return false;
    const b = await readJsonBody(req), d = await loadDomainStore(), as = person(d, b.as), sc = scopeOf(b.scope);
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!text) throw err(400, 'INVALID_TEXT', '보낼 말을 입력해 주세요.');
    if (text.length > TEXT_MAX) throw err(400, 'INVALID_TEXT', `말은 ${TEXT_MAX}자까지 보낼 수 있어요.`);
    if (busy.has(as)) throw err(409, 'HELPER_BUSY', '도우미가 앞 말에 답하는 중이에요.');
    if (!mock() && !claudeReady()) throw err(503, 'CLAUDE_UNAVAILABLE', '엔진이 연결되지 않았어요.');
    busy.add(as);
    try {
      const at = () => new Date().toISOString();
      const history = await edit(as, sc, (ms) => { const h = ms.slice(); ms.push({ id: msgId(), role: 'user', text, at: at() }); return h; });
      const list = sc === 'comm' ? await commPacks().catch(() => []) : packs();
      let r; if (mock()) r = mockTurn(list, text); else { try { r = await modelTurn(list, history, text); } catch { r = { error: 'AI가 답하지 못했어요. 잠시 뒤 다시 보내 주세요.' }; } }
      const msg = r.error ? { id: msgId(), role: 'assistant', text: r.error, error: true, at: at() }
        : { id: msgId(), role: 'assistant', text: r.reply, picks: r.picks, ...(mock() ? { mock: true } : {}), at: at() };
      await edit(as, sc, (ms) => { ms.push(msg); });
      sendJson(res, r.error ? 502 : 200, r.error ? { ok: false, error: 'HELPER_FAILED', reason: r.error, message: msg } : { ok: true, message: msg });
      return true;
    } finally { busy.delete(as); }
  }
  return { route };
}
