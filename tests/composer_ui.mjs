// 입력칸 시험 (11-27 C단계, src/slots/Composer.jsx). 진짜 엔진 없음: 엔진 정보·목록은 시험 고리 'acora:test-engine-info'·'acora:test-engines'로 넣음 (src/slots/engines.js)
// 실행: node tests/run.mjs composer_ui
// K1 배치 [workflow 아이콘][입력칸 ↵] / 아래 줄 + · Mode … 모델 · 생각 깊이 · 사용량 · K2 workflow ↔ 키보드 같은 자리 · K3 Mode 메뉴(Claude 4개 · 숫자 · 이 대화만 · 기본 따르기)
// K4 모델·생각 깊이(이 대화만) · K5 사용량 원·막대 · K6 / 명령 목록 · K7 첨부 → 파일 조각 (S3)
// S1 시작 입력칸: 새 탭 = 시작 화면('무엇을 맡길까요' + 접힌 입력칸 + 버튼 둘) · 누르면 아래 줄, 초점이 나가면 접힘(글은 그대로) · 고른 Mode·모델과 함께 대화 만들기 · agent 페이지 같은 부품 · 탭 없음 = 같은 화면
// A1 입력칸 Ctrl+V = 복사한 조각이면 칩
// G2 (12-01) 아래 줄 = 두 모드 모두 입력칸 상자 넓이 · 펼침 목록 = 위·아래 넓은 쪽(agent 화면 = 아래로) · 창이 낮으면 최대 높이 + 목록 안 스크롤
// K8 (P4) 엔진 이름 · 첫 말 뒤 엔진 고정(메뉴에 엔진 없음) · 새 대화는 엔진 고르기 · 설정 화면 기본 모델 → 대화 기본(aiBase) · agent 설정 모델
// R2 (12-02) 사용량 창 = 서버 마지막 값 바로 · 언제 값인지 툴팁 · SSE ENGINE_USAGE 그 자리 갱신 · R8 agent 화면 시작 입력칸 넓이 = 대화 안과 같음 (글·workflow)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const key = (k, opt = {}) => call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, ...(k.length === 1 ? { text: k } : {}), ...opt }).then(() => call('Input.dispatchKeyEvent', { type: 'keyUp', key: k }));
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const convOf = async () => (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv || {};
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
const INFO = { ok: true, models: [{ value: 'default', name: 'Default (recommended)', desc: 'Opus 5.5 · 일상 작업', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'sonnet', name: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }],
  commands: [{ name: '리뷰분석', desc: '리뷰를 분석한다' }, { name: '표채우기', desc: '표를 채운다' }], usage: { session: { percent: 13, resetsAt: new Date(Date.now() + 3 * 3600e3).toISOString() }, weekly: { percent: 57, resetsAt: new Date(Date.now() + 2 * 86400e3).toISOString() }, at: new Date(Date.now() - 5 * 60e3).toISOString() },
  plan: 'Claude Max', defaults: { mode: 'auto', model: 'claude-opus-5-5', effort: 'high' } };
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, C = `${pane} [data-composer]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await fire('acora:test-engine-info', INFO);

// K1 배치
const k1 = await until(`(() => { const c = document.querySelector('${C}'); if (!c) return null; const t = c.querySelector('[data-mode-toggle]').getBoundingClientRect(), a = c.querySelector('textarea').getBoundingClientRect(), s = c.querySelector('.aw-send').getBoundingClientRect(),
  box = c.querySelector('.cmp-box').getBoundingClientRect(), p = c.querySelector('[data-cmp-plus]').getBoundingClientRect(), m = c.querySelector('[data-cmp-mode]'), mo = c.querySelector('[data-cmp-model]'), ef = c.querySelector('[data-cmp-effort]'), u = c.querySelector('[data-cmp-usage]');
  const mic = c.querySelector('[data-cmp-mic]'); // 11-27 정정: 아래 줄 [+][workflow][음성] …… [Mode][모델]
  return { left: t.top >= box.bottom && t.left >= p.right - 1 && (!mic || t.right <= mic.getBoundingClientRect().left + 1) && !!m && t.right < m.getBoundingClientRect().left, right: s.left >= a.right, below: p.top >= box.bottom, mode: m?.textContent, model: mo?.textContent, effort: ef?.textContent, usage: u?.getAttribute('aria-label'), pressed: c.querySelector('[data-mode-toggle]').getAttribute('aria-pressed'), target: c.querySelector('[data-mode-toggle]').dataset.mode,
    order: !!m && !!mo && m.getBoundingClientRect().right < mo.getBoundingClientRect().left }; })()`);
await shot('composer_1.png');
r.K1_배치 = !!k1 && k1.left && k1.right && k1.below && k1.mode === 'Auto' && k1.model === 'Opus 5.5' && k1.effort === 'High' && /57%/.test(k1.usage || '') && k1.pressed === 'false' && k1.target === 'plan' && k1.order;
if (!r.K1_배치) console.log({ k1 });

// K2 workflow ↔ 키보드 (같은 자리)
const x0 = await ev(`document.querySelector('${C} [data-mode-toggle]').getBoundingClientRect().left`);
await click(`${C} [data-mode-toggle]`);
const k2a = await until(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return !!document.querySelector('${pane} [data-plan-editor]') && !document.querySelector('${C} textarea') && t.getAttribute('aria-pressed') === 'true' && t.dataset.mode === 'text' && t.getAttribute('aria-label') === '글로 쓰기' && Math.abs(t.getBoundingClientRect().left - document.querySelector('${C} [data-cmp-plus]').getBoundingClientRect().right) < 4; })()`); // 같은 자리 = + 바로 오른쪽 (아래 줄은 입력칸 넓이를 따름, 12-01 G2)
await shot('composer_2_workflow.png');
await click(`${C} [data-mode-toggle]`);
const k2b = await until(`!!document.querySelector('${C} textarea') && !document.querySelector('${pane} [data-plan-editor]')`);
r.K2_workflow_키보드 = !!k2a && !!k2b;
if (!r.K2_workflow_키보드) console.log({ k2a, k2b, x0, d: await ev(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return { ed: !!document.querySelector('${pane} [data-plan-editor]'), ta: !!document.querySelector('${C} textarea'), p: t.getAttribute('aria-pressed'), m: t.dataset.mode, l: t.getAttribute('aria-label'), x: t.getBoundingClientRect().left }; })()`) });

// T1 (12-02) 아래 줄 넓이 = 두 모드 같음(--cmp-w), workflow 상자만 넓어짐(--cmp-plan-w) → 아래 줄 아이콘 x 위치가 두 모드에서 같음
const widths = (root) => ev(`(() => { const c = document.querySelector('${root}'); const b = (q) => c.querySelector(q).getBoundingClientRect(); return { box: Math.round(b('.cmp-box').width), boxH: Math.round(b('.cmp-box').height), bar: Math.round(b('.cmp-bar').width), xs: [...c.querySelectorAll('.cmp-bar > button')].map((x) => Math.round(x.getBoundingClientRect().left)) }; })()`);
const wText = await widths(C);
await click(`${C} [data-mode-toggle]`); await until(`!!document.querySelector('${pane} [data-plan-editor]')`); await sleep(300);
const wPlan = await widths(C);
await shot('composer_t1_workflow.png');
await click(`${C} [data-mode-toggle]`); await until(`!!document.querySelector('${C} textarea')`);
r.T1_아이콘_x_두모드_같음 = wText.xs.length >= 4 && wText.xs.join() === wPlan.xs.join() && wText.bar === wPlan.bar && wText.box === wText.bar && wPlan.box > wText.box;
console.log('T1 재기', { wText, wPlan });

// G2-6 펼침 목록 자리: 아래쪽 입력칸 = 위로 · 창이 낮으면 최대 높이 = 보이는 높이, 목록 안 스크롤
const menuAt = (root, name) => until(`(() => { const m = document.querySelector('${root} [data-cmp-menu="${name}"]'), b = document.querySelector('${root} .cmp-bar').getBoundingClientRect(); if (!m || !m.dataset.side) return null; const x = m.getBoundingClientRect(); return { side: m.dataset.side, top: Math.round(x.top), bottom: Math.round(x.bottom), barTop: Math.round(b.top), barBottom: Math.round(b.bottom), ih: innerHeight, scroll: m.scrollHeight > m.clientHeight + 1, oy: getComputedStyle(m).overflowY }; })()`);
await click(`${C} [data-cmp-mode]`);
const g6a = await menuAt(C, 'mode');
await click(`${C} [data-cmp-mode]`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 330, deviceScaleFactor: 1, mobile: false }); await sleep(400);
await click(`${C} [data-cmp-mode]`);
const g6b = await menuAt(C, 'mode');
await shot('composer_g2_menu_short.png');
await click(`${C} [data-cmp-mode]`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false }); await sleep(400);
r.G2_목록_위로 = g6a?.side === 'up' && g6a.bottom <= g6a.barTop;
r.G2_목록_최대높이_스크롤 = g6b?.side === 'up' && g6b.top >= 0 && g6b.bottom <= g6b.barTop && g6b.scroll && g6b.oy === 'auto';
if (!r.G2_목록_위로 || !r.G2_목록_최대높이_스크롤) console.log({ g6a, g6b });

// K3 Mode 메뉴: Claude 4개 · 숫자 4 → Plan (이 대화만) · 점 · 기본 따르기
await click(`${C} [data-cmp-mode]`);
const k3m = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="mode"]'); return m && { items: [...m.querySelectorAll('[data-mode-pick]')].map((b) => b.querySelector('b').textContent).join(','), on: m.querySelector('[aria-checked="true"]')?.dataset.modePick, foot: m.querySelector('.cmp-mf span')?.textContent }; })()`);
await shot('composer_3_mode.png');
await key('4');
const k3p = await (async () => { for (let i = 0; i < 25; i++) { if ((await convOf()).permMode === 'plan') return true; await sleep(200); } return false; })();
const chip = await until(`(() => { const m = document.querySelector('${C} [data-cmp-mode]'); return m && m.textContent.startsWith('Plan') && !!m.querySelector('.cmp-dot'); })()`);
await click(`${C} [data-cmp-mode]`); await until(`!!document.querySelector('${C} [data-mode-reset]')`);
await click(`${C} [data-mode-reset]`);
const k3r = await (async () => { for (let i = 0; i < 25; i++) { if (!(await convOf()).permMode) return true; await sleep(200); } return false; })();
r.K3_Mode_메뉴 = k3m?.items === 'Auto,Manual,Accept edits,Plan' && k3m.on === 'auto' && k3m.foot === 'Claude Code 설정을 따름' && k3p && !!chip && k3r;
if (!r.K3_Mode_메뉴) console.log({ k3m, k3p, chip, k3r });

