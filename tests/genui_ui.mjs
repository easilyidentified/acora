// 생성형 UI 화면 시험 (docs/specs/generative-ui-v0.md, CDP·headless Edge). 진짜 claude 없음: AI 글은 시험 고리 acora:test-msg로 넣음
// 실행: node tests/run.mjs genui_ui
// G1 마크다운 속 사진: media:만 img (표 칸 s), 인터넷 사진은 설명 글
// G2 ```ui: 사람 명단 표(칸 안 사진) · 글 옆 사진(행) · 사진 격자 · 비교 · B층 조각(숫자·링크) · 오류 블록(허용 목록 밖) · 테마 (어두움·밝음 카드 바탕 = Acora 토큰)
// G4 결과물 자리: display="panel"이면 작아도 패널 카드, display="inline"이면 커도 대화 안
// G5 설정 [끔|보통|많이]·사진 포함: 끔 → ```ui가 글 목록으로 · 사진 끔 → img 없음 · 되돌리기
// R1 (T5 V1) 요소 목록 원본(shared/genui/registry.mjs)의 예시가 모두 화면에 그려짐 (오류 줄 없음) · V2 차트 강조 = AI가 짚은 하나 · V3 상자(숫자 = 상자 없이, 차트 = 제목 + 전체 화면) · 깨지면 한 줄만
// V4 (T5) 시안 요소 7: 숫자 3칸 · 겹 막대 강조는 이름 준 항목만 · 선 점 값 · 비중 진하게 · 표 정렬·'외 N건'·전체 화면 전부 · 값 고르기 끌기 → [정하기] → 주인 말 · 할 일 체크
// V5 (T5) 누르는 요소: 초안 고침 → [보내기 요청] → 주인 말에 고친 값 + 잠김 · 고치는 목록 · 고르기 · 일정 직접 입력 · 상태(체크·고친 값)가 다시 열어도 그대로 · ui-state API · 긴 내용·빈 내용
// V7 (T5) 더 많은 요소 13: 예시마다 그림(종류 고리·크기·강조 하나) · 열지도·트리맵 마우스 값 한 줄 · 탭·접기·칸반 옮기기 → 다시 열어도 그대로 · 긴 내용·빈 내용(대화 폭 안, 빈 것 = 한 줄) · 테마 3개
import fs from 'node:fs';
import { PARTS, BUNDLES } from '../shared/genui/registry.mjs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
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
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '생성UI' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);
const F = '```';
// 진짜 사진 대신 창에서 그린 PNG를 데이터 폴더 media/에 넣음 (서버는 모르는 번호면 기록을 다시 읽음)
const DATA_DIR = process.env.DATA_DIR;
if (DATA_DIR) {
  const ids = ['mabc1234', 'mabc1235', 'mabc1236', 'mabc1240', 'mabc1241', 'mabc1242'], cols = ['#4f7cac', '#a0522d', '#5a6b8c', '#2e8b57', '#8a2be2', '#c0392b'];
  const mdir = `${DATA_DIR}/media`; fs.mkdirSync(mdir, { recursive: true });
  let idx = {}; try { idx = JSON.parse(fs.readFileSync(`${mdir}/index.json`, 'utf8')); } catch {}
  for (let i = 0; i < ids.length; i++) {
    const b64 = await ev(`(() => { const c = document.createElement('canvas'); c.width = c.height = 240; const g = c.getContext('2d'); g.fillStyle = ${JSON.stringify(cols[i])}; g.fillRect(0, 0, 240, 240);
      g.fillStyle = '#f1d3b3'; g.beginPath(); g.arc(120, 96, 48, 0, 7); g.fill(); g.beginPath(); g.ellipse(120, 220, 84, 60, 0, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; })()`);
    const buf = Buffer.from(b64, 'base64'); fs.writeFileSync(`${mdir}/${ids[i]}.png`, buf);
    idx[ids[i]] = { ext: 'png', bytes: buf.length, at: new Date().toISOString(), page: 'https://site.test/speakers' };
  }
  fs.writeFileSync(`${mdir}/index.json`, JSON.stringify(idx));
}
const msg = (id, text) => fire('acora:test-msg', { convId: conv.id, msg: { id, authorType: 'agent', author: 'AI', text } });
const M = (id) => `${pane} [data-msg="${id}"]`;

// G1 마크다운 속 사진
await msg('A1', ['연사입니다', '', '| 사진 | 이름 |', '|---|---|', '| ![김](media:mabc1234 "s") | 김민준 |', '', '외부 사진: ![외부](https://evil.test/x.png)'].join('\n'));
const g1 = await until(`(() => { const t = document.querySelector('${M('A1')} table'); if (!t) return null; const i = t.querySelector('td img[data-k~=gu-img][data-k~=s]');
  return { img: i?.getAttribute('src'), alt: document.querySelector('${M('A1')} [data-img-alt]')?.textContent, ext: !!document.querySelector('${M('A1')} img[src*="evil"]') }; })()`);
r.G1_마크다운_사진 = g1?.img === '/api/media/mabc1234' && g1.alt === '(사진: 외부)' && !g1.ext;
if (!r.G1_마크다운_사진) console.log({ g1 });

// G2 ```ui
const people = { bundle: 'people', rows: [{ photo: 'media:mabc1234', name: '김민준', org: '서울대', note: '생성형 AI' }, { photo: 'media:mabc1235', name: '이서연', org: 'KAIST', note: '로봇' }] };
const mt = { bundle: 'media-text', photo: 'media:mabc1236', title: '갤럭시 폴드8', text: '펼친 두께 3.9mm' };
const gal = { bundle: 'gallery', columns: 3, items: ['a', 'b', 'c'].map((c, i) => ({ photo: `media:mabc12${40 + i}`, caption: c })) };
const cmp = { bundle: 'compare', items: [{ title: 'A', rows: [['가격', '1']] }, { title: 'B', rows: [['가격', '2']] }] };
const blk = { components: [{ id: 'root', component: 'Row', children: ['m1', 'l1'] }, { id: 'm1', component: 'Metric', label: '조회 중앙값', value: '193', delta: '+12%', weight: 1 }, { id: 'l1', component: 'Link', title: '출처', url: 'https://example.com/a', summary: '한 줄', weight: 1 }] };
const bad = { components: [{ id: 'root', component: 'TextField', label: '비밀번호', value: '', variant: 'obscured' }] };
await msg('U1', [ '명단', `${F}ui`, JSON.stringify(people), F, '제품', `${F}ui`, JSON.stringify(mt), F, '격자', `${F}ui`, JSON.stringify(gal), F ].join('\n'));
await msg('U2', [ `${F}ui`, JSON.stringify(cmp), F, `${F}ui`, JSON.stringify(blk), F, `${F}ui`, JSON.stringify(bad), F ].join('\n'));
const g2 = await until(`(() => { const u = [...document.querySelectorAll('${M('U1')} [data-ui-block]')], v = [...document.querySelectorAll('${M('U2')} [data-ui-block]')]; if (u.length < 3 || v.length < 2) return null;
  const t = u[0].querySelector('table[data-k~=gu-table]'), row = u[1].querySelector('a2ui-basic-row');
  const loaded = [...document.querySelectorAll('${M('U1')} img')].filter((i) => i.complete && i.naturalWidth > 0).length;
  if (loaded < 6) return null;
  return { loaded, cellImgs: t ? t.querySelectorAll('td img').length : -1, head: t ? [...t.querySelectorAll('th')].map((x) => x.textContent).join() : '', name: t?.querySelector('td strong')?.textContent,
    rowImg: !!row?.querySelector('img') && /폴드8/.test(row?.textContent || ''), grid: u[2].querySelectorAll('[data-k~=gu-grid] [data-k~=gu-cell] img').length,
    cmpCards: v[0].querySelectorAll('.a2ui-card').length, metric: v[1].querySelector('[data-k~=gu-metric-v]')?.textContent, link: v[1].querySelector('a[data-k~=gu-link]')?.getAttribute('href'),
    err: document.querySelector('${M('U2')} [data-ui-error]')?.textContent || '', why: document.querySelector('${M('U2')} [data-ui-error]')?.dataset.why || '', raw: document.querySelector('${M('U2')}').textContent.includes('obscured') }; })()`, 20000);
