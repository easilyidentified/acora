// 아티팩트 보기 화면 시험 (CDP, headless Edge). 계약 docs/specs/batch-next-2.md '아티팩트 보기 화면'
// 왼쪽 아티팩트(격리 iframe) + 오른쪽 AI 패널(이 아티팩트 전용 대화, 대화 목록에선 숨김, 말풍선 아이콘) · 패널 접기 · 덮어써 저장 → 왼쪽 다시 읽음(버전 기록·화면 없음)
// · 메모(iframe 안 아무 요소 클릭 → 메모 → 패널 대화로) · 기본 앱에서 보기 · 옛 '새 창으로'·'고쳐 달라'·내보내기 없음 · 멤버는 패널·메모 없음
// · 11 (12-02 R5·R6) 저장 안 한 아티팩트 대화 옆 창: 도구 줄 아이콘(코드·⋮ 없음) · 메시지 속 raw 길 · 크게 보기 팝업 · 기본 앱에서 보기 · 메모 → 이 대화로 인용 · 고칠 점 → 인용 첨부 → 그 글의 답 아티팩트로 창 바뀜(제목 달라도)
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버(가짜 claude) + 시험 창을 씀 (dist 서빙)
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/artifact_view] node tests/artifact_view_ui.mjs
// 시험 고리: localStorage 'acora.test' === '1' → window 'acora:test-msg' {convId, msg} 로 패널에 AI 글 넣기 (진짜 claude 없음)
import fs from 'node:fs';
import { artifactDirOf } from './seed.mjs';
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
const api = async (method, url, body, headers = {}) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return Array.isArray(j) ? j : { status: r.status, ...j }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const type = (sel, text) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

