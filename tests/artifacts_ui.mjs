// Artifacts 화면 시험 (v19 B2, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버 + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs artifacts_ui
// P1 왼쪽 메뉴 차례 Community · Automation · Artifacts · Plugins · P2 agent별 묶음 + 소속 없음(맨 끝) · P3 칩으로 거르기 · P4 폴더를 손으로 넣음·지움 = 바로 줄
// P5 줄 → 아티팩트 탭 · P6 기본 비서 대화의 저장 버튼 → agent 없는 아티팩트 · P7 시안 Library (얼굴 머리 · 갤러리 카드 · 제자리 이름 바꾸기)
import path from 'node:path';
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
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }; // 사람 전용 API (적용·켜기)
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
// 준비: agent 아티팩트 2개(html · 주소) + agent 없는 것 1개 + agent 없는 대화
const tag = Date.now().toString(36).slice(-5);
const ag = (await api('POST', '/api/agents', { as: ME, name: '아트' + tag, role: '시험' })).agent;
const d1 = (await api('POST', '/api/projects/' + ag.id + '/dashboards', { as: ME, kind: 'html', title: '매출 표' + tag, html: '<h1>매출</h1>' })).dashboard;
const d2 = (await api('POST', '/api/projects/' + ag.id + '/dashboards', { as: ME, kind: 'url', title: '바깥 화면' + tag, url: 'https://example.com/x' })).dashboard;
const d3 = (await api('POST', '/api/dashboards', { as: ME, kind: 'html', title: '비서 메모' + tag, html: '<h1>비서</h1>' })).dashboard;
const cN = (await api('POST', '/api/convs', { as: ME })).conv;
if (!d1 || !d2 || !d3 || !cN) { console.log('준비 실패', { d1, d2, d3, cN }); process.exit(1); }

await go(BASE + '/?mode=agent');
await ev("localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', " + JSON.stringify(process.env.UI_SECRET || '') + "); true");
await go(BASE + '/?mode=agent');
await until("!!document.querySelector('[data-k~=aw-side] [data-project=\"" + ag.id + "\"]')");
const PG = '[data-pane="page:artifacts"] [data-arts-page]', row = (d) => PG + ' [data-arts-row="' + d.id + '"]';

