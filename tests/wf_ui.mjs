// Workflows 화면 시험 (v7 Z2, src/apps/WorkflowsPage.jsx · WfCard.jsx · src/slots/WfStart.jsx · 시안 docs/mockups/v7-workflows). 진짜 claude 없음
// 실행: node tests/run.mjs wf_ui   (가짜 Supabase 씨앗 = tests/run.mjs: park.hypo-check(소개·그림 2장·```workflow·병렬·되돌아감) · kim.weekly-report)
// V1 사이드바 → 화면 · 탭 7(Saved·추천·유형 5) · 카드 칸(지도·유형·제목·설명·시간·닉네임·♥·써 본 횟수) · Verified·설정 칩·다운로드 없음
// V2 패널 = 소개(readme) 렌더: 제목·표·넘겨 보기(Storage 그림)·첨부 링크(내려받기)·```workflow = 지도 + [캔버스 펼치기]
// V3 Saved 고정 → Saved 탭 · 풀기 → 빈 화면 · V4 유형 탭 · V5 크게 보기: 캔버스 펼치기 → 읽기 전용 캔버스(실행·가져오기·복사 없음) · 아래 줄 고정
// V6 [바로 써보기] → 신뢰 창(취소·다시 묻지 않음 꺼짐) → [신뢰하고 써보기] → 고르기(agent + 구분선 + 독립 대화) → 독립 대화 새 대화 → 시작 카드 · tries +1 (서버)
// V7 '다시 묻지 않음' 켜고 → agent 새 대화 → 빈칸 채워 시작 · 다시 [바로 써보기] = 신뢰 창 없이 고르기 → 이어서 = 같은 대화 → 단계 고치기
// V8 크게 보기 [바로 써보기] → 신뢰 창 → 고르기(크게 보기 아래 줄) → 독립 대화 이어서 = 같은 대화
// V9 도우미: 말 → 카드 → 열기 · 바로 써보기(같은 신뢰 문) · V10 카드 우클릭 'workflow 바로 복사' → 신뢰 창 [신뢰하고 복사] → 클립보드 → 입력칸 칩 · 신뢰한 것은 창 없이
// V11 대화 렌더(한 렌더러): 그림 2장 문단 = 넘겨 보기 · ```workflow = 코드 블록 그대로 · V12 올리기 아이콘 = 올리기 창
// v13 Community: V13 종류 거르기(전체·Workflows·Skills) · skill 카드 · V14 skill 패널 ↔ 쓰는 workflow · V15 [설치] = 신뢰 창 → Plugins에 들어감 → [설치됨] · 도우미 skill 카드 · V17 더보기 (v16): 60개씩 그림
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
import { clipToPart } from '../shared/parts.mjs';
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
const rclick = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect();
  return !e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 20, clientY: b.top + b.height / 2 })); })()`);
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.removeItem('acora.app.last.${ME}'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
const ag = (await api('POST', '/api/agents', { as: ME, name: '써보기agent' })).agent;
const allConvs = async () => (await api('GET', `/api/convs?${Q}`)).convs || [];
const before = (await allConvs()).map((c) => c.id); // 시험을 여러 개 이어 돌리면 이미 대화가 있을 수 있음
const soloBefore = (await allConvs()).filter((c) => !c.projectId).length;
const fresh = async () => api('GET', `/api/wf-community?${Q}&fresh=1`);
const P = '[data-workflows-page]', H = 'park.hypo-check', K = 'kim.weekly-report';
const panelIs = (id) => until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === '${id}'`);
const visible = (sel) => `[...document.querySelectorAll('${sel}')].find((e) => e.offsetParent)`;
const pn = `${P} [data-wf-panel="${H}"]`, pk7 = `${P} [data-wf-panel="${K}"]`, S = 'skill.humanizer', ps = `${P} [data-wf-panel="${S}"]`;