await shot('genui_1_dark.png');
r.G2_묶음_조각 = g2?.cellImgs === 2 && g2.loaded === 6 && g2.head === '사진,이름,소속,메모' && g2.name === '김민준' && g2.rowImg && g2.grid === 3 && g2.cmpCards === 2 && g2.metric === '193' && g2.link === 'https://example.com/a' && g2.err === '요소를 그리지 못함' && /비밀번호/.test(g2.why) && !g2.raw; // 깨지면 한 줄만, 원본 JSON 없음 (T5 V3) · 11-25 H2부터 입력칸은 허용, 가린 입력칸(obscured)은 막힘 (낱말 검사는 v19 A5에서 없앰)
if (!r.G2_묶음_조각) console.log({ g2 });
await click(`${M('U1')} td img`);
const zoom = await until(`(() => { const z = document.querySelector('[data-img-zoom]'); return z && z.querySelector('[data-k~=gu-zoom-src] a')?.getAttribute('href'); })()`);
await shot('genui_1b_zoom.png');
await click('[data-img-zoom]');
r.G4_사진_크게_출처 = zoom === 'https://site.test/speakers' && !!(await until(`!document.querySelector('[data-img-zoom]')`));
if (!r.G4_사진_크게_출처) console.log({ zoom });
const bg = () => ev(`getComputedStyle(document.querySelector('${M('U2')} .a2ui-card')).backgroundColor`);
const surf = () => ev(`(() => { const d = document.createElement('div'); d.style.background = 'var(--a-tint)'; document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })()`);
const dark = { card: await bg(), token: await surf() };
await ev(`document.documentElement.dataset.theme = 'light'; true`); await sleep(300);
const light = { card: await bg(), token: await surf() };
await shot('genui_2_light.png');
await ev(`delete document.documentElement.dataset.theme; true`);
r.G2_테마_토큰 = dark.card === dark.token && light.card === light.token && dark.card !== light.card;
if (!r.G2_테마_토큰) console.log({ dark, light });

// G4 결과물 자리
const small = '<!DOCTYPE html><html><body><p>작은 결과물</p></body></html>', big = '<!DOCTYPE html><html><body>' + '<p>줄</p>'.repeat(900) + '</body></html>';
await msg('P1', [`${F}artifact title="작은 패널" display="panel"`, small, F].join('\n'));
const p1 = await until(`!!document.querySelector('${M('P1')} [data-art-card]') && !!document.querySelector('${pane} [data-k~=aw-artpanel] [data-art-panel]')`);
await click(`${pane} [data-k~=aw-artpanel] [data-art-back]`);
await msg('P2', [`${F}artifact title="큰 대화 안" display="inline"`, big, F].join('\n'));
const p2 = await until(`!!document.querySelector('${M('P2')} iframe') && !document.querySelector('${M('P2')} [data-art-card]') && !document.querySelector('${pane} [data-k~=aw-artpanel]')`);
r.G4_자리표시 = !!p1 && !!p2;
if (!r.G4_자리표시) console.log({ p1, p2 });

// G5 설정: 끔 → 글 목록 · 사진 끔 → img 없음 · 되돌림
const openSettings = async () => { await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]')); await until(`!!document.querySelector('[data-set-cat="look"]')`); await click('[data-set-cat="look"]'); return until(`!!document.querySelector('[data-settings] [data-viz-pick]')`); }; // 설정 창 '화면' 범주 (v3 S1)
const slide = (k, v) => ev(`(() => { const e = document.querySelector('[data-theme-slider="${k}"]'); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '${v}'); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const back = async () => { await fire('mmp:open-conv', { id: conv.id }); return until(`document.querySelector('${pane}')?.style.display === 'flex'`); };
const seg = await openSettings();
const segTxt = await ev(`[...document.querySelectorAll('[data-settings] [data-viz-pick]')].map((b) => b.textContent + ':' + b.getAttribute('aria-checked')).join(',')`);
await click('[data-settings] [data-viz-pick="off"]');
const s1 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).viz === 'off')()`);
await back();
const offV = await until(`(() => { const p = document.querySelector('${M('U1')} [data-ui-plain]'); return p && !document.querySelector('${M('U1')} [data-ui-block]') && !document.querySelector('${M('A1')} img[data-k~=gu-img]') && p.textContent.includes('김민준'); })()`);
await shot('genui_3_off.png');
await openSettings(); await click('[data-settings] [data-viz-pick="normal"]');
await until(`(async () => (await (await fetch('/api/settings/ui')).json()).viz === 'normal')()`);
await click('[data-settings] [data-viz-photos]');
const s2 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).photos === false)()`);
await back();
const noPhoto = await until(`(() => { const b = document.querySelector('${M('U1')} [data-ui-block]'); return !!b && !b.querySelector('img') && !document.querySelector('${M('A1')} img[data-k~=gu-img]') && [...b.querySelectorAll('th')].map((x) => x.textContent).join() === '이름,소속,메모'; })()`);
await openSettings(); await click('[data-settings] [data-viz-photos]');
const s3 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).photos === true)()`);
r.G5_설정 = !!seg && segTxt === '끔:false,보통:true,많이:false' && !!s1 && !!offV && !!s2 && !!noPhoto && !!s3;
if (!r.G5_설정) console.log({ segTxt, s1, offV, s2, noPhoto, s3 });

