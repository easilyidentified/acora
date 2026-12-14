// 바깥 주소 아티팩트 화면 시험 (v8, docs/specs/next-build-v8.md 3절). CDP · headless Edge. 진짜 claude 없음 (서버 API로 url 항목을 만들어 둠)
//   실행: node tests/run.mjs ext_art_ui   (먼저 npx vite build)
// E1 대화 acora: 링크 = 카드 (url = 지구 + 호스트 + ↗ · html = 차트, 종류는 서버 기록) → 누르면 대화 옆 창 (탭 안 바뀜) · '앱 안에서 열 수 없는 페이지' · [기본 브라우저에서 열기]·머리 ↗ = window.open 그 주소 · 링크 복사
// E2 대화의 html 저장본 링크 → 같은 옆 창 (저장본 /raw iframe, 탭 안 열림)
// E3 채팅 옆 창 목록 줄 = 지구 + 호스트 → 옆 창
// E4 agent 칸 줄 = 지구 + 호스트 ('외부 주소' 글 없음) · 우클릭 = 6개 · 구분선 2개 순서 · 툴팁 · 링크 복사 = 클립보드 · 원본 두 항목 = 같은 주소 엶
// E5 이름 바꾸기 → 작은 창 → 목록 이름 바뀜 · 같은 주소 다시 추가 = 항목 그대로 · 사람이 바꾼 이름 유지
// E6 탭으로 열기 = 같은 UrlView (claude.ai = 띄울 수 없음 쪽) · 띄울 수 있는 주소(webcheck 가짜) = iframe
// E7 목록에서 빼기 → 확인 창 '목록에서 빼기' · '원본은 그대로' → 줄 사라짐 · 탭 닫힘 · 서버 404
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const SHOTS = process.env.SHOTS || '';
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ...j, status: r.status }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const rclick = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect();
  return !e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + b.width * 0.55, clientY: b.top + b.height / 2 })); })()`);
// 메뉴 줄 = 글 또는 '-'(구분선) 순서 그대로 · 툴팁 · ↗ 표시
const menuRows = () => ev(`(() => { const m = document.querySelector('[data-item-menu]'); return m && [...m.children].map((x) => (x.getAttribute('role') === 'separator' ? '-' : x.textContent.trim())); })()`);
const menuTips = () => ev(`(() => { const m = document.querySelector('[data-item-menu]'); return m && Object.fromEntries([...m.querySelectorAll('[data-item-act]')].map((b) => [b.dataset.itemAct, { tip: b.title || '', out: b.querySelectorAll('svg').length === 2 }])); })()`);
const tabOn = () => ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent · 대화 · url 항목(claude.ai) · html 항목 · 띄울 수 있는 url 항목(가짜 webcheck)
const ag = (await api('POST', '/api/agents', { as: ME, name: '리서치' + Date.now().toString(36).slice(-4), role: '시험' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv;
const URL1 = 'https://claude.ai/public/artifacts/acora-ext-test', EMB = 'https://embed.invalid/page';
const U = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'url', title: '남성 뷰티 시장 대시보드', url: URL1 })).dashboard;
const HT = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'html', title: '원문 표: 시장 규모 2020~2026', html: '<!DOCTYPE html><html><body><h1>표</h1></body></html>' })).dashboard;
const E = (await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'url', title: '띄울 수 있는 페이지', url: EMB })).dashboard;
if (!U || !HT || !E) { console.log('준비 실패', { U, HT, E }); process.exit(1); }

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.chatSidePanel'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); localStorage.setItem('acora.agentPage.artView', 'list'); localStorage.setItem('acora.chatSidePanel.view', 'list'); true`);
await go(`${BASE}/?mode=agent`);
// 가로채기: 기본 브라우저로 열기(window.open) · 클립보드 · webcheck(EMB만 띄울 수 있음)
await ev(`(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true });
  const f = window.fetch; window.fetch = (u, o) => (String(u).startsWith('/api/webcheck') && decodeURIComponent(String(u)).includes(${JSON.stringify(EMB)}) ? Promise.resolve(new Response('{"ok":true,"embeddable":true}', { headers: { 'content-type': 'application/json' } })) : f(u, o));
  return true; })()`);
