// 맨 위 줄 시험 (CDP, headless Edge, 12-01 빌드 B): [Acora ▾] ··· [메뉴 접기][←][→] 한 줄 · Agent·Bots 같은 자리 · 드롭다운 = Agent·Bots만
//   G1: 펼침 때 세 버튼 = 메뉴 오른쪽 끝 (Agent·Bots 메뉴 너비 같음, Mac 왼쪽 여백 칸이 있어도)
//   메뉴 접기 (전부 숨김 · [펼치기][←][→]만 · 본문 전체 너비) · 펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 · 누르면 고정 · Ctrl+B (입력 중엔 안 함) · 기억 (Agent·Bots 같이)
//   옛 판(설치한 앱 전환·App 관리)은 archive/tests/app_shell_ui.mjs
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/app_shell_ui.mjs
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
const side = () => ev(`document.querySelector('.app-agent')?.dataset.side`);
const move = (x, y) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
const ctrlB = (from = 'document.body') => ev(`${from}.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true })), true`);
// 맨 위 줄 버튼 자리: 순서대로 [이름, x, y가운데]
const headPos = () => ev(`(() => { const h = document.querySelector('[data-side-head]'); if (!h) return null;
  return [...h.querySelectorAll('[data-app-switch], [data-side-fold], [data-nav]')].map((b) => { const r = b.getBoundingClientRect(); return [b.dataset.nav || (b.hasAttribute('data-side-fold') ? 'fold' : 'acora'), Math.round(r.left), Math.round(r.top + r.height / 2)]; }); })()`);
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; })()`);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.setItem('acora.test', '1'); localStorage.removeItem('acora.side.folded'); localStorage.removeItem('acora.tabs.v2');
  Object.keys(localStorage).filter((k) => k.startsWith('acora.app.last.')).forEach((k) => localStorage.removeItem(k)); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-side-head] [data-app-switch]') && !!document.querySelector('.aw-side .aw-newbtn')`);

// 1. 한 줄: 순서 = Acora · 접기 · ← · →, 같은 높이, 맨 위 44px 안 · 위에 다른 띠 없음 (메뉴가 창 맨 위부터) · 메뉴 너비 안
const pA = await headPos();
const asideA = await rect('[data-app-view="agent"] [data-side-menu]'), headA = await rect('[data-side-head]');
r.한줄_순서 = !!pA && pA.map((x) => x[0]).join('|') === 'acora|fold|back|fwd' && pA.every((x, i) => !i || x[1] > pA[i - 1][1]) && pA.every((x) => x[2] === pA[0][2] && x[2] < 44);
r.위띠_없음_메뉴안 = !!asideA && asideA.t === 0 && headA.t === 0 && headA.h === 44 && headA.r <= asideA.r && !(await has('.aw-ws'));
r.접기_툴팁 = (await ev(`document.querySelector('[data-side-fold]').title`)) === '메뉴 접기 Ctrl+B';
if (!r.한줄_순서 || !r.위띠_없음_메뉴안) console.log({ pA, asideA, headA });
// 1b. G1: Acora는 왼쪽, [접기][←][→]는 메뉴 오른쪽 끝에 붙음 (→ 오른쪽 = 메뉴 오른쪽 − 6px 안쪽)
const edge = async () => { const a = await rect('[data-app-view]:not([hidden]) [data-side-menu]'), f = await rect('[data-side-head] [data-side-fold]'), w = await rect('[data-side-head] [data-nav="fwd"]'), s = await rect('[data-side-head] [data-app-switch]'); return { a, f, w, s }; };
const eA = await edge();
r.G1_세버튼_메뉴오른쪽끝 = eA.w.r <= eA.a.r && eA.w.r >= eA.a.r - 10 && eA.s.l <= 12 && eA.f.l - eA.s.r > 20;
if (!r.G1_세버튼_메뉴오른쪽끝) console.log(eA);
// 1c. Mac 왼쪽 여백 칸(--aw-inset-left)이 있어도: Acora는 그만큼 오른쪽, 세 버튼은 여전히 메뉴 오른쪽 끝 (메뉴가 그만큼 넓어짐)
await ev(`document.documentElement.style.setProperty('--aw-inset-left', '76px'), true`); await sleep(100);
const eM = await edge();
await ev(`document.documentElement.style.removeProperty('--aw-inset-left'), true`); await sleep(100);
r.G1_Mac여백_세버튼_메뉴끝 = eM.s.l >= 76 && eM.a.w === eA.a.w + 76 && eM.w.r <= eM.a.r && eM.w.r >= eM.a.r - 10 && eM.f.l > eM.s.r;
if (!r.G1_Mac여백_세버튼_메뉴끝) console.log(eM);

