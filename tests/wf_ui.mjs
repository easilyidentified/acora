// Workflows 화면 시험 (11-27 F·G, src/apps/WorkflowsPage.jsx · src/slots/WfStart.jsx). 진짜 claude 없음
// 실행: node tests/run.mjs wf_ui
// U1 사이드바 → 화면 · 탭(Saved·추천·업종 2) · 카드 · 오른쪽 패널 전체 내용 · U2 Save = 고정 → Saved 탭 · 빈 화면 · U3 업종 (+) · U4 검색칸 없음·카드 모양 · U5 크게 보기
// U6 바로 써보기: agent 고르기 → 새 대화 → agent가 먼저 말 거는 카드(단계·빈칸) → 빈칸 채워 이대로 시작 · U7 이어서 → 단계 고치기 = 입력칸 workflow 편집
// U8 결과물 예시(H) = 패널에 실제 화면 요소로 · U9 Workflow 도우미(I, 가짜 답): 말 → 카드 → 열기 · 바로 써보기 · U10 Community 받기(J, 가짜 Supabase): 목록 → 좋아요 → 다운로드 → 업종 탭에 섞임 → 지우기 · W1 'Community에서 더 보기' 없음 · U11 올리기: 이메일 코드 로그인 → 고르기 → 검수 대기
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const SHOTS = process.env.SHOTS;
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const typeIn = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; const set = Object.getOwnPropertyDescriptor(t.constructor.prototype, 'value').set; set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
const count = (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
// agent는 화면을 Agent로 되돌린 뒤 만듦 (앞 시험이 Bots 화면을 남기면 Bots가 새 봇 대화를 만듦)
const ag = (await api('POST', '/api/agents', { as: ME, name: '써보기agent' })).agent;
const convsOf = async () => ((await api('GET', `/api/convs?as=${encodeURIComponent(ME)}`)).convs || []).filter((c) => c.projectId === ag.id);
const before = (await convsOf()).map((c) => c.id); // 시험을 여러 개 이어 돌리면 이미 대화가 있을 수 있음
const P = '[data-workflows-page]';

// U1 사이드바 첫 줄 Workflows → 화면
const first = await ev(`document.querySelector('.aw-quick .aw-row')?.hasAttribute('data-side-workflows')`);
await click('[data-side-workflows]');
await until(`document.querySelectorAll('${P} [data-wf-card]').length >= 5 && !!document.querySelector('${P} [data-wf-tab="blog"]')`); // 목록을 불러온 뒤
const tabs = await ev(`[...document.querySelectorAll('${P} [data-wf-tab]')].map((e) => e.dataset.wfTab).join()`);
const recN = await count(`${P} [data-wf-card]`);
const panel = await ev(`(() => { const p = document.querySelector('${P} [data-wf-panel]'); return p && { id: p.dataset.wfPanel, steps: p.querySelectorAll('[data-wf-step]').length, blank: !!p.querySelector('.wfp-tg.bl'), table: !!p.querySelector('table'), does: p.querySelectorAll('.wfp-pr').length, time: p.textContent.includes('분') }; })()`);
await shot('wf1-list.png');
r.U1_화면 = first === true && tabs === 'saved,rec,invest,blog' && recN >= 5 && panel?.steps === 3 && panel.blank && panel.table && panel.does >= 3 && panel.time
  && (await ev(`document.querySelector('[data-app-view="agent"]').hidden === false && !!document.querySelector('.aw-tab.on[data-tab="page:workflows"]')`)) === true; // 11-27: Agent 탭 안의 화면
if (!r.U1_화면) console.log({ first, tabs, recN, panel });

// U2 Save = 고정: 카드 고르기 → 저장 → Saved 탭 1개 · 카드 표시 → 풀기 → 빈 화면 + 추천 보기
await click(`${P} [data-wf-card="acora.doc-summary"]`);
const sw = await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.doc-summary'`);
await click(`${P} [data-wf-save]`);
await until(`document.querySelector('${P} [data-wf-save]')?.getAttribute('aria-pressed') === 'true'`);
const marked = await ev(`!!document.querySelector('${P} [data-wf-card="acora.doc-summary"][data-saved]')`);
await click(`${P} [data-wf-tab="saved"]`);
const savedCards = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 1 && document.querySelector('${P} [data-wf-tab="saved"] .wfp-cnt')?.textContent === '1'`);
const srv1 = (await api('GET', `/api/wf-catalog?as=${encodeURIComponent(ME)}`)).saved?.join();
await click(`${P} [data-wf-save]`);
const empty = await until(`!!document.querySelector('${P} [data-wf-empty] [data-wf-go-rec]')`);
await click(`${P} [data-wf-go-rec]`);
const back = await until(`document.querySelector('${P} [data-wf-tab="rec"]')?.classList.contains('on')`);
r.U2_Saved고정 = !!sw && !!marked && !!savedCards && srv1 === 'acora.doc-summary' && !!empty && !!back;
if (!r.U2_Saved고정) console.log({ sw, marked, savedCards, srv1, empty, back });

// U3 업종 (+): 사모펀드 켜기 → 탭 · 회사 첫 검토 메모 → 끄기
await click(`${P} [data-wf-tab-add]`);
await until(`!!document.querySelector('${P} [data-wf-ind="pe"]')`);
await click(`${P} [data-wf-ind="pe"]`);
const peTab = await until(`!!document.querySelector('${P} [data-wf-tab="pe"]')`);
await click(`${P} [data-wf-tab="pe"]`);
const peCards = await until(`[...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join() === 'acora.company-memo'`);
if (!(await ev(`!!document.querySelector('${P} [data-wf-ind="pe"]')`))) await click(`${P} [data-wf-tab-add]`); // 업종 창은 고른 뒤에도 열려 있음 (여러 개 고르기)
await until(`!!document.querySelector('${P} [data-wf-ind="pe"]')`);
await click(`${P} [data-wf-ind="pe"]`);
const peGone = await until(`!document.querySelector('${P} [data-wf-tab="pe"]') && document.querySelector('${P} [data-wf-tab="rec"]').classList.contains('on')`);
r.U3_업종탭 = !!peTab && !!peCards && !!peGone && ((await api('GET', `/api/wf-catalog?as=${encodeURIComponent(ME)}`)).tabs || []).join() === 'invest,blog';
if (!r.U3_업종탭) console.log({ peTab, peCards, peGone });

// U4 검색칸 없음 (11-27 사용자 정정) · 카드: 업종 작게 · 공식 = 제목 옆 인증 표시
const u4 = await ev(`({ search: !!document.querySelector('${P} input'), ver: !!document.querySelector('${P} [data-wf-card="acora.morning-brief"] .wfp-ct .wfp-ver'), ind: document.querySelector('${P} [data-wf-card="acora.morning-brief"] .wfp-inds-s')?.textContent })`);
r.U4_검색없음_카드 = u4.search === false && u4.ver && u4.ind === '투자';
if (!r.U4_검색없음_카드) console.log('U4', u4);

// U5 크게 보기
await click(`${P} [data-wf-expand]`);
const big = await until(`document.querySelectorAll('[data-wf-big] [data-wf-step]').length === 3`);
await shot('wf2-big.png');
await click('[data-wf-big] .bi-x');
r.U5_크게보기 = !!big && (await until(`!document.querySelector('[data-wf-big]')`));

// U6 바로 써보기 → 새 대화: 회의록 → 할 일
await click(`${P} [data-wf-card="acora.meeting-todo"]`);
await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.meeting-todo'`);
await click(`${P} [data-wf-try]`);
const pk = await until(`!!document.querySelector('[data-wf-new="${ag.id}"]')`);
await shot('wf3-picker.png');
const contOff = (await ev(`document.querySelector('[data-wf-cont="${ag.id}"]').disabled`)) === !before.length;
await click(`[data-wf-new="${ag.id}"]`);
const card = await until(`(() => { const v = document.querySelector('[data-app-view="agent"]'); const c = [...document.querySelectorAll('[data-wf-start="acora.meeting-todo"]')].find((e) => e.offsetParent); return !v.hidden && c && c.querySelectorAll('.wfs-steps li').length === 3 && !!c.querySelector('[data-wf-blank]'); })()`, 10000);
await shot('wf4-card.png');
const convs1 = (await convsOf()).filter((c) => !before.includes(c.id)); // 새 대화 하나
const goOff = await ev(`[...document.querySelectorAll('[data-wf-start] [data-wf-go]')].find((e) => e.offsetParent)?.disabled`);
await typeIn('[data-wf-start] [data-wf-blank]', '회의/주간회의.txt');
await until(`[...document.querySelectorAll('[data-wf-start] [data-wf-go]')].find((e) => e.offsetParent)?.disabled === false`);
await ev(`[...document.querySelectorAll('[data-wf-start] [data-wf-go]')].find((e) => e.offsetParent).click(), true`);
const sentPlan = await (async () => { for (let i = 0; i < 30; i++) { const d = await api('GET', `/api/convs/${convs1[0]?.id}/messages?as=${encodeURIComponent(ME)}`); const p = d.conv?.plans?.[0]; if (p) return p; await sleep(300); } return null; })();
const started = await until(`!![...document.querySelectorAll('[data-wf-started]')].find((e) => e.offsetParent)`);
r.U6_바로써보기 = !!pk && contOff && !!card && convs1.length === 1 && goOff === true && sentPlan?.nodes[1]?.items[0].text === '회의/주간회의.txt' && sentPlan.nodes[0].kind === 'start' && sentPlan.nodes.every((x) => x.kind === 'start' || x.est > 0) && !!started;
if (!r.U6_바로써보기) console.log((await convsOf()).map((c) => [c.id, c.title, c.createdAt, c.origin, c.via]));
if (!r.U6_바로써보기) console.log({ pk, contOff, card, convs: convs1.length, goOff, sentPlan: sentPlan?.nodes?.[0], started });

// U7 이어서 → 단계 고치기: 같은 대화에 카드 하나 더 → 입력칸이 workflow 편집으로, 단계 3개
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="acora.doc-summary"]')`); // 화면을 다시 열면 목록을 새로 불러옴
await click(`${P} [data-wf-card="acora.doc-summary"]`);
await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.doc-summary'`);
await click(`${P} [data-wf-try]`);
await until(`document.querySelector('[data-wf-cont="${ag.id}"]')?.disabled === false`);
await click(`[data-wf-cont="${ag.id}"]`);
const card2 = await until(`!![...document.querySelectorAll('[data-wf-start="acora.doc-summary"]')].find((e) => e.offsetParent)`, 10000);
const convs2 = (await convsOf()).filter((c) => !before.includes(c.id)); // 이어서 = 새 대화 안 만듦
await ev(`[...document.querySelectorAll('[data-wf-start="acora.doc-summary"] [data-wf-edit]')].find((e) => e.offsetParent).click(), true`);
const ed = await until(`(() => { const e = [...document.querySelectorAll('[data-plan-editor]')].find((x) => x.offsetParent); return e && e.querySelectorAll('[data-plan-node]').length === 3; })()`);
await shot('wf5-edit.png');
r.U7_단계고치기 = !!card2 && convs2.length === 1 && !!ed;
if (!r.U7_단계고치기) console.log({ card2, convs: convs2.length, ed, dom: await ev(`[...document.querySelectorAll('[data-wf-start]')].map((e) => e.dataset.wfStart + ':' + !!e.offsetParent).join()`), msgs: ((await api('GET', `/api/convs/${convs1[0]?.id}/messages?as=${encodeURIComponent(ME)}`)).messages || []).map((m) => m.wfStart?.id || m.authorType).join() });