// G7 (11-25) 숫자 묶음·단계·강조 상자·차트
await fire('mmp:open-conv', { id: conv.id }); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await msg('S7', [`${F}ui`, JSON.stringify({ bundle: 'metrics', items: [{ label: '게시물', value: '412' }, { label: '조회 중앙값', value: '193', delta: '+17%' }] }), F,
  `${F}ui`, JSON.stringify({ bundle: 'steps', items: [{ date: '1/6', title: '개막', text: '라스베가스' }, { date: '1/9', title: '폐막' }] }), F,
  `${F}ui`, JSON.stringify({ bundle: 'callout', tone: 'warn', title: '주의', text: '시트 쓰기 권한이 없어요' }), F,
  `${F}ui`, JSON.stringify({ bundle: 'chart', kind: 'bar', title: '월별 조회', labels: ['1월', '2월', '3월'], series: [{ name: '조회', values: [120, 165, 193] }], highlight: '2월' }), F].join('\n'));
const g7 = await until(`(() => { const b = [...document.querySelectorAll('${M('S7')} [data-ui-block]')]; if (b.length < 4) return null;
  if (!b[0].querySelector('[data-k~=gu-metric], [data-ui-error]')) return null;
  return { errs: [...document.querySelectorAll('${M('S7')} [data-ui-error]')].map((e) => e.textContent).join(' | '), metrics: b[0].querySelectorAll('[data-k~=gu-metric]').length, delta: b[0].querySelector('[data-k~=gu-metric-d][data-k~=up]')?.textContent, steps: b[1].querySelectorAll('a2ui-basic-row').length,
    callout: b[2].querySelector('[data-k~=gu-callout][data-k~=warn]')?.textContent, chart: b[3].querySelectorAll('[data-k~=gu-chart] [data-chart-bars] [data-chart-row]').length === 3,
    runs: [...b[3].querySelectorAll('[data-chart-row][data-hi]')].map((e) => e.dataset.chartRow).join(),
    title: b[3].closest('[data-viz-box]')?.querySelector('[data-viz-title]')?.textContent, inTitle: !!b[3].querySelector('[data-k~=gu-chart] b') }; })()`, 12000);
await shot('genui_4_g7.png');
r.G7_묶음 = g7?.metrics === 2 && g7.delta === '+17%' && g7.steps === 2 && /권한/.test(g7.callout || '') && g7.chart && g7.runs === '2월' && g7.title === '월별 조회' && !g7.inTitle; // T5 V4: 강조 = AI가 짚은 항목만 (가장 큰 것 아님)
if (!r.G7_묶음) console.log({ g7, html: await ev(`(document.querySelector('${M('S7')}')?.innerHTML || 'no msg').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').slice(0, 600)`) });

// H1 (T5 V3) 상자: 숫자·강조 상자 = 상자 없이 · 단계·차트 = 상자 + 전체 화면 + 저장 (V6, 저장 자체는 viz_save_ui) · '코드' 단추 없음 · 전체 화면 열고 닫기 ('보드에 올리기'는 11-28 제거)
const h1 = await ev(`(() => { const b = [...document.querySelectorAll('${M('S7')} [data-ui-block]')], box = (i) => b[i].closest('[data-viz-box]');
  return { bare: !!b[0].closest('[data-viz-bare]') && !box(0) && !!b[2].closest('[data-viz-bare]') && !box(2), boxed: !!box(1)?.querySelector('[data-viz-full-open]') && !!box(3)?.querySelector('[data-viz-full-open]'),
    noCode: !document.querySelector('${pane} [data-wg-code], ${pane} [data-wg-board]'), save: !!box(1)?.querySelector('[data-viz-save]') && !!box(3)?.querySelector('[data-viz-save]') }; })()`);
await ev(`(() => { const b = [...document.querySelectorAll('${M('S7')} [data-ui-block]')][3]; b.scrollIntoView({ block: 'center' }); b.closest('[data-viz-box]').querySelector('[data-viz-full-open]').click(); return true; })()`);
const h1f = await until(`(() => { const f = document.querySelector('[data-viz-full]'), s = f?.querySelector('[data-chart-bars]'); return s && s.getBoundingClientRect().width > 600 ? f.querySelector('h2')?.textContent : null; })()`, 8000);
await shot('genui_4b_full.png');
await click('[data-viz-full-close]');
const h1c = await until(`!document.querySelector('[data-viz-full]')`, 4000);
r.H1_상자 = !!h1 && h1.bare && h1.boxed && h1.noCode && h1.save && h1f === '월별 조회' && !!h1c;
if (!r.H1_상자) console.log({ h1, h1f, h1c });

// R1 (T5 V1) 목록 원본의 예시 37개 (조각 20 · 묶음 17, AI에게 안 알리는 것 포함)가 모두 그려짐: 오류 줄 없음 · 칸마다 크기 있음
const ALL = [...PARTS, ...BUNDLES];
await msg('R1', ALL.map((x) => [`${F}ui`, JSON.stringify(x.example), F].join('\n')).join('\n\n'));
const r1 = await until(`(() => { const b = [...document.querySelectorAll('${M('R1')} [data-ui-block]')], e = [...document.querySelectorAll('${M('R1')} [data-ui-error]')];
  if (b.length + e.length < ${ALL.length}) return null; return { blocks: b.length, errs: e.map((x) => x.dataset.why), empty: b.filter((x) => !(x.getBoundingClientRect().height > 0)).length }; })()`, 20000);
await ev(`document.querySelector('${M('R1')}').scrollIntoView({ block: 'start' }), true`); await sleep(300);
await shot('genui_7_registry.png');
r.R1_목록예시_모두그림 = r1?.blocks === ALL.length && !r1.errs.length && r1.empty === 0;
if (!r.R1_목록예시_모두그림) console.log({ r1 });

