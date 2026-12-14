// Workflows 화면 시험 (v7 Z2, src/apps/WorkflowsPage.jsx · WfCard.jsx · src/slots/WfStart.jsx · 시안 docs/mockups/v7-workflows). 진짜 claude 없음
// 실행: node tests/run.mjs wf_ui   (가짜 Supabase 씨앗 = tests/run.mjs: park.hypo-check(소개·그림 2장·```workflow·병렬·되돌아감) · kim.weekly-report)
// V1 사이드바 → 화면 · 탭 7(Saved·추천·유형 5) · 카드 칸(지도·유형·제목·설명·시간·닉네임·♥·써 본 횟수) · Verified·설정 칩·다운로드 없음
// V2 상세 팝업 = 왼쪽 읽기 전용 캔버스 · 오른쪽 소개(readme) 렌더: 제목·표·넘겨 보기(Storage 그림)·첨부 링크(내려받기)·```workflow = 지도 + [캔버스 펼치기]
// V3 Saved 고정 → Saved 탭 · 풀기 → 빈 화면 · V4 유형 탭 · V5 팝업: 소개 [캔버스 펼치기] → 왼쪽 캔버스 전체 화면 · Esc 하나씩(전체 화면 → 팝업) · 아래 줄 고정
// V6 [바로 써보기] → 확인 창 하나 (12-14 W2): 신뢰(누가 올린 무엇 · 다시 묻지 않기 꺼짐 · 취소) → [신뢰하고 써보기] → agent 단계(내 agent + 에이전트 없이, 구분선 없음) → 대화 단계(‹ · 새 대화 · 기존 대화) → 새 대화 → 시작 카드 · 사용 수 +1 (서버)
// V7 '다시 묻지 않기' 켜고 → agent 새 대화 → 빈칸 채워 시작 · 다시 [바로 써보기] = 신뢰 단계 없이 agent 단계 → 기존 대화 = 같은 대화 → 단계 고치기
// V8 에이전트 없이 → 기존 대화 = 같은 대화 · V8b 기존 대화 5 → 모두 보기 10 → 더 보기 +10
// V9 도우미: 말 → 카드 → 열기 · 바로 써보기(같은 신뢰 문) · V10 카드 우클릭 = 바로 써보기 · 복사 · Saved → 복사 → 신뢰 창 [신뢰하고 복사] → 클립보드 → 입력칸 칩 · 사용 수 +1 · 신뢰한 것은 창 없이
// V18 skill 카드 메뉴 = 설치(넣은 것 = 꺼짐) · Saved에 넣기/빼기 · 팝업 열면 초점 = 팝업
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
const panelIs = (id) => until(`[...document.querySelectorAll('${P} [data-wf-panel]')].pop()?.dataset.wfPanel === '${id}'`); // 겹쳐 쌓인 팝업의 맨 위
const topOf = (id) => `[...document.querySelectorAll('${P} [data-wf-panel="${id}"]')].pop()`;
const esc = async (k = 1) => { for (let i = 0; i < k; i++) { await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), true`); await sleep(250); } };
const visible = (sel) => `[...document.querySelectorAll('${sel}')].find((e) => e.offsetParent)`;
const pn = `${P} [data-wf-panel="${H}"]`, pk7 = `${P} [data-wf-panel="${K}"]`, S = 'skill.humanizer', ps = `${P} [data-wf-panel="${S}"]`;

// V1 사이드바 첫 줄 Community → 화면 · 탭 9 · 카드 칸
const first = await ev(`(() => { const e = document.querySelector('[data-k~=aw-quick] [data-k~=aw-row]'); return e?.hasAttribute('data-side-workflows') && e.textContent.trim() === '커뮤니티'; })()`);
await click('[data-side-workflows]');
await until(`document.querySelectorAll('${P} [data-wf-card]').length >= 2`);
const tabs = await ev(`[...document.querySelectorAll('${P} [data-wf-tab]')].map((e) => e.dataset.wfTab).join()`);
const card = await ev(`(() => { const c = document.querySelector('${P} [data-wf-card="${H}"]'), m = c?.querySelector('[data-wf-mini]'); return c && {
  order: [...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join(), map: !!m && m.getBoundingClientRect().width > 150, start: !!m?.querySelector('[data-wf-mini-start]'), rects: m?.querySelectorAll('[data-wf-mini-node]').length,
  types: c.querySelector('[data-wf-types]')?.textContent, title: c.querySelector('[data-wf-title]')?.textContent, sum: c.querySelector('[data-wf-sum]')?.textContent,
  time: c.querySelector('[data-wf-time]')?.textContent, by: c.querySelector('[data-wf-by]')?.textContent, likes: c.querySelector('[data-wf-likes]')?.textContent, tries: c.querySelector('[data-wf-tries]')?.textContent,
  h1: document.querySelector('${P} h1')?.textContent, dead: document.querySelectorAll('${P} .wfp-ver, ${P} .wfp-set, ${P} [data-wfc-dl], ${P} [data-wf-community], ${P} [data-wf-tab-add]').length, kimTime: document.querySelector('${P} [data-wf-card="${K}"] [data-wf-time]')?.textContent }; })()`);
await shot('wf1-list.png');
r.V1_화면_탭7_카드 = first === true && tabs === 'saved,rec,research,marketing,sales,ops,dev,design,video' && card?.order === `${H},${K},${S}` && card.h1 === '커뮤니티' && card.map && card.start && card.rects === 5
  && card.types === '워크플로리서치 · 운영' && card.title === '가설 검증 리서치' && card.sum === '그 주장을 결정의 근거로 써도 되는지' && card.time === '요청에 따라 다름' && card.by === 'insight_lab' && card.likes === '3' && card.tries === '7'
  && card.dead === 0 && card.kimTime === '~3분' && (await ev(`!!document.querySelector('[data-k~=aw-tab][data-k~=on][data-tab="page:workflows"]')`)) === true;
if (!r.V1_화면_탭7_카드) console.log('V1', { first, tabs, card });

// V2 팝업 = 왼쪽 읽기 전용 캔버스 · 소개 렌더 (대화와 같은 렌더러)
await click(`${P} [data-wf-card="${H}"]`);
await panelIs(H);
const v2 = await until(`(() => { const p = document.querySelector('${pn}'), car = p?.querySelector('[data-wf-readme] [data-carousel="2"]'), img = car?.querySelector('img'), f = p?.querySelector('[data-file-link]'), w = p?.querySelector('[data-readme-wf]');
  return p && car && img?.complete && img.naturalWidth > 0 && { h2: [...p.querySelectorAll('[data-wf-readme] h2')].map((e) => e.textContent).join(), table: !!p.querySelector('[data-wf-readme] table'), src: img.getAttribute('src'), at: car.querySelector('[data-car-at]').textContent,
    file: f && { href: f.getAttribute('href'), dl: f.hasAttribute('download') }, noPrompt: !p.textContent.includes('사이트에서만 보이는 글'), nums: p.querySelectorAll('[data-wf-nums] [data-wf-n]').length, wf: w?.textContent, wfMap: !!w?.querySelector('[data-plan-map][data-card]'), like: p.querySelectorAll('[data-wf-nums] [data-wf-n]')[1]?.textContent, by: p.querySelector('[data-wf-author]')?.lastChild?.textContent,
    head: p.querySelector('[data-wf-head]')?.textContent, cv: p.querySelectorAll('[data-wf-canvas] [data-plan-node]').length, tools: p.querySelectorAll('[data-wf-canvas] [data-wf-run], [data-wf-canvas] [data-wf-import], [data-wf-canvas] [data-wf-copy]').length }; })()`, 10000);
await click(`${pn} [data-car-next]`);
const v2next = await until(`document.querySelector('${pn} [data-carousel] [data-car-at]')?.textContent === '2 / 2'`);
await shot('wf2-panel.png');
r.V2_패널_소개 = !!v2 && v2.h2 === '활용 목적,결과물 미리보기,단계 상세' && v2.table && v2.src.startsWith('/api/wf-file/community/11111111-2222-3333-4444-555555555555/park.hypo-check/') && v2.at === '1 / 2'
  && v2.file?.dl && v2.file.href.startsWith('/api/wf-file/community/') && v2.noPrompt && v2.nums === 3 && v2.wf === '캔버스 펼치기 · 4단계' && v2.wfMap && v2.like === '3' && v2.by === 'insight_lab' && v2.head === '리서치 · 운영' && v2.cv === 5 && v2.tools === 0 && !!v2next;
if (!r.V2_패널_소개) console.log('V2', v2, v2next);

// V3 Saved 고정 → Saved 탭 1개 → 풀기 → 빈 화면 + 추천 보기
await click(`${pn} [data-wf-save]`);
await until(`document.querySelector('${P} [data-wf-save]')?.getAttribute('aria-pressed') === 'true'`);
await click(`${P} [data-wf-tab="saved"]`);
const savedCards = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 1 && !!document.querySelector('${P} [data-wf-card="${H}"][data-saved]') && document.querySelector('${P} [data-wf-tab="saved"] [data-wf-cnt]')?.textContent === '1'`);
const srv1 = (await api('GET', `/api/wf-community?${Q}`)).saved?.join();
await click(`${P} [data-wf-save]`);
const empty = await until(`!!document.querySelector('${P} [data-wf-empty] [data-wf-go-rec]')`);
await click(`${P} [data-wf-go-rec]`);
const back = await until(`document.querySelector('${P} [data-wf-tab="rec"]')?.getAttribute('aria-selected') === 'true'`);
await click(`${pn} [data-wf-close]`); await until(`!document.querySelector('${P} [data-wf-panel]')`);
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

// V5 팝업: 소개 [캔버스 펼치기] → 왼쪽 캔버스 전체 화면 · Esc = 전체 화면만 → 다시 Esc = 팝업 닫힘 · 아래 줄([복사] [바로 써보기]) = 소개 스크롤 밖
await click(`${P} [data-wf-card="${H}"]`); await panelIs(H);
await until(`!!document.querySelector('${pn} [data-wf-canvas] [data-plan-node]') && !!document.querySelector('${pn} [data-readme-wf]')`, 10000);
const v5 = await ev(`(() => { const p = document.querySelector('${pn}'), r = p.querySelector('[data-wf-readme]'), tr = p.querySelector('[data-wf-try]'), cp = p.querySelector('[data-wf-copy-pack]'), sc = r.parentElement.parentElement;
  return { footOut: !sc.contains(tr) && tr.parentElement === cp.parentElement, scroll: getComputedStyle(sc).overflowY, w: tr.offsetWidth > cp.offsetWidth }; })()`);
await click(`${pn} [data-readme-wf]`);
const full5 = await until(`!!document.querySelector('[data-plan-full-on]')`);
await sleep(400); await shot('wf3-full-canvas.png');
await esc();
const unfull5 = await until(`!document.querySelector('[data-plan-full-on]') && !!document.querySelector('${pn}')`);
await esc();
const closed = await until(`!document.querySelector('${P} [data-wf-panel]')`);
r.V5_팝업캔버스 = v5.footOut && v5.scroll === 'auto' && v5.w && !!full5 && !!unfull5 && !!closed;
if (!r.V5_팝업캔버스) console.log('V5', v5, { full5, unfull5, closed });

// V6 [바로 써보기] → 확인 창: 신뢰 → 취소 → 다시 → [신뢰하고 써보기] → agent 단계 → 에이전트 없이 → 대화 단계(‹ 되돌아감) → 새 대화 → 시작 카드 · 사용 수 +1
await click(`${P} [data-wf-card="${H}"]`); await panelIs(H);
const focus6 = await until(`document.activeElement === document.querySelector('${pn}')`);
await click(`${pn} [data-wf-try]`);
const t1 = await until(`(() => { const t = document.querySelector('[data-wf-trust="${H}"]'), a = t?.querySelector('[data-wf-trust-again]'); return t && { step: t.dataset.step, w: t.querySelector('[data-wf-trust-who]').textContent, p: t.querySelector('p')?.textContent, again: a.checked, againText: a.parentElement.textContent, ok: t.querySelector('[data-wf-trust-ok]').textContent }; })()`);
await shot('wf4-trust.png');
await click('[data-wf-trust-cancel]');
const cancelled = await until(`!document.querySelector('[data-wf-trust]') && !!document.querySelector('${pn}')`);
await click(`${pn} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust-ok]')`);
await click('[data-wf-trust-ok]');
const pk = await until(`(() => { const p = document.querySelector('[data-wf-trust="${H}"][data-step="agent"]'); if (!p || !p.querySelector('[data-wf-agent="${ag.id}"]')) return null; const rows = [...p.querySelectorAll('[data-wf-agent]')], last = rows[rows.length - 1];
  return { agent: !!p.querySelector('[data-wf-agent="${ag.id}"] [data-k~=aw-agav]'), last: last?.dataset.wfAgent, name: last?.querySelector('[data-wf-agent-name]')?.textContent, sep: !!p.querySelector('[role="separator"]'), inPanel: !!p.closest('[data-wf-panel]') }; })()`);
await shot('wf5-picker.png');
await click('[data-wf-agent="solo"]');
const cv6 = await until(`(() => { const p = document.querySelector('[data-wf-trust="${H}"][data-step="conv"]'); return p && { name: p.querySelector('h4')?.textContent, back: !!p.querySelector('[data-wf-agent-back]'), convs: p.querySelectorAll('[data-wf-conv]').length, nw: p.querySelector('[data-wf-new="solo"]')?.textContent }; })()`);
await click('[data-wf-agent-back]');
const back6 = await until(`!!document.querySelector('[data-wf-trust="${H}"][data-step="agent"]')`);
await click('[data-wf-agent="solo"]'); await until(`!!document.querySelector('[data-wf-new="solo"]')`);
await click('[data-wf-new="solo"]');
const soloCard = await until(`(() => { const v = document.querySelector('[data-app-view="agent"]'); const c = ${visible(`[data-wf-start="${H}"]`)}; return !v.hidden && c && !!c.querySelector('[data-wf-blank]') && !document.querySelector('[data-wf-trust]'); })()`, 10000);
const solo = (await allConvs()).filter((c) => !before.includes(c.id) && !c.projectId);
const f6 = await fresh();
const tries6 = f6.items?.find((w) => w.id === H)?.tries;
r.V6_신뢰창_에이전트없이 = !!focus6 && t1?.step === 'trust' && t1.w === "insight_lab님이 올린 '가설 검증 리서치'" && t1.p === '다른 사람이 만든 것이에요. 내 파일·커넥터를 쓸 수 있어요.' && t1.again === false && t1.againText === '다시 묻지 않기' && t1.ok === '신뢰하고 써보기' && !!cancelled
  && pk?.agent && pk.last === 'solo' && pk.name === '에이전트 없이' && !pk.sep && !pk.inPanel && cv6?.name === '에이전트 없이' && cv6.back && cv6.convs === Math.min(soloBefore, 5) && cv6.nw === '새 대화' && !!back6
  && !!soloCard && solo.length === 1 && tries6 === 8 && !(f6.trusted || []).includes(H);
if (!r.V6_신뢰창_에이전트없이) console.log('V6', { focus6, t1, cancelled, pk, cv6, back6, soloCard, solo: solo.length, tries6, trusted: f6.trusted });

// V7 다시 묻지 않기 → agent 새 대화 → 빈칸 채워 시작 · 다시 [바로 써보기] = 신뢰 단계 없이 agent 단계 → 기존 대화 → 단계 고치기
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`);
await panelIs(K);
await click(`${pk7} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust="${K}"] [data-wf-trust-again]')`);
await click('[data-wf-trust-again]');
await until(`document.querySelector('[data-wf-trust-again]').checked`);
await click('[data-wf-trust-ok]');
await until(`!!document.querySelector('[data-wf-trust="${K}"] [data-wf-agent="${ag.id}"]')`);
const trusted7 = (await api('GET', `/api/wf-community?${Q}`)).trusted || [];
await click(`[data-wf-agent="${ag.id}"]`); await until(`!!document.querySelector('[data-wf-new="${ag.id}"]')`);
await click(`[data-wf-new="${ag.id}"]`);
const card7 = await until(`!!${visible(`[data-wf-start="${K}"] [data-wf-blank]`)}`, 10000);
const agConvs = async () => (await allConvs()).filter((c) => c.projectId === ag.id && !before.includes(c.id));
const conv7 = (await agConvs())[0];
await ev(`(() => { const t = ${visible(`[data-wf-start="${K}"] [data-wf-blank]`)}; const set = Object.getOwnPropertyDescriptor(t.constructor.prototype, 'value').set; set.call(t, '월 회의, 화 고객 미팅'); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await until(`${visible(`[data-wf-start="${K}"] [data-wf-go]`)}?.disabled === false`);
await ev(`${visible(`[data-wf-start="${K}"] [data-wf-go]`)}.click(), true`);
const sentPlan = await (async () => { for (let i = 0; i < 30; i++) { const d = await api('GET', `/api/convs/${conv7?.id}/messages?${Q}`); const p = d.conv?.plans?.[0]; if (p) return p; await sleep(300); } return null; })();
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`); await panelIs(K);
await click(`${pk7} [data-wf-try]`);
const direct = await until(`!!document.querySelector('[data-wf-trust="${K}"][data-step="agent"]')`);
await click(`[data-wf-agent="${ag.id}"]`);
await until(`!!document.querySelector('[data-wf-conv="${conv7?.id}"]')`);
await click(`[data-wf-conv="${conv7?.id}"]`);
await until(`document.querySelectorAll('[data-pane="conv:${conv7?.id}"] [data-wf-start="${K}"]').length === 2`, 10000);
const sameConv = (await agConvs()).length === 1;
await ev(`[...document.querySelectorAll('[data-pane="conv:${conv7?.id}"] [data-wf-start="${K}"] [data-wf-edit]')].pop()?.click(), true`);
const ed = await until(`(() => { const e = ${visible('[data-plan-editor]')}; return e && e.querySelectorAll('[data-plan-node]').length >= 1; })()`);
r.V7_다시묻지않기_agent = trusted7.includes(K) && !!card7 && !!sentPlan?.nodes?.some((x) => x.items?.some((it) => it.text === '월 회의, 화 고객 미팅')) && !!direct && sameConv && !!ed;
if (!r.V7_다시묻지않기_agent) console.log('V7', { trusted7, card7, sent: !!sentPlan, direct, sameConv, ed });

