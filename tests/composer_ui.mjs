// 입력칸 시험 (11-27 C단계, src/slots/Composer.jsx). 진짜 claude 없음: Claude 정보는 시험 고리 'acora:test-claude-info'로 넣음
// 실행: node tests/run.mjs composer_ui
// K1 배치 [workflow 아이콘][입력칸 ↵] / 아래 줄 + · Mode … 모델 · 생각 깊이 · 사용량 · K2 workflow ↔ 키보드 같은 자리 · K3 Mode 메뉴(Claude 4개 · 숫자 · 이 대화만 · 기본 따르기)
// K4 모델·생각 깊이(이 대화만) · K5 사용량 원·막대 · K6 / 명령 목록 · K7 첨부 → 글 끝에 경로
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const convOf = async () => (await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).conv || {};
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
const INFO = { ok: true, models: [{ value: 'default', name: 'Default (recommended)', desc: 'Opus 5.5 · 일상 작업', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'sonnet', name: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }],
  commands: [{ name: '리뷰분석', desc: '리뷰를 분석한다' }, { name: '표채우기', desc: '표를 채운다' }], usage: { session: { percent: 13, resetsAt: new Date(Date.now() + 3 * 3600e3).toISOString() }, weekly: { percent: 57, resetsAt: new Date(Date.now() + 2 * 86400e3).toISOString() } },
  plan: 'Claude Max', defaults: { mode: 'auto', model: 'claude-opus-5-5', effort: 'high' } };
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, C = `${pane} [data-composer]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await fire('acora:test-claude-info', INFO);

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
const k2a = await until(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return !!document.querySelector('${pane} [data-plan-editor]') && !document.querySelector('${C} textarea') && t.getAttribute('aria-pressed') === 'true' && t.dataset.mode === 'text' && t.getAttribute('aria-label') === '글로 쓰기' && Math.abs(t.getBoundingClientRect().left - ${x0}) < 2; })()`); // 같은 자리 (아래 줄은 그대로, 캔버스만 넓어짐)
await shot('composer_2_workflow.png');
await click(`${C} [data-mode-toggle]`);
const k2b = await until(`!!document.querySelector('${C} textarea') && !document.querySelector('${pane} [data-plan-editor]')`);
r.K2_workflow_키보드 = !!k2a && !!k2b;
if (!r.K2_workflow_키보드) console.log({ k2a, k2b, x0, d: await ev(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return { ed: !!document.querySelector('${pane} [data-plan-editor]'), ta: !!document.querySelector('${C} textarea'), p: t.getAttribute('aria-pressed'), m: t.dataset.mode, l: t.getAttribute('aria-label'), x: t.getBoundingClientRect().left }; })()`) });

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
await click(`${C} [data-cmp-usage]`);
const k5 = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="usage"]'); return m && [...m.querySelectorAll('.cmp-ul')].map((x) => x.textContent).join('|'); })()`);
await shot('composer_5_usage.png');
r.K5_사용량 = k5 === '5시간13%|이번 주57%';
if (!r.K5_사용량) console.log({ k5 });
await click(`${C} [data-cmp-usage]`);

// K6 / 명령: '/' 입력 → 목록 → Enter로 '/리뷰분석 '
await ev(`(() => { const t = document.querySelector('${C} textarea'); t.focus(); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '/리'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const k6l = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="slash"]'); return m && [...m.querySelectorAll('b')].map((b) => b.textContent).join(','); })()`);
await key('Enter');
const k6v = await until(`document.querySelector('${C} textarea').value === '/리뷰분석 '`);
r.K6_명령목록 = k6l === '/리뷰분석' && !!k6v;
if (!r.K6_명령목록) console.log({ k6l, v: await ev(`document.querySelector('${C} textarea').value`) });

// K7 첨부: 파일 고르기 → 칩 → 보내면 글 끝에 '첨부:' + 경로
const tmp = path.join(os.tmpdir(), `첨부 시험 ${Date.now()}.txt`); fs.writeFileSync(tmp, '시험 파일');
await call('DOM.enable');
const doc = await call('DOM.getDocument', { depth: -1 });
const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: `${C} input[type=file]` });
await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [tmp] });
const chipOk = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach]'); return c && !c.classList.contains('busy') && c.textContent.includes('첨부 시험'); })()`);
await ev(`(() => { const t = document.querySelector('${C} textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, '이 파일 봐 줘'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click(`${C} .aw-send`);
const sent = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.text.startsWith('이 파일 봐 줘')); if (m) return m.text; await sleep(200); } return ''; })();
const p = (sent.match(/- (.+첨부 시험.+\.txt)/) || [])[1];
r.K7_첨부 = !!chipOk && /\n\n첨부:\n- /.test(sent) && !!p && fs.existsSync(p) && fs.readFileSync(p, 'utf8') === '시험 파일' && !(await ev(`!!document.querySelector('${C} [data-cmp-attach]')`));
if (!r.K7_첨부) console.log({ chipOk, sent });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
