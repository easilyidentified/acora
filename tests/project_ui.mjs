// agent 탭(2×2: 대화 · Automation / 아티팩트 · 작업 폴더)·아티팩트 탭·공유 화면 시험 (CDP, headless Edge). 계약 docs/CONTRACT_project_dashboard_1121.md 4·5절
// 실서버(4200)에 쓰지 말 것: 시험 서버 + 시험 창을 먼저 띄운 뒤 실행
//   저장소: 임시 폴더에 사람 @나·@동료 (tests/run.mjs가 seedStore로 깜)
//   빌드:   npx vite build
//   서버:   PORT=4315 ACORA_DATA_DIR=<임시 폴더> DIST_DIR=<임시 dist> CLAUDE_BIN=<없는 경로> node server.mjs
//   창:     msedge --headless=new --remote-debugging-port=9338 --user-data-dir=<임시> --window-size=1500,950 about:blank
//   실행:   BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/project] node tests/project_ui.mjs
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
const onEvent = new Map(); // CDP 알림 (Fetch.requestPaused: 가짜 /api/automations)
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method && onEvent.has(d.method)) onEvent.get(d.method)(d.params); });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return Array.isArray(j) ? j : { status: r.status, ...j }; };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false }); // headless 창 크기 고정
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const type = (sel, text) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const w = e.closest('[data-lmd]')?.cmView; if (w) { w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: ${JSON.stringify(text)} } }); return true; } const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const enter = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`);
const r = {};

// 준비: 시험 프로젝트 + @동료 공유 + html 대시보드
const name = 'UI시험' + Date.now().toString(36).slice(-4);
const pj = (await api('POST', '/api/agents', { as: '@나', name, role: '화면 시험', visibility: 'public' })).agent;
const sh = await api('PUT', `/api/projects/${pj.id}/share`, { as: '@나', members: ['@동료'] });
const html = '<!doctype html><meta charset="utf-8"><body style="font:16px sans-serif;padding:20px"><h2>매출 현황</h2><table border="1" cellpadding="6"><tr><th>월</th><th>매출</th></tr><tr><td>10월</td><td>1,200만</td></tr><tr><td>11월</td><td>1,540만</td></tr></table><p id="js"></p><script>document.getElementById("js").textContent="스크립트 실행됨"</script>';
const hd = (await api('POST', `/api/projects/${pj.id}/dashboards`, { as: '@나', kind: 'html', title: '매출 현황', html })).dashboard;
r.준비 = !!pj && sh.status === 200 && !!hd;
if (!r.준비) { console.log({ pj, sh, hd }); process.exit(1); }

// 1. 주인: 프로젝트 클릭 → project 탭 (그룹 칩 포함)
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`);
const pane = `[data-pane="project:${pj.id}"]`;
r.프로젝트탭 = !!(await until(`(() => { const p = document.querySelector('${pane}'); return p && p.style.display === 'flex' && !!p.querySelector('[data-k~=pp-new]') && !!p.querySelector('[data-k~=ag-grid]'); })()`))
  && (await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${pj.id}'`));
await sleep(500);
await shot('1_project_owner.png');

// 1b. 칸 (12-01 G4 · 12-02 F7): CSS grid 2×2 — 윗줄 대화 · Automation, 아랫줄 아티팩트 · 작업 폴더 (줄마다 머리 높이 같음). 머리 = 아이콘 + 한 단어. Automation API 없음(404) = 빈 칸
const boxes = () => ev(`[...document.querySelectorAll('${pane} [data-k~=ag-grid] > [data-k~=ag-box]')].map((b) => { const r = b.getBoundingClientRect(), c = b.querySelector('[data-k~=ag-cap]'); return { k: b.dataset.box, x: Math.round(r.left), y: Math.round(r.top), h: Math.round(r.height), capY: Math.round(c.getBoundingClientRect().top), cap: [...c.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() }; })`);
const b0 = await boxes();
const pageH0 = await ev(`document.querySelector('${pane} [data-k~=pp-center]').scrollHeight`);
const [bc, ba, bd, bf] = b0;
r.칸_배치 = b0.length === 4 && b0.map((b) => b.k).join() === 'conv,auto,artifact,work' && b0.map((b) => b.cap).join() === '대화,자동화,아티팩트,작업 폴더'
  && bc.capY === ba.capY && bd.capY === bf.capY && bd.capY > bc.capY // 줄마다 머리 높이 같음
  && ba.x > bc.x && bd.x === bc.x && bf.x === ba.x && b0.every((b) => Math.abs(b.h - bc.h) <= 1) && bc.h >= 200
  && !!(await ev(`!!document.querySelector('${pane} [data-box="artifact"] [data-k~=ag-cap] [data-k~=ag-adddash][aria-label="주소로 추가"]') && !document.querySelector('${pane} [data-box="wf"], ${pane} [data-box="board"]') && !document.querySelector('${pane} [data-box="auto"] [data-auto]')`));
if (!r.칸_배치) console.log('칸 배치', b0);
// 1b-2. 미니멀: 칸 테두리·배경 없음 (여백 + 제목만, 12-14 T7 시안 v3: 가운데 구분선도 없음 = 선 대신 밝기)
const flat = await ev(`(() => { const bx = [...document.querySelectorAll('${pane} [data-k~=ag-grid] > [data-k~=ag-box]')], g = document.querySelector('${pane} [data-k~=ag-grid]');
  const noBox = bx.every((b) => { const cs = getComputedStyle(b); return ['Top', 'Right', 'Bottom', 'Left'].every((s) => cs['border' + s + 'Width'] === '0px') && /rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor); });
  const line = (p) => { const cs = getComputedStyle(g, p); return cs.content !== 'none' && (cs.width === '1px' || cs.height === '1px'); };
  return { noBox, lines: !line('::before') && !line('::after'), tabJoin: (() => { const t = document.querySelector('[data-k~=aw-tab][data-k~=on]'), p = document.querySelector('[data-k~=aw-pane]:not([hidden]), [data-k~=aw-main]'); return !!t && getComputedStyle(t).backgroundColor === getComputedStyle(document.body).getPropertyValue('--a-box') || (t && getComputedStyle(t).backgroundColor !== getComputedStyle(document.querySelector('[data-k~=aw-top]')).backgroundColor); })() }; })()`);
r.칸_테두리배경없음 = !!flat && flat.noBox && flat.lines; r.탭_본문이어짐 = !!flat?.tabJoin;
if (!r.칸_테두리배경없음) console.log('칸 미니멀', flat);
// 1c. 목록이 넘쳐도 칸·페이지 높이 그대로, 칸 안에서 스크롤
for (let i = 0; i < 30; i++) await api('POST', '/api/convs', { as: '@나', projectId: pj.id });
await until(`document.querySelectorAll('${pane} [data-box="conv"] [data-k~=pp-conv]').length >= 20`);
const b1 = await boxes();
const scroll = await ev(`(() => { const l = document.querySelector('${pane} [data-box="conv"] [data-k~=ag-list]'); const cs = getComputedStyle(l); return { sh: l.scrollHeight, ch: l.clientHeight, ov: cs.overflowY }; })()`);
const pageH1 = await ev(`document.querySelector('${pane} [data-k~=pp-center]').scrollHeight`);
const rowHs = await ev(`[...new Set([...document.querySelectorAll('${pane} [data-box="conv"] [data-k~=pp-conv]')].map((e) => Math.round(e.getBoundingClientRect().height)))]`); // 줄은 눌리지 않음 (시안 row h-10, S6)
r.칸_고정높이_안쪽스크롤 = b1.length === 4 && b1.every((b, i) => Math.abs(b.h - b0[i].h) <= 1) && scroll.sh > scroll.ch && /auto|scroll/.test(scroll.ov) && pageH1 === pageH0 && rowHs.join() === '40';
if (!r.칸_고정높이_안쪽스크롤) console.log({ b0, b1, scroll, pageH0, pageH1, rowHs });
// 1d. 좁은 창(900px 미만): 1열, 칸마다 같은 고정 높이
await call('Emulation.setDeviceMetricsOverride', { width: 860, height: 950, deviceScaleFactor: 1, mobile: false });
await sleep(400);
const bn = await boxes();
r.좁은창_1열 = bn.length === 4 && bn.every((b) => b.x === bn[0].x && Math.abs(b.h - bn[0].h) <= 1) && bn[1].y > bn[0].y && bn[2].y > bn[1].y && bn[3].y > bn[2].y;
if (!r.좁은창_1열) console.log('narrow', bn);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await sleep(300);
// 1d-2. (S4 C9 시안 AgentPage) 바깥 스크롤 없음 · 칸 격자가 남은 높이를 채움(아래 여백 32) · 입력칸 자리 124 미리 비움 · 아티팩트 줄 끝 = ⋯(새 창 단추 없음) · 크게 보기도 같은 높이
const lay = await ev(`(() => { const c = document.querySelector('${pane} [data-k~=pp-center]'), g = c.querySelector('[data-k~=ag-grid]'), n = c.querySelector('[data-k~=pp-new]'), row = c.querySelector('[data-k~=pp-dashrow]');
  return { ov: getComputedStyle(c).overflowY, fit: c.scrollHeight <= c.clientHeight + 1, gap: Math.round(c.getBoundingClientRect().bottom - g.getBoundingClientRect().bottom), newH: Math.round(n.getBoundingClientRect().height),
    more: !!row?.querySelector('[data-item-more]'), win: !!row?.querySelector('[aria-label="새 창"]'), gh: Math.round(g.getBoundingClientRect().height) }; })()`);
await click(`${pane} [data-big-btn="work"]`);
await sleep(700);
const lay2 = await ev(`(() => { const g = document.querySelector('${pane} [data-k~=ag-grid]'), b = g.querySelector('[data-box="work"]'); return { gh: Math.round(g.getBoundingClientRect().height), bh: Math.round(b.getBoundingClientRect().height), others: [...g.querySelectorAll(':scope > [data-box]:not([data-box="work"])')].every((e) => getComputedStyle(e).display === 'none') }; })()`);
await click(`${pane} [data-big-btn="work"]`);
await sleep(500);
r.C9_높이_채움_자리124 = !!lay && lay.ov === 'hidden' && lay.fit && Math.abs(lay.gap - 32) <= 2 && lay.newH === 124 && lay.more && !lay.win && lay.gh > 300
  && !!lay2 && lay2.gh === lay.gh && Math.abs(lay2.bh - lay.gh) <= 1 && lay2.others;
if (!r.C9_높이_채움_자리124) console.log('C9', lay, lay2);
// 1e. 이름: 화면에 '대시보드' 글자 없음 (agent 페이지·탭 띠·툴팁)
const noDash = (sel) => ev(`(() => { const p = document.querySelector(${JSON.stringify(sel)}); if (!p) return false;
  const t = (p.innerText || '') + [...p.querySelectorAll('[title],[aria-label],[placeholder]')].map((e) => (e.title || '') + (e.getAttribute('aria-label') || '') + (e.getAttribute('placeholder') || '')).join(' ') + (document.querySelector('[data-k~=aw-tabs]')?.innerText || '');
  return !t.includes('대시보드'); })()`);
r.이름_아티팩트_agent = !!(await noDash(pane));

// 2. 새 대화: 입력 + Enter → 대화 생성 + 첫 글 + conv 탭(같은 그룹)
const before = (await api('GET', `/api/projects/${pj.id}?as=%40나`)).convs.length;
await type(`${pane} [data-k~=pp-new] .cm-content`, '이번 주 매출 정리해줘');
await enter(`${pane} [data-k~=pp-new] .cm-content`);
const convTab = await until(`(() => { const t = [...document.querySelectorAll('[data-k~=aw-tabs] [data-tab^="conv:"]')]; const on = t.find((e) => e.matches('[data-k~=on]')); return on && on.dataset.tab; })()`);
const cid = convTab && convTab.slice(5);
// 대화 탭은 첫 글 저장(POST)이 끝나기 전에 열림 → 대화 목록·첫 글을 최대 5초 기다려 읽음
let after = [], msgs = [];
for (let t = 0; t <= 5000; t += 200) {
  after = (await api('GET', `/api/projects/${pj.id}?as=%40나`)).convs;
  msgs = cid ? (await api('GET', `/api/convs/${cid}/messages?as=%40나`)).messages || [] : [];
  if (after.length === before + 1 && msgs.some((m) => m.text === '이번 주 매출 정리해줘')) break;
  await sleep(200);
}
r.새대화 = after.length === before + 1 && after.some((c) => c.id === cid) && msgs.some((m) => m.text === '이번 주 매출 정리해줘');
// 2b. 화면 규칙(시안 v2): 대화 화면 오른쪽 agent 정보 패널 없음(머리줄 = 제목만, 닫힌 오른쪽 상자 RightBox는 늘 마운트·폭 0이라 뺌) · 화면 글자에 이모지 없음 · 모서리는 시안 v3 값만 (12-13 T4b: 시안 우선 → 16·26 더함) (상태 점·아바타·숫자 배지는 원형/알약 허용)
const rules = () => ev(`(() => {
  const emoji = [], round = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode());) if (/\\p{Extended_Pictographic}/u.test(t.nodeValue)) emoji.push(t.nodeValue.trim().slice(0, 30));
  for (const e of document.querySelectorAll('[data-k~=aw-btn], [data-k~=aw-newbtn], [data-k~=aw-row], [data-k~=aw-tab], [data-k~=aw-composer], [data-k~=aw-send], [data-k~=ag-box], [data-k~=ag-act], [data-k~=pp-new], [data-k~=cm-live], [data-k~=cm-steps-h], [data-k~=aw-plus], .gb-tile, .fe-node, .fe-ic, .aw-badge, [data-k~=aw-me], input, textarea, select, button')) {
    if (!e.getClientRects().length || e.closest('.aw-dot, [data-k~=aw-avatar]')) continue;
    const pill = e.matches('.aw-badge');
    const cs = getComputedStyle(e), rr = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].map(parseFloat);
    if (rr.some((x) => ![0, 6, 8, 10, 12, 16, 18, 20, 22, 26].includes(x) && x < 999 && !(pill && x >= e.offsetHeight / 2))) round.push(e.className || e.tagName);
  }
  return { emoji, round: [...new Set(round)].slice(0, 8), n: document.querySelectorAll('[data-k~=aw-btn], [data-k~=aw-row], [data-k~=aw-tab]').length };
})()`);
const convRules = convTab && await until(`!!document.querySelector('[data-pane="${convTab}"] [data-k~=aw-composer]')`) && await rules();
r.화면규칙_대화 = !!convRules && !convRules.emoji.length && !convRules.round.length && convRules.n > 3;
r.대화_오른쪽패널없음 = !!convTab && !(await ev(`!!document.querySelector('[data-pane="${convTab}"] .aw-info, [data-pane="${convTab}"] aside:not([data-rbox])')`))
  && !!(await until(`!!document.querySelector('[data-pane="${convTab}"] [data-k~=aw-head-title]')`, 5000))
  && (await ev(`(() => { const c = document.querySelector('[data-pane="${convTab}"] [data-k~=aw-chat]').getBoundingClientRect(), p = document.querySelector('[data-pane="${convTab}"]').getBoundingClientRect(); return Math.abs(c.right - p.right) <= 1; })()`));
if (!r.화면규칙_대화) console.log('화면규칙', convRules);
// 12-13 머리 줄 (Dia 방식): [접기][←][→] 'agent 이름 / 대화 제목' 한 줄, 상자 안 · agent 이름 누르면 그 agent 페이지
const crumb = await until(`(() => { const p = document.querySelector('[data-pane="${convTab}"]'), h = p?.querySelector('[data-k~=aw-chat-head]'), c = h?.querySelector('[data-k~=aw-crumb]'); if (!c) return null;
  const R = (e) => e.getBoundingClientRect(), box = R(p.querySelector('[data-k~=aw-chat]')), mid = (e) => Math.round(R(e).top + R(e).height / 2);
  const b = [h.querySelector('[data-side-fold]'), h.querySelector('[data-nav="back"]'), h.querySelector('[data-nav="fwd"]')], t = h.querySelector('[data-k~=aw-head-title]');
  return { name: c.textContent, sep: c.nextElementSibling?.textContent, inBox: b.every((e) => R(e).left >= box.left && R(e).top >= box.top && R(e).bottom <= box.top + 52),
    order: R(b[0]).right <= R(b[1]).left && R(b[1]).right <= R(b[2]).left && R(b[2]).right < R(c).left && R(c).right < R(t).left, line: b.every((e) => Math.abs(mid(e) - mid(t)) <= 1),
    topBar: !!document.querySelector('[data-side-head] [data-side-fold], [data-side-head] [data-nav]') }; })()`, 5000);
r.머리줄_세버튼_경로 = !!crumb && crumb.name === name && crumb.sep === '/' && crumb.inBox && crumb.order && crumb.line && !crumb.topBar;
if (!r.머리줄_세버튼_경로) console.log('머리 줄', crumb);
await shot('nav_conv_crumb.png');
await click(`[data-pane="${convTab}"] [data-k~=aw-crumb]`);
r.경로_agent_누르면_agent페이지 = !!(await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${pj.id}' && !!document.querySelector('${pane} [data-k~=aw-head-title]')?.textContent.includes(${JSON.stringify(name)})`, 5000));
await shot('nav_agent_page.png');
// 프로젝트 탭 대화 목록에도 보임
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`); // 11-27: 지금 탭에서 agent 페이지로 (탭이 하나씩만 남을 수 있음)
r.대화목록 = !!(await until(`document.querySelectorAll('${pane} [data-box="conv"] [data-k~=pp-conv]').length === ${after.length}`));

// 3. html 대시보드 → dash 탭 iframe (sandbox = allow-scripts 만)
await click(`${pane} [data-k~=pp-dashrow]`);
const dpane = `[data-pane="dash:${hd.id}"]`;
const fr = await until(`(() => { const f = document.querySelector('${dpane} iframe'); return f && { sb: f.getAttribute('sandbox'), src: f.getAttribute('src') }; })()`);
r.html대시보드 = !!fr && fr.sb === 'allow-scripts' && fr.src.includes(`/api/dashboards/${hd.id}/raw`) && (await until(`!!document.querySelector('${dpane} [data-av-panel]') && !!document.querySelector('${dpane} [data-item-more]') /* 12-14 T6: 기본 앱에서 보기 = ⋯ 안 */ && !document.querySelector('${dpane} [data-ver]')`));
await sleep(1200);
r.이름_아티팩트_탭 = !!(await noDash(dpane)) && (await ev(`document.querySelector('[data-k~=aw-tabs] [data-tab="dash:${hd.id}"] [data-tab-ic]')?.dataset.tabIc`)) === 'agent' /* 12-13 T4b: 종류 글자 → 아이콘 · T6: agent 아티팩트 탭 = agent 얼굴 */
  && !!(await ev(`!document.querySelector('${dpane} .db-export')`));
// 3b. 버전 기록 없음: agent 화면 아티팩트 줄에 'v숫자'·'조회' 글 없음
r.조회수 = ((await api('GET', `/api/projects/${pj.id}/dashboards?as=%40나`)).find((x) => x.id === hd.id)?.views || 0) >= 1;
await shot('2_dash_html.png');

// 4. 주소 대시보드 추가 (화면) → dash 탭 (iframe 또는 '앱 안에서 열 수 없는 페이지' + [기본 브라우저에서 열기], v8 UrlView)
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`); // 11-27: 지금 탭에서 agent 페이지로 (탭이 하나씩만 남을 수 있음)
await until(`!!document.querySelector('${pane} [data-k~=ag-adddash]') && document.querySelectorAll('${pane} [data-k~=pp-dashrow]').length > 0`);
r.아티팩트줄_버전글없음 = await ev(`(() => { const rows = [...document.querySelectorAll('${pane} [data-k~=pp-dashrow]')]; return rows.length > 0 && rows.every((e) => !/\\bv\\d+\\b/.test(e.textContent) && !e.textContent.includes('조회')); })()`);
await click(`${pane} [data-k~=ag-adddash]`);
await type(`${pane} [data-k~=pp-form] input`, 'https://example.com');
await ev(`document.querySelector('${pane} [data-k~=pp-form] button[data-k~=pri]').click()`);
const urlTab = await until(`(() => { const t = [...document.querySelectorAll('[data-tab^="dash:"]')].find((e) => e.dataset.tab !== 'dash:${hd.id}'); return t && t.dataset.tab; })()`);
const urlOk = urlTab && await until(`(() => { const p = document.querySelector('[data-pane="${urlTab}"]'); return p && (!!p.querySelector('iframe') || !!p.querySelector('[data-url-view="blocked"] [data-url-out]')); })()`, 12000);
r.주소대시보드 = !!urlOk;
if (!r.주소대시보드) console.log('주소', { urlTab, form: await ev(`!!document.querySelector('${pane} [data-k~=pp-form]')`), tabs: await ev(`[...document.querySelectorAll('[data-tab]')].map((e) => e.dataset.tab).join()`), on: await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`) });

// 5. SSE: API로 대시보드 추가 → 열린 프로젝트 탭 목록이 새로고침 없이 늘어남
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`); // 11-27: 지금 탭에서 agent 페이지로 (탭이 하나씩만 남을 수 있음)
await until(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow]').length >= 2`); // 지금 탭에서 다시 그려질 때까지
const cnt0 = await ev(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow]').length`);
await api('POST', `/api/projects/${pj.id}/dashboards`, { as: '@나', kind: 'html', title: 'SSE 시험', html: '<p>sse</p>' });
r.SSE_목록갱신 = !!(await until(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow]').length === ${cnt0 + 1}`));

// 5b. 아티팩트 칸 목록/갤러리 (12-01 G4): 패널과 같은 전환·카드 · 고른 보기 기억(새로고침 뒤에도) · 줄·카드 = 요소 하나 [data-dash]
const nRows = await ev(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow][data-dash]').length`);
await click(`${pane} [data-box="artifact"] [data-art-viewmode="gallery"]`);
const gal = await until(`(() => { const c = document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=csp-card][data-dash]'); return c.length === ${nRows} && !document.querySelector('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow]') && { n: c.length, ls: localStorage.getItem('acora.agentPage.artView'), thumb: !!document.querySelector('${pane} [data-k~=ag-dashsec] [data-k~=csp-card] [data-k~=csp-thumb]') }; })()`);
await shot('1e_artifact_gallery.png');
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`);
const galKept = await until(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=csp-card][data-dash]').length === ${nRows} && document.querySelector('${pane} [data-art-viewmode="gallery"]')?.getAttribute('aria-pressed') === 'true'`);
await click(`${pane} [data-box="artifact"] [data-art-viewmode="list"]`);
const listBack = await until(`document.querySelectorAll('${pane} [data-k~=ag-dashsec] [data-k~=pp-dashrow][data-dash]').length === ${nRows} && localStorage.getItem('acora.agentPage.artView') === 'list'`);
r.아티팩트_갤러리_기억 = nRows >= 2 && !!gal && gal.ls === 'gallery' && gal.thumb && !!galKept && !!listBack;
if (!r.아티팩트_갤러리_기억) console.log({ nRows, gal, galKept, listBack });

// 6. 탭 범위: agent를 보면 그 agent 탭만, agent 없는 대화를 보면 agent 탭은 안 보임 (보드는 agent 소속이라 agent 밖 탭은 대화)
const shown = () => ev(`[...document.querySelectorAll('[data-k~=aw-tabs] [data-tab]')].map((e) => e.dataset.tab)`);
const inProj = await shown();
const freeConv = (await api('POST', '/api/convs', { as: '@나' })).conv;
await until(`!!document.querySelector('[data-k~=aw-side] [data-conv="${freeConv.id}"]')`);
await ev(`document.querySelector('[data-k~=aw-side] [data-conv="${freeConv.id}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })), true`); // Ctrl+클릭 = 새 탭
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${freeConv.id}'`);
const outProj = await shown();
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`); await sleep(300);
const back = await shown();
r.탭범위 = inProj.length >= 1 && !inProj.some((k) => k.startsWith('canvas:')) && inProj.includes(`project:${pj.id}`)
  && outProj.includes(`conv:${freeConv.id}`) && !outProj.some((k) => k.startsWith('project:') || k.startsWith('dash:'))
  && back.join() === inProj.join() && (await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`)) === `project:${pj.id}`;