// U8 결과물 예시: 패널에 숫자 묶음·표가 실제로 그려짐 (값은 예시)
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="acora.meeting-todo"]')`);
await click(`${P} [data-wf-tab="rec"]`); await click(`${P} [data-wf-card="acora.meeting-todo"]`);
const ex = await until(`(() => { const e = document.querySelector('${P} [data-wf-panel] [data-wf-ex]'); return e && e.querySelector('table') && e.textContent.includes('담당 미정') && !e.textContent.includes('\`\`\`'); })()`);
await shot('wf6-example.png');
r.U8_결과물예시 = !!ex;

// U9 도우미: 아이콘 → 창 → 말 보내기 → 카드 → 열기(패널) · 바로 써보기(agent 고르기)
await click(`${P} [data-wf-ai]`);
const hOpen = await until(`!!document.querySelector('[data-wf-helper] [data-wfh-input]')`);
await typeIn('[data-wfh-input]', '긴 계약서 요약해 줘');
await click('[data-wfh-send]');
const hCard = await until(`!!document.querySelector('[data-wf-helper] [data-wfh-pick="acora.doc-summary"]')`);
await shot('wf7-helper.png');
await ev(`document.querySelector('[data-wfh-pick="acora.doc-summary"] [data-wfh-open]').click(), true`);
const hPanel = await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.doc-summary'`);
await click(`${P} [data-wf-card="acora.meeting-todo"]`); // 다른 것을 골라 둔 뒤 도우미 [바로 써보기] → 그 workflow로 바뀌고 agent 고르기
await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.meeting-todo'`);
await ev(`document.querySelector('[data-wfh-pick="acora.doc-summary"] [data-wfh-try]').click(), true`);
const hTry = await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'acora.doc-summary' && !!document.querySelector('[data-wf-picker]')`);
const hKept = ((await api('GET', `/api/wf-helper?as=${encodeURIComponent(ME)}`)).messages || []).length === 2;
r.U9_도우미 = !!hOpen && !!hCard && !!hPanel && !!hTry && hKept;
if (!r.U9_도우미) console.log({ hOpen, hCard, hPanel, hTry, hKept });
await click('[data-wf-helper] .bi-x');

// U10 Community 받기: 버튼 → 같은 화면(제목·버튼만 바뀜, 패널에 단계) → 좋아요 → 다운로드 → 받음 → 돌아가기 → 마케팅 탭에 섞임 → 패널 지우기
await click(`${P} [data-wf-community]`);
const cList = await until(`!!document.querySelector('${P}[data-wf-mode="comm"] [data-wf-card="kim.weekly-report"] [data-wfc-dl]') && document.querySelector('${P} h1').textContent === 'Community' && document.querySelector('${P} [data-wf-community]').textContent === 'Workflows' && !!document.querySelector('${P} [data-wf-panel="kim.weekly-report"] [data-wf-step]') && !!document.querySelector('${P} [data-wf-dl]')`);
await ev(`document.querySelector('[data-wf-card="kim.weekly-report"] [data-wfc-like]').click(), true`);
const cLike = await until(`(() => { const b = document.querySelector('[data-wf-card="kim.weekly-report"] [data-wfc-like]'); return b.getAttribute('aria-pressed') === 'true' && b.textContent.trim() === '1'; })()`);
await shot('wf8-community.png');
await ev(`document.querySelector('[data-wf-card="kim.weekly-report"] [data-wfc-dl]').click(), true`);
const cTrust = await until(`!!document.querySelector('[data-wf-trust="kim.weekly-report"] [data-wf-trust-step]') && document.querySelector('[data-wf-trust-ok]')?.disabled === false`); // 신뢰 확인 창 (전체 글)
await shot('wf8b-trust.png');
await click('[data-wf-trust-ok]');
const cHave = await until(`!!document.querySelector('[data-wf-card="kim.weekly-report"] [data-wfc-have]')`);
await click(`${P} [data-wf-community]`); await until(`document.querySelector('${P}').dataset.wfMode === 'local'`);
await click(`${P} [data-wf-tab-add]`); await until(`!!document.querySelector('${P} [data-wf-ind="marketing"]')`);
if (!(await ev(`document.querySelector('${P} [data-wf-ind="marketing"]').getAttribute('aria-pressed') === 'true'`))) await click(`${P} [data-wf-ind="marketing"]`);
await until(`!!document.querySelector('${P} [data-wf-tab="marketing"]')`); await click(`${P} [data-wf-tab="marketing"]`);
const cMixed = await until(`!!document.querySelector('${P} [data-wf-card="kim.weekly-report"]') && !document.querySelector('${P} [data-wf-comm-more]')`); // W1: 아래 'Community에서 더 보기' 없음 (위 Community 버튼만)
await click(`${P} [data-wf-card="kim.weekly-report"]`);
await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'kim.weekly-report'`);
await click(`${P} [data-wf-remove]`);
const cGone = await until(`!document.querySelector('${P} [data-wf-card="kim.weekly-report"]')`);
r.U10_Community받기 = !!cList && !!cLike && !!cTrust && !!cHave && !!cMixed && !!cGone;
if (!r.U10_Community받기) console.log({ cList, cLike, cHave, cMixed, cGone });

