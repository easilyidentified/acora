// Automation 화면 시험 (A3, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버(ACORA_TEST_HOOKS=1) + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs automation_ui
// U1 agent 페이지 Automation 줄 → Automation 탭: 위 띠(이름 입력·스위치·지금 실행·실행 기록, 상태 점·언제 없음 · [되돌리기][저장]은 고쳤을 때만, C2) + 캔버스에 workflow 전체 · U2 오른쪽 = 그 Automation 전용 대화 (고정)
// U3 사람이 고침 → [저장] → 서버에 저장 · U4 [되돌리기] = 저장된 것으로 · U5 스위치 · U6 제안 카드는 캔버스를 안 바꿈 → [적용] 뒤 캔버스 = 저장된 workflow
// U7 저장 안 한 초안은 다시 열어도 남음 · 탭 복원 · U8 맨 위 ← = agent 페이지 · U9 지금 실행
// U10 실행 기록 팝오버 · 누르면 오른쪽 상자 그 실행 덩이 (C3) · U11 언제 규칙 줄 더하기·몇 분·지우기 (12-07)
// U12 실행 기록 줄 누름 → 오른쪽 상자가 그 실행 덩이([data-run])로 스크롤 + 밝힘([data-flash]) · 실행이 없는 줄(겹침 = planId 없음) = 누름 없음 + 이유 툴팁
// U13 이름 = 머리에서 고침 → [저장] (PUT title) · ▷ 지금 실행 = 오른쪽 상자 열고 새 실행 덩이로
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
const type = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; if (t.cmView) { t.cmView.dispatch({ changes: { from: 0, to: t.cmView.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: ${JSON.stringify(String(v).length)} } }); return true; } t.focus(); Object.getOwnPropertyDescriptor(t.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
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
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${ag.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const pp = `[data-pane="project:${ag.id}"]`, pane = `[data-pane="auto:${au.id}"]`, ED = `${pane} [data-plan-editor]`, SAVE = `${pane} [data-auto-save]`;
// 노드 글 = 설명 창 카드: 열린 창을 닫고 맞춤 → 그 노드 동그라미 더블클릭으로 창을 열어 읽음
const pick = async (id) => { await ev(`document.querySelector('${ED} [data-plan-side-close]')?.click(), document.querySelector('${ED} [data-plan-fit]')?.click(), true`); await sleep(400); // 맞춤 = 그 노드가 화면 안에
  for (let k = 0; k < 5; k++) { const o = await ev(`(() => { const e = document.querySelector('${ED} [data-plan-node="${id}"] [data-k~=pl-circle]'), g = document.querySelector('${ED}')?.getBoundingClientRect(); if (!e || !g) return null; const b = e.getBoundingClientRect(); return b.left > g.left + 10 && b.right < g.right - 10 && b.top > g.top + 50 && b.bottom < g.bottom - 10 ? null : { x: g.left + g.width / 2, y: g.top + g.height / 2 }; })()`); if (!o) break; await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: o.x, y: o.y, deltaX: 0, deltaY: 300 }); await sleep(400); } // 맞춤 최소 0.85 (S2 U4) → 칸 밖 노드는 휠로 줄여 봄
  const c = await ev(`(() => { const e = document.querySelector('${ED} [data-plan-node="${id}"] [data-k~=pl-circle]'); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); if (!c) return false;
  for (const n of [1, 2]) { await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: n, buttons: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: n }); } // 더블클릭 = 설명 창
  return !!(await until(`!!document.querySelector('${ED} [data-plan-card="${id}"]')`, 2000)); };
const textAt = async (id) => (await pick(id)) && ev(`document.querySelector('${ED} [data-plan-card="${id}"] [data-plan-text]')?.value`);

// U1 줄 → Automation 탭
await until(`!!document.querySelector('${pp} [data-auto="${au.id}"]')`);
await click(`${pp} [data-auto="${au.id}"]`);
const u1 = await until(`(() => { const t = document.querySelector('[data-k~=aw-tab][data-k~=on]'), p = document.querySelector('${pane}'); if (t?.dataset.tab !== 'auto:${au.id}' || !p || p.style.display !== 'flex') return false;
  return p.querySelectorAll('[data-plan-editor] [data-plan-node]').length === 2 && !!p.querySelector('[data-plan-editor] [data-plan-start] [data-k~=pl-when][data-k~=set]')
    && { tab: t.querySelector('[data-k~=aw-ellipsis]').textContent, k: t.querySelector('[data-tab-ic]')?.dataset.tabIc, name: p.querySelector('[data-k~=db-bar] [data-auto-name]').value, when: !!p.querySelector('[data-k~=db-bar] [data-auto-when], [data-k~=db-bar] [data-status]'), sw: p.querySelector('[data-auto-sw]').getAttribute('aria-checked'),
      back: !!p.querySelector('[data-auto-back]'), run: !!p.querySelector('[data-auto-run]'), runs: !!p.querySelector('[data-auto-runs-btn]'), save: !!p.querySelector('[data-auto-save]'), revert: !!p.querySelector('[data-auto-revert]'), ro: p.querySelector('[data-plan-editor]').matches('[data-k~=ro]') }; })()`, 12000);
const u1a = u1 && (await textAt('a'));
r.U1_줄에서_열림_캔버스 = !!u1 && u1a === '서울 오늘 기온' && u1.tab === '아침 날씨 브리핑' && u1.k === 'auto' && u1.name === '아침 날씨 브리핑' && u1.when === false && u1.sw === 'true' && u1.back === false && u1.run && u1.runs && u1.save === false && u1.revert === false && u1.ro === false;
if (!r.U1_줄에서_열림_캔버스) console.log({ u1, u1a });
// 캔버스가 왼쪽을 채움 · 패널은 오른쪽
const box = await ev(`(() => { const e = document.querySelector('${ED}').getBoundingClientRect(), l = document.querySelector('${pane} [data-k~=av-left]').getBoundingClientRect(), p = document.querySelector('${pane} [data-av-panel]').getBoundingClientRect(); return { eh: Math.round(e.height), lh: Math.round(l.height), right: p.left >= e.right - 1, pw: Math.round(p.width) }; })()`);
r.U1b_배치 = !!box && box.eh > 500 && Math.abs(box.eh - box.lh) <= 2 && box.right && box.pw >= 300;
if (!r.U1b_배치) console.log({ box });
await shot('automation_tab.png');

// U2 오른쪽 = 전용 대화 (고정: 대화 기록 버튼 없음)
const u2 = await until(`(() => { const c = document.querySelector('${pane} [data-av-panel] [data-pc]'); return c?.dataset.conv === '${au.convId}' && !c.querySelector('[data-pc-history]') && !!c.querySelector('[data-pc-input]'); })()`);
r.U2_전용_대화 = !!u2;
// C 2-18 오른쪽 상자 머리 = X 하나 (대화 제목 없음, 높이 54)
r.U2_머리_X만 = await ev(`(() => { const h = document.querySelector('${pane} [data-av-panel] [data-pc]').firstElementChild; return h.offsetHeight === 54 && h.children.length === 1 && !!h.querySelector('[data-rbox-close]') && h.textContent.trim() === ''; })()`);

// U3 사람이 고침 → 저장
await pick('b'); await type(`${ED} [data-plan-card="b"] [data-plan-text]`, '옷차림 두 줄');
const u3d = await until(`!!document.querySelector('${SAVE}') && !!document.querySelector('${pane} [data-auto-revert]')`, 4000);
const before3 = textOf(await getAu(), 'b'); // 저장 전에는 서버 그대로
await click(SAVE);
let a3 = null; for (let i = 0; i < 40; i++) { a3 = await getAu(); if (textOf(a3, 'b') === '옷차림 두 줄') break; await sleep(200); }
const u3c = (await until(`!document.querySelector('${SAVE}')`, 5000)) && (await textAt('b')) === '옷차림 두 줄';
r.U3_고쳐서_저장 = !!u3d && before3 === '옷차림 한 줄' && textOf(a3, 'b') === '옷차림 두 줄' && a3.when?.rules[0].at === '07:00' && !!u3c;
if (!r.U3_고쳐서_저장) console.log({ u3d, before3, a3: textOf(a3, 'b'), u3c });

// U4 되돌리기 = 저장된 것으로
await pick('a'); await type(`${ED} [data-plan-card="a"] [data-plan-text]`, '부산 기온');
await until(`!!document.querySelector('${SAVE}')`, 4000);
await click(`${pane} [data-auto-revert]`);
const u4 = (await until(`!document.querySelector('${SAVE}')`, 5000)) && (await textAt('a')) === '서울 오늘 기온' && (await textAt('b')) === '옷차림 두 줄';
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
const u6 = (await until(`document.querySelectorAll('${ED} [data-plan-node]').length === 3 && !document.querySelector('${SAVE}') && document.querySelector('${PC}')?.dataset.status === 'applied'`, 10000)) && (await textAt('c')) === '원/달러';
const a6 = await getAu();
r.U6_제안_적용_뒤_캔버스 = !!p6.id && !!u6card && !!u6before && !!u6 && textOf(a6, 'c') === '원/달러' && a6.plan.nodes.length === 4;
if (!r.U6_제안_적용_뒤_캔버스) console.log({ p6, u6card, u6before, u6, n: a6?.plan?.nodes.length });
await shot('automation_applied.png');

// U7 저장 안 한 초안 + 탭 복원: 다시 읽어도 Automation 탭 · 고친 글 그대로 · [저장] 켜짐. 서버는 그대로
await pick('c'); await type(`${ED} [data-plan-card="c"] [data-plan-text]`, '원/엔');
await until(`!!document.querySelector('${SAVE}')`, 4000);
await sleep(700); // 초안 남기기 (잠깐 뒤)
await go(`${BASE}/?mode=agent`);
const u7 = (await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${au.id}' && document.querySelectorAll('${ED} [data-plan-node]').length === 3 && !!document.querySelector('${SAVE}')`, 12000)) && (await textAt('c')) === '원/엔';
r.U7_초안_탭_복원 = !!u7 && textOf(await getAu(), 'c') === '원/달러';
await click(`${pane} [data-auto-revert]`);
await until(`!document.querySelector('${SAVE}')`, 5000);