// V4·V5 (T5 2부) 새 요소: 서버에 저장되는 진짜 글(시험 고리 messages/_test)이라 다시 열어도 상태가 남는지 볼 수 있음
const SV = (o) => [`${F}ui`, JSON.stringify(o), F].join('\n');
const TX = [['11/02', '광고 A', 38], ['11/05', '광고 B', 12], ['11/09', '광고 A', 41], ['11/12', '구독', 9], ['11/16', '광고 A', 27], ['11/20', '식비', 18], ['11/23', '광고 C', 55], ['11/28', '구독', 6]];
const V4 = [
  { bundle: 'metrics', items: [{ label: '11월 사용', value: '320만' }, { label: '10월보다', value: '+38만', delta: '+13%' }, { label: '큰 결제', value: '3건' }] },
  { bundle: 'chart', kind: 'bar', title: '11월 항목별 사용', labels: ['광고', '구독', '식비', '교통'], series: [{ name: '11월', values: [120, 40, 65, 22] }], compare: { name: '10월', values: [82, 45, 60, 25] }, highlight: '광고' },
  { bundle: 'chart', kind: 'line', title: '광고비 6개월', labels: ['6월', '7월', '8월', '9월', '10월', '11월'], series: [{ name: '광고비', values: [40, 42, 45, 52, 82, 120] }] },
  { bundle: 'chart', kind: 'share', title: '11월 지출 비중', labels: ['광고', '구독', '식비', '교통'], series: [{ name: '11월', values: [120, 40, 65, 22] }] },
  { bundle: 'table', title: '11월 광고 결제', columns: ['날짜', '어디', '금액'], rows: TX },
  { bundle: 'pick-number', title: '12월 광고 예산', min: 40, max: 150, step: 5, value: 90, unit: '만 원', base: { label: '11월', value: 120 } },
  { bundle: 'checklist', title: '이번 주 할 일', items: ['광고 플랫폼 A 자동 충전 한도 확인', '안 쓰는 구독 정리', '12월 예산을 장부에 적기'] },
];
const V5 = [
  { bundle: 'draft', title: '메일 초안', to: 'kim@example.com', subject: '12월 견적 요청', body: '안녕하세요.\n12월 견적을 부탁드립니다.' },
  { bundle: 'edit-list', title: '발표 순서', items: ['인사', '지난달 결과', '12월 계획'] },
  { bundle: 'choose', title: '어느 안으로 갈까요?', options: ['A안', 'B안', 'C안'], multi: true },
  { bundle: 'schedule', title: '회의 시간', options: ['12/16(화) 14:00', '12/17(수) 10:00'] },
];
const LONG = '아주 긴 이름이 들어간 항목 '.repeat(12);
const V9 = [ // 긴 내용 · 빈 내용 (깨지지 않음: 빈 차트 = 상자 안 한 줄 · 빈 할 일 = 한 줄 · 빈 표·빈 목록 = 그대로 그림)
  { bundle: 'chart', kind: 'bar', title: LONG, labels: [LONG, '짧음'], series: [{ name: '값', values: [123456789, 2] }], highlight: LONG },
  { bundle: 'table', title: '긴 표', columns: ['이름', '설명', '금액'], rows: [[LONG, LONG + LONG, 987654321]] },
  { bundle: 'checklist', title: '긴 할 일', items: [LONG + LONG] },
  { bundle: 'draft', title: '긴 초안', to: 'a@b.c', body: (LONG + '\n').repeat(8) },
  { bundle: 'chart', kind: 'line', title: '빈 차트', labels: [], series: [{ name: 'x', values: [] }] },
  { bundle: 'table', title: '빈 표', columns: ['a', 'b'], rows: [] },
  { bundle: 'edit-list', title: '빈 목록', items: [] },
  { bundle: 'checklist', title: '빈 할 일', items: [] },
];
const put = async (text) => (await api('POST', `/api/convs/${conv.id}/messages/_test`, { as: ME, text })).message?.id;
const v4id = await put(V4.map(SV).join('\n\n')), v5id = await put(V5.map(SV).join('\n\n')), v9id = await put(V9.map(SV).join('\n\n'));
const reopen = async () => { await fire('mmp:open-conv', { id: conv.id }); await until(`document.querySelector('${pane}')?.style.display === 'flex'`); };
await reopen();
const E4 = M(v4id), E5 = M(v5id), E9 = M(v9id);
const v4 = await until(`(() => { const m = document.querySelector('${E4}'); if (!m || !m.querySelector('[data-el="checklist"]')) return null;
  const hi = [...m.querySelectorAll('[data-chart-bars] [data-chart-row][data-hi]')].map((e) => e.dataset.chartRow);
  return { errs: m.querySelectorAll('[data-ui-error]').length, metrics: m.querySelectorAll('[data-viz-bare] [data-k~=gu-metric]').length, arrow: !!m.querySelector('[data-k~=gu-metric-d][data-k~=up] svg'),
    hi: hi.join(), rows: m.querySelectorAll('[data-chart-bars] [data-chart-row]').length, legend: m.querySelector('[data-chart-bars] [data-chart-legend]')?.textContent,
    line: !!m.querySelector('[data-chart-line] path'), lineVal: m.querySelector('[data-chart-line] [data-line-val]')?.textContent, share: m.querySelectorAll('[data-chart-kind="share"] [data-share-seg]').length,
    tRows: m.querySelectorAll('[data-el="table"] [data-table-row]').length, more: m.querySelector('[data-el="table"] [data-table-more]')?.textContent,
    plain: !!m.querySelector('[data-el="pick-number"]')?.closest('[data-viz-box]') && !m.querySelector('[data-el="pick-number"]')?.closest('[data-viz-box]').querySelector('[data-viz-full-open]'),
    titles: [...m.querySelectorAll('[data-viz-title]')].map((e) => e.textContent).join('|') }; })()`, 15000);
r.V4_그림 = v4?.errs === 0 && v4.metrics === 3 && v4.arrow && v4.hi === '광고' && v4.rows === 4 && /11월.*10월/.test(v4.legend || '') && v4.line && v4.lineVal === '120' && v4.share === 4
  && v4.tRows === 5 && v4.more === '외 3건' && v4.plain && v4.titles === '11월 항목별 사용|광고비 6개월|11월 지출 비중|11월 광고 결제|12월 광고 예산|이번 주 할 일';
