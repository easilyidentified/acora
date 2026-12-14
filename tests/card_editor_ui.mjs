// 대화 속 카드 편집기 화면 시험 (11-29 C6·C7, CDP · headless Edge). 진짜 claude 없음. tests/run.mjs가 띄운 시험 서버(ACORA_TEST_HOOKS=1) + 시험 창 (dist 서빙)
//   실행: node tests/run.mjs card_editor_ui
// K1 agent 글의 workflow 조각 = 입력칸과 같은 편집기 (React Flow 노드) · K2 카드에서 고친 뒤 [실행] = 고친 판이 이 대화 계획으로
// K3 [가져오기] = 고친 판이 입력칸 캔버스로 + 화면에 노드가 보임 · K4 다시 가져오기(덧붙임) = 화면이 붙인 노드로 옮겨 감
// K8 글자 크기(테마 --msg-scale)를 키워도 대화 속 캔버스의 선 끝 = 잇는 점 · 빈 곳 두 번 누름 메뉴 = 누른 자리 (12-04, 되돌림을 끄면 어긋나는 것도 확인)
// K5 시작점과 안 이은 노드 = 번호 없음 + 표시 · K6 Automation 제안 카드 = 편집기 + 언제 · K7 고친 뒤 [적용] = 고친 판으로 Automation · 그 뒤 보기만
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
// 노드 글 칸에 쓰기 (React onChange = input 이벤트)
const type = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; if (t.cmView) { t.cmView.dispatch({ changes: { from: 0, to: t.cmView.state.doc.length, insert: ${JSON.stringify(v)} }, selection: { anchor: ${JSON.stringify(String(v).length)} } }); return true; } t.focus(); Object.getOwnPropertyDescriptor(t.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); t.blur(); return true; })()`);
// 상자들이 편집기 네모 안에 다 보이는지 (sel = 상자들)
const inView = (ed, sel) => `(() => { const e = document.querySelector(${JSON.stringify(ed)}); if (!e) return false; const b = e.getBoundingClientRect(), ns = [...e.querySelectorAll(${JSON.stringify(sel)})];
  return ns.length > 0 && ns.every((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }); })()`;
await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const mouse = (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
// 설명 창 열기 = 동그라미 더블클릭 → 그 노드 카드 [data-plan-card]
const pick = async (ed, id) => { if (await ev(`(() => { const b = document.querySelector('${ed} [data-plan-side-close]'); b?.click(); return !!b; })()`)) await sleep(400); // 열린 설명 창 먼저 닫음 (창이 가린 노드를 보이게 캔버스를 밀어 둠 → 닫으면 제자리, S2 U1)
  for (let k = 0; k < 5; k++) { const o = await ev(`(() => { const e = document.querySelector('${ed} [data-plan-node="${id}"] [data-k~=pl-circle]'), g = document.querySelector('${ed}')?.getBoundingClientRect(); if (!e || !g) return null; const b = e.getBoundingClientRect(); return b.left > g.left + 10 && b.right < g.right - 10 && b.top > g.top + 50 && b.bottom < g.bottom - 10 ? null : { x: g.left + g.width / 2, y: g.top + g.height / 2 }; })()`); if (!o) break; await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: o.x, y: o.y, deltaX: 0, deltaY: 300 }); await sleep(400); } // 맞춤 최소 0.85 (S2 U4) → 칸 밖 노드는 휠로 줄여 봄
  const c = await ev(`(() => { const e = document.querySelector('${ed} [data-plan-node="${id}"] [data-k~=pl-circle]'); if (!e) return null; const b = e.getBoundingClientRect(); for (const [fx, fy] of [[.5, .5], [.3, .3], [.7, .3], [.3, .7], [.7, .7]]) { const x = b.left + b.width * fx, y = b.top + b.height * fy; if (e.contains(document.elementFromPoint(x, y))) return { x, y }; } return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); if (!c) return false;
  for (const n of [1, 2]) { await mouse('mousePressed', c.x, c.y, { clickCount: n, buttons: 1 }); await mouse('mouseReleased', c.x, c.y, { clickCount: n }); } return !!(await until(`!!document.querySelector('${ed} [data-plan-card="${id}"]')`, 2000)); };
