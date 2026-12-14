// 채팅 옆 패널 화면 시험 (12-01 E, CDP headless Edge · run.mjs 화면 서버). 진짜 엔진 없음: 하위 agent = 시험 고리 POST /api/convs/:id/agents/_test (엔진 이벤트와 같은 agentEvent) · 답 글 = 'acora:test-msg'
// P1 대화 머리 오른쪽 위 아이콘 → 오른쪽 패널 (~400px, 대화는 그대로 보임) · 열림 기억 (다시 읽어도 열림)
// P2 하위 agent가 돌면 아이콘에 점 · 끝나면 사라짐
// P3 Sub Agent: 목록 3줄까지 보이고 스크롤 · 기본 = 도는 것 · 줄 누르면 고름 · 제목 줄 '대화 · 설명 · 종류 · 상태' · 대화 그대로 (지시·글·도구 한 줄) · 입력칸 없음
// P4 아티팩트: '이 대화'(답 안 블록) · '<agent> agent'(저장한 것) · 목록/갤러리 (기억, 갤러리 미리보기 = 격리 iframe) · × 닫기
// T4 (12-02) 탭 순서 btw · 아티팩트 · Sub Agent, 처음 탭 = Sub Agent · T8 아티팩트 탭 = 목록 → 누르면 이 탭 안에서 하나 (‹ = 목록, 대화와 같은 여는 길, 12-14 S1 B-U2)
// K1 (12-14 S1) 오른쪽 상자: 늘 마운트 · 닫힘 = inert + 폭 0 · 열림 폭 = clamp(380, 대화 칸 46%, 620) · 폭 움직임 0.25초 · 대화 상자가 같이 줄어듦 · 점 = 닫혔을 때만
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
const SHOTS = process.env.SHOTS;
const shot = async (name) => { if (!SHOTS) return; const fs = await import('node:fs'); fs.mkdirSync(SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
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
const shut = `!!document.querySelector('${panel}')?.closest('[inert]')`, shown = `!!document.querySelector('${panel}') && !document.querySelector('${panel}').closest('[inert]')`;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.chatSidePanel'); localStorage.removeItem('acora.chatSidePanel.view'); localStorage.removeItem('acora.chatSidePanel.tab'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await open();
r.대화탭 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${btn}')`));

// P1 열기 · 크기 · 기억
// U6 (M1 P1 P2, 시안 Chat): 글 열 720 · 사이 24 · 위 16 아래 32 · 입력칸 720 · 입력칸 둘레 아래 20
const u6 = await ev(`(() => { const m = getComputedStyle(document.querySelector('${pane} [data-k~=aw-msgs]')), w = getComputedStyle(document.querySelector('${pane} [data-k~=aw-composer-wrap]')), c = getComputedStyle(document.querySelector('${pane} [data-k~=aw-composer-wrap] [data-composer]'));
  return { mw: m.maxWidth, gap: m.rowGap, pt: m.paddingTop, pb: m.paddingBottom, wpb: w.paddingBottom, wpt: w.paddingTop, cw: c.maxWidth }; })()`);
r.U6_글720_사이24_입력칸720 = u6?.mw === '720px' && u6.gap === '24px' && u6.pt === '16px' && u6.pb === '32px' && u6.wpb === '20px' && u6.wpt === '0px' && u6.cw === '720px';
if (!r.U6_글720_사이24_입력칸720) console.log('U6', u6);
r.P1_처음닫힘 = await ev(`${shut} && document.querySelector('${btn}').getAttribute('aria-expanded') === 'false'`);
const k1c = await ev(`(() => { const p = document.querySelector('${panel}'), w = p.closest('[inert]'), c = document.querySelector('${pane} [data-k~=aw-chat]').getBoundingClientRect(), pn = document.querySelector('${pane}').getBoundingClientRect(); window.__csp = p; return { w: w.getBoundingClientRect().width, tr: getComputedStyle(w).transitionProperty, full: Math.abs(c.width - pn.width) <= 1 }; })()`);
r.K1_닫힘_폭0_대화꽉 = k1c?.w === 0 && k1c.tr === 'width' && k1c.full;
await click(btn);
const geo = await until(`(() => { const p = document.querySelector('${panel}'), c = document.querySelector('${pane} [data-k~=aw-chat]'); if (!p || p.closest('[inert]')) return null; const a = p.getBoundingClientRect(), b = c.getBoundingClientRect(), pw = document.querySelector('${pane}').getBoundingClientRect().width; return { w: Math.round(a.width), want: Math.round(Math.min(620, Math.max(380, pw * 0.46))), gap: Math.round(a.left - b.right), chatW: Math.round(b.width), same: p === window.__csp, kids: document.querySelector('${pane} [data-k~=aw-convwrap]').children.length }; })()`);
r.P1_열림_폭 = !!geo && Math.abs(geo.w - geo.want) <= 2 && geo.gap === 8 && geo.chatW > 400;
r.K1_늘마운트_두상자 = !!geo && geo.same && geo.kids === 2;
if (!r.P1_열림_폭 || !r.K1_늘마운트_두상자) console.log("P1 geo", geo);
r.T4_탭순서_처음btw = await ev(`[...document.querySelectorAll('${panel} [data-side-tab]')].map((b) => b.dataset.sideTab).join() === 'btw,arts,agents' && document.querySelector('${panel} [aria-selected="true"]')?.dataset.sideTab === 'btw'`); // v10 A1
await go(`${BASE}/?mode=agent`); await open();
r.P1_기억 = !!(await until(`${shown} && document.querySelector('${btn}').getAttribute('aria-expanded') === 'true'`));

// P2·P3 하위 agent 네 개 (셋 끝남 · 하나 도는 중)
r.P2_점없음 = await ev(`!document.querySelector('${btn} [data-side-dot]')`);
const start = (i, type, desc) => ['agent_start', { id: `t${i}`, toolUseId: `tu${i}`, type, description: desc, prompt: `${desc} 해 줘`, background: true }];
await feed([start(1, 'general-purpose', 'A사 가격표 조사'), start(2, 'general-purpose', 'B사 가격표 조사'), start(3, 'Explore', '업계 평균 가격 찾기'), start(4, 'general-purpose', 'C사 가격표 조사'),
  ['agent_message', { id: 't2', role: 'assistant', blocks: [{ type: 'text', text: 'B사 요금 페이지부터 찾아볼게요.' }, { type: 'tool', name: 'WebSearch', input: 'B사 요금제 2026' }] }],
  ['agent_message', { id: 't2', role: 'user', blocks: [{ type: 'result', text: '기본 29,000원', isError: false }] }],
  ['agent_message', { id: 't2', role: 'assistant', blocks: [{ type: 'text', text: '기본 29,000원이에요.' }] }],
  ['agent_update', { id: 't1', status: 'done' }], ['agent_end', { id: 't2', status: 'done', summary: '29,000원' }], ['agent_update', { id: 't3', status: 'done' }]]);
r.P2_열림_점없음 = !!(await until(`!!document.querySelector('${panel} [data-side-tab="agents"] [data-tab-dot]')`)) && await ev(`!document.querySelector('${btn} [data-side-dot]')`); // 시안: 열려 있으면 탭의 점만
await click(btn);
r.P2_점 = !!(await until(`${shut} && !!document.querySelector('${btn} [data-side-dot]')`));
await click(btn); await until(shown);
await click(`${panel} [data-side-tab="agents"]`); // v10 A1: 기본 탭이 btw → Sub Agent 탭으로
const lst = await until(`(() => { const l = document.querySelector('${panel} [data-agent-list]'); if (!l || l.querySelectorAll('[data-agent-row]').length !== 4 || !l.querySelector('[data-agent-row="t3"] [data-agent-dot="done"]')) return null; /* 마지막 이벤트까지 반영된 뒤 */ const row = l.querySelector('[data-agent-row]').getBoundingClientRect().height;
  return { ch: l.clientHeight, sh: l.scrollHeight, row, on: l.querySelector('[aria-pressed="true"]')?.dataset.agentRow, spin: !!l.querySelector('[data-agent-row="t4"] [data-agent-dot="running"]'), done: !!l.querySelector('[data-agent-row="t1"] [data-agent-dot="done"]'), tab: document.querySelector('${panel} [data-side-tab="agents"]').textContent, tabDot: !!document.querySelector('${panel} [data-side-tab="agents"] [data-tab-dot]') }; })()`);
r.P3_세줄스크롤 = !!lst && lst.sh > lst.ch && lst.ch >= lst.row * 3 && lst.ch < lst.row * 4;
r.P3_상태점_기본도는것 = !!lst && lst.on === 't4' && lst.spin && lst.done && lst.tab === 'Sub agent' && lst.tabDot; // 12-14 T6 시안: 숫자 없음 · 도는 중이면 점
r.P3_제목_도는것 = !!(await until(`(() => { const h = document.querySelector('${panel} [data-agent-title]'); return h?.textContent === 'C사 가격표 조사' && !!h.querySelector('[data-agent-stop="t4"]'); })()`)); // 12-14 T6 시안: 제목 = 설명 + 멈추기
await click(`${panel} [data-agent-row="t2"]`);
const tr = await until(`(() => { const t = document.querySelector('${panel} [data-agent-title]')?.textContent || '', x = document.querySelector('${panel} [data-agent-transcript]');
  if (!t.includes('B사')) return null; return { t, me: x.querySelector('[data-k~=csp-me]')?.textContent, text: x.textContent, tool: x.querySelector('[data-agent-tool]')?.textContent, on: document.querySelector('${panel} [data-agent-row="t2"]').getAttribute('aria-pressed') }; })()`);
r.P3_고르기_제목 = !!tr && tr.on === 'true' && tr.t === 'B사 가격표 조사' && !(await ev(`!!document.querySelector('${panel} [data-agent-stop]')`));
r.P3_대화그대로 = !!tr && tr.me === 'B사 가격표 조사 해 줘' && tr.text.includes('B사 요금 페이지부터') && tr.text.includes('기본 29,000원이에요.') && (tr.tool || '').includes('B사 요금제 2026');
r.P3_읽기만 = await ev(`!document.querySelector('${panel} textarea, ${panel} input, ${panel} [contenteditable="true"]')`);
await feed([['agent_update', { id: 't4', status: 'done' }]]);
await until(`!document.querySelector('${panel} [data-tab-dot]')`); await click(btn);
r.P2_끝나면점사라짐 = !!(await until(`${shut} && !document.querySelector('${btn} [data-side-dot]')`));
await click(btn); await until(shown);

// P5 (v19 E) 새 맥락 노드 줄 (agent_start의 node {n, engine, model, effort}): 노드 이름 · n단계 · 모델 칩 (엔진 시그니처 색 + 생각 깊이) · 제목 줄에도 칩 · 보통 하위 agent 줄 = 칩 없음 · 칩은 줄 안 (걸린 시간과 안 겹침)
await ev(`window.dispatchEvent(new CustomEvent('acora:test-engines', { detail: [{ id: 'claude', label: 'Claude Code', short: 'Claude', color: { text: '#EE9A7D', dot: '#D97757' }, installed: true, models: [{ id: 'default', label: 'Default', desc: 'Opus 5.5', efforts: ['low', 'medium', 'high'] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '빠름', efforts: ['low', 'medium', 'high'] }] },   { id: 'codex', label: 'Codex', short: 'Codex', color: { text: '#3FC59D', dot: '#10A37F' }, installed: true, models: [{ id: 'gpt-x', label: 'GPT X', desc: '', efforts: ['low', 'high'] }] }] })), true`);
await feed([['agent_start', { id: 'n1', toolUseId: '', type: '', description: '가격 정리', prompt: '가격 변동을 표로 계산', background: false, node: { n: 2, engine: 'codex', model: 'gpt-x', effort: 'high' } }]]);
await until(`!!document.querySelector('${panel} [data-agent-row="n1"]')`); await click(`${panel} [data-agent-row="n1"]`); await ev(`document.querySelector('${panel} [data-agent-row="n1"]').scrollIntoView({ block: 'nearest' }), true`); // 앞에서 t2를 골라 둠 → 노드 줄을 고름
const chipAt = (sel) => `(() => { const k = document.querySelector('${sel}'); return k ? { name: k.querySelector('[data-mm-chip-model]')?.textContent, color: getComputedStyle(k.querySelector('[data-mm-chip-model]')).color, eff: k.querySelector('[data-mm-chip-effort]')?.textContent || '', size: getComputedStyle(k).fontSize } : null; })()`;
const nrow = await until(`(() => { const row = document.querySelector('${panel} [data-agent-row="n1"]'), tx = row?.querySelector('[data-agent-node="2"]'), k = tx?.querySelector('[data-k~=mm-chip]'); if (!k?.querySelector('[data-mm-chip-model]')?.textContent) return null;
  const a = k.getBoundingClientRect(), m = row.querySelector('[data-k~=csp-agr-m]').getBoundingClientRect(), b = row.getBoundingClientRect();
  return { title: tx.querySelector('b').textContent, sub: tx.children[1].textContent, h: Math.round(b.height), inside: a.width > 0 && a.left >= b.left && a.right <= (m.width ? m.left : b.right) && a.top >= b.top && a.bottom <= b.bottom,
    on: row.getAttribute('aria-pressed'), plain: !document.querySelector('${panel} [data-agent-row="t2"] [data-k~=mm-chip]') && !document.querySelector('${panel} [data-agent-row="t2"] [data-agent-node]') }; })()`);
const nchip = await ev(chipAt(`${panel} [data-agent-row="n1"] [data-k~=mm-chip]`)), hchip = await until(chipAt(`${panel} [data-agent-title] [data-agent-chip]`), 3000);
await shot('P5_node_row_model_chip.png');
r.P5_노드줄_모델칩 = !!nrow && nrow.title === '가격 정리' && nrow.sub.startsWith('2단계') && nrow.h === 52 && nrow.inside && nrow.on === 'true' && nrow.plain && nchip?.name === 'GPT X' && nchip.color === 'rgb(63, 197, 157)' && nchip.eff === 'High' && nchip.size === '11px';
r.P5_제목줄_모델칩 = hchip?.name === 'GPT X' && hchip.color === 'rgb(63, 197, 157)' && hchip.eff === 'High';
if (!r.P5_노드줄_모델칩 || !r.P5_제목줄_모델칩) console.log({ nrow, nchip, hchip });
await feed([['agent_end', { id: 'n1', status: 'done', summary: '표 완성' }]]);
r.P5_끝나면점사라짐 = !!(await until(`!document.querySelector('${btn} [data-side-dot]') && !!document.querySelector('${panel} [data-agent-row="n1"] [data-agent-dot="done"]')`)) && !(await ev(`!!document.querySelector('${panel} [data-tab-dot]')`));

// P4 아티팩트
const ART = ['표를 만들었어요', '', '```artifact title="경쟁사 가격 비교"', '<!DOCTYPE html><html><body><h1>비교</h1></body></html>', '```'].join('\n');
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MA1', authorType: 'agent', author: 'AI', text: ART, createdAt: new Date().toISOString() } })} })); true`);
await click(`${panel} [data-side-tab="arts"]`);
const g = await until(`(() => { const c = document.querySelector('${panel} [data-art-group="conv"]'), a = document.querySelector('${panel} [data-art-group="agent"]'); if (!c || !a) return null;
  return { conv: c.textContent, agent: a.textContent, cLbl: c.querySelector('[data-k~=csp-lbl]')?.textContent, aLbl: a.querySelector('[data-k~=csp-lbl]')?.textContent, tab: document.querySelector('${panel} [data-side-tab="arts"]').textContent }; })()`);
r.P4_두묶음 = !!g && g.cLbl === '이 대화' && g.conv.includes('경쟁사 가격 비교') && g.aLbl === `${AG.name} agent` && g.agent.includes('주간 업계 소식') && !g.agent.includes('경쟁사') && g.tab === '아티팩트';
await click(`${panel} [data-art-viewmode="gallery"]`);
const gal = await until(`(() => { const cards = document.querySelectorAll('${panel} [data-k~=csp-grid] [data-k~=csp-card]'); const fs = [...document.querySelectorAll('${panel} [data-k~=csp-thumb] iframe')]; if (cards.length !== 2 || fs.length !== 2) return null;
  return { n: cards.length, frames: fs.length, sandbox: fs.every((f) => f.getAttribute('sandbox') === 'allow-scripts'), raw: fs.some((f) => (f.getAttribute('src') || '').includes('/api/dashboards/${DB.id}/raw')), srcdoc: fs.some((f) => (f.getAttribute('srcdoc') || '').includes('Content-Security-Policy')), ls: localStorage.getItem('acora.chatSidePanel.view') }; })()`);
r.P4_갤러리_미리보기 = !!gal && gal.frames === 2 && gal.sandbox && gal.raw && gal.srcdoc && gal.ls === 'gallery';
// T8 (12-02 · 12-14 S1 B-U2) 아티팩트 탭: 누르면 이 탭 안에서 그 하나 (목록 자리, 세 번째 칸 없음) · ‹ = 목록 · 대화 카드·acora: 카드와 같은 여는 길
const AP = `${panel} [data-k~=aw-artpanel] [data-art-panel]`;
const artWin = (title) => until(`(() => { const a = document.querySelector('${AP}'); return !!a && a.querySelector('[data-k~=cm-art-title]')?.textContent === ${JSON.stringify(title)} && document.querySelectorAll('${pane} [data-k~=aw-artpanel]').length === 1 && document.querySelector('${pane} [data-k~=aw-convwrap]').children.length === 2; })()`);
const noList = () => ev(`!document.querySelector('${panel} [data-k~=csp-grid], ${panel} [data-art-group]')`);
const back = async () => { await click(`${AP} [data-art-back]`); return until(`!document.querySelector('${pane} [data-k~=aw-artpanel]') && !!document.querySelector('${panel} [data-art-group]')`); };
await click(`${panel} [data-art-item="MA1:1"]`);
r.T8_옆창안에서_열림 = !!(await artWin('경쟁사 가격 비교')) && await noList();
const head = await ev(`(() => { const b = document.querySelector('${AP} [data-k~=cm-art-bar]'); return { first: b.firstElementChild?.matches('[data-art-back]'), h: Math.round(b.getBoundingClientRect().height), close: !!document.querySelector('${AP} [data-art-close]') }; })()`);
r.T8_머리_뒤로제목 = head?.first === true && head.h === 48 && !head.close; // 시안 ArtsTab: ‹ 목록 · 제목 · 도구 (h-12), 닫기 없음
r.T8_뒤로_목록 = !!(await back());
// 대화 카드(오른쪽 패널로 가는 큰 아티팩트)와 같은 여는 길: 목록에서 열면 대화 카드가 '보는 중'
const BIG = ['자세한 표예요', '', '```artifact title="큰 비교표" display="panel"', '<!DOCTYPE html><html><body><h1>큰 표</h1></body></html>', '```'].join('\n');
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MA2', authorType: 'agent', author: 'AI', text: BIG, createdAt: new Date().toISOString() } })} })); true`);
await artWin('큰 비교표'); // 새로 온 큰 아티팩트는 저절로 옆 창 아티팩트 탭에 (전과 같음)
await back();
await click(`${panel} [data-art-item="MA2:1"]`);
r.T8_대화카드와_같은길 = !!(await artWin('큰 비교표')) && !!(await until(`document.querySelector('${pane} [data-k~=aw-msgs] [data-art-card]')?.getAttribute('aria-pressed') === 'true'`));
await click(`${pane} [data-k~=aw-msgs] [data-art-card]`); await sleep(200);
r.T8_대화카드_같은창 = await ev(`document.querySelectorAll('${pane} [data-k~=aw-artpanel]').length === 1 && document.querySelector('${AP} [data-k~=cm-art-title]')?.textContent === '큰 비교표'`);
// M9 결과 카드 고리 = 옆 창에 보이는 동안만 (옆 창을 닫으면 고리 없음)
await click(`${panel} [data-side-close]`);
r.M9_닫으면_고리없음 = !!(await until(`${shut} && document.querySelector('${pane} [data-k~=aw-msgs] [data-art-card]')?.getAttribute('aria-pressed') === 'false'`));
await click(`${pane} [data-k~=aw-msgs] [data-art-card]`);
r.M9_카드누르면_옆창열림 = !!(await until(`${shown} && document.querySelector('${panel} [aria-selected="true"]')?.dataset.sideTab === 'arts' && !!document.querySelector('${AP}')`));
await back();
// 저장한 것 = 대화의 acora: 카드와 같은 길 (옆 창 아티팩트 탭, v8 X6 · 탭 안 바뀜)
await click(`${panel} [data-art-item="${DB.id}"]`);
r.T8_저장본_대화와같은길 = !!(await until(`!!document.querySelector('${AP}[data-dash-win="${DB.id}"]') && document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${conv.id}'`));
await back();
await click(`${panel} [data-side-close]`);
r.P4_닫기 = !!(await until(`${shut} && localStorage.getItem('acora.chatSidePanel') === '0'`));

await ev(`localStorage.removeItem('acora.chatSidePanel'); localStorage.removeItem('acora.chatSidePanel.view'); localStorage.removeItem('acora.chatSidePanel.tab'); true`); // 다른 화면 시험에 영향 없게
console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