// K4 모델 → Sonnet (이 대화만) → 생각 깊이 목록이 Sonnet 것(3개) → Low
await click(`${C} [data-cmp-model]`);
await until(`!!document.querySelector('${C} [data-cmp-menu="model"]')`);
await ev(`[...document.querySelectorAll('${C} [data-cmp-menu="model"] .cmp-mi')].find((b) => b.textContent.startsWith('Sonnet')).click(), true`);
const k4m = await (async () => { for (let i = 0; i < 25; i++) { const c = await convOf(); if (c.model === 'sonnet') return true; await sleep(200); } return false; })();
await until(`document.querySelector('${C} [data-cmp-model]')?.textContent === 'Sonnet 5.5'`);
await click(`${C} [data-cmp-effort]`);
const effs = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="effort"]'); return m && [...m.querySelectorAll('.cmp-mi b')].map((b) => b.textContent).join(','); })()`);
await ev(`[...document.querySelectorAll('${C} [data-cmp-menu="effort"] .cmp-mi')].find((b) => b.textContent.startsWith('Low')).click(), true`);
const k4e = await (async () => { for (let i = 0; i < 25; i++) { if ((await convOf()).effort === 'low') return true; await sleep(200); } return false; })();
r.K4_모델_생각깊이 = k4m && effs === 'Low,Medium,High' && k4e && !!(await until(`document.querySelector('${C} [data-cmp-effort]')?.textContent === 'Low'`));
if (!r.K4_모델_생각깊이) console.log({ k4m, effs, k4e });

