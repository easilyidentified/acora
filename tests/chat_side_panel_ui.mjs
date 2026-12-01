// 채팅 옆 패널 화면 시험 (12-01 E, CDP headless Edge · run.mjs 화면 서버). 진짜 엔진 없음: 하위 agent = 시험 고리 POST /api/convs/:id/agents/_test (엔진 이벤트와 같은 agentEvent) · 답 글 = 'acora:test-msg'
// P1 대화 머리 오른쪽 위 아이콘 → 오른쪽 패널 (~400px, 대화는 그대로 보임) · 열림 기억 (다시 읽어도 열림)
// P2 하위 agent가 돌면 아이콘에 점 · 끝나면 사라짐
// P3 Sub Agent: 목록 3줄까지 보이고 스크롤 · 기본 = 도는 것 · 줄 누르면 고름 · 제목 줄 '대화 · 설명 · 종류 · 상태' · 대화 그대로 (지시·글·도구 한 줄) · 입력칸 없음
// P4 아티팩트: '이 대화'(답 안 블록) · '<agent> agent'(저장한 것) · 목록/갤러리 (기억, 갤러리 미리보기 = 격리 iframe) · 누르면 패널 안 보기 · ← 목록 · [크게] = 아티팩트 탭 · × 닫기
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

const ME = '@나';
const AG = (await api('POST', '/api/agents', { as: ME, name: '조사원' + Date.now().toString(36).slice(-4), role: '' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const DB = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: '주간 업계 소식', html: '<!DOCTYPE html><html><body><h1 id="h">주간 소식</h1></body></html>' })).dashboard;
const feed = (events) => api('POST', `/api/convs/${conv.id}/agents/_test`, { as: ME, events });
const open = () => ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`, panel = `${pane} [data-side-panel]`, btn = `${pane} [data-side-toggle]`;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.chatSidePanel'); localStorage.removeItem('acora.chatSidePanel.view'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await open();
r.대화탭 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${btn}')`));

// P1 열기 · 크기 · 기억
r.P1_처음닫힘 = await ev(`!document.querySelector('${panel}') && document.querySelector('${btn}').getAttribute('aria-pressed') === 'false'`);
await click(btn);
const geo = await until(`(() => { const p = document.querySelector('${panel}'), c = document.querySelector('${pane} .aw-chat'); if (!p) return null; const a = p.getBoundingClientRect(), b = c.getBoundingClientRect(); return { w: Math.round(a.width), chatW: Math.round(b.width), right: b.right <= a.left + 1 }; })()`);
r.P1_열림_400 = !!geo && Math.abs(geo.w - 400) <= 2 && geo.chatW > 400 && geo.right;
await go(`${BASE}/?mode=agent`); await open();
r.P1_기억 = !!(await until(`!!document.querySelector('${panel}') && document.querySelector('${btn}').getAttribute('aria-pressed') === 'true'`));

// P2·P3 하위 agent 네 개 (셋 끝남 · 하나 도는 중)
r.P2_점없음 = await ev(`!document.querySelector('${btn} [data-side-dot]')`);
const start = (i, type, desc) => ['agent_start', { id: `t${i}`, toolUseId: `tu${i}`, type, description: desc, prompt: `${desc} 해 줘`, background: true }];
await feed([start(1, 'general-purpose', 'A사 가격표 조사'), start(2, 'general-purpose', 'B사 가격표 조사'), start(3, 'Explore', '업계 평균 가격 찾기'), start(4, 'general-purpose', 'C사 가격표 조사'),
  ['agent_message', { id: 't2', role: 'assistant', blocks: [{ type: 'text', text: 'B사 요금 페이지부터 찾아볼게요.' }, { type: 'tool', name: 'WebSearch', input: 'B사 요금제 2026' }] }],
  ['agent_message', { id: 't2', role: 'user', blocks: [{ type: 'result', text: '기본 29,000원', isError: false }] }],
  ['agent_message', { id: 't2', role: 'assistant', blocks: [{ type: 'text', text: '기본 29,000원이에요.' }] }],
  ['agent_update', { id: 't1', status: 'done' }], ['agent_end', { id: 't2', status: 'done', summary: '29,000원' }], ['agent_update', { id: 't3', status: 'done' }]]);
r.P2_점 = !!(await until(`!!document.querySelector('${btn} [data-side-dot]')`));
const lst = await until(`(() => { const l = document.querySelector('${panel} [data-agent-list]'); if (!l || l.querySelectorAll('[data-agent-row]').length !== 4 || !l.querySelector('[data-agent-row="t3"] [data-agent-dot="done"]')) return null; /* 마지막 이벤트까지 반영된 뒤 */ const row = l.querySelector('[data-agent-row]').getBoundingClientRect().height;
  return { ch: l.clientHeight, sh: l.scrollHeight, row, on: l.querySelector('[aria-pressed="true"]')?.dataset.agentRow, spin: !!l.querySelector('[data-agent-row="t4"] [data-agent-dot="running"]'), done: !!l.querySelector('[data-agent-row="t1"] [data-agent-dot="done"]'), tab: document.querySelector('${panel} [data-side-tab="agents"]').textContent }; })()`);