const lastOpened = () => ev(`window.__opened.at(-1) || null`);
const pane = `[data-pane="conv:${conv.id}"]`;
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
const TEXT = `대시보드를 만들어 아티팩트 칸에 넣었습니다.\n\n[남성 뷰티 시장 대시보드](acora:artifact/${ag.id}/${U.id})\n\n원문 표는 앱 안에서 바로 보도록 따로 저장했습니다.\n\n[원문 표: 시장 규모 2020~2026](acora:artifact/${ag.id}/${HT.id})`;
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MX1', authorType: 'agent', author: 'AI', text: TEXT, createdAt: new Date().toISOString() } })} })); true`);

// E1 대화 카드 → 옆 창
const msg = `${pane} [data-msg="MX1"]`, uc = `${msg} [data-acora="artifact:${U.id}"]`, hc = `${msg} [data-acora="artifact:${HT.id}"]`;
const cards = await until(`(() => { const u = document.querySelector('${uc}'), h = document.querySelector('${hc}'); if (!u || !h || u.dataset.acoraKind !== 'url' || h.dataset.acoraKind !== 'html') return null;
  return { uHost: u.querySelector('[data-k~=cm-art-host]')?.textContent, uSvg: u.querySelectorAll('svg').length, uTitle: u.querySelector('b').textContent, hHost: !!h.querySelector('[data-k~=cm-art-host]'), card: u.matches('[data-k~=cm-art-card]') && h.matches('[data-k~=cm-art-card]') }; })()`);
r.E1_카드_지구호스트 = !!cards && cards.uHost === undefined && cards.uSvg === 0 /* 12-13 T4b 주인: 카드 = 제목만 (종류 아이콘·주소 없음, 종류는 data-acora-kind) */ && cards.uTitle === '남성 뷰티 시장 대시보드' && !cards.hHost && cards.card;
if (!r.E1_카드_지구호스트) console.log('카드', cards);
const tab0 = await tabOn();
await click(uc);
const win = `${pane} [data-dash-win="${U.id}"]`;
const w1 = await until(`(() => { const w = document.querySelector('${win}'); const v = w?.querySelector('[data-url-view="blocked"]'); if (!v) return null;
  return { h3: v.querySelector('h3')?.textContent, btn: v.querySelector('[data-url-out]')?.textContent, host: w.querySelector('[data-k~=uv-host]')?.textContent, title: w.querySelector('[data-k~=cm-art-title]')?.textContent, on: document.querySelector('${uc}').matches('[data-k~=on]'),
    more: !!w.querySelector('[data-art-more]'), copy: !!w.querySelector('[data-copy-link]'), close: !!w.querySelector('[data-art-back]') }; })()`);
r.E1_옆창_열수없음 = !!w1 && w1.h3 === '앱 안에서 열 수 없는 페이지' && w1.btn === '기본 브라우저에서 열기' && w1.host === 'claude.ai' && w1.title === '남성 뷰티 시장 대시보드' && w1.on
  && w1.more && w1.copy && w1.close && (await tabOn()) === tab0 && tab0 === `conv:${conv.id}`;
if (!r.E1_옆창_열수없음) console.log('옆 창', w1, tab0, await tabOn());
await sleep(300); await shot('side_window.png');
await click(`${win} [data-url-out]`); const o1 = await lastOpened();
await click(`${win} [data-art-more]`); r.E1_더보기_기본브라우저 = (await until(`document.querySelector('[data-open-out]')?.textContent`, 3000)) === '기본 브라우저에서 열기'; // 12-13 주인: ⋯ 안
await click(`[data-open-out]`); const o2 = await lastOpened();
await click(`${win} [data-copy-link]`); const c1 = await until(`window.__copied`, 2000);
r.E1_기본브라우저_링크복사 = o1 === URL1 && o2 === URL1 && c1 === URL1 && (await ev(`window.__opened.length`)) === 2;

// E2 html 저장본 링크 → 같은 옆 창 (탭 안 열림)
await click(hc);
const w2 = await until(`(() => { const f = document.querySelector('${pane} [data-dash-win="${HT.id}"] iframe[data-k~=cm-art-frame]'); return f && { src: f.getAttribute('src'), sb: f.getAttribute('sandbox'), n: document.querySelectorAll('${pane} [data-k~=aw-artpanel]').length }; })()`);
r.E2_html저장본_옆창 = !!w2 && w2.src.includes(`/api/dashboards/${HT.id}/raw`) && w2.sb === 'allow-scripts' && w2.n === 1 && (await tabOn()) === `conv:${conv.id}` && !(await ev(`!!document.querySelector('[data-tab="dash:${HT.id}"]')`));
await click(`${pane} [data-dash-win] [data-art-back]`);

