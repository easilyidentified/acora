// 생성형 UI 화면 시험 (docs/specs/generative-ui-v0.md, CDP·headless Edge). 진짜 claude 없음: AI 글은 시험 고리 acora:test-msg로 넣음
// 실행: node tests/run.mjs genui_ui
// G1 마크다운 속 사진: media:만 img (표 칸 s), 인터넷 사진은 설명 글
// G2 ```ui: 사람 명단 표(칸 안 사진) · 글 옆 사진(행) · 사진 격자 · 비교 · B층 조각(숫자·링크) · 오류 블록(허용 목록 밖) · 테마 (어두움·밝음 카드 바탕 = Acora 토큰)
// G4 결과물 자리: display="panel"이면 작아도 패널 카드, display="inline"이면 커도 대화 안
// G5 설정 [끔|보통|많이]·사진 포함: 끔 → ```ui가 글 목록으로 · 사진 끔 → img 없음 · 되돌리기
import fs from 'node:fs';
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
const g1 = await until(`(() => { const t = document.querySelector('${M('A1')} table'); if (!t) return null; const i = t.querySelector('td img.gu-img.s');
  return { img: i?.getAttribute('src'), alt: document.querySelector('${M('A1')} [data-img-alt]')?.textContent, ext: !!document.querySelector('${M('A1')} img[src*="evil"]') }; })()`);
r.G1_마크다운_사진 = g1?.img === '/api/media/mabc1234' && g1.alt === '(사진: 외부)' && !g1.ext;
if (!r.G1_마크다운_사진) console.log({ g1 });

// G2 ```ui
const people = { bundle: 'people', rows: [{ photo: 'media:mabc1234', name: '김민준', org: '서울대', note: '생성형 AI' }, { photo: 'media:mabc1235', name: '이서연', org: 'KAIST', note: '로봇' }] };
const mt = { bundle: 'media-text', photo: 'media:mabc1236', title: '갤럭시 폴드8', text: '펼친 두께 3.9mm' };
const gal = { bundle: 'gallery', columns: 3, items: ['a', 'b', 'c'].map((c, i) => ({ photo: `media:mabc12${40 + i}`, caption: c })) };
const cmp = { bundle: 'compare', items: [{ title: 'A', rows: [['가격', '1']] }, { title: 'B', rows: [['가격', '2']] }] };
const blk = { components: [{ id: 'root', component: 'Row', children: ['m1', 'l1'] }, { id: 'm1', component: 'Metric', label: '조회 중앙값', value: '193', delta: '+12%', weight: 1 }, { id: 'l1', component: 'Link', title: '출처', url: 'https://example.com/a', summary: '한 줄', weight: 1 }] };
const bad = { components: [{ id: 'root', component: 'TextField', label: '비밀번호' }] };
await msg('U1', [ '명단', `${F}ui`, JSON.stringify(people), F, '제품', `${F}ui`, JSON.stringify(mt), F, '격자', `${F}ui`, JSON.stringify(gal), F ].join('\n'));
await msg('U2', [ `${F}ui`, JSON.stringify(cmp), F, `${F}ui`, JSON.stringify(blk), F, `${F}ui`, JSON.stringify(bad), F ].join('\n'));
const g2 = await until(`(() => { const u = [...document.querySelectorAll('${M('U1')} [data-ui-block]')], v = [...document.querySelectorAll('${M('U2')} [data-ui-block]')]; if (u.length < 3 || v.length < 2) return null;
  const t = u[0].querySelector('table.gu-table'), row = u[1].querySelector('a2ui-basic-row');
  const loaded = [...document.querySelectorAll('${M('U1')} img')].filter((i) => i.complete && i.naturalWidth > 0).length;
  if (loaded < 6) return null;
  return { loaded, cellImgs: t ? t.querySelectorAll('td img').length : -1, head: t ? [...t.querySelectorAll('th')].map((x) => x.textContent).join() : '', name: t?.querySelector('td strong')?.textContent,
    rowImg: !!row?.querySelector('img') && /폴드8/.test(row?.textContent || ''), grid: u[2].querySelectorAll('.gu-grid .gu-cell img').length,
    cmpCards: v[0].querySelectorAll('.a2ui-card').length, metric: v[1].querySelector('.gu-metric-v')?.textContent, link: v[1].querySelector('a.gu-link')?.getAttribute('href'),
    err: document.querySelector('${M('U2')} [data-ui-error]')?.textContent || '' }; })()`, 20000);