const plan = (k, p = 's') => ({ nodes: Array.from({ length: k }, (_, i) => ({ id: p + i, kind: 'step', name: '단계' + i, items: [{ type: 'query', text: `할 일 ${i}` }] })), edges: Array.from({ length: k - 1 }, (_, i) => ({ from: [p + i, 'out'], to: [p + (i + 1), 'in'] })) });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`, ED = `${pane} [data-plan-editor]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(500);

// K1 workflow 조각 → 카드 = 편집기
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFK', authorType: 'agent', author: 'AI', text: '', parts: [{ type: 'workflow', title: '경쟁사 조사', plan: plan(3) }] } });
const CARD = `${pane} [data-msg="WFK"] [data-ui-workflow]`, CE = `${CARD} [data-plan-card-ed]`;
await ev(`document.querySelector('${CARD}')?.scrollIntoView({ block: 'center' }), true`);
const k1 = await until(`document.querySelectorAll('${CE} .react-flow__node').length === 4 && document.querySelectorAll('${CE} [data-plan-node]').length === 3 && !!document.querySelector('${CE} [data-plan-start]')
  && document.querySelector('${CE}').getAttribute('data-plan-card-ed') === 'card:WFK:0'`);
await sleep(400);
const k1fit = await ev(inView(CE, '.react-flow__node'));
// I-0 (11-29): 카드 편집기 = 시작점·끝 노드가 가장자리에서 띄워 다 보임 (예전: @xyflow 13 숫자 padding = px → 0px로 맞춰 양끝이 잘림)
const k1pad = await ev(`(() => { const e = document.querySelector('${CE}'), b = e.getBoundingClientRect(), ns = [...e.querySelectorAll('.react-flow__node')].map((x) => x.getBoundingClientRect());
  const l = Math.min(...ns.map((r) => r.left)) - b.left, rr = b.right - Math.max(...ns.map((r) => r.right)); return { l: Math.round(l), r: Math.round(rr) }; })()`);
const k1padOk = k1pad && k1pad.l >= 20 && k1pad.r >= 20;
const k1num = (await pick(CE, 's2')) && (await ev(`document.querySelector('${CE} [data-plan-card="s2"] [data-k~=pl-num]')?.textContent`)); // 번호 = 설명 창 카드
r.K1_카드_편집기 = !!k1 && !!k1fit && k1padOk && k1num === '3';
if (!r.K1_카드_편집기) console.log({ k1, k1fit, k1pad, k1num });

// K2 카드에서 고친 뒤 [실행]
await pick(CE, 's0'); await type(`${CE} [data-plan-card="s0"] [data-plan-text]`, '고친 할 일 0');
await shot('card_editor.png');
await click(`${CARD} [data-wf-run]`);
let sent = null;
for (let i = 0; i < 40 && !sent; i++) { const d = await api('GET', `/api/convs/${conv.id}/messages?${Q}`); sent = d.conv?.plans?.at(-1); if (!sent) await sleep(250); }
r.K2_고쳐서_실행 = sent?.nodes?.find((x) => x.id === 's0')?.items[0].text === '고친 할 일 0' && sent.nodes.some((x) => x.kind === 'start') && sent.nodes.length === 4
  && (await until(`!!document.querySelector('${CARD} [data-wf-run][data-ok] [data-wf-ok]') && !document.querySelector('${CARD} [data-k~=gu-wf-st]')`, 4000)); // S3 B-U5: 된 단추 = 그 단추에 체크 (상태 글 없음)
// K2b (S3 B-U5 · W1~W3) 카드 머리 = [아이콘 · 제목 … 크게 · 복사 · 가져오기 · ▶ 실행] (단추는 머리 오른쪽, '단계 N' 없음) · 캔버스 320
const k2b = await ev(`(() => { const c = document.querySelector('${CARD}'), h = c.firstElementChild, ids = ['big', 'copy', 'import', 'run'].map((k) => c.querySelector('[data-wf-' + k + ']'));
  const hb = h.getBoundingClientRect(), cv = c.querySelector('[data-plan-card-ed]').getBoundingClientRect(), xs = ids.map((e) => e.getBoundingClientRect().left);
  return { inHead: ids.every((e) => h.contains(e)), order: xs.every((x, i) => !i || x > xs[i - 1]), right: hb.right - ids[3].getBoundingClientRect().right < 16, noSteps: !/단계/.test(h.textContent), runText: ids[3].textContent, cvH: Math.round(cv.height), headTop: hb.bottom <= cv.top + 1 }; })()`);