if (!r.V4_그림) console.log({ v4 });
// 선: 다른 점에 마우스 → 그 값 · 비중: 마우스 올린 칸만 진하게
const at = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
const hover = async (sel) => { const p = await at(sel); await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' }); await sleep(400); };
await hover(`${E4} [data-chart-line] [data-line-pt="1"] rect`);
const lineHov = await ev(`document.querySelector('${E4} [data-chart-line] [data-line-val]')?.textContent`);
await shot('t5b_line_hover.png');
await hover(`${E4} [data-share-seg="구독"]`);
const shareHov = await ev(`(() => { const o = (l) => +getComputedStyle(document.querySelector('${E4} [data-share-seg="' + l + '"]')).opacity; return { on: o('구독'), off: o('광고') }; })()`);
await shot('t5b_share_hover.png');
r.V4_선_비중_마우스 = lineHov === '42' && shareHov?.on === 1 && shareHov.off < 0.5;
if (!r.V4_선_비중_마우스) console.log({ lineHov, shareHov });
// 표: 금액 머리 → 오름 · 다시 → 내림 · 전체 화면 = 8줄 전부, '외 N건' 없음
const tcell = () => ev(`[...document.querySelectorAll('${E4} [data-el="table"] [data-table-row]')].map((tr) => tr.lastElementChild.textContent).join()`);
await click(`${E4} [data-el="table"] [data-sort-col="2"]`); const up = await tcell();
await click(`${E4} [data-el="table"] [data-sort-col="2"]`); const dn = await tcell();
const sortAria = await ev(`document.querySelector('${E4} [data-el="table"] th:nth-child(3)').getAttribute('aria-sort')`);
await ev(`document.querySelector('${E4} [data-el="table"]').closest('[data-viz-box]').querySelector('[data-viz-full-open]').click(), true`);
const tFull = await until(`(() => { const f = document.querySelector('[data-viz-full] [data-el="table"]'); return f ? { rows: f.querySelectorAll('[data-table-row]').length, more: !!f.querySelector('[data-table-more]') } : null; })()`);
await shot('t5b_table_full.png');
await click('[data-viz-full-close]'); await until(`!document.querySelector('[data-viz-full]')`, 4000);
r.V4_표 = up === '6,9,12,18,27' && dn === '55,41,38,27,18' && sortAria === 'descending' && tFull?.rows === 8 && !tFull.more;
if (!r.V4_표) console.log({ up, dn, sortAria, tFull });
// 할 일: 누르면 체크 (말은 보내지 않음)
await click(`${E4} [data-check-item="1"]`);
const chk = await until(`document.querySelector('${E4} [data-check-item="1"]')?.getAttribute('aria-checked') === 'true'`);
// 값 고르기: 끌기(값 바꿈) → 숫자·차이 바로 → [정하기] → 주인 말 '[정하기]' + 값 → 한 줄로 잠김
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const P = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await ev(`document.querySelector('${E4} [data-el="pick-number"]').scrollIntoView({ block: 'center' }), true`);
await setVal(`${E4} [data-pick-range]`, '135');
const live = await ev(`({ v: document.querySelector('${E4} [data-pick-value]')?.textContent, d: document.querySelector('${E4} [data-pick-diff]')?.textContent })`);
await shot('t5b_pick.png');
await click(`${E4} [data-el="pick-number"] [data-el-send]`);
const human = (re) => until(`(async () => { const d = await (await fetch('/api/convs/${conv.id}/messages?as=%40%EB%82%98')).json(); return (d.messages || []).filter((m) => m.authorType === 'human').map((m) => m.text).find((x) => ${re}.test(x)) || null; })()`, 8000);
const pickMsg = await human(/^\[정하기\][\s\S]*12월 광고 예산: 135만 원/);
const pickDone = await until(`!!document.querySelector('${E4} [data-el="pick-number"][data-el-done]') && /135만 원/.test(document.querySelector('${E4} [data-el="pick-number"]').textContent)`);
r.V4_값고르기_할일 = live?.v === '135만 원' && live.d === '11월보다 +15' && !!pickMsg && !!pickDone && !!chk;
if (!r.V4_값고르기_할일) console.log({ live, pickMsg, pickDone, chk });
await ev(`document.querySelector('${E4}').scrollIntoView({ block: 'start' }), true`); await sleep(300); await shot('t5b_v4_dark.png');

// V5 초안: 받는 사람·제목·본문 고침 → [보내기 요청] → 주인 말에 고친 값 · 잠김 (요소는 메일을 보내지 않음: 말만)
const v5 = await until(`(() => { const m = document.querySelector('${E5}'); return m && m.querySelector('[data-el="draft"]') && m.querySelector('[data-el="choose"] [data-qc-opt]') ? { errs: m.querySelectorAll('[data-ui-error]').length, choose: m.querySelectorAll('[data-qc-opt]').length } : null; })()`, 10000);
await setVal(`${E5} [data-draft-field="subject"]`, '12월 견적 요청 (수정)');
await setVal(`${E5} [data-draft-field="body"]`, '안녕하세요.\n수량을 20개로 바꿔 견적 부탁드립니다.');
await shot('t5b_draft.png');
await click(`${E5} [data-el="draft"] [data-el-send]`);
const draftMsg = await human(/^\[보내기 요청\][\s\S]*받는 사람: kim@example\.com[\s\S]*제목: 12월 견적 요청 \(수정\)[\s\S]*수량을 20개로/);
const draftLock = await until(`(() => { const d = document.querySelector('${E5} [data-el="draft"][data-el-done]'); return d && [...d.querySelectorAll('[data-draft-field]')].every((x) => x.readOnly) && !d.querySelector('[data-el-send]'); })()`);
r.V5_초안 = v5?.errs === 0 && !!draftMsg && !!draftLock;
if (!r.V5_초안) console.log({ v5, draftMsg, draftLock });
// 고치는 목록: 더하기 · 고치기 · 위로 · 지우기 → [정하기]
await click(`${E5} [data-list-add]`); await sleep(150);
await setVal(`${E5} [data-list-item="3"]`, '질문 받기');
await click(`${E5} [data-list-up="3"]`); await sleep(150);
await click(`${E5} [data-list-del="0"]`); await sleep(150);
const listNow = await ev(`[...document.querySelectorAll('${E5} [data-list-item]')].map((e) => e.value).join()`);
await shot('t5b_list.png');
await click(`${E5} [data-el="edit-list"] [data-el-send]`);
const listMsg = await human(/^\[정하기\][\s\S]*발표 순서: 지난달 결과, 질문 받기, 12월 계획/);
// 고르기 (여럿) · 일정 (직접 입력)
await click(`${E5} [data-el="choose"] [data-qc-opt]`);
await ev(`[...document.querySelectorAll('${E5} [data-el="choose"] [data-qc-opt]')][2].click(), true`);
await ev(`[...document.querySelectorAll('${E5} [data-el="choose"]')][0].querySelector('[data-qc-send]').click(), true`);
const chooseMsg = await human(/어느 안으로 갈까요\?: A안, C안/);
await ev(`[...document.querySelectorAll('${E5} [data-el="choose"]')][1].querySelector('[data-qc-custom-btn]').click(), true`); await sleep(150);
await setVal(`${E5} [data-el="choose"] [data-qc-custom]`, '12/18(목) 16:00');
await ev(`[...document.querySelectorAll('${E5} [data-el="choose"]')][1].querySelector('[data-qc-send]').click(), true`);
const schedMsg = await human(/회의 시간: 12\/18\(목\) 16:00/);
const chooseDone = await until(`document.querySelectorAll('${E5} [data-el="choose"][data-el-done] [data-qc-done]').length === 2`);
await ev(`document.querySelector('${E5}').scrollIntoView({ block: 'start' }), true`); await sleep(300); await shot('t5b_v5_dark.png');
r.V5_목록_고르기 = listNow === '지난달 결과,질문 받기,12월 계획' && !!listMsg && !!chooseMsg && !!schedMsg && !!chooseDone;
if (!r.V5_목록_고르기) console.log({ listNow, listMsg, chooseMsg, schedMsg, chooseDone });

// 테마 3개 스크린샷 (어두움 · 크림 · 회색)
for (const [name, theme, tone] of [['dark', '', ''], ['cream', 'light', ''], ['gray', 'light', 'gray']]) {
  await ev(`(() => { const d = document.documentElement.dataset; if (${JSON.stringify(theme)}) d.theme = ${JSON.stringify(theme)}; else delete d.theme; if (${JSON.stringify(tone)}) d.tone = ${JSON.stringify(tone)}; else delete d.tone; return true; })()`);
  for (const [k, id] of [['v4', E4], ['v5', E5], ['v9', E9]]) for (const at of ['start', 'end']) { await ev(`document.querySelector('${id}').scrollIntoView({ block: '${at}' }), true`); await sleep(300); await shot(`t5b_${k}_${at}_${name}.png`); }
}
await ev(`delete document.documentElement.dataset.theme; delete document.documentElement.dataset.tone; true`);

// 긴 내용 · 빈 내용: 빈 차트·빈 할 일만 한 줄, 나머지는 그림 · 상자가 대화 폭을 넘지 않음
const v9 = await ev(`(() => { const m = document.querySelector('${E9}'), w = m.getBoundingClientRect().right + 1;
  return { errs: m.querySelectorAll('[data-viz-broken]').length, blocks: m.querySelectorAll('[data-ui-block]').length, wide: [...m.querySelectorAll('[data-viz-box], [data-ui-block]')].filter((e) => e.getBoundingClientRect().right > w).length,
    emptyTable: m.querySelectorAll('[data-el="table"]')[1]?.querySelectorAll('[data-table-row]').length, emptyList: !!m.querySelector('[data-el="edit-list"] [data-list-add]') }; })()`);
r.V9_긴_빈_내용 = v9?.errs === 2 && v9.blocks === 7 && v9.wide === 0 && v9.emptyTable === 0 && v9.emptyList;
if (!r.V9_긴_빈_내용) console.log({ v9 });

// V7 더 많은 요소: 목록 원본 예시 그대로 (서버에 남는 글 = 다시 열기 시험)
const NEW7 = ['area', 'radar', 'combo', 'funnel', 'treemap', 'scatter', 'heatmap', 'calendar', 'kanban', 'key-value', 'tabs', 'accordion', 'badges'];
const L7 = '아주 긴 이름이 들어간 칸 '.repeat(8);
const V7L = [ // 긴 내용 · 빈 내용: 대화 폭을 넘지 않음 · 빈 열지도·빈 깔때기·값이 다 0인 트리맵 = 상자 안 한 줄
  { bundle: 'heatmap', title: L7, columns: Array.from({ length: 30 }, (_, i) => `${L7}${i}`), rows: Array.from({ length: 12 }, (_, j) => ({ name: `${L7}${j}`, values: Array.from({ length: 30 }, (_, i) => (i * j) % 17) })) },
  { bundle: 'treemap', title: '긴 트리맵', labels: Array.from({ length: 40 }, (_, i) => `${L7}${i}`), values: Array.from({ length: 40 }, (_, i) => 1000 - i * 20) },
  { bundle: 'funnel', title: '긴 깔때기', labels: [L7, L7 + '2', '짧음'], values: [987654321, 12345678, 0], highlight: '짧음' },
  { bundle: 'kanban', title: '긴 칸반', columns: Array.from({ length: 6 }, (_, k) => ({ title: L7, items: [L7 + L7, '짧음'] })) },
  { bundle: 'calendar', title: '긴 달력', month: '2026-12', events: Array.from({ length: 9 }, () => ({ date: '2026-12-16', title: L7 })) },
  { bundle: 'tabs', title: '긴 탭', items: Array.from({ length: 8 }, (_, i) => ({ title: L7 + i, text: L7.repeat(4) })) },
  { bundle: 'key-value', title: '긴 이름·값', items: [[L7, L7.repeat(3)]] },
  { bundle: 'badges', items: [L7, '짧음'] },
  { bundle: 'heatmap', title: '빈 열지도', columns: ['a'], rows: [] },
  { bundle: 'funnel', title: '빈 깔때기', labels: [], values: [] },
  { bundle: 'treemap', title: '0인 트리맵', labels: ['a', 'b'], values: [0, 0] },
];
const v7id = await put(NEW7.map((b) => SV(BUNDLES.find((x) => x.name === b).example)).join('\n\n')), v7lid = await put(V7L.map(SV).join('\n\n'));
await reopen();
const E7 = M(v7id), E7L = M(v7lid);
const v7 = await until(`(() => { const m = document.querySelector('${E7}'); if (!m || !m.querySelector('[data-el="badges"]') || !m.querySelector('[data-chart-kind="treemap"] [data-tree-cell]')) return null;
  const kinds = [...m.querySelectorAll('[data-chart-kind]')].map((e) => e.dataset.chartKind), els = [...m.querySelectorAll('[data-el]')].map((e) => e.dataset.el);
  return { errs: m.querySelectorAll('[data-ui-error], [data-viz-broken]').length, blocks: m.querySelectorAll('[data-ui-block]').length, flat: [...m.querySelectorAll('[data-chart-kind], [data-el]')].filter((e) => !(e.getBoundingClientRect().height > 8)).length,
    kinds: kinds.join(), els: els.join(), funnelHi: [...m.querySelectorAll('[data-funnel-row][data-hi]')].map((e) => e.dataset.funnelRow).join(), heat: m.querySelectorAll('[data-heat-cell]').length,
    heatHi: m.querySelector('[data-heat-cell][data-hi]')?.dataset.heatCell, tree: m.querySelectorAll('[data-tree-cell]').length, dots: m.querySelectorAll('[data-chart-kind="scatter"] .recharts-symbols').length,
    radar: m.querySelectorAll('[data-chart-kind="radar"] .recharts-radar').length, combo: !!m.querySelector('[data-chart-kind="combo"] .recharts-line') && m.querySelectorAll('[data-chart-kind="combo"] .recharts-bar-rectangle').length,
    area: m.querySelectorAll('[data-chart-kind="area"] .recharts-area').length, days: m.querySelectorAll('[data-cal-day]').length, calHi: m.querySelector('[data-cal-day][data-hi]')?.dataset.calDay,
    tabs: m.querySelectorAll('[data-tab]').length, acc: m.querySelectorAll('[data-acc-open]').length, cards: m.querySelectorAll('[data-kan-card]').length, kv: m.querySelectorAll('[data-kv-row]').length,
    badgeHi: m.querySelector('[data-badge][data-hi]')?.dataset.badge, bare: !!m.querySelector('[data-el="badges"]')?.closest('[data-viz-bare]'),
    full: [...m.querySelectorAll('[data-viz-box]')].filter((b) => b.querySelector('[data-viz-full-open]') && b.querySelector('[data-viz-save]')).length }; })()`, 15000);
r.V7_새요소_그림 = v7?.errs === 0 && v7.blocks === 13 && v7.flat === 0 && v7.kinds === 'area,radar,combo,funnel,treemap,scatter,heatmap' && v7.els === 'calendar,kanban,key-value,tabs,accordion,badges'
  && v7.funnelHi === '첫 결제' && v7.heat === 15 && v7.heatHi === '2:1' && v7.tree === 7 && v7.dots === 4 && v7.radar === 2 && v7.combo === 3 && v7.area === 3 && v7.days === 31 && v7.calHi === '16'
  && v7.tabs === 3 && v7.acc === 2 && v7.cards === 4 && v7.kv === 4 && v7.badgeHi === '구독형' && v7.bare && v7.full === 12;
if (!r.V7_새요소_그림) console.log({ v7 });
// 마우스 값 한 줄: 열지도 칸 · 트리맵 칸
await hover(`${E7} [data-heat-cell="0:0"]`);
const heatCap = await ev(`document.querySelector('${E7} [data-chart-kind="heatmap"] [data-chart-cap]')?.textContent`);
await hover(`${E7} [data-tree-cell="광고"] rect`);
const treeCap = await ev(`document.querySelector('${E7} [data-chart-kind="treemap"] [data-chart-cap]')?.textContent`);
r.V7_마우스값 = heatCap === '월 · 9시  3' && /^광고\s+120 · 20%$/.test(treeCap || '');
if (!r.V7_마우스값) console.log({ heatCap, treeCap });
// 탭(누름 = 마우스 누르기) · 접기 · 칸반 → 옮기기
const press = async (sel) => { const p = await at(sel); for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); await sleep(250); };
await press(`${E7} [data-tab="2"]`);
await click(`${E7} [data-acc-open="0"]`); await sleep(250);
await click(`${E7} [data-kan-card="견적 보내기"] [data-kan-move="right"]`); await sleep(250);
const v7act = await ev(`(() => { const m = document.querySelector('${E7}'); return { tab: m.querySelector('[data-tab-panel]:not([hidden])')?.dataset.tabPanel, tabText: m.querySelector('[data-tab-panel]:not([hidden])')?.textContent, acc: m.querySelector('[data-acc-open="0"]')?.getAttribute('aria-expanded'),
  col1: [...m.querySelectorAll('[data-kan-col="1"] [data-kan-card]')].map((e) => e.dataset.kanCard).join() }; })()`);