// P1 왼쪽 메뉴: Community · Automation · Artifacts · Plugins → 누르면 Artifacts 탭
r.P1_메뉴_차례 = (await ev("[...document.querySelectorAll('[data-k~=aw-side] [data-k~=aw-quick] > [data-k~=aw-row]')].map((e) => e.textContent.trim()).join('|')")) === '커뮤니티|자동화|라이브러리|플러그인';
await click('[data-k~=aw-side] [data-side-artifacts]');
// P2 agent별 묶음 + 소속 없음(맨 끝) · 줄 종류
const p2 = await until("(() => { const p = document.querySelector('" + PG + "'); if (!p || document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab !== 'page:artifacts') return false; const g = (k) => p.querySelector('[data-arts-group=\"' + k + '\"]'); const gs = [...p.querySelectorAll('[data-arts-group]')]; return g('" + ag.id + "') && g('none') && { last: gs.at(-1).dataset.artsGroup, name: g('" + ag.id + "').querySelector('[data-k~=aup-sub]').lastChild.textContent, none: g('none').querySelector('[data-k~=aup-sub]').lastChild.textContent, inAg: [...g('" + ag.id + "').querySelectorAll('[data-arts-row]')].map((e) => e.dataset.artsRow + ':' + e.dataset.artsKind), inNone: [...g('none').querySelectorAll('[data-arts-row]')].map((e) => e.dataset.artsRow), h1: p.querySelector('h1').textContent, side: document.querySelector('[data-k~=aw-side] [data-side-artifacts]').matches('[data-k~=on]') }; })()", 12000);
r.P2_묶음_소속없음 = !!p2 && p2.last === 'none' && p2.name === ag.name && p2.none === '소속 없음' && p2.inAg.length === 2 && p2.inAg.includes(d1.id + ':html') && p2.inAg.includes(d2.id + ':url') && p2.inNone.includes(d3.id) && p2.h1 === '라이브러리' && p2.side;
if (!r.P2_묶음_소속없음) console.log({ p2 });
await shot('artifacts-page.png');
// P3 칩 = agent로 거르기
await click(PG + ' [data-arts-filter="none"]');
const p3a = await until("(() => { const p = document.querySelector('" + PG + "'); const gs = [...p.querySelectorAll('[data-arts-group]')].map((e) => e.dataset.artsGroup); return gs.join() === 'none' && p.querySelector('[data-arts-filter=\"none\"]').getAttribute('aria-pressed') === 'true'; })()", 4000);
await click(PG + ' [data-arts-filter="' + ag.id + '"]');
const p3b = await until("[...document.querySelectorAll('" + PG + " [data-arts-group]')].map((e) => e.dataset.artsGroup).join() === '" + ag.id + "'", 4000);
await click(PG + ' [data-arts-filter="all"]');
const p3c = await until("document.querySelectorAll('" + PG + " [data-arts-group]').length >= 2", 4000);
r.P3_칩_거르기 = !!p3a && !!p3b && !!p3c;
// P4 폴더를 손으로 넣음 → 바로 줄 (소속 없음) · 지움 → 사라짐
const HOME = process.env.HOME_DIR, hand = path.join(HOME, 'artifacts', '손으로 넣음' + tag);
fs.mkdirSync(hand, { recursive: true }); fs.writeFileSync(path.join(hand, 'index.html'), '<h1>손</h1>');
const p4a = await until("[...document.querySelectorAll('" + PG + " [data-arts-group=\"none\"] [data-k~=aup-name]')].some((e) => e.textContent === '손으로 넣음" + tag + "')", 8000);
for (let i = 0; i < 50 && !fs.existsSync(path.join(hand, 'meta.json')); i++) await sleep(100); // 서버가 meta.json 쓰기를 끝낸 뒤 지움 (쓰는 중에 지우면 쓰기가 폴더를 되살림)
fs.rmSync(hand, { recursive: true, force: true });
const p4b = await until("![...document.querySelectorAll('" + PG + " [data-k~=aup-name]')].some((e) => e.textContent === '손으로 넣음" + tag + "')", 8000);
r.P4_폴더_손으로_넣음_지움 = !!p4a && !!p4b;
// P7 (C8 시안 Library) 묶음 머리 = 얼굴 + 이름(개수 없음) · 칩 얼굴 · 폭 940 · 알약 토글 → 갤러리 카드(표지 = 본문 1/3) · ⋯ 이름 바꾸기 = 제자리 입력 (Esc 그대로 · Enter 저장) · 다시 리스트
const G1 = PG + ' [data-arts-group="' + ag.id + '"] [data-k~=aup-sub]';
const p7a = await ev(`(() => { const h = document.querySelector(${JSON.stringify(G1)}); return { text: h?.textContent, face: !!h?.querySelector('[data-k~=aw-agav]'), chip: !!document.querySelector(${JSON.stringify(PG + ' [data-arts-filter="' + ag.id + '"] [data-k~=aw-agav]')}), max: getComputedStyle(document.querySelector(${JSON.stringify(PG)}).firstElementChild).maxWidth }; })()`);
await click(PG + ' [data-view-mode="gallery"]');
const CARD = row(d1) + '[data-arts-card]';
const p7b = await until(`(() => { const c = document.querySelector(${JSON.stringify(CARD)}); return !!c && document.querySelector(${JSON.stringify(PG + ' [data-view-mode="gallery"]')}).getAttribute('aria-checked') === 'true' && !!c.querySelector('iframe[src*="/raw"]') && c.querySelector('[data-k~=aup-name]')?.textContent === ${JSON.stringify(d1.title)}; })()`, 5000);
await shot('library-gallery.png');
const NEW = '바뀐 표' + tag;
const rn = async (key) => {
  await click(row(d1) + ' [data-item-more]');
  await until(`!!document.querySelector('[data-item-menu] [data-item-act="rename"]')`, 3000);
  await click('[data-item-menu] [data-item-act="rename"]');
  const open = await until(`document.activeElement?.matches(${JSON.stringify(row(d1) + ' [data-arts-rename]')}) && document.activeElement.value === ${JSON.stringify(d1.title)}`, 3000);
  await ev(`(() => { const i = document.activeElement; i.value = ${JSON.stringify(NEW)}; i.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true })); return true; })()`);
  return open;
};
const titleOf = async () => (await api('GET', '/api/dashboards?' + Q)).dashboards?.find((x) => x.id === d1.id)?.title;
const esc = await rn('Escape');
await sleep(600);
const keep = await titleOf();
const ent = await rn('Enter');
const p7c = await until(`!document.querySelector(${JSON.stringify(row(d1) + ' [data-arts-rename]')}) && document.querySelector(${JSON.stringify(row(d1) + ' [data-k~=aup-name]')})?.textContent === ${JSON.stringify(NEW)}`, 5000);
const got = await titleOf();
await click(PG + ' [data-view-mode="list"]');
const p7d = await until(`!document.querySelector(${JSON.stringify(PG + ' [data-arts-card]')}) && !!document.querySelector(${JSON.stringify(row(d1))})`, 3000);
r.P7_라이브러리_시안 = p7a.text === ag.name.slice(0, 1) + ag.name && p7a.face && p7a.chip && p7a.max === '940px' && !!p7b && !!esc && keep === d1.title && !!ent && !!p7c && got === NEW && !!p7d;
if (!r.P7_라이브러리_시안) console.log({ p7a, p7b, esc, keep, ent, p7c, got, p7d });