// V1 사이드바 첫 줄 Community → 화면 · 탭 9 · 카드 칸
const first = await ev(`(() => { const e = document.querySelector('.aw-quick .aw-row'); return e?.hasAttribute('data-side-workflows') && e.textContent.trim() === 'Community'; })()`);
await click('[data-side-workflows]');
await until(`document.querySelectorAll('${P} [data-wf-card]').length >= 2`);
const tabs = await ev(`[...document.querySelectorAll('${P} [data-wf-tab]')].map((e) => e.dataset.wfTab).join()`);
const card = await ev(`(() => { const c = document.querySelector('${P} [data-wf-card="${H}"]'), m = c?.querySelector('[data-plan-map][data-card]'); return c && {
  order: [...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join(), map: !!m && m.offsetHeight === 24 && m.offsetWidth === 150, start: !!m?.querySelector('circle.st'), back: !!m?.querySelector('[data-back]'), rects: m?.querySelectorAll('rect').length,
  border: m && getComputedStyle(m).borderTopWidth, types: c.querySelector('[data-wf-types]')?.textContent, title: c.querySelector('.wfp-ct')?.textContent, sum: c.querySelector('[data-wf-sum]')?.textContent,
  time: c.querySelector('[data-wf-time]')?.textContent, by: c.querySelector('[data-wf-by] .aw-ellipsis')?.textContent, likes: c.querySelector('[data-wf-likes]')?.textContent, tries: c.querySelector('[data-wf-tries]')?.textContent,
  h1: document.querySelector('${P} .wfp-h1')?.textContent, dead: document.querySelectorAll('${P} .wfp-ver, ${P} .wfp-set, ${P} [data-wfc-dl], ${P} [data-wf-community], ${P} [data-wf-tab-add]').length, kimTime: document.querySelector('${P} [data-wf-card="${K}"] [data-wf-time]')?.textContent }; })()`);
await shot('wf1-list.png');
r.V1_화면_탭7_카드 = first === true && tabs === 'saved,rec,research,marketing,sales,ops,dev,design,video' && card?.order === `${H},${K},${S}` && card.h1 === 'Community' && card.map && card.start && card.back && card.rects === 5 && card.border === '0px'
  && card.types === 'Workflow리서치 · 운영' && card.title === '가설 검증 리서치' && card.sum === '그 주장을 결정의 근거로 써도 되는지' && card.time === '요청에 따라 다름' && card.by === 'insight_lab' && card.likes === '3' && card.tries === '7'
  && card.dead === 0 && card.kimTime === '~3분' && (await ev(`!!document.querySelector('.aw-tab.on[data-tab="page:workflows"]')`)) === true;
if (!r.V1_화면_탭7_카드) console.log('V1', { first, tabs, card });

// V2 패널 = 소개 렌더 (대화와 같은 렌더러)
await panelIs(H);
const v2 = await until(`(() => { const p = document.querySelector('${pn}'), car = p?.querySelector('[data-wf-readme] [data-carousel="2"]'), img = car?.querySelector('img'), f = p?.querySelector('[data-file-link]'), w = p?.querySelector('[data-readme-wf]');
  return p && car && img?.complete && img.naturalWidth > 0 && { h2: [...p.querySelectorAll('[data-wf-readme] h2')].map((e) => e.textContent).join(), table: !!p.querySelector('[data-wf-readme] table'), src: img.getAttribute('src'), at: car.querySelector('[data-car-at]').textContent,
    file: f && { href: f.getAttribute('href'), dl: f.hasAttribute('download') }, noPrompt: !p.textContent.includes('사이트에서만 보이는 글'), nums: p.querySelectorAll('[data-wf-nums] .wfp-n').length, wf: w?.textContent, wfMap: !!w?.querySelector('[data-plan-map][data-card]'), like: p.querySelector('[data-wf-like]')?.textContent, by: p.querySelector('.wfp-pnt .wfp-muted')?.textContent }; })()`);
await click(`${pn} [data-car-next]`);
const v2next = await until(`document.querySelector('${pn} [data-carousel] [data-car-at]')?.textContent === '2 / 2'`);
await shot('wf2-panel.png');
r.V2_패널_소개 = !!v2 && v2.h2 === '활용 목적,결과물 미리보기,단계 상세' && v2.table && v2.src.startsWith('/api/wf-file/community/11111111-2222-3333-4444-555555555555/park.hypo-check/') && v2.at === '1 / 2'
  && v2.file?.dl && v2.file.href.startsWith('/api/wf-file/community/') && v2.noPrompt && v2.nums === 3 && v2.wf === '캔버스 펼치기 · 4단계' && v2.wfMap && v2.like === '3' && v2.by === 'insight_lab' && !!v2next;
if (!r.V2_패널_소개) console.log('V2', v2, v2next);