r.P3_세줄스크롤 = !!lst && lst.sh > lst.ch && lst.ch >= lst.row * 3 && lst.ch < lst.row * 4;
r.P3_상태점_기본도는것 = !!lst && lst.on === 't4' && lst.spin && lst.done && /Sub Agent\s*4/.test(lst.tab);
r.P3_제목_도는것 = !!(await until(`(() => { const t = document.querySelector('${panel} [data-agent-title]')?.textContent || ''; return t.includes('대화') && t.includes('C사 가격표 조사') && t.includes('general-purpose') && t.includes('도는 중'); })()`));
await click(`${panel} [data-agent-row="t2"]`);
const tr = await until(`(() => { const t = document.querySelector('${panel} [data-agent-title]')?.textContent || '', x = document.querySelector('${panel} [data-agent-transcript]');
  if (!t.includes('B사')) return null; return { t, me: x.querySelector('.csp-me')?.textContent, text: x.textContent, tool: x.querySelector('[data-agent-tool]')?.textContent, on: document.querySelector('${panel} [data-agent-row="t2"]').getAttribute('aria-pressed') }; })()`);
r.P3_고르기_제목 = !!tr && tr.on === 'true' && tr.t.includes('B사 가격표 조사') && tr.t.includes('general-purpose') && tr.t.includes('끝남');
r.P3_대화그대로 = !!tr && tr.me === 'B사 가격표 조사 해 줘' && tr.text.includes('B사 요금 페이지부터') && tr.text.includes('기본 29,000원이에요.') && (tr.tool || '').includes('B사 요금제 2026');
r.P3_읽기만 = await ev(`!document.querySelector('${panel} textarea, ${panel} input, ${panel} [contenteditable="true"]')`);
await feed([['agent_update', { id: 't4', status: 'done' }]]);
r.P2_끝나면점사라짐 = !!(await until(`!document.querySelector('${btn} [data-side-dot]')`));

// P4 아티팩트
const ART = ['표를 만들었어요', '', '```artifact title="경쟁사 가격 비교"', '<!DOCTYPE html><html><body><h1>비교</h1></body></html>', '```'].join('\n');
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MA1', authorType: 'agent', author: 'AI', text: ART, createdAt: new Date().toISOString() } })} })); true`);
await click(`${panel} [data-side-tab="arts"]`);
const g = await until(`(() => { const c = document.querySelector('${panel} [data-art-group="conv"]'), a = document.querySelector('${panel} [data-art-group="agent"]'); if (!c || !a) return null;
  return { conv: c.textContent, agent: a.textContent, cLbl: c.querySelector('.csp-lbl')?.textContent, aLbl: a.querySelector('.csp-lbl')?.textContent, tab: document.querySelector('${panel} [data-side-tab="arts"]').textContent }; })()`);
r.P4_두묶음 = !!g && g.cLbl === '이 대화' && g.conv.includes('경쟁사 가격 비교') && g.aLbl === `${AG.name} agent` && g.agent.includes('주간 업계 소식') && !g.agent.includes('경쟁사') && /아티팩트\s*2/.test(g.tab);
await click(`${panel} [data-art-viewmode="gallery"]`);
const gal = await until(`(() => { const cards = document.querySelectorAll('${panel} .csp-grid .csp-card'); const fs = [...document.querySelectorAll('${panel} .csp-thumb iframe')]; if (cards.length !== 2 || fs.length !== 2) return null;
  return { n: cards.length, frames: fs.length, sandbox: fs.every((f) => f.getAttribute('sandbox') === 'allow-scripts'), raw: fs.some((f) => (f.getAttribute('src') || '').includes('/api/dashboards/${DB.id}/raw')), srcdoc: fs.some((f) => (f.getAttribute('srcdoc') || '').includes('Content-Security-Policy')), ls: localStorage.getItem('acora.chatSidePanel.view') }; })()`);
r.P4_갤러리_미리보기 = !!gal && gal.frames === 2 && gal.sandbox && gal.raw && gal.srcdoc && gal.ls === 'gallery';
await click(`${panel} [data-art-item="MA1:1"]`);
r.P4_패널안보기_블록 = !!(await until(`(() => { const v = document.querySelector('${panel} [data-art-view="MA1:1"]'); return !!v && !!v.querySelector('iframe.cm-art-frame[sandbox="allow-scripts"]') && !v.querySelector('[data-art-big]'); })()`));
await click(`${panel} [data-art-back]`);
r.P4_뒤로_갤러리기억 = !!(await until(`!document.querySelector('${panel} [data-art-view]') && !!document.querySelector('${panel} .csp-grid')`));
await click(`${panel} [data-art-item="${DB.id}"]`);
r.P4_패널안보기_저장본 = !!(await until(`(() => { const f = document.querySelector('${panel} [data-art-view="${DB.id}"] iframe.csp-view-frame'); return !!f && f.getAttribute('sandbox') === 'allow-scripts' && f.getAttribute('src').includes('/api/dashboards/${DB.id}/raw'); })()`));
await click(`${panel} [data-art-big]`);
r.P4_크게_아티팩트탭 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'dash:${DB.id}'`));
await open(); await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${panel}')`); // 크게 = 지금 탭에서 아티팩트 → 대화 다시 열기
await click(`${panel} [data-side-close]`);
r.P4_닫기 = !!(await until(`!document.querySelector('${panel}') && localStorage.getItem('acora.chatSidePanel') === '0'`));

await ev(`localStorage.removeItem('acora.chatSidePanel'); localStorage.removeItem('acora.chatSidePanel.view'); true`); // 다른 화면 시험에 영향 없게
console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