if (!r.탭범위) console.log({ inProj, outProj, back });

// 7. 새로고침 → 탭·활성 탭 복원
await ev(`document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })), true`); await sleep(300);
await until(`!!document.querySelector('${pane} [data-k~=pp-dashrow]')`); await click(`${pane} [data-k~=pp-dashrow]`); await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab?.startsWith('dash:')`); // agent 페이지 → 아티팩트 (지금 탭)
const tabsBefore = await ev(`[...document.querySelectorAll('[data-tab]')].map((e) => e.dataset.tab).join(',')`);
const onBefore = await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
await go(`${BASE}/?mode=agent`);
await until(`document.querySelectorAll('[data-tab]').length > 1`);
const tabsAfter = await ev(`[...document.querySelectorAll('[data-tab]')].map((e) => e.dataset.tab).join(',')`);
r.탭복원 = tabsBefore === tabsAfter && (await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`)) === onBefore && onBefore?.startsWith('dash:')
  && !!(await until(`!!document.querySelector('[data-pane="${onBefore}"] iframe[sandbox="allow-scripts"]')`));
if (!r.탭복원) console.log({ tabsBefore, tabsAfter, on: await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`), fr: await ev(`document.querySelector('${dpane} iframe')?.getAttribute('sandbox')`) });

// 7b. (U3) 저장된 탭 값이 깨져 있어도 화면이 뜨고, 다시 저장됨 (기본 보드가 없으니 열린 탭이 0개일 수 있음)
const saveWorks = async () => { await click(`[data-k~=aw-side] [data-project="${pj.id}"]`); await sleep(500);
  return ev(`(() => { try { const s = JSON.parse(localStorage.getItem('acora.tabs.v2'))['@나']; return Array.isArray(s.tabs) && s.tabs.some((t) => t.kind === 'project' && t.id === '${pj.id}'); } catch { return false; } })()`); };
await ev(`localStorage.setItem('acora.tabs.v2', '{깨진 JSON'); true`);
await go(`${BASE}/?mode=agent`);
const broken1 = !!(await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]') && !!document.querySelector('[data-k~=aw-main]')`)) && (await saveWorks());
await ev(`localStorage.setItem('acora.tabs.v2', JSON.stringify({ '@나': { tabs: [null, { kind: 'zzz', id: 'x' }, { kind: 'conv', id: 5 }, 'x'], active: 7 } })); true`);
await go(`${BASE}/?mode=agent`);
const broken2 = !!(await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]') && !!document.querySelector('[data-k~=aw-main]')`)) && (await saveWorks());
r.깨진저장값 = broken1 && broken2;
if (!r.깨진저장값) console.log({ broken1, broken2 });

