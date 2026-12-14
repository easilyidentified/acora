// 맨 위 줄 시험 (CDP, headless Edge, 12-01 빌드 B): [Acora ▾] 한 줄 · Agent·Bots 같은 자리 · 드롭다운 = Agent·Bots만
//   12-13 (Dia 방식): [메뉴 접기][←][→]는 맨 위 줄에서 빠지고 상자 머리 줄 맨 앞 (NavRow, 화면마다 하나 · 보이는 것으로 잼)
//   메뉴 접기 (전부 숨김 · [펼치기][←][→]만 · 본문 전체 너비) · 펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 · 누르면 고정 · Ctrl+B (입력 중엔 안 함) · 기억 (Agent·Bots 같이)
//   옛 판(설치한 앱 전환·App 관리)은 archive/tests/app_shell_ui.mjs
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=폴더] node tests/app_shell_ui.mjs
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const esc = () => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
const hiddenOf = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.hidden : null; })()`);
const side = () => ev(`document.querySelector('[data-k~=app-agent]')?.dataset.side`);
const move = (x, y) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const ctrlB = (from = 'document.body') => ev(`${from}.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true })), true`);
// 맨 위 줄 버튼 자리: 순서대로 [이름, x, y가운데]
// 상자 머리 줄의 세 버튼 자리 (보이는 줄): [이름, x, y가운데] + 그 줄이 든 상자
const navPos = () => ev(`(() => { const g = [...document.querySelectorAll('[data-nav-btns]')].find((e) => e.getClientRects().length); if (!g) return null;
  return [...g.querySelectorAll('[data-side-fold], [data-nav]')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.nav || 'fold', Math.round(r.left), Math.round(r.top + r.height / 2)]; }); })()`);
const navBox = () => ev(`(() => { const g = [...document.querySelectorAll('[data-nav-btns]')].find((e) => e.getClientRects().length), b = g?.closest('[data-start], [data-k~=aw-chat], [data-k~=aw-pane], [data-k~=bots-main]'); if (!b) return null;
  const r = b.getBoundingClientRect(), q = g.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), gl: Math.round(q.left), gt: Math.round(q.top), gb: Math.round(q.bottom), row: !!g.closest('[data-nav-row]') }; })()`);
const headPos = () => ev(`(() => { const h = document.querySelector('[data-side-head]'); if (!h) return null;
  return [...h.querySelectorAll('[data-app-switch], [data-side-fold], [data-nav]')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.nav || (b.hasAttribute('data-side-fold') ? 'fold' : 'acora'), Math.round(r.left), Math.round(r.top + r.height / 2)]; }); })()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; })()`);
const shot = async (name) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${process.env.SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.removeItem('acora.side.folded'); localStorage.removeItem('acora.tabs.v2');
  Object.keys(localStorage).filter((k) => k.startsWith('acora.app.last.')).forEach((k) => localStorage.removeItem(k)); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-side-head] [data-app-switch]') && !!document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]')`);

