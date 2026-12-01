// 플러그인 화면 시험 (CDP, headless Edge). tests/run.mjs가 띄운 시험 서버(진짜 capabilities, 임시 데이터 폴더, 엔진 없음) + 시험 창
//   화면만 띄움: localStorage 'acora.test'='1' + 주소 ?pluginstest (src/main.jsx)
//   Acora 것(추가·켜고 끄기·제거) = 진짜 서버. 출처 = 시험 폴더 tests/fixtures/plugin-demo · plugin-market. 끝나면 넣은 것을 지움 (다른 화면 시험에 안 남게)
//   전에 Acora에서 추가한 MCP = 시험 데이터 폴더(DATA_DIR)의 capabilities\mcp.json에 직접 심음 (화면·API로는 더 못 넣음, 12-01 단순화)
//   엔진 쪽 줄(계정 커넥터·엔진 플러그인·상태·엔진 둘) = 창 안 fetch만 가짜: 진짜 합치기 함수(server/pluginlist.mjs mergeInUse)에 시험 목록을 넣어 만든 답. 진짜·가짜 claude 모두 안 부름
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… [SHOTS=폴더] node tests/plugins_ui.mjs
// U1 빈 화면: 사용 중 0 · 엔진 라벨·엔진 고르기 없음
// U2 플러그인 추가: [추가] → 폴더 경로 → 불러오기 → 찾은 것 → 추가 → 플러그인 묶음 (펼치면 스킬). MCP는 안 들어옴 (커넥터 줄 없음 · 자세히 보기에 '커넥터 · 엔진에서')
// U3 마켓 불러오기: 지원 안 하는 출처는 [추가] 막힘 · 틀린 출처 → 한 줄 오류
// U4 거르기(전체·커넥터·스킬)·찾기 · U5 묶음 스위치 끄기 → 줄 흐려짐·'꺼짐' → 켜기
// U9 전에 Acora에서 추가한 MCP: '이전에 Acora에서 추가' 줄 · 스위치 없음 · 권한 탭 없음 · [지우기] → 확인 → 사라짐 · U7 플러그인 묶음 … → 제거
// U10 엔진 하나(가짜 답): 커넥터 줄 = 읽기만 (스위치 없음) · 출처(계정·플러그인·내 MCP) · 상태(로그인 필요·시작 안 됨·연결 안 됨·설정 안 됨·꺼짐) · [Claude에서 관리] = 계정 화면·안내 문서 · 'n분 전 확인' · 엔진 플러그인 스위치 = 엔진에 적는 요청 · 라벨 없음
// U11 엔진 둘(가짜 답): 라벨·엔진 고르기 나타남 · 엔진으로 거르기 · 스위치 세로 줄 맞음
// U12 둘러보기(가짜 답, 진짜 browseList로 만듦): 카드(플러그인·커넥터·MCP) · 플러그인 [추가] = Acora에 넣는 요청 · 커넥터 = 계정 화면 열기 · 레지스트리 MCP = [열기] (바깥으로, 추가 요청 없음) · 더 보기 · 종류 거르기 · 묶음 머리 [업데이트]
// U13 자세히 보기(가짜 답): 줄 가까이 작은 창(360px, 바탕 가림 없음)·Esc·바깥 누르면 닫힘 · 계정 커넥터 = 설명 + 상태 + [Claude에서 관리] (스위치 없음) · MCP = 주소 (스위치 없음) · 플러그인 = 들어 있는 것
//   전체 화면(탭 줄 없음·옆 정보) ↔ 창으로 ↔ 목록 · 둘러보기 카드 = 받아서 안에 든 것 (MCP = '커넥터 · 엔진에서') → [추가] · Ask 자리
// U15 다른 모델에서도 쓰기(가짜 답, 엔진 둘): 한 엔진에만 있는 개인 제작 스킬 줄 … → '<엔진>에서도 쓰기' = skill-link 요청 · 가리키는 중 = 그 엔진 라벨 점선 + 메뉴 체크 · 두 엔진에 다 있는 스킬·엔진 하나일 때는 없음
// U16 [Ask](가짜 답): 링크 있는 항목만 버튼 · 누르면 대화 고르기(창은 그대로, Esc는 고르기만 닫음) → 새 대화 → 그 대화를 열고 입력칸에 "<링크> 이게 뭐야? 설치는 어떻게 해?" (acora:attach) · 보내지는 않음
// U13t 커넥터 도구(가짜 답, 12-01 A): 줄의 tools가 있는 Gmail만 '도구 11' (툴팁 = 엔진 라벨) · 칩 8개 + [+3] → 같은 칸에서 모두 · 칩 툴팁 = 설명 · 칸 안 스크롤 · 도구 없는 줄은 칸 없음
// U8 이모지 없음
import fs from 'node:fs';
import path from 'node:path';
import { mergeInUse, browseList } from '../server/pluginlist.mjs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, UI_SECRET = process.env.UI_SECRET || '', SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const FIX = path.join(import.meta.dirname, 'fixtures'), DEMO = path.join(FIX, 'plugin-demo'), MARKET = path.join(FIX, 'plugin-market');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') console.log('화면 오류', d.params.exceptionDetails.exception?.description?.slice(0, 400)); });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 10000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2000); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, 'base64')); };
const S = (sel) => JSON.stringify(sel);
const click = (sel) => ev(`(() => { const e = document.querySelector(${S(sel)}); if (!e) return false; e.click(); return true; })()`);
const has = (sel) => ev(`!!document.querySelector(${S(sel)})`);
const text = (sel) => ev(`(() => { const e = document.querySelector(${S(sel)}); return e ? e.textContent : null; })()`);
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${S(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${S(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const rows = (kind) => ev(`[...document.querySelectorAll('[data-pg-row][data-kind="${kind}"]')].map((e) => e.dataset.name + (e.classList.contains('off') ? ':off' : ''))`); // 보이는 줄 (묶음은 펼친 것만)
const groups = () => ev(`[...document.querySelectorAll('[data-pg-group]')].map((e) => e.dataset.name + (e.classList.contains('off') ? ':off' : ''))`);
const row = (key) => `[data-pg-row=${S(key)}]`, grp = (key) => `[data-pg-group=${S(key)}]`;
await call('Runtime.enable');
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const H = { 'content-type': 'application/json', origin: BASE, 'x-acora-ui': UI_SECRET };
const cleanup = async () => { // 넣은 것 지우기 (다른 화면 시험이 같은 서버를 씀)
  for (const name of ['demo-kit', 'm-one']) await fetch(BASE + '/api/plugins/action', { method: 'POST', headers: H, body: JSON.stringify({ action: 'plugin-remove', name }) }).catch(() => {});
  for (const name of ['hand', 'old-notes']) await fetch(BASE + '/api/plugins/action', { method: 'POST', headers: H, body: JSON.stringify({ action: 'mcp-remove', name }) }).catch(() => {});
};
await cleanup();

// 가짜 답 (엔진 쪽 줄): 진짜 합치기 함수로 만듦
const minsAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const DOCS = 'https://code.claude.com/docs/en/mcp', ACCT = 'https://claude.ai/settings/connectors';
const engA = { id: 'claude', label: 'Claude', installed: true, account: { label: 'claude.ai', url: ACCT }, mcpManage: { url: DOCS, title: 'Claude Code에서 관리 (안내 문서)' }, caps: { mcp: true, skills: true }, inv: {
  plugins: [{ id: 'demo-kit@official', name: 'demo-kit', version: '1.2.0', source: 'user', enabled: true, mcp: [{ name: 'demo-web', url: 'https://mcp.example.com/mcp' }], skills: ['demo-summary'], only: { commands: 1, hooks: 1, agents: 0 } },
    { id: 'postiz@official', name: 'postiz', version: '2.0.25', source: 'user', enabled: false, mcp: [{ name: 'postiz', url: 'https://p.example.com/mcp' }], skills: [], only: {} },
    { id: 'fin@synced', name: 'fin', version: '1.3.0', source: 'synced', enabled: true, mcp: [], skills: ['close'], only: {} }],
  mcp: [{ name: 'demo-web', url: 'https://mcp.example.com/mcp', status: 'auth', origin: 'plugin:demo-kit@official' }, { name: 'postiz', url: 'https://p.example.com/mcp', status: 'unknown', origin: 'plugin:postiz@official' },
    { name: 'notes', command: 'node notes.js', status: 'failed', error: 'spawn node ENOENT', origin: 'user' }, { name: 'cal', status: 'unconfigured', origin: 'plugin:fin@synced' }],
  skills: [{ name: '리뷰분석', description: '', path: 'C:/s/리뷰분석', origin: 'personal' }, { name: 'demo-summary', description: '', path: 'C:/p/demo/skills/demo-summary', origin: 'plugin:demo-kit@official' }, { name: 'close', description: '', path: 'C:/p/fin/skills/close', origin: 'plugin:fin@synced' }],
  connectors: [{ name: 'Gmail', service: 'Gmail', status: 'ok', server: 'claude.ai Gmail', tools: Array.from({ length: 11 }, (_, i) => ({ name: `gmail_tool_${i + 1}`, description: i ? '' : '메일 찾기' })) }, { name: 'Higgsfield', service: 'Higgsfield', status: 'failed', error: 'HTTP 404', server: 'claude.ai Higgsfield' }], checkedAt: minsAgo(3), checking: false } }; // 12-02 C3: 도구 = 번역기 '마지막 결과 파일'에서 줄에 그대로
const engB = { id: 'codex', label: 'GPT', installed: true, account: { label: 'ChatGPT', url: 'https://chatgpt.com/#settings/Connectors' }, caps: { mcp: true, skills: true }, inv: {
  plugins: [], mcp: [], skills: [{ name: '리뷰분석', description: '', path: 'C:/s/리뷰분석', origin: 'personal' }, { name: '보고서요약', description: '', path: 'C:/g/보고서요약', origin: 'personal' }],
  connectors: [{ name: 'Gmail', service: 'Gmail', status: 'ok' }], checkedAt: minsAgo(1), checking: false } };
const acora0 = { plugins: [], mcp: [{ name: 'ctx', type: 'http', target: 'https://ctx.example.com/mcp', plugin: null, enabled: true }], skills: [] }; // ctx = 전에 Acora에서 추가한 MCP
const fake = (engines) => ({ ok: true, ...mergeInUse({ acora: acora0, engines }) });
const useFake = async (data, browse = null) => { // 창 안 fetch: 사용 중 읽기 = 가짜 답, 바꾸기 요청 = 기록만. null이면 진짜로 되돌림
  await ev(`(() => { window.__fake = ${JSON.stringify(data)}; window.__browse = ${JSON.stringify(browse)}; window.__posts = [];
    if (!window.__realFetch) { window.__realFetch = window.fetch; window.fetch = (u, o) => { const url = String(u), J = (x) => Promise.resolve(new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } }));
      if (window.__fake && url.startsWith('/api/plugins/inuse')) return J(window.__fake);
      if (window.__browse && url.startsWith('/api/plugins/browse')) { const p = new URL(url, location.href).searchParams; return J(window.__browse[[p.get('q'), p.get('kind'), p.get('limit')].join('|')] || { ok: true, items: [], total: 0, refreshing: false }); }
      if (window.__fake && url === '/api/plugins/contents') return new Promise((res) => setTimeout(() => res(J(window.__contents)), 400));
      if (window.__fake && url === '/api/plugins/action') { window.__posts.push(JSON.parse(o.body)); return J({ ok: true }); }
      return window.__realFetch(u, o); }; } return true; })()`);
  await click('[data-pg-refresh]'); await sleep(500);
};

// U1
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${S(UI_SECRET)}); true`);
await go(`${BASE}/?pluginstest=1`);
await ev(`window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; true`);
await until(`!!document.querySelector('[data-pg-section="inuse"]')`);
const subs0 = await ev(`[...document.querySelectorAll('[data-pg-sub]')].map((e) => e.dataset.pgSub + '=' + e.textContent).join(',')`);
r.U1_빈_화면 = subs0 === 'connector=커넥터 · 0,skill=스킬 · 0' && (await text('[data-pg-section="inuse"] .pg-count')) === '0' && !(await has('[data-pg-err]')) && !(await has('[data-pg-engine]')) && !(await has('[data-pg-eng]'));
if (!r.U1_빈_화면) console.log({ subs0 });
await shot('1_empty.png');

// U2 플러그인 추가 (폴더)
await click('[data-pg-add]');
await until(`!!document.querySelector('[data-pg-dialog="plugin"] [data-pg-source]')`);
await setVal('[data-pg-source]', DEMO); await click('[data-pg-load]');
const found = await until(`(() => { const e = document.querySelector('[data-pg-found="demo-kit"]'); return e && { tags: [...e.querySelectorAll('[data-pg-tag]')].map((t) => t.dataset.pgTag + ':' + t.textContent).join(','), mcpTip: e.querySelector('[data-pg-tag="mcp"]')?.title, skipTip: e.querySelector('[data-pg-tag="skipped"]')?.title }; })()`);
await shot('2_found.png');
await click('[data-pg-found-add="demo-kit"]');
await until(`!document.querySelector('[data-pg-dialog]') && !!document.querySelector('[data-pg-group="plugin:acora:demo-kit"]')`);
const m2 = await rows('connector'), g2 = await groups(), s2closed = await rows('skill');
const gtext = await text(`${grp('plugin:acora:demo-kit')} .pg-c`);
await click(grp('plugin:acora:demo-kit'));
const s2 = await until(`document.querySelector('[data-pg-row="skill:acora:demo-summary"] .pg-meta')?.textContent`);
// 자세히 보기: 플러그인의 MCP는 넣지 않음 → '커넥터 · 엔진에서' 한 줄
await click('[data-pg-more="plugin:acora:demo-kit"]'); await click('[data-pg-detail="plugin:acora:demo-kit"]');
const inc2 = await until(`(() => { const p = document.querySelector('[data-pg-pop="plugin:acora:demo-kit"]'); return p && [...p.querySelectorAll('.pg-inc-row')].map((e) => [...e.children].map((c) => c.textContent).join('=')).join(' / '); })()`);
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
r.U2_플러그인_추가 = !!found && found.tags === 'skills:1,mcp:2,skipped:' && /엔진에서\): demo-notes, demo-web$/.test(found.mcpTip) && /훅 1 · 명령 1 · agent 1/.test(found.skipTip)
  && m2.length === 0 && g2.join() === 'demo-kit' && s2closed.length === 0 && gtext === '스킬 1 · Acora에서 추가' && s2 === 'Acora에서 추가 · 플러그인 demo-kit'
  && inc2 === '커넥터=2개 · 엔진에서 / 스킬=demo-summary / 엔진 전용=명령 1 · 훅 1 · agent 1';
if (!r.U2_플러그인_추가) console.log({ found, m2, g2, s2closed, gtext, s2, inc2 });
await shot('3_added.png');

// U3 마켓 불러오기 · 틀린 출처
await click('[data-pg-add]');
await until(`!!document.querySelector('[data-pg-source]')`);
await setVal('[data-pg-source]', 'not a source!'); await click('[data-pg-load]');
const err3 = await until(`document.querySelector('[data-pg-dialog="plugin"] [data-pg-err]')?.textContent`);
await setVal('[data-pg-source]', MARKET); await click('[data-pg-load]');
const mk = await until(`(() => { const xs = [...document.querySelectorAll('[data-pg-found]')]; return xs.length === 2 && xs.map((e) => e.dataset.pgFound + ':' + (e.querySelector('[data-pg-found-add]').disabled ? 'x' : 'o')).join(','); })()`);
await shot('4_market.png');
await click('[data-pg-found-add="m-one"]');
await until(`!!document.querySelector('[data-pg-group="plugin:acora:m-one"]')`);
await click(grp('plugin:acora:m-one'));
r.U3_마켓_틀린출처 = !!err3 && err3.length < 80 && mk === 'm-one:o,m-npm:x' && (await rows('skill')).join() === 'demo-summary,one' && (await text('[data-pg-sub="plugin"]')) === '플러그인 · 2';
if (!r.U3_마켓_틀린출처) console.log({ err3, mk, s: await rows('skill') });

// U4 거르기·찾기
await click('[data-pg-filter="connector"]');
const f1 = await ev(`[...document.querySelectorAll('[data-pg-sub]')].map((e) => e.dataset.pgSub).join()`) + '/' + await text('[data-pg-section="inuse"] .pg-count');
await click('[data-pg-filter="skill"]');
const f2 = await ev(`[...document.querySelectorAll('[data-pg-sub]')].map((e) => e.dataset.pgSub).join()`) + '/' + (await rows('connector')).length + '/' + await text('[data-pg-section="inuse"] .pg-count');
await click('[data-pg-filter="all"]');
await setVal('[data-pg-search]', 'demo');
const f3 = [(await rows('connector')).join(), (await groups()).join(), (await rows('skill')).join()].join('/');
await setVal('[data-pg-search]', '');
r.U4_거르기_찾기 = f1 === 'connector/0' && f2 === 'skill,plugin/0/2' && f3 === '/demo-kit/demo-summary';
if (!r.U4_거르기_찾기) console.log({ f1, f2, f3 });

// U5 끄기·켜기 (묶음 머리 스위치 = 플러그인 전체)
const t5 = await ev(`document.querySelector('[data-pg-toggle="plugin:acora:demo-kit"]')?.title`);
await click('[data-pg-toggle="plugin:acora:demo-kit"]');
await until(`document.querySelector('[data-pg-group="plugin:acora:demo-kit"]')?.dataset.enabled === 'false'`);
const off = { g: (await groups()).join(), s: (await rows('skill')).join(), meta: await text(`${row('skill:acora:demo-summary')} .pg-meta`), dim: await ev(`getComputedStyle(document.querySelector('[data-pg-row="skill:acora:demo-summary"] .pg-main')).opacity`) };
await shot('5_off.png');
await click('[data-pg-toggle="plugin:acora:demo-kit"]');
await until(`document.querySelector('[data-pg-group="plugin:acora:demo-kit"]')?.dataset.enabled === 'true'`);
r.U5_끄기_켜기 = t5 === 'Acora에서 켜고 끔 (모든 엔진)' && off.g === 'demo-kit:off,m-one' && off.s === 'demo-summary:off,one' && /꺼짐$/.test(off.meta) && +off.dim < 0.6 && (await rows('skill')).join() === 'demo-summary,one';
if (!r.U5_끄기_켜기) console.log({ t5, off });

// U9 전에 Acora에서 추가한 MCP (데이터 폴더에 직접 심음): '이전에 Acora에서 추가' 줄 · 스위치·권한 탭·추가 메뉴 없음 · [지우기] → 확인 → 사라짐 (파일에서도)
{
  const MCPF = path.join(process.env.DATA_DIR, 'capabilities', 'mcp.json'), servers = () => Object.keys(JSON.parse(fs.readFileSync(MCPF, 'utf8')).servers).join();
  fs.writeFileSync(MCPF, JSON.stringify({ schema: 1, servers: { hand: { type: 'http', url: 'https://mcp.example.com/hand' }, 'old-notes': { type: 'stdio', command: 'node', args: ['n.js'], enabled: false } } }));
  await click('[data-pg-refresh]');
  await until(`!!document.querySelector('[data-pg-row="mcp:acora:hand"]')`);
  const HAND = row('mcp:acora:hand'), m9 = (await rows('connector')).join(), meta9 = [await text(`${HAND} .pg-meta`), await text(`${row('mcp:acora:old-notes')} .pg-meta`)].join('|');
  const no9 = !(await has('[data-pg-row][data-kind="connector"] [data-pg-toggle]')) && !(await has(`${HAND} [data-pg-manage]`)) && !(await has('[data-pg-add-item]')), btn9 = await text(`${HAND} [data-pg-remove]`);
  await click('[data-pg-more="mcp:acora:hand"]'); const menu9 = await ev(`[...document.querySelectorAll(${S(HAND + ' .pg-dd button')})].map((b) => b.textContent).join()`); await click('[data-pg-more="mcp:acora:hand"]');
  await click(HAND); await until(`!!document.querySelector('[data-pg-pop="mcp:acora:hand"]')`); await click('[data-pg-pop-full]');
  const full9 = await until(`(() => { const e = document.querySelector('[data-pg-full="mcp:acora:hand"]'); return e && [e.querySelectorAll('[data-pg-tab], [data-pg-perms], [data-pg-d-toggle]').length, e.querySelector('.pg-meta').textContent].join('|'); })()`);
  await shot('5b_legacy_full.png');
  await click('[data-pg-back]'); await until(`!!document.querySelector('[data-pg-section="inuse"]')`);
  await shot('5c_legacy_row.png');
  await click(`${HAND} [data-pg-remove]`);
  const dlg9 = await until(`(() => { const d = document.querySelector('[data-pg-confirm="mcp-remove"]'); return d && [d.querySelector('.bi-head b').textContent, d.querySelector('.pg-target').textContent, d.querySelector('[data-pg-confirm-ok]').textContent].join('|'); })()`);
  await click('[data-pg-confirm-ok]');
  await until(`!document.querySelector('[data-pg-row="mcp:acora:hand"]')`);
  r.U9_전에_추가한_MCP_지우기 = m9 === 'hand,old-notes:off' && meta9 === '이전에 Acora에서 추가|로컬이전에 Acora에서 추가 · 꺼짐' && no9 && btn9 === '지우기' && menu9 === '자세히 보기' && full9 === '0|이전에 Acora에서 추가'
    && dlg9 === '커넥터 지우기|hand|지우기' && (await rows('connector')).join() === 'old-notes:off' && servers() === 'old-notes';
  if (!r.U9_전에_추가한_MCP_지우기) console.log({ m9, meta9, no9, btn9, menu9, full9, dlg9, left: await rows('connector'), file: servers() });
  await fetch(BASE + '/api/plugins/action', { method: 'POST', headers: H, body: JSON.stringify({ action: 'mcp-remove', name: 'old-notes' }) });
  await click('[data-pg-refresh]'); await until(`!document.querySelector('[data-pg-row="mcp:acora:old-notes"]')`);
}

// U7 플러그인 제거
await click('[data-pg-more="plugin:acora:demo-kit"]'); await click('[data-pg-remove="plugin:acora:demo-kit"]');
await until(`!!document.querySelector('[data-pg-confirm="plugin-remove"]')`);
await shot('6_remove_confirm.png');
await click('[data-pg-confirm-ok]');
await until(`!document.querySelector('[data-pg-group="plugin:acora:demo-kit"]')`);
r.U7_플러그인_제거 = (await groups()).join() === 'm-one' && (await rows('connector')).length === 0 && (await rows('skill')).join() === 'one';

// U10 엔진 하나 (가짜 답): 상태·계정 소유·엔진 스위치
await useFake(fake([engA]));
await until(`!!document.querySelector('[data-pg-row="conn:claude:gmail"]')`);
const st = (key) => ev(`(() => { const e = document.querySelector(${S(row(key))}); if (!e) return null; const s = e.querySelector('[data-pg-status]'); return [s ? s.textContent : '', e.querySelector('.pg-meta').textContent, e.querySelector('[data-pg-toggle]') ? 'sw' : '', e.querySelector('[data-pg-manage]')?.textContent || '', e.querySelector('[data-pg-remove]')?.textContent || '', e.classList.contains('off') ? 'off' : ''].join('|'); })()`);
const WEB = 'mcp:claude:plugin:demo-kit@official:demo-web';
const s10 = { gmail: await st('conn:claude:gmail'), hig: await st('conn:claude:higgsfield'), web: await st(WEB), notes: await st('mcp:claude:notes'), postiz: await st('mcp:claude:plugin:postiz@official:postiz'), cal: await st('mcp:claude:plugin:fin@synced:cal'), ctx: await st('mcp:acora:ctx'), mine: await st('skill:c:/s/리뷰분석') };
const tip10 = await ev(`[document.querySelector('[data-pg-row="mcp:claude:notes"] [data-pg-status]').title, document.querySelector(${S(`[data-pg-manage="${WEB}"]`)}).title, document.querySelector('[data-pg-manage="conn:claude:gmail"]').title, document.querySelector('[data-pg-toggle="plugin:demo-kit@official"]').title].join('|')`);
const sw10 = await ev(`document.querySelectorAll('[data-pg-row][data-kind="connector"] [data-pg-toggle]').length`);
const g10 = await ev(`[...document.querySelectorAll('[data-pg-group]')].map((e) => e.dataset.name + ':' + (e.querySelector('[data-pg-toggle]') ? 'sw' : e.querySelector('[data-pg-manage]') ? 'manage' : '') + (e.classList.contains('off') ? ':off' : '')).join()`);
await click(`[data-pg-manage="conn:claude:gmail"]`); await click(`[data-pg-manage="${WEB}"]`); await click('[data-pg-toggle="plugin:demo-kit@official"]');
await sleep(400);
const out10 = await ev('JSON.stringify(window.__opened)'), post10 = await ev('JSON.stringify(window.__posts)');
const chk10 = await text('[data-pg-checked]');
// B5 스위치 자리: 계정 소유(계정 커넥터·계정 플러그인 묶음) = 자물쇠 '계정' + 툴팁 · 그 밖 = 빈 자리
const acct10 = await ev(`(() => { const a = (k) => { const e = document.querySelector('[data-pg-acct="' + k + '"]'); return e ? [e.textContent, e.title, !!e.querySelector('svg')].join('|') : ''; }; return [a('conn:claude:gmail'), a('plugin:fin@synced'), a('mcp:claude:notes'), !!document.querySelector('[data-pg-row="mcp:claude:notes"] .pg-sw-sp'), document.querySelectorAll('[data-pg-acct]').length].join('/'); })()`);
r.U10_엔진_하나_상태 = s10.gmail === '|claude.ai 계정||Claude에서 관리||' && s10.hig === '연결 안 됨|연결 안 됨claude.ai 계정||Claude에서 관리||'
  && s10.web === '로그인 필요|로그인 필요demo-kit 플러그인||Claude에서 관리||' && s10.notes === '시작 안 됨|시작 안 됨로컬내 MCP||Claude에서 관리||' && s10.postiz === '|postiz 플러그인 · 꺼짐||Claude에서 관리||off' && s10.cal === '설정 안 됨|설정 안 됨fin 플러그인||Claude에서 관리||'
  && s10.ctx === '|이전에 Acora에서 추가|||지우기|' && s10.mine === '|개인 제작||||' && sw10 === 0
  && tip10 === 'spawn node ENOENT|Claude Code에서 관리 (안내 문서) (바깥 브라우저)|claude.ai 계정에서 연결·관리 (바깥 브라우저)|Claude 설정에서 켜고 끔' && g10 === 'demo-kit:sw,fin:manage,postiz:sw:off'
  && out10 === JSON.stringify([ACCT, DOCS]) && post10 === JSON.stringify([{ action: 'set-enabled', targets: [{ target: 'claude', kind: 'plugin', id: 'demo-kit@official' }], on: false }])
  && chk10 === '3분 전 확인' && acct10 === '계정|계정에 연결된 항목은 Claude 앱·웹에서만 켜고 꺼요|true/계정|계정에 연결된 항목은 Claude 앱·웹에서만 켜고 꺼요|true//true/3' && !(await has('[data-pg-eng]')) && !(await has('[data-pg-engine]'));
if (!r.U10_엔진_하나_상태) console.log({ s10, sw10, tip10, g10, out10, post10, chk10, acct10 });
await shot('7_single_engine.png');

// U11 엔진 둘 (가짜 답): 라벨·엔진 고르기 · 엔진으로 거르기 · 스위치 줄 맞음
await useFake(fake([engA, engB]));
await until(`!!document.querySelector('[data-pg-engine="codex"]')`);
const lab = (key) => ev(`[...document.querySelectorAll(${S(row(key) + ' [data-pg-eng]')})].map((e) => e.textContent).join('+')`);
const l11 = [await lab('conn:claude:gmail'), await lab('conn:codex:gmail'), await lab('skill:c:/s/리뷰분석'), await lab('skill:c:/g/보고서요약'), await lab('mcp:acora:ctx'), await lab('mcp:claude:notes')].join(); // 같은 서비스(Gmail)도 엔진이 준 줄마다
const xs11 = await ev(`[...new Set([...document.querySelectorAll('[data-pg-row] .pg-sw, [data-pg-row] .pg-sw-sp, [data-pg-group] .pg-sw, [data-pg-group] .pg-sw-sp')].map((e) => Math.round(e.getBoundingClientRect().left)))].length`);
const seg11 = await ev(`[...document.querySelectorAll('[data-pg-engine]')].map((e) => e.textContent).join()`);
await shot('8_two_engines.png');
await click('[data-pg-engine="codex"]');
const only11 = [(await rows('connector')).join(), (await rows('skill')).join(), (await groups()).join()].join('/');
await click('[data-pg-engine="all"]');
r.U11_엔진_둘 = l11 === 'Claude,GPT,Claude+GPT,GPT,Claude+GPT,Claude' && xs11 === 1 && seg11 === '모든 엔진,Claude,GPT' && only11 === 'Gmail,ctx/리뷰분석,보고서요약/';
if (!r.U11_엔진_둘) console.log({ l11, xs11, seg11, only11 });

// U12 둘러보기 (가짜 답): 엔진 하나 + Acora 플러그인(새 판 있음)
{
  const acora1 = { plugins: [{ name: 'kit', version: '1.0.0', description: '', enabled: true, mcp: [], skills: ['ks'], skipped: {}, source: 'github:o/kit@abc', catalog: { engine: 'claude', id: 'kit@official', rev: 'r1' } }], mcp: acora0.mcp, skills: [{ dir: 'ks', name: 'ks', description: '', plugin: 'kit', enabled: true }] };
  const inuse = mergeInUse({ acora: acora1, engines: [engA], updates: new Set(['kit']) });
  const cat = [...Array(16)].map((_, i) => ({ id: `p${i}@official`, name: `plugin-${String(i).padStart(2, '0')}`, description: `${i}번 플러그인`, market: 'official', official: true, installs: 100 - i, version: '', rev: 'a', source: i === 1 ? null : 'https://github.com/o/r', link: `https://github.com/o/r${i}` }));
  const registry = [{ id: 'io.x/docs', title: 'Docs MCP', description: '문서 찾기', url: 'https://docs.example.com/mcp', version: '1.0.0', link: '' }];
  const curated = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'shared', 'connectors.json'), 'utf8')).items;
  const B = (q, kind, limit) => ({ ok: true, refreshing: false, ...browseList({ catalogs: [{ engine: { id: 'claude', label: 'Claude' }, items: cat }], registry, curated, inuse, q, kind, limit }) });
  await useFake({ ok: true, ...inuse }, { '|all|12': B('', 'all', 12), '|all|36': B('', 'all', 36), '|connector|12': B('', 'connector', 12), '|connector|36': B('', 'connector', 36) });
  await until(`document.querySelectorAll('[data-pg-card]').length === 12`);
  const cards = await ev(`[...document.querySelectorAll('[data-pg-card]')].slice(0, 4).map((e) => [e.dataset.kind, e.dataset.name, e.querySelector('.pg-meta').textContent, [...e.querySelectorAll('.pg-act button')].map((b) => b.textContent + (b.disabled ? ':x' : '')).join('+')].join('|')).join(' / ')`);
  const cnt = await text('[data-pg-section="browse"] .pg-count');
  await click('[data-pg-connect="cur:google-calendar"]'); await click('[data-pg-card-add="cat:claude:p0@official"]'); await sleep(300); await click('[data-pg-card-open="reg:io.x/docs"]'); await sleep(300);
  await click('[data-pg-update="plugin:acora:kit"]'); await sleep(300);
  const opened12 = await ev('window.__opened.slice(-2).join()'), posts12 = await ev('JSON.stringify(window.__posts)');
  // 레지스트리 MCP 카드 → 작은 창: [열기]만 (추가·스위치 없음)
  await click('[data-pg-card="reg:io.x/docs"]');
  const reg12 = await until(`(() => { const p = document.querySelector('[data-pg-pop="reg:io.x/docs"]'); return p && [p.querySelector('[data-pg-d-open]')?.textContent, p.querySelectorAll('[data-pg-d-add], [data-pg-d-toggle]').length, [...p.querySelectorAll('.pg-inc-row')].map((e) => [...e.children].map((c) => c.textContent).join('=')).join(' / ')].join('|'); })()`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  await click('[data-pg-browse-more]');
  const more = await until(`document.querySelectorAll('[data-pg-card]').length === 36 && !document.querySelector('[data-pg-browse-more]')`);
  await click('[data-pg-filter="connector"]');
  const conn = await until(`(() => { const k = [...new Set([...document.querySelectorAll('[data-pg-card]')].map((e) => e.dataset.kind))].sort().join(); return k === 'connector,mcp' && k; })()`);
  await click('[data-pg-filter="all"]');
  await shot('9_browse.png');
  r.U12_둘러보기 = cards === 'plugin|plugin-00|플러그인 · Claude 공식|추가 / connector|Google Calendar|커넥터|claude.ai에서 연결 / mcp|Docs MCP|MCP · 공식 레지스트리|열기 / plugin|plugin-01|플러그인 · Claude 공식|추가:x' && cnt === '36'
    && opened12 === ACCT + ',https://docs.example.com' && posts12 === JSON.stringify([{ action: 'catalog-add', key: 'cat:claude:p0@official' }, { action: 'catalog-add', key: 'cat:claude:kit@official' }])
    && reg12 === '열기|0|MCP=Docs MCP / 주소=https://docs.example.com/mcp' && !!more && conn === 'connector,mcp';
  if (!r.U12_둘러보기) console.log({ cards, cnt, opened12, posts12, reg12, more, conn });
}