// K5 사용량: 원 → 5시간·이번 주 막대
// R2 (12-02) 서버 '마지막 사용량' 하나: 누르면 가진 값을 바로 그림 · 언제 값인지 = 툴팁(작은 설명 글 없음) · SSE ENGINE_USAGE가 오면 열린 창 그대로 그 자리 갱신
const k5t0 = Date.now();
await click(`${C} [data-cmp-usage]`);
const k5 = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="usage"]'); return m && [...m.querySelectorAll('.cmp-ul')].map((x) => x.textContent).join('|'); })()`), k5dt = Date.now() - k5t0;
await shot('composer_5_usage.png');
r.K5_사용량 = k5 === '5시간13%|이번 주57%';
if (!r.K5_사용량) console.log({ k5 });
const k5tip = await ev(`({ b: document.querySelector('${C} [data-cmp-usage]').title, m: document.querySelector('${C} [data-cmp-menu="usage"]').title, small: document.querySelector('${C} [data-cmp-menu="usage"]').textContent.includes('기준') })`);
await fire('mmp:sse', { type: 'ENGINE_USAGE', engine: 'claude', usage: { session: { percent: 21, resetsAt: new Date(Date.now() + 3600e3).toISOString() }, weekly: { percent: 60, resetsAt: new Date(Date.now() + 86400e3).toISOString() }, at: new Date().toISOString() } });
const k5b = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="usage"]'); const t = m && [...m.querySelectorAll('.cmp-ul')].map((x) => x.textContent).join('|'); return t === '5시간21%|이번 주60%' && t; })()`);
r.R2_사용량_바로_툴팁_그자리갱신 = k5dt < 1500 && / · \d{1,2}:\d{2} 기준$/.test(k5tip?.b || '') && / 기준$/.test(k5tip?.m || '') && !k5tip.small && !!k5b
  && /이번 주 60%/.test(await ev(`document.querySelector('${C} [data-cmp-usage]').getAttribute('aria-label')`));