// U11 Community 올리기: [올리기] → 이메일 → 코드 → 로그인 → 대화에서 보낸 workflow 고르기 → 제목 → 올리기 → 검수 대기
await click(`${P} [data-wf-community]`);
await until(`!!document.querySelector('[data-wf-upload]:not([disabled])')`);
await click('[data-wf-upload]');
await until(`!!document.querySelector('[data-wfc-email]')`);
await typeIn('[data-wfc-email]', 'me@example.com'); await until(`document.querySelector('[data-wfc-send-code]')?.disabled === false`); await click('[data-wfc-send-code]');
await until(`!!document.querySelector('[data-wfc-code]')`);
await typeIn('[data-wfc-code]', '123456'); await until(`document.querySelector('[data-wfc-verify]')?.disabled === false`); await click('[data-wfc-verify]');
const uMe = await until(`document.querySelector('[data-wfc-me]')?.textContent.includes('me@example.com') && !!document.querySelector('[data-wfc-draft]')`);
await click('[data-wfc-draft]');
await until(`!!document.querySelector('[data-wfc-title]')`);
await typeIn('[data-wfc-title]', '내 회의록 정리'); await click('[data-wfc-uind="hr"]');
await shot('wf9-upload.png');
await until(`document.querySelector('[data-wfc-submit]')?.disabled === false`); await click('[data-wfc-submit]');
const uDone = await until(`!!document.querySelector('[data-wfc-done]') && document.querySelector('[data-wfc-mine]')?.dataset.status === 'pending'`);
r.U11_Community올리기 = !!uMe && !!uDone;
if (!r.U11_Community올리기) console.log({ uMe, uDone, err: await ev(`document.querySelector('[data-wfc-err]')?.textContent`) });
await click('[data-wfc-up] .bi-x');