// 준비: agent(@동료 공유) + html 아티팩트 (판 1). 제목 h1(위 0~82px) 아래 글 없는 상자 div#box(82~162px)
const ME = '@나', meQ = encodeURIComponent(ME);
const AG = (await api('POST', '/api/agents', { as: ME, name: '보기화면' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
await api('PUT', `/api/projects/${AG.id}/share`, { as: ME, members: ['@동료'] });
const page = (ver) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;font:16px sans-serif;background:#fff;color:#111">
<h1 id="ttl" style="margin:0;padding:24px;font-size:28px;line-height:34px">월별 매출 ${ver}판</h1><div id="box" style="margin:0 24px;width:240px;height:80px;background:#ddd"></div><p style="padding:0 24px">본문 ${ver}</p></body></html>`;
const HD = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: '월별 매출', html: page(1) })).dashboard;
r.준비 = !!AG && !!HD;
if (!r.준비) { console.log(r); process.exit(1); }

// 고르기 스크립트는 /raw?pick=1 응답에만, 저장된 원본은 그대로, CSP·sandbox 머리 유지
const rawPick = await fetch(`${BASE}/api/dashboards/${HD.id}/raw?as=${meQ}&pick=1`);
const rawPlain = await fetch(`${BASE}/api/dashboards/${HD.id}/raw?as=${meQ}`);
const orig = await api('GET', `/api/dashboards/${HD.id}?as=${meQ}`);
const pickText = await rawPick.text();
r.고르기_앱이넣음 = pickText.includes('acoraPickReady') && pickText.includes('cursor:default!important') && pickText.lastIndexOf('acoraPickReady') < pickText.toLowerCase().lastIndexOf('</html>')
  && !(await rawPlain.text()).includes('acoraPick') && !String(orig.html || '').includes('acoraPick')
  && /sandbox allow-scripts/.test(rawPick.headers.get('content-security-policy') || '') && (rawPick.headers.get('content-security-policy') || '').includes('connect-src https://fonts.gstatic.com');

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.artifactPanel'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side [data-project="${AG.id}"]')`);
await click(`.aw-side [data-project="${AG.id}"]`);
const ppane = `[data-pane="project:${AG.id}"]`;
await until(`!!document.querySelector('${ppane} .pp-dashrow')`);
await click(`${ppane} .pp-dashrow`);
const dp = `[data-pane="dash:${HD.id}"]`;
const frameSrc = () => ev(`document.querySelector('${dp} iframe')?.getAttribute('src') || ''`);

// 1. 배치: 왼쪽 격리 iframe(sandbox allow-scripts만, pick=1) · 오른쪽 AI 패널
r.iframe = !!(await until(`(() => { const f = document.querySelector('${dp} .av-left iframe.db-frame'); return !!f && f.getAttribute('sandbox') === 'allow-scripts' && f.getAttribute('src').includes('/api/dashboards/${HD.id}/raw') && f.getAttribute('src').includes('pick=1'); })()`));
const nConv0 = ((await api('GET', `/api/convs?as=${meQ}`)).convs || []).length; // 탭을 연 뒤 대화 수 (v9 S5: 열기만으로 대화가 생기지 않음)
const conv0 = await until(`(() => { const e = document.querySelector('${dp} [data-av-panel] [data-pc]'); return e ? 'x' + (e.dataset.conv || '') : ''; })()`);
const lay = await ev(`(() => { const f = document.querySelector('${dp} iframe').getBoundingClientRect(), a = document.querySelector('${dp} [data-av-panel]').getBoundingClientRect(), p = document.querySelector('${dp}').getBoundingClientRect();
  return { fr: f.right, fw: f.width, al: a.left, ar: a.right, aw: a.width, pr: p.right }; })()`);
r.배치_왼쪽아티팩트_오른쪽패널 = !!conv0 && !!lay && lay.al >= lay.fr - 1 && Math.abs(lay.ar - lay.pr) <= 1 && lay.aw >= 280 && lay.fw > lay.aw;
if (!r.배치_왼쪽아티팩트_오른쪽패널) console.log('배치', lay, conv0);

// 2. 옛 버튼 없음 ('새 창으로'·'고쳐 달라'·내보내기·버전), 기본 앱에서 보기·메모·패널 아이콘 있음, 패널 아이콘 = Workflow '대화'와 같은 말풍선
r.옛버튼없음 = await ev(`(() => { const p = document.querySelector('${dp}'); return !p.querySelector('.db-fix, .db-export, [data-ver], [data-ver-prev], [data-ver-next], select') && ![...p.querySelectorAll('button')].some((b) => b.textContent.includes('새 창으로'))
  && ![...p.querySelectorAll('input, textarea')].some((e) => (e.placeholder || '').includes('고쳐 달라')) && !/\\bv\\d+\\b/.test(p.querySelector('.db-bar').textContent); })()`);
r.아이콘버튼 = await ev(`!!document.querySelector('${dp} [data-open-out][title="기본 앱에서 보기"]') && !!document.querySelector('${dp} [data-memo-toggle]') && !!document.querySelector('${dp} [data-panel-toggle]')`);
r.패널아이콘_말풍선 = await ev(`(document.querySelector('${dp} [data-panel-toggle] svg path')?.getAttribute('d') || '') === 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'`);
// 2b. 기본 앱에서 보기: 브라우저(바탕화면 앱 아님)에서는 새 탭으로 /raw (as·theme, 고르기 스크립트 없음) · 그 주소를 맨 위 문서로 열어도 됨(CSP·sandbox 머리)
await ev(`window.__opened = null; window.__open0 = window.open; window.open = (u) => { window.__opened = u; return null; }; true`);
await click(`${dp} [data-open-out]`);
const opened = await until(`window.__opened`);
await ev(`window.open = window.__open0; true`);
const outRes = opened ? await fetch(opened) : null;
const outCsp = outRes?.headers.get('content-security-policy') || '';
r.기본앱보기 = !!opened && new URL(opened).pathname === `/api/dashboards/${HD.id}/raw` && new URL(opened).searchParams.get('as') === ME && /^(light|dark)$/.test(new URL(opened).searchParams.get('theme') || '')
  && !opened.includes('pick=1') && outRes.status === 200 && /sandbox allow-scripts/.test(outCsp) && (await outRes.text()).includes('월별 매출 1판');
if (!r.기본앱보기) console.log('기본 앱', opened, outRes?.status, outCsp);

// 3. 패널 처음 대화 (v9 S5): 사람이 저장한 것 = 만든 대화 없음 → 빈 새 대화 · 열기만으로 대화가 생기지 않음 · 전용 대화 길 없음
const convs0 = (await api('GET', `/api/convs?as=${meQ}`)).convs || [];
const gone = await api('POST', `/api/dashboards/${HD.id}/conv`, { as: ME });
r.열기만으론_대화없음 = conv0 === 'x' && convs0.length === nConv0 && !convs0.some((c) => c.dashboardId) && gone.status === 404;
if (!r.열기만으론_대화없음) console.log('처음 대화', conv0, nConv0, convs0.length, gone.status);

// 4. 패널에서 첫 말 보내기 → 그때 대화가 생김(이 아티팩트에서 시작) · 그 대화에 AI 글 (시험 고리)
await type(`${dp} [data-pc-input]`, '표를 더 크게');
await click(`${dp} [data-pc-send]`);
const convId = await until(`document.querySelector('${dp} [data-av-panel] [data-pc]')?.dataset.conv || ''`);
let sent = false;
for (let t = 0; t < 5000 && !sent && convId; t += 250) { sent = ((await api('GET', `/api/convs/${convId}/messages?as=${meQ}`)).messages || []).some((m) => m.authorType === 'human' && m.text === '표를 더 크게'); if (!sent) await sleep(250); }
const made = ((await api('GET', `/api/convs?as=${meQ}`)).convs || []).find((c) => c.id === convId);
r.패널_보내기 = sent && made?.projectId === AG.id && made?.origin?.kind === 'dash' && made.origin.id === HD.id; // 글 그대로 (맥락은 세션에만)
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(convId)}, msg: { id: 'AT1', authorType: 'agent', author: 'AI', text: '제목을 바꿨어요', steps: [] } } })); true`);
r.패널_AI글 = !!(await until(`!!document.querySelector('${dp} [data-av-panel] [data-msg="AT1"]')`));
await shot('1_layout.png');

// 5. 패널 접기 → 아티팩트가 넓어짐, 다시 열기
await click(`${dp} [data-panel-toggle]`);
r.패널접기 = !!(await until(`(() => { const a = document.querySelector('${dp} [data-av-panel]'); const f = document.querySelector('${dp} iframe').getBoundingClientRect(); return a.style.display === 'none' && f.width > ${lay.fw} + 200; })()`))
  && (await ev(`localStorage.getItem('acora.artifactPanel') === '0' && document.querySelector('${dp} [data-panel-toggle]').getAttribute('aria-expanded') === 'false'`));
await click(`${dp} [data-panel-toggle]`);
r.패널열기 = !!(await until(`document.querySelector('${dp} [data-av-panel]').style.display !== 'none' && !!document.querySelector('${dp} [data-av-panel] [data-msg="AT1"]')`));

// 6. 덮어써 저장 (버전 기록 없음): API로 같은 id에 저장 → 왼쪽 iframe을 바로 다시 읽음 · 기록 1개 · 제목만 바뀜은 iframe 그대로
const mark = (m) => ev(`(() => { const f = document.querySelector('${dp} iframe'); if (!f) return false; f.dataset.mark = '${m}'; return true; })()`);
await mark('old');
const s2 = await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', id: HD.id, html: page(2) });
r.덮어쓰기_API = s2.status === 201 && s2.dashboard?.id === HD.id && s2.dashboard?.versionCount === 1;
r.덮어쓰기_바로보임 = !!(await until(`(() => { const f = document.querySelector('${dp} iframe'); return !!f && f.dataset.mark !== 'old' && !f.getAttribute('src').includes('v='); })()`));
const g2 = await api('GET', `/api/dashboards/${HD.id}?as=${meQ}`);
r.내용바뀜_기록하나 = String(g2.html || '').includes('월별 매출 2판') && g2.dashboard?.versions?.length === 1;
if (process.env.DATA_DIR) r.파일하나 = fs.readdirSync(artifactDirOf(process.env.DATA_DIR, HD.id)).sort().join() === 'index.html,meta.json'; // 11-30: agent 폴더/artifacts/<제목>/
r.다른agent_id거부 = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', id: 'DB-없음', html: page(9) })).status === 404;
await mark('same');
await api('PATCH', `/api/dashboards/${HD.id}`, { as: ME, title: '월별 매출 새 제목' });
r.제목만_바뀜_iframe그대로 = !!(await until(`(document.querySelector('${dp} .db-bar > b')?.textContent || '') === '월별 매출 새 제목'`))
  && (await ev(`document.querySelector('${dp} iframe').dataset.mark === 'same'`));
await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', id: HD.id, html: page(3) });
r.다시덮어쓰기_다시읽음 = !!(await until(`document.querySelector('${dp} iframe')?.dataset.mark !== 'same'`));

// 7. 메모: 아이콘 켜기 → (가짜 postMessage는 무시) → iframe 안 글 없는 상자 클릭(CDP 마우스) → 태그·경로 → 제목 클릭 → 글 → 메모 입력 → 패널 대화로
await sleep(800); // 3판 iframe 읽힘
await click(`${dp} [data-memo-toggle]`);
r.메모켜짐 = !!(await until(`document.querySelector('${dp} [data-memo-toggle]').getAttribute('aria-pressed') === 'true' && !!document.querySelector('${dp} .av-left.picking')`));
await ev(`window.postMessage({ acoraPicked: { text: '가짜', path: 'x' } }, '*'); true`);
await sleep(600);
r.가짜메시지무시 = !(await ev(`!!document.querySelector('${dp} [data-memo-box]')`));
const fr = await ev(`(() => { const b = document.querySelector('${dp} iframe').getBoundingClientRect(); return { x: b.left, y: b.top }; })()`);
const clickAt = async (dx, dy) => { const x = Math.round(fr.x + dx), y = Math.round(fr.y + dy);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
await clickAt(100, 120); // div#box (글 없음)
r.글없는요소_고름 = !!(await until(`(() => { const t = document.querySelector('${dp} [data-memo-target]'); return !!t && t.textContent.trim() === 'div#box' && (t.getAttribute('title') || '').includes('div#box'); })()`));
await clickAt(80, 40); // h1#ttl
r.요소고름 = !!(await until(`(() => { const t = document.querySelector('${dp} [data-memo-target]'); return !!t && t.textContent.includes('월별 매출 3판') && (t.getAttribute('title') || '').includes('h1#ttl'); })()`));
await shot('2_memo.png');
await type(`${dp} [data-memo-input]`, '제목을 더 크게');
await click(`${dp} [data-memo-send]`);
let memoMsg = null;
for (let t = 0; t < 5000 && !memoMsg; t += 250) { memoMsg = ((await api('GET', `/api/convs/${convId}/messages?as=${meQ}`)).messages || []).find((m) => m.authorType === 'human' && m.text.startsWith('이 부분(')); if (!memoMsg) await sleep(250); }
r.메모_패널로 = !!memoMsg && memoMsg.text.includes('"월별 매출 3판"') && memoMsg.text.includes('h1#ttl') && memoMsg.text.endsWith('): 제목을 더 크게');
if (!r.메모_패널로) console.log('메모 글', memoMsg);
r.메모끝_꺼짐 = !!(await until(`!document.querySelector('${dp} [data-memo-box]') && document.querySelector('${dp} [data-memo-toggle]').getAttribute('aria-pressed') === 'false'`));

// 8. 화면 규칙: 이모지 없음 · 모서리 0/6/8/12 · '대시보드' 글자 없음
const rules = await ev(`(() => {
  const p = document.querySelector('${dp}'), emoji = [], round = [];
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  for (let t; (t = w.nextNode());) if (/\\p{Extended_Pictographic}/u.test(t.nodeValue)) emoji.push(t.nodeValue.trim().slice(0, 30));
  for (const e of p.querySelectorAll('.aw-btn, .aw-send, .aw-composer, .av-memo, input, textarea, button')) {
    if (!e.getClientRects().length || e.closest('.aw-dot')) continue;
    const cs = getComputedStyle(e), rr = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius].map(parseFloat);
    if (rr.some((x) => ![0, 6, 8, 12].includes(x))) round.push(e.className || e.tagName);
  }
  const t = (p.innerText || '') + [...p.querySelectorAll('[title],[aria-label],[placeholder]')].map((e) => (e.title || '') + (e.getAttribute('aria-label') || '') + (e.getAttribute('placeholder') || '')).join(' ');
  return { emoji, round: [...new Set(round)].slice(0, 8), dash: t.includes('대시보드') };
})()`);
r.화면규칙 = !!rules && !rules.emoji.length && !rules.round.length && !rules.dash;
if (!r.화면규칙) console.log('화면규칙', rules);

// 8b. 데이터 칸 Acora.data ([라]): 주인 보기 화면 iframe은 /raw?data=live → 문서 속 add → 화면(DashboardTab)이 API로 중계 → data.json → SSE → onChange
//     문서는 결과를 parent.postMessage({t9}) 로 알림 (시험만 받음, 화면은 acoraData만 봄)
const dataDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><ul id="list"></ul><script>
const say = (m) => parent.postMessage(Object.assign({ t9: 1 }, m), '*');
const draw = (rows) => { document.getElementById('list').textContent = rows.map((x) => x.name).join(','); };
Acora.data.onChange((rows) => { draw(rows); say({ k: 'change', n: rows.length }); });
addEventListener('message', (e) => { if (e.source === parent && e.data && e.data.t9add) Acora.data.add({ name: e.data.t9add }).then((row) => say({ k: 'added', id: row._id }), (er) => say({ k: 'err', m: er.message })); });
Acora.data.get().then((rows) => { draw(rows); say({ k: 'got', n: rows.length }); });
</script></body></html>`;
await ev(`window.__t9 = []; window.addEventListener('message', (e) => { if (e.data && e.data.t9) window.__t9.push(e.data); }); true`);
await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', id: HD.id, title: '월별 매출', html: dataDoc });
r.데이터_live주소 = !!(await until(`(document.querySelector('${dp} iframe')?.getAttribute('src') || '').includes('data=live')`));
r.데이터_처음get = !!(await until(`window.__t9.some((m) => m.k === 'got' && m.n === 0)`));
await ev(`document.querySelector('${dp} iframe').contentWindow.postMessage({ t9add: '가' }, '*'); true`);
const added = await until(`window.__t9.find((m) => m.k === 'added' || m.k === 'err')`);
const dfile = process.env.DATA_DIR ? artifactDirOf(process.env.DATA_DIR, HD.id) + '/data.json' : null;
const dj = dfile ? (fs.existsSync(dfile) ? JSON.parse(fs.readFileSync(dfile, 'utf8')) : {}) : await api('GET', `/api/dashboards/${HD.id}/data?as=${meQ}`);
r.데이터_iframe에서추가 = added?.k === 'added' && dj.rows?.length === 1 && dj.rows[0].name === '가' && dj.rows[0]._id === added.id && !!dj.updatedAt;
if (!r.데이터_iframe에서추가) console.log('데이터 추가', added, dj);
r.데이터_onChange = !!(await until(`window.__t9.some((m) => m.k === 'change' && m.n === 1)`));
// 밖에서 쓰기(AI 도구·Workflow와 같은 저장) → 화면 onChange
await api('POST', `/api/dashboards/${HD.id}/data`, { as: ME, op: 'add', row: { name: '나' } });
r.데이터_밖에서쓰기 = !!(await until(`window.__t9.some((m) => m.k === 'change' && m.n === 2)`));
// 출처 검사: 그 iframe이 아닌 곳(맨 위 창 자신)이 보낸 요청은 중계 안 함
await ev(`window.postMessage({ acoraData: 1, req: 99, op: 'add', row: { name: '가짜' } }, '*'); true`);
await sleep(1200);
const rows2 = (await api('GET', `/api/dashboards/${HD.id}/data?as=${meQ}`)).rows || [];
r.데이터_출처검사 = rows2.length === 2 && !rows2.some((x) => x.name === '가짜');

