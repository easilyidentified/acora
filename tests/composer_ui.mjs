// 입력칸 시험 (11-27 C단계, src/slots/Composer.jsx). 진짜 엔진 없음: 엔진 정보·목록은 시험 고리 'acora:test-engine-info'·'acora:test-engines'로 넣음 (src/slots/engines.js)
// 실행: node tests/run.mjs composer_ui
// K1 배치 상자 안 [입력칸] / 아래 줄 + · workflow · 음성 … 실행 설정(모델 ▾) · 사용량 · ↑ (12-14 C1 시안: 모서리 26 · RunMenu 하나) · K2 workflow ↔ 키보드 같은 자리 · K3 Mode ▸(기본 따르기 + Claude 4개 · 숫자 · 이 대화만)
// K4 모델·생각 깊이(이 대화만, 실행 설정 메뉴) · C1 ↑ 지난 말 · K5 사용량 원·막대 · K6 / 명령 목록 · K7 첨부 → 파일 조각 (S3)
// S1 시작 입력칸: 새 탭 = 시작 화면('무엇을 맡길까요' + 접힌 입력칸 + 버튼 둘) · 누르면 아래 줄, 초점이 나가면 접힘(글은 그대로) · 고른 Mode·모델과 함께 대화 만들기 · agent 페이지 같은 부품 · 탭 없음 = 같은 화면
// A1 입력칸 Ctrl+V = 복사한 조각이면 칩
// G2 (12-01) 아래 줄 = 두 모드 모두 입력칸 상자 넓이 · 펼침 목록 = 위·아래 넓은 쪽(agent 화면 = 아래로) · 창이 낮으면 최대 높이 + 목록 안 스크롤
// K8 (P4) 엔진 이름 · 첫 말 뒤 엔진 고정(메뉴에 엔진 없음) · 새 대화는 엔진 고르기 · 설정 화면 기본 모델 → 대화 기본(aiBase) · agent 설정 모델
// U2 (v19) + 메뉴 능력 칸: Connectors 스위치(목록의 toggle 그대로) · 로그인 필요 경고 · 검색 · skill 칩 → skill 조각 · 계정에서 추가 · 플러그인 관리 · Tool access = Mode 메뉴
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
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.removeItem('acora.chatSidePanel'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
const INFO = { ok: true, models: [{ value: 'default', name: 'Default (recommended)', desc: 'Opus 5.5 · 일상 작업', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { value: 'sonnet', name: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }],
  commands: [{ name: '리뷰분석', desc: '리뷰를 분석한다' }, { name: '표채우기', desc: '표를 채운다' }], usage: { session: { percent: 13, resetsAt: new Date(Date.now() + 3 * 3600e3).toISOString() }, weekly: { percent: 57, resetsAt: new Date(Date.now() + 2 * 86400e3).toISOString() }, at: new Date(Date.now() - 5 * 60e3).toISOString() },
  plan: 'Claude Max', defaults: { mode: 'auto', model: 'claude-opus-5-5', effort: 'high' } };
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, C = `${pane} [data-composer]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await fire('acora:test-engine-info', INFO);

// K1 배치
const k1 = await until(`(() => { const c = document.querySelector('${C}'); if (!c) return null; const t = c.querySelector('[data-mode-toggle]').getBoundingClientRect(), a = c.querySelector('.cm-content').getBoundingClientRect(), s = c.querySelector('[data-k~=aw-send]').getBoundingClientRect(),
  box = c.querySelector('[data-k~=cmp-box]'), bx = box.getBoundingClientRect(), p = c.querySelector('[data-cmp-plus]').getBoundingClientRect(), run = c.querySelector('[data-cmp-run]'), u = c.querySelector('[data-cmp-usage]');
  const mic = c.querySelector('[data-cmp-mic]'); // 아래 줄 [+][workflow][음성] …… [실행 설정][사용량][↑]
  return { left: t.top >= a.bottom && t.left >= p.right - 1 && (!mic || t.right <= mic.getBoundingClientRect().left + 1) && !!run && t.right < run.getBoundingClientRect().left, right: !!u && s.left >= u.getBoundingClientRect().right && s.top >= a.bottom && run.getBoundingClientRect().right <= u.getBoundingClientRect().left + 1, below: p.top >= a.bottom && p.bottom <= bx.bottom && s.bottom <= bx.bottom,
    model: c.querySelector('[data-cmp-model]')?.textContent, usage: u?.getAttribute('aria-label'), pressed: c.querySelector('[data-mode-toggle]').getAttribute('aria-pressed'), target: c.querySelector('[data-mode-toggle]').dataset.mode,
    radius: getComputedStyle(box).borderTopLeftRadius, old: !!c.querySelector('[data-cmp-mode], [data-cmp-chip], [data-cmp-effort]') }; })()`);
await click(`${C} [data-cmp-run]`); // 실행 설정 메뉴 하나 (body에 뜸): Mode·생각 깊이 = 메뉴 안 값
const k1m = await until(`(() => { const m = document.querySelector('[data-cmp-menu="run"]'); if (!m) return null; const x = m.getBoundingClientRect(); return { mode: m.querySelector('[data-cmp-mode-v]')?.textContent, effort: m.querySelector('[data-cmp-effort]')?.textContent, side: m.dataset.side, inView: x.top >= 0 && x.bottom <= innerHeight }; })()`);
await shot('composer_1.png');
await click(`${C} [data-cmp-run]`); await until(`!document.querySelector('[data-cmp-menu="run"]')`);
r.K1_배치 = !!k1 && k1.left && k1.right && k1.below && k1.model === 'Opus 5.5' && /57%/.test(k1.usage || '') && k1.pressed === 'false' && k1.target === 'plan' && k1.radius === '26px' && !k1.old
  && k1m?.mode === 'Auto' && k1m.effort === 'High' && k1m.side === 'top' && k1m.inView;
if (!r.K1_배치) console.log({ k1, k1m });

// K2 workflow ↔ 키보드 (같은 자리)
const x0 = await ev(`document.querySelector('${C} [data-mode-toggle]').getBoundingClientRect().left`);
await click(`${C} [data-mode-toggle]`);
const k2a = await until(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return !!document.querySelector('${pane} [data-plan-editor]') && [...document.querySelector('${C}').querySelectorAll('.cm-content')].every((e) => e.closest('[data-cmp-canvas]')) && t.getAttribute('aria-pressed') === 'true' && t.dataset.mode === 'text' && t.getAttribute('aria-label') === '글로 쓰기' && Math.abs(t.getBoundingClientRect().left - document.querySelector('${C} [data-cmp-plus]').getBoundingClientRect().right) < 4; })()`); // 같은 자리 = + 바로 오른쪽 (아래 줄은 입력칸 넓이를 따름, 12-01 G2)
const k2d = k2a ? null : await ev(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'), p = document.querySelector('${C} [data-cmp-plus]'); return { ed: !!document.querySelector('${pane} [data-plan-editor]'), cm: !!document.querySelector('${C} .cm-content'), pr: t.getAttribute('aria-pressed'), m: t.dataset.mode, l: t.getAttribute('aria-label'), tl: t.getBoundingClientRect().left, pr2: p?.getBoundingClientRect().right }; })()`);
await shot('composer_2_workflow.png');
await click(`${C} [data-mode-toggle]`);
const k2b = await until(`!!document.querySelector('${C} .cm-content') && !document.querySelector('${pane} [data-plan-editor]')`);
r.K2_workflow_키보드 = !!k2a && !!k2b;
if (!r.K2_workflow_키보드) console.log({ k2a, k2b, x0, k2d, d: await ev(`(() => { const t = document.querySelector('${C} [data-mode-toggle]'); return { ed: !!document.querySelector('${pane} [data-plan-editor]'), ta: !!document.querySelector('${C} .cm-content'), p: t.getAttribute('aria-pressed'), m: t.dataset.mode, l: t.getAttribute('aria-label'), x: t.getBoundingClientRect().left }; })()`) });

// T1 (12-02 → 12-14 C1 시안) workflow 캔버스 = 입력칸 위에 뜸: 입력칸 상자·아래 줄·아이콘 x 그대로 · 캔버스 넓이 = 최대 1120 (입력칸보다 넓음) · 캔버스 아래 끝 = 입력칸 아래 끝, 위로 뻗음
const widths = (root) => ev(`(() => { const c = document.querySelector('${root}'); const b = (q) => c.querySelector(q).getBoundingClientRect(), bx = b('[data-k~=cmp-box]'), cv = c.querySelector('[data-cmp-canvas]')?.getBoundingClientRect(); return { box: Math.round(bx.width), boxH: Math.round(bx.height), bar: Math.round(b('[data-k~=cmp-bar]').width), xs: [...c.querySelectorAll('[data-k~=cmp-bar] > button')].map((x) => Math.round(x.getBoundingClientRect().left)),
  cv: cv && { w: Math.round(cv.width), up: cv.top < bx.top - 100, bottom: Math.abs(cv.bottom - bx.bottom) <= 1, ed: !!c.querySelector('[data-cmp-canvas] [data-plan-editor]') } }; })()`);
const wText = await widths(C);
await click(`${C} [data-mode-toggle]`); await until(`!!document.querySelector('${C} [data-cmp-canvas] [data-plan-editor]')`); await sleep(300);
const wPlan = await widths(C);
await shot('composer_t1_workflow.png');
await click(`${C} [data-mode-toggle]`); await until(`!!document.querySelector('${C} .cm-content')`);
r.T1_캔버스_입력칸위_아이콘같음 = wText.xs.length >= 4 && wText.xs.join() === wPlan.xs.join() && wText.bar === wPlan.bar && wText.box === wPlan.box && wText.box - wText.bar === 28 /* 상자 여백 18×2 − 왼쪽 당김 8 (시안) */ && !wText.cv
  && !!wPlan.cv && wPlan.cv.w > wPlan.box && wPlan.cv.w <= 1120 && wPlan.cv.up && wPlan.cv.bottom && wPlan.cv.ed;
console.log('T1 재기', { wText, wPlan });

// G2-6 펼침 목록 자리: 아래쪽 입력칸 = 위로 · 창이 낮으면 최대 높이 = 보이는 높이, 목록 안 스크롤
const menuAt = (root, name) => until(`(() => { const m = document.querySelector('${root} [data-cmp-menu="${name}"]'), b = document.querySelector('${root} [data-k~=cmp-bar]').getBoundingClientRect(); if (!m || !m.dataset.side) return null; const x = m.getBoundingClientRect(); return { side: m.dataset.side, top: Math.round(x.top), bottom: Math.round(x.bottom), barTop: Math.round(b.top), barBottom: Math.round(b.bottom), ih: innerHeight, scroll: m.scrollHeight > m.clientHeight + 1, oy: getComputedStyle(m).overflowY }; })()`);
await click(`${C} [data-cmp-plus]`); // 입력칸이 직접 띄우는 목록 (+ 메뉴). 실행 설정 메뉴는 body에 뜨고 자리는 메뉴 부품이 정함 (K1)
const g6a = await menuAt(C, 'plus');
await click(`${C} [data-cmp-plus]`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 240, deviceScaleFactor: 1, mobile: false }); await sleep(400); // + 메뉴(약 150px)가 넘치는 높이
await click(`${C} [data-cmp-plus]`);
const g6b = await menuAt(C, 'plus');
await shot('composer_g2_menu_short.png');
await click(`${C} [data-cmp-plus]`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false }); await sleep(400);
r.G2_목록_위로 = g6a?.side === 'up' && g6a.bottom <= g6a.barTop;
r.G2_목록_최대높이_스크롤 = g6b?.side === 'up' && g6b.top >= 0 && g6b.bottom <= g6b.barTop && g6b.scroll && g6b.oy === 'auto';
if (!r.G2_목록_위로 || !r.G2_목록_최대높이_스크롤) console.log({ g6a, g6b });

