// Automation 화면 시험 (A3, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버(ACORA_TEST_HOOKS=1) + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs automation_ui
// U1 agent 페이지 Automation 줄 → Automation 탭: 위 띠(이름·언제·스위치·지금 실행, '← agent' 버튼 없음 12-01 C) + 캔버스에 workflow 전체 · U2 오른쪽 = 그 Automation 전용 대화 (고정)
// U3 사람이 고침 → [저장] → 서버에 저장 · U4 [되돌리기] = 저장된 것으로 · U5 스위치 · U6 제안 카드는 캔버스를 안 바꿈 → [적용] 뒤 캔버스 = 저장된 workflow
// U7 저장 안 한 초안은 다시 열어도 남음 · 탭 복원 · U8 맨 위 ← = agent 페이지 · U9 지금 실행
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
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }; // 사람 전용 API (적용·저장)
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
// 노드 글 칸에 쓰기 (React onChange = input 이벤트)
const type = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; t.focus(); Object.getOwnPropertyDescriptor(t.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent + Automation (제안 → 적용, 진짜와 같은 길)
const ag = (await api('POST', '/api/agents', { as: ME, name: '자동' + Date.now().toString(36).slice(-5), role: '시험' })).agent;
const c0 = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv;
const step = (id, name, text) => ({ id, kind: 'step', name, items: [{ type: 'query', text }] });
const plan0 = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '07:00' } }, step('a', '날씨 조사', '서울 오늘 기온'), step('b', '브리핑 쓰기', '옷차림 한 줄')], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] };
const p0 = await api('POST', '/api/proposals/_test', { as: ME, convId: c0.id, kind: 'automation_create', args: { title: '아침 날씨 브리핑', agentId: ag.id, plan: plan0 }, title: '만들기', lines: [] });
await api('POST', `/api/proposals/${p0.id}/apply`, { as: ME });
const getAu = async () => ((await api('GET', `/api/automations?${Q}&agent=${ag.id}`)).automations || [])[0];
const au = await getAu();
if (!au) { console.log('Automation 준비 실패', p0); process.exit(1); }
const textOf = (a, id) => a?.plan?.nodes.find((x) => x.id === id)?.items[0].text;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side [data-project="${ag.id}"]')`);
await click(`.aw-side [data-project="${ag.id}"]`);
const pp = `[data-pane="project:${ag.id}"]`, pane = `[data-pane="auto:${au.id}"]`, ED = `${pane} [data-plan-editor]`, SAVE = `${pane} [data-auto-save]`;
const nodeText = (id) => `document.querySelector('${ED} [data-plan-node="${id}"] [data-plan-text]')?.value`;

// U1 줄 → Automation 탭
await until(`!!document.querySelector('${pp} [data-auto="${au.id}"]')`);
await click(`${pp} [data-auto="${au.id}"]`);
const u1 = await until(`(() => { const t = document.querySelector('.aw-tab.on'), p = document.querySelector('${pane}'); if (t?.dataset.tab !== 'auto:${au.id}' || !p || p.style.display !== 'flex') return false;
  return p.querySelectorAll('[data-plan-editor] [data-plan-node]').length === 2 && !!p.querySelector('[data-plan-editor] [data-plan-start] .pl-when.set') && ${nodeText('a')} === '서울 오늘 기온'
    && { tab: t.querySelector('.aw-ellipsis').textContent, k: t.querySelector('.k')?.textContent, name: p.querySelector('.db-bar > b').textContent, when: p.querySelector('[data-auto-when]').textContent, sw: p.querySelector('[data-auto-sw]').getAttribute('aria-checked'),
      back: !!p.querySelector('[data-auto-back]'), run: !!p.querySelector('[data-auto-run]'), save: p.querySelector('[data-auto-save]').disabled, revert: p.querySelector('[data-auto-revert]').disabled, ro: p.querySelector('[data-plan-editor]').classList.contains('ro') }; })()`, 12000);