r.V7_탭_접기_칸반 = v7act?.tab === '2' && /30분/.test(v7act.tabText || '') && v7act.acc === 'true' && v7act.col1 === '광고 문구,견적 보내기';
if (!r.V7_탭_접기_칸반) console.log({ v7act });
await ev(`document.querySelector('${E7}').scrollIntoView({ block: 'start' }), true`); await sleep(300); await shot('t5d_v7_dark.png');
// 긴 내용 · 빈 내용
const v7l = await until(`(() => { const m = document.querySelector('${E7L}'); if (!m || !m.querySelector('[data-el="badges"]')) return null; const w = m.getBoundingClientRect().right + 1;
  return { broken: [...m.querySelectorAll('[data-viz-broken]')].map((e) => e.closest('[data-viz-box]')?.querySelector('[data-viz-title]')?.textContent).join(), blocks: m.querySelectorAll('[data-ui-block]').length,
    wide: [...m.querySelectorAll('[data-viz-box], [data-ui-block], [data-viz-bare]')].filter((e) => e.getBoundingClientRect().right > w).length,
    heat: m.querySelectorAll('[data-heat-cell]').length, tree: m.querySelectorAll('[data-tree-cell]').length, calMore: m.querySelector('[data-cal-day="16"]')?.textContent.includes('+7') }; })()`, 15000);