await shot('genui_1_dark.png');
r.G2_묶음_조각 = g2?.cellImgs === 2 && g2.loaded === 6 && g2.head === '사진,이름,소속,메모' && g2.name === '김민준' && g2.rowImg && g2.grid === 3 && g2.cmpCards === 2 && g2.metric === '193' && g2.link === 'https://example.com/a' && /비밀번호/.test(g2.err); // 11-25 H2부터 입력칸은 허용, '비밀번호' 칸은 피싱 규칙으로 막힘
if (!r.G2_묶음_조각) console.log({ g2 });
await click(`${M('U1')} td img`);
const zoom = await until(`(() => { const z = document.querySelector('[data-img-zoom]'); return z && z.querySelector('.gu-zoom-src a')?.getAttribute('href'); })()`);
await shot('genui_1b_zoom.png');
await click('[data-img-zoom]');
r.G4_사진_크게_출처 = zoom === 'https://site.test/speakers' && !!(await until(`!document.querySelector('[data-img-zoom]')`));
if (!r.G4_사진_크게_출처) console.log({ zoom });
const bg = () => ev(`getComputedStyle(document.querySelector('${M('U2')} .a2ui-card')).backgroundColor`);
const surf = () => ev(`(() => { const d = document.createElement('div'); d.style.background = 'var(--surface)'; document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })()`);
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
const p1 = await until(`!!document.querySelector('${M('P1')} [data-art-card]') && !!document.querySelector('${pane} .aw-artpanel [data-art-panel]')`);
await click(`${pane} .aw-artpanel [data-art-close]`);
await msg('P2', [`${F}artifact title="큰 대화 안" display="inline"`, big, F].join('\n'));
const p2 = await until(`!!document.querySelector('${M('P2')} iframe') && !document.querySelector('${M('P2')} [data-art-card]') && !document.querySelector('${pane} .aw-artpanel')`);
r.G4_자리표시 = !!p1 && !!p2;
if (!r.G4_자리표시) console.log({ p1, p2 });

// G5 설정: 끔 → 글 목록 · 사진 끔 → img 없음 · 되돌림
const openSettings = async () => { await click('.aw-side-foot .aw-me'); await until(`!!document.querySelector('.aw-me-menu .aw-settings-btn')`); await click('.aw-me-menu .aw-settings-btn'); return until(`!!document.querySelector('[data-settings] [data-viz-pick]')`); };
const back = async () => { await fire('mmp:open-conv', { id: conv.id }); return until(`document.querySelector('${pane}')?.style.display === 'flex'`); };
const seg = await openSettings();
const segTxt = await ev(`[...document.querySelectorAll('[data-settings] [data-viz-pick]')].map((b) => b.textContent + ':' + b.getAttribute('aria-checked')).join(',')`);
await click('[data-settings] [data-viz-pick="off"]');
const s1 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).viz === 'off')()`);
await back();
const offV = await until(`(() => { const p = document.querySelector('${M('U1')} [data-ui-plain]'); return p && !document.querySelector('${M('U1')} [data-ui-block]') && !document.querySelector('${M('A1')} img.gu-img') && p.textContent.includes('김민준'); })()`);
await shot('genui_3_off.png');
await openSettings(); await click('[data-settings] [data-viz-pick="normal"]');
await until(`(async () => (await (await fetch('/api/settings/ui')).json()).viz === 'normal')()`);
await click('[data-settings] [data-viz-photos]');
const s2 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).photos === false)()`);
await back();
const noPhoto = await until(`(() => { const b = document.querySelector('${M('U1')} [data-ui-block]'); return !!b && !b.querySelector('img') && !document.querySelector('${M('A1')} img.gu-img') && [...b.querySelectorAll('th')].map((x) => x.textContent).join() === '이름,소속,메모'; })()`);
await openSettings(); await click('[data-settings] [data-viz-photos]');
const s3 = await until(`(async () => (await (await fetch('/api/settings/ui')).json()).photos === true)()`);
r.G5_설정 = !!seg && segTxt === '끔:false,보통:true,많이:false' && !!s1 && !!offV && !!s2 && !!noPhoto && !!s3;
if (!r.G5_설정) console.log({ segTxt, s1, offV, s2, noPhoto, s3 });

// G7 (11-25) 숫자 묶음·단계·강조 상자·차트
await fire('mmp:open-conv', { id: conv.id }); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await msg('S7', [`${F}ui`, JSON.stringify({ bundle: 'metrics', items: [{ label: '게시물', value: '412' }, { label: '조회 중앙값', value: '193', delta: '+17%' }] }), F,
  `${F}ui`, JSON.stringify({ bundle: 'steps', items: [{ date: '1/6', title: '개막', text: '라스베가스' }, { date: '1/9', title: '폐막' }] }), F,
  `${F}ui`, JSON.stringify({ bundle: 'callout', tone: 'warn', title: '주의', text: '시트 쓰기 권한이 없어요' }), F,
  `${F}ui`, JSON.stringify({ bundle: 'chart', kind: 'bar', title: '월별 조회', labels: ['1월', '2월', '3월'], series: [{ name: '조회', values: [120, 165, 193] }] }), F].join('\n'));
const g7 = await until(`(() => { const b = [...document.querySelectorAll('${M('S7')} [data-ui-block]')]; if (b.length < 4) return null;
  if (!b[0].querySelector('.gu-metric, [data-ui-error]')) return null;
  return { errs: [...document.querySelectorAll('${M('S7')} [data-ui-error]')].map((e) => e.textContent).join(' | '), metrics: b[0].querySelectorAll('.gu-metric').length, delta: b[0].querySelector('.gu-metric-d.up')?.textContent, steps: b[1].querySelectorAll('a2ui-basic-row').length,
    callout: b[2].querySelector('.gu-callout.warn')?.textContent, chart: !!b[3].querySelector('.gu-chart canvas') }; })()`, 12000);
