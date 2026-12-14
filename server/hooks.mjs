// 훅 신호 연결 (노드 v2 N5, docs/specs/hook-start-v0.md): 노션 → Supabase Edge Function(notion-hook) → 표 hook_signals → 이 PC가 읽어 Automation 실행
// - 신원 = 이 PC의 Community 기기 신원(익명 세션, 로그인 필요 없음). 받는 주소 = 사람마다 열쇠 하나 (hook_links.token, 주소에 들어감 = 비밀)
// - 읽기 = 20초마다 내 신호 행 읽기 → automations.receive → 행 지움 (실시간 연결 대신: 노션도 1분 안팎으로 모아 보냄)
//   앱이 켜지기 전에 쌓인 행 = 밀린 신호(late) · 켜진 뒤 온 행 = 바로 실행. 같은 신호 두 번 = receive가 한 번만
//   읽는 때 = 훅 Automation(켜짐)이 있고 받는 주소를 만든 사람만 (괜히 서버를 부르지 않음)
// API (사람만 = humanOnly)
//   GET  /api/hooks/link?as= → {ok, url|null}  (만든 받는 주소. 노션 연결 앱 Webhooks에 붙임)
//   POST /api/hooks/link {as, reset?} → {ok, url}  (없으면 만듦 · reset = 옛 주소 지우고 새로: 주소가 새었거나 노션 구독을 다시 만들 때)
//   시험 전용 (ACORA_TEST_HOOKS=1): POST /api/hooks/_poll → {ok, got}
import { humanOnly } from './uisecret.mjs';
import { cleanHook } from '../shared/plan.mjs';

const TEST_HOOKS = process.env.ACORA_TEST_HOOKS === '1' || process.env.WORKFLOW_TEST_HOOKS === '1';
const POLL_MS = 20000, PAGE = 50;
const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });

export function createHooks({ loadDomainStore, mutateDomain, automations, remote, now = () => Date.now() }) {
  const startedAt = new Date(now()).toISOString();
  const person = (d, as) => { if (!(d.people || []).some((p) => p.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const urlOf = (token) => `${remote.base}/functions/v1/notion-hook?k=${token}`;
  async function linkOf(as, { make = false, reset = false } = {}) {
    if (!remote.on) throw err(503, 'COMMUNITY_OFF');
    const s = await remote.sess(as);
    if (reset) await remote.sb(`/rest/v1/hook_links?user_id=eq.${s.user.id}`, { method: 'DELETE', token: s.access_token, prefer: 'return=minimal' });
    let row = (await remote.sb(`/rest/v1/hook_links?select=token&user_id=eq.${s.user.id}`, { token: s.access_token }))?.[0];
    if (!row && make) row = (await remote.sb('/rest/v1/hook_links?select=token', { method: 'POST', token: s.access_token, prefer: 'return=representation', body: {} }))?.[0];
    if (row && make) await mutateDomain((d) => { d.hookLinked = [...new Set([...(d.hookLinked || []), as])]; });
    return row ? urlOf(row.token) : null;
  }
  // 한 번 읽기: 신호가 올 수 있는 사람(받는 주소 있음 + 켜진 훅 Automation)마다
  async function poll() {
    if (!remote.on) return 0;
    const d = await loadDomainStore();
    const who = (d.hookLinked || []).filter((as) => (d.automations || []).some((a) => a.owner === as && a.enabled && a.plan.nodes.some((n) => n.kind === 'start' && cleanHook(n.hook))));
    let got = 0;
    for (const as of who) {
      const s = await remote.sess(as);
      const rows = await remote.sb(`/rest/v1/hook_signals?select=id,signal,created_at&user_id=eq.${s.user.id}&order=id.asc&limit=${PAGE}`, { token: s.access_token }) || [];
      for (const r of rows) {
        await automations.receive(r.signal, { late: r.created_at < startedAt }).catch((e) => console.error('[hooks] receive', e.message)); // 틀린 신호도 지움 (다시 읽어도 같음)
        await remote.sb(`/rest/v1/hook_signals?id=eq.${r.id}`, { method: 'DELETE', token: s.access_token, prefer: 'return=minimal' });
        got++;
      }
    }
    return got;
  }
  const timer = setInterval(() => poll().catch((e) => console.error('[hooks] poll', e.message)), POLL_MS);
  timer.unref?.();

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (p === '/api/hooks/link' && M === 'GET') { const as = person(await loadDomainStore(), url.searchParams.get('as') || ''); sendJson(res, 200, { ok: true, url: (await loadDomainStore()).hookLinked?.includes(as) ? await linkOf(as) : null }); return true; }
    if (p === '/api/hooks/link' && M === 'POST') { humanOnly(req); const b = await readJsonBody(req), as = person(await loadDomainStore(), b.as); sendJson(res, 200, { ok: true, url: await linkOf(as, { make: true, reset: !!b.reset }) }); return true; }
    if (p === '/api/hooks/_poll' && M === 'POST' && TEST_HOOKS) { sendJson(res, 200, { ok: true, got: await poll() }); return true; }
    return false;
  }
  return { route, poll };
}