// V3 Saved 고정 → Saved 탭 1개 → 풀기 → 빈 화면 + 추천 보기
await click(`${pn} [data-wf-save]`);
await until(`document.querySelector('${P} [data-wf-save]')?.getAttribute('aria-pressed') === 'true'`);
await click(`${P} [data-wf-tab="saved"]`);
const savedCards = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 1 && !!document.querySelector('${P} [data-wf-card="${H}"][data-saved]') && document.querySelector('${P} [data-wf-tab="saved"] .wfp-cnt')?.textContent === '1'`);
const srv1 = (await api('GET', `/api/wf-community?${Q}`)).saved?.join();
await click(`${P} [data-wf-save]`);
const empty = await until(`!!document.querySelector('${P} [data-wf-empty] [data-wf-go-rec]')`);
await click(`${P} [data-wf-go-rec]`);
const back = await until(`document.querySelector('${P} [data-wf-tab="rec"]')?.classList.contains('on')`);
r.V3_Saved고정 = !!savedCards && srv1 === H && !!empty && !!back;
if (!r.V3_Saved고정) console.log('V3', { savedCards, srv1, empty, back });

// V4 유형 탭: 마케팅 = 주간 보고서만 · 영업·고객 = 빈 화면 · 운영 = 가설 검증
await click(`${P} [data-wf-tab="marketing"]`);
const mk = await until(`[...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join() === '${K}'`);
await click(`${P} [data-wf-tab="sales"]`);
const sl = await until(`!!document.querySelector('${P} [data-wf-empty]') && !document.querySelector('${P} [data-wf-card]')`);
await click(`${P} [data-wf-tab="ops"]`);
const op = await until(`[...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join() === '${H}'`);
await click(`${P} [data-wf-tab="rec"]`);
r.V4_유형탭 = !!mk && !!sl && !!op;

// V5 크게 보기: 패널 [캔버스 펼치기] → 크게 보기 = 읽기 전용 캔버스(실행·가져오기·복사 없음) · 본문만 스크롤 · 아래 줄 고정
await panelIs(H);
await click(`${pn} [data-readme-wf]`);
const v5 = await until(`(() => { const b = document.querySelector('[data-wf-big]'), body = b?.querySelector('.wfp-big-body'), cv = b?.querySelector('[data-readme-canvas]'), f = b?.querySelector('[data-wf-big-foot]');
  return b && cv && cv.querySelectorAll('[data-plan-node]').length === 5 && { no: b.querySelectorAll('[data-wf-run], [data-wf-import], [data-wf-copy]').length, footOut: !body.contains(f), scroll: getComputedStyle(body).overflowY, tryIn: !!f.querySelector('[data-wf-try]'),
    carousel: !!body.querySelector('[data-carousel="2"]'), w: f.querySelector('[data-wf-try]').offsetWidth / f.clientWidth }; })()`, 10000);
await shot('wf3-big.png');
if (!v5) console.log('V5 캔버스', await ev(`document.querySelector('[data-wf-big] [data-readme-canvas]')?.querySelectorAll('[data-plan-node]').length`));
const v5b = await ev(`(() => { const b = document.querySelector('[data-wf-big]'), body = b.querySelector('.wfp-big-body'), f = b.querySelector('[data-wf-big-foot]'), y0 = f.getBoundingClientRect().bottom; body.scrollTop = 1e6; const y1 = f.getBoundingClientRect().bottom; return { same: Math.abs(y0 - y1) < 1, atEnd: Math.abs(y1 - b.getBoundingClientRect().bottom) < 3 }; })()`);
await sleep(400); await shot('wf3b-big-canvas.png');
await click('[data-wf-big] .bi-x');
const closed = await until(`!document.querySelector('[data-wf-big]')`);
await click(`${pn} [data-wf-expand]`);
const viaExpand = await until(`!!document.querySelector('[data-wf-big] [data-readme-canvas]')`);
await click('[data-wf-big] .bi-x'); await until(`!document.querySelector('[data-wf-big]')`);
r.V5_크게보기 = !!v5 && v5.no === 0 && v5.footOut && v5.scroll === 'auto' && v5.tryIn && v5.carousel && v5.w > 0.9 && v5b?.same && v5b.atEnd && !!closed && !!viaExpand;
if (!r.V5_크게보기) console.log('V5', v5, v5b, { closed, viaExpand });

// V6 [바로 써보기] → 신뢰 창 → 취소 → 다시 → [신뢰하고 써보기] → 고르기 → 독립 대화 새 대화 → 시작 카드 · tries +1
await click(`${pn} [data-wf-try]`);
const t1 = await until(`(() => { const t = document.querySelector('[data-wf-trust="${H}"]'); return t && { h: t.querySelector('h4').textContent, w: t.querySelector('.wfp-ask-w').textContent, again: t.querySelector('[data-wf-trust-again]').checked, ok: t.querySelector('[data-wf-trust-ok]').textContent }; })()`);
await shot('wf4-trust.png');
await click('[data-wf-trust-cancel]');
const cancelled = await until(`!document.querySelector('[data-wf-trust]') && !document.querySelector('[data-wf-picker]')`);
await click(`${pn} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust-ok]')`);
await click('[data-wf-trust-ok]');
const pk = await until(`(() => { const p = document.querySelector('${pn} [data-wf-picker]'); if (!p || !p.querySelector('[data-wf-agent="${ag.id}"]')) return null; const rows = [...p.querySelectorAll('[data-wf-agent]')]; const last = rows[rows.length - 1];
  return { agent: !!p.querySelector('[data-wf-agent="${ag.id}"] .aw-agav'), last: last?.dataset.wfAgent, name: last?.querySelector('.wfp-pk-name')?.textContent, sep: last?.previousElementSibling?.getAttribute('role') === 'separator', cont: p.querySelector('[data-wf-cont="solo"]').disabled }; })()`);
await shot('wf5-picker.png');
await click(`${pn} [data-wf-new="solo"]`);
const soloCard = await until(`(() => { const v = document.querySelector('[data-app-view="agent"]'); const c = ${visible(`[data-wf-start="${H}"]`)}; return !v.hidden && c && !!c.querySelector('[data-wf-blank]'); })()`, 10000);
const solo = (await allConvs()).filter((c) => !before.includes(c.id) && !c.projectId);
const f6 = await fresh();
const tries6 = f6.items?.find((w) => w.id === H)?.tries;
r.V6_신뢰창_독립대화 = t1?.h === '이 사용자와 workflow를 신뢰하시나요?' && t1.w.includes('insight_lab') && t1.w.includes('가설 검증 리서치') && t1.again === false && t1.ok === '신뢰하고 써보기' && !!cancelled
  && pk?.agent && pk.last === 'solo' && pk.name === '독립 대화' && pk.sep && pk.cont === !soloBefore && !!soloCard && solo.length === 1 && tries6 === 8 && !(f6.trusted || []).includes(H);
if (!r.V6_신뢰창_독립대화) console.log('V6', { t1, cancelled, pk, soloCard, solo: solo.length, tries6, trusted: f6.trusted });

// V7 다시 묻지 않음 → agent 새 대화 → 빈칸 채워 시작 · 다시 [바로 써보기] = 신뢰 창 없이 고르기 → 이어서 → 단계 고치기
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`);
await panelIs(K);
await click(`${pk7} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust="${K}"] [data-wf-trust-again]')`);
await click('[data-wf-trust-again]');
await until(`document.querySelector('[data-wf-trust-again]').checked`);
await click('[data-wf-trust-ok]');
await until(`!!document.querySelector('${pk7} [data-wf-new="${ag.id}"]')`);
const trusted7 = (await api('GET', `/api/wf-community?${Q}`)).trusted || [];
await click(`${pk7} [data-wf-new="${ag.id}"]`);
const card7 = await until(`!!${visible(`[data-wf-start="${K}"] [data-wf-blank]`)}`, 10000);
const agConvs = async () => (await allConvs()).filter((c) => c.projectId === ag.id && !before.includes(c.id));
const conv7 = (await agConvs())[0];
await ev(`(() => { const t = ${visible(`[data-wf-start="${K}"] [data-wf-blank]`)}; const set = Object.getOwnPropertyDescriptor(t.constructor.prototype, 'value').set; set.call(t, '월 회의, 화 고객 미팅'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await until(`${visible(`[data-wf-start="${K}"] [data-wf-go]`)}?.disabled === false`);
await ev(`${visible(`[data-wf-start="${K}"] [data-wf-go]`)}.click(), true`);
const sentPlan = await (async () => { for (let i = 0; i < 30; i++) { const d = await api('GET', `/api/convs/${conv7?.id}/messages?${Q}`); const p = d.conv?.plans?.[0]; if (p) return p; await sleep(300); } return null; })();
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`); await panelIs(K); // 화면을 다시 열면 첫 카드가 골라짐
await click(`${pk7} [data-wf-try]`);
const direct = await until(`!!document.querySelector('${pk7} [data-wf-picker]') && !document.querySelector('[data-wf-trust]')`);
await until(`document.querySelector('${pk7} [data-wf-cont="${ag.id}"]')?.disabled === false`);
await click(`${pk7} [data-wf-cont="${ag.id}"]`);
await until(`document.querySelectorAll('[data-pane="conv:${conv7?.id}"] [data-wf-start="${K}"]').length === 2`, 10000);
const sameConv = (await agConvs()).length === 1;
await ev(`[...document.querySelectorAll('[data-pane="conv:${conv7?.id}"] [data-wf-start="${K}"] [data-wf-edit]')].pop()?.click(), true`);
const ed = await until(`(() => { const e = ${visible('[data-plan-editor]')}; return e && e.querySelectorAll('[data-plan-node]').length >= 1; })()`);
r.V7_다시묻지않음_agent = trusted7.includes(K) && !!card7 && !!sentPlan?.nodes?.some((x) => x.items?.some((it) => it.text === '월 회의, 화 고객 미팅')) && !!direct && sameConv && !!ed;
if (!r.V7_다시묻지않음_agent) console.log('V7', { trusted7, card7, sent: !!sentPlan, direct, sameConv, ed });