// U8 뒤로 = 맨 위 ← (탭 기록, 12-01 C): agent 페이지 → Automation 줄 → ← = agent 페이지
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag.id}' && !!document.querySelector('${pp} [data-auto="${au.id}"]')`, 5000);
await click(`${pp} [data-auto="${au.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${au.id}'`, 5000);
await click('[data-nav="back"]');
r.U8_agent로 = !!(await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'project:${ag.id}' && !!document.querySelector('${pp} [data-auto="${au.id}"]')`, 5000));
await click(`${pp} [data-auto="${au.id}"]`);
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'auto:${au.id}' && !!document.querySelector('${pane} [data-auto-run]')`, 5000);

// U9 지금 실행 (저장된 workflow를 전용 대화로)
await click(`${pane} [data-auto-run]`);
let a9 = null; for (let i = 0; i < 40; i++) { a9 = await getAu(); if (a9.runs?.[0]?.at) break; await sleep(200); }
const cv9 = (await api('GET', `/api/convs/${au.convId}/messages?${Q}`)).conv;
r.U9_지금_실행 = !!a9?.runs?.[0]?.at && !!cv9?.plans?.at(-1)?.nodes.some((x) => x.id === 'c');
if (!r.U9_지금_실행) console.log({ runs: a9?.runs, plans: cv9?.plans?.length });