r.U1_줄에서_열림_캔버스 = !!u1 && u1.tab === '아침 날씨 브리핑' && u1.k === 'Automation' && u1.name === '아침 날씨 브리핑' && u1.when === '매일 07:00' && u1.sw === 'true' && u1.back === false && u1.run && u1.save === true && u1.revert === true && u1.ro === false;
if (!r.U1_줄에서_열림_캔버스) console.log({ u1 });
// 캔버스가 왼쪽을 채움 · 패널은 오른쪽
const box = await ev(`(() => { const e = document.querySelector('${ED}').getBoundingClientRect(), l = document.querySelector('${pane} .av-left').getBoundingClientRect(), p = document.querySelector('${pane} [data-av-panel]').getBoundingClientRect(); return { eh: Math.round(e.height), lh: Math.round(l.height), right: p.left >= e.right - 1, pw: Math.round(p.width) }; })()`);
r.U1b_배치 = !!box && box.eh > 500 && Math.abs(box.eh - box.lh) <= 2 && box.right && box.pw >= 300;
if (!r.U1b_배치) console.log({ box });
await shot('automation_tab.png');

// U2 오른쪽 = 전용 대화 (고정: 대화 기록 버튼 없음)
const u2 = await until(`(() => { const c = document.querySelector('${pane} [data-av-panel] [data-pc]'); return c?.dataset.conv === '${au.convId}' && !c.querySelector('[data-pc-history]') && !!c.querySelector('[data-pc-input]'); })()`);
r.U2_전용_대화 = !!u2;

// U3 사람이 고침 → 저장
await type(`${ED} [data-plan-node="b"] [data-plan-text]`, '옷차림 두 줄');
const u3d = await until(`document.querySelector('${SAVE}')?.disabled === false && document.querySelector('${pane} [data-auto-revert]').disabled === false`, 4000);
const before3 = textOf(await getAu(), 'b'); // 저장 전에는 서버 그대로
await click(SAVE);
let a3 = null; for (let i = 0; i < 40; i++) { a3 = await getAu(); if (textOf(a3, 'b') === '옷차림 두 줄') break; await sleep(200); }
const u3c = await until(`document.querySelector('${SAVE}')?.disabled === true && ${nodeText('b')} === '옷차림 두 줄'`, 5000);
r.U3_고쳐서_저장 = !!u3d && before3 === '옷차림 한 줄' && textOf(a3, 'b') === '옷차림 두 줄' && a3.when?.at === '07:00' && !!u3c;
if (!r.U3_고쳐서_저장) console.log({ u3d, before3, a3: textOf(a3, 'b'), u3c });

// U4 되돌리기 = 저장된 것으로
await type(`${ED} [data-plan-node="a"] [data-plan-text]`, '부산 기온');
await until(`document.querySelector('${SAVE}')?.disabled === false`, 4000);
await click(`${pane} [data-auto-revert]`);
const u4 = await until(`${nodeText('a')} === '서울 오늘 기온' && ${nodeText('b')} === '옷차림 두 줄' && document.querySelector('${SAVE}')?.disabled === true`, 5000);
r.U4_되돌리기 = !!u4 && textOf(await getAu(), 'a') === '서울 오늘 기온';

// U5 스위치
await click(`${pane} [data-auto-sw]`);
let a5 = null; for (let i = 0; i < 40; i++) { a5 = await getAu(); if (a5.enabled === false) break; await sleep(200); }
const u5 = await until(`document.querySelector('${pane} [data-auto-sw]')?.getAttribute('aria-checked') === 'false'`, 4000);
await click(`${pane} [data-auto-sw]`);
const u5b = await until(`document.querySelector('${pane} [data-auto-sw]')?.getAttribute('aria-checked') === 'true'`, 4000);
r.U5_스위치 = a5?.enabled === false && !!u5 && !!u5b && (await getAu()).enabled === true;