// V8 크게 보기 [바로 써보기] → 신뢰 창 → 고르기(크게 보기 아래 줄) → 독립 대화 이어서 = 같은 대화
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${H}"]')`);
await click(`${P} [data-wf-card="${H}"]`); await panelIs(H);
await click(`${pn} [data-wf-expand]`);
await until(`!!document.querySelector('[data-wf-big-foot] [data-wf-try]')`);
await click('[data-wf-big-foot] [data-wf-try]');
await until(`!!document.querySelector('[data-wf-trust="${H}"]')`);
await click('[data-wf-trust-ok]');
const pk8 = await until(`document.querySelector('[data-wf-big-foot] [data-wf-picker] [data-wf-cont="solo"]')?.disabled === false`);
await shot('wf5b-big-picker.png');
await click('[data-wf-big-foot] [data-wf-cont="solo"]');
const soloTwo = await until(`!document.querySelector('[data-wf-big]') && document.querySelectorAll('[data-pane="conv:${solo[0]?.id}"] [data-wf-start="${H}"]').length === 2`, 10000);
r.V8_크게보기_써보기 = !!pk8 && !!soloTwo && (await allConvs()).filter((c) => !before.includes(c.id) && !c.projectId).length === 1;
if (!r.V8_크게보기_써보기) console.log('V8', { pk8, soloTwo });