// E3 채팅 옆 창 목록 줄
const panel = `${pane} [data-side-panel]`;
if (await ev(`document.querySelector('${pane} [data-side-toggle]').getAttribute('aria-expanded') !== 'true'`)) await click(`${pane} [data-side-toggle]`); // 아티팩트를 열면 옆 창이 이미 열림 (S1 B-U2)
await until(`!!document.querySelector('${panel} [data-side-tab="arts"]')`); await click(`${panel} [data-side-tab="arts"]`);
const row3 = await until(`(() => { const b = document.querySelector('${panel} [data-art-item="${U.id}"]'); return b && { host: b.querySelector('[data-art-host]')?.textContent, icon: !!b.querySelector('svg') }; })()`);
await click(`${panel} [data-art-item="${U.id}"]`);
r.E3_옆창목록_지구호스트_옆창 = !!row3 && row3.host === 'claude.ai' && !row3.icon /* 12-14 T6: 제목만 */ && !!(await until(`!!document.querySelector('${win} [data-url-view="blocked"]')`)) && (await tabOn()) === `conv:${conv.id}`;
await sleep(300); await shot('side_window_list.png');
await click(`${pane} [data-dash-win] [data-art-back]`);
await click(`${panel} [data-side-close]`);

// E4 agent 칸 줄 + 우클릭
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const pp = `[data-pane="project:${ag.id}"]`, ur = `${pp} [data-k~=pp-dashrow][data-dash="${U.id}"]`;
const row4 = await until(`(() => { const e = document.querySelector('${ur}'); return e && { host: e.querySelector('[data-dash-host]')?.textContent, icon: !!e.querySelector('svg:not([data-k~=ib] svg)'), old: e.textContent.includes('외부 주소') }; })()`, 10000);
const hrow = await ev(`(() => { const e = document.querySelector('${pp} [data-k~=pp-dashrow][data-dash="${HT.id}"]'); return e && { host: !!e.querySelector('[data-dash-host]'), icon: !!e.querySelector('svg:not([data-k~=ib] svg)') }; })()`);
r.E4_줄_지구호스트 = !!row4 && row4.host === 'claude.ai' && !row4.icon && !row4.old && !!hrow && !hrow.host && !hrow.icon; // 12-14: 제목만 (종류 아이콘 없음)
await rclick(ur);
const rows = await until(`!!document.querySelector('[data-item-menu]')`, 3000) && await menuRows();
const tips = await menuTips();
r.E4_우클릭_6개_구분선2 = (rows || []).join('|') === '기본 브라우저에서 열기|링크 복사|-|이름 바꾸기|목록에서 빼기|-|앱에서 원본 이름 바꾸기|앱에서 원본 제거하기';
r.E4_툴팁_밖으로표시 = !!tips && tips.rename?.tip === 'Acora에 보이는 이름만' && tips.unlist?.tip === '원본은 그대로' && tips['src-rename']?.tip === '원본 사이트를 기본 브라우저로 엽니다' && tips['src-remove']?.tip === '원본 사이트를 기본 브라우저로 엽니다'
  && tips['src-rename'].out && tips['src-remove'].out && !tips.ext.out && !tips.copy.out && (await ev(`document.querySelector('[data-item-act="src-remove"]').matches('[data-k~=im-del]')`));
if (!r.E4_우클릭_6개_구분선2 || !r.E4_툴팁_밖으로표시) console.log('메뉴', rows, tips);
await sleep(300); await shot('agent_menu.png');
await ev(`window.__copied = null; true`);
await click('[data-item-menu] [data-item-act="copy"]');
const c4 = await until(`window.__copied`, 2000);
const n0 = await ev(`window.__opened.length`);
await rclick(ur); await until(`!!document.querySelector('[data-item-menu]')`, 3000); await click('[data-item-menu] [data-item-act="ext"]');
await rclick(ur); await until(`!!document.querySelector('[data-item-menu]')`, 3000); await click('[data-item-menu] [data-item-act="src-rename"]');
await rclick(ur); await until(`!!document.querySelector('[data-item-menu]')`, 3000); await click('[data-item-menu] [data-item-act="src-remove"]');
const opened4 = await ev(`window.__opened.slice(${n0})`);
r.E4_링크복사_원본두항목_같은주소 = c4 === URL1 && opened4.length === 3 && opened4.every((u) => u === URL1) && (await tabOn()) === `project:${ag.id}` && (await ev(`!!document.querySelector('${ur}')`));