// U13 자세히 보기 (가짜 답, 엔진 둘)
{
  const curated = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'shared', 'connectors.json'), 'utf8')).items;
  const inuse = mergeInUse({ acora: acora0, engines: [engA, engB], curated });
  const cat = [{ id: 'sup@official', name: 'supabase', description: '데이터베이스·인증·저장소 관리', market: 'official', official: true, installs: 9, version: '1.4.0', rev: '1.4.0', source: 'https://github.com/o/sup', link: 'https://github.com/o/sup' }];
  const B = { ok: true, refreshing: false, ...browseList({ catalogs: [{ engine: { id: 'claude', label: 'Claude' }, items: cat }], registry: [], curated: [], inuse, limit: 12 }) };
  await useFake({ ok: true, ...inuse }, { '|all|12': B, '|all|36': B }); // 36 = U12에서 [더 보기]를 누른 뒤
  await ev(`window.__contents = ${JSON.stringify({ ok: true, item: { name: 'supabase', version: '1.4.0', description: '', mcp: [{ name: 'supabase', type: 'http', target: 'https://mcp.supabase.com/mcp' }], skills: [{ name: 'supabase-postgres' }, { name: 'supabase-auth' }], skipped: { commands: 2, hooks: 1, agents: 0 }, stdio: false } })}; true`);
  await until(`!!document.querySelector('[data-pg-card="cat:claude:sup@official"]')`);
  const pop = (key) => `[data-pg-pop=${S(key)}]`, inc = (sel) => ev(`[...document.querySelectorAll(${S(sel + ' .pg-inc-row')})].map((e) => [...e.children].map((c) => c.textContent).join('=')).join(' / ')`);
  // 계정 커넥터 줄 → 작은 창
  const GM = 'conn:claude:gmail', HG = 'conn:claude:higgsfield';
  await click(row(GM));
  const g = await until(`(() => { const p = document.querySelector(${S(pop(GM))}), r = document.querySelector(${S(row(GM))}); if (!p) return null; const a = p.getBoundingClientRect(), b = r.getBoundingClientRect();
    return { w: Math.round(a.width), near: a.top >= b.bottom && a.top - b.bottom < 12 && a.left >= b.left && a.right <= b.right, fixed: getComputedStyle(p).position, scrim: !!document.querySelector('.bi-back'), p: p.querySelector('.pg-p')?.textContent, ask: !!p.querySelector('[data-pg-ask-slot]'), full: !!p.querySelector('[data-pg-pop-full]') }; })()`);
  const gInc = await inc(pop(GM)), gSw = await has(`${pop(GM)} [data-pg-d-toggle]`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  const esc = !(await has('[data-pg-pop]'));
  await click(row(HG)); await until(`!!document.querySelector(${S(pop(HG))})`);
  const hInc = await inc(pop(HG)), hErr = await text(`${pop(HG)} .am-err`), hBtn = await text(`${pop(HG)} [data-pg-d-manage]`);
  await click(`${pop(HG)} [data-pg-d-manage]`);
  const hOpen = await ev('window.__opened.at(-1)');
  await ev(`document.querySelector('h1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); true`); await sleep(200);
  const outside = !(await has('[data-pg-pop]'));
  r.U13_작은_창_계정_커넥터 = !!g && g.w === 360 && g.near && g.fixed === 'fixed' && !g.scrim && g.p === '메일 찾기·읽기·초안 쓰기' && g.ask && g.full && gInc === '커넥터=Gmail' && !gSw && esc
    && hInc === '커넥터=Higgsfield=연결 안 됨' && hErr === 'HTTP 404' && hBtn === 'Claude에서 관리' && hOpen === ACCT && outside;
  if (!r.U13_작은_창_계정_커넥터) console.log({ g, gInc, gSw, esc, hInc, hErr, hBtn, hOpen, outside });
  // U13t 커넥터 도구 칩
  const chips = (p) => ev(`(() => { const e = document.querySelector(${S(p + ' [data-pg-tools]')}); if (!e) return null; const box = e.querySelector('.pg-tools'), cs = getComputedStyle(box);
    return { lbl: e.querySelector('[data-pg-tools-lbl]').textContent, tip: e.querySelector('[data-pg-tools-lbl]').title, n: e.querySelectorAll('[data-pg-tool]').length, first: e.querySelector('[data-pg-tool]').textContent, ftip: e.querySelector('[data-pg-tool]').title,
      more: e.querySelector('[data-pg-tools-more]')?.textContent || '', mono: /consolas|monospace/i.test(getComputedStyle(e.querySelector('[data-pg-tool]')).fontFamily), max: cs.maxHeight, ov: cs.overflowY, after: !!e.previousElementSibling?.querySelector?.('[data-pg-inc]') }; })()`);
  await click(row(GM)); await until(`!!document.querySelector(${S(pop(GM) + ' [data-pg-tools]')})`);
  const t1 = await chips(pop(GM));
  await click(`${pop(GM)} [data-pg-tools-more]`); await sleep(150);
  const t2 = await chips(pop(GM)), still = await has(pop(GM));
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  await click(row(HG)); await until(`!!document.querySelector(${S(pop(HG))})`);
  const hTools = await has(`${pop(HG)} [data-pg-tools]`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  r.U13t_커넥터_도구 = !!t1 && t1.lbl === '도구 11' && t1.tip === 'Claude가 마지막으로 알려 준 도구' && t1.n === 8 && t1.first === 'gmail_tool_1' && t1.ftip === '메일 찾기' && t1.more === '+3' && t1.mono && t1.max === '132px' && t1.ov === 'auto' && t1.after
    && !!t2 && t2.n === 11 && t2.more === '' && still && !hTools;
  if (!r.U13t_커넥터_도구) console.log({ t1, t2, still, hTools });
  // MCP 줄: 주소 (스위치 없음) · 플러그인 묶음 … → 자세히 보기
  await click(row('mcp:acora:ctx')); await until(`!!document.querySelector(${S(pop('mcp:acora:ctx'))})`);
  const cInc = await inc(pop('mcp:acora:ctx')), cEng = await ev(`[...document.querySelectorAll(${S(pop('mcp:acora:ctx') + ' [data-pg-eng]')})].map((e) => e.textContent).join('+')`);
  const cSw = await has(`${pop('mcp:acora:ctx')} [data-pg-d-toggle]`);
  await shot('10_popup.png');
  await click('[data-pg-more="plugin:demo-kit@official"]'); await click('[data-pg-detail="plugin:demo-kit@official"]');
  await until(`!!document.querySelector(${S(pop('plugin:demo-kit@official'))})`);
  const pInc = await inc(pop('plugin:demo-kit@official')), pMeta = await text(`${pop('plugin:demo-kit@official')} .pg-meta`);
  // 전체 화면 ↔ 창으로 ↔ 목록
  await click('[data-pg-pop-full]');
  const f = await until(`(() => { const e = document.querySelector('[data-pg-full="plugin:demo-kit@official"]'); return e && { list: !!document.querySelector('[data-pg-section]'), name: e.querySelector('h1').textContent, tabs: [...e.querySelectorAll('[data-pg-tab]')].map((t) => t.textContent + (t.disabled ? ':x' : '') + (t.classList.contains('on') ? ':on' : '')).join(),
    side: [...e.querySelectorAll('[data-pg-side]')].map((s) => s.dataset.pgSide + '=' + s.querySelector('.pg-side-v').textContent).join(' / '), sw: !!e.querySelector('[data-pg-d-toggle]'), ask: !!e.querySelector('[data-pg-ask-slot]') }; })()`);
  const fInc = await inc('[data-pg-full]');
  await shot('11_full.png');
  await click('[data-pg-small]');
  const small = await until(`!!document.querySelector(${S(pop('plugin:demo-kit@official'))}) && !document.querySelector('[data-pg-full]') && !!document.querySelector('[data-pg-section="inuse"]')`);
  await click('[data-pg-pop-full]'); await until(`!!document.querySelector('[data-pg-full]')`); await click('[data-pg-back]');
  const back = await until(`!document.querySelector('[data-pg-full]') && !document.querySelector('[data-pg-pop]') && !!document.querySelector('[data-pg-section="inuse"]')`);
  r.U13_MCP_플러그인_전체_화면 = cInc === 'MCP=ctx / 주소=https://ctx.example.com/mcp' && cEng === 'Claude+GPT' && !cSw
    && pInc === 'MCP=demo-web=로그인 필요 / 주소=https://mcp.example.com/mcp / 스킬=demo-summary / 엔진 전용=명령 1 · 훅 1' && pMeta === '플러그인'
    && !!f && !f.list && f.name === 'demo-kit' && f.tabs === '' /* 탭 줄 없음 (권한 탭 없앰, 12-01) */ && f.side === '출처=official / 쓰는 곳=Claude / 버전=1.2.0' && f.sw && f.ask && fInc === pInc && !!small && !!back;
  if (!r.U13_MCP_플러그인_전체_화면) console.log({ cInc, cEng, cSw, pInc, pMeta, f, fInc, small, back });
  // 둘러보기 카드 → 받아서 안에 든 것 → [추가] → 창 닫힘
  const CK = 'cat:claude:sup@official';
  await click(`[data-pg-card=${S(CK)}]`); await until(`!!document.querySelector(${S(pop(CK))})`);
  const b0 = await text(`${pop(CK)} .pg-inc`);
  const b1 = await until(`(() => { const t = [...document.querySelectorAll(${S(pop(CK) + ' .pg-inc-row')})].map((e) => [...e.children].map((c) => c.textContent).join('=')).join(' / '); return t.startsWith('커넥터=') && t; })()`);
  const bLink = await ev(`document.querySelector(${S(pop(CK) + ' [data-pg-d-link]')})?.textContent`), bEng = await ev(`document.querySelector(${S(pop(CK))}).textContent.includes('넣을 곳')`);
  await shot('12_browse_popup.png');
  await ev(`window.__posts = []; true`); await click(`${pop(CK)} [data-pg-d-add]`);
  const closed = await until(`!document.querySelector('[data-pg-pop]')`);
  r.U13_둘러보기_카드 = b0 === '불러오는 중' && b1 === '커넥터=supabase · 엔진에서 / 스킬=supabase-postgres · supabase-auth / 엔진 전용=명령 2 · 훅 1' && bLink === 'GitHub' && bEng
    && (await ev('JSON.stringify(window.__posts)')) === JSON.stringify([{ action: 'catalog-add', key: CK }]) && !!closed;
  if (!r.U13_둘러보기_카드) console.log({ b0, b1, bLink, bEng, posts: await ev('JSON.stringify(window.__posts)'), closed });

  // U16 [Ask]: 계정 커넥터(링크 없음) = 버튼 없음 · 둘러보기 카드(GitHub 링크) = 버튼 → 대화 고르기 → 새 대화 → 입력칸에 물음 글 (보내지 않음)
  await click(row(GM)); await until(`!!document.querySelector(${S(pop(GM))})`);
  const noAsk = await ev(`(() => { const p = document.querySelector(${S(pop(GM))}); return !!p.querySelector('[data-pg-ask-slot]') && !p.querySelector('[data-pg-ask]'); })()`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  await ev(`(() => { window.__att = []; window.__open = []; window.__urls = [];
    window.addEventListener('acora:attach', (e) => window.__att.push(e.detail)); window.addEventListener('mmp:open-conv', (e) => window.__open.push(e.detail.id));
    const f = window.fetch; window.__askFetch = f; // 새 대화 만들기만 가짜 (시험 서버에 대화를 남기지 않음), 나머지는 그대로
    window.fetch = (u, o) => { window.__urls.push((o?.method || 'GET') + ' ' + String(u)); return String(u) === '/api/convs' && o?.method === 'POST' ? Promise.resolve(new Response(JSON.stringify({ ok: true, conv: { id: 'CONV-ask' } }), { status: 201, headers: { 'content-type': 'application/json' } })) : f(u, o); };
    return true; })()`);
  await click(`[data-pg-card=${S(CK)}]`); await until(`!!document.querySelector(${S(pop(CK) + ' [data-pg-ask]')})`);
  const askBtn = await ev(`(() => { const b = document.querySelector(${S(pop(CK) + ' [data-pg-ask]')}); return b.textContent + '|' + !!b.querySelector('svg') + '|' + b.title; })()`);
  await click(`${pop(CK)} [data-pg-ask]`);
  const picker = await until(`!!document.querySelector('[data-conv-picker] [data-pick-agent="default"]') && !!document.querySelector(${S(pop(CK))})`);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`); await sleep(200);
  const escPick = await ev(`!document.querySelector('[data-conv-picker]') && !!document.querySelector(${S(pop(CK))})`);
  await click(`${pop(CK)} [data-pg-ask]`); await until(`!!document.querySelector('[data-conv-picker] [data-pick-agent="default"]')`);
  await ev(`document.querySelector('[data-pick-agent="default"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); true`); // 고르기 안을 눌러도 창이 안 닫힘
  await click('[data-pick-agent="default"]'); await until(`!!document.querySelector('[data-pick-new]')`);
  await click('[data-pick-new]');
  const asked = await until(`window.__att.length > 0 && !document.querySelector('[data-pg-pop]') && !document.querySelector('[data-conv-picker]')`);
  const att = await ev('JSON.stringify(window.__att)'), opened = await ev('window.__open.join()'), sent = await ev(`window.__urls.filter((u) => /^POST .api.convs/.test(u)).join()`); // 대화 쪽 요청 = 새 대화 만들기 하나 (글 보내기 없음)
  await ev(`window.fetch = window.__askFetch; true`);
  r.U16_Ask = noAsk && askBtn === 'Ask|true|대화를 골라 물어보기 (입력칸에 놓음)' && !!picker && escPick && !!asked && att === JSON.stringify([{ convId: 'CONV-ask', text: 'https://github.com/o/sup 이게 뭐야? 설치는 어떻게 해?' }]) && opened === 'CONV-ask' && sent === 'POST /api/convs';
  if (!r.U16_Ask) console.log({ noAsk, askBtn, picker, escPick, asked, att, opened, sent });
  await shot('15_ask.png');

  // U15 다른 모델에서도 쓰기: GPT에만 있는 '보고서요약' → … → 'Claude에서도 쓰기' · 가리킨 뒤 = Claude 라벨 점선 + 메뉴 체크
  const SK = 'skill:c:/g/보고서요약', BOTH = 'skill:c:/s/리뷰분석', linkMenu = (key) => ev(`[...document.querySelectorAll(${S(`[data-pg-link=${S(key)}]`)})].map((e) => e.textContent + ':' + e.dataset.engine + ':' + e.dataset.on).join()`);
  await click(`[data-pg-more=${S(BOTH)}]`); const mBoth = await linkMenu(BOTH); await click(`[data-pg-more=${S(BOTH)}]`);
  await click(`[data-pg-more=${S(SK)}]`); const m0 = await linkMenu(SK);
  await ev(`window.__posts = []; true`); await click(`[data-pg-link=${S(SK)}]`); await sleep(300);
  const lPost = await ev('JSON.stringify(window.__posts)'), lab0 = await lab(SK);
  await useFake({ ok: true, ...mergeInUse({ acora: acora0, engines: [engA, engB], curated, links: [{ kind: 'skill', path: 'c:\\g\\보고서요약', engines: ['claude'] }] }) }, { '|all|12': B, '|all|36': B });
  const dash = await until(`(() => { const e = document.querySelector(${S(row(SK) + ' [data-pg-eng-link="claude"]')}); return e && getComputedStyle(e).borderTopStyle + '|' + e.textContent + '|' + e.title; })()`);
  const lab1 = await lab(SK), solid = await ev(`[...document.querySelectorAll(${S(row(SK) + ' [data-pg-eng]:not([data-pg-eng-link])')})].map((e) => e.textContent).join()`);
  await click(`[data-pg-more=${S(SK)}]`); const m1 = await linkMenu(SK), chk = await ev(`!!document.querySelector(${S(`[data-pg-link=${S(SK)}] svg`)})`);
  await ev(`window.__posts = []; true`); await click(`[data-pg-link=${S(SK)}]`); await sleep(300);
  const lPost2 = await ev('JSON.stringify(window.__posts)');
  await shot('16_link.png');
  await useFake(fake([engA])); await until(`!document.querySelector('[data-pg-engine]')`);
  await click(`[data-pg-more=${S(BOTH)}]`); const one = await ev(`document.querySelectorAll('[data-pg-link], [data-pg-eng-link]').length`); await click(`[data-pg-more=${S(BOTH)}]`);
  r.U15_다른_모델에서도_쓰기 = mBoth === '' && m0 === 'Claude에서도 쓰기:claude:false' && lPost === JSON.stringify([{ action: 'skill-link', path: 'C:/g/보고서요약', engine: 'claude', on: true }]) && lab0 === 'GPT'
    && dash === 'dashed|Claude|원본 폴더를 가리켜 같이 씀 (사본 없음)' && lab1 === 'Claude+GPT' && solid === 'GPT' && m1 === 'Claude에서도 쓰기:claude:true' && chk && lPost2 === JSON.stringify([{ action: 'skill-link', path: 'C:/g/보고서요약', engine: 'claude', on: false }]) && one === 0;
  if (!r.U15_다른_모델에서도_쓰기) console.log({ mBoth, m0, lPost, lab0, dash, lab1, solid, m1, chk, lPost2, one });
}

// U8 이모지 없음
const emoji = await ev(`/\\p{Extended_Pictographic}/u.test(document.querySelector('[data-plugins-page]').textContent)`);
r.U8_이모지_없음 = !emoji;
await useFake(null);

await cleanup();
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