// U6 AI 수정 = 제안 카드: 카드만으로는 캔버스 그대로 → [적용] 뒤 캔버스 = 저장된 workflow
const plan1 = { nodes: [...a3.plan.nodes, { ...step('c', '환율 붙이기', '원/달러'), pos: { x: 900, y: 0 } }], edges: [...a3.plan.edges, { from: ['b', 'out'], to: ['c', 'in'] }] };
const p6 = await api('POST', '/api/proposals/_test', { as: ME, convId: au.convId, kind: 'automation_update', args: { id: au.id, plan: plan1 }, title: `Automation "${au.title}" 고치기`, lines: ['workflow 바꾸기', '단계 · 환율 붙이기'] });
const PC = `${pane} [data-av-panel] [data-proposal="${p6.id}"]`;
const u6card = await until(`document.querySelector('${PC}')?.dataset.status === 'pending' && !!document.querySelector('${PC} [data-prop-apply]')`, 10000);
await sleep(600);
const u6before = (await ev(`document.querySelectorAll('${ED} [data-plan-node]').length === 2`)) && (await getAu()).plan.nodes.length === 3;
await shot('automation_proposal.png');
await click(`${PC} [data-prop-apply]`);
const u6 = await until(`document.querySelectorAll('${ED} [data-plan-node]').length === 3 && ${nodeText('c')} === '원/달러' && document.querySelector('${SAVE}')?.disabled === true && document.querySelector('${PC}')?.dataset.status === 'applied'`, 10000);
const a6 = await getAu();
r.U6_제안_적용_뒤_캔버스 = !!p6.id && !!u6card && !!u6before && !!u6 && textOf(a6, 'c') === '원/달러' && a6.plan.nodes.length === 4;
if (!r.U6_제안_적용_뒤_캔버스) console.log({ p6, u6card, u6before, u6, n: a6?.plan?.nodes.length });
await shot('automation_applied.png');

// U7 저장 안 한 초안 + 탭 복원: 다시 읽어도 Automation 탭 · 고친 글 그대로 · [저장] 켜짐. 서버는 그대로
await type(`${ED} [data-plan-node="c"] [data-plan-text]`, '원/엔');
await until(`document.querySelector('${SAVE}')?.disabled === false`, 4000);
await sleep(700); // 초안 남기기 (잠깐 뒤)
await go(`${BASE}/?mode=agent`);
const u7 = await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${au.id}' && ${nodeText('c')} === '원/엔' && document.querySelector('${SAVE}')?.disabled === false`, 12000);
r.U7_초안_탭_복원 = !!u7 && textOf(await getAu(), 'c') === '원/달러';
await click(`${pane} [data-auto-revert]`);
await until(`${nodeText('c')} === '원/달러'`, 5000);

// U8 뒤로 = 맨 위 ← (탭 기록, 12-01 C): agent 페이지 → Automation 줄 → ← = agent 페이지
await click(`.aw-side [data-project="${ag.id}"]`);
await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${ag.id}' && !!document.querySelector('${pp} [data-auto="${au.id}"]')`, 5000);
await click(`${pp} [data-auto="${au.id}"]`);
await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${au.id}'`, 5000);
await click('[data-nav="back"]');
r.U8_agent로 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${ag.id}' && !!document.querySelector('${pp} [data-auto="${au.id}"]')`, 5000));
await click(`${pp} [data-auto="${au.id}"]`);
await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'auto:${au.id}' && !!document.querySelector('${pane} [data-auto-run]')`, 5000);

// U9 지금 실행 (저장된 workflow를 전용 대화로)
await click(`${pane} [data-auto-run]`);
let a9 = null; for (let i = 0; i < 40; i++) { a9 = await getAu(); if (a9.lastRun?.at) break; await sleep(200); }
const cv9 = (await api('GET', `/api/convs/${au.convId}/messages?${Q}`)).conv;
r.U9_지금_실행 = !!a9?.lastRun?.at && !!cv9?.plans?.at(-1)?.nodes.some((x) => x.id === 'c');
if (!r.U9_지금_실행) console.log({ lastRun: a9?.lastRun, plans: cv9?.plans?.length });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