// 9. 멤버(@동료): 아티팩트·기본 앱에서 보기만, AI 패널·메모 없음, 고르기 스크립트 안 받음
await go(`${BASE}/?mode=agent&as=@동료`);
await until(`!!document.querySelector('.aw-side [data-project="${AG.id}"]')`);
await click(`.aw-side [data-project="${AG.id}"]`);
await until(`!!document.querySelector('${ppane} .pp-dashrow')`);
await click(`${ppane} .pp-dashrow`);
r.멤버_패널없음 = !!(await until(`!!document.querySelector('${dp} iframe[sandbox="allow-scripts"]') && !!document.querySelector('${dp} [data-open-out]')`))
  && (await ev(`!document.querySelector('${dp} [data-av-panel], ${dp} [data-memo-toggle], ${dp} [data-panel-toggle]')`)) && !(await frameSrc()).includes('pick=1');
r.멤버_데이터중계없음 = !(await frameSrc()).includes('data=live');

// 10. 아티팩트 지워도 패널 대화(agent 일반 대화)는 남음
const del = await api('DELETE', `/api/dashboards/${HD.id}?as=${meQ}`);
const after = await api('GET', `/api/convs/${convId}/messages?as=${meQ}`);
r.지워도_대화남음 = del.status === 200 && after.status === 200;
r.지우면_데이터삭제 = !dfile || !fs.existsSync(dfile);