// V9 도우미: 말 → 카드 → 열기(패널) · 바로 써보기 = 같은 신뢰 문 (가설 검증 = 아직 묻는 것)
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`); await panelIs(K);
await click(`${P} [data-wf-ai]`);
const hOpen = await until(`!!document.querySelector('[data-wf-helper] [data-wfh-input]')`);
await typeIn('[data-wfh-input]', '가설 검증');
await click('[data-wfh-send]');
const hCard = await until(`!!document.querySelector('[data-wf-helper] [data-wfh-pick="${H}"] [data-wfh-try]')`);
await ev(`document.querySelector('[data-wfh-pick="${H}"] [data-wfh-open]').click(), true`);
const hPanel = await panelIs(H);
await click(`${P} [data-wf-card="${K}"]`); await panelIs(K);
await ev(`document.querySelector('[data-wfh-pick="${H}"] [data-wfh-try]').click(), true`);
const hTrust = await until(`!!document.querySelector('[data-wf-trust="${H}"]')`);
await click('[data-wf-trust-ok]');
const hTry = await until(`document.querySelector('${P} [data-wf-panel]')?.dataset.wfPanel === '${H}' && !!document.querySelector('${pn} [data-wf-picker]')`);
r.V9_도우미 = !!hOpen && !!hCard && !!hPanel && !!hTrust && !!hTry;
if (!r.V9_도우미) console.log('V9', { hOpen, hCard, hPanel, hTrust, hTry });
await click('[data-wf-helper] .bi-x');
await click(`${pn} [data-wf-picker] .bi-x`);

// V10 카드 우클릭 'workflow 바로 복사' → 신뢰 창 [신뢰하고 복사] → 클립보드 = workflow 조각 → 입력칸 칩 · 신뢰한 것(주간 보고서)은 창 없이
await call('Browser.grantPermissions', { origin: new URL(BASE).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await call('Page.bringToFront');
await ev(`navigator.clipboard.writeText('-').then(() => true)`);
await rclick(`${P} [data-wf-card="${H}"]`);
const menu = await until(`(() => { const m = document.querySelector('[data-item-menu="workflow"]'); return m && [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent).join(); })()`);
await shot('wf6-menu.png');
await click('[data-item-menu="workflow"] [data-item-act="copy"]');
const t10 = await until(`document.querySelector('[data-wf-trust="${H}"] [data-wf-trust-ok]')?.textContent`);
await click('[data-wf-trust-ok]');
const clip = await until(`navigator.clipboard.readText().then((t) => (t && t !== '-' ? t : null)).catch(() => null)`);
const part = clipToPart(clip);
await ev(`navigator.clipboard.writeText('-').then(() => true)`);
await rclick(`${P} [data-wf-card="${K}"]`);
await until(`!!document.querySelector('[data-item-menu="workflow"] [data-item-act="copy"]')`);
await click('[data-item-menu="workflow"] [data-item-act="copy"]');
const clip2 = await until(`navigator.clipboard.readText().then((t) => (t && t !== '-' ? t : null)).catch(() => null)`);
const noAsk = !(await ev(`!!document.querySelector('[data-wf-trust]')`)) && clipToPart(clip2)?.title === '주간 보고서 쓰기';
await fire('mmp:open-conv', { id: solo[0]?.id });
const C = `[data-pane="conv:${solo[0]?.id}"] [data-composer]`;
await until(`!!${visible(`${C} textarea`)}`);
await ev(`(() => { const el = ${visible(`${C} textarea`)}; el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(clip || '')}); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; })()`);
const chip = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach] [data-part="workflow"]'); return c && c.textContent.includes('가설 검증 리서치'); })()`);
await shot('wf7-chip.png');
r.V10_우클릭복사 = menu === 'workflow 바로 복사' && t10 === '신뢰하고 복사' && part?.type === 'workflow' && part.title === '가설 검증 리서치' && part.plan.nodes.length === 6 && noAsk && !!chip;
if (!r.V10_우클릭복사) console.log('V10', { menu, t10, part: part && { type: part.type, title: part.title, n: part.plan?.nodes?.length }, noAsk, chip });