// U10 (C3) 실행 기록 = 팝오버 (줄 = 상태 점 + 시각) · 누르면 오른쪽 상자(닫혀 있었어도 열림)가 그 실행 덩이로
const RUNS = '[data-auto-runs]';
await click(`${pane} [data-rbox-close]`);
await until(`!!document.querySelector('${pane} [data-av-panel]').closest('[inert]')`, 3000);
const u10closed = await ev(`!document.querySelector('${RUNS}')`);
await click(`${pane} [data-auto-runs-btn]`);
const u10 = await until(`(() => { const l = [...document.querySelectorAll('${RUNS} [data-auto-runs-row]')]; return l.length >= 1 && { n: l.length, dot: !!l[0].querySelector('[data-status]'), text: l[0].textContent.trim(), exp: document.querySelector('${pane} [data-auto-runs-btn]').getAttribute('aria-expanded') }; })()`, 5000);
const pid10 = (await getAu()).runs[0].planId;
await click(`${RUNS} [data-auto-runs-row="0"]`);
const u10c = await until(`!document.querySelector('${RUNS}') && !document.querySelector('${pane} [data-av-panel]').closest('[inert]') && document.querySelector('${pane} [data-av-panel] [data-pc]')?.dataset.conv === '${au.convId}' && !!document.querySelector('${pane} [data-av-panel] [data-run="${pid10}"]')`, 5000);
await shot('automation_runs.png');
r.U10_실행_기록 = u10closed && !!u10 && u10.n === (await getAu()).runs.length && u10.dot && !!u10.text && u10.exp === 'true' && !!pid10 && !!u10c;
if (!r.U10_실행_기록) console.log({ u10closed, u10, pid10, u10c });