// 2. 드롭다운 = Agent · Bots만 (설치한 앱·App 관리 없음) · Esc·바깥 클릭으로 닫힘
await click('[data-app-switch]');
const items = await until(`(() => { const m = document.querySelector('[data-app-menu]'); return m && [...m.querySelectorAll('button')].map((b) => b.dataset.appItem + ':' + b.textContent.trim() + ':' + b.getAttribute('aria-checked')).join('|'); })()`);
r.드롭다운_Agent_Bots만 = items === 'agent:Agent:true|bots:Bots:false' && !(await has('[data-app-manage]'));
await esc();
r.Esc로_닫힘 = !(await has('[data-app-menu]'));
await click('[data-app-switch]');
await ev(`document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`);
r.바깥클릭으로_닫힘 = !(await has('[data-app-menu]'));

// 3. Bots 화면: 같은 맨 위 줄 하나 · 버튼 자리 그대로 · Bots 메뉴도 창 맨 위부터 (옛 app-head 띠 없음)
await click('[data-app-switch]'); await click('[data-app-item="bots"]');
await until(`!!document.querySelector('[data-bots] .bots-side')`);
const pB = await headPos();
const asideB = await rect('[data-bots] [data-side-menu]'), mainB = await rect('[data-bots] .bots-main');
r.Bots_같은자리 = JSON.stringify(pA) === JSON.stringify(pB) && (await ev(`document.querySelectorAll('[data-side-head]').length`)) === 1;
const eB = await edge();
r.G1_Bots_메뉴너비_같음_세버튼_끝 = !!eB.a && eB.a.w === eA.a.w && eB.w.r === eA.w.r;
if (!r.G1_Bots_메뉴너비_같음_세버튼_끝) console.log({ eA, eB });
r.Bots_위띠_없음 = !!asideB && asideB.t === 0 && mainB.t === 0;
if (!r.Bots_같은자리 || !r.Bots_위띠_없음) console.log({ pA, pB, asideB, mainB });
// 마지막 화면 기억: 새로고침 → Bots, ← = Agent
await go(`${BASE}/?mode=agent`);
r.새로고침_Bots_복원 = !!(await until(`!!document.querySelector('[data-app-view="bots"] [data-bots]') && document.querySelector('[data-app-view="agent"]').hidden`));
await click('[data-nav="back"]');
r.뒤로_Agent = !!(await until(`document.querySelector('[data-app-view="agent"]').hidden === false && !document.querySelector('[data-bots]')`));

// 4. 메뉴 접기: 메뉴 전부 숨김 · [펼치기][←][→]만 (Acora도 숨김) · 본문 전체 너비 · 탭 줄이 맨 위 줄과 안 겹침 · 기억
await click('[data-side-fold]');
await until(`document.querySelector('.app-agent').dataset.side === 'closed'`);
const pC = await headPos();
const colC = await rect('[data-app-view="agent"] .aw-col'), firstTab = await rect('[data-app-view="agent"] .aw-tabs > *');
r.접기_메뉴숨김 = (await ev(`getComputedStyle(document.querySelector('[data-app-view="agent"] [data-side-menu]')).display`)) === 'none'
  && pC.map((x) => x[0]).join('|') === 'fold|back|fwd' && colC.l === 0 && colC.w === 1500 && firstTab.l >= (await rect('[data-side-head]')).r;
r.펼치기_툴팁 = (await ev(`document.querySelector('[data-side-fold]').title`)) === '메뉴 펼치기 Ctrl+B';
r.접기_기억 = (await ev(`localStorage.getItem('acora.side.folded')`)) === '1';
if (!r.접기_메뉴숨김) console.log({ pC, colC, firstTab });