// V8 팝업 [바로 써보기] → 신뢰 → 에이전트 없이 → 기존 대화(V6에서 만든 것) = 같은 대화
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${H}"]')`);
await click(`${P} [data-wf-card="${H}"]`); await panelIs(H);
await click(`${pn} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust="${H}"]')`);
await click('[data-wf-trust-ok]');
await until(`!!document.querySelector('[data-wf-agent="solo"]')`); await click('[data-wf-agent="solo"]');
const pk8 = await until(`!!document.querySelector('[data-wf-trust="${H}"] [data-wf-conv="${solo[0]?.id}"]')`);
await shot('wf5b-popup-picker.png');
await click(`[data-wf-conv="${solo[0]?.id}"]`);
const soloTwo = await until(`!document.querySelector('[data-wf-panel]') && !document.querySelector('[data-wf-trust]') && document.querySelectorAll('[data-pane="conv:${solo[0]?.id}"] [data-wf-start="${H}"]').length === 2`, 10000);
r.V8_기존대화 = !!pk8 && !!soloTwo && (await allConvs()).filter((c) => !before.includes(c.id) && !c.projectId).length === 1;
if (!r.V8_기존대화) console.log('V8', { pk8, soloTwo });

// V8b 기존 대화 많을 때: 최신 5 → '모두 보기 (12)' = 10 → '더 보기' = 12 (agent 대화 11개 더 만듦 = 12)
for (let i = 0; i < 11; i++) await api('POST', '/api/convs', { as: ME, projectId: ag.id });
await click('[data-side-workflows]');
await until(`!!document.querySelector('${P} [data-wf-card="${K}"]')`);
await click(`${P} [data-wf-card="${K}"]`); await panelIs(K);
await click(`${pk7} [data-wf-try]`);
await until(`!!document.querySelector('[data-wf-trust="${K}"] [data-wf-agent="${ag.id}"]')`); await click(`[data-wf-agent="${ag.id}"]`);
const rowsN = () => ev(`document.querySelectorAll('[data-wf-trust] [data-wf-conv]').length + ':' + (document.querySelector('[data-wf-conv-more]')?.textContent || '')`);
const m5 = await until(`document.querySelectorAll('[data-wf-trust] [data-wf-conv]').length === 5`) && await rowsN();
await click('[data-wf-conv-more]'); const m10 = await until(`document.querySelectorAll('[data-wf-trust] [data-wf-conv]').length === 10`) && await rowsN();
await click('[data-wf-conv-more]'); const m12 = await until(`document.querySelectorAll('[data-wf-trust] [data-wf-conv]').length === 12`) && await rowsN();
await esc();
const escClosed = await until(`!document.querySelector('[data-wf-trust]') && !!document.querySelector('${pk7}')`);
await esc(); await until(`!document.querySelector('${P} [data-wf-panel]')`);
r.V8b_기존대화_더보기 = m5 === '5:모두 보기 (12)' && m10 === '10:더 보기' && m12 === '12:' && !!escClosed;
if (!r.V8b_기존대화_더보기) console.log('V8b', { m5, m10, m12, escClosed });