// U11 (12-13 v3) 언제 창 = 알람 시계: 한 칸(매일) · + = 시각 더하기 · 저장 → 규칙 2개 · 시각 빼기
const WB = `${ED} [data-plan-start] [data-plan-when]`, row = (j) => `[data-plan-when-time="${j}"]`;
await click(WB);
const u11a = await until(`document.querySelectorAll('[data-plan-when-pop] [data-plan-when-block]').length === 1 && !!document.querySelector('${row(0)}')`, 3000);
await click(`[data-plan-when-add-time]`);
const u11b = await until(`document.querySelector('${WB}')?.textContent === '매일 7:00, 8:00' && document.querySelector('${WB}').getAttribute('aria-label') === '언제: 매일 7:00, 8:00' && !!document.querySelector('${SAVE}')`, 4000);
await shot('automation_when_rules.png');
await click(SAVE);
let a11 = null; for (let i = 0; i < 40; i++) { a11 = await getAu(); if (a11.when?.rules.length === 2) break; await sleep(200); }
const u11c = await until(`!document.querySelector('${SAVE}') && document.querySelector('${WB}')?.textContent === '매일 7:00, 8:00'`, 4000);
if (!(await ev(`!!document.querySelector('[data-plan-when-pop]')`))) await click(WB);
await until(`!!document.querySelector('${row(0)} [data-plan-when-del-time]')`, 3000);
await click(`${row(0)} [data-plan-when-del-time]`);
const u11d = await until(`!document.querySelector('${row(1)}') && document.querySelector('${WB}')?.textContent === '매일 8:00'`, 4000);
r.U11_규칙_줄 = !!u11a && !!u11b && a11?.when?.rules.length === 2 && a11.when.rules[1].every === 'day' && a11.when.rules[1].at === '08:00' && !!u11c && !!u11d;
if (!r.U11_규칙_줄) console.log({ u11a, u11b, when: a11?.when, u11c, u11d, text: await ev(`document.querySelector('${WB}')?.textContent`) });