// 1. 맨 위 줄 = Acora만 (접기·←·→ 없음), 맨 위 50px 안 · 위에 다른 띠 없음 (메뉴가 창 맨 위부터) · 메뉴 너비 안
const pA = await headPos();
const asideA = await rect('[data-app-view="agent"] [data-side-menu]'), headA = await rect('[data-side-head]');
r.맨위줄_Acora만 = !!pA && pA.map((x) => x[0]).join('|') === 'acora' && pA[0][2] < 50 && !(await has('[data-side-head] [data-side-fold], [data-side-head] [data-nav]'));
r.위띠_없음_메뉴안 = !!asideA && asideA.t === 0 && headA.t === 0 && headA.h === 50 && headA.r <= asideA.r && !(await has('.aw-ws'));
r.접기_툴팁 = (await ev(`document.querySelector('[data-side-fold]').getAttribute('aria-label')`)) === '메뉴 접기 Ctrl+B';
if (!r.맨위줄_Acora만 || !r.위띠_없음_메뉴안) console.log({ pA, asideA, headA });
// S1·S2·T2 (12-14 S1, 시안 Sidebar·TabBar): 메뉴 폭 256 · 맨 위 줄 50 (로고 가운데 ≈ 30) · 탭 줄 50, 탭 아래 붙음(4px) · 첫 탭 = 메뉴 끝 + 18 (탭이 없으면 + 버튼, ml-1)
const tbA = await rect('[data-k~=aw-top]'), tab1 = { ...(await rect('[data-k~=aw-tab], [data-newtab]')), tab: await has('[data-k~=aw-tab]') }, swA = await rect('[data-side-head] [data-app-switch]');
r.S1_메뉴256_T2_탭줄50 = asideA?.w === 256 && tbA?.h === 50 && !!tab1 && tab1.t + tab1.h === tbA.t + 46 && Math.abs(tab1.l - (tab1.tab ? 0 : 4) - asideA.r - 18) <= 2 && !!swA && Math.abs(swA.t + swA.h / 2 - 30) <= 1;
if (!r.S1_메뉴256_T2_탭줄50) console.log({ asideA, tbA, tab1, swA });
// 1b. 상자 머리 줄: [접기][←][→] 순서·같은 높이, 상자 왼쪽 위 (탭 줄 아래 상자 안 52px 줄)
const nA = await navPos(), bA = await navBox();
r.세버튼_상자머리줄 = !!nA && nA.map((x) => x[0]).join('|') === 'fold|back|fwd' && nA.every((x, i) => !i || x[1] > nA[i - 1][1]) && nA.every((x) => x[2] === nA[0][2])
  && !!bA && bA.row && bA.t >= 50 && bA.gt >= bA.t && bA.gb <= bA.t + 52 && bA.gl - bA.l <= 16 && bA.gl >= bA.l;
if (!r.세버튼_상자머리줄) console.log({ nA, bA });
await shot('nav_1_start.png');
// 1c. Mac 왼쪽 여백 칸(--aw-inset-left)이 있어도: Acora는 그만큼 오른쪽 (메뉴가 그만큼 넓어짐)
const edge = async () => { const a = await rect('[data-app-view]:not([hidden]) [data-side-menu]'), s = await rect('[data-side-head] [data-app-switch]'); return { a, s }; };
const eA = await edge();
await ev(`document.documentElement.style.setProperty('--aw-inset-left', '76px'), true`); await sleep(100);
const eM = await edge();
await ev(`document.documentElement.style.removeProperty('--aw-inset-left'), true`); await sleep(100);
r.Mac여백_Acora_메뉴넓어짐 = eA.s.l <= 12 && eM.s.l >= 76 && eM.a.w === eA.a.w + 76;
if (!r.Mac여백_Acora_메뉴넓어짐) console.log({ eA, eM });