// U12 Community AI (W2): Community 화면에도 ✦ = 같은 도우미 (Community 목록에서 고름, 기록 따로) → 카드 [열기]만 (받기 전이라 저장·바로 써보기 없음) → 그 workflow 패널
await until(`document.querySelector('${P}').dataset.wfMode === 'comm'`);
const cAiBtn = await ev(`!!document.querySelector('${P} [data-wf-ai]') && !!document.querySelector('${P} [data-wf-upload]')`);
await click(`${P} [data-wf-ai]`);
await until(`!!document.querySelector('[data-wf-helper] [data-wfh-input]')`);
const cAiEmpty = await count('[data-wf-helper] [data-wfh-msg]') === 0; // 내 Workflows 도우미 기록과 따로
await typeIn('[data-wfh-input]', '주간 보고서 쓰는 것');
await click('[data-wfh-send]');
const cAiCard = await until(`!!document.querySelector('[data-wf-helper] [data-wfh-pick="kim.weekly-report"] [data-wfh-open]') && !document.querySelector('[data-wf-helper] [data-wfh-save], [data-wf-helper] [data-wfh-try]')`);
await shot('wf10-community-ai.png');
await ev(`document.querySelector('[data-wfh-pick="kim.weekly-report"] [data-wfh-open]').click(), true`);
const cAiOpen = await until(`document.querySelector('${P}').dataset.wfMode === 'comm' && document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === 'kim.weekly-report'`);
const cAiKept = ((await api('GET', `/api/wf-helper?as=${encodeURIComponent(ME)}&scope=comm`)).messages || []).length === 2 && ((await api('GET', `/api/wf-helper?as=${encodeURIComponent(ME)}`)).messages || []).length === 2;
r.U12_Community_AI = !!cAiBtn && cAiEmpty && !!cAiCard && !!cAiOpen && cAiKept;
if (!r.U12_Community_AI) console.log({ cAiBtn, cAiEmpty, cAiCard, cAiOpen, cAiKept });
await click('[data-wf-helper] .bi-x');

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