// 7c. 대화 → 프로젝트로 만들기: 프로젝트 없는 대화 머리의 버튼 → 이름 입력 → 새 프로젝트 탭 + 대화 탭이 그 그룹에
const pcv = (await api('POST', '/api/convs', { as: '@나' })).conv;
const pname = '승격' + Date.now().toString(36).slice(-4);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: '${pcv.id}' } })); true`);
const pPane = `[data-pane="conv:${pcv.id}"]`;
// 11-25: [agent로 만들기] 따로 없음 → [agent 할당] 목록 맨 아래 '새로 만들기'
const hasBtn = !!(await until(`!!document.querySelector('${pPane} [data-assign]') && !document.querySelector('${pPane} [data-promote]')`));
const noBtnOnProj = !(await ev(`!!document.querySelector('[data-pane="${convTab}"] [data-assign]')`));
await click(`${pPane} [data-assign]`);
await until(`!!document.querySelector('${pPane} [data-promote]')`); await shot('2b_assign_menu.png');
await click(`${pPane} [data-promote]`);
await type(`${pPane} [data-promote-name]`, pname);
await click(`${pPane} [data-promote-ok]`);
const newProj = await until(`(() => { const t = [...document.querySelectorAll('[data-k~=aw-tabs] [data-tab^="project:"]')]; return t.length && t[0].dataset.tab; })()`);
const gone = await until(`!document.querySelector('${pPane} [data-assign]') && !!document.querySelector('[data-k~=aw-tabs] [data-tab="conv:${pcv.id}"]')`);
const after2 = (await api('GET', `/api/convs?as=%40나`)).convs.find((c) => c.id === pcv.id);
r.프로젝트로만들기 = hasBtn && noBtnOnProj && !!newProj && !!gone && !!after2?.projectId && `project:${after2.projectId}` === newProj;
if (!r.프로젝트로만들기) console.log({ hasBtn, noBtnOnProj, newProj, gone, after2 });

// 7d. agent 할당: agent 없는 대화 머리의 [agent 할당] → 내 agent 목록 → 고르면 그 agent 대화가 됨 (버튼 사라지고 머리에 agent 이름)
const acv = (await api('POST', '/api/convs', { as: '@나' })).conv;
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: '${acv.id}' } })); true`);
const aPane = `[data-pane="conv:${acv.id}"]`;
const asgBtn = !!(await until(`!!document.querySelector('${aPane} [data-assign]')`));
// 7d-0. G1 대화 머리 한 줄 = [제목][agent 할당(작게)] ··· [패널 아이콘][⋮]: 할당 버튼은 제목 바로 오른쪽, ⋮(대화 메뉴, 12-02 B3a)는 머리 오른쪽 끝 · 패널 아이콘은 그 바로 왼쪽
const ch = await ev(`(() => { const h = document.querySelector('${aPane} [data-k~=aw-chat-head]'), t = h.querySelector('[data-k~=aw-head-title]'), a = h.querySelector('[data-assign]'), p = h.querySelector('[data-side-toggle]'), m = h.querySelector('[data-item-more]');
  const R = (e) => e.getBoundingClientRect(), hr = R(h), tr = R(t), ar = R(a), pr = R(p), mr = R(m), mid = (x) => Math.round(x.top + x.height / 2);
  return { gap: Math.round(ar.left - tr.right), aH: Math.round(ar.height), pEnd: Math.round(hr.right - mr.right), pm: Math.round(mr.left - pr.right), line: mid(tr) === mid(ar) && Math.abs(mid(ar) - mid(pr)) <= 1 && Math.abs(mid(pr) - mid(mr)) <= 1, order: tr.right <= ar.left && ar.right < pr.left && pr.right <= mr.left }; })()`);
