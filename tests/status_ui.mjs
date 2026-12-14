// 상태 4종 + 알림 2단계 화면 시험 (P6, CDP, headless Edge). 진짜 claude 없음: 시험 서버엔 claude가 없어 보낸 말은 '작업 중 종료' 답 = 실패
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행 (dist 서빙)
//   실행: node tests/run.mjs status_ui   (또는 BASE=… CDP_PORT=… [SHOTS=폴더] node tests/status_ui.mjs)
// 항목: 작업 중(돌기) · 나를 기다림(승인·질문 / workflow 확인 멈춤, 주황) · 끝남(초록, 열면 사라짐) · 실패(빨강, 진짜 서버 길) · 불빛은 '최근 대화' 줄에만 (G1)
//       배지 수 + 누르면 기다리는 대화로 · OS 알림은 나를 기다림·실패만(창 안 볼 때), 끝남은 알림 없음 · 보고 있는 대화는 알림 없음 · 설정 끄면 알림 없음
//       workflow 칩 = 같은 상태 (cur 작업 중 · pause 나를 기다림 · halt 실패 · done 끝남) · Automation 줄 = 같은 상태 (마지막 실행)
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map(), onEvent = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } else if (d.method && onEvent.has(d.method)) onEvent.get(d.method)(d.params); });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (!r.result) { console.log('CDP 오류', r.error, js.slice(0, 200)); return undefined; } if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 창 초점 흉내: window.__focus (document.hasFocus 대신). 알림은 시험 모드에서 window.__acoraNotes에 기록됨 (실제 알림 대신)
const focus = (on) => ev(`window.__focus = ${!!on}; document.hasFocus = () => window.__focus; window.dispatchEvent(new Event('focus')); true`);
const notes = () => ev(`JSON.stringify((window.__acoraNotes || []).map((x) => x.convId + ':' + x.body))`).then((x) => JSON.parse(x || '[]'));
const mark = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.querySelector('[data-status]')?.dataset.status || ''`);
const row = (id) => `[data-k~=aw-side] [data-conv="${id}"]`;
const SUB = '[data-k~=aw-side] [data-conv-sub]:not([inert] *)'; // 펼친 agent 밑 대화 줄 (12-13 T4b: 접힌 칸은 그려 둔 채 inert, 움직임으로 열고 닫음)
const patch = (p) => fire('acora:test-convs', { patch: p });
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await focus(false); // 창을 안 보고 있음
const ag = (await api('POST', '/api/agents', { as: ME, name: '상태시험', role: '', visibility: 'public' })).agent;
const mk = async (title, projectId) => { const c = (await api('POST', '/api/convs', { as: ME, ...(projectId ? { projectId } : {}) })).conv; await api('PATCH', `/api/convs/${c.id}`, { as: ME, title }).catch(() => {}); return c; };
const cW = await mk('작업 중 대화'), cN = await mk('승인 기다림', ag.id), cD = await mk('끝난 대화'), cF = await mk('실패 대화'), cP = await mk('확인 멈춤');
await until(`[${[cW, cN, cD, cF, cP].map((c) => JSON.stringify(row(c.id))).join(',')}].every((s) => document.querySelector(s))`);
await sleep(500);

// 1. 처음 = 아무 표시 없음 · 배지 없음
const m0 = await Promise.all([cW, cN, cD, cF, cP].map((c) => mark(row(c.id))));
r.처음_표시없음_배지없음 = m0.every((x) => x === '') && !(await ev(`!!document.querySelector('[data-needs-badge]')`));
// G1: 메뉴 접힘 때 배지 대신 [펼치기]에 점 — 기다림 0이면 점 없음
const foldDot = async () => { await click('[data-side-fold]'); await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'closed'`); const v = await ev(`(() => { const f = document.querySelector('[data-side-fold]'), d = f.querySelector('[data-needs-dot]'); return { dot: !!d, bg: d ? getComputedStyle(d).backgroundColor : '', tip: f.getAttribute('aria-label'), badge: !!document.querySelector('[data-needs-badge]') }; })()`); await click('[data-side-fold]'); await until(`document.querySelector('[data-k~=app-agent]').dataset.side === 'open'`); return v; };
const fd0 = await foldDot();
r.G1_접힘_기다림0_점없음 = !fd0.dot && !/기다리는 대화/.test(fd0.tip);
if (!r.G1_접힘_기다림0_점없음) console.log(fd0);
if (!r.처음_표시없음_배지없음) console.log({ m0 });

