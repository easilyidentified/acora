// 아이콘만 있는 버튼 시험 (v6 U4, CDP · headless Edge). 계획 docs/specs/next-build-v6.md U4
// 화면에 보이는 '글자 없이 아이콘(svg)만 있는 버튼'을 모두 훑음 → 새 버튼이 생겨도 걸림 (목록 없음)
//   B1 모두 아이콘 버튼 클래스 하나(.ib) · 테두리 0 · B2 켜짐 = accent-soft 바탕 한 가지
//   빼는 것 = 다른 종류: 채운 주 행동(바탕 = accent: 보내기 · .pl-ib.pri 실행) · 둥근 손잡이(모서리 50%: 노드 깃발·끼우기 + · 첨부 칩 ×) · 진행 줄 접기 탭([data-plan-fold], 줄 테두리가 이어진 손잡이)
//   화면 = agent 페이지 · 대화(내 말 · 아티팩트 옆 창 · workflow 카드) · Workflows
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs icon_button_ui
import fs from 'node:fs';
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 화면 훑기: 보이는 아이콘만 버튼 → 클래스·테두리·켜짐 바탕. 색 비교는 토큰을 같은 방식으로 계산한 값과
const SCAN = `(() => {
  const probe = (v) => { const d = document.createElement('div'); d.style.background = 'var(' + v + ')'; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; };
  const acc = probe('--a-accent'), soft = probe('--a-accent-soft');
  const seen = (b) => { const x = b.getBoundingClientRect(), s = getComputedStyle(b); return x.width > 0 && x.height > 0 && s.visibility !== 'hidden' && !b.closest('[inert]'); };
  const out = { n: 0, noIb: [], border: [], on: [], onBad: [], open: [], openBad: [] };
  for (const b of document.querySelectorAll('button')) {
    if (!seen(b) || !b.querySelector('svg') || b.textContent.trim() || b.querySelector('img')) continue; // 그림(로고 d5cbdae) 단추 = 아이콘 단추 아님
    const s = getComputedStyle(b);
    if (s.backgroundColor === acc || s.borderTopLeftRadius === '50%' || parseFloat(s.borderTopLeftRadius) >= b.getBoundingClientRect().height / 2) continue; // 다른 종류 (채운 주 행동 · 둥근 알약)
    const name = b.className + ' ' + Object.keys(b.dataset).join(',');
    out.n++;
    if (!b.matches('[data-k~=ib]')) out.noIb.push(name);
    if (['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s['border' + k + 'Width']) > 0)) out.border.push(name);
    if (b.getAttribute('aria-pressed') === 'true') { out.on.push(name); if (s.backgroundColor !== soft) out.onBad.push(name + ' ' + s.backgroundColor); }
    // v9 L: 보이는 것·크기만 바꾸는 단추(aria-expanded, 떠 있는 메뉴 아님) = 열려 있어도 켜짐 색 없음
    if (b.getAttribute('aria-expanded') === 'true' && !b.hasAttribute('aria-haspopup')) { out.open.push(name); if (s.backgroundColor === soft) out.openBad.push(name); }
  }
  return out;
})()`;
const okScan = (x) => !!x && x.n > 0 && !x.noIb.length && !x.border.length && !x.onBad.length && !x.openBad.length;

// 준비: agent + 저장된 html 아티팩트 · 대화 (내 말 · 아티팩트 답 · workflow 카드)
const AG = (await api('POST', '/api/agents', { as: ME, name: '아이콘' + Date.now().toString(36).slice(-4), role: '' })).agent;
await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: '표', html: '<!DOCTYPE html><html><body><p>표</p></body></html>' });
const C = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.artifactPanel'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);