r.K2b_머리_단추_캔버스320 = k2b?.inHead && k2b.order && k2b.right && k2b.noSteps && k2b.runText === '실행' && k2b.cvH === 320 && k2b.headTop;
if (!r.K2_고쳐서_실행 || !r.K2b_머리_단추_캔버스320) console.log({ k2b, sent: sent && sent.nodes.map((x) => x.id + ':' + (x.items?.[0]?.text || '')) });

// K3 [가져오기] → 입력칸 캔버스 (고친 판) + 화면에 보임
await click(`${CARD} [data-wf-import]`);
const k3 = await until(`document.querySelectorAll('${ED} [data-plan-node]').length === 3`);
await sleep(600);
const k3v = await ev(inView(ED, '.react-flow__node'));
const k3t = (await pick(ED, 's0')) && (await ev(`document.querySelector('${ED} [data-plan-card="s0"] [data-plan-text]')?.value`));
await click(`${ED} [data-plan-side-close]`);
r.K3_가져오기_보임 = !!k3 && !!k3v && k3t === '고친 할 일 0';
if (!r.K3_가져오기_보임) console.log({ k3, k3v, k3t });

// K4 다시 가져오기 = 덧붙임 → 화면이 붙인 노드로
await click(`${CARD} [data-wf-import]`);
const k4 = await until(`document.querySelectorAll('${ED} [data-plan-node]').length === 6`);
await sleep(600);
const k4v = await ev(inView(ED, '[data-plan-node*="_"]'));
r.K4_덧붙임_화면이동 = !!k4 && !!k4v;
if (!r.K4_덧붙임_화면이동) console.log({ k4, k4v });
await shot('card_append.png');

// K5 시작점과 안 이은 노드 (덧붙인 3개) = 번호 없음 + 표시 · 이은 노드 = 1·2·3
// 캔버스 노드 = 흐림 표시(data-plan-off·off) · 번호(또는 안 이음 표시) = 노드마다 설명 창 카드에서
const k5 = await ev(`(() => { const ns = [...document.querySelectorAll('${ED} [data-plan-node]')];
  const off = ns.filter((x) => x.dataset.planNode.includes('_')), on = ns.filter((x) => !x.dataset.planNode.includes('_'));
  return off.length === 3 && off.every((x) => x.hasAttribute('data-plan-off') && x.matches('[data-k~=off]')) && on.length === 3 && on.every((x) => !x.hasAttribute('data-plan-off')); })()`);
await click(`${ED} [data-plan-fit]`); await sleep(400);
const nums5 = [];
for (const id of await ev(`[...document.querySelectorAll('${ED} [data-plan-node]')].map((x) => x.dataset.planNode)`)) {
  nums5.push((await pick(ED, id)) && (await ev(`(() => { const n = document.querySelector('${ED} [data-plan-card="${id}"] [data-k~=pl-num]'); return (n.closest('[data-plan-off]') ? 'off:' : '') + n.textContent + ':' + n.getAttribute('aria-label'); })()`)));
  await click(`${ED} [data-plan-side-close]`); await sleep(150);
}
const offNum = nums5.filter((x) => String(x).startsWith('off:'));
r.K5_안이은_노드_표시 = !!k5 && nums5.filter((x) => !String(x).startsWith('off:')).map((x) => String(x).split(':')[0]).join() === '1,2,3' && offNum.length === 3 && offNum.every((x) => x === 'off::시작점과 이어지지 않음');
if (!r.K5_안이은_노드_표시) console.log({ k5, nums5 });