await shot('genui_4_g7.png');
r.G7_묶음 = g7?.metrics === 2 && g7.delta === '+17%' && g7.steps === 2 && /권한/.test(g7.callout || '') && g7.chart;
if (!r.G7_묶음) console.log({ g7, html: await ev(`(document.querySelector('${M('S7')}')?.innerHTML || 'no msg').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').slice(0, 600)`) });

// H1 (11-25) 생성형 UI 블록 → 보드 칸: 마우스를 올리면 보이는 [보드에 올리기] → 새 보드 → 보드 칸 widget type 'ui' (같은 부품으로 그림)
await click(`${M('S7')} .cm-wg.bare [data-wg-board]`);
await until(`!!document.querySelector('${M('S7')} [data-wg-newboard]')`);
await click(`${M('S7')} [data-wg-newboard]`);
const h1 = await until(`!!document.querySelector('${M('S7')} [data-wg-added]') && document.querySelector('${M('S7')} [data-wg-added]').dataset.wgAdded`);
const bd = h1 && (await api('GET', `/api/canvases?agent=${AG.id}&as=%40%EB%82%98`)).canvases?.find((c) => c.id === h1);
const tile = bd?.nodes?.find((n) => n.kind === 'widget');
r.H1_보드칸 = !!tile && tile.data.widget.type === 'ui' && /"bundle":"metrics"/.test(tile.data.widget.data.raw);
if (!r.H1_보드칸) console.log({ h1, tile });

// H2 (11-25) 양식: 한글 입력 → [검색] → 주인 글 "[양식 보냄]"으로 대화에 남음 · 보낸 뒤 잠금 · 피싱 칸은 그리지 않음
await msg('F1', [`${F}ui`, JSON.stringify({ bundle: 'form', title: '검색 조건', fields: [{ key: 'q', label: '검색어', value: '' }, { key: 'k', label: '분야', type: 'choice', options: ['AI', '로봇'] }], submit: '검색' }), F,
  `${F}ui`, JSON.stringify({ bundle: 'form', fields: [{ label: '카드 번호' }] }), F].join('\n'));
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
const phishErr = await ev(`[...document.querySelectorAll('${M('F1')} [data-ui-error]')].map((e) => e.textContent).join()`);
await shot('genui_6_form.png');
r.H2_양식 = !!fin && !!sentLine && /검색어: 서울/.test(posted || '') && /비밀번호·결제·인증/.test(phishErr || '');
if (!r.H2_양식) console.log({ fin, typed, sentLine, posted, phishErr });

// T1 (11-25) 테마 조절: 강조색 바꾸면 Acora 토큰 = 부품(강조 상자 info 선)도 같이 · 모서리·간격·글자 크기 · 되돌리기
await openSettings();
const sw = await ev(`[...document.querySelectorAll('[data-theme-prefs] [data-accent]')].map((b) => b.dataset.accent + (b.disabled ? '-' : '')).join()`);
await click('[data-theme-prefs] [data-accent="blue"]'); await click('[data-theme-opt="radius:round"]'); await click('[data-theme-opt="density:loose"]'); await click('[data-theme-opt="size:l"]');
const t1 = await ev(`(() => { const s = getComputedStyle(document.documentElement); return { accent: s.getPropertyValue('--accent').trim(), on: s.getPropertyValue('--on-accent').trim(), card: s.getPropertyValue('--r-card').trim(), gap: s.getPropertyValue('--msg-gap').trim(), scale: s.getPropertyValue('--msg-scale').trim(), saved: localStorage.getItem('acora.themePrefs') }; })()`);
await back();
await msg('S8', [`${F}ui`, JSON.stringify({ bundle: 'callout', tone: 'info', text: '강조색 시험' }), F].join('\n'));
const t1b = await until(`(() => { const c = document.querySelector('${M('S8')} .gu-callout.info'); return c && getComputedStyle(c).borderLeftColor; })()`);
await shot('genui_5_theme_blue.png');
await openSettings(); await click('[data-theme-prefs] [data-accent="mono"]'); await click('[data-theme-opt="radius:normal"]'); await click('[data-theme-opt="density:normal"]'); await click('[data-theme-opt="size:m"]');
const t1c = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()`);
r.T1_테마조절 = sw === 'mono,blue,teal,green,violet,orange,rose' && t1?.accent === '#3b82f6' && t1.on && t1.card === '20px' && t1.gap === '40px' && t1.scale === '1.12' && /blue/.test(t1.saved || '')
  && t1b === 'rgb(59, 130, 246)' && t1c === '#e4e4e7' /* 11-27 다크 밝힘 --accent */;
if (!r.T1_테마조절) console.log({ sw, t1, t1b, t1c });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