// U12 (12-07) 줄 누름 = 그 실행 위치로: 실행 여러 번(이 시험 서버는 엔진이 없어 바로 멈춤) + 겹친 실행 1번(busy, planId 없음) → 가장 옛 실행 줄을 누르면 전용 대화가 그 계획의 첫 단계 카드로 가고 깜빡임
const runDone = async () => { for (let i = 0; i < 80; i++) { const c = (await api('GET', `/api/convs/${au.convId}/messages?${Q}`)); if (['done', 'stopped'].includes(c.conv?.run?.status) && !c.working) return true; await sleep(250); } return false; };
await runDone();
await Promise.all([api('POST', `/api/automations/${au.id}/run`, { as: ME }), api('POST', `/api/automations/${au.id}/run`, { as: ME })]); // 같이 보냄 = 하나는 앞 실행이 도는 중 → busy 줄
await runDone();
const tall12 = () => ev(`(() => { const sc = document.querySelector('${pane} [data-av-panel] [data-k~=aw-msgs-scroll]'), t = sc?.querySelector('[data-plan-step][data-plan-id]'); if (!t) return false; sc.scrollTop = sc.scrollHeight; return t.getBoundingClientRect().bottom < sc.getBoundingClientRect().top - 100; })()`); // 맨 아래로 굴리면 첫 실행의 카드가 화면 밖
for (let i = 0; i < 14 && !(await tall12()); i++) { await api('POST', `/api/automations/${au.id}/run`, { as: ME }); await runDone(); await sleep(300); } // 대화가 화면보다 길어질 때까지
const runs12 = (await getAu()).runs, iBusy = runs12.findIndex((x) => !x.planId), iOld = runs12.findLastIndex((x) => x.planId), pid12 = runs12[iOld]?.planId;
await until(`!!document.querySelector('${pane} [data-av-panel] [data-run="${runs12[0].planId || runs12[1].planId}"]')`, 6000);
await click(`${pane} [data-auto-runs-btn]`);
await until(`document.querySelectorAll('${RUNS} [data-auto-runs-row]').length === ${runs12.length}`, 5000);
const list12 = await ev(`(() => { const b = document.querySelector('${RUNS} [data-auto-runs-row="${iBusy}"]'), o = document.querySelector('${RUNS} [data-auto-runs-row="${iOld}"]'); return { busyOff: b?.matches('[data-off]') && b.tagName !== 'BUTTON', busyTip: b?.querySelector('[data-status]')?.getAttribute('aria-label'), oldOff: o?.matches('[data-off]'), over: getComputedStyle(document.querySelector('${RUNS}')).overflowY }; })()`);
await click(`${RUNS} [data-auto-runs-row="${iBusy}"]`); await sleep(400);
const noHit12 = await ev(`!!document.querySelector('${RUNS}') && !document.querySelector('${pane} [data-flash]')`);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await until(`!document.querySelector('${RUNS}')`, 3000);
const T12 = `document.querySelector('${pane} [data-av-panel] [data-run="${pid12}"]')`;
const before12 = await ev(`(() => { const t = ${T12}, sc = t?.closest('[data-k~=aw-msgs-scroll]'); if (!sc) return null; sc.scrollTop = sc.scrollHeight; const a = t.getBoundingClientRect(), b = sc.getBoundingClientRect(); return { out: a.bottom < b.top || a.top > b.bottom, date: !!t.querySelector('p')?.textContent }; })()`);
await click(`${pane} [data-auto-runs-btn]`); await until(`!!document.querySelector('${RUNS} [data-auto-runs-row="${iOld}"]')`, 3000);
await click(`${RUNS} [data-auto-runs-row="${iOld}"]`);
const hit12 = await until(`${T12}?.matches('[data-flash]')`, 2500);
const in12 = await until(`(() => { const t = ${T12}, sc = t?.closest('[data-k~=aw-msgs-scroll]'); if (!sc) return false; const a = t.getBoundingClientRect(), b = sc.getBoundingClientRect(); return a.top >= b.top - 2 && a.top < b.bottom; })()`, 3000);
const off12 = await until(`!${T12}?.matches('[data-flash]')`, 3000); // 1.2초 뒤 밝힘 끝
await shot('automation_run_jump.png');
r.U12_줄_누름_그_실행으로 = iBusy >= 0 && runs12[iBusy].status === 'busy' && runs12.filter((x) => x.planId).length >= 3 && list12?.over === 'auto' && list12.busyOff === true && list12.oldOff === false && !!runs12[iBusy].error && list12.busyTip.endsWith(' · ' + runs12[iBusy].error) /* v19 U7: 시작 못 한 이유 = 줄 툴팁 */
  && noHit12 && before12?.out === true && before12.date && !!hit12 && !!in12 && !!off12;
if (!r.U12_줄_누름_그_실행으로) console.log({ runs12, iBusy, iOld, list12, noHit12, before12, hit12, in12, off12 });

// U13 이름 = 머리 입력 → [저장] 나옴 → PUT title · ▷ = 오른쪽 상자 열고 새 실행 덩이로
await runDone();
await type(`${pane} [data-auto-name]`, '아침 브리핑 새 이름');
const u13a = await until(`!!document.querySelector('${SAVE}') && !!document.querySelector('${pane} [data-auto-revert]')`, 3000);
await click(SAVE);
let a13 = null; for (let i = 0; i < 40; i++) { a13 = await getAu(); if (a13.title === '아침 브리핑 새 이름') break; await sleep(200); }
const u13b = await until(`!document.querySelector('${SAVE}') && document.querySelector('[data-k~=aw-tab][data-k~=on] [data-k~=aw-ellipsis]')?.textContent === '아침 브리핑 새 이름'`, 4000);
await click(`${pane} [data-rbox-close]`); await until(`!!document.querySelector('${pane} [data-av-panel]').closest('[inert]')`, 3000);
const n13 = (await getAu()).runs.length;
await click(`${pane} [data-auto-run]`);
let a13r = null; for (let i = 0; i < 40; i++) { a13r = await getAu(); if (a13r.runs.length > n13) break; await sleep(200); }
const pid13 = a13r.runs[0]?.planId;
const u13c = pid13 && await until(`!document.querySelector('${pane} [data-av-panel]').closest('[inert]') && !!document.querySelector('${pane} [data-av-panel] [data-run="${pid13}"]')`, 6000);
r.U13_이름_지금실행 = !!u13a && a13?.title === '아침 브리핑 새 이름' && !!u13b && !!pid13 && !!u13c;
if (!r.U13_이름_지금실행) console.log({ u13a, title: a13?.title, u13b, pid13, u13c });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