// K3 Mode ▸ (실행 설정 메뉴 안, 시안): 기본 따르기(기본 = Auto) + Claude 4개 · 숫자 4 → Plan (이 대화만) · 기본 따르기로 되돌림
const RUN = '[data-cmp-menu="run"]', MODE = '[data-cmp-menu="mode"]';
const label = (sel) => `[...document.querySelectorAll('${sel}')].map((b) => b.dataset.modePick + ':' + [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''))`;
const openMode = async (root) => { await click(`${root} [data-cmp-run]`); await until(`!!document.querySelector('${RUN} [data-cmp-mode]')`); await click(`${RUN} [data-cmp-mode]`); return until(`!!document.querySelector('${MODE}')`); };
await openMode(C);
const k3m = await until(`(() => { const m = document.querySelector('${MODE}'); return m && { items: ${label(`${MODE} [data-mode-pick]`)}.join(','), on: m.querySelector('[aria-checked="true"]')?.dataset.modePick, base: m.querySelector('[data-mode-pick="default"] > span:last-child')?.textContent }; })()`);
await shot('composer_3_mode.png');
await key('4');
const k3p = await (async () => { for (let i = 0; i < 25; i++) { if ((await convOf()).permMode === 'plan') return true; await sleep(200); } return false; })();
const k3shut = await until(`!document.querySelector('${RUN}')`, 2000);
await openMode(C);
const chip = await until(`document.querySelector('${RUN} [data-cmp-mode-v]')?.textContent === 'Plan' && document.querySelector('${MODE} [aria-checked="true"]')?.dataset.modePick === 'plan'`);
// P11 (12-14 S1): Mode 값 = 색 없음 (Plan·Auto도 흐린 글, 색은 주의에만)
r.P11_Mode값_색없음 = await ev(`(() => { const col = (v) => { const i = document.createElement('i'); i.style.color = v; document.body.appendChild(i); const c = getComputedStyle(i).color; i.remove(); return c; }; const c = getComputedStyle(document.querySelector('${RUN} [data-cmp-mode-v]')).color; return c !== col('var(--a-run)') && c !== col('var(--a-warn)'); })()`); // Plan = 예전 run 색 · Auto = warn 색 → 둘 다 아님
await click(`${MODE} [data-mode-pick="default"]`);
const k3r = await (async () => { for (let i = 0; i < 25; i++) { if (!(await convOf()).permMode) return true; await sleep(200); } return false; })();
r.K3_Mode_메뉴 = k3m?.items === 'default:기본 따르기,auto:Auto,manual:Manual,acceptEdits:Accept edits,plan:Plan' && k3m.on === 'default' && k3m.base === 'Auto' && k3p && !!k3shut && !!chip && k3r && !!(await until(`!document.querySelector('${RUN}')`, 2000));
if (!r.K3_Mode_메뉴) console.log({ k3m, k3p, k3shut, chip, k3r });

// K4 모델 → Sonnet (이 대화만, 메뉴는 열린 채 = 이어서 깊이) → 생각 깊이 목록이 Sonnet 것(3개) → Low
await click(`${C} [data-cmp-run]`); await until(`!!document.querySelector('${RUN} [data-mm-model="sonnet"]')`); await click(`${RUN} [data-mm-model="sonnet"]`);
const k4m = await (async () => { for (let i = 0; i < 25; i++) { const c = await convOf(); if (c.model === 'sonnet') return true; await sleep(200); } return false; })();
await until(`document.querySelector('${C} [data-cmp-model]')?.textContent === 'Sonnet 5.5'`);
const k4stay = await ev(`!!document.querySelector('${RUN}')`);
await until(`document.querySelectorAll('${RUN} [data-cmp-effort-row]').length === 1`); await click(`${RUN} [data-cmp-effort-row]`);
const effs = await until(`(() => { const m = document.querySelector('[data-cmp-menu="effort"]'); const t = m && [...m.querySelectorAll('[data-mm-effort]')].map((b) => b.textContent).join(','); return t === 'Low,Medium,High' && t; })()`);
await click(`[data-cmp-menu="effort"] [data-mm-effort="low"]`);
const k4e = await (async () => { for (let i = 0; i < 25; i++) { if ((await convOf()).effort === 'low') return true; await sleep(200); } return false; })();
await until(`!document.querySelector('${RUN}')`, 2000); await click(`${C} [data-cmp-run]`);
const k4v = await until(`document.querySelector('${RUN} [data-cmp-effort]')?.textContent === 'Low'`);
await click(`${C} [data-cmp-run]`); await until(`!document.querySelector('${RUN}')`);
r.K4_모델_생각깊이 = k4m && k4stay && effs === 'Low,Medium,High' && k4e && !!k4v;
if (!r.K4_모델_생각깊이) console.log({ k4m, k4stay, effs, k4e, k4v });