// V11 대화 렌더 (한 렌더러): 그림만 2장인 문단 = 넘겨 보기 · ```workflow = 코드 블록 (소개 밖)
await fire('acora:test-msg', { convId: solo[0]?.id, msg: { id: 'CAR', authorType: 'agent', author: 'AI', text: '사진 두 장\n\n![가](media:m1234567)\n![나](media:m7654321)\n\n```workflow\n```\n\n끝' } });
const v11 = await until(`(() => { const m = document.querySelector('[data-pane="conv:${solo[0]?.id}"] [data-msg="CAR"]'); return m && { car: !!m.querySelector('[data-carousel="2"]'), code: !!m.querySelector('pre code.language-workflow'), wf: !!m.querySelector('[data-readme-wf]') }; })()`);
r.V11_대화렌더 = !!v11?.car && v11.code && !v11.wf;
if (!r.V11_대화렌더) console.log('V11', v11);

// V12 올리기 아이콘 = 올리기 창 (Z3가 다시 씀)
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-upload]:not([disabled])')`);
await click(`${P} [data-wf-upload]`);
r.V12_올리기창 = !!(await until(`!!document.querySelector('[data-wfc-up]')`));
await click('[data-wfc-up] .bi-x');

// V13 종류 거르기: 전체 3(종류 표시 있음) · Skills = skill 카드만(표시 없음) · Workflows = 2 · 탭을 바꾸면 전체로 · skill 카드 칸
const kindCards = () => ev(`[...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join()`);
await until(`document.querySelectorAll('${P} [data-wf-card]').length === 3`);
const k0 = await ev(`(() => { const g = [...document.querySelectorAll('${P} [data-wf-kind]')]; return { keys: g.map((e) => e.dataset.wfKind + ':' + e.querySelector('.wfp-cnt').textContent).join(), on: g.find((e) => e.getAttribute('aria-pressed') === 'true')?.dataset.wfKind,
  tags: [...document.querySelectorAll('${P} [data-wf-kindtag]')].map((e) => e.textContent).join() }; })()`);