// 2. 작업 중 · 나를 기다림(승인) · 끝남 · 확인 멈춤 (시험 고리) + 실패 (진짜 서버: claude 없음 → '작업 중 종료' 답)
await patch({ [cW.id]: { working: true }, [cN.id]: { pending: 1, pendingAt: iso() }, [cD.id]: { last: { at: iso(2000), failed: false } }, [cP.id]: { run: { status: 'paused', at: 'b', paused: 'a' } } });
await api('POST', `/api/convs/${cF.id}/messages`, { as: ME, text: '안녕' });
await until(`!!document.querySelector(${JSON.stringify(row(cF.id))})?.querySelector('[data-status="failed"]')`, 15000);
const st2 = await ev(`(() => { const g = (id) => { const e = document.querySelector('[data-k~=aw-side] [data-conv="' + id + '"] [data-status]'); return e ? e.dataset.status + '|' + e.getAttribute('aria-label') + '|' + getComputedStyle(e).backgroundColor + '|' + getComputedStyle(e).animationName : ''; };
  return { w: g(${JSON.stringify(cW.id)}), n: g(${JSON.stringify(cN.id)}), d: g(${JSON.stringify(cD.id)}), f: g(${JSON.stringify(cF.id)}), p: g(${JSON.stringify(cP.id)}) }; })()`);
const s = (x) => (x || '').split('|');
r.작업중_돌기_색없음 = s(st2.w)[0] === 'working' && s(st2.w)[3] === 'spin' && /rgba\(0, 0, 0, 0\)|transparent/.test(s(st2.w)[2]) && s(st2.w)[1] === '작업 중';
r.나를기다림_주황_승인 = s(st2.n)[0] === 'needs' && s(st2.n)[1] === '승인·질문이 기다림' && s(st2.n)[2] === 'rgb(242, 163, 58)';
r.나를기다림_workflow확인 = s(st2.p)[0] === 'needs' && s(st2.p)[1] === '워크플로 확인 기다림';
r.끝남_초록 = s(st2.d)[0] === 'done' && s(st2.d)[2] === 'rgb(95, 207, 143)';
r.실패_빨강_진짜서버 = s(st2.f)[0] === 'failed' && s(st2.f)[2] === 'rgb(242, 120, 108)';
if (!(r.작업중_돌기_색없음 && r.나를기다림_주황_승인 && r.나를기다림_workflow확인 && r.끝남_초록 && r.실패_빨강_진짜서버)) console.log(st2);
// G1: agent 줄에는 불빛 없음 · 최근 대화 줄과 agent 아래 대화 줄에는 있음 (12-13 T4b 시안: agent 밑 대화도 상태 표시)
await click(`[data-k~=aw-side] [data-project="${ag.id}"] [data-k~=aw-chev]`);
const subs = await until(`document.querySelectorAll('${SUB}').length`);
r.G1_불빛_agent줄없음 = (await mark(row(cN.id))) === 'needs' && (await mark(`[data-k~=aw-side] [data-project="${ag.id}"]`)) === '' && subs >= 1 && (await mark(`[data-k~=aw-side] [data-conv-sub="${cN.id}"]`)) === 'needs';
await click(`[data-k~=aw-side] [data-project="${ag.id}"] [data-k~=aw-chev]`); // 다시 접음
await until(`!document.querySelector('${SUB}')`);
await shot('status_1_sidebar.png');

