// btw 탭 화면 시험 (12-01 G5, CDP headless Edge · run.mjs 화면 서버). 화면 서버에는 엔진이 없음 → GET·POST /api/convs/:id/btw는 창 안 fetch 가짜 (서버 쪽은 btw_api가 가짜 claude로)
// W1 채팅 옆 패널 첫 탭 'btw' (btw · 아티팩트 · Sub Agent, 12-02 T4)
// T5 (12-02) 답 = 대화와 같은 글 그리기(AiText): 마크다운 표 → <table>
// W2 입력칸 = Composer 그대로, 아래 줄 + · workflow (· 마이크 = 바탕화면 앱만)만: Mode·모델·생각 깊이·사용량·/ 명령 없음 · 메인 입력칸은 그대로
// W3 보내기 → POST {text} · 질문 + 도는 점 → 답 (CONV_UPDATED {btw:true} 뒤 다시 읽음) · 메인 대화에는 없음 · 탭 수 · 입력칸 비움
// W4 workflow 전환 = 같은 입력칸의 workflow 편집기 (보내면 workflow 조각) · 붙이는 길(acora:attach) = 메인 입력칸만
// W5 곁 질문이 없는 엔진 (side false) = 한 줄, 입력칸 없음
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
const AG = (await api('POST', '/api/agents', { as: ME, name: '곁질문' + Date.now().toString(36).slice(-4), role: '' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const open = () => ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`, panel = `${pane} [data-side-panel]`;
// 창 안 fetch 가짜: 이 대화 btw만 (나머지는 진짜 서버). window.__btw = {side, list, posts}
const STUB = `(() => { if (window.__btw) return true; const B = window.__btw = { side: true, list: [], posts: [] }, real = window.fetch.bind(window), url = '/api/convs/${conv.id}/btw';
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const sse = () => window.dispatchEvent(new CustomEvent('mmp:sse', { detail: { type: 'CONV_UPDATED', convId: '${conv.id}', btw: true } }));
  window.fetch = async (u, o = {}) => { const s = String(u); if (!s.startsWith(url)) return real(u, o);
    if ((o.method || 'GET') === 'GET') return json({ ok: true, btw: B.list, side: B.side });
    const b = JSON.parse(o.body), id = 'BTW' + (B.list.length + 1); B.posts.push(b); B.list = [...B.list, { id, q: b.text, ...(b.parts ? { parts: b.parts } : {}), at: new Date().toISOString(), status: 'pending' }];
    setTimeout(sse, 50); setTimeout(() => { B.list = B.list.map((x) => (x.id === id ? { ...x, status: 'done', a: b.text === '표로?' ? '| 회사 | 값 |\\n|---|---|\\n| A사 | 1 |' : '답: ' + (b.text || 'workflow') } : x)); sse(); }, 700);
    return json({ ok: true, id }); };
  B.sse = sse; return true; })()`;

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.chatSidePanel', '1'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(STUB);
await open();
r.대화탭_패널 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex' && !!document.querySelector('${panel}')`));

// W1 첫 탭
r.W1_첫탭 = await ev(`[...document.querySelectorAll('${panel} [data-side-tab]')].map((b) => b.dataset.sideTab).join(',') === 'btw,arts,agents' && /곁 질문/.test(document.querySelector('${panel} [data-side-tab="btw"]').getAttribute('aria-description'))`);
await click(`${panel} [data-side-tab="btw"]`);

// W2 입력칸 버튼
const bar = await until(`(() => { const c = document.querySelector('${panel} [data-composer]'); if (!c) return null; const m = document.querySelector('${pane} [data-k~=aw-composer-wrap] [data-composer]');
  return { plus: !!c.querySelector('[data-cmp-plus]'), wf: !!c.querySelector('[data-mode-toggle]'), extra: ['[data-cmp-run]', '[data-cmp-model]', '[data-cmp-usage]'].filter((s) => c.querySelector(s)), mainMode: !!m?.querySelector('[data-cmp-run]'), sel: document.querySelector('${panel} [data-side-tab="btw"]').getAttribute('aria-selected') }; })()`);
r.W2_더하기_workflow만 = !!bar && bar.plus && bar.wf && bar.extra.length === 0 && bar.mainMode && bar.sel === 'true';
await click(`${panel} [data-cmp-plus]`);
r.W2_더하기메뉴_명령없음 = !!(await until(`(() => { const m = document.querySelector('${panel} [data-cmp-menu="plus"]'); return !!m && !!m.querySelector('[data-cmp-file]') && !m.querySelector('[data-cmp-cmd]'); })()`));
await click(`${panel} [data-cmp-plus]`);

// W3 보내기 → 질문 · 도는 점 → 답
await ev(`document.querySelector('${panel} .cm-content').focus(); true`);
await call('Input.insertText', { text: '비밀 낱말?' });
await sleep(150);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
const pend = await until(`(() => { const q = document.querySelector('${panel} [data-btw-q="BTW1"]'); return q && document.querySelector('${panel} [data-btw-a="BTW1"] [data-agent-dot="running"]') ? q.textContent : null; })()`, 3000);
const done = await until(`document.querySelector('${panel} [data-btw-a="BTW1"]')?.matches('[data-k~=csp-ai]') && document.querySelector('${panel} [data-btw-a="BTW1"]').textContent`);
const after = await ev(`({ posts: window.__btw.posts, val: document.querySelector('${panel} .cm-content').closest('[data-lmd]').cmView.state.doc.toString(), main: document.querySelector('${pane} [data-k~=aw-msgs]').textContent, tab: document.querySelector('${panel} [data-side-tab="btw"]').textContent })`);
r.W3_질문_도는점 = pend === '비밀 낱말?';
r.W3_답 = done === '답: 비밀 낱말?' && after.posts.length === 1 && after.posts[0].text === '비밀 낱말?' && after.posts[0].as === ME && after.val === '';
r.W3_메인대화에없음_탭수 = !after.main.includes('비밀 낱말') && after.tab === 'btw'; // 12-14 T6 시안: 탭에 숫자 없음
// T5 마크다운 표 답 → <table> (글자 그대로 |---| 아님)
await ev(`document.querySelector('${panel} .cm-content').focus(); true`);
await call('Input.insertText', { text: '표로?' });
await sleep(150);
await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
const tbl = await until(`(() => { const a = document.querySelector('${panel} [data-btw-a="BTW2"][data-k~=cm-md]'); const t = a?.querySelector('table'); return t ? { th: [...t.querySelectorAll('th')].map((x) => x.textContent).join(), td: [...t.querySelectorAll('td')].map((x) => x.textContent).join(), raw: a.textContent.includes('|---|') } : null; })()`);
r.T5_표_table = !!tbl && tbl.th === '회사,값' && tbl.td === 'A사,1' && !tbl.raw;
if (!r.T5_표_table) console.log({ tbl });

// W4 workflow 편집기 · 붙이는 길은 메인 입력칸만
await click(`${panel} [data-mode-toggle]`);
r.W4_workflow편집기 = !!(await until(`!!document.querySelector('${panel} [data-k~=cmp-plan] [data-plan-send]') && document.querySelector('${panel} [data-mode-toggle]').getAttribute('aria-pressed') === 'true'`));
await click(`${panel} [data-mode-toggle]`);
await ev(`window.dispatchEvent(new CustomEvent('acora:attach', { detail: { convId: '${conv.id}', part: { type: 'quote', text: '붙인 글', source: '메모' } } })); true`);
r.W4_붙이기_메인만 = !!(await until(`!!document.querySelector('${pane} [data-k~=aw-composer-wrap] [data-cmp-attach]') && !document.querySelector('${panel} [data-cmp-attach]')`));

// W5 곁 질문 없는 엔진
await ev(`window.__btw.side = false; window.__btw.sse(); true`);
r.W5_없음한줄_입력칸없음 = !!(await until(`(() => { const x = document.querySelector('${panel} [data-btw-none]'); return !!x && x.textContent === '이 엔진은 btw 없음' && !document.querySelector('${panel} [data-composer]') && !/\\d/.test(document.querySelector('${panel} [data-side-tab="btw"]').textContent); })()`));

await ev(`localStorage.removeItem('acora.chatSidePanel'); true`); // 다른 화면 시험에 영향 없게
console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