// K5 사용량 (C2 시안): 엔진마다 가는 막대 → 누르면(마우스를 대도) '모델별 사용량' 카드(body에 뜸) = 엔진마다 한도 목록 · 초기화 = 남은 시간 · 상태 문구 없음
// R2 (12-02) 서버 '마지막 사용량' 하나: 누르면 가진 값을 바로 그림 · 언제 값인지 = 엔진 이름 툴팁(작은 설명 글 없음) · SSE ENGINE_USAGE가 오면 열린 카드 그대로 그 자리 갱신
const UL = `[...document.querySelectorAll('[data-cmp-menu="usage"] [data-k~=cmp-ul]')].map((x) => x.textContent).join('|')`;
const k5t0 = Date.now();
await click(`${C} [data-cmp-usage]`);
const k5 = await until(`document.querySelector('[data-cmp-menu="usage"]') && ${UL}`), k5dt = Date.now() - k5t0;
await shot('composer_5_usage.png');
const k5c = await ev(`(() => { const m = document.querySelector('[data-cmp-menu="usage"]'); return { title: m.querySelector('b')?.textContent, text: m.textContent, bars: document.querySelectorAll('${C} [data-cmp-usage] [aria-hidden] > span').length }; })()`);
r.K5_사용량 = k5 === '5시간13%|이번 주57%' && k5c.title === '모델별 사용량' && /\d시간 뒤 초기화/.test(k5c.text) && /\d일 뒤 초기화/.test(k5c.text) && !k5c.text.includes('기준') && k5c.bars === 1;
if (!r.K5_사용량) console.log({ k5, k5c });
const k5tip = await ev(`document.querySelector('[data-cmp-menu="usage"] [data-cmp-usage-at]')?.dataset.cmpUsageAt`);
await fire('mmp:sse', { type: 'ENGINE_USAGE', engine: 'claude', usage: { session: { percent: 21, resetsAt: new Date(Date.now() + 3600e3).toISOString() }, weekly: { percent: 60, resetsAt: new Date(Date.now() + 86400e3).toISOString() }, at: new Date().toISOString() } });
const k5b = await until(`(() => { const t = ${UL}; return t === '5시간21%|이번 주60%' && t; })()`);
r.R2_사용량_바로_툴팁_그자리갱신 = k5dt < 1500 && k5tip === INFO.usage.at && !!k5b
  && /이번 주 .*60%/.test(await ev(`document.querySelector('${C} [data-cmp-usage]').getAttribute('aria-label')`));
if (!r.R2_사용량_바로_툴팁_그자리갱신) console.log({ k5dt, k5tip, k5b });
// C2 엔진 한도 목록 그대로 (Claude get_usage limits[]: 모델별 주간 한도) · 다른 엔진(설치된 것) = 아래 막대 + 카드에 그 엔진 몫
await fire('acora:test-engines', [{ id: 'claude', label: 'Claude Code', short: 'Claude', installed: true, models: [] }, { id: 'codex', label: 'Codex (GPT)', short: 'Codex', installed: true, models: [] }]);
await fire('acora:test-engine-info', { ...INFO, usage: { ...INFO.usage, limits: [{ kind: 'session', model: '', percent: 13, resetsAt: null }, { kind: 'weekly_all', model: '', percent: 57, resetsAt: null }, { kind: 'weekly_scoped', model: 'Fable', percent: 61, resetsAt: null }] } });
await fire('acora:test-engine-info', { engine: 'codex', ok: true, models: [], commands: [], usage: { session: { percent: 35, resetsAt: null }, weekly: { percent: 68, resetsAt: null }, at: new Date().toISOString() } });
const c2 = await until(`(() => { const t = ${UL}; return /Fable/.test(t) && /68%/.test(t) && { t, engs: [...document.querySelectorAll('[data-cmp-menu="usage"] [data-cmp-usage-engine]')].map((x) => x.dataset.cmpUsageEngine).join(','), bars: document.querySelectorAll('${C} [data-cmp-usage] [aria-hidden] > span').length, aria: document.querySelector('${C} [data-cmp-usage]').getAttribute('aria-label') }; })()`);
r.C2_엔진한도목록_다른엔진 = c2?.t === '5시간13%|이번 주 전체57%|이번 주 Fable61%|5시간35%|이번 주68%' && c2.engs === 'claude,codex' && c2.bars === 2 && /Claude 57% · Codex 68%/.test(c2.aria);
if (!r.C2_엔진한도목록_다른엔진) console.log({ c2 });
await key('Escape'); await until(`!document.querySelector('[data-cmp-menu="usage"]')`, 3000);
await fire('acora:test-engines', null); await fire('acora:test-engine-info', { engine: 'codex' });
await fire('acora:test-engine-info', INFO); // 뒤 시험은 처음 값으로

// K6 / 명령: '/' 입력 → 목록 → Enter로 '/리뷰분석 '
await ev(`(() => { const t = document.querySelector('${C} .cm-content'); t.focus(); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '/리' }, selection: { anchor: String('/리').length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
const k6l = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="slash"]'); return m && [...m.querySelectorAll('b')].map((b) => b.textContent).join(','); })()`);
await key('Enter');
const k6v = await until(`document.querySelector('${C} .cm-content').closest('[data-lmd]').cmView.state.doc.toString() === '/리뷰분석 '`);
r.K6_명령목록 = k6l === '/리뷰분석' && !!k6v;
if (!r.K6_명령목록) console.log({ k6l, v: await ev(`document.querySelector('${C} .cm-content').closest('[data-lmd]').cmView.state.doc.toString()`) });