r.G1_머리_제목_할당_패널끝 = ch.order && ch.line && ch.gap >= 4 && ch.gap <= 16 && ch.aH <= 26 && ch.pEnd <= 28 && ch.pm <= 12;
if (!r.G1_머리_제목_할당_패널끝) console.log(ch);
await click(`${aPane} [data-assign]`);
const asgList = await until(`document.querySelectorAll('${aPane} [data-assign-to]').length`);
await click(`${aPane} [data-assign-to="${pj.id}"]`);
const asgDone = await until(`!document.querySelector('${aPane} [data-assign]') && !!document.querySelector('[data-k~=aw-tabs] [data-tab="conv:${acv.id}"] [data-tab-ic=agent]')`); // 12-13 T4b: 머리줄 = 제목만, agent 대화 = 탭 얼굴
const asgAfter = (await api('GET', `/api/convs?as=%40나`)).convs.find((c) => c.id === acv.id);
r.agent할당 = asgBtn && asgList >= 1 && !!asgDone && asgAfter?.projectId === pj.id;
if (!r.agent할당) console.log({ asgBtn, asgList, asgDone, asgAfter });

// 8. 멤버(@동료): 공유 agent → 아티팩트만, 대화·Workflow·보드 칸 없음, AI 패널·메모 없음
await go(`${BASE}/?mode=agent&as=@동료`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`);
const mm = await until(`(() => { const p = document.querySelector('${pane}'); return p && p.querySelector('[data-k~=pp-member]') && { rows: p.querySelectorAll('[data-k~=pp-dashrow]').length, conv: !!p.querySelector('[data-k~=pp-new], [data-k~=pp-convs], [data-k~=ag-grid], [data-k~=ag-autos], [data-k~=ag-prof], [data-k~=ag-inl], input[type=file], [data-k~=ag-adddash]') }; })()`);
const total = (await api('GET', `/api/projects/${pj.id}/dashboards?as=%40동료`)).length;
r.멤버_아티팩트만 = !!mm && mm.rows === total && total >= 3 && !mm.conv && !!(await noDash(pane));
await shot('3_member_view.png');
await ev(`[...document.querySelectorAll('${pane} [data-k~=pp-dashrow]')].find((b) => b.textContent.includes('매출 현황')).click()`);
r.멤버_아티팩트탭 = !!(await until(`!!document.querySelector('${dpane} iframe[sandbox="allow-scripts"]')`)) && !(await ev(`!!document.querySelector('${dpane} [data-av-panel], ${dpane} [data-memo-toggle]')`));

// 9. Automation 칸 (11-28 C5): 가짜 GET /api/automations (CDP Fetch로 가로챔, Track A API 대신) → 줄: 이름 · 언제 짧은 글 · 켜기 스위치(PUT) · 지금 실행(POST run) · 줄 누르면 Automation 화면 (A3, 자세한 시험 automation_ui)
const aconv = (await api('POST', '/api/convs', { as: '@나', projectId: pj.id })).conv;
const fakeAutos = [
  { id: 'AU-1', title: '아침 뉴스 요약', agentId: pj.id, convId: aconv.id, when: { rules: [{ every: 'day', at: '08:00' }] }, enabled: true, runs: [{ at: new Date().toISOString(), status: 'done' }], nextAt: null },
  { id: 'AU-2', title: '주간 보고', agentId: pj.id, convId: aconv.id, when: { rules: [{ every: 'week', days: [1, 3], at: '09:00' }] }, enabled: false, runs: [{ at: new Date().toISOString(), status: 'error' }], nextAt: null }, // 꺼짐 = 실패여도 점 없음 (C9)
  { id: 'AU-3', title: '가격 확인', agentId: pj.id, convId: aconv.id, when: { rules: [{ every: 'hours', n: 3, m: 0 }] }, enabled: true, runs: [{ at: new Date().toISOString(), status: 'error' }], nextAt: null,
    plan: { nodes: [{ id: 'st', kind: 'start', when: { every: 'hours', n: 3 } }, { id: 'n1', kind: 'step', items: [{ type: 'query', text: '가격 확인' }] }], edges: [{ from: ['st', 'out'], to: ['n1', 'in'] }] } },
  { id: 'AU-x', title: '남의 agent 것', agentId: 'AG-other', convId: aconv.id, when: null, enabled: true, runs: [], nextAt: null },
];
const sent = [];
onEvent.set('Fetch.requestPaused', (p) => {
  const u = new URL(p.request.url); sent.push({ m: p.request.method, path: u.pathname, body: p.request.postData ? JSON.parse(p.request.postData) : null });
  const body = p.request.method === 'GET' ? { ok: true, automations: fakeAutos } : { ok: true };
  call('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
});
await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/automations*', requestStage: 'Request' }] });
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${pj.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${pj.id}"]`);
const rows = await until(`(() => { const l = [...document.querySelectorAll('${pane} [data-box="auto"] [data-auto]')]; return l.length >= 3 && l.map((e) => ({ id: e.dataset.auto, t: e.querySelector('[data-k~=aw-ellipsis]').textContent, w: e.querySelector('[data-auto-when]').textContent,
  on: e.querySelector('[data-auto-sw]').getAttribute('aria-checked'), dot: e.querySelector('[data-status]')?.dataset.status || '', more: !!e.querySelector('[data-item-more]'), run: !!e.querySelector('[data-auto-run] svg') && !e.querySelector('[data-auto-run]').textContent.trim() })); })()`);