// 2. 드롭다운 = Agent · Bots만 (설치한 앱·App 관리 없음) · Esc·바깥 클릭으로 닫힘
await click('[data-app-switch]');
const items = await until(`(() => { const m = document.querySelector('[data-app-menu]'); return m && [...m.querySelectorAll('[role=menuitemradio]')].map((b) => b.dataset.appItem + ':' + b.textContent.trim() + ':' + b.getAttribute('aria-checked')).join('|'); })()`);
r.드롭다운_Agent_Bots만 = items === 'agent:에이전트:true|bots:Bots:false' && !(await has('[data-app-manage]'));
await esc();
r.Esc로_닫힘 = !!(await until(`!document.querySelector('[data-app-menu]')`, 1000)); // shadcn 메뉴는 닫는 움직임(줄이기 = 0초)이 끝난 다음 프레임에 지움
await click('[data-app-switch]');
await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), true`);
r.바깥클릭으로_닫힘 = !!(await until(`!document.querySelector('[data-app-menu]')`, 1000));

// 3. Bots 화면: 같은 맨 위 줄 하나 · Acora 자리 그대로 · Bots 메뉴도 창 맨 위부터 (옛 app-head 띠 없음) · 세 버튼은 Bots 머리 줄 맨 앞
await click('[data-app-switch]'); await click('[data-app-item="bots"]');
await until(`!!document.querySelector('[data-bots] [data-k~=bots-side]')`);
const pB = await headPos();
const asideB = await rect('[data-bots] [data-side-menu]'), mainB = await rect('[data-bots] [data-k~=bots-main]');
r.Bots_같은자리 = JSON.stringify(pA) === JSON.stringify(pB) && (await ev(`document.querySelectorAll('[data-side-head]').length`)) === 1;
const eB = await edge(), nB = await navPos(), bB = await navBox();
r.Bots_메뉴너비_같음_세버튼_머리줄 = !!eB.a && eB.a.w === eA.a.w && !!nB && nB.map((x) => x[0]).join('|') === 'fold|back|fwd' && !!bB && bB.row && bB.gl - bB.l <= 16
  && (await ev(`!!document.querySelector('[data-bots] [data-bot-head] [data-nav-btns]')`));
if (!r.Bots_메뉴너비_같음_세버튼_머리줄) console.log({ eA, eB, nB, bB });
await shot('nav_3_bots.png');
r.Bots_위띠_없음 = !!asideB && asideB.t === 0 && mainB.t === 0;
if (!r.Bots_같은자리 || !r.Bots_위띠_없음) console.log({ pA, pB, asideB, mainB });
// 마지막 화면 기억: 새로고침 → Bots, ← = Agent
await go(`${BASE}/?mode=agent`);
r.새로고침_Bots_복원 = !!(await until(`!!document.querySelector('[data-app-view="bots"] [data-bots]') && document.querySelector('[data-app-view="agent"]').hidden`));
await click('[data-nav="back"]');
r.뒤로_Agent = !!(await until(`document.querySelector('[data-app-view="agent"]').hidden === false && !document.querySelector('[data-bots]')`));

// 4. 메뉴 접기: 메뉴 전부 숨김 · 맨 위 줄 빈 줄 (Acora도 숨김) · 상자 머리 줄 [펼치기][←][→] 그대로 · 본문 전체 너비 · 탭 줄이 맨 위 줄과 안 겹침 · 기억
await click('[data-side-fold]');
await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'closed'`);
const pC = await headPos(), nC = await navPos();
const colC = await rect('[data-app-view="agent"] [data-k~=aw-col]'), firstTab = await rect('[data-app-view="agent"] [data-k~=aw-tabs] > *');
r.접기_메뉴숨김 = (await ev(`getComputedStyle(document.querySelector('[data-app-view="agent"] [data-side-menu]')).display`)) === 'none'
  && pC.length === 0 && !!nC && nC.map((x) => x[0]).join('|') === 'fold|back|fwd' && colC.l === 0 && colC.w === 1500 && firstTab.l >= (await rect('[data-side-head]')).r;
r.펼치기_툴팁 = (await ev(`document.querySelector('[data-side-fold]').getAttribute('aria-label')`)) === '메뉴 펼치기 Ctrl+B';
r.접기_기억 = (await ev(`localStorage.getItem('acora.side.folded')`)) === '1';
if (!r.접기_메뉴숨김) console.log({ pC, nC, colC, firstTab });
await shot('nav_4_folded.png');

// 5. 펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 (본문 안 밀림, 그림자, 모서리 12) · 메뉴 안으로 옮겨도 유지 · 밖으로 나가면 닫힘
const [, fx, fy] = nC[0], [, bx] = nC[1];
// 5a. 띄우기는 [펼치기] 위에서만: ← 위에 마우스 = 그대로 닫힘
await move(bx + 10, fy);
await sleep(300);
r.화살표_위_안뜸 = (await side()) === 'closed';
await move(fx + 10, fy);
const peek = await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'peek'`);
// 5b. 떠 있을 때 버튼 사이 틈·화살표 위 = 유지, [펼치기]에서 곧장 아래로 메뉴까지 = 유지
await move(Math.round((fx + 30 + bx) / 2), fy);
await sleep(200);
const gapKeep = (await side()) === 'peek';
await move(bx + 10, fy);
await sleep(200);
const arrowKeep = (await side()) === 'peek';
for (const y of [fy + 20, fy + 40, fy + 70, fy + 120]) { await move(fx + 10, y); await sleep(80); }
r.떠있을때_유지 = gapKeep && arrowKeep && (await side()) === 'peek';
await move(fx + 10, fy);
// 떠 있는 메뉴는 머리 줄 아래에서 시작 → 세 버튼을 가리지 않음 (누를 수 있음)
await shot('nav_5_peek.png');
r.떠있을때_세버튼_위 = await ev(`[[${fx + 10}, ${fy}], [${bx + 10}, ${fy}]].every(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-nav-btns]'))`);
const asideP = await rect('[data-app-view="agent"] [data-side-menu]'), colP = await rect('[data-app-view="agent"] [data-k~=aw-col]');
const look = await ev(`(() => { const s = getComputedStyle(document.querySelector('[data-app-view="agent"] [data-side-menu]')); return { pos: s.position, rad: s.borderTopRightRadius, sh: s.boxShadow !== 'none' }; })()`);
r.떠서_보임 = !!peek && asideP.w > 200 && asideP.l <= 8 && colP.l === 0 && colP.w === 1500 && look.pos === 'fixed' && look.rad === '12px' && look.sh
  && (await ev(`document.querySelectorAll('[data-side-menu]').length`)) === 1;