// K7 첨부: 파일 고르기 → 칩(조각 미리보기) → 보내면 글 + 파일 조각 (11-28 S3, 글 끝 경로 아님)
const tmp = path.join(os.tmpdir(), `첨부 시험 ${Date.now()}.txt`); fs.writeFileSync(tmp, '시험 파일');
await call('DOM.enable');
const doc = await call('DOM.getDocument', { depth: -1 });
const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: `${C} input[type=file]` });
await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [tmp] });
const chipOk = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach]'); return c && !c.querySelector('[data-k~=busy]') && c.textContent.includes('첨부 시험'); })()`);
await ev(`(() => { const t = document.querySelector('${C} .cm-content'); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '이 파일 봐 줘' }, selection: { anchor: String('이 파일 봐 줘').length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
await click(`${C} [data-k~=aw-send]`);
const sent = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.text.startsWith('이 파일 봐 줘')); if (m) return m; await sleep(200); } return null; })();
const p = sent?.parts?.[0]?.path;
r.K7_첨부 = !!chipOk && sent?.text === '이 파일 봐 줘' && sent.parts?.length === 1 && sent.parts[0].type === 'file' && !!p && fs.existsSync(p) && fs.readFileSync(p, 'utf8') === '시험 파일' && !(await ev(`!!document.querySelector('${C} [data-cmp-attach]')`));
if (!r.K7_첨부) console.log({ chipOk, sent });

// U2 (v19) + 메뉴 능력 칸: 목록 = Plugins '사용 중'과 같은 원본(GET /api/plugins/inuse, 창 안 fetch 가짜) · 이 대화 엔진 줄만 · 스위치 = 목록의 toggle 그대로 set-enabled · 로그인 필요 = 경고 · 검색 · skill = 칩 → 보내면 skill 조각 · 플러그인 관리 = Plugins 화면 · Tool access = Mode 메뉴
{
  const T = (kind, id) => [{ target: 'claude', kind, id }];
  const it = (o) => ({ description: '', plugin: null, status: null, error: '', url: '', command: '', local: false, path: '', toggle: null, manage: null, remove: null, link: null, linked: [], tools: [], engines: ['claude'], enabled: true, on: true, ...o });
  const INUSE = { ok: true, engines: [{ id: 'claude', label: 'Claude', installed: true, account: { label: 'claude.ai', url: 'https://claude.ai/settings/connectors' }, error: '', checkedAt: null, checking: false }], plugins: [],
    items: [it({ key: 'opt:claude:chrome', kind: 'connector', name: 'Claude in Chrome', origin: 'option', enabled: false, on: false, toggle: T('option', 'chrome') }),
      it({ key: 'conn:claude:gmail', kind: 'connector', name: 'Gmail', origin: 'account', status: 'ok', toggle: T('connector', 'claude.ai Gmail') }),
      it({ key: 'conn:claude:slack', kind: 'connector', name: 'Slack', origin: 'account', status: 'auth', toggle: T('connector', 'claude.ai Slack'), manage: { label: 'Claude', url: 'https://claude.ai/settings/connectors' } }),
      it({ key: 'mcp:codex:docs', kind: 'connector', name: 'codex-only', origin: 'user', engines: ['codex'] }),
      it({ key: 'skill:c:/s/review', kind: 'skill', name: 'review-skill', description: '리뷰를 분석', origin: 'personal', path: 'C:/s/review' }),
      it({ key: 'skill:c:/s/off', kind: 'skill', name: 'off-skill', origin: 'plugin', enabled: false, on: false })] };
  await ev(`(() => { window.__inuse = ${JSON.stringify(INUSE)}; window.__capPosts = []; window.__capOpen = []; const f = window.fetch; window.__capFetch = f; const J = (x) => Promise.resolve(new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } }));
    window.fetch = (u, o) => { const url = String(u); if (url.startsWith('/api/plugins/inuse')) return J(window.__inuse);
      if (url === '/api/plugins/action') { const b = JSON.parse(o.body); window.__capPosts.push(b); for (const x of window.__inuse.items) if (x.toggle && x.toggle[0].id === b.targets[0].id) { x.on = b.on; x.enabled = b.on; } return J({ ok: true }); } return f(u, o); };
    window.__capWinOpen = window.open; window.open = (u) => { window.__capOpen.push(String(u)); return null; }; return true; })()`);
  await click(`${C} [data-cmp-plus]`);
  const rows = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="plus"]'); const rs = [...(m?.querySelectorAll('[data-cap-row]') || [])]; return rs.length ? { rows: rs.map((x) => [x.dataset.capRow, x.dataset.on, !!x.querySelector('[data-cap-toggle]'), !!x.querySelector('[data-cap-warn]')]), skills: [...m.querySelectorAll('[data-cap-skill]')].map((x) => x.dataset.capSkill), file: !!m.querySelector('[data-cmp-file]'), cmd: !!m.querySelector('[data-cmp-cmd]'), acct: !!m.querySelector('[data-cap-account]'), manage: !!m.querySelector('[data-cap-manage]'), tools: !!m.querySelector('[data-cap-tools]'), emoji: /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(m.textContent) } : null; })()`);
  await shot('composer_u2_plus.png');
  await click(`${C} [data-cap-toggle="opt:claude:chrome"]`);
  const flipped = await until(`document.querySelector('${C} [data-cap-row="opt:claude:chrome"]')?.dataset.on === 'true' && document.querySelector('${C} [data-cap-toggle="opt:claude:chrome"]').getAttribute('aria-checked') === 'true'`, 4000);
  await click(`${C} [data-cap-toggle="conn:claude:gmail"]`);
  const flipped2 = await until(`document.querySelector('${C} [data-cap-row="conn:claude:gmail"]')?.dataset.on === 'false'`, 4000), posts = await ev(`window.__capPosts`);
  await click(`${C} [data-cap-warn="conn:claude:slack"]`); const warnOpen = await ev(`window.__capOpen`);
  await ev(`(() => { const t = document.querySelector('${C} [data-cap-search]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(t, 'review'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const found = await until(`(() => { const m = document.querySelector('${C} [data-cmp-menu="plus"]'); return m && m.querySelectorAll('[data-cap-row]').length === 0 && m.querySelectorAll('[data-cap-skill]').length === 1; })()`, 3000);
  await click(`${C} [data-cap-skill="review-skill"]`);
  const chip = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach] [data-part="skill"]'); return !!c && c.textContent.includes('review-skill') && !document.querySelector('${C} [data-cmp-menu="plus"]'); })()`, 3000);
  await ev(`(() => { const t = document.querySelector('${C} .cm-content'); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '이걸로 해 줘' }, selection: { anchor: String('이걸로 해 줘').length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
  await click(`${C} [data-k~=aw-send]`);
  const sentU = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.text.startsWith('이걸로 해 줘')); if (m) return m; await sleep(200); } return null; })();
  const bubble = await until(`!!document.querySelector('${pane} [data-msg] [data-part="skill"], ${pane} [data-k~=aw-msg] [data-part="skill"], ${pane} [data-part="skill"]')`, 4000);
  await click(`${C} [data-cmp-plus]`); await until(`!!document.querySelector('${C} [data-cap-tools]')`, 4000); await click(`${C} [data-cap-tools]`);
  const modeMenu = await until(`!!document.querySelector('[data-cmp-menu="mode"]') && !document.querySelector('${C} [data-cmp-menu="plus"]')`, 3000);
  await click(`${C} [data-cmp-run]`); await until(`!document.querySelector('[data-cmp-menu="run"]')`, 2000); await click(`${C} [data-cmp-plus]`); await until(`!!document.querySelector('${C} [data-cap-account]')`, 4000);
  await click(`${C} [data-cap-account]`); const acctOpen = await ev(`window.__capOpen`);
  await click(`${C} [data-cmp-plus]`); await until(`!!document.querySelector('${C} [data-cap-manage]')`, 4000); await click(`${C} [data-cap-manage]`);
  const page = await until(`!!document.querySelector('[data-plugins-page]')`, 5000);
  await ev(`window.fetch = window.__capFetch; window.open = window.__capWinOpen; true`);
  await fire('mmp:open-conv', { id: conv.id }); await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${pane} [data-part="skill"]')`); // 글이 다시 실린 뒤 (다음 시험: 첫 말 뒤 엔진 고정)
  r.U2_플러스메뉴_능력 = JSON.stringify(rows?.rows) === JSON.stringify([['opt:claude:chrome', 'false', true, false], ['conn:claude:gmail', 'true', true, false], ['conn:claude:slack', 'true', true, true]]) && JSON.stringify(rows.skills) === '["review-skill"]' && rows.file && rows.cmd && rows.acct && rows.manage && rows.tools && !rows.emoji
    && !!flipped && !!flipped2 && JSON.stringify(posts) === JSON.stringify([{ action: 'set-enabled', targets: T('option', 'chrome'), on: true }, { action: 'set-enabled', targets: T('connector', 'claude.ai Gmail'), on: false }])
    && warnOpen?.[0] === 'https://claude.ai/settings/connectors' && !!found && !!chip && sentU?.parts?.length === 1 && sentU.parts[0].type === 'skill' && sentU.parts[0].name === 'review-skill' && !!bubble && !!modeMenu && acctOpen?.length === 2 && !!page;
  if (!r.U2_플러스메뉴_능력) console.log({ rows: JSON.stringify(rows), flipped, flipped2, posts: JSON.stringify(posts), warnOpen, found, chip, sentU, bubble, modeMenu, acctOpen, page });
}

// U5 (v19) 엔진 목록을 못 받음 = 모델 메뉴에 오류 한 줄 (빈 목록으로 숨기지 않음)
await fire('acora:test-engines-err', '서버에 연결하지 못했어요'); await click(`${C} [data-cmp-run]`);
const eErr = await until(`document.querySelector('${RUN} [data-cmp-engine-err]')?.textContent`, 3000);
await fire('acora:test-engines-err', ''); const eErr0 = await until(`!document.querySelector('${RUN} [data-cmp-engine-err]')`, 3000); await click(`${C} [data-cmp-run]`); await until(`!document.querySelector('${RUN}')`, 2000);
r.U5_엔진목록_오류_한줄 = eErr === '서버에 연결하지 못했어요' && !!eErr0;