// P5 줄 → 아티팩트 탭 (agent 없는 것도 열림 · 주인 = 저장한 사람 → 항목 메뉴 있음)
await click(row(d3));
const p5 = await until("document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'dash:" + d3.id + "' && !!document.querySelector('[data-pane=\"dash:" + d3.id + "\"] iframe')", 8000);
r.P5_줄_아티팩트_탭 = !!p5;
if (!r.P5_줄_아티팩트_탭) console.log({ tab: await ev("document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab") });
// P6 기본 비서 대화(agent 없음)의 저장 버튼 = 켜짐 → agent 없는 아티팩트로 저장 → Artifacts 화면 소속 없음에 줄
await ev("window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: " + JSON.stringify(cN.id) + " } })); true");
const pane = '[data-pane="conv:' + cN.id + '"]';
await until("document.querySelector('" + pane + "')?.style.display === 'flex'");
const TEXT = ['결과예요.', '', '```artifact title="비서 그림' + tag + '"', '<h1>그림</h1>', '```'].join('\n');
await ev("window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: " + JSON.stringify(cN.id) + ", msg: { id: 'MB1', authorType: 'agent', author: 'AI', text: " + JSON.stringify(TEXT) + ", steps: [] } } })); true");
const sv = pane + ' [data-msg="MB1"] [data-art-save]';
const p6a = await until("(() => { const s = document.querySelector('" + sv + "'); return s && !s.disabled && s.textContent.trim(); })()", 8000);
await click(sv);
const p6b = await until("!!document.querySelector('" + pane + " [data-msg=\"MB1\"] [data-art-saved]')", 8000);
const saved = ((await api('GET', '/api/dashboards?' + Q)).dashboards || []).find((x) => x.title === '비서 그림' + tag);
await click('[data-k~=aw-side] [data-side-artifacts]');
const p6c = saved && await until("!!document.querySelector('" + PG + " [data-arts-group=\"none\"] [data-arts-row=\"" + saved.id + "\"]')", 6000);
r.P6_기본_비서_저장 = p6a === '저장' && !!p6b && !!saved && saved.projectId === null && fs.existsSync(path.join(HOME, 'artifacts', '비서 그림' + tag, 'index.html')) && !!p6c;
if (!r.P6_기본_비서_저장) console.log({ p6a, p6b, saved, p6c });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log((r[k] ? 'PASS' : 'FAIL') + ' ' + k);
console.log('\n' + ok.length + '/' + keys.length + ' 통과');
process.exit(ok.length === keys.length ? 0 : 1);