r.V7_긴_빈_내용 = v7l?.broken === '빈 열지도,빈 깔때기,0인 트리맵' && v7l.blocks === 11 && v7l.wide === 0 && v7l.heat === 360 && v7l.tree === 40 && v7l.calMore;
if (!r.V7_긴_빈_내용) console.log({ v7l });
for (const [name, theme, tone] of [['dark', '', ''], ['cream', 'light', ''], ['gray', 'light', 'gray']]) {
  await ev(`(() => { const d = document.documentElement.dataset; if (${JSON.stringify(theme)}) d.theme = ${JSON.stringify(theme)}; else delete d.theme; if (${JSON.stringify(tone)}) d.tone = ${JSON.stringify(tone)}; else delete d.tone; return true; })()`);
  for (const [k, id] of [['v7', E7], ['v7long', E7L]]) {
    const h = await ev(`document.querySelector('${id}').getBoundingClientRect().height`);
    for (let y = 0, i = 0; y < h && i < 8; y += 820, i++) { await ev(`(() => { const m = document.querySelector('${id}'); m.scrollIntoView({ block: 'start' }); let p = m.parentElement; while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; p?.scrollBy(0, ${y}); return true; })()`); await sleep(300); await shot(`t5d_${k}_${i}_${name}.png`); }
  }
}
await ev(`delete document.documentElement.dataset.theme; delete document.documentElement.dataset.tone; true`);

// 다시 열어도 그대로: 체크 · 값 고르기 끝 · 초안 고친 값(잠김) · 목록 · 고르기 답 (창을 새로 읽음 = 서버 conv.uiState)
await sleep(800);
await go(`${BASE}/?mode=agent`); await reopen();
const kept = await until(`(() => { const a = document.querySelector('${E4}'), b = document.querySelector('${E5}'); if (!a || !b || !b.querySelector('[data-el="draft"]')) return null;
  return { chk: a.querySelector('[data-check-item="1"]')?.getAttribute('aria-checked'), chk0: a.querySelector('[data-check-item="0"]')?.getAttribute('aria-checked'), pick: !!a.querySelector('[data-el="pick-number"][data-el-done]'),
    subj: b.querySelector('[data-draft-field="subject"]')?.value, draft: !!b.querySelector('[data-el="draft"][data-el-done]'), list: [...b.querySelectorAll('[data-list-item]')].map((e) => e.value).join(), listDone: !!b.querySelector('[data-el="edit-list"][data-el-done]'),
    chose: b.querySelectorAll('[data-el="choose"][data-el-done]').length }; })()`, 12000);
r.V5_상태_다시열기 = kept?.chk === 'true' && kept.chk0 === 'false' && kept.pick && kept.subj === '12월 견적 요청 (수정)' && kept.draft && kept.list === '지난달 결과,질문 받기,12월 계획' && kept.listDone && kept.chose === 2;
if (!r.V5_상태_다시열기) console.log({ kept });
const kept7 = await until(`(() => { const m = document.querySelector('${E7}'); if (!m || !m.querySelector('[data-kan-card]')) return null;
  return { tab: m.querySelector('[data-tab-panel]:not([hidden])')?.dataset.tabPanel, acc: m.querySelector('[data-acc-open="0"]')?.getAttribute('aria-expanded'), col1: [...m.querySelectorAll('[data-kan-col="1"] [data-kan-card]')].map((e) => e.dataset.kanCard).join() }; })()`, 12000);