// C1 ↑ 지난 말 (시안, Claude Code처럼): 빈 칸 ↑ = 이 대화에서 내가 보낸 말 최근 것부터 · ↓ = 다시 최근 쪽 · 끝을 지나면 빈 칸 · Esc = 빈 칸 · 글이 있으면 ↑ 안 가로챔
{
  const v = () => ev(`document.querySelector('${C} .cm-content').closest('[data-lmd]').cmView.state.doc.toString()`), br = () => ev(`document.querySelector('${C}').hasAttribute('data-browsing')`);
  await ev(`document.querySelector('${C} .cm-content').focus(), true`);
  await key('ArrowUp'); const h1 = await until(`document.querySelector('${C} .cm-content').closest('[data-lmd]').cmView.state.doc.toString() === '이걸로 해 줘' && document.querySelector('${C}').hasAttribute('data-browsing')`, 2000);
  await key('ArrowUp'); const h2 = await until(`document.querySelector('${C} .cm-content').closest('[data-lmd]').cmView.state.doc.toString() === '이 파일 봐 줘'`, 2000);
  await key('ArrowUp'); const h2b = (await v()) === '이 파일 봐 줘'; // 가장 오래된 말에서 멈춤
  await key('ArrowDown'); const h3 = (await v()) === '이걸로 해 줘';
  await key('ArrowDown'); const h4 = (await v()) === '' && !(await br());
  await key('ArrowUp'); await key('Escape'); const h5 = (await v()) === '' && !(await br());
  await call('Input.insertText', { text: '쓰는 중' }); await key('ArrowUp'); const h6 = (await v()) === '쓰는 중' && !(await br());
  await ev(`(() => { const t = document.querySelector('${C} .cm-content'); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '' }, selection: { anchor: String('').length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
  r.C1_위화살표_지난말 = !!h1 && !!h2 && h2b && h3 && h4 && h5 && h6;
  if (!r.C1_위화살표_지난말) console.log({ h1, h2, h2b, h3, h4, h5, h6 });
}

// C3 글 칸 = CodeMirror (LiveMd): 한글 조합 중 Enter는 안 보냄 (isComposing·keyCode 229 키 · 진짜 조합 Input.imeSetComposition) → 조합이 끝난 글 그대로 · Shift+Enter = 줄바꿈 · 칸 안 주소 = 칩
{
  const T = `${C} .cm-content`, val = () => ev(`document.querySelector('${T}').closest('[data-lmd]').cmView.state.doc.toString()`);
  const humans = async () => ((await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`)).messages || []).filter((m) => m.authorType === 'human').length;
  const n0 = await humans();
  await ev(`(() => { const t = document.querySelector('${T}'); t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true })); return true; })()`);
  await call('Input.insertText', { text: '조합' });
  await ev(`document.querySelector('${T}').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true })), true`);
  await call('Input.imeSetComposition', { text: '즈', selectionStart: 1, selectionEnd: 1 }); await sleep(80);
  await call('Input.imeSetComposition', { text: '중', selectionStart: 1, selectionEnd: 1 }); await sleep(80);
  await key('Enter'); await sleep(80);
  await call('Input.insertText', { text: '중' }); await sleep(300);
  const i1 = await val();
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', modifiers: 8 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', modifiers: 8 });
  await call('Input.insertText', { text: 'naver.com 보기' }); await sleep(300);
  const i2 = await val(), chip = await until(`document.querySelector('${C} [data-lmd] [data-addr-chip="url"]')?.textContent === 'naver.com'`, 2000);
  await sleep(500); const n1 = await humans();
  await ev(`((w) => (w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: '' } }), true))(document.querySelector('${T}').closest('[data-lmd]').cmView)`);
  r.C3_글칸_조합중Enter_줄바꿈_칩 = i1 === '조합중' && i2 === '조합중\nnaver.com 보기' && !!chip && n1 === n0;
  if (!r.C3_글칸_조합중Enter_줄바꿈_칩) console.log({ i1, i2, chip, n0, n1 });
}

