// 탭 줄 시험 (11-29 Track E, CDP, headless Edge): 같은 너비(Chrome 방식)·함께 줄어듦·최소 너비·창 크기 바꾸면 다시 계산 · + 새 탭(빈 화면)·닫기·교체·복원
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/tabs_ui.mjs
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const size = (width) => call('Emulation.setDeviceMetricsOverride', { width, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
await size(1500);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fresh = async () => { await ev(`localStorage.removeItem('acora.tabs.v2'); true`); await go(`${BASE}/?mode=agent`); await until(`!!document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]')`); };
const plus = async (k) => { for (let i = 0; i < k; i++) await click('[data-newtab]'); await sleep(300); };
// 탭 너비들 · 마지막 탭 오른쪽 끝 · + 왼쪽 끝 · 탭 띠 오른쪽 끝
const geo = () => ev(`(() => { const t = [...document.querySelectorAll('[data-k~=aw-tab]')], p = document.querySelector('[data-newtab]'), s = document.querySelector('[data-k~=aw-tabs]');
  const last = t[t.length - 1]?.getBoundingClientRect(), pb = p?.getBoundingClientRect();
  return { n: t.length, w: t.map((e) => Math.round(e.getBoundingClientRect().width * 10) / 10), lastR: last?.right ?? 0, plusL: pb?.left ?? -1, plusR: pb?.right ?? -1, stripR: s.getBoundingClientRect().right }; })()`);
const eq = (w) => w.length > 0 && Math.max(...w) - Math.min(...w) <= 1;
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const A = (await api('POST', '/api/convs', { as: '@나' })).conv.id;
await go(`${BASE}/?mode=agent`);
await fresh();
await until(`!!document.querySelector('[data-conv="${A}"]')`);

// 1. + 새 탭: 빈 화면 · 고른 탭 · 제목 '새 탭' · + 툴팁 · + 는 마지막 탭 바로 오른쪽
const tip = await ev(`document.querySelector('[data-newtab]')?.getAttribute('aria-label')`);
await plus(1);
const b1 = await ev(`(() => { const t = document.querySelector('[data-k~=aw-tab][data-k~=on]'), k = t?.dataset.tab || '', p = document.querySelector('[data-pane="' + k + '"]');
  return { k, label: t?.querySelector('[data-k~=aw-ellipsis]')?.textContent, kind: !!t?.querySelector('[data-k~=k]'), shown: !!p && getComputedStyle(p).display !== 'none', start: p?.querySelector('[data-start] h1')?.textContent, fold: p?.querySelector('[data-start] [data-composer]')?.dataset.cmpOpen }; })()`);
const g1 = await geo();
r.새탭_빈화면 = tip === '새 탭' && b1.k.startsWith('blank:') && b1.label === '새 탭' && !b1.kind && b1.shown && b1.start === '무엇을 맡길까요' && b1.fold === '0'; // 새 탭 = 시작 화면 (S1)
if (!r.새탭_빈화면) console.log({ tip, b1 });
r.플러스_마지막탭_오른쪽 = g1.n === 1 && g1.plusL >= g1.lastR - 1 && g1.plusL - g1.lastR < 12;
if (!r.플러스_마지막탭_오른쪽) console.log({ g1 });

// 2. 탭 3개: 같은 너비 · + 는 마지막 탭 오른쪽 · x 는 고른 탭에만 보임
await plus(2);
const g3 = await geo();
const x3 = await ev(`[...document.querySelectorAll('[data-k~=aw-tab]')].map((t) => t.matches('[data-k~=on]') + ':' + getComputedStyle(t.querySelector('[data-k~=x]')).visibility)`);
r.탭3_같은너비 = g3.n === 3 && eq(g3.w) && g3.plusL >= g3.lastR - 1 && g3.plusL - g3.lastR < 12;
r.닫기_고른탭만 = x3.length === 3 && x3.every((s) => (s.startsWith('true') ? s.endsWith('visible') : s.endsWith('hidden')));
if (!r.탭3_같은너비 || !r.닫기_고른탭만) console.log({ g3, x3 });

// 3. 탭 12개: 모두 같은 너비 · 3개일 때보다 좁음 · 최소(40px, 12-13 T4b 시안) 이상 · + 는 띠 안
await plus(9);
const g12 = await geo();
r.탭12_함께_줄어듦 = g12.n === 12 && eq(g12.w) && g12.w[0] < g3.w[0] && g12.w[0] >= 40 && g12.plusR <= g12.stripR + 1;
if (!r.탭12_함께_줄어듦) console.log({ g12, w3: g3.w[0] });

// 4. 창을 줄이면 다시 계산 (더 좁아지고 여전히 같은 너비)
await size(1000); await sleep(300);
const gS = await geo();
r.창크기_다시계산 = gS.n === 12 && eq(gS.w) && gS.w[0] < g12.w[0] && gS.w[0] >= 40;
if (!r.창크기_다시계산) console.log({ gS, w12: g12.w[0] });

// 5. 탭 30개: 최소 너비에서 멈춤(스크롤 없음, 넘친 탭은 가려짐) · 좁은 탭은 아이콘만·x 는 고른 탭에만 · + 는 보이는 자리
await plus(18);
const g30 = await geo();
const nar = await ev(`(() => { const t = [...document.querySelectorAll('[data-k~=aw-tab]')]; return { offX: t.filter((e) => !e.matches('[data-k~=on]')).every((e) => getComputedStyle(e.querySelector('[data-k~=x]')).display === 'none'), onX: getComputedStyle(document.querySelector('[data-k~=aw-tab][data-k~=on] [data-k~=x]')).display !== 'none' }; })()`);
r.최소너비_멈춤 = g30.n === 30 && eq(g30.w) && Math.abs(g30.w[0] - 40) <= 1 && g30.plusR <= g30.stripR + 1 && g30.plusL > 0;
r.좁은탭_닫기 = nar.offX && nar.onX;
if (!r.최소너비_멈춤 || !r.좁은탭_닫기) console.log({ g30, nar });
await size(1500);

// 6. 빈 탭 복원(다른 화면 탭처럼 저장) · 닫기 · 왼쪽에서 열면 그 자리에서 교체
await fresh(); await plus(1);
const bk = await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
await go(`${BASE}/?mode=agent`); await until(`!!document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]')`);
const rs = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === ${JSON.stringify(bk)}`);
r.빈탭_복원 = !!rs;
await click('[data-k~=aw-tab][data-k~=on] [data-k~=x]'); await sleep(300);
r.빈탭_닫기 = (await ev(`!document.querySelector('[data-k~=aw-tab]') && !!document.querySelector('[data-k~=aw-main] > [data-start]')`)) === true;
await plus(1);
await click(`[data-conv="${A}"]`); await sleep(400);
const rp = await ev(`[...document.querySelectorAll('[data-k~=aw-tab]')].map((t) => t.dataset.tab + (t.matches('[data-k~=on]') ? '*' : ''))`);
r.빈탭_교체 = rp.length === 1 && rp[0] === `conv:${A}*`;
if (!r.빈탭_교체) console.log({ rp });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