// E5 이름 바꾸기 → 목록 이름 · 같은 주소 다시 추가 = 그 항목 그대로, 이름 유지
await rclick(ur); await until(`!!document.querySelector('[data-item-menu]')`, 3000); await click('[data-item-menu] [data-item-act="rename"]');
const dlg = await until(`(() => { const d = document.querySelector('[data-rename-ask]'); return d && { val: d.querySelector('[data-rename-input]').value, off: d.querySelector('[data-rename-ok]').disabled, r: getComputedStyle(d).borderRadius }; })()`, 3000);
await ev(`(() => { const i = document.querySelector('[data-rename-input]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '내가 바꾼 이름'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await sleep(100); await click('[data-rename-ok]');
const renamed = await until(`!document.querySelector('[data-rename-ask]') && document.querySelector('${ur} [data-k~=pp-dashrow-t]')?.textContent === '내가 바꾼 이름'`, 6000);
const again = await api('POST', `/api/projects/${ag.id}/dashboards`, { as: ME, kind: 'url', title: 'AI가 다시 지은 이름', url: URL1 });
await sleep(800);
const same = await ev(`document.querySelectorAll('${pp} [data-k~=pp-dashrow]').length === 3 && document.querySelector('${ur} [data-k~=pp-dashrow-t]')?.textContent === '내가 바꾼 이름'`);
r.E5_이름바꾸기_다시추가_유지 = !!dlg && dlg.val === '남성 뷰티 시장 대시보드' && dlg.off && dlg.r === '18px' && !!renamed && again.dashboard?.id === U.id && again.dashboard?.title === '내가 바꾼 이름' && same;
if (!r.E5_이름바꾸기_다시추가_유지) console.log('이름', dlg, renamed, again.dashboard, same);

// E6 탭 = 같은 UrlView · 띄울 수 있는 주소 = iframe
await click(ur);
const tp = `[data-pane="dash:${U.id}"]`;
const t6 = await until(`(() => { const p = document.querySelector('${tp}'); const v = p?.querySelector('[data-url-view="blocked"]'); return v && { h3: v.querySelector('h3').textContent, host: p.querySelector('[data-k~=db-bar] [data-k~=uv-host]')?.textContent, copy: !!p.querySelector('[data-k~=db-bar] [data-copy-link]'), more: p.querySelector('[data-k~=db-bar]').lastElementChild.matches('[data-item-more]') }; })()`);
r.E6_탭_같은부품 = !!t6 && t6.h3 === '앱 안에서 열 수 없는 페이지' && t6.host === 'claude.ai' && t6.copy && t6.more && (await tabOn()) === `dash:${U.id}`;
await sleep(300); await shot('tab.png');
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
await until(`!!document.querySelector('${pp} [data-k~=pp-dashrow][data-dash="${E.id}"]')`);
await click(`${pp} [data-k~=pp-dashrow][data-dash="${E.id}"]`);
const f6 = await until(`(() => { const f = document.querySelector('[data-pane="dash:${E.id}"] iframe[data-url-view="frame"]'); return f && f.getAttribute('src'); })()`);
r.E6_띄울수있음_iframe = f6 === EMB;

// E7 목록에서 빼기 → 확인 창 → 줄·탭 사라짐 · 서버 404
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
await until(`!!document.querySelector('${ur}')`);
await rclick(ur); await until(`!!document.querySelector('[data-item-menu]')`, 3000); await click('[data-item-menu] [data-item-act="unlist"]');
const a7 = await until(`(() => { const a = document.querySelector('[data-del-ask="artifact"]'); return a && { h: a.querySelector('h4').textContent, p: a.querySelector('p').textContent, ok: a.querySelector('[data-del-ok]').textContent }; })()`, 3000);
await click('[data-del-ask] [data-del-ok]');
const gone = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${ur}') && !document.querySelector('[data-tab="dash:${U.id}"]')`, 6000);
const g404 = (await api('GET', `/api/dashboards/${U.id}?${Q}&meta=1`)).status;
r.E7_목록에서빼기 = !!a7 && a7.h === "'내가 바꾼 이름'을 목록에서 뺄까요?" && a7.p === '원본은 그대로' && a7.ok === '빼기' && !!gone && g404 === 404;
if (!r.E7_목록에서빼기) console.log('빼기', a7, gone, g404);

const keys = Object.keys(r), pass = keys.filter((k) => r[k]).length;
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${pass}/${keys.length} 통과`);
ws.close();
process.exit(pass === keys.length ? 0 : 1);