if (!r.R2_사용량_바로_툴팁_그자리갱신) console.log({ k5dt, k5tip, k5b });
await click(`${C} [data-cmp-usage]`);
await fire('acora:test-engine-info', INFO); // 뒤 시험은 처음 값으로

// K6 / 명령: '/' 입력 → 목록 → Enter로 '/리뷰분석 '
await ev(`(() => { const t = document.querySelector('${C} textarea'); t.focus(); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '/리'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const k6l = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="slash"]'); return m && [...m.querySelectorAll('b')].map((b) => b.textContent).join(','); })()`);
await key('Enter');
const k6v = await until(`document.querySelector('${C} textarea').value === '/리뷰분석 '`);
r.K6_명령목록 = k6l === '/리뷰분석' && !!k6v;
if (!r.K6_명령목록) console.log({ k6l, v: await ev(`document.querySelector('${C} textarea').value`) });

// K7 첨부: 파일 고르기 → 칩(조각 미리보기) → 보내면 글 + 파일 조각 (11-28 S3, 글 끝 경로 아님)
const tmp = path.join(os.tmpdir(), `첨부 시험 ${Date.now()}.txt`); fs.writeFileSync(tmp, '시험 파일');
await call('DOM.enable');
const doc = await call('DOM.getDocument', { depth: -1 });
const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: `${C} input[type=file]` });
await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [tmp] });
const chipOk = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach]'); return c && !c.querySelector('.busy') && c.textContent.includes('첨부 시험'); })()`);
await ev(`(() => { const t = document.querySelector('${C} textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '이 파일 봐 줘'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click(`${C} .aw-send`);
const sent = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.text.startsWith('이 파일 봐 줘')); if (m) return m; await sleep(200); } return null; })();
const p = sent?.parts?.[0]?.path;
r.K7_첨부 = !!chipOk && sent?.text === '이 파일 봐 줘' && sent.parts?.length === 1 && sent.parts[0].type === 'file' && !!p && fs.existsSync(p) && fs.readFileSync(p, 'utf8') === '시험 파일' && !(await ev(`!!document.querySelector('${C} [data-cmp-attach]')`));
if (!r.K7_첨부) console.log({ chipOk, sent });

// K8 (P4)
const ENGS = [{ id: 'claude', label: 'Claude Code', installed: true, models: [{ id: 'default', label: 'Default', desc: '', efforts: ['low', 'medium', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }, { id: 'haiku', label: 'Haiku 5.5', desc: '', efforts: [] }] },
  { id: 'codex', label: 'Codex', installed: true, models: [{ id: 'gpt-x', label: 'GPT X', desc: '', efforts: ['low', 'high'] }] }];
await fire('acora:test-engines', ENGS);
await click(`${C} [data-cmp-model]`);
const k8a = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="model"]'); return m && { name: m.querySelector('[data-cmp-engine-name]')?.textContent, eng: m.querySelectorAll('[data-cmp-engine]').length }; })()`);
await click(`${C} [data-cmp-model]`);
const conv2 = (await api('POST', '/api/convs', { as: ME })).conv, pane2 = `[data-pane="conv:${conv2.id}"]`, C2 = `${pane2} [data-composer]`;
await fire('mmp:open-conv', { id: conv2.id });
await until(`document.querySelector('${pane2}')?.style.display === 'flex'`);
await until(`!!document.querySelector('${C2} [data-cmp-model]')`);
await click(`${C2} [data-cmp-model]`);
const k8b = await until(`(() => { const m = document.querySelector('${C2} [data-cmp-menu="model"]'); const e = m && [...m.querySelectorAll('[data-cmp-engine]')]; return e && e.length && { engs: e.map((b) => b.dataset.cmpEngine + ':' + b.getAttribute('aria-checked')).join(',') }; })()`);
await shot('composer_8_engine.png');
await click(`${C2} [data-cmp-model]`);
// 설정 화면 기본 모델: 엔진 Claude · 모델 Sonnet · 깊이 Medium → 서버 저장 → 새 대화 기본(aiBase)
await click('.aw-side-foot .aw-me'); // 왼쪽 아래 상자 = 설정 창 바로 (메뉴 없음)
await until(`!!document.querySelector('[data-set-cat="ai"]')`); await click('[data-set-cat="ai"]');
await until(`!!document.querySelector('[data-settings] [data-ai-settings="default"] [data-ai-model]')`);
const pickSel = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const D8 = '[data-settings] [data-ai-settings="default"]';
const opts8 = await ev(`[...document.querySelectorAll('${D8} [data-ai-model] option')].map((o) => o.value).join(',')`);
await pickSel(`${D8} [data-ai-model]`, 'sonnet');
await (async () => { for (let i = 0; i < 25; i++) { if ((await api('GET', '/api/settings/ai')).ai?.model === 'sonnet') return; await sleep(200); } })(); // 모델이 저장된 뒤 깊이 (화면 값 = 서버가 돌려준 값)
await until(`document.querySelector('${D8} [data-ai-model]')?.value === 'sonnet' && !!document.querySelector('${D8} [data-ai-effort]')`);
await pickSel(`${D8} [data-ai-effort]`, 'medium');
const got8 = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', '/api/settings/ai'); if (d.ai?.model === 'sonnet' && d.ai.effort === 'medium') return d; await sleep(200); } return null; })();
const appAiEff = await ev(`!!document.querySelector('[data-settings] [data-ai-settings="app"]')`); // v3 S5: 앱 AI 줄 없음 (기본 엔진을 따름)
await shot('composer_8_settings.png');
const base8 = (await api('GET', `/api/convs/${conv2.id}/messages?as=${encodeURIComponent(ME)}`)).conv?.aiBase;
r.K8_엔진_기본모델 = k8a?.name === 'Claude Code · 모델' && k8a.eng === 0 && k8b?.engs === 'claude:true,codex:false' && opts8 === ',sonnet,haiku' && !!got8 && !appAiEff && base8?.model === 'sonnet' && base8.effort === 'medium';
if (!r.K8_엔진_기본모델) console.log({ k8a, k8b, opts8, got8, appAiEff, base8 });
// 설정 반복 상한 (12-01 F): 기본 10 · 툴팁 · 3으로 바꾸면 서버 저장 · 왼쪽 아래 상자에 메뉴·⋮ 없음
await click('[data-set-cat="wf"]');
const lm0 = await until(`(() => { const e = document.querySelector('[data-settings] [data-loop-max]'); const k = e?.closest('[data-set-row]')?.querySelector('.st-k'); return e && e.value === '10' && { v: e.value, tip: k.title, sec: k.textContent }; })()`);
await ev(`(() => { const e = document.querySelector('[data-settings] [data-loop-max]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '3'); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const lm1 = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', '/api/settings/plan'); if (d.loopMax === 3) return d.loopMax; await sleep(200); } return null; })();
const me8 = await ev(`(() => { const b = document.querySelector('.aw-side-foot .aw-me'); return { menu: !!document.querySelector('.aw-me-menu'), svgs: [...b.querySelectorAll('svg')].filter((x) => !x.closest('[data-perm-auto]')).length, on: b.getAttribute('aria-expanded') === 'true' && !b.classList.contains('on') }; })()`); // v9 L: 설정 = 보이는 것만 바꿈 → aria-expanded, 켜짐 색 없음
r.K8b_반복상한_설정 = lm0?.sec === '반복 상한' && /반복이 이 횟수를 넘으면 멈춤/.test(lm0.tip) && lm1 === 3 && !me8.menu && me8.svgs === 0 && me8.on;
if (!r.K8b_반복상한_설정) console.log({ lm0, lm1, me8 });

// S1 시작 입력칸
await call('Emulation.setFocusEmulationEnabled', { enabled: true });
const setTa = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const convsNow = async () => (await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || [];
await fire('acora:test-engines', [ENGS[0]]);
await click('.aw-tab.on'); // 설정 화면 닫기
await click('[data-newtab]');
const SP = await until(`(() => { const k = document.querySelector('.aw-tab.on')?.dataset.tab || ''; return k.startsWith('blank:') && document.querySelector('[data-pane="' + k + '"] [data-start]') ? '[data-pane="' + k + '"]' : null; })()`);
const SC = `${SP} [data-start] [data-composer]`;
const fold = () => ev(`(() => { const c = document.querySelector('${SC}'); if (!c) return null; const b = c.querySelector('.cmp-bar'); return { open: c.dataset.cmpOpen, bar: getComputedStyle(b).visibility !== 'hidden', top: Math.round(c.querySelector('.cmp-box').getBoundingClientRect().top), ta: c.querySelector('textarea')?.value, send: !!c.querySelector('.aw-send') }; })()`);
const s1 = await ev(`(() => { const s = document.querySelector('${SP} [data-start]'); return s && { h: s.querySelector('h1')?.textContent, ph: s.querySelector('textarea')?.placeholder, btns: [...s.querySelectorAll('.aw-start-acts button')].map((b) => b.textContent).join('|'), small: s.querySelectorAll('small, p').length }; })()`);
const f0 = await fold();
await shot('start_1_fold.png');
r.S1_새탭_시작화면 = s1?.h === '무엇을 맡길까요' && s1.ph === '무엇이든 맡기세요' && s1.btns === 'agent 만들기|Workflows 둘러보기' && s1.small === 0 && f0?.open === '0' && f0.bar === false && f0.send;
if (!r.S1_새탭_시작화면) console.log({ SP, s1, f0 });
// T2 (12-02) 첫 화면 workflow 상자 = 대화 안 workflow 상자 (같은 창 크기, 넓이는 Composer 규칙 하나 · 감싼 틀은 넓이를 정하지 않음)
await ev(`document.querySelector('${SC} textarea').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await click(`${SC} [data-mode-toggle]`); await until(`!!document.querySelector('${SP} [data-plan-editor]')`); await sleep(300);
const sPlan = await widths(SC);
await shot('start_t2_workflow.png');
await click(`${SC} [data-mode-toggle]`); await until(`!!document.querySelector('${SC} textarea')`);
await ev(`document.querySelector('.aw-side .aw-newbtn').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`);
r.T2_첫화면_workflow_넓이_같음 = sPlan.box === wPlan.box && sPlan.xs.length >= 3;
console.log('T2 재기', { 대화안: { box: wPlan.box, boxH: wPlan.boxH }, 첫화면: { box: sPlan.box, boxH: sPlan.boxH } });
// 누르면 펼침 → 글 쓰고 → 초점이 나가면(다른 곳으로 초점·바깥 누름) 접힘, 글은 그대로
await setTa(`${SC} textarea`, '경쟁사 소식 정리해 줘');
const f1 = await until(`(() => { const c = document.querySelector('${SC}'); return c?.dataset.cmpOpen === '1' && getComputedStyle(c.querySelector('.cmp-bar')).visibility !== 'hidden' && !!c.querySelector('[data-cmp-mode]') && !!c.querySelector('[data-cmp-model]') && !!c.querySelector('[data-mode-toggle]'); })()`);
await shot('start_2_open.png');
const openTop = await ev(`Math.round(document.querySelector('${SC} .cmp-box').getBoundingClientRect().top)`); // 펼쳐도 입력칸 자리 그대로 (아래로만 펼침, 12-01)
await ev(`document.querySelector('.aw-side .aw-newbtn').focus(), true`);
const f2 = await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`) && await fold();
await ev(`document.querySelector('${SC} textarea').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await ev(`document.querySelector('${SP} [data-start] h1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`);
const f3 = await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`);
r.S1_펼침_접힘 = !!f1 && openTop === f0?.top && f2?.top === f0?.top && f2?.bar === false && f2.ta === '경쟁사 소식 정리해 줘' && !!f3;
if (!r.S1_펼침_접힘) console.log({ f1, f2, f3, openTop, f0top: f0?.top, now: await fold() });
// Mode Plan · 모델 Default(앱 기본 = K8에서 Sonnet)를 고르고 보내면: 그 값으로 새 대화(기본 비서) + 첫 글 + 그 탭이 대화로
const before = new Set((await convsNow()).map((c) => c.id));
await ev(`document.querySelector('${SC} textarea').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await click(`${SC} [data-cmp-mode]`); await until(`!!document.querySelector('${SC} [data-mode-pick="plan"]')`); await click(`${SC} [data-mode-pick="plan"]`);
const sm = await until(`(() => { const m = document.querySelector('${SC} [data-cmp-mode]'); return m && m.textContent.startsWith('Plan') && !!m.querySelector('.cmp-dot'); })()`);
await click(`${SC} [data-cmp-model]`); await until(`!!document.querySelector('${SC} [data-cmp-menu="model"]')`);
await ev(`[...document.querySelectorAll('${SC} [data-cmp-menu="model"] .cmp-mi')].find((b) => b.textContent.startsWith('Default')).click(), true`);
const smo = await until(`document.querySelector('${SC} [data-cmp-model]')?.textContent === 'Opus 5.5'`);
const none = (await convsNow()).every((c) => before.has(c.id)); // 고르기만 해서는 대화가 안 생김
await ev(`document.querySelector('${SC} textarea').focus(), true`); await key('Enter');
const made = await (async () => { for (let i = 0; i < 40; i++) { const c = (await convsNow()).find((x) => !before.has(x.id)); if (c) return c; await sleep(200); } return null; })();
const madeTab = made && await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'conv:${made.id}' && !document.querySelector('[data-tab^="blank:"]')`);
const madeMsg = made && await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${made.id}/messages?as=${encodeURIComponent(ME)}`); if ((d.messages || []).some((m) => m.authorType === 'human' && m.text === '경쟁사 소식 정리해 줘')) return d.conv; await sleep(200); } return null; })();
r.S1_고른값으로_새대화 = !!sm && !!smo && none && !!made && made.projectId === null && !!madeTab && madeMsg?.permMode === 'plan' && madeMsg.model === 'default';
if (!r.S1_고른값으로_새대화) console.log({ sm, smo, none, made, madeTab, madeMsg });
// agent 페이지: 같은 부품(접힘) · 보내면 그 agent의 새 대화
const ag = (await api('POST', '/api/agents', { as: ME, name: '시작시험', role: '', visibility: 'public' })).agent;
await fire('mmp:open-project', { id: ag.id });
const AP = `[data-pane="project:${ag.id}"] .pp-new [data-composer]`;
const a0 = await until(`(() => { const c = document.querySelector('${AP}'); return c && c.dataset.cmpOpen === '0' && getComputedStyle(c.querySelector('.cmp-bar')).visibility === 'hidden' && !document.querySelector('[data-pane="project:${ag.id}"] .pp-new .aw-btn'); })()`);
await setTa(`${AP} textarea`, '부산도 같이 브리핑해 줘');
const a1 = await until(`document.querySelector('${AP}')?.dataset.cmpOpen === '1' && !!document.querySelector('${AP} [data-cmp-mode]')`);
await shot('start_3_agent.png');
// R8 (12-02) agent 화면 시작 입력칸도 넓이 = Composer 규칙 하나: 글 = 대화 안 글 넓이 · workflow 켜면 대화 안 workflow 넓이 (페이지 열이 정하지 않음)
const aText = await widths(AP);
await click(`${AP} [data-mode-toggle]`); await until(`!!document.querySelector('[data-pane="project:${ag.id}"] [data-plan-editor]')`); await sleep(300);
const aPlan = await widths(AP);
await shot('start_r8_agent_workflow.png');
await click(`${AP} [data-mode-toggle]`); await until(`!!document.querySelector('${AP} textarea')`);
await ev(`document.querySelector('${AP} textarea').focus(), true`); await until(`document.querySelector('${AP}')?.dataset.cmpOpen === '1'`);
// v9 P (v6 U3): agent 페이지 첫 입력칸 = 페이지 열 끝에서 끝 → 글·workflow 같은 넓이, 대화 안(760)보다 넓음
r.R8_agent화면_넓이_같음 = Math.abs(aText.box - aPlan.box) <= 16 /* workflow 상자가 길어 페이지 스크롤 막대가 생기면 그만큼 */ && aText.xs[0] === aPlan.xs[0] && aText.box > wText.box + 200;
if (!r.R8_agent화면_넓이_같음) console.log('R8 재기', { aText, aPlan, wText, wPlan });
await click(`${AP} [data-cmp-mode]`);
const g6c = await menuAt(AP, 'mode');
await shot('composer_g2_menu_down.png');
await click(`${AP} [data-cmp-mode]`);
r.G2_목록_아래로 = g6c?.side === 'down' && g6c.top >= g6c.barBottom && g6c.bottom <= g6c.ih;
if (!r.G2_목록_아래로) console.log({ g6c });
await key('Enter');
const amade = await (async () => { for (let i = 0; i < 40; i++) { const c = (await convsNow()).find((x) => x.projectId === ag.id); if (c) return c; await sleep(200); } return null; })();
const atab = amade && await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'conv:${amade.id}'`);
r.S1_agent페이지_같은부품 = !!a0 && !!a1 && !!amade && !!atab;
if (!r.S1_agent페이지_같은부품) console.log({ a0, a1, amade, atab });
// A1 입력칸 Ctrl+V: 복사한 조각 글(partToClip)이면 글 대신 칩 · 보통 글은 그대로 붙여넣기 (가로채지 않음) · 보내면 조각으로
const { partToClip } = await import('../shared/parts.mjs');
const WF = { type: 'workflow', title: '붙여넣기 시험', plan: { nodes: [{ id: 'a', kind: 'step', name: '하나', items: [{ type: 'query', text: '자료 모으기' }] }], edges: [] } };
const pasteTo = (sel, text) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(e); return { stopped: e.defaultPrevented, value: el.value }; })()`);
const CA = `[data-pane="conv:${amade?.id}"] [data-composer]`;
await until(`!!document.querySelector('${CA} textarea')`);
const v1 = await pasteTo(`${CA} textarea`, partToClip(WF));
const vchip = await until(`(() => { const c = document.querySelector('${CA} [data-cmp-attach] [data-part="workflow"]'); return c && c.textContent.includes('붙여넣기 시험'); })()`);
const v2 = await pasteTo(`${CA} textarea`, '그냥 글 {"acora":"x"}');
await click(`${CA} .aw-send`);
const vsent = amade && await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${amade.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.parts?.[0]?.type === 'workflow'); if (m) return m; await sleep(200); } return null; })();
r.A1_입력칸_붙여넣기_칩 = v1?.stopped === true && v1.value === '' && !!vchip && v2?.stopped === false && vsent?.text === '' && vsent.parts[0].title === '붙여넣기 시험';
if (!r.A1_입력칸_붙여넣기_칩) console.log({ v1, vchip, v2, vsent });
// M (v9) 긴 글 붙여넣기 = 인용 조각 '붙여넣은 글' (claude.ai 실측: 4096자부터) · 4095자 = 보통 붙여넣기 · 칩 누르면 글 전체 · Esc 닫힘
const { PASTE_ATTACH } = await import('../shared/parts.mjs');
const m1 = await pasteTo(`${CA} textarea`, 'ㄱ'.repeat(PASTE_ATTACH - 1));
const m2 = await pasteTo(`${CA} textarea`, 'ㄴ'.repeat(PASTE_ATTACH));
const mchip = await until(`(() => { const c = document.querySelector('${CA} [data-cmp-attach] [data-part="quote"]'); return c && c.textContent.includes('붙여넣은 글'); })()`);
await click(`${CA} [data-cmp-attach] [data-part="quote"] .part-qt`);
const mview = await until(`document.querySelector('[data-part-view]')?.textContent.length === ${PASTE_ATTACH}`, 2000);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), true`);
const mshut = await until(`!document.querySelector('[data-part-view]')`, 2000);
await click(`${CA} [data-cmp-attach] [data-part="quote"] [data-part-remove]`);
r.M_긴글_붙여넣기_인용 = m1?.stopped === false && m2?.stopped === true && m2.value === '' && !!mchip && !!mview && !!mshut;
if (!r.M_긴글_붙여넣기_인용) console.log({ m1, m2, mchip, mview, mshut });
// J (v9) 입력 중인 글 = 이 PC에 저장: 다시 열어도 남음 · 보내면 지워짐 · 열쇠 = 대화 id
await ev(`document.querySelector('${CA} textarea').focus(), true`);
await call('Input.insertText', { text: '쓰다 만 글' });
await sleep(300);
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(amade?.id)} } })), true`);
const j1 = await until(`document.querySelector('${CA} textarea')?.value === '쓰다 만 글'`);
const jkey = await ev(`Object.keys(JSON.parse(localStorage.getItem('acora.drafts') || '{}')).includes(${JSON.stringify(amade?.id)})`);
await click(`${CA} .aw-send`);
const j2 = await until(`document.querySelector('${CA} textarea')?.value === '' && !Object.keys(JSON.parse(localStorage.getItem('acora.drafts') || '{}')).includes(${JSON.stringify(amade?.id)})`);
r.J_입력글_저장 = !!j1 && jkey && !!j2;
if (!r.J_입력글_저장) console.log({ j1, jkey, j2 });
// 탭이 하나도 없으면 같은 시작 화면 · [Workflows 둘러보기] = Workflows 화면
await ev(`localStorage.removeItem('acora.tabs.v2'), true`); await go(`${BASE}/?mode=agent`);
const e0 = await until(`!document.querySelector('.aw-tab') && document.querySelector('.aw-main > [data-start] h1')?.textContent === '무엇을 맡길까요' && document.querySelector('.aw-main > [data-start] [data-composer]')?.dataset.cmpOpen === '0'`);
await click('.aw-main > [data-start] [data-start-workflows]');
const e1 = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'page:workflows'`);
r.S1_첫화면_Workflows = !!e0 && !!e1;
if (!r.S1_첫화면_Workflows) console.log({ e0, e1 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