// 11. (12-02 R5·R6) 저장 안 한 아티팩트 = 대화 옆 창. AI 답 글은 시험 고리 POST /api/convs/:id/messages/_test (서버에 저장 = raw 길로 읽힘)
//   도구 줄 [agent에 저장](글만) | 크게 보기 · 기본 앱에서 보기 · 메모 · AI 패널 · 닫기 (아이콘만, 코드·⋮ 없음, 저장본 탭과 같은 아이콘) · iframe = 메시지 속 아티팩트 raw 길(?pick=1)
//   크게 보기 = 앱 안 팝업 · 기본 앱에서 보기 = 같은 raw 길(고르기 없음) · 메모 = iframe 안 요소 고름 → "이 부분(…): 메모" + 아티팩트 인용 → 이 대화로
//   AI 패널 = 창 아래 '고칠 점' → 이 대화로 인용 첨부 → 그 글의 답(replyTo)에 있는 아티팩트로 창이 바뀜 (제목이 달라도, 같은 제목의 다른 글로는 안 바뀜) · 앞 판은 대화에 남음
await go(`${BASE}/?mode=agent`);
const C2 = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const page2 = (t) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;font:16px sans-serif;background:#fff;color:#111"><h1 id="ttl" style="margin:0;padding:24px;font-size:28px;line-height:34px">${t}</h1><div id="box" style="margin:0 24px;width:240px;height:80px;background:#ddd"></div></body></html>`;
const artMsg = (title, html, extra = {}) => api('POST', `/api/convs/${C2.id}/messages/_test`, { as: ME, text: ['결과예요', '', `\`\`\`artifact title="${title}" display="panel"`, html, '```'].join('\n'), ...extra });
const A1 = (await artMsg('결과지', page2('결과지 1판'))).message;
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(C2.id)} } })); true`);
const cp = `[data-pane="conv:${C2.id}"]`, W = `${cp} .aw-artpanel [data-art-panel]`;
await until(`!!document.querySelector('${cp} [data-msg="${A1.id}"] [data-art-card]')`);
await click(`${cp} [data-msg="${A1.id}"] [data-art-card]`);
r.U_창열림 = !!(await until(`!!document.querySelector('${W} iframe')`));
const bar = await ev(`(() => { const b = document.querySelector('${W} .cm-art-bar'), s = b.querySelector('[data-art-save]');
  const icons = [...b.querySelectorAll('button')].filter((x) => x !== s).map((x) => Object.keys(x.dataset).join(',') + ':' + (x.textContent.trim() ? 'T' : '') + (x.querySelector('svg') ? 'I' : ''));
  return { save: s.textContent, saveIcon: !!s.querySelector('svg'), sep: !!b.querySelector('.cm-tsep'), icons, more: !!b.querySelector('[data-item-more], [aria-haspopup="menu"]'), code: !!b.querySelector('[data-art-code]'),
    chat: b.querySelector('[data-panel-toggle] svg path')?.getAttribute('d'), src: b.parentElement.querySelector('iframe').getAttribute('src') || '' }; })()`);
r.U_도구줄 = !!bar && bar.save === 'agent에 저장' && !bar.saveIcon && bar.sep && !bar.more && !bar.code
  && bar.icons.join('|') === 'artBig:I|openOut:I|memoToggle:I|panelToggle:I|artClose:I' && bar.chat === 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z';
r.U_raw길 = !!bar && bar.src.startsWith(`/api/convs/${C2.id}/messages/${A1.id}/art/1/raw?`) && bar.src.includes('pick=1');
if (!r.U_도구줄 || !r.U_raw길) console.log('창 도구 줄', bar);
// 크게 보기 = 같은 창을 화면 가운데 (v10 C: 도구 줄·메모·AI 패널 그대로 · Esc = 원래 크기)
await click(`${W} [data-art-big]`);
r.U_크게보기 = !!(await until(`(() => { const p = document.querySelector('.aw-artpanel[data-art-big]'); if (!p) return false; const r = p.getBoundingClientRect(); return r.width > 1000 && !!p.querySelector('[data-memo-toggle]') && !!p.querySelector('[data-panel-toggle]') && p.querySelector('[data-art-big]').getAttribute('aria-pressed') === 'true'; })()`));
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
r.U_크게닫기 = !!(await until(`!document.querySelector('.aw-artpanel[data-art-big]') && !!document.querySelector('.aw-artpanel')`));
// 기본 앱에서 보기 = 같은 raw 길 (브라우저 = 새 탭, 고르기 스크립트 없음)
await ev(`window.__opened = null; window.__open0 = window.open; window.open = (u) => { window.__opened = u; return null; }; true`);
await click(`${W} [data-open-out]`);
const op2 = await until(`window.__opened`);
await ev(`window.open = window.__open0; true`);
const op2Res = op2 ? await fetch(op2) : null, op2Text = op2Res ? await op2Res.text() : '';
r.U_기본앱보기 = !!op2 && new URL(op2).pathname === `/api/convs/${C2.id}/messages/${A1.id}/art/1/raw` && !op2.includes('pick=1') && op2Res.status === 200
  && /sandbox allow-scripts/.test(op2Res.headers.get('content-security-policy') || '') && op2Text.includes('결과지 1판') && !op2Text.includes('acoraPick');
// 메모: 그 iframe 안 요소 고름 → 메모 → 이 대화에 "이 부분(…): 메모" + 아티팩트 인용
await sleep(800);
await click(`${W} [data-memo-toggle]`);
r.U_메모켜짐 = !!(await until(`document.querySelector('${W} [data-memo-toggle]').getAttribute('aria-pressed') === 'true' && !!document.querySelector('${W} .cm-art-view.picking')`));
const fr2 = await ev(`(() => { const b = document.querySelector('${W} iframe').getBoundingClientRect(); return { x: b.left, y: b.top }; })()`);
const clickAt2 = async (dx, dy) => { const x = Math.round(fr2.x + dx), y = Math.round(fr2.y + dy);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
await clickAt2(80, 40); // h1#ttl
r.U_메모요소고름 = !!(await until(`(document.querySelector('${cp} [data-memo-target]')?.textContent || '').includes('결과지 1판')`));
await shot('3_unsaved_memo.png');
await type(`${cp} [data-memo-input]`, '판정 칸을 크게');
await click(`${cp} [data-memo-send]`);
const humanBy = async (pred) => { for (let t = 0; t < 6000; t += 250) { const m = ((await api('GET', `/api/convs/${C2.id}/messages?as=${meQ}`)).messages || []).find((x) => x.authorType === 'human' && pred(x)); if (m) return m; await sleep(250); } return null; };
const memo2 = await humanBy((m) => m.text.startsWith('이 부분('));
r.U_메모_대화로 = !!memo2 && memo2.text.includes('"결과지 1판"') && memo2.text.endsWith('): 판정 칸을 크게') && memo2.parts?.[0]?.type === 'quote' && memo2.parts[0].source === '아티팩트: 결과지' && memo2.parts[0].text.includes('<h1 id="ttl"')
  && !!(await until(`!document.querySelector('${cp} [data-memo-box]') && document.querySelector('${W} [data-memo-toggle]').getAttribute('aria-pressed') === 'false'`));
if (!r.U_메모_대화로) console.log('메모 글', memo2);
// AI 패널 = 고칠 점 입력칸 → 이 대화에 인용 첨부
await click(`${W} [data-panel-toggle]`);
r.U_고칠점칸 = !!(await until(`(() => { const f = document.querySelector('${cp} [data-art-fix] textarea'); return !!f && f.placeholder === '고칠 점' && document.querySelector('${W} [data-panel-toggle]').getAttribute('aria-expanded') === 'true'; })()`));
await shot('4_unsaved_fix.png');
await type(`${cp} [data-art-fix] textarea`, '사례 2를 먼저');
await click(`${cp} [data-art-fix] .aw-send`);
const fix2 = await humanBy((m) => m.text === '사례 2를 먼저');
r.U_고칠점_인용첨부 = !!fix2 && fix2.parts?.length === 1 && fix2.parts[0].type === 'quote' && fix2.parts[0].text.includes('결과지 1판') && !!(await until(`!document.querySelector('${cp} [data-art-fix]')`));
// 같은 제목의 다른 글(답 아님, 작은 블록) → 창 그대로 · 그 글의 답(replyTo, 제목 다름, 작은 블록이어도) → 창이 바뀜 · 앞 판은 대화에 남음
await api('POST', `/api/convs/${C2.id}/messages/_test`, { as: ME, text: ['딴 이야기', '', '```artifact title="결과지"', '<p>딴 것</p>', '```'].join('\n') });
await sleep(1500);
r.U_같은제목_안바뀜 = await ev(`(document.querySelector('${W} iframe')?.getAttribute('src') || '').includes('/messages/${A1.id}/')`);
const R2 = (await api('POST', `/api/convs/${C2.id}/messages/_test`, { as: ME, replyTo: fix2?.id, text: ['고쳤어요', '', '```artifact title="권리분석 결과지 새 판"', page2('결과지 2판'), '```'].join('\n') })).message;
r.U_답으로_창바뀜 = !!R2 && !!(await until(`(() => { const p = document.querySelector('${W}'); return !!p && p.querySelector('.cm-art-title')?.textContent === '권리분석 결과지 새 판' && (p.querySelector('iframe')?.getAttribute('src') || '').includes('/messages/${R2.id}/art/1/raw'); })()`))
  && (await ev(`!!document.querySelector('${cp} [data-msg="${A1.id}"] [data-art-card]') && document.querySelectorAll('${cp} .aw-artpanel').length === 1`));
await shot('5_unsaved_new.png');
// 11b. (v10 C·C5) 블록 id = 같은 아티팩트: 크게 연 창에 같은 id 새 블록(답 아님·작은 블록) → 창이 새 판으로, 크게 그대로 · 다른 id·같은 제목 → 그대로 · Esc = 원래 크기
const idMsg = (id, title, body, disp = '') => api('POST', `/api/convs/${C2.id}/messages/_test`, { as: ME, text: ['보고', '', `\`\`\`artifact id="${id}" title="${title}"${disp}`, body, '```'].join('\n') });
const B1 = (await idMsg('rep', '보고 1판', page2('보고 1판'), ' display="panel"')).message;
r.C5_새블록_열림 = !!(await until(`(document.querySelector('${W} iframe')?.getAttribute('src') || '').includes('/messages/${B1.id}/')`));
await click(`${W} [data-art-big]`);
r.C_크게 = !!(await until(`!!document.querySelector('${cp} .aw-artpanel[data-art-big]') && !!document.querySelector('${cp} [data-art-dim]')`));
const B2 = (await idMsg('rep', '보고 2판', '<p>2판</p>')).message;
r.C5_같은id_따라감 = !!(await until(`(document.querySelector('${W} iframe')?.getAttribute('src') || '').includes('/messages/${B2.id}/') && !!document.querySelector('${cp} .aw-artpanel[data-art-big]')`));
await idMsg('other', '보고 2판', '<p>남</p>');
await sleep(1500);
r.C5_다른id_그대로 = await ev(`(document.querySelector('${W} iframe')?.getAttribute('src') || '').includes('/messages/${B2.id}/')`);
await click(`${cp} [data-art-dim]`);
r.C_덮개누르면_원래 = !!(await until(`!document.querySelector('${cp} .aw-artpanel[data-art-big]') && !!document.querySelector('${W}')`));