await click(`${P} [data-wf-kind="skill"]`);
const kS = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 1 && !document.querySelector('${P} [data-wf-kindtag]')`), kSc = await kindCards();
const sc = await ev(`(() => { const c = document.querySelector('${P} [data-wf-card="${S}"]'); return c && { kind: c.dataset.kind, repo: c.querySelector('[data-sk-repo]')?.textContent, title: c.querySelector('.wfp-ct')?.textContent, sum: c.querySelector('[data-wf-sum]')?.textContent,
  types: c.querySelector('[data-wf-types]')?.textContent, by: c.querySelector('[data-wf-by] .aw-ellipsis')?.textContent, stars: c.querySelector('[data-sk-stars]')?.textContent, tries: c.querySelector('[data-wf-tries]')?.textContent, map: !!c.querySelector('[data-plan-map]') }; })()`);
await shot('wf8-skills.png');
await click(`${P} [data-wf-kind="workflow"]`);
const kW = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 2`), kWc = await kindCards();
await click(`${P} [data-wf-tab="dev"]`);
const kTab = await until(`document.querySelector('${P} [data-wf-kind="all"]')?.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('${P} [data-wf-card]').length === 1`);
await click(`${P} [data-wf-tab="rec"]`);
r.V13_종류거르기 = k0?.keys === 'all:3,workflow:2,skill:1' && k0.on === 'all' && k0.tags === 'Workflow,Workflow,Skill' && !!kS && kSc === S && !!kW && kWc === `${H},${K}` && !!kTab
  && sc?.kind === 'skill' && sc.repo === 'blader/humanizer' && sc.title === '사람 글처럼' && sc.sum === 'AI 티 나는 글을 고침' && sc.types === '툴·개발·데이터' && sc.by === 'blader' && sc.stars === '7.7만' && sc.tries === '0' && !sc.map;
if (!r.V13_종류거르기) console.log('V13', { k0, kS, kSc, kW, kWc, kTab, sc });

// V14 skill 패널: 저장소 · 숫자 · 소개 · 이 skill을 쓰는 workflow → 그 workflow 패널의 '쓰는 skill' → 다시 skill
await until(`document.querySelectorAll('${P} [data-wf-card]').length === 3`);
await click(`${P} [data-wf-card="${S}"]`); await panelIs(S);
const sp = await until(`(() => { const p = document.querySelector('${ps}'); return p?.querySelector('[data-wf-readme] h2') && { kind: p.dataset.kind, head: p.querySelector('.wfp-pnt .wfp-muted')?.textContent, h2: p.querySelector('h2').textContent, readme: p.querySelector('[data-wf-readme] h2').textContent,
  nums: p.querySelectorAll('[data-wf-nums] .wfp-n').length, users: [...p.querySelectorAll('[data-sk-user]')].map((e) => e.dataset.skUser + ':' + e.textContent).join(), inst: p.querySelector('[data-wf-install]')?.dataset.state + ':' + p.querySelector('[data-wf-install]')?.textContent, noTry: !p.querySelector('[data-wf-try]') }; })()`);
await shot('wf9-skill-panel.png');
await click(`${ps} [data-sk-user="${H}"]`);
const toWf = await panelIs(H);
const uses = await ev(`[...document.querySelectorAll('${pn} [data-wf-use]')].map((e) => e.dataset.wfUse + ':' + e.textContent).join()`);
await click(`${pn} [data-wf-use="${S}"]`);
const toSk = await panelIs(S);
r.V14_skill패널 = sp?.kind === 'skill' && sp.head === 'blader/humanizer' && sp.h2 === '사람 글처럼' && sp.readme === '이럴 때 쓰세요' && sp.nums === 3 && sp.users === `${H}:가설 검증 리서치` && sp.inst === 'new:설치' && sp.noTry && !!toWf && uses === `${S}:사람 글처럼` && !!toSk;
if (!r.V14_skill패널) console.log('V14', { sp, toWf, uses, toSk });

// V15 [설치] → 신뢰 창(저장소) → [신뢰하고 설치] → Plugins에 들어감 · [설치됨](못 누름) · 설치 횟수 +1 · 도우미 카드 = [설치됨]
await click(`${ps} [data-wf-install]`);
const t15 = await until(`(() => { const t = document.querySelector('[data-wf-trust="${S}"]'); return t && { h: t.querySelector('h4').textContent, w: t.querySelector('.wfp-ask-w').textContent, ok: t.querySelector('[data-wf-trust-ok]').textContent }; })()`);
await click('[data-wf-trust-ok]');
const done15 = await until(`(() => { const b = document.querySelector('${ps} [data-wf-install]'); return b?.dataset.state === 'done' && b.disabled && b.textContent === '설치됨'; })()`, 15000);
const pl15 = ((await api('GET', '/api/plugins')).plugins || []).find((x) => x.name === 'humanizer');
const tries15 = (await fresh()).items?.find((x) => x.id === S)?.tries;
await click(`${P} [data-wf-ai]`);
await until(`!!document.querySelector('[data-wf-helper] [data-wfh-input]')`);
await typeIn('[data-wfh-input]', '사람 글처럼');
await click('[data-wfh-send]');
const h15 = await until(`(() => { const c = document.querySelector('[data-wf-helper] [data-wfh-pick="${S}"]'); return c && { state: c.querySelector('[data-wfh-install]')?.dataset.state, noTry: !c.querySelector('[data-wfh-try]') }; })()`);
await click('[data-wf-helper] .bi-x');
r.V15_skill설치 = t15?.h === '이 저장소와 skill을 신뢰하시나요?' && t15.w.includes('blader') && t15.ok === '신뢰하고 설치' && !!done15 && pl15?.catalog?.id === S && pl15.skills?.join() === 'humanizer' && tries15 === 1 && h15?.state === 'done' && h15.noTry;
if (!r.V15_skill설치) console.log('V15', { t15, done15, pl15, tries15, h15, err: await ev(`document.querySelector('${P} [data-wf-err]')?.textContent`) });
// 뒷정리: 넣은 플러그인을 뺌 (뒤 시험의 Plugins 목록이 그대로이게)
await fetch(BASE + '/api/plugins/action', { method: 'POST', headers: { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }, body: JSON.stringify({ action: 'plugin-remove', name: 'humanizer' }) });