r.Automation_줄 = Array.isArray(rows) && rows.length === 3 && rows.map((x) => x.w).join('|') === '매일 8:00|매주 월·수 9:00|3시간마다' && rows[0].t === '아침 뉴스 요약'
  && rows.map((x) => x.on).join() === 'true,false,true' && rows[0].dot === '' && rows[1].dot === '' && rows[2].dot === 'failed' && rows.every((x) => x.run && x.more)
  && sent.some((x) => x.m === 'GET' && x.path === '/api/automations');
if (!r.Automation_줄) console.log('Automation 줄', rows, sent);
await click(`${pane} [data-auto="AU-2"] [data-auto-sw]`);
await click(`${pane} [data-auto="AU-1"] [data-auto-run]`);
for (let i = 0; i < 30 && !(sent.some((x) => x.m === 'POST') && sent.some((x) => x.m === 'PUT')); i++) await sleep(150);
const acts = sent;
r.Automation_켜기_지금실행 = acts.some((x) => x.m === 'PUT' && x.path === '/api/automations/AU-2' && x.body?.enabled === true && x.body?.as === '@나')
  && acts.some((x) => x.m === 'POST' && x.path === '/api/automations/AU-1/run' && x.body?.as === '@나')
  && (await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${pj.id}'`)); // 스위치·실행 버튼은 줄 열기로 번지지 않음
if (!r.Automation_켜기_지금실행) console.log('켜기·실행', acts);
await shot('4_automation_box.png');
await click(`${pane} [data-auto="AU-3"]`);
r.Automation_줄_화면열기 = !!(await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:AU-3' && !!document.querySelector('[data-pane="auto:AU-3"] [data-auto-tab="AU-3"] [data-plan-node="n1"]')`));
await shot('nav_automation_tab.png');
await call('Fetch.disable');

// 정리: 시험 프로젝트 삭제는 하지 않음 (사본 저장소)
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