// 12. (v9 S1·S2·S3) 저장한 아티팩트도 대화 옆 창에서 고침: 도구 5개 · 메모·AI 패널 보내기 = 글 + 맥락 ctx (HTML 인용 없음 → 300KB도 됨) · 크게 보기 = /raw
//     다른 agent 것 = 보기 도구만 · 다른 아티팩트로 바꿔도 바깥 칸(.aw-artpanel)은 같은 요소(움직임 다시 안 돎) · 닫고 다시 열면 새 요소
const AG2 = (await api('POST', '/api/agents', { as: ME, name: '남의창' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const S1 = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: '큰 표', html: page2('큰 표 1판').replace('</body>', `<!-- ${'가'.repeat(100000)} --></body>`) })).dashboard;
const S2 = (await api('POST', `/api/projects/${AG2.id}/dashboards`, { as: ME, kind: 'html', title: '남의 표', html: page2('남의 표') })).dashboard;
const L1 = (await api('POST', `/api/convs/${C2.id}/messages/_test`, { as: ME, text: `[큰 표](acora:artifact/${AG.id}/${S1.id}) · [남의 표](acora:artifact/${AG2.id}/${S2.id})` })).message;
await until(`document.querySelectorAll('${cp} [data-msg="${L1.id}"] [data-art-card]').length === 2`);
await ev(`window.__bodies = []; window.__f0 = window.fetch; window.fetch = (u, o) => { if (o && o.body && /\\/messages$/.test(String(u))) window.__bodies.push(JSON.parse(o.body)); return window.__f0(u, o); }; true`);
await click(`${cp} [data-msg="${L1.id}"] [data-art-card]`);
const DW = `${cp} .aw-artpanel [data-dash-win="${S1.id}"]`;
r.S_창열림 = !!(await until(`(document.querySelector('${DW} iframe')?.getAttribute('src') || '').includes('/api/dashboards/${S1.id}/raw')`));
await ev(`window.__ap = document.querySelector('${cp} .aw-artpanel'); true`);
const icons = (sel) => ev(`[...document.querySelectorAll('${sel} .cm-art-bar button')].map((x) => Object.keys(x.dataset).join(',')).join('|')`);
const ic1 = await icons(DW);
r.S_도구5개 = ic1 === 'artBig|openOut|memoToggle|panelToggle|artClose' && (await ev(`(document.querySelector('${DW} iframe').getAttribute('src') || '').includes('pick=1')`));
if (!r.S_도구5개) console.log('저장본 창 도구', ic1);
await click(`${DW} [data-art-big]`);
r.S_크게보기_raw = !!(await until(`(document.querySelector('.aw-artpanel[data-art-big]')?.querySelector('iframe')?.getAttribute('src') || '').includes('/api/dashboards/${S1.id}/raw')`));
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
await until(`!document.querySelector('.aw-artpanel[data-art-big]')`);
// AI 패널: 고칠 점 → 글 + ctx (조각 없음)
await click(`${DW} [data-panel-toggle]`);
await until(`!!document.querySelector('${cp} [data-art-fix] textarea')`);
await type(`${cp} [data-art-fix] textarea`, '열 너비를 넓게');
await click(`${cp} [data-art-fix] .aw-send`);
const fixS = await humanBy((m) => m.text === '열 너비를 넓게');
const b1 = await ev(`window.__bodies.find((b) => b.text === '열 너비를 넓게') || null`);
r.S_AI패널_맥락 = !!fixS && !fixS.parts?.length && b1?.ctx?.kind === 'artifact' && b1.ctx.id === S1.id && !b1.parts && !!(await until(`!document.querySelector('${cp} [data-art-fix]')`));
if (!r.S_AI패널_맥락) console.log('AI 패널 보냄', b1, fixS);
// 메모: 요소 고름 → 글 + ctx
await sleep(800);
await click(`${DW} [data-memo-toggle]`);
await until(`!!document.querySelector('${DW} .cm-art-view.picking')`);
const fr3 = await ev(`(() => { const b = document.querySelector('${DW} iframe').getBoundingClientRect(); return { x: b.left, y: b.top }; })()`);
{ const x = Math.round(fr3.x + 80), y = Math.round(fr3.y + 40);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); }
await until(`(document.querySelector('${cp} [data-memo-target]')?.textContent || '').includes('큰 표 1판')`);
await type(`${cp} [data-memo-input]`, '제목 줄여');
await click(`${cp} [data-memo-send]`);
const memoS = await humanBy((m) => m.text.startsWith('이 부분(') && m.text.endsWith('제목 줄여'));
const b2 = await ev(`window.__bodies.find((b) => String(b.text).endsWith('제목 줄여')) || null`);
r.S_메모_맥락 = !!memoS && memoS.text.includes('"큰 표 1판"') && b2?.ctx?.id === S1.id && !b2.parts;
// 다른 agent의 아티팩트로 바꿈 → 보기 도구만 · 바깥 칸 같은 요소
await ev(`document.querySelectorAll('${cp} [data-msg="${L1.id}"] [data-art-card]')[1].click(); true`);
const DW2 = `${cp} .aw-artpanel [data-dash-win="${S2.id}"]`;
await until(`!!document.querySelector('${DW2} iframe')`);
const ic2 = await icons(DW2);
r.S_남의것_보기만 = ic2 === 'artBig|openOut|artClose' && !(await ev(`(document.querySelector('${DW2} iframe').getAttribute('src') || '').includes('pick=1')`));
r.S_바꿔도_같은칸 = await ev(`document.querySelector('${cp} .aw-artpanel') === window.__ap`);
if (!r.S_남의것_보기만 || !r.S_바꿔도_같은칸) console.log('남의 것', ic2);
await click(`${DW2} [data-art-close]`);
await until(`!document.querySelector('${cp} .aw-artpanel')`);
await click(`${cp} [data-msg="${L1.id}"] [data-art-card]`);
await until(`!!document.querySelector('${DW} iframe')`);
r.S_다시열면_새칸 = await ev(`!!document.querySelector('${cp} .aw-artpanel') && document.querySelector('${cp} .aw-artpanel') !== window.__ap`);
await ev(`window.fetch = window.__f0; true`);

ws.close();
console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
process.exit(bad.length ? 1 : 0);
