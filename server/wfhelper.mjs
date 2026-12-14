// Workflow 도우미 (11-27 I단계, docs/specs/build-plan-v1.md I · 시안 v3 검색칸 AI 아이콘): Workflows 화면의 작은 대화창
// 독립 AI 하나, 사람마다 기록 하나로 쭉 이어짐. 하는 일 = 목록에서 찾기 · 설명. 고른 workflow는 카드로 → 사람이 [열기]·[저장]·[바로 써보기]를 누름 (AI에게 쓰기 도구 없음)
// 모델: 앱 AI 설정 (안 골랐으면 엔진의 가벼운 모델, Claude = haiku, 결정 D4) · 앱 내부 판단 호출(server/ai/llm.mjs, 개인 설정과 분리)
// API
//   목록 = Workflows 목록 하나 (서버 카드 정보, server/wfcommunity.mjs items, v7 W0·W1)
//   GET  /api/wf-helper?as= → {ok, messages:[{id, role:'user'|'assistant', text, picks?:[id], at, error?, mock?}]}
//   POST /api/wf-helper {as, text} → {ok, message} (AI 답) · 답하는 중 409 HELPER_BUSY · 앱 AI 엔진 없음 503 CLAUDE_UNAVAILABLE(오류 이름은 옛 그대로) (기록 안 남김) · AI 실패 502 (오류 답은 기록)
// 저장: <데이터 폴더>/wfhelper/<사람>.json (최근 MAX개). 옛 Community 기록(<사람>-comm.json)은 읽지 않음
// 가짜 모드: WORKFLOW_AGENT_MOCK=1 → 낱말이 제목·설명에 든 workflow를 고르고 [가짜 답] 표시 (시험용)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { callModel as realCallModel, appAiReady } from './ai/llm.mjs';
import { timeText, types } from '../shared/wfpack.mjs';
import { t, tAi } from '../shared/i18n/index.mjs';