r.V7_상태_다시열기 = kept7?.tab === '2' && kept7.acc === 'true' && kept7.col1 === '광고 문구,견적 보내기';
if (!r.V7_상태_다시열기) console.log({ kept7 });
// ui-state API: 대화 목록엔 안 실림 · 열쇠 모양 틀리면 400 · 사람(화면)만 = 머리 없는 요청 403
const us = await ev(`(async () => { const h = { 'Content-Type': 'application/json', 'X-Acora-UI': localStorage.getItem('acora.uiSecret') || '' };
  const list = await (await fetch('/api/convs?as=%40%EB%82%98')).json(); const c = (list.convs || []).find((x) => x.id === ${JSON.stringify(conv.id)});
  const bad = await fetch('/api/convs/${conv.id}/ui-state', { method: 'PUT', headers: h, body: JSON.stringify({ as: '@나', key: 'x', state: {} }) });
  const big = await fetch('/api/convs/${conv.id}/ui-state', { method: 'PUT', headers: h, body: JSON.stringify({ as: '@나', key: 'm1:0', state: { s: 'x'.repeat(9000) } }) });
  const full = (await (await fetch('/api/convs/${conv.id}/messages?as=%40%EB%82%98')).json()).conv?.uiState || {};
  return { inList: c ? 'uiState' in c : 'none', bad: bad.status, big: big.status, keys: Object.keys(full).length }; })()`);
const noHuman = (await api('PUT', `/api/convs/${conv.id}/ui-state`, { as: ME, key: 'm1:0', state: {} })).status;
r.V5_상태_API = us?.inList === false && us.bad === 400 && us.big === 400 && us.keys >= 5 && noHuman === 403;
if (!r.V5_상태_API) console.log({ us, noHuman });

// H2 (11-25) 양식: 한글 입력 → [검색] → 주인 글 "[양식 보냄]"으로 대화에 남음 · 보낸 뒤 잠금 · 피싱 칸은 그리지 않음
await msg('F1', [`${F}ui`, JSON.stringify({ bundle: 'form', title: '검색 조건', fields: [{ key: 'q', label: '검색어', value: '' }, { key: 'k', label: '분야', type: 'choice', options: ['AI', '로봇'] }], submit: '검색' }), F,
  `${F}ui`, JSON.stringify({ components: [{ id: 'root', component: 'TextField', label: '이름', value: 'x', variant: 'obscured' }] }), F].join('\n'));
const fin = await until(`(() => { const i = document.querySelector('${M('F1')} [data-ui-block] input'); return i && i.getBoundingClientRect().width > 0; })()`, 12000);
if (!fin) console.log({ f1: await ev(`(document.querySelector('${M('F1')}')?.innerHTML || 'no msg').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').slice(0, 400)`) });
await ev(`document.querySelector('${M('F1')} [data-ui-block] input').scrollIntoView({ block: 'center' }), true`); await sleep(400);
const ip = await ev(`(() => { const b = document.querySelector('${M('F1')} [data-ui-block] input').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: ip.x, y: ip.y, button: 'left', buttons: 1, clickCount: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ip.x, y: ip.y, button: 'left', clickCount: 1 });
for (const syl of [['ㅅ', '서', '서'], ['ㅇ', '우', '울']]) { for (const t of syl.slice(0, -1)) { await call('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await sleep(50); } await call('Input.insertText', { text: syl.at(-1) }); await sleep(80); }
await sleep(300);
const typed = await ev(`({ v: document.querySelector('${M('F1')} [data-ui-block] input')?.value, act: document.activeElement?.tagName + '.' + (document.activeElement?.className || '') })`);
await ev(`(() => { const b = [...document.querySelectorAll('${M('F1')} [data-ui-block] button')].find((x) => x.textContent.includes('검색')); b?.click(); return !!b; })()`);
const sentLine = await until(`!!document.querySelector('${M('F1')} [data-ui-sent-line]')`);
const posted = await until(`(async () => { const d = await (await fetch('/api/convs/${conv.id}/messages?as=%40%EB%82%98')).json(); return (d.messages || []).find((m) => m.authorType === 'human' && m.text.startsWith('[양식 보냄]'))?.text; })()`);
const phishErr = await ev(`[...document.querySelectorAll('${M('F1')} [data-ui-error]')].map((e) => e.dataset.why).join()`);
await shot('genui_6_form.png');
r.H2_양식 = !!fin && !!sentLine && /검색어: 서울/.test(posted || '') && /비밀번호·결제·인증/.test(phishErr || '');
if (!r.H2_양식) console.log({ fin, typed, sentLine, posted, phishErr });

// T1 (11-25) 테마 조절: 강조색 바꾸면 Acora 토큰 = 부품(강조 상자 info 선)도 같이 · 모서리·간격·글자 크기 · 되돌리기
await openSettings();
const sw = await ev(`[...document.querySelectorAll('[data-settings] [data-accent]')].map((b) => b.dataset.accent + (b.disabled ? '-' : '')).join()`);
await click('[data-settings] [data-accent="azure"]'); await slide('radius', 14); await slide('density', 1.4); await slide('size', 1.12);
const t1 = await ev(`(() => { const s = getComputedStyle(document.documentElement); return { accent: s.getPropertyValue('--a-accent').trim(), on: s.getPropertyValue('--a-on-accent').trim(), card: s.getPropertyValue('--r-card').trim(), gap: s.getPropertyValue('--msg-gap').trim(), scale: s.getPropertyValue('--msg-scale').trim(), saved: localStorage.getItem('acora.themePrefs') }; })()`);
await back();
await msg('S8', [`${F}ui`, JSON.stringify({ bundle: 'callout', tone: 'info', text: '강조색 시험' }), F].join('\n'));
const t1b = await until(`(() => { const c = document.querySelector('${M('S8')} [data-k~=gu-callout][data-k~=info]'); return c && getComputedStyle(c).borderLeftColor; })()`);
await shot('genui_5_theme_blue.png');
await openSettings(); await click('[data-settings] [data-accent="silver"]'); await slide('radius', 8); await slide('density', 1); await slide('size', 1);
const t1c = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--a-accent').trim()`);
r.T1_테마조절 = sw === 'azure,iris,orchid,jade,honey,coral,silver' && t1?.accent === '#5b8def' && t1.on && t1.card === '21px' && t1.gap === '34px' && t1.scale === '1.12' && /azure/.test(t1.saved || '')
  && t1b === 'rgb(91, 141, 239)' && t1c === '#ececef' /* 12-13 v3 다크 --accent (--a-ink) */;
if (!r.T1_테마조절) console.log({ sw, t1, t1b, t1c });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
