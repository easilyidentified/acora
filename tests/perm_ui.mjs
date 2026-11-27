// 승인 메시지·권한 모드 화면 시험 (CDP, headless Edge, docs/specs/batch-perm.md). 진짜 claude 없이 시험 고리로 승인 기록을 넣음
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버(화면 비밀값 UI_SECRET) + 시험 창에서 실행 (dist 서빙)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 UI_SECRET=… [SHOTS=docs/shots/perm] node tests/perm_ui.mjs
// 시험 고리 (localStorage 'acora.test' === '1'): window 'acora:test-live' {convId, approvals} (ConvPane) · 'acora:test-wf-approvals' {workflowId, approvals} (WorkflowTab)
// 항목: 승인 카드(무엇을·경고·자세히·허용·[허용, 다시 묻지 않음]=Claude 제안 있을 때만·거절) · 설정 기본 Mode 5개(Auto → 사이드바 표시) · Workflow 화면 승인 띠 + 실행 기록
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const ag = (await api('POST', '/api/agents', { as: ME, name: '승인화면' + Date.now().toString(36).slice(-4), role: '시험', visibility: 'public' })).agent;
const wf = (await api('POST', '/api/workflows', { as: ME, name: '승인 띠 시험', agentId: ag.id, flow: { nodes: [{ id: 'go', type: 'trigger.manual' }, { id: 'a', type: 'agent', config: { projectId: ag.id, prompt: '요약' } }], edges: [{ from: ['go', 'out'], to: ['a', 'in'] }] } })).workflow;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`); // 승인 머리 (바탕화면 앱 preload 대신)
await go(`${BASE}/?mode=agent`);

// 1. 대화 승인 카드: 한 카드 안에 도구 종류 · 무엇을(what) · 경고 한 줄 · 자세히(접힘) · 허용 · 거절 · 작은 항상 허용. 옛 '도구 사용 확인' 배지 없음
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await sleep(800); // 처음 읽기(GET messages)가 끝난 뒤 흉내 (늦게 온 응답이 승인 목록을 덮지 않게)
const APV = { id: 'APV-t1', status: 'pending', tool: 'Bash', what: '빌드 폴더 지우기', warn: '파일 삭제·덮어쓰기 가능', detail: '{\n "command": "rm -rf build"\n}', always: 'Bash(rm -rf build)', convId: conv.id };
await fire('acora:test-live', { convId: conv.id, approvals: [APV] });
const card = await until(`(() => { const c = document.querySelector('${pane} .apv[data-approval="APV-t1"]'); if (!c) return null; const d = c.querySelector('details');
  return { tool: c.querySelector('.apv-tool')?.textContent, what: c.querySelector('[data-apv-what]')?.textContent, warn: c.querySelector('[data-apv-warn]')?.textContent, hasWarnCls: c.classList.contains('has-warn'),
    folded: !!d && !d.open && /rm -rf build/.test(c.querySelector('[data-apv-detail]')?.textContent || ''), allow: c.querySelector('[data-apv-allow]')?.textContent, deny: c.querySelector('[data-apv-deny]')?.textContent,
    always: c.querySelector('[data-apv-always]')?.textContent, alwaysTip: !!c.querySelector('[data-apv-always]')?.title, old: !!document.querySelector('${pane} .aw-approval'),
    radius: getComputedStyle(c).borderRadius }; })()`);
await shot('1_conv_card.png');
r.카드_무엇을_경고_항상허용 = !!card && card.tool === '명령 실행' && card.what === APV.what && card.warn === APV.warn && card.hasWarnCls && card.folded && card.allow === '허용' && card.deny === '거절'
  && card.always === '허용, 다시 묻지 않음' && card.alwaysTip && !card.old && card.radius === '12px';
if (!r.카드_무엇을_경고_항상허용) console.log({ card });

// 1b. 11-25: 명령 = AI 설명(쉬운 말) + 실제 명령 줄 · 외부 도구 = 서비스 이름 + 동작 (입력 JSON은 자세히로)
await fire('acora:test-live', { convId: conv.id, approvals: [APV, { id: 'APV-t2', status: 'pending', tool: 'PowerShell', what: 'Remove-Item tmp -Recurse', note: '임시 폴더 지우기', convId: conv.id },
  { id: 'APV-t3', status: 'pending', tool: 'mcp__claude_ai_Google_Sheets__get_values', what: '{"spreadsheetId":"x"}', detail: '{"spreadsheetId":"x"}', convId: conv.id }] });
const c2 = await until(`(() => { const a = document.querySelector('${pane} .apv[data-approval="APV-t2"]'), b = document.querySelector('${pane} .apv[data-approval="APV-t3"]'); if (!a || !b) return null;
  return { w2: a.querySelector('[data-apv-what]').textContent, cmd: a.querySelector('[data-apv-cmd]')?.textContent, t3: b.querySelector('.apv-tool').textContent, w3: b.querySelector('[data-apv-what]').textContent, cmd3: !!b.querySelector('[data-apv-cmd]') }; })()`);
r.승인_쉬운말_명령줄 = c2?.w2 === '임시 폴더 지우기' && c2.cmd === 'Remove-Item tmp -Recurse' && c2.t3 === '외부 도구 · Google Sheets' && c2.w3 === 'get values' && !c2.cmd3;
if (!r.승인_쉬운말_명령줄) console.log({ c2 });
await fire('acora:test-live', { convId: conv.id, approvals: [APV] });
await until(`!document.querySelector('${pane} .apv[data-approval="APV-t2"]')`);

// 2. (11-26) [다시 묻지 않음]은 Claude 제안이 있을 때만 (APV-t2엔 없음) · 눌러도 앱 기본 Mode는 그대로 (예전 [항상 허용] = 앱 전체 자동 제거)
const noAlways = await ev(`(() => { const x = document.querySelector('${pane} .apv[data-approval="APV-t1"]'); return !!x && !document.querySelector('${pane} [data-approval="APV-t2"] [data-apv-always]'); })()`);
const before = (await api('GET', '/api/settings/permission')).mode;
await click(`${pane} [data-apv-always]`);
await sleep(600);
const after = (await api('GET', '/api/settings/permission')).mode;
r.다시묻지않음_앱모드그대로 = noAlways && before === 'claude' && after === 'claude';
if (!r.다시묻지않음_앱모드그대로) console.log({ noAlways, before, after });

// 3. 설정 기본 Mode (11-26: Claude Code 설정 · Auto · Manual · Accept edits · Plan): Auto → 사이드바 표시 · Manual → 표시 사라짐
await click('.aw-side-foot .aw-me');
await until(`!!document.querySelector('.aw-me-menu .aw-settings-btn')`);
await click('.aw-me-menu .aw-settings-btn');
const seg0 = await until(`(() => { const b = [...document.querySelectorAll('[data-settings] [data-perm-pick]')]; return b.length === 5 && b.map((x) => x.textContent).join(','); })()`);
await click('[data-settings] [data-perm-pick="auto"]');
const toAuto = await (async () => { for (let i = 0; i < 30; i++) { const m = (await api('GET', '/api/settings/permission')).mode; if (m === 'auto') return m; await sleep(200); } return 'x'; })();
const mark = await until(`(() => { const e = document.querySelector('.aw-side-foot [data-perm-auto]'); return e && { tip: e.title, svg: !!e.querySelector('svg') }; })()`);
await shot('2_auto_mark.png');
await click('[data-settings] [data-perm-pick="manual"]');
const back = await (async () => { for (let i = 0; i < 30; i++) { const m = (await api('GET', '/api/settings/permission')).mode; if (m === 'manual') return m; await sleep(200); } return 'auto'; })();
const markGone = await until(`!document.querySelector('.aw-side-foot [data-perm-auto]')`);
await shot('3_settings.png');
r.설정_기본Mode = seg0 === 'Claude Code 설정,Auto,Manual,Accept edits,Plan' && toAuto === 'auto' && !!mark?.svg && back === 'manual' && !!markGone && !(await ev(`!!document.querySelector('[data-perm-err]')`));
if (!r.설정_기본Mode) console.log({ seg0, toAuto, mark, back, markGone });

// 4. Workflow 화면: 실행 중 승인 대기 → 편집기 위 띠에 승인 메시지 + 실행 기록 탭 '승인 대기'
await fire('mmp:open-wf', { id: wf.id });
const wpane = `[data-pane="wf:${wf.id}"]`;
await until(`document.querySelector('${wpane}')?.style.display === 'flex' && !!document.querySelector('${wpane} .wf-view-runs')`);
await sleep(800); // 처음 승인 목록 읽기가 끝난 뒤 흉내
const WAPV = { id: 'APV-w1', status: 'pending', tool: 'Write', what: 'C:/tmp/a.txt', warn: '파일 수정: C:/tmp/a.txt', workflowId: wf.id, node: 'a', runAt: new Date().toISOString(), detail: '{"file_path":"C:/tmp/a.txt"}' };
await fire('acora:test-wf-approvals', { workflowId: wf.id, approvals: [WAPV] });
const band = await until(`(() => { const b = document.querySelector('${wpane} .wf-apv-band[data-wf-approvals]'); const c = b?.querySelector('.apv[data-approval="APV-w1"]'); if (!c) return null;
  return { tool: c.querySelector('.apv-tool')?.textContent, warn: c.querySelector('[data-apv-warn]')?.textContent, btns: !!c.querySelector('[data-apv-allow]') && !!c.querySelector('[data-apv-deny]'),
    tab: document.querySelector('${wpane} .wf-view-runs')?.textContent, pos: getComputedStyle(b).position }; })()`);
await shot('4_wf_band.png');
r.Workflow_승인띠 = !!band && band.tool === '파일 만들기' && band.warn === WAPV.warn && band.btns && /승인 대기/.test(band.tab || '') && band.pos === 'absolute';
if (!r.Workflow_승인띠) console.log({ band });
await fire('acora:test-wf-approvals', { workflowId: wf.id, approvals: [] });
r.Workflow_띠_사라짐 = !!(await until(`!document.querySelector('${wpane} .wf-apv-band')`));

// 설정 제안 카드 (11-27 보안 규칙 2): agent 글의 proposal → 제목·바뀔 내용·[거절]·[적용] · 없는 제안을 적용하면 오류 한 줄
await fire('mmp:open-conv', { id: conv.id }); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'PROPMSG', authorType: 'agent', author: 'AI', text: '지침 바꾸기', proposal: { id: 'PROP-none', kind: 'update_project', title: '"시험" 설정 바꾸기', lines: ['지침 (전체 교체): 새 지침'], status: 'pending' } } });
const pc = await until(`(() => { const c = document.querySelector('${pane} [data-proposal="PROP-none"]'); return c && c.dataset.status === 'pending' && !!c.querySelector('[data-prop-apply]') && !!c.querySelector('[data-prop-reject]') && c.textContent.includes('새 지침'); })()`);
await shot('perm_proposal.png');
await click(`${pane} [data-proposal="PROP-none"] [data-prop-apply]`);
const pe = await until(`!!document.querySelector('${pane} [data-proposal="PROP-none"] .prop-err')`);
r.제안카드 = !!pc && !!pe;
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