// K6 Automation 제안 카드 = 편집기 + 언제 (입력칸은 글로 돌려 대화를 넓게)
if (await ev(`!!document.querySelector('${ED}')`)) { await click(`${pane} [data-mode-toggle]`); await until(`!document.querySelector('${ED}')`, 3000); }
const aplan = { nodes: [{ id: 'st', kind: 'start', when: { every: 'day', at: '08:00' } }, { id: 'a', kind: 'step', name: '뉴스 모으기', items: [{ type: 'query', text: '뉴스 모으기' }] }, { id: 'b', kind: 'step', name: '요약', items: [{ type: 'query', text: '세 줄 요약' }] }],
  edges: [{ from: ['st', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }] };
const pr = await api('POST', '/api/proposals/_test', { as: ME, convId: conv.id, kind: 'automation_create', args: { title: '아침 뉴스', plan: aplan }, title: '새 Automation "아침 뉴스" 만들기', lines: ['언제: 매일 08:00', '단계 · 뉴스 모으기', '단계 · 세 줄 요약'] });
const PC = `${pane} [data-proposal="${pr.id}"]`, PE = `${PC} [data-plan-card-ed]`;
const k6 = await until(`(() => { const c = document.querySelector('${PC}'); if (!c) return false; c.scrollIntoView({ block: 'center' });
  return c.dataset.status === 'pending' && c.querySelector('[data-k~=prop-h] b')?.textContent === '자동화를 만들까요?' && c.querySelector('[data-prop-when]')?.textContent === '매일 8:00'
    && c.querySelector('[data-prop-name]')?.value === '아침 뉴스' && c.querySelectorAll('[data-plan-node]').length === 2 && !!c.querySelector('[data-plan-start] [data-k~=pl-when][data-k~=set]'); })()`, 10000);
r.K6_제안_편집기_언제 = !!pr.id && !!k6;
if (!r.K6_제안_편집기_언제) console.log({ pr, html: await ev(`document.querySelector('${PC}')?.textContent`) });

// K7 고친 뒤 [적용] → 고친 판·이름·언제로 Automation, 그 뒤 보기만
await pick(PE, 'b'); await type(`${PE} [data-plan-card="b"] [data-plan-text]`, '다섯 줄 요약');
await type(`${PC} [data-prop-name]`, '아침 뉴스 요약');
await click(`${PE} [data-plan-when]`);
await until(`!!document.querySelector('[data-plan-when-pop]')`, 3000);
await click(`[data-plan-when-kind="interval"]`); await type(`[data-plan-when-n]`, '3'); await click(`[data-plan-when-unit="h"]`); // 언제 창 간격 (12-13 v3)
const k7w = await until(`document.querySelector('${PC} [data-prop-when]')?.textContent === '3시간마다'`, 3000);
await shot('card_proposal.png');
await click(`${PC} [data-prop-apply]`);
let au = null;
for (let i = 0; i < 40 && !au; i++) { au = ((await api('GET', `/api/automations?${Q}`)).automations || []).find((x) => x.title === '아침 뉴스 요약'); if (!au) await sleep(250); }
// 보기만 = 설명 창(더블클릭으로 열림)에도 고칠 칸 없음: 글 칸 전부 읽기 전용 · 줄 더하기·지우기·아이콘 고르기 없음
const roCard = `(() => { const c = document.querySelector('${PC}'), f = [...c.querySelectorAll('[data-plan-side] [data-plan-text], [data-plan-side] [data-plan-name], [data-plan-side] [data-plan-label]')];
  return f.length > 0 && f.every((x) => (x.cmView ? x.querySelector('.cm-content')?.getAttribute('contenteditable') === 'false' : x.readOnly)) && !c.querySelector('[data-plan-item-add], [data-plan-item-del], [data-plan-icon-btn]'); })()`;
const k7ro0 = await until(`(() => { const c = document.querySelector('${PC}'); return c?.dataset.status === 'applied' && !!c.querySelector('[data-plan-card-ed][data-k~=ro]')
  && !c.querySelector('[data-prop-apply]') && c.querySelector('[data-prop-name]')?.readOnly === true; })()`);
await ev(`document.querySelector('${PE} [data-plan-side-close]')?.click(), true`); await sleep(200);
const k7pick = await pick(PE, 'b'), k7ro = k7ro0 && k7pick && (await ev(roCard));
if (!k7ro) console.log({ k7ro0, k7pick });
const stored = (await api('GET', `/api/convs/${conv.id}/messages?${Q}`)).messages?.find((m) => m.proposal?.id === pr.id)?.proposal;
r.K7_고쳐서_적용_보기만 = !!k7w && au?.when?.rules.length === 1 && au.when.rules[0].every === 'interval' && au.when.rules[0].minutes === 180 && au.plan.nodes.find((x) => x.id === 'b')?.items[0].text === '다섯 줄 요약' && !!k7ro
  && stored?.plan?.nodes.find((x) => x.id === 'b')?.items[0].text === '다섯 줄 요약';
if (!r.K7_고쳐서_적용_보기만) console.log({ k7w, au: au && { title: au.title, when: au.when }, k7ro, stored: stored && stored.status });
await shot('card_proposal_applied.png');

// K8 대화 글 크기 1.3배: 캔버스 좌표가 어긋나지 않음
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WFZ', authorType: 'agent', author: 'AI', text: '', parts: [{ type: 'workflow', title: '배율', plan: plan(3, 'z') }] } });
const CZ = `${pane} [data-msg="WFZ"] [data-plan-card-ed]`;
await until(`!!document.querySelector('${pane} [data-msg="WFZ"]')`);
await ev(`document.querySelector('${pane} [data-msg="WFZ"]').scrollIntoView({ block: 'center' }), true`); // 카드 편집기는 보일 때 뜸
await until(`document.querySelectorAll('${CZ} [data-plan-node]').length === 3`);
// 선 시작점(화면 좌표)과 가장 가까운 나가는 점 가운데 사이 거리 중 가장 큰 것 · 빈 곳 두 번 눌러 뜬 메뉴와 누른 자리의 거리
const measure = async () => {
  await ev(`document.querySelector('${CZ}')?.scrollIntoView({ block: 'center' }), true`); await sleep(700);
  const gap = await ev(`(() => { const e = document.querySelector('${CZ}'); const hs = [...e.querySelectorAll('.react-flow__handle.source')].map((h) => { const b = h.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const ps = [...e.querySelectorAll('path.react-flow__edge-path')]; if (!ps.length || !hs.length) return null;
    return Math.max(...ps.map((p) => { const m = p.getScreenCTM(), q = p.getPointAtLength(0), x = q.x * m.a + q.y * m.c + m.e, y = q.x * m.b + q.y * m.d + m.f; return Math.min(...hs.map(([hx, hy]) => Math.hypot(hx - x, hy - y))); })); })()`);
  const at = await ev(`(() => { const b = document.querySelector('${CZ} .react-flow__pane').getBoundingClientRect(); return { x: Math.round(b.left + b.width * 0.5), y: Math.round(b.top + b.height - 30) }; })()`);
  await mouse('mouseMoved', at.x, at.y, { button: 'none' });
  for (const c of [1, 2]) { await mouse('mousePressed', at.x, at.y, { clickCount: c, buttons: 1 }); await mouse('mouseReleased', at.x, at.y, { clickCount: c }); }
  const menu = await until(`(() => { const m = document.querySelector('${CZ} [data-plan-menu]'); if (!m) return null; const b = m.getBoundingClientRect(); return { x: b.left, y: b.top }; })()`, 3000);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); await sleep(200);
  return { gap, menu: menu ? Math.hypot(menu.x - at.x, menu.y - at.y) : null };
};
const z1 = await measure(); // 배율 1
await ev(`document.documentElement.style.setProperty('--msg-scale', '1.3'), true`);
const z13 = await measure();
await shot('card_editor_scale.png');
await ev(`(() => { const s = document.createElement('style'); s.id = 'k8-off'; s.textContent = '[data-k~=aw-msgs] [data-k~=pl-grid] { zoom: 1 !important; }'; document.head.append(s); return true; })()`);
const zOff = await measure(); // 되돌림을 끈 것 = 어긋남 (이 시험이 문제를 잡는지)
await ev(`document.getElementById('k8-off').remove(); document.documentElement.style.setProperty('--msg-scale', '1'); true`);
r.K8_글자크기_캔버스_자리 = z1.gap != null && z1.gap < 12 && z13.gap != null && Math.abs(z13.gap - z1.gap) < 2 && z13.menu != null && z13.menu < 80 /* 12-14 T8: 메뉴 상자 모양(MENU_BOX) 바뀜 → 위로 뒤집힌 메뉴 모서리까지 ~60 */ && Math.abs(z13.menu - z1.menu) < 3 && (zOff.gap > z1.gap + 4 || zOff.menu > z1.menu + 10);
if (!r.K8_글자크기_캔버스_자리) console.log('K8', { z1, z13, zOff });

ws.close();
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`\n${ok.length}/${keys.length} 통과`);
process.exit(ok.length === keys.length ? 0 : 1);