// 5. 펼치기에 마우스 = 같은 메뉴가 본문 위에 뜸 (본문 안 밀림, 그림자, 모서리 12) · 메뉴 안으로 옮겨도 유지 · 밖으로 나가면 닫힘
const [, fx, fy] = pC[0], [, bx] = pC[1];
// 5a. 띄우기는 [펼치기] 위에서만: ← 위에 마우스 = 그대로 닫힘
await move(bx + 10, fy);
await sleep(300);
r.화살표_위_안뜸 = (await side()) === 'closed';
await move(fx + 10, fy);
const peek = await until(`document.querySelector('.app-agent').dataset.side === 'peek'`);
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
const asideP = await rect('[data-app-view="agent"] [data-side-menu]'), colP = await rect('[data-app-view="agent"] .aw-col');
const look = await ev(`(() => { const s = getComputedStyle(document.querySelector('[data-app-view="agent"] [data-side-menu]')); return { pos: s.position, rad: s.borderTopRightRadius, sh: s.boxShadow !== 'none' }; })()`);
r.떠서_보임 = !!peek && asideP.w > 200 && asideP.l <= 8 && colP.l === 0 && colP.w === 1500 && look.pos === 'fixed' && look.rad === '12px' && look.sh
  && (await ev(`document.querySelectorAll('[data-side-menu]').length`)) === 1;
await move(120, 400);
await sleep(300);
r.메뉴안_유지 = (await side()) === 'peek';
await move(900, 500);
r.밖으로_닫힘 = !!(await until(`document.querySelector('.app-agent').dataset.side === 'closed'`));
if (!r.떠서_보임) console.log({ peek, asideP, colP, look });

// 6. 떠 있을 때 펼치기 누름 = 고정 (펼침)
await move(fx + 10, fy);
await until(`document.querySelector('.app-agent').dataset.side === 'peek'`);
await click('[data-side-fold]');
r.누르면_고정 = !!(await until(`document.querySelector('.app-agent').dataset.side === 'open'`)) && (await ev(`localStorage.getItem('acora.side.folded')`)) === '0' && await has('[data-side-head] [data-app-switch]');
await move(900, 500); await sleep(200);
r.고정뒤_안닫힘 = (await side()) === 'open';

// 7. Ctrl+B: 토글 · 입력칸·글 편집 중엔 안 함
await ctrlB();
r.CtrlB_접기 = !!(await until(`document.querySelector('.app-agent').dataset.side === 'closed'`));
await ev(`(() => { const i = document.createElement('input'); i.id = 'tmp-in'; document.body.appendChild(i); const d = document.createElement('div'); d.id = 'tmp-ce'; d.contentEditable = 'true'; document.body.appendChild(d); return true; })()`);
await ctrlB(`document.getElementById('tmp-in')`); await ctrlB(`document.getElementById('tmp-ce')`);
await sleep(200);
r.입력중_안함 = (await side()) === 'closed';
await ev(`document.getElementById('tmp-in').remove(), document.getElementById('tmp-ce').remove(), true`);
await ctrlB();
r.CtrlB_펼치기 = !!(await until(`document.querySelector('.app-agent').dataset.side === 'open'`));

// 8. 기억 + Bots도 같이: 접고 새로고침 → 접힘 · Bots 화면도 메뉴 숨김 + 본문 전체 · 마우스 = Bots 메뉴가 뜸
await ctrlB();
await until(`document.querySelector('.app-agent').dataset.side === 'closed'`);
await go(`${BASE}/?mode=agent`);
r.새로고침_접힘_유지 = !!(await until(`document.querySelector('.app-agent')?.dataset.side === 'closed' && !document.querySelector('[data-app-switch]')`));
await ev(`localStorage.setItem('acora.app.last.@나', '__bots'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-bots] .bots-main')`);
const mainBC = await rect('[data-bots] .bots-main');
const pBC = await headPos();
r.Bots_접힘_같이 = (await side()) === 'closed' && (await ev(`getComputedStyle(document.querySelector('[data-bots] [data-side-menu]')).display`)) === 'none' && mainBC.l === 0 && JSON.stringify(pBC) === JSON.stringify(pC);
await move(pBC[0][1] + 10, pBC[0][2]);
await until(`document.querySelector('.app-agent').dataset.side === 'peek'`);
const asideBP = await rect('[data-bots] [data-side-menu]'), mainBP = await rect('[data-bots] .bots-main');
r.Bots_떠서_보임 = !!asideBP && asideBP.w > 200 && mainBP.l === 0;
if (!r.Bots_접힘_같이 || !r.Bots_떠서_보임) console.log({ mainBC, pBC, pC, asideBP, mainBP });
await move(900, 500);

await ev(`localStorage.removeItem('acora.side.folded'); localStorage.removeItem('acora.test'); localStorage.removeItem('acora.app.last.@나'); true`);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