await move(120, 400);
await sleep(300);
r.메뉴안_유지 = (await side()) === 'peek';
await move(900, 500);
r.밖으로_닫힘 = !!(await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'closed'`));
if (!r.떠서_보임) console.log({ peek, asideP, colP, look });

// 6. 떠 있을 때 펼치기 누름 = 고정 (펼침)
await move(fx + 10, fy);
await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'peek'`);
await click('[data-side-fold]');
r.누르면_고정 = !!(await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'open'`)) && (await ev(`localStorage.getItem('acora.side.folded')`)) === '0' && await has('[data-side-head] [data-app-switch]');
await move(900, 500); await sleep(200);
r.고정뒤_안닫힘 = (await side()) === 'open';

// 7. Ctrl+B: 토글 · 입력칸·글 편집 중엔 안 함
await ctrlB();
r.CtrlB_접기 = !!(await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'closed'`));
await ev(`(() => { const i = document.createElement('input'); i.id = 'tmp-in'; document.body.appendChild(i); const d = document.createElement('div'); d.id = 'tmp-ce'; d.contentEditable = 'true'; document.body.appendChild(d); return true; })()`);
await ctrlB(`document.getElementById('tmp-in')`); await ctrlB(`document.getElementById('tmp-ce')`);
await sleep(200);
r.입력중_안함 = (await side()) === 'closed';
await ev(`document.getElementById('tmp-in').remove(), document.getElementById('tmp-ce').remove(), true`);
await ctrlB();
r.CtrlB_펼치기 = !!(await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'open'`));

// 8. 기억 + Bots도 같이: 접고 새로고침 → 접힘 · Bots 화면도 메뉴 숨김 + 본문 전체 · 마우스 = Bots 메뉴가 뜸
await ctrlB();
await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'closed'`);
await go(`${BASE}/?mode=agent`);
r.새로고침_접힘_유지 = !!(await until(`document.querySelector('[data-k~=app-agent]')?.dataset.side === 'closed' && !document.querySelector('[data-app-switch]')`));
await ev(`localStorage.setItem('acora.app.last.@나', '__bots'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-bots] [data-k~=bots-main]')`);
const mainBC = await rect('[data-bots] [data-k~=bots-main]');
const pBC = await headPos(), nBC = await navPos();
r.Bots_접힘_같이 = (await side()) === 'closed' && (await ev(`getComputedStyle(document.querySelector('[data-bots] [data-side-menu]')).display`)) === 'none' && mainBC.l === 0 && pBC.length === 0
  && !!nBC && nBC.map((x) => x[0]).join('|') === 'fold|back|fwd' && nBC[0][1] <= 16;
await move(nBC[0][1] + 10, nBC[0][2]);
await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'peek'`);
const asideBP = await rect('[data-bots] [data-side-menu]'), mainBP = await rect('[data-bots] [data-k~=bots-main]');
r.Bots_떠서_보임 = !!asideBP && asideBP.w > 200 && mainBP.l === 0 && (await ev(`!!document.elementFromPoint(${nBC[0][1] + 10}, ${nBC[0][2]})?.closest('[data-nav-btns]')`));
if (!r.Bots_접힘_같이 || !r.Bots_떠서_보임) console.log({ mainBC, pBC, nBC, asideBP, mainBP });
await move(900, 500);

await ev(`localStorage.removeItem('acora.side.folded'); localStorage.removeItem('acora.test'); localStorage.removeItem('acora.app.last.@나'); true`);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