// K8 (P4)
const ENGS = [{ id: 'claude', label: 'Claude Code', installed: true, models: [{ id: 'default', label: 'Default', desc: '', efforts: ['low', 'medium', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }, { id: 'haiku', label: 'Haiku 5.5', desc: '', efforts: [] }] },
  { id: 'codex', label: 'Codex', installed: true, models: [{ id: 'gpt-x', label: 'GPT X', desc: '', efforts: ['low', 'high'] }] }];
await fire('acora:test-engines', ENGS);
await click(`${C} [data-cmp-run]`);
const k8a = await until(`(() => { const m = document.querySelector('${RUN}'); const e = m && [...m.querySelectorAll('[data-mm-model]')]; return e?.some((b) => b.dataset.mmEngine === 'codex') && { list: e.map((b) => b.dataset.mmEngine + ':' + b.dataset.mmModel + (b.getAttribute('aria-checked') === 'true' ? '*' : '')).join(','), head: [...m.querySelectorAll('[data-k~=mm-h]')].map((x) => x.textContent).join() }; })()`);
await click(`${C} [data-cmp-run]`); await until(`!document.querySelector('${RUN}')`);
const conv2 = (await api('POST', '/api/convs', { as: ME })).conv, pane2 = `[data-pane="conv:${conv2.id}"]`, C2 = `${pane2} [data-composer]`;
await fire('mmp:open-conv', { id: conv2.id });
await until(`document.querySelector('${pane2}')?.style.display === 'flex'`);
await until(`!!document.querySelector('${C2} [data-cmp-run]')`);
await click(`${C2} [data-cmp-run]`);
const k8b = await until(`(() => { const m = document.querySelector('${RUN}'); const e = m && [...m.querySelectorAll('[data-mm-model]')]; return e && e.length && { engs: [...new Set(e.map((b) => b.dataset.mmEngine))].join(',') }; })()`);
await shot('composer_8_engine.png');
await click(`${C2} [data-cmp-run]`); await until(`!document.querySelector('${RUN}')`);
// 설정 'AI 엔진'의 엔진 줄 (v19 B1: 기본 모델 줄을 엔진 줄로 합침, 줄 = 바탕화면 앱 다리 흉내): Claude 줄의 모델 Sonnet · 깊이 Medium → 서버 저장(aiOrder의 그 엔진 줄) → 새 대화 기본(aiBase)
await ev(`window.__eng = { st: [{ id: 'claude', label: 'Claude Code', mark: 'C', installed: true, ready: true, loggedIn: true }] }; window.acoraDesktop = { engines: { status: async () => window.__eng.st, recheck: async () => window.__eng.st, install: async () => null, login: async () => false, saveKey: async () => ({ ok: true }), clearKey: async () => ({ ok: true }), openDocs: () => {}, onInstall: () => {} } }; true`);
await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]')); // 왼쪽 아래 '나' → 계정 메뉴 → 설정 (12-14 W9)
await until(`!!document.querySelector('[data-set-cat="ai"]')`); await click('[data-set-cat="ai"]');
await until(`!!document.querySelector('[data-settings] [data-engine="claude"] .eng-slot [data-ai-model]')`);
const pickSel = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const D8 = '[data-settings] [data-engine="claude"] .eng-slot', row8 = (d) => (d.aiOrder || []).find((x) => x.engine === 'claude') || {};
const opts8 = await ev(`[...document.querySelectorAll('${D8} [data-ai-model] option')].map((o) => o.value).join(',')`);
await pickSel(`${D8} [data-ai-model]`, 'sonnet');
await (async () => { for (let i = 0; i < 25; i++) { if (row8(await api('GET', '/api/settings/ai')).model === 'sonnet') return; await sleep(200); } })(); // 모델이 저장된 뒤 깊이 (화면 값 = 서버가 돌려준 값)
await until(`document.querySelector('${D8} [data-ai-model]')?.value === 'sonnet' && !!document.querySelector('${D8} [data-ai-effort]')`);
await pickSel(`${D8} [data-ai-effort]`, 'medium');
const got8 = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', '/api/settings/ai'); if (row8(d).model === 'sonnet' && row8(d).effort === 'medium') return d; await sleep(200); } return null; })();
const appAiEff = await ev(`!!document.querySelector('[data-settings] [data-ai-settings], [data-settings] [data-set-row="model"], [data-settings] .eng-slot [data-ai-engine]')`); // 따로 있는 기본 모델·앱 AI 줄 없음 · 엔진 줄에는 엔진 고르기 칸 없음
await ev(`delete window.acoraDesktop; true`);
await shot('composer_8_settings.png');
const base8 = (await api('GET', `/api/convs/${conv2.id}/messages?as=${encodeURIComponent(ME)}`)).conv?.aiBase;
r.K8_엔진_기본모델 = !!k8a?.list?.startsWith('claude:') && k8a.list.endsWith(',codex:gpt-x') && k8a.list.includes('*') && k8a.head === 'Claude Code,Codex' /* 엔진이 둘 이상 = 엔진마다 머리말 (시안) */ && k8b?.engs === 'claude,codex' && opts8 === ',sonnet,haiku' && !!got8 && !appAiEff && base8?.model === 'sonnet' && base8.effort === 'medium';
if (!r.K8_엔진_기본모델) console.log({ k8a, k8b, opts8, got8, appAiEff, base8 });
// 설정 반복 상한 (12-01 F): 기본 10 · 툴팁 · 3으로 바꾸면 서버 저장 · 왼쪽 아래 상자에 메뉴·⋮ 없음
await click('[data-set-cat="wf"]');
const lm0 = await until(`(() => { const e = document.querySelector('[data-settings] [data-loop-max]'); const k = e?.closest('[data-set-row]')?.querySelector('[data-k~=st-k]'); return e && e.value === '10' && { v: e.value, tip: k.title, sec: k.textContent }; })()`);
await ev(`(() => { const e = document.querySelector('[data-settings] [data-loop-max]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '3'); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const lm1 = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', '/api/settings/plan'); if (d.loopMax === 3) return d.loopMax; await sleep(200); } return null; })();
const me8 = await ev(`(() => { const b = document.querySelector('[data-k~=aw-side-foot] [data-k~=aw-me]'); return { menu: !!document.querySelector('.aw-me-menu'), svgs: [...b.querySelectorAll('svg')].filter((x) => !x.closest('[data-perm-auto]')).length, on: b.getAttribute('aria-expanded') === 'true' && !b.matches('[data-k~=on]') }; })()`); // v9 L: 설정 = 보이는 것만 바꿈 → aria-expanded, 켜짐 색 없음
r.K8b_반복상한_설정 = lm0?.sec === '반복 상한' && /반복이 이 횟수를 넘으면 멈춤/.test(lm0.tip) && lm1 === 3 && !me8.menu && me8.svgs === 0 /* 12-14 W9 시안: 톱니 없음 ('나' = 계정 메뉴) */ && me8.on;
if (!r.K8b_반복상한_설정) console.log({ lm0, lm1, me8 });

// S1 시작 입력칸
await call('Emulation.setFocusEmulationEnabled', { enabled: true });
const setTa = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; t.focus(); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: String(${JSON.stringify(v)}).length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
const convsNow = async () => (await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || [];
await fire('acora:test-engines', [ENGS[0]]);
await click('[data-k~=aw-tab][data-k~=on]'); // 설정 화면 닫기
await click('[data-newtab]');
const SP = await until(`(() => { const k = document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab || ''; return k.startsWith('blank:') && document.querySelector('[data-pane="' + k + '"] [data-start]') ? '[data-pane="' + k + '"]' : null; })()`);
const SC = `${SP} [data-start] [data-composer]`;
const fold = () => ev(`(() => { const c = document.querySelector('${SC}'); if (!c) return null; const b = c.querySelector('[data-k~=cmp-bar]'); return { open: c.dataset.cmpOpen, bar: getComputedStyle(b).visibility !== 'hidden', top: Math.round(c.querySelector('[data-k~=cmp-box]').getBoundingClientRect().top), ta: c.querySelector('.cm-content')?.closest('[data-lmd]').cmView.state.doc.toString(), send: !!c.querySelector('[data-k~=aw-send]') }; })()`);
const s1 = await ev(`(() => { const s = document.querySelector('${SP} [data-start]'); const w = s?.querySelector('[data-start-welcome]'); return s && { w: w?.textContent, wAbove: !!w && w.getBoundingClientRect().bottom <= s.querySelector('h1').getBoundingClientRect().top, h: s.querySelector('h1')?.textContent, ph: s.querySelector('.cm-content')?.getAttribute('aria-placeholder'), btns: [...s.querySelectorAll('[data-k~=aw-start-acts] button')].map((b) => b.textContent).join('|'), small: s.querySelectorAll('small, p').length }; })()`);
const f0 = await fold();
await shot('start_1_fold.png');
r.S1_새탭_시작화면 = s1?.w === 'Acora에 오신 것을 환영합니다' && s1.wAbove && s1.h === '무엇을 맡길까요' && s1.ph === '무엇이든 맡기세요' && s1.btns === '에이전트 만들기|커뮤니티' && s1.small === 0 && f0?.open === '0' && f0.bar === false && f0.send;
if (!r.S1_새탭_시작화면) console.log({ SP, s1, f0 });
// T2 (12-02) 첫 화면 workflow 상자 = 대화 안 workflow 상자 (같은 창 크기, 넓이는 Composer 규칙 하나 · 감싼 틀은 넓이를 정하지 않음)
await ev(`document.querySelector('${SC} .cm-content').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await click(`${SC} [data-mode-toggle]`); await until(`!!document.querySelector('${SC} [data-cmp-canvas] [data-plan-editor]')`); await sleep(300);
const sPlan = await widths(SC);
await shot('start_t2_workflow.png');
await click(`${SC} [data-mode-toggle]`); await until(`!!document.querySelector('${SC} .cm-content')`);
await ev(`document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`);
r.T2_첫화면_workflow_넓이_같음 = sPlan.box === wPlan.box && sPlan.xs.length >= 3 && sPlan.cv?.w === wPlan.cv.w && sPlan.cv.bottom;
console.log('T2 재기', { 대화안: { box: wPlan.box, boxH: wPlan.boxH }, 첫화면: { box: sPlan.box, boxH: sPlan.boxH } });
// 누르면 펼침 → 글 쓰고 → 글이 있으면 안 접힘(P4) · 비우고 초점이 나가면(다른 곳으로 초점·바깥 누름) 접힘
await setTa(`${SC} .cm-content`, '경쟁사 소식 정리해 줘');
const f1 = await until(`(() => { const c = document.querySelector('${SC}'); return c?.dataset.cmpOpen === '1' && getComputedStyle(c.querySelector('[data-k~=cmp-bar]')).visibility !== 'hidden' && !!c.querySelector('[data-cmp-run]') && !!c.querySelector('[data-cmp-model]') && !!c.querySelector('[data-mode-toggle]'); })()`);
await shot('start_2_open.png');
const openTop = await ev(`Math.round(document.querySelector('${SC} [data-k~=cmp-box]').getBoundingClientRect().top)`); // 펼쳐도 입력칸 자리 그대로 (아래로만 펼침, 12-01)
// P4 (12-14 S1, 시안 Composer): 쓰던 글이 있으면 초점이 나가도·바깥을 눌러도 안 접힘 (글이 가려지지 않게) · 비면 접힘
await ev(`document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]').focus(), true`); await sleep(500);
const p4a = await fold();
await ev(`document.querySelector('${SP} [data-start] h1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`); await sleep(400);
const p4b = await fold();
r.P4_글있으면_안접힘 = p4a?.open === '1' && p4a.bar && p4a.ta === '경쟁사 소식 정리해 줘' && p4b?.open === '1';
if (!r.P4_글있으면_안접힘) console.log({ p4a, p4b });
await setTa(`${SC} .cm-content`, '');
await ev(`document.querySelector('[data-k~=aw-side] [data-k~=aw-newbtn]').focus(), true`);
const f2 = await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`) && await fold();
await ev(`document.querySelector('${SC} .cm-content').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await ev(`document.querySelector('${SP} [data-start] h1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), true`);
const f3 = await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '0'`);
r.S1_펼침_접힘 = !!f1 && openTop === f0?.top && f2?.top === f0?.top && f2?.bar === false && f2.ta === '' && !!f3;
if (!r.S1_펼침_접힘) console.log({ f1, f2, f3, openTop, f0top: f0?.top, now: await fold() });
await setTa(`${SC} .cm-content`, '경쟁사 소식 정리해 줘');
// Mode Plan · 모델 Default(앱 기본 = K8에서 Sonnet)를 고르고 보내면: 그 값으로 새 대화(기본 비서) + 첫 글 + 그 탭이 대화로
const before = new Set((await convsNow()).map((c) => c.id));
await ev(`document.querySelector('${SC} .cm-content').focus(), true`); await until(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`);
await openMode(SC); await click(`${MODE} [data-mode-pick="plan"]`); await until(`!document.querySelector('${RUN}')`, 2000);
const sOpen = await ev(`document.querySelector('${SC}')?.dataset.cmpOpen === '1'`); // 메뉴(body에 뜸)를 쓰는 동안 접히지 않음
await openMode(SC);
const sm = await until(`document.querySelector('${RUN} [data-cmp-mode-v]')?.textContent === 'Plan' && document.querySelector('${MODE} [aria-checked="true"]')?.dataset.modePick === 'plan'`);
await click(`${RUN} [data-mm-model="default"]`);
const smo = await until(`document.querySelector('${SC} [data-cmp-model]')?.textContent === 'Opus 5.5'`);
await click(`${SC} [data-cmp-run]`); await until(`!document.querySelector('${RUN}')`, 2000);
const none = (await convsNow()).every((c) => before.has(c.id)); // 고르기만 해서는 대화가 안 생김
await ev(`document.querySelector('${SC} .cm-content').focus(), true`); await key('Enter');
const made = await (async () => { for (let i = 0; i < 40; i++) { const c = (await convsNow()).find((x) => !before.has(x.id)); if (c) return c; await sleep(200); } return null; })();
const madeTab = made && await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${made.id}' && !document.querySelector('[data-tab^="blank:"]')`);
const madeMsg = made && await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${made.id}/messages?as=${encodeURIComponent(ME)}`); if ((d.messages || []).some((m) => m.authorType === 'human' && m.text === '경쟁사 소식 정리해 줘')) return d.conv; await sleep(200); } return null; })();
r.S1_고른값으로_새대화 = sOpen && !!sm && !!smo && none && !!made && made.projectId === null && !!madeTab && madeMsg?.permMode === 'plan' && madeMsg.model === 'default';
if (!r.S1_고른값으로_새대화) console.log({ sOpen, sm, smo, none, made, madeTab, madeMsg });
// agent 페이지: 같은 부품(접힘) · 보내면 그 agent의 새 대화
const ag = (await api('POST', '/api/agents', { as: ME, name: '시작시험', role: '', visibility: 'public' })).agent;
await fire('mmp:open-project', { id: ag.id });
const AP = `[data-pane="project:${ag.id}"] [data-k~=pp-new] [data-composer]`;
const a0 = await until(`(() => { const c = document.querySelector('${AP}'); return c && c.dataset.cmpOpen === '0' && getComputedStyle(c.querySelector('[data-k~=cmp-bar]')).visibility === 'hidden' && !document.querySelector('[data-pane="project:${ag.id}"] [data-k~=pp-new] [data-k~=aw-btn]'); })()`);
await setTa(`${AP} .cm-content`, '부산도 같이 브리핑해 줘');
const a1 = await until(`document.querySelector('${AP}')?.dataset.cmpOpen === '1' && !!document.querySelector('${AP} [data-cmp-run]')`);
await shot('start_3_agent.png');
// R8 (12-02) agent 화면 시작 입력칸도 넓이 = Composer 규칙 하나: 글 = 대화 안 글 넓이 · workflow 켜면 대화 안 workflow 넓이 (페이지 열이 정하지 않음)
const aText = await widths(AP);
await click(`${AP} [data-mode-toggle]`); await until(`!!document.querySelector('[data-pane="project:${ag.id}"] [data-plan-editor]')`); await sleep(300);
const aPlan = await widths(AP);
await shot('start_r8_agent_workflow.png');
await click(`${AP} [data-mode-toggle]`); await until(`!!document.querySelector('${AP} .cm-content')`);
await ev(`document.querySelector('${AP} .cm-content').focus(), true`); await until(`document.querySelector('${AP}')?.dataset.cmpOpen === '1'`);
// 12-14 T7 시안 v3 (v9 P 대신): agent 페이지 첫 입력칸 = 가운데 760 → 글·workflow 같은 넓이, 대화 안 글 넓이 이하
r.R8_agent화면_넓이_같음 = Math.abs(aText.box - aPlan.box) <= 16 /* workflow 상자가 길어 페이지 스크롤 막대가 생기면 그만큼 */ && aText.xs[0] === aPlan.xs[0] && aText.box <= 760;
if (!r.R8_agent화면_넓이_같음) console.log('R8 재기', { aText, aPlan, wText, wPlan });
await click(`${AP} [data-cmp-plus]`);
const g6c = await menuAt(AP, 'plus');
await shot('composer_g2_menu_down.png');
await click(`${AP} [data-cmp-plus]`);
r.G2_목록_아래로 = g6c?.side === 'down' && g6c.top >= g6c.barBottom && g6c.bottom <= g6c.ih;
if (!r.G2_목록_아래로) console.log({ g6c });
await key('Enter');
const amade = await (async () => { for (let i = 0; i < 40; i++) { const c = (await convsNow()).find((x) => x.projectId === ag.id); if (c) return c; await sleep(200); } return null; })();
const atab = amade && await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${amade.id}'`);
r.S1_agent페이지_같은부품 = !!a0 && !!a1 && !!amade && !!atab;
if (!r.S1_agent페이지_같은부품) console.log({ a0, a1, amade, atab });
// A1 입력칸 Ctrl+V: 복사한 조각 글(partToClip)이면 글 대신 칩 · 보통 글은 그대로 붙여넣기 (가로채지 않음) · 보내면 조각으로
const { partToClip } = await import('../shared/parts.mjs');
const WF = { type: 'workflow', title: '붙여넣기 시험', plan: { nodes: [{ id: 'a', kind: 'step', name: '하나', items: [{ type: 'query', text: '자료 모으기' }] }], edges: [] } };
const pasteTo = (sel, text) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); el.dispatchEvent(e); return { value: el.closest('[data-lmd]').cmView.state.doc.toString() }; })()`); // 글 칸 = CodeMirror: 붙여넣기는 늘 칸이 직접 넣음 (defaultPrevented로는 못 가림) → 글로 봄
const CA = `[data-pane="conv:${amade?.id}"] [data-composer]`;
await until(`!!document.querySelector('${CA} .cm-content')`);
const v1 = await pasteTo(`${CA} .cm-content`, partToClip(WF));
const vchip = await until(`(() => { const c = document.querySelector('${CA} [data-cmp-attach] [data-part="workflow"]'); return c && c.textContent.includes('붙여넣기 시험'); })()`);
const v2 = await pasteTo(`${CA} .cm-content`, '그냥 글 {"acora":"x"}');
await click(`${CA} [data-k~=aw-send]`);
const vsent = amade && await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${amade.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.parts?.[0]?.type === 'workflow'); if (m) return m; await sleep(200); } return null; })();
r.A1_입력칸_붙여넣기_칩 = v1?.value === '' && !!vchip && v2?.value === '그냥 글 {"acora":"x"}' && vsent?.text === '그냥 글 {"acora":"x"}' && vsent.parts[0].title === '붙여넣기 시험';
if (!r.A1_입력칸_붙여넣기_칩) console.log({ v1, vchip, v2, vsent });
// M (v9) 긴 글 붙여넣기 = 인용 조각 '붙여넣은 글' (claude.ai 실측: 4096자부터) · 4095자 = 보통 붙여넣기 · 칩 누르면 글 전체 · Esc 닫힘
const { PASTE_ATTACH } = await import('../shared/parts.mjs');
const m1 = await pasteTo(`${CA} .cm-content`, 'ㄱ'.repeat(PASTE_ATTACH - 1));
const m2 = await pasteTo(`${CA} .cm-content`, 'ㄴ'.repeat(PASTE_ATTACH));
const mchip = await until(`(() => { const c = document.querySelector('${CA} [data-cmp-attach] [data-part="quote"]'); return c && c.textContent.includes('붙여넣은 글'); })()`);
await click(`${CA} [data-cmp-attach] [data-part="quote"] [data-k~=part-qt]`);
const mview = await until(`document.querySelector('[data-part-view]')?.textContent.length === ${PASTE_ATTACH}`, 2000);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), true`);
const mshut = await until(`!document.querySelector('[data-part-view]')`, 2000);
await click(`${CA} [data-cmp-attach] [data-part="quote"] [data-part-remove]`);
await setTa(`${CA} .cm-content`, ''); // 4095자 = 글 칸에 그대로 들어감 → 비움
r.M_긴글_붙여넣기_인용 = m1?.value === 'ㄱ'.repeat(PASTE_ATTACH - 1) && m2?.value === m1.value && !!mchip && !!mview && !!mshut;
if (!r.M_긴글_붙여넣기_인용) console.log({ m1, m2, mchip, mview, mshut });
// J (v9 → v19 A7) 입력 중인 글 = 서버에 임시 저장: 다시 열어도 남음 · 보내면 지워짐 · 열쇠 = 대화 id
await ev(`document.querySelector('${CA} .cm-content').focus(), true`);
await call('Input.insertText', { text: '쓰다 만 글' });
await sleep(700);
const draftOf = async (k) => (await api('GET', `/api/drafts/${encodeURIComponent(k)}?as=${encodeURIComponent(ME)}`)).draft;
await go(`${BASE}/?mode=agent`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(amade?.id)} } })), true`);
const j1 = await until(`document.querySelector('${CA} .cm-content')?.closest('[data-lmd]').cmView.state.doc.toString() === '쓰다 만 글'`);
const jkey = (await draftOf(amade?.id))?.text === '쓰다 만 글';
await click(`${CA} [data-k~=aw-send]`);
const j2 = await until(`document.querySelector('${CA} .cm-content')?.closest('[data-lmd]').cmView.state.doc.toString() === ''`), j3 = await (async () => { for (let i = 0; i < 15; i++) { if (!(await draftOf(amade?.id))) return true; await sleep(200); } return false; })();
r.J_입력글_저장 = !!j1 && jkey && !!j2 && j3;
// A7 (v19) 첨부 = 원본 경로: 경로 있는 파일(바탕화면 다리 pathOfDropped) = 올리지 않고 그 경로 조각 · 한 번에 11개 = 11개 · 21개 = 20개 + 안내 · 보낸 조각 경로 = 원본
const adir = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-원본-')), afiles = Array.from({ length: 21 }, (_, i) => path.join(adir, `원본 ${i}.txt`)); for (const f of afiles) fs.writeFileSync(f, '원본');
await ev(`(window.__paths = ${JSON.stringify(Object.fromEntries(afiles.map((f) => [path.basename(f), f])))}, window.acoraDesktop = { ...(window.acoraDesktop || {}), pathOfDropped: (f) => window.__paths[f.name] || '' }, true)`);
const pasteFiles = (sel, names) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.focus(); const dt = new DataTransfer(); for (const n of ${JSON.stringify(names)}) dt.items.add(new File(['x'], n, { type: n.endsWith('.png') ? 'image/png' : 'text/plain' })); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; })()`);
const chips = (sel) => ev(`document.querySelectorAll('${sel} [data-cmp-attach] [data-part]').length`);
await pasteFiles(`${CA} .cm-content`, afiles.slice(0, 11).map((f) => path.basename(f)));
const n11 = await until(`document.querySelectorAll('${CA} [data-cmp-attach] [data-part]').length === 11`, 4000);
await sleep(700); await click(`${CA} [data-k~=aw-send]`);
const sent11 = await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${amade.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human' && x.parts?.length === 11); if (m) return m; await sleep(200); } return null; })();
const gone11 = await until(`!document.querySelector('${CA} [data-cmp-attach] [data-part]')`, 4000);
await pasteFiles(`${CA} .cm-content`, afiles.map((f) => path.basename(f)));
const n20 = await until(`document.querySelectorAll('${CA} [data-cmp-attach] [data-part]').length === 20`, 4000), note21 = await ev(`document.querySelector('[data-k~=aw-toast]')?.textContent || ''`);
for (let i = 0; i < 20; i++) await click(`${CA} [data-cmp-attach] [data-part] [data-part-remove]`);
r.A7_원본경로_11개_21개안내 = !!n11 && sent11?.parts.every((x, i) => x.path === afiles[i] && x.type === 'file') && !!gone11 && !!n20 && /20/.test(note21) && (await chips(CA)) === 0;
if (!r.A7_원본경로_11개_21개안내) console.log({ n11, sent11: sent11?.parts?.map((x) => x.path), gone11, n20, note21, left: await chips(CA) });
if (!r.J_입력글_저장) console.log({ j1, jkey, j2 });
// 탭이 하나도 없으면 같은 시작 화면 · [Workflows 둘러보기] = Workflows 화면
await ev(`localStorage.removeItem('acora.tabs.v2'), true`); await go(`${BASE}/?mode=agent`);
const e0 = await until(`!document.querySelector('[data-k~=aw-tab]') && document.querySelector('[data-k~=aw-main] > [data-start] h1')?.textContent === '무엇을 맡길까요' && document.querySelector('[data-k~=aw-main] > [data-start] [data-composer]')?.dataset.cmpOpen === '0'`);
await click('[data-k~=aw-main] > [data-start] [data-start-workflows]');
const e1 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:workflows'`);
r.S1_첫화면_Workflows = !!e0 && !!e1;
if (!r.S1_첫화면_Workflows) console.log({ e0, e1 });
// A7 (v19) 시작 입력칸: 붙인 것이 다른 화면에 갔다 와도 남음 (서버 임시 저장 'start') · 경로 없는 캡처 = 임시 저장 파일 칸 → 보내면 그 대화 attachments로 옮김 · 사진 칩 = 원본 경로 미리보기 (사본 없음)
const SC7 = '[data-k~=aw-main] > [data-start] [data-composer]';
const png1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), shot7 = path.join(adir, '그림.png'); fs.writeFileSync(shot7, png1);
const stub7 = `(window.__paths = ${JSON.stringify({ '그림.png': shot7 })}, window.acoraDesktop = { ...(window.acoraDesktop || {}), pathOfDropped: (f) => window.__paths[f.name] || '' }, true)`;
await ev(`localStorage.removeItem('acora.tabs.v2'), true`); await go(`${BASE}/?mode=agent`); await ev(stub7);
await pasteFiles(`${SC7} .cm-content`, ['그림.png', '캡처.txt']); // 그림 = 경로 있음 · 캡처 = 경로 없음
const s7 = await until(`(() => { const c = document.querySelector('${SC7} [data-cmp-attach]'); return c && !c.querySelector('[data-k~=busy]') && c.querySelectorAll('[data-part]').length === 2; })()`, 5000);
const thumb7 = await until(`(() => { const i = document.querySelector('${SC7} [data-cmp-attach] img[data-k~=part-img]'); return !!i && i.naturalWidth === 1 && i.getAttribute('src').startsWith('/api/parts/file?'); })()`, 5000);
const sd7 = await draftOf('start'), capA = sd7?.parts?.find((x) => x.name === '캡처.txt')?.path || '';
await go(`${BASE}/?mode=agent`); await ev(stub7);
const back7 = await until(`document.querySelectorAll('${SC7} [data-cmp-attach] [data-part]').length === 2`, 5000);
const before7 = new Set((await convsNow()).map((x) => x.id));
await ev(`(() => { const t = document.querySelector('${SC7} .cm-content'); t.focus(); return true; })()`); await call('Input.insertText', { text: '붙인 것 봐 줘' }); await sleep(700);
await click(`${SC7} [data-k~=aw-send]`);
const made7 = await (async () => { for (let i = 0; i < 40; i++) { const c = (await convsNow()).find((x) => !before7.has(x.id)); if (c) return c; await sleep(200); } return null; })();
const m7 = made7 && await (async () => { for (let i = 0; i < 25; i++) { const d = await api('GET', `/api/convs/${made7.id}/messages?as=${encodeURIComponent(ME)}`); const m = (d.messages || []).find((x) => x.authorType === 'human'); if (m) return m; await sleep(200); } return null; })();
const p7 = m7?.parts || [], cap7 = p7.find((x) => x.name === '캡처.txt')?.path || '';
r.A7_시작입력칸_첨부_남음_캡처_옮김 = !!s7 && !!thumb7 && sd7?.parts?.length === 2 && /[\\/]drafts[\\/]start[\\/]/.test(capA) && !!back7 && p7.length === 2 && p7.find((x) => x.type === 'image')?.path === shot7 && !p7.some((x) => x.media)
  && cap7.includes(path.join('.acora', made7.id, 'attachments')) && fs.existsSync(cap7) && !fs.existsSync(capA) && !(await draftOf('start'));