// V9 도우미: 말 → 카드 → 열기(팝업, 위에 쌓임) · 바로 써보기 = 같은 신뢰 문 (가설 검증 = 아직 묻는 것) → agent 단계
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
const hTry = await until(`!!document.querySelector('[data-wf-trust="${H}"][data-step="agent"]')`); // 확인 창은 팝업과 따로 (12-14 W2: 팝업을 다시 올리지 않음)
r.V9_도우미 = !!hOpen && !!hCard && !!hPanel && !!hTrust && !!hTry;
if (!r.V9_도우미) console.log('V9', { hOpen, hCard, hPanel, hTrust, hTry });
await click('[data-wf-helper] [data-k~=bi-x]');
await esc(6); await until(`!document.querySelector('${P} [data-wf-panel]') && !document.querySelector('[data-wf-trust]')`);

// V10 카드 우클릭 = 바로 써보기 · 복사 · Saved에 넣기 → 복사 → 신뢰 창 [신뢰하고 복사] → 클립보드 = workflow 조각 → 입력칸 칩 · 사용 수 +1 (서버·카드) · 신뢰한 것(주간 보고서)은 창 없이
await call('Browser.grantPermissions', { origin: new URL(BASE).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await call('Page.bringToFront');
await ev(`navigator.clipboard.writeText('-').then(() => true)`);
const tries10 = (await fresh()).items?.find((w) => w.id === H)?.tries;
await rclick(`${P} [data-wf-card="${H}"]`);
const menu = await until(`(() => { const m = document.querySelector('[data-item-menu="workflow"]'); return m && [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent).join(); })()`);
await shot('wf6-menu.png');
await click('[data-item-menu="workflow"] [data-item-act="copy"]');
const t10 = await until(`document.querySelector('[data-wf-trust="${H}"] [data-wf-trust-ok]')?.textContent`);
await click('[data-wf-trust-ok]');
const clip = await until(`navigator.clipboard.readText().then((t) => (t && t !== '-' ? t : null)).catch(() => null)`);
const part = clipToPart(clip);
const card10 = await until(`document.querySelector('${P} [data-wf-card="${H}"] [data-wf-tries]')?.textContent === '${(tries10 || 0) + 1}'`);
const srv10 = (await fresh()).items?.find((w) => w.id === H)?.tries;
await ev(`navigator.clipboard.writeText('-').then(() => true)`);
await rclick(`${P} [data-wf-card="${K}"]`);
await until(`!!document.querySelector('[data-item-menu="workflow"] [data-item-act="copy"]')`);
await click('[data-item-menu="workflow"] [data-item-act="copy"]');
const clip2 = await until(`navigator.clipboard.readText().then((t) => (t && t !== '-' ? t : null)).catch(() => null)`);
const noAsk = !(await ev(`!!document.querySelector('[data-wf-trust]')`)) && clipToPart(clip2)?.title === '주간 보고서 쓰기';
await fire('mmp:open-conv', { id: solo[0]?.id });
const C = `[data-pane="conv:${solo[0]?.id}"] [data-composer]`;
await until(`!!${visible(`${C} .cm-content`)}`);
await ev(`(() => { const el = ${visible(`${C} .cm-content`)}; el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(clip || '')}); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; })()`);
const chip = await until(`(() => { const c = document.querySelector('${C} [data-cmp-attach] [data-part="workflow"]'); return c && c.textContent.includes('가설 검증 리서치'); })()`);
await shot('wf7-chip.png');
r.V10_우클릭복사_사용수 = menu === '바로 써보기,복사,Saved에 넣기' && t10 === '신뢰하고 복사' && part?.type === 'workflow' && part.title === '가설 검증 리서치' && part.plan.nodes.length === 6 && !!card10 && srv10 === tries10 + 1 && noAsk && !!chip;
if (!r.V10_우클릭복사_사용수) console.log('V10', { menu, t10, part: part && { type: part.type, title: part.title, n: part.plan?.nodes?.length }, tries10, card10, srv10, noAsk, chip });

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
await ev(`document.querySelector('[data-k~=aw-pane][style*="display: flex"] [data-k~=aw-crumb]')?.click(), true`); await until(`!document.querySelector('[data-wfc-up]')`);

// V13 종류 거르기 (두 종류가 섞인 탭만): 전체 3(종류 표시 있음) · Skills = skill 카드만(표시 없음) · Workflows = 2 · 탭을 바꾸면 전체로 · skill 카드 칸
const kindCards = () => ev(`[...document.querySelectorAll('${P} [data-wf-card]')].map((e) => e.dataset.wfCard).join()`);
await until(`document.querySelectorAll('${P} [data-wf-card]').length === 3`);
const k0 = await ev(`(() => { const g = [...document.querySelectorAll('${P} [data-wf-kind]')]; return { keys: g.map((e) => e.dataset.wfKind + ':' + e.querySelector('[data-wf-cnt]').textContent).join(), on: g.find((e) => e.getAttribute('aria-pressed') === 'true')?.dataset.wfKind,
  tags: [...document.querySelectorAll('${P} [data-wf-kindtag]')].map((e) => e.textContent).join() }; })()`);
await click(`${P} [data-wf-kind="skill"]`);
const kS = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 1 && !document.querySelector('${P} [data-wf-kindtag]')`), kSc = await kindCards();
const sc = await ev(`(() => { const c = document.querySelector('${P} [data-wf-card="${S}"]'); return c && { kind: c.dataset.kind, repo: c.querySelector('[data-sk-repo]')?.textContent, title: c.querySelector('[data-wf-title]')?.textContent, sum: c.querySelector('[data-wf-sum]')?.textContent,
  types: c.querySelector('[data-wf-types]')?.textContent, by: c.querySelector('[data-wf-by]')?.textContent, stars: c.querySelector('[data-sk-stars]')?.textContent, tries: c.querySelector('[data-wf-tries]')?.textContent, map: !!c.querySelector('[data-wf-mini]') }; })()`);
await shot('wf8-skills.png');
await click(`${P} [data-wf-kind="workflow"]`);
const kW = await until(`document.querySelectorAll('${P} [data-wf-card]').length === 2`), kWc = await kindCards();
await click(`${P} [data-wf-tab="dev"]`);
const kTab = await until(`!document.querySelector('${P} [data-wf-kind]') && document.querySelectorAll('${P} [data-wf-card]').length === 1`); // 한 종류뿐인 탭 = 종류 거르기 없음 (시안)
await click(`${P} [data-wf-tab="rec"]`);
r.V13_종류거르기 = k0?.keys === 'all:3,workflow:2,skill:1' && k0.on === 'all' && k0.tags === '워크플로,워크플로,스킬' && !!kS && kSc === S && !!kW && kWc === `${H},${K}` && !!kTab
  && sc?.kind === 'skill' && sc.repo === 'blader/humanizer' && sc.title === '사람 글처럼' && sc.sum === 'AI 티 나는 글을 고침' && sc.types === '툴·개발·데이터' && sc.by === 'blader' && sc.stars === '7.7만' && sc.tries === '0' && !sc.map;
if (!r.V13_종류거르기) console.log('V13', { k0, kS, kSc, kW, kWc, kTab, sc });

// V14 skill 팝업(겹쳐 쌓임): 저장소 · 숫자 · 소개 · 이 skill을 쓰는 workflow → 그 workflow 패널의 '쓰는 skill' → 다시 skill
await until(`document.querySelectorAll('${P} [data-wf-card]').length === 3`);
await click(`${P} [data-wf-card="${S}"]`); await panelIs(S);
const sp = await until(`(() => { const p = document.querySelector('${ps}'); return p?.querySelector('[data-wf-readme] h2') && { kind: p.dataset.kind, head: p.querySelector('[data-wf-head]')?.textContent, h2: p.querySelector('h2').textContent, readme: p.querySelector('[data-wf-readme] h2').textContent,
  nums: p.querySelectorAll('[data-wf-nums] [data-wf-n]').length, users: [...p.querySelectorAll('[data-sk-user]')].map((e) => e.dataset.skUser + ':' + e.textContent).join(), inst: p.querySelector('[data-wf-install]')?.dataset.state + ':' + p.querySelector('[data-wf-install]')?.textContent, noTry: !p.querySelector('[data-wf-try]') }; })()`);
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
const t15 = await until(`(() => { const t = document.querySelector('[data-wf-trust="${S}"]'); return t && { step: t.dataset.step, w: t.querySelector('[data-wf-trust-who]').textContent, ok: t.querySelector('[data-wf-trust-ok]').textContent }; })()`);
await click('[data-wf-trust-ok]');
const done15 = await until(`(() => { const b = document.querySelector('${ps} [data-wf-install]'); return b?.dataset.state === 'done' && b.disabled && b.textContent === '설치됨'; })()`, 15000);
const pl15 = ((await api('GET', '/api/plugins')).plugins || []).find((x) => x.name === 'humanizer');
const tries15 = (await fresh()).items?.find((x) => x.id === S)?.tries;
await click(`${P} [data-wf-ai]`);
await until(`!!document.querySelector('[data-wf-helper] [data-wfh-input]')`);
await typeIn('[data-wfh-input]', '사람 글처럼');
await click('[data-wfh-send]');
const h15 = await until(`(() => { const c = document.querySelector('[data-wf-helper] [data-wfh-pick="${S}"]'); return c && { state: c.querySelector('[data-wfh-install]')?.dataset.state, noTry: !c.querySelector('[data-wfh-try]') }; })()`);
await click('[data-wf-helper] [data-k~=bi-x]');
r.V15_skill설치 = t15?.step === 'trust' && t15.w === "blader님이 올린 '사람 글처럼'" && t15.ok === '신뢰하고 설치' && !!done15 && pl15?.catalog?.id === S && pl15.skills?.join() === 'humanizer' && tries15 === 1 && h15?.state === 'done' && h15.noTry;
if (!r.V15_skill설치) console.log('V15', { t15, done15, pl15, tries15, h15, err: await ev(`document.querySelector('${P} [data-wf-err]')?.textContent`) });
await esc(5); await until(`!document.querySelector('${P} [data-wf-panel]')`);

// V18 skill 카드 메뉴 (시안 menuOf): 설치(넣은 것 = 꺼짐) · Saved에 넣기 → 넣음 → 다시 = Saved에서 빼기
await rclick(`${P} [data-wf-card="${S}"]`);
const m18 = await until(`(() => { const m = document.querySelector('[data-item-menu="skill"]'); return m && [...m.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent + (b.disabled ? ':x' : '')).join(); })()`);
await click('[data-item-menu="skill"] [data-item-act="save"]');
const saved18 = await until(`!!document.querySelector('${P} [data-wf-card="${S}"][data-saved]')`);
await rclick(`${P} [data-wf-card="${S}"]`);
const m18b = await until(`document.querySelector('[data-item-menu="skill"] [data-item-act="save"]')?.textContent`);
await click('[data-item-menu="skill"] [data-item-act="save"]');
const unsaved18 = await until(`!document.querySelector('${P} [data-wf-card="${S}"][data-saved]')`);
const more18 = await ev(`!!document.querySelector('${P} [data-wf-card="${S}"] [data-item-more]')`);
r.V18_skill카드메뉴 = m18 === '설치:x,Saved에 넣기' && !!saved18 && m18b === 'Saved에서 빼기' && !!unsaved18 && more18;
if (!r.V18_skill카드메뉴) console.log('V18', { m18, saved18, m18b, unsaved18, more18 });
// 뒷정리: 넣은 플러그인을 뺌 (뒤 시험의 Plugins 목록이 그대로이게)
await fetch(BASE + '/api/plugins/action', { method: 'POST', headers: { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' }, body: JSON.stringify({ action: 'plugin-remove', name: 'humanizer' }) });

// V17 더보기 (v16 4단계): 1,050개 (창 안 fetch 가짜 = 진짜 목록 + skill 줄 덧붙임) → 카드 60 · 개수 1,050 · [더 보기] → 120 · 탭 바꿈 → 60 · 돌아와도 60 · 61번째 뒤 항목도 Saved에 보임
const cards = () => ev(`document.querySelectorAll('${P} [data-wf-card]').length`), cardsAre = (n) => until(`document.querySelectorAll('${P} [data-wf-card]').length === ${n}`);
await ev(`(() => { const real = window.fetch; window.__wfFetch = real; window.fetch = async (u, o) => { const res = await real(u, o); if (!String(u).includes('/api/wf-community?')) return res; const j = await res.json();
  for (let i = 0; j.items.length < 1050; i++) j.items.push({ kind: 'skill', id: 'skill.bulk-' + String(i).padStart(4, '0'), title: '묶음 ' + i, summary: '', types: ['dev'], repo: 'bulk/s' + i, ref: 'a'.repeat(40), plugin: 'p' + i, author: 'bulk', stars: 0, likes: 0, tries: 0, liked: false, installed: false, update: false });
  return new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } }); }; return true; })()`);
await click(`${P} [data-wf-tab="rec"]`); await fire('mmp:sse', { type: 'SSE_OPEN' });
const cnt17 = await until(`document.querySelector('${P} [data-wf-kind="all"] [data-wf-cnt]')?.textContent === '1050'`), c60 = await cardsAre(60) && await cards();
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
