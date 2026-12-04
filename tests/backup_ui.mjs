// 설정 '백업' 줄 시험 (G7, CDP headless Edge). tests/run.mjs가 띄운 시험 서버(시작 때 자동 백업 1개) + 시험 창
// U1 줄 (설정 창 '데이터' 범주, v3 S1): 이름 '자동 백업' · 툴팁 · 마지막 시각 = 서버 last · [지금 백업] · 브라우저 = [폴더 열기] 없음 · 작은 설명 글 없음
// U2 [지금 백업] → 서버 개수 +1 · 시각 다시 그림
// U3 바탕화면 앱 다리(acoraDesktop.openBackups)가 있으면 [폴더 열기] → 다리 부름
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 node tests/backup_ui.mjs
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
const get = async () => (await fetch(BASE + '/api/backup')).json();
const fmt = (t) => { const d = new Date(t), p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const TIP = '하루 한 번 자동 · 최근 7개 · 복원 = 앱을 끄고 이 폴더의 data·home을 제자리에 복사';
const S = '[data-settings] [data-set-row="backup"]';
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const openSettings = async () => {
  await go(`${BASE}/?mode=agent`);
  await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
  await go(`${BASE}/?mode=agent`);
  await until(`!!document.querySelector('.aw-side-foot .aw-me')`);
  await ev(`document.querySelector('.aw-side-foot .aw-me').click(), true`);
  await until(`!!document.querySelector('[data-set-cat="data"]')`);
  await ev(`document.querySelector('[data-set-cat="data"]').click(), true`);
  return until(`!!document.querySelector('${S} [data-backup-last]')`);
};

// U1
let g0 = null; for (let i = 0; i < 40; i++) { g0 = await get(); if (g0.count >= 1) break; await sleep(250); } // 시작 때 자동 백업
await openSettings();
const u1 = await until(`(() => { const s = document.querySelector('${S}'), l = s?.querySelector('[data-backup-last]'); return l && l.textContent !== '확인 중…' && { sec: s.querySelector('.st-k').textContent, tip: s.querySelector('.st-k').title, last: l.textContent,
  now: s.querySelector('[data-backup-now]')?.textContent, open: !!s.querySelector('[data-backup-open]'), muted: s.querySelectorAll('.aw-muted').length, after: !!document.querySelector('[data-settings] [data-set-row="datadir"] [data-datadir]'), dataOpen: !!document.querySelector('[data-datadir-open]') }; })()`);
r.U1_줄 = g0.count >= 1 && u1?.sec === '자동 백업' && u1.tip === TIP && u1.last === fmt(g0.last) && u1.now === '지금 백업' && !u1.open && u1.muted === 0 && u1.after && !u1.dataOpen; // 브라우저 = 데이터 폴더 [열기] 없음 (v9 R)
if (!r.U1_줄) console.log({ g0, u1 });

// U2
await ev(`document.querySelector('${S} [data-backup-now]').click(), true`);
let g1 = null; for (let i = 0; i < 40; i++) { g1 = await get(); if (g1.count === g0.count + 1) break; await sleep(250); }
const u2 = await until(`(() => { const s = document.querySelector('${S}'); return !s.querySelector('[data-backup-now]').disabled && !s.querySelector('[data-backup-err]') && s.querySelector('[data-backup-last]').textContent; })()`);
r.U2_지금백업 = g1.count === g0.count + 1 && u2 === fmt(g1.last);
if (!r.U2_지금백업) console.log({ g0, g1, u2 });

// U3 바탕화면 앱 다리 흉내 (이 시험만, 끝나면 뺌)
const { identifier } = (await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.acoraDesktop = { openBackups: () => { window.__openedBackups = (window.__openedBackups || 0) + 1; return Promise.resolve(true); }, openData: () => { window.__openedData = (window.__openedData || 0) + 1; return Promise.resolve(true); } };` })).result;
await openSettings();
await until(`!!document.querySelector('${S} [data-backup-open]')`);
const label = await ev(`document.querySelector('${S} [data-backup-open]').textContent`);
await ev(`document.querySelector('${S} [data-backup-open]').click(), true`);
const opened = await until(`window.__openedBackups === 1`);
// v9 R 데이터 폴더 [열기] = 같은 다리 규칙 (메인이 아는 데이터 폴더)
await ev(`document.querySelector('[data-datadir-open]')?.click(), true`);
r.R_데이터폴더_열기 = !!(await until(`window.__openedData === 1 && document.querySelector('[data-datadir-open]').textContent === '열기'`, 3000));
await call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
await go(`${BASE}/?mode=agent`);
r.U3_폴더열기_다리 = label === '폴더 열기' && opened === true;
if (!r.U3_폴더열기_다리) console.log({ label, opened });

const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
console.log(r);
console.log(`\n${ok}/${total} 통과`);
ws.close();
process.exit(ok === total ? 0 : 1);