const TEXT_MAX = 1000, HISTORY = 16, PICKS = 3;
const TYPE_NAME = Object.fromEntries(types(tAi)); // AI에게 가는 목록 = 한국어 고정
const SYS = `너는 PC용 에이전트(agent) 앱 Acora의 '커뮤니티(Community) 도우미'다. 사용자는 개발자가 아니다.
할 일: 주어진 목록(workflow와 skill, kind로 구분)에서 사용자 일에 맞는 것을 찾아 주고, 물으면 그것이 무엇을 하는지·작업 유형·걸리는 시간·작성자를 목록 내용대로 설명한다.
워크플로(workflow) = 일하는 순서를 단계로 짠 것 (바로 실행). 스킬(skill) = AI에게 넣어 두는 능력 묶음 (설치하면 모든 대화에서 쓰임).
출력은 JSON 하나만: {"reply":"<한국어 답, 3문장 이하, 마크다운·이모지 없음>","picks":["<목록의 id>", ...]}
- picks: 답에서 권하거나 설명한 것의 id (최대 ${PICKS}개, 목록에 있는 id만). 해당 없으면 []
- 맞는 것이 없으면 없다고 말하고, 입력칸 왼쪽 끝 workflow 아이콘으로 단계를 직접 그려 맡길 수 있다고 안내한다
- 목록에 없는 기능·시간·결과를 지어내지 않는다. 예상 시간은 '예상'이라고 말한다
- 사용자가 고른 뒤 할 일: workflow는 카드의 [바로 써보기]를 누르면 agent를 골라 바로 시작하고, skill은 카드의 [설치]를 누르면 된다고 안내할 수 있다`;
const parseJson = (s) => { const t = String(s || ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
// 목록 하나 → AI에게 줄 요약 (카드 정보: 단계 내용·소개는 패널에서)
const brief = (p) => (p.kind === 'skill' ? { kind: 'skill', id: p.id, title: p.title, summary: p.summary, types: p.types.map((k) => TYPE_NAME[k]), repo: p.repo, stars: p.stars, likes: p.likes, installs: p.tries }
  : { kind: 'workflow', id: p.id, title: p.title, summary: p.summary, types: p.types.map((k) => TYPE_NAME[k]), time: `작성자 예상 ${timeText(p.time, tAi)}`, author: p.author, likes: p.likes, tries: p.tries });

export function createWfHelper({ dataDir, loadDomainStore, packs, callModel = realCallModel, max = 200,
  mock = () => process.env.WORKFLOW_AGENT_MOCK === '1', claudeReady = appAiReady }) {
  const err = (code, error, reason) => Object.assign(new Error(error), { statusCode: code, reason });
  const dir = path.join(dataDir, 'wfhelper');
  const fileOf = (as) => path.join(dir, `${crypto.createHash('sha1').update(as).digest('hex').slice(0, 20)}.json`);
  const read = (as) => { try { const j = JSON.parse(fs.readFileSync(fileOf(as), 'utf8')); return Array.isArray(j.messages) ? j.messages : []; } catch { return []; } };
  const write = (as, ms) => { fs.mkdirSync(dir, { recursive: true }); const f = fileOf(as), tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ as, messages: ms.slice(-max) })); fs.renameSync(tmp, f); };
  const queues = new Map(); // 기록 파일마다 쓰기 줄
  const edit = (as, fn) => { const k = fileOf(as), q = (queues.get(k) || Promise.resolve()).then(() => { const ms = read(as); const r = fn(ms); write(as, ms); return r; }); queues.set(k, q.catch(() => {})); return q; };
  const busy = new Set();
  const msgId = () => `H-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS', t('wfhelper.err.invalidAs')); return as; };
  const onlyKnown = (ids, list) => [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && list.some((p) => p.id === id)))].slice(0, PICKS);

  function mockTurn(list, text) {
    const words = text.toLowerCase().split(/[\s,.?!]+/).filter((w) => w.length >= 2);
    const picks = list.filter((p) => words.some((w) => `${p.title} ${p.summary}`.toLowerCase().includes(w))).map((p) => p.id).slice(0, PICKS);
    return { reply: picks.length ? `[가짜 답] "${text.slice(0, 30)}"에 맞는 것 ${picks.length}개를 골랐어요.` : '[가짜 답] 맞는 것이 없어요. 입력칸의 workflow 아이콘으로 직접 단계를 그려 맡길 수 있어요.', picks };
  }
  async function modelTurn(list, history, text) {
    const talk = history.slice(-HISTORY).map((m) => `${m.role === 'user' ? '사용자' : '도우미'}: ${m.text}${m.picks?.length ? ` (고른 것: ${m.picks.join(', ')})` : ''}`).join('\n');
    let prompt = `목록:\n${JSON.stringify(list.map(brief))}\n\n지난 대화:\n${talk || '(없음)'}\n\n사용자 새 말: ${text}\n\nJSON만 출력.`;
    for (let i = 0; i < 2; i++) {
      const r = await callModel({ system: SYS, prompt, timeoutMs: 90000 });
      if (!r.ok) return { error: t('wfhelper.err.aiNoAnswer') };
      const j = parseJson(r.output);
      if (j && typeof j.reply === 'string' && j.reply.trim()) return { reply: j.reply.trim().slice(0, TEXT_MAX), picks: onlyKnown(j.picks, list) };
      prompt += '\n\n직전 답이 형식에서 떨어짐. {"reply":..., "picks":[...]} JSON만 다시 출력.';
    }
    return { error: t('wfhelper.err.aiAnswerUnread') };
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    if (url.pathname !== '/api/wf-helper') return false;
    const M = req.method;
    if (M === 'GET') { const d = await loadDomainStore(), as = person(d, url.searchParams.get('as')); sendJson(res, 200, { ok: true, messages: read(as) }); return true; }
    if (M !== 'POST') return false;
    const b = await readJsonBody(req), d = await loadDomainStore(), as = person(d, b.as);
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!text) throw err(400, 'INVALID_TEXT', t('wfhelper.err.textEmpty'));
    if (text.length > TEXT_MAX) throw err(400, 'INVALID_TEXT', t('wfhelper.err.textTooLong', { TEXT_MAX }));
    if (busy.has(as)) throw err(409, 'HELPER_BUSY', t('wfhelper.err.helperBusy'));
    if (!mock() && !claudeReady()) throw err(503, 'CLAUDE_UNAVAILABLE', t('wfhelper.err.engineUnavailable'));
    busy.add(as);
    try {
      const at = () => new Date().toISOString();
      const history = await edit(as, (ms) => { const h = ms.slice(); ms.push({ id: msgId(), role: 'user', text, at: at() }); return h; });
      const list = await packs().catch(() => []);
      let r; if (mock()) r = mockTurn(list, text); else { try { r = await modelTurn(list, history, text); } catch { r = { error: t('wfhelper.err.aiNoAnswer') }; } }
      const msg = r.error ? { id: msgId(), role: 'assistant', text: r.error, error: true, at: at() }
        : { id: msgId(), role: 'assistant', text: r.reply, picks: r.picks, ...(mock() ? { mock: true } : {}), at: at() };
      await edit(as, (ms) => { ms.push(msg); });
      sendJson(res, r.error ? 502 : 200, r.error ? { ok: false, error: 'HELPER_FAILED', reason: r.error, message: msg } : { ok: true, message: msg });
      return true;
    } finally { busy.delete(as); }
  }
  return { route };
}