if (!r.A7_시작입력칸_첨부_남음_캡처_옮김) console.log({ s7, thumb7, sd7, back7, made7: made7?.id, p7, capA, cap7 });

{
// A2 (v19) 받기 전 실패 = 대화가 안 생기고 시작 입력칸에 글·첨부가 그대로: 8001자 글 · 첨부 파일이 없어짐(400)
await ev(`localStorage.removeItem('acora.tabs.v2'), true`); await go(`${BASE}/?mode=agent`); await ev(stub7);
const cnt = async () => (await convsNow()).length, c0 = await cnt();
const setVal = (v) => ev(`(() => { const t = document.querySelector('${SC7} .cm-content'); t.focus(); ((w) => w.dispatch({ changes: { from: 0, to: w.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: String(${JSON.stringify(v)}).length } }))(t.closest('[data-lmd]').cmView); return true; })()`);
await setVal('가'.repeat(8001)); await click(`${SC7} [data-k~=aw-send]`);
const long1 = await until(`document.querySelector('${SC7} .cm-content')?.closest('[data-lmd]').cmView.state.doc.toString().length === 8001 && !!document.querySelector('[data-k~=aw-toast]')`, 4000);
await setVal('없어진 파일'); await pasteFiles(`${SC7} .cm-content`, ['그림.png']);
const chip1 = await until(`document.querySelectorAll('${SC7} [data-cmp-attach] [data-part]').length === 1`, 4000);
await sleep(700); fs.rmSync(shot7); await click(`${SC7} [data-k~=aw-send]`);
const kept = await until(`document.querySelector('${SC7} .cm-content')?.closest('[data-lmd]').cmView.state.doc.toString() === '없어진 파일' && document.querySelectorAll('${SC7} [data-cmp-attach] [data-part]').length === 1 && (document.querySelector('[data-k~=aw-toast]')?.textContent || '').includes('그림.png')`, 5000);
r.A2_받기전실패_글_첨부_남음 = !!long1 && !!chip1 && !!kept && (await cnt()) === c0;
if (!r.A2_받기전실패_글_첨부_남음) console.log({ long1, chip1, kept, c0, c1: await cnt(), toast: await ev(`document.querySelector('[data-k~=aw-toast]')?.textContent`), val: await ev(`document.querySelector('${SC7} .cm-content')?.closest('[data-lmd]').cmView.state.doc.toString().length`) });
await ev(`document.querySelector('${SC7} [data-cmp-attach] [data-part] [data-part-remove]')?.click(), true`); await setVal(''); await sleep(600);
}

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
