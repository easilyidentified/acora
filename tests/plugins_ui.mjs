// 플러그인 화면 시험 (CDP, headless Edge). tests/run.mjs가 띄운 시험 서버(CLAUDE_BIN = 없는 경로) + 시험 창
//   화면만 띄움: localStorage 'acora.test'='1' + 주소 ?pluginstest (src/main.jsx). 사이드바 연결은 다른 갈래
//   U1은 진짜 시험 서버 (Claude Code 없음 → 칸마다 한 줄 오류, claude.ai 커넥터 줄은 보임)
//   U2~ 는 창 안 fetch를 가짜로 바꿔(/api/plugins* 만, Page.addScriptToEvaluateOnNewDocument) 목록·바꾸기 흐름을 봄. 끝나면 가짜를 지움
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… node tests/plugins_ui.mjs
// U1 CLI 없음: 칸 오류 한 줄 · claude.ai 커넥터 줄
// U2 목록: 플러그인(켜짐·꺼짐·claude.ai 동기화는 스위치 없음)·MCP(상태)·스킬·마켓
// U3 거르기: [커넥터(MCP)]·[스킬·플러그인] · 찾기
// U4 켜기: 스위치 → plugin-enable (화면 비밀값 머리) → 켜짐으로 다시 그림
// U5 마켓 추가: [추가 ▾] → GitHub 마켓 추가 → 입력 → 다음 → 확인 창(설정 바뀜 경고, 보내기 전 요청 없음) → 추가 → 목록
// U6 잘못된 입력 → 확인 창에 한 줄 오류 · U7 플러그인 설치 목록 → 확인 → 설치 · U8 … → 제거 → 확인 → plugin-uninstall · U9 claude.ai 커넥터 열기 = 바깥 주소
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, UI_SECRET = process.env.UI_SECRET || '';
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 10000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2000); };
const S = (sel) => JSON.stringify(sel);
const click = (sel) => ev(`(() => { const e = document.querySelector(${S(sel)}); if (!e) return false; e.click(); return true; })()`);
const has = (sel) => ev(`!!document.querySelector(${S(sel)})`);
const text = (sel) => ev(`(() => { const e = document.querySelector(${S(sel)}); return e ? e.textContent : null; })()`);
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${S(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${S(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const calls = () => ev('JSON.stringify(window.__pg?.calls || [])').then((s) => JSON.parse(s || '[]'));
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const URL_ = `${BASE}/?pluginstest=1`;

// U1 진짜 시험 서버 (Claude Code 없음)
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${S(UI_SECRET)}); true`);
await go(URL_);
await until(`!!document.querySelector('[data-plugins-page] [data-pg-section="plugins"] [data-pg-sec-err]')`, 30000); // mcp list 등 실패까지
const errLine = await text('[data-pg-section="plugins"] [data-pg-sec-err]');
r.U1_CLI없음_한줄오류 = !!errLine && !/\n/.test(errLine) && errLine.length < 120 && await has('[data-claudeai-connectors]') && await has('[data-pg-section="mcp"] [data-pg-sec-err]');
if (!r.U1_CLI없음_한줄오류) console.log({ errLine });

// 가짜 /api/plugins* (창 안 fetch 바꿈, 이 주소에서만)
const MOCK = `(() => {
  if (!location.search.includes('pluginstest')) return;
  const S = {
    plugins: [
      { id: 'alpha@acme', name: 'alpha', marketplace: 'acme', version: '1.0.0', scope: 'user', enabled: true, synced: false, mcpServers: ['alpha'], skills: ['write'], description: 'Alpha tools' },
      { id: 'beta@acme', name: 'beta', marketplace: 'acme', version: '0.2.0', scope: 'user', enabled: false, synced: false, mcpServers: [], skills: [], description: 'Beta helper' },
      { id: 'gamma@synced', name: 'gamma', marketplace: 'synced', version: '1.0.0', scope: 'synced', enabled: true, synced: true, mcpServers: [], skills: [] },
    ],
    marketplaces: [{ name: 'acme', source: 'github', target: 'acme/plugins' }],
    mcp: [
      { name: 'docs', target: 'https://docs.example.com/mcp', transport: 'http', source: 'config', status: 'ok', statusText: '✔ Connected', removable: true },
      { name: 'claude.ai Gmail', target: 'https://gmailmcp.googleapis.com/mcp/v1', transport: 'claudeai', source: 'claudeai', status: 'ok', statusText: '✔ Connected', removable: false },
    ],
    skills: [{ name: 'my-skill', description: '내 스킬', source: 'personal' }],
  };
  window.__pg = { calls: [], opened: [] };
  window.open = (u) => { window.__pg.opened.push(String(u)); return null; };
  const real = window.fetch.bind(window);
  const J = (status, o) => Promise.resolve(new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } }));
  window.fetch = (url, opt = {}) => {
    const u = new URL(String(url), location.href);
    if (!u.pathname.startsWith('/api/plugins')) return real(url, opt);
    if (u.pathname === '/api/plugins') return J(200, { ok: true, plugins: { items: S.plugins }, marketplaces: { items: S.marketplaces }, mcp: { items: S.mcp }, skills: { items: S.skills }, busy: 0 });
    if (u.pathname === '/api/plugins/available') return J(200, { ok: true, items: [{ id: 'delta@acme', name: 'delta', description: 'Delta tools', marketplace: 'acme', installCount: 5 }] });
    if (u.pathname !== '/api/plugins/action') return J(404, { ok: false, error: 'NOT_FOUND' });
    const b = JSON.parse(opt.body || '{}'), h = opt.headers || {};
    window.__pg.calls.push({ b, ui: h['X-Acora-UI'] || '' });
    const p = S.plugins.find((x) => x.id === b.id);
    if (b.action === 'plugin-enable' || b.action === 'plugin-disable') p.enabled = b.action === 'plugin-enable';
    else if (b.action === 'plugin-uninstall') S.plugins = S.plugins.filter((x) => x.id !== b.id);
    else if (b.action === 'plugin-install') S.plugins.push({ id: b.id, name: b.id.split('@')[0], marketplace: b.id.split('@')[1], version: '1.0.0', scope: 'user', enabled: true, mcpServers: [], skills: [] });
    else if (b.action === 'marketplace-add') {
      if (!/^[A-Za-z0-9-]+\\/[A-Za-z0-9._-]+$/.test(b.source)) return J(400, { ok: false, error: 'INVALID_SOURCE', reason: 'owner/repo 또는 https 주소여야 해요.' });
      S.marketplaces.push({ name: b.source.split('/')[1], source: 'github', target: b.source });
    }
    return J(200, { ok: true });
  };
})();`;
const script = (await call('Page.addScriptToEvaluateOnNewDocument', { source: MOCK })).result?.identifier;
try {
  await go(URL_);
  await until(`!!document.querySelector('[data-plugin-row="alpha@acme"]')`);

  // U2 목록
  r.U2_목록 = await ev(`(() => {
    const q = (s) => document.querySelector(s);
    return q('[data-plugin-row="alpha@acme"]').dataset.enabled === 'true' && q('[data-plugin-row="beta@acme"]').dataset.enabled === 'false'
      && q('[data-plugin-toggle="alpha@acme"]').getAttribute('aria-checked') === 'true' && !q('[data-plugin-toggle="gamma@synced"]') && !!q('[data-plugin-row="gamma@synced"]')
      && !!q('[data-mcp-row="docs"] .pg-st-ok') && !!q('[data-mcp-more="docs"]') && !q('[data-mcp-more="claude.ai Gmail"]')
      && !!q('[data-skill-row="my-skill"]') && !!q('[data-market-row="acme"]') && !!q('[data-claudeai-connectors]');
  })()`);

  // U3 거르기·찾기
  await click('[data-pg-filter="mcp"]'); await sleep(200);
  const onlyMcp = !(await has('[data-pg-section="plugins"]')) && await has('[data-pg-section="mcp"]') && !(await has('[data-pg-section="markets"]'));
  await click('[data-pg-filter="plugins"]'); await sleep(200);
  const onlyPlug = await has('[data-pg-section="plugins"]') && !(await has('[data-pg-section="mcp"]')) && await has('[data-pg-section="skills"]');
  await click('[data-pg-filter="all"]');
  await setVal('[data-pg-search]', 'bet'); await sleep(200);
  const found = await has('[data-plugin-row="beta@acme"]') && !(await has('[data-plugin-row="alpha@acme"]')) && !(await has('[data-mcp-row="docs"]'));
  await setVal('[data-pg-search]', ''); await sleep(200);
  r.U3_거르기_찾기 = onlyMcp && onlyPlug && found;
  if (!r.U3_거르기_찾기) console.log({ onlyMcp, onlyPlug, found });

  // U4 켜기
  await click('[data-plugin-toggle="beta@acme"]');
  await until(`document.querySelector('[data-plugin-row="beta@acme"]')?.dataset.enabled === 'true'`);
  const c4 = await calls();
  r.U4_켜기 = c4.length === 1 && c4[0].b.action === 'plugin-enable' && c4[0].b.id === 'beta@acme' && c4[0].ui === UI_SECRET
    && await ev(`document.querySelector('[data-plugin-toggle="beta@acme"]').getAttribute('aria-checked') === 'true'`);

  // U5 마켓 추가 (확인 창)
  await click('[data-pg-add]'); await sleep(150);
  const menu = await has('[data-pg-add-item="market"]') && await has('[data-pg-add-item="plugin"]') && await has('[data-pg-add-item="mcp"]');
  await click('[data-pg-add-item="market"]'); await until(`!!document.querySelector('[data-pg-market-input]')`);
  await setVal('[data-pg-market-input]', 'newco/market'); await sleep(100);
  await click('[data-pg-dialog="market"] [data-pg-next]');
  await until(`!!document.querySelector('[data-pg-confirm="marketplace-add"]')`);
  const cf = await ev(`(() => { const d = document.querySelector('[data-pg-confirm="marketplace-add"]'); return { target: d.querySelector('.pg-target')?.textContent, warn: d.querySelector('.pg-warn')?.textContent || '' }; })()`);
  const noCallYet = (await calls()).length === 1;
  await click('[data-pg-confirm-ok]');
  await until(`!!document.querySelector('[data-market-row="market"]') && !document.querySelector('[data-pg-confirm]')`);
  const c5 = (await calls()).at(-1);
  r.U5_마켓추가_확인창 = menu && cf.target === 'newco/market' && /Claude Code/.test(cf.warn) && noCallYet && c5?.b.action === 'marketplace-add' && c5.b.source === 'newco/market' && c5.ui === UI_SECRET
    && await has('[data-market-row="market"]');
  if (!r.U5_마켓추가_확인창) console.log({ menu, cf, noCallYet, c5 });

  // U6 잘못된 입력 → 한 줄 오류
  await click('[data-pg-add]'); await sleep(150); await click('[data-pg-add-item="market"]'); await until(`!!document.querySelector('[data-pg-market-input]')`);
  await setVal('[data-pg-market-input]', 'bad;calc'); await sleep(100);
  await click('[data-pg-dialog="market"] [data-pg-next]'); await until(`!!document.querySelector('[data-pg-confirm]')`);
  await click('[data-pg-confirm-ok]');
  await until(`!!document.querySelector('[data-pg-confirm] [data-pg-err]')`);
  const e6 = await text('[data-pg-confirm] [data-pg-err]');
  r.U6_오류_한줄 = !!e6 && /owner\/repo/.test(e6) && !/\n/.test(e6) && !(await has('[data-market-row="bad;calc"]'));
  await click('[data-pg-confirm] .bi-x'); await sleep(150);

  // U7 플러그인 설치 (목록에서)
  await click('[data-pg-add]'); await sleep(150); await click('[data-pg-add-item="plugin"]');
  await until(`!!document.querySelector('[data-pg-avail="delta@acme"]')`);
  await click('[data-pg-avail="delta@acme"] button');
  await until(`!!document.querySelector('[data-pg-confirm="plugin-install"]')`);
  const t7 = await text('[data-pg-confirm="plugin-install"] .pg-target');
  await click('[data-pg-confirm-ok]');
  await until(`!!document.querySelector('[data-plugin-row="delta@acme"]')`);
  const c7 = (await calls()).at(-1);
  r.U7_플러그인설치 = t7 === 'delta@acme' && c7?.b.action === 'plugin-install' && c7.b.id === 'delta@acme';

  // U8 … → 제거 → 확인
  await click('[data-plugin-more="alpha@acme"]'); await sleep(150);
  await click('[data-plugin-remove="alpha@acme"]');
  await until(`!!document.querySelector('[data-pg-confirm="plugin-uninstall"]')`);
  const before8 = (await calls()).length;
  await click('[data-pg-confirm-ok]');
  await until(`!document.querySelector('[data-plugin-row="alpha@acme"]')`);
  const c8 = (await calls()).at(-1);
  r.U8_제거_확인 = (await calls()).length === before8 + 1 && c8?.b.action === 'plugin-uninstall' && c8.b.id === 'alpha@acme' && c8.b.scope === 'user';

  // U9 claude.ai 커넥터 열기 = 바깥 주소 (바탕화면 앱은 window.open을 바깥 브라우저로 넘김)
  await click('[data-claudeai-connectors] button'); await sleep(150);
  r.U9_claudeai_커넥터 = await ev(`JSON.stringify(window.__pg.opened) === JSON.stringify(['https://claude.ai/settings/connectors'])`);
} finally {
  if (script) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  await ev(`localStorage.removeItem('acora.test'); true`);
}
ws.close();
console.log(r);
const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
console.log(`${ok}/${total}`, ok === total ? 'PASS' : 'FAIL');
process.exit(ok === total ? 0 : 1);