// 3. 배지: 나를 기다리는 대화 수 (승인 + 확인 멈춤 = 2) · 누르면 첫 대화 → 다시 누르면 다음 대화
const badge = await ev(`(() => { const b = document.querySelector('[data-needs-badge]'); return b && { t: b.textContent.trim(), tip: b.getAttribute('aria-label'), svg: !!b.querySelector('svg') }; })()`);
await click('[data-needs-badge]');
const j1 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
await click('[data-needs-badge]');
await sleep(300);
const j2 = await ev(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab`);
const order = await ev(`[...document.querySelectorAll('[data-k~=aw-side] [data-k~=aw-convrow]')].map((e) => e.dataset.conv).filter((id) => [${JSON.stringify(cN.id)}, ${JSON.stringify(cP.id)}].includes(id))`);
r.배지_수_누르면이동 = badge?.t === '2' && badge.svg && /나를 기다림/.test(badge.tip) && j1 === `conv:${order[0]}` && j2 === `conv:${order[1]}`;
if (!r.배지_수_누르면이동) console.log({ badge, j1, j2, order });
// G1: 접힘 + 기다림 2 → [펼치기]에 needs 색 점 · 툴팁 '나를 기다리는 대화 2개' · 숫자 배지는 숨음 (펼치면 다시 배지)
const fd2 = await foldDot();
r.G1_접힘_기다림_펼치기점 = fd2.dot && fd2.bg === 'rgb(242, 163, 58)' && / · 나를 기다리는 대화 2개$/.test(fd2.tip) && !fd2.badge && !!(await until(`!!document.querySelector('[data-needs-badge]')`));
if (!r.G1_접힘_기다림_펼치기점) console.log(fd2);

// 4. 알림 (창 안 봄): 나를 기다림·실패·끝남(답 완료, v19 U11) 알림, 작업 중은 알림 없음
const n4 = await notes();
r.알림_나를기다림_실패_끝남 = n4.includes(`${cN.id}:확인이 필요해요`) && n4.includes(`${cP.id}:확인이 필요해요`) && n4.includes(`${cF.id}:실패했어요`) && n4.filter((x) => x === `${cD.id}:답이 끝났어요`).length === 1 && !n4.some((x) => x.startsWith(cW.id));
if (!r.알림_나를기다림_실패_끝남) console.log({ n4 });
// 턴이 끝남(작업 중 → 끝남) = 초록 점 + 알림 한 번 (같은 상태판이 다시 와도 또 안 울림)
const endAt = iso(3000);
await patch({ [cW.id]: { working: false, last: { at: endAt, failed: false } } });
await until(`!!document.querySelector(${JSON.stringify(row(cW.id))})?.querySelector('[data-status="done"]')`);
await until(`(window.__acoraNotes || []).length > ${n4.length}`); await patch({ [cW.id]: { working: false, last: { at: endAt, failed: false } } }); await sleep(400);
const n4b = await notes();
r.턴끝남_알림한번 = n4b.length === n4.length + 1 && n4b.at(-1) === `${cW.id}:답이 끝났어요`;
if (!r.턴끝남_알림한번) console.log({ n4b });

// 5. 보고 있는 대화(창 초점 + 그 대화가 보임)는 알림 없음 · 같은 대화라도 창을 안 보면 알림
await focus(true);
await fire('mmp:open-conv', { id: cN.id });
await until(`document.querySelector('[data-pane="conv:${cN.id}"]')?.style.display === 'flex'`);
await patch({ [cN.id]: { pending: 0 } }); await sleep(300);
await patch({ [cN.id]: { pending: 1, pendingAt: iso() } }); await sleep(400);
const n5a = (await notes()).length;
await focus(false);
await patch({ [cN.id]: { pending: 0 } }); await sleep(300);
await patch({ [cN.id]: { pending: 1, pendingAt: iso() } }); await sleep(400);
const n5b = await notes();
r.보는대화_알림없음_창안보면_알림 = n5a === n4b.length && n5b.length === n4b.length + 1 && n5b.at(-1) === `${cN.id}:확인이 필요해요`;
if (!r.보는대화_알림없음_창안보면_알림) console.log({ n5a, n5b, base: n4b.length });

// 6. 끝남·실패는 열면 사라짐 (창 초점이 있을 때 보이면 본 것) · 열기 전엔 그대로
const beforeOpen = await mark(row(cD.id));
await focus(true);
await click(row(cD.id));
const dGone = await until(`!document.querySelector(${JSON.stringify(row(cD.id))})?.querySelector('[data-status]')`);
await click(row(cF.id));
const fGone = await until(`!document.querySelector(${JSON.stringify(row(cF.id))})?.querySelector('[data-status]')`);
const seenSaved = await ev(`(() => { const s = JSON.parse(localStorage.getItem('acora.convSeen') || '{}'); return !!s[${JSON.stringify(cD.id)}] && !!s._since; })()`);
r.끝남실패_열면사라짐 = beforeOpen === 'done' && !!dGone && !!fGone && seenSaved;
// 다시 읽어도(새로 고침) 본 것은 그대로 안 보임 · 안 본 것(작업 끝남 cW 흉내는 새로 고치면 사라지므로 서버 실패만 확인)
await shot('status_2_opened.png');

// 7. 설정 'OS 알림' 끄면 나를 기다림도 알림 없음 (기본 켬)
await click('[data-k~=aw-me]'); await until(`!!document.querySelector('[data-acct-settings]')`); await click('[data-acct-settings]');
await until(`!!document.querySelector('[data-set-cat="bell"]')`); await click('[data-set-cat="bell"]');
const tog = await until(`(() => { const e = document.querySelector('[data-notify-toggle]'); return e && { on: e.checked, tip: e.closest('[data-set-row]').querySelector('[data-k~=st-k]').title }; })()`);
await click('[data-notify-toggle]');
const off = await ev(`localStorage.getItem('acora.notify')`);
await focus(false);
await patch({ [cN.id]: { pending: 0 } }); await sleep(300);
await patch({ [cN.id]: { pending: 1, pendingAt: iso() } }); await sleep(400);
r.설정끄면_알림없음 = tog?.on === true && /알림/.test(tog.tip) && off === '0' && (await notes()).length === n5b.length;
await click('[data-notify-toggle]');
await shot('status_3_settings.png');
await click('[data-settings-close]'); // 설정 닫기

// 8. workflow 칩 줄 (S3 RunStrip, 시험 고리 acora:test-conv): 끝남 · 지금 · 여기서 확인(pause) · 멈춤(halt) · 멈춘 오류 = 대화 끝 한 줄 [data-plan-error]
const S = (id, name) => ({ id, kind: 'step', name, items: [{ type: 'query', text: name }], pos: { x: 0, y: 0 } });
const plan = { id: 'PLAN-st', by: 'user', createdAt: iso(), nodes: [{ id: 's', kind: 'start' }, S('a', '자료'), S('b', '분석'), S('c', '정리')], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }, { from: ['a', 'out'], to: ['b', 'in'] }, { from: ['b', 'out'], to: ['c', 'in'] }] };
await focus(true);
await fire('mmp:open-conv', { id: cP.id });
const bar = `[data-pane="conv:${cP.id}"] [data-plan-bar]`;
await until(`document.querySelector('[data-pane="conv:${cP.id}"]')?.style.display === 'flex'`);
const run1 = { plans: [plan], run: { planId: plan.id, at: 'b', done: [{ nodeId: 'a' }], status: 'running', startedAt: iso() } };
await fire('acora:test-conv', { convId: cP.id, conv: run1 });
await sleep(1500); await fire('acora:test-conv', { convId: cP.id, conv: run1 }); // 대화를 연 직후 서버에서 다시 읽은 conv가 시험 고리 값을 덮을 수 있음 (전체 시험 중 서버가 바쁠 때) → 읽기가 끝난 뒤 한 번 더
await fire('acora:test-msg', { convId: cP.id, msg: { id: 'ST-st', authorType: 'human', author: ME, text: '[계획 1/3] 자료', planStep: { planId: plan.id, nodeId: 'a', n: 1, N: 3, name: '자료', items: [] }, createdAt: iso() } });
const stOf = `[...document.querySelectorAll('${bar} [data-strip-node]')].map((c) => c.dataset.st || '').join(',')`;
const chips1 = await until(`(() => { const v = ${stOf}; return v.includes('cur') && v; })()`);
await shot('status_4_chips_running.png');
await fire('acora:test-conv', { convId: cP.id, conv: { plans: [plan], run: { planId: plan.id, at: 'c', done: [{ nodeId: 'a' }, { nodeId: 'b' }], status: 'paused', paused: 'b' } } });
const chips2 = await until(`(() => { const v = ${stOf}; return v.includes('pause') && v; })()`);
await fire('acora:test-conv', { convId: cP.id, conv: { plans: [plan], run: { planId: plan.id, at: 'b', done: [{ nodeId: 'a' }], status: 'stopped', error: 'x 오류' } } });
const chips3 = await until(`(() => { const v = ${stOf}; return v.includes('halt') && v; })()`);
const err3 = await until(`document.querySelector('[data-pane="conv:${cP.id}"] [data-plan-error]')?.textContent`, 3000);
r.workflow칩_같은상태 = chips1 === 'done,done,cur,wait' && /^done,done,pause/.test(chips2 || '') && chips3 === 'done,done,halt,wait' && err3 === 'x 오류';
if (!r.workflow칩_같은상태) console.log({ chips1, chips2, chips3, err3 });

// 9. agent 페이지: 대화 목록 · Automation 줄(마지막 실행) = 같은 상태 (가짜 /api/automations, CDP Fetch)
const aconv = await mk('아침 요약', ag.id), mconv = await mk('저녁 요약', ag.id);
const fake = [
  { id: 'AU-run', title: '도는 중', agentId: ag.id, convId: cN.id, when: { rules: [{ every: 'day', at: '08:00' }] }, enabled: true, runs: [{ at: iso(), status: 'running' }], nextAt: null },
  { id: 'AU-err', title: '시작 실패', agentId: ag.id, convId: aconv.id, when: { rules: [{ every: 'hours', n: 3, m: 0 }] }, enabled: true, runs: [{ at: iso(5000), status: 'error' }], nextAt: null },
  { id: 'AU-miss', title: '놓침', agentId: ag.id, convId: mconv.id, when: { rules: [{ every: 'day', at: '08:00' }, { every: 'day', at: '19:00' }] }, enabled: true, runs: [{ at: iso(5000), status: 'missed' }], nextAt: null }, // 12-07: 놓침도 실패 점 + 알림
];
onEvent.set('Fetch.requestPaused', (p) => {
  const body = p.request.method === 'GET' ? { ok: true, automations: fake } : { ok: true };
  call('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
});
await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/automations*', requestStage: 'Request' }] });
await ev(`window.__acoraNotes = []; true`);
await focus(false);
await fire('mmp:sse', { type: 'AUTOMATIONS_UPDATED' });
await fire('mmp:open-project', { id: ag.id });
const pp = `[data-pane="project:${ag.id}"]`;
const auto = await until(`(() => { const g = (id) => document.querySelector('${pp} [data-auto="' + id + '"] [data-status]')?.dataset.status || ''; const a = g('AU-run'), b = g('AU-err'), m = g('AU-miss'); return a && b && m && { a, b, m, mt: document.querySelector('${pp} [data-auto="AU-miss"] [data-status]').getAttribute('aria-label'), mw: document.querySelector('${pp} [data-auto="AU-miss"] [data-auto-when]').textContent, conv: document.querySelector('${pp} [data-pp-conv="${cN.id}"] [data-status]')?.dataset.status || '' }; })()`, 10000);
await shot('status_5_agent_page.png');
const n9 = await notes();
r.agent페이지_Automation_같은상태 = auto?.a === 'needs' && auto.b === 'failed' && n9.includes(`${aconv.id}:실패 · 시작하지 못함`)
  && auto.m === 'failed' && auto.mt.startsWith('놓침 · 예약 시각에 돌지 못함') && auto.mw === '매일 8:00, 19:00' && n9.includes(`${mconv.id}:놓침 · 예약 시각에 돌지 못함`); // 놓침 = 실패 점 + 알림, 알림 본문 = 툴팁 글 (FAILED_TIP, 12-07) · // 대화 줄 불빛은 12-14 T7 시안 v3(AgentPage 대화 줄 StatusMark)로 agent 화면에도 생김 → 보지 않음 (G1 대신)
if (!r.agent페이지_Automation_같은상태) console.log({ auto, n9 });
await call('Fetch.disable');

// 11. 늦게 온 옛 대화 목록 응답은 버림 (마지막 요청 것만) → 깜빡임·알림 없음
const cO = await mk('순서 시험');
await until(`!!document.querySelector(${JSON.stringify(row(cO.id))})`);
await ev(`window.__acoraNotes = []; window.__convCalls = 0; if (!window.__f0) window.__f0 = window.fetch; window.fetch = async (u, o) => {
  const x = await window.__f0(u, o);
  if (!/\\/api\\/convs\\?/.test(String(u))) return x;
  if (++window.__convCalls !== 1) return x;
  const j = await x.json(); for (const c of j.convs) if (c.id === ${JSON.stringify(cO.id)}) { c.pending = 1; c.pendingAt = new Date().toISOString(); } // 옛(틀린) 목록
  await new Promise((r) => setTimeout(r, 1200));
  return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
}; true`);
await focus(false);
await fire('mmp:sse', { type: 'CONV_UPDATED', convId: cO.id }); await sleep(100);
await fire('mmp:sse', { type: 'CONV_UPDATED', convId: cO.id });
let flick = false; for (let t = 0; t < 20; t++) { if ((await mark(row(cO.id))) === 'needs') flick = true; await sleep(100); }
const n11 = await notes();
await ev(`window.fetch = window.__f0; true`);
r.늦은응답_버림_깜빡임알림없음 = (await ev(`window.__convCalls`)) >= 2 && !flick && !n11.some((x) => x.startsWith(cO.id));
if (!r.늦은응답_버림_깜빡임알림없음) console.log({ flick, n11, calls: await ev(`window.__convCalls`) });
// 같은 일(대화 + 상태 + 생긴 시각)은 한 번만 알림: 같은 승인이 사라졌다 다시 보여도 다시 안 알림, 새 승인은 알림
const T = iso();
await patch({ [cO.id]: { pending: 1, pendingAt: T } }); await sleep(400);
await patch({ [cO.id]: { pending: 0 } }); await sleep(300);
await patch({ [cO.id]: { pending: 1, pendingAt: T } }); await sleep(400);
const n11b = (await notes()).filter((x) => x.startsWith(cO.id)).length;
await patch({ [cO.id]: { pending: 1, pendingAt: iso(10) } }); await sleep(400);
const n11c = (await notes()).filter((x) => x.startsWith(cO.id)).length;
r.같은일_알림한번 = n11b === 1 && n11c === 2;
if (!r.같은일_알림한번) console.log({ n11b, n11c });

// 12. 알림 누름 = 다른 화면(Bots)을 보고 있어도 Agent 화면으로 + 그 대화
await click('[data-app-switch]'); await until(`!!document.querySelector('[data-app-item="bots"]')`); await click('[data-app-item="bots"]'); // 12-01: Bots 줄 뺌 → Acora 드롭다운
const inBots = await until(`!!document.querySelector('[data-app-view="bots"]') && document.querySelector('[data-app-view="agent"]').hidden`);
await fire('acora:test-notify-click', { convId: cO.id });
const back = await until(`!document.querySelector('[data-app-view="agent"]').hidden && document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${cO.id}' && document.querySelector('[data-pane="conv:${cO.id}"]')?.style.display === 'flex'`);
r.알림누름_Agent화면으로_그대화 = !!inBots && !!back;

// 13. 오류로 멈춘 workflow = 멈춘 시각(run.endedAt)이 본 시각보다 늦을 때만 나를 기다림, 열면 사라짐 (마지막 AI 글 시각과 무관)
const cH = await mk('오류 멈춤'), cH2 = await mk('예전 오류');
await until(`!!document.querySelector(${JSON.stringify(row(cH2.id))})`);
await patch({ [cH.id]: { run: { status: 'stopped', error: '갈래 판단 못 읽음', at: 'b', endedAt: iso(500) } }, [cH2.id]: { run: { status: 'stopped', error: 'x', at: 'b', endedAt: '2020-01-01T00:00:00.000Z' }, last: null } });
const h1 = await until(`(() => { const e = document.querySelector(${JSON.stringify(row(cH.id))} + ' [data-status]'); return e && e.dataset.status + '|' + e.getAttribute('aria-label'); })()`);
const h2 = await mark(row(cH2.id));
await sleep(600);
await focus(true);
await click(row(cH.id));
const hGone = await until(`!document.querySelector(${JSON.stringify(row(cH.id))})?.querySelector('[data-status]')`);
r.오류멈춤_endedAt기준 = h1 === 'needs|워크플로가 오류로 멈춤' && h2 === '' && !!hGone;
if (!r.오류멈춤_endedAt기준) console.log({ h1, h2, hGone });

// 14. 보고 있는 대화에 새 답 = 초록이 한 번도 안 깜빡임 (보고 있으면 본 것으로 계산)
const cV = await mk('보는 중');
await until(`!!document.querySelector(${JSON.stringify(row(cV.id))})`);
await focus(true);
await click(row(cV.id));
await until(`document.querySelector('[data-pane="conv:${cV.id}"]')?.style.display === 'flex'`);
await sleep(300);
await patch({ [cV.id]: { last: { at: iso(), failed: false } } });
let blink = false; for (let t = 0; t < 15; t++) { if ((await mark(row(cV.id))) !== '') blink = true; await sleep(60); }
// 다른 대화로 옮긴 뒤 새 답 = 초록 (보고 있지 않음)
await click(row(cO.id)); await sleep(400);
await patch({ [cV.id]: { last: { at: iso(1000), failed: false } } });
const vDone = await until(`!!document.querySelector(${JSON.stringify(row(cV.id))})?.querySelector('[data-status="done"]')`);
r.보는대화_초록안깜빡임 = !blink && !!vDone;
if (!r.보는대화_초록안깜빡임) console.log({ blink, vDone });

// 10. 화면 규칙: 상태 표시에 글자 없음(아이콘·점) · 이모지 없음
const rule = await ev(`(() => { const l = [...document.querySelectorAll('[data-status][data-k~=st-mark]')]; return { n: l.length, text: l.some((e) => e.textContent.trim()), tip: l.every((e) => e.getAttribute('aria-label')), emoji: /\\p{Extended_Pictographic}/u.test(document.body.innerText) }; })()`);
r.표시_아이콘만_툴팁 = rule.n > 0 && !rule.text && rule.tip && !rule.emoji;
if (!r.표시_아이콘만_툴팁) console.log(rule);

// 15. G1 '최근 대화' 누름 = agent 트리 반응 없음 (펼침·강조 없음) · agent 아래 대화 줄 누름 = 그 줄 강조 (지금 그대로)
await go(`${BASE}/?mode=agent`); // 직접 펼침·접음 값 없이 (위 1단계에서 누른 값 지움)
await until(`!!document.querySelector(${JSON.stringify(row(cN.id))})`);
await click(row(cN.id));
await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${cN.id}'`);
await sleep(300);
const t15 = await ev(`(() => { const c = document.querySelector('[data-k~=aw-side] [data-project="${ag.id}"] [data-k~=aw-chev]'); return { exp: c.getAttribute('aria-expanded'), sub: document.querySelectorAll('${SUB}').length, recentOn: !!document.querySelector(${JSON.stringify(row(cN.id))} + '[data-k~=on]') }; })()`);
await click(`[data-k~=aw-side] [data-project="${ag.id}"] [data-k~=aw-chev]`); // 직접 펼쳐도 최근 대화에서 연 대화는 강조 없음
await until(`!!document.querySelector('${SUB}[data-conv-sub="${cN.id}"]')`);
const subOn0 = await ev(`document.querySelector('[data-k~=aw-side] [data-conv-sub="${cN.id}"]').matches('[data-k~=on]')`);
await click(`[data-k~=aw-side] [data-conv-sub="${cN.id}"]`);
const subOn1 = await until(`document.querySelector('[data-k~=aw-side] [data-conv-sub="${cN.id}"]')?.matches('[data-k~=on]')`);
r.G1_최근대화누름_트리반응없음 = t15.exp === 'false' && t15.sub === 0 && t15.recentOn && subOn0 === false && !!subOn1;
if (!r.G1_최근대화누름_트리반응없음) console.log({ t15, subOn0, subOn1 });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