// B1a agent 페이지 (맨 위 줄 · 왼쪽 메뉴 · 커버 · 작업 폴더 · 아티팩트 줄)
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${AG.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${AG.id}"]`);
await until(`!!document.querySelector('[data-pane="project:${AG.id}"] [data-k~=pp-dashrow]')`); await sleep(600);
const s1 = await ev(SCAN);
await shot('icon_1_agent.png');
r.B1_agent페이지 = okScan(s1);
if (!r.B1_agent페이지) console.log('agent 페이지', s1);

// B1b 대화: 내 말(복사) · 아티팩트 옆 창 머리(크게 · 기본 앱 · 메모 · AI 패널 · 닫기) · workflow 카드 도구 줄
const art = ['결과예요', '', '```artifact title="결과지" display="panel"', '<!DOCTYPE html><html><body><h1>결과지</h1></body></html>', '```'].join('\n');
const A1 = (await api('POST', `/api/convs/${C.id}/messages/_test`, { as: ME, text: art })).message;
await fire('mmp:open-conv', { id: C.id });
const cp = `[data-pane="conv:${C.id}"]`, W = `${cp} [data-k~=aw-artpanel] [data-art-panel]`;
await until(`document.querySelector('${cp}')?.style.display === 'flex'`); await sleep(400);
const plan = { nodes: [{ id: 'a', kind: 'step', name: '모으기', items: [{ type: 'query', text: '자료 모으기' }] }, { id: 'b', kind: 'step', name: '정리', items: [{ type: 'query', text: '정리' }] }], edges: [{ from: ['a', 'out'], to: ['b', 'in'] }] };
await fire('acora:test-msg', { convId: C.id, msg: { id: 'IB-H', authorType: 'human', author: ME, text: '정리해 줘' } });
await fire('acora:test-msg', { convId: C.id, msg: { id: 'IB-W', authorType: 'agent', author: 'AI', text: '', parts: [{ type: 'workflow', title: '조사', plan }] } });
await until(`!!document.querySelector('${cp} [data-msg="${A1?.id}"] [data-art-card]') && !!document.querySelector('${cp} [data-msg="IB-W"] [data-ui-workflow]')`);
await click(`${cp} [data-msg="${A1.id}"] [data-art-card]`);
await until(`!!document.querySelector('${W} iframe') && !!document.querySelector('${W} [data-panel-toggle]')`); await sleep(400);
await ev(`document.querySelector('${cp} [data-msg="IB-W"]')?.scrollIntoView({ block: 'center' }), true`); await sleep(400);
// 아래 줄(복사·시간)은 올렸을 때만 보임 → 내 말 줄에 마우스
const hb = await ev(`(() => { const b = document.querySelector('${cp} [data-msg="IB-H"]')?.getBoundingClientRect(); return b && { x: Math.round(b.right - 30), y: Math.round(b.top + b.height / 2) }; })()`);
if (hb) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hb.x, y: hb.y });
await sleep(300);
const s2 = await ev(SCAN);
const want2 = await ev(`(() => { const w = document.querySelector('${W}'), c = document.querySelector('${cp} [data-msg="IB-W"] [data-ui-workflow]');
  return !!w.querySelector('[data-k~=ib][data-memo-toggle]') && !!w.querySelector('[data-k~=ib][data-panel-toggle]') && !!c.querySelector('button[data-k~=ib][data-k~=pl-ib]') && !!document.querySelector('${cp} [data-msg="IB-H"] [data-k~=ib][data-msg-copy]'); })()`);
await shot('icon_2_conv.png');
r.B1_대화_아티팩트_카드 = okScan(s2) && !!want2;
if (!r.B1_대화_아티팩트_카드) console.log('대화', s2, want2);

// B2 켜짐 한 가지: 메모 켬(aria-pressed) → accent-soft 바탕 · AI 패널 열림(aria-expanded) → 색 없음 (v9 L)
const pressedOf = (k) => `document.querySelector('${W} [data-${k}-toggle]')?.getAttribute(${JSON.stringify(k === 'panel' ? 'aria-expanded' : 'aria-pressed')}) === 'true'`;
await click(`${W} [data-memo-toggle]`);
await until(pressedOf('memo'), 3000);
const s3 = await ev(SCAN);
await click(`${W} [data-memo-toggle]`);
await until(`!(${pressedOf('memo')})`, 3000);
if (!(await ev(pressedOf('panel')))) await click(`${W} [data-panel-toggle]`);
await until(pressedOf('panel'), 3000);
const s4 = await ev(SCAN);
r.B2_켜짐_accent_soft = okScan(s3) && s3.on.some((x) => x.includes('memoToggle')) && okScan(s4) && s4.open.some((x) => x.includes('panelToggle')) && !s4.on.some((x) => x.includes('panelToggle'));
if (!r.B2_켜짐_accent_soft) console.log('켜짐', s3, s4);

// B1c Workflows 화면 (카드 아이콘 · 머리 + · 도우미 · 저장 켬)
await click('[data-side-workflows]');
const P = '[data-pane="page:workflows"]';
await until(`document.querySelectorAll('${P} [data-wf-card]').length >= 1`); await click(`${P} [data-wf-card]`); // 저장 = 상세 팝업 머리 (12-14 T9)
await until(`!!document.querySelector('${P} [data-wf-save]')`);
if (!(await ev(`document.querySelector('${P} [data-wf-save]').getAttribute('aria-pressed') === 'true'`))) await click(`${P} [data-wf-save]`);
await until(`document.querySelector('${P} [data-wf-save]')?.getAttribute('aria-pressed') === 'true'`, 3000); await sleep(300);
const s5 = await ev(SCAN);
await shot('icon_3_workflows.png');
r.B1_Workflows = okScan(s5) && s5.on.some((x) => x.includes('wfSave'));
if (!r.B1_Workflows) console.log('Workflows', s5);
await click(`${P} [data-wf-save]`); await click(`${P} [data-wf-close]`);

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