// V17 더보기 (v16 4단계): 1,050개 (창 안 fetch 가짜 = 진짜 목록 + skill 줄 덧붙임) → 카드 60 · 개수 1,050 · [더 보기] → 120 · 탭 바꿈 → 60 · 돌아와도 60 · 61번째 뒤 항목도 Saved에 보임
const cards = () => ev(`document.querySelectorAll('${P} [data-wf-card]').length`), cardsAre = (n) => until(`document.querySelectorAll('${P} [data-wf-card]').length === ${n}`);
await ev(`(() => { const real = window.fetch; window.__wfFetch = real; window.fetch = async (u, o) => { const res = await real(u, o); if (!String(u).includes('/api/wf-community?')) return res; const j = await res.json();
  for (let i = 0; j.items.length < 1050; i++) j.items.push({ kind: 'skill', id: 'skill.bulk-' + String(i).padStart(4, '0'), title: '묶음 ' + i, summary: '', types: ['dev'], repo: 'bulk/s' + i, ref: 'a'.repeat(40), plugin: 'p' + i, author: 'bulk', stars: 0, likes: 0, tries: 0, liked: false, installed: false, update: false });
  return new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } }); }; return true; })()`);
await click(`${P} [data-wf-tab="rec"]`); await fire('mmp:sse', { type: 'SSE_OPEN' });
const cnt17 = await until(`document.querySelector('${P} [data-wf-kind="all"] .wfp-cnt')?.textContent === '1050'`), c60 = await cardsAre(60) && await cards();
const more17 = await ev(`document.querySelector('${P} [data-wf-more]')?.textContent`);
await click(`${P} [data-wf-more]`); const c120 = await cardsAre(120) && await cards();
await click(`${P} [data-wf-tab="dev"]`); await until(`document.querySelector('${P} [data-wf-tab="dev"]')?.getAttribute('aria-selected') === 'true'`); const cTab = await cardsAre(60) && await cards();
await click(`${P} [data-wf-tab="rec"]`); await until(`document.querySelector('${P} [data-wf-tab="rec"]')?.getAttribute('aria-selected') === 'true'`); await sleep(300); const cBack = await cards();
const far = 'skill.bulk-0900', save17 = (saved) => ev(`window.__wfFetch('/api/wf-saved', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ as: ${JSON.stringify(ME)}, id: '${far}', saved: ${saved} }) }).then((x) => x.status)`);
const hidden17 = await ev(`!document.querySelector('${P} [data-wf-card="${far}"]')`), put17 = await save17(true);
await click(`${P} [data-wf-tab="saved"]`); const inSaved = await until(`!!document.querySelector('${P} [data-wf-card="${far}"]')`);
r.V17_더보기 = !!cnt17 && c60 === 60 && more17 === '더 보기' && c120 === 120 && cTab === 60 && cBack === 60 && hidden17 && put17 === 200 && !!inSaved;
if (!r.V17_더보기) console.log('V17', { cnt17, c60, more17, c120, cTab, cBack, hidden17, put17, inSaved });
// 뒷정리: 고정 풀기 · 진짜 fetch · 목록 다시
await save17(false); await ev(`window.fetch = window.__wfFetch, true`); await fire('mmp:sse', { type: 'SSE_OPEN' }); await click(`${P} [data-wf-tab="rec"]`); await cardsAre(3);
ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
