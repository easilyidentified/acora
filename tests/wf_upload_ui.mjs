// workflow 올리기 화면 시험 (v7 Z3 · 12-14 T9 시안 v3 Upload, src/apps/WfUpload.jsx). 진짜 claude 없음
// 실행: node tests/run.mjs wf_upload_ui   (가짜 Supabase = tests/run.mjs, 메일 코드 123456)   SHOTS=<폴더> = 1500×900 화면 사진
// U1 로그인 안 함 = 계정 먼저 → 이메일 → 코드 → (닉네임 없으면) 닉네임 → 고르기 · 머리에 계정 칩 없음 (닉네임 = 2단계 '나' 줄) · U2 1단계 고르기 = 한 목록(최신순) · agent 칩으로 거름
// U3 [보기] = 읽기 전용 캔버스 창(머리 = 아이콘·이름·X) → X 닫힘 · U4 2단계 = 왼쪽 읽기 전용 캔버스 · 칸 → [미리보기] · '요청에 따라 다름' = 시간 칸 꺼짐
// U5 기본 소개 = ## 7개 · U6 '/' 목록(거르기·Enter·↓·Esc·우클릭) · U7 '/영상 링크' → 링크 한 줄 → 표지 · 미리보기 표지 → 재생(iframe)
// U8 그림 붙여넣기 → ![](draft:<planId>/…) · zip = 한 줄 오류, 글 그대로 · U9 자동 임시 저장(고칠 때만 1.5초 뒤 · '저장됨 hh:mm' · 단추 없음) → 고르기로 돌아가 다른 workflow → 다시 고름 = 이어 씀 · 화면 다시 열어도 이어 씀
// U9b 다른 곳(AI 도구)이 같은 초안을 고침 → 다음 저장 409 → 최신 다시 읽음 · U10 올리기 → 검수 대기 · 가짜 Supabase 행 = readme(community: 바꿈)·map·types·time 범위·이름 칸 없음
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
import { packMap } from '../shared/wfpack.mjs';
const SHOTS = process.env.SHOTS;
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const FK_URL = `http://127.0.0.1:${+(process.env.TEST_PORT || 4315) + 2}`; // tests/run.mjs: 가짜 Supabase = 포트 + 2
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
const tip = async (sel) => { // 툴팁 글 (Radix Tip = 마우스를 올려야 뜸)
  const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  if (!p) return null;
  await ev('document.activeElement?.blur(), true');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' });
  const v = await until(`(() => { const e = document.querySelector(${JSON.stringify(sel)})?.closest('[aria-describedby]'); return (e && document.getElementById(e.getAttribute('aria-describedby'))?.textContent) || ''; })()`, 3000); // 그 요소의 툴팁 (포커스로 열린 다른 툴팁 말고)
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' });
  await until(`!document.querySelector('[role=tooltip]')`, 2000);
  return v;
};
const typeIn = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; const set = Object.getOwnPropertyDescriptor(t.constructor.prototype, 'value').set; set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
await call('Emulation.setFocusEmulationEnabled', { enabled: true }); // 창이 뒤에 있어도 편집기 포커스 (라이브 모드 커서 줄)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 씨앗: agent 대화에 workflow 2개(먼저 '자료 모으기', 다음 '가설 → 증거 → 판정') · 독립 대화에 1개(가장 최근)
const ag = (await api('POST', '/api/agents', { as: ME, name: '리서치비서' + Date.now().toString(36).slice(-3) })).agent;
const cA = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv, cS = (await api('POST', '/api/convs', { as: ME })).conv;
const step = (id, name, x) => ({ id, kind: 'step', name, items: [{ type: 'query', text: `${name} 하기` }], pos: { x, y: 0 } });
const chain = (...names) => ({ nodes: names.map((nm, i) => step(`n${i}`, nm, i * 330)), edges: names.slice(1).map((_, i) => ({ from: [`n${i}`, 'out'], to: [`n${i + 1}`, 'in'] })) });
const send = async (cid, plan) => { for (let i = 0; i < 40; i++) { const x = await api('POST', `/api/convs/${cid}/plan`, { as: ME, plan }); if (x.status !== 409) return x.status; await sleep(300); } return 409; };
const PLAN_B = chain('가설', '증거', '판정');
const s1 = await send(cA.id, chain('자료 모으기')); await sleep(300);
const s2 = await send(cA.id, PLAN_B); await sleep(300);
const s3 = await send(cS.id, chain('메모', '정리'));
const mine = ((await api('GET', `/api/wf-community/drafts?${Q}`)).drafts || []);
const dA1 = mine.find((x) => x.convId === cA.id && x.steps.join() === '자료 모으기'), dA2 = mine.find((x) => x.convId === cA.id && x.steps.length === 3), dS = mine.find((x) => x.convId === cS.id);
if (!dA1 || !dA2 || !dS) { console.log('씨앗 실패', s1, s2, s3, mine.length); process.exit(1); }
const UP = '[data-k~=aw-pane][style*="display: flex"] [data-wfc-up]', ED = `${UP} [data-wfc-intro] [data-lmd]`;
const doc = () => ev(`document.querySelector('${ED}').cmView.state.doc.toString()`);
const setDoc = (text, from = 0, to = from) => ev(`(() => { const v = document.querySelector('${ED}').cmView; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: ${JSON.stringify(text)} }, selection: { anchor: ${from}, head: ${to} } }); v.focus(); return true; })()`);
// K3 (D W1): 올리기 = 페이지 (같은 탭 + 앱 ← · 머리 경로 'Community / 워크플로 올리기' · 화면 안 ← · X 없음). 나가기 = 경로의 Community · 앞 단계 = 앱 ←
const PANE = '[data-k~=aw-pane][style*="display: flex"]';
const appBack = () => click(`${PANE} [data-nav="back"]`);
const toCommunity = async () => { await click(`${PANE} [data-k~=aw-crumb]`); return until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:workflows' && !document.querySelector('${UP}')`); };
const openUp = async () => { await click('[data-side-workflows]'); await until(`!!document.querySelector('[data-workflows-page] [data-wf-upload]:not([disabled])')`); await click('[data-workflows-page] [data-wf-upload]'); return until(`!!document.querySelector('${UP}')`); };

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await api('POST', '/api/wf-community/logout', { as: ME }); // 다른 시험이 로그인해 두었을 수 있음

// U1 로그인 먼저 → 코드 로그인 → 고르기
await openUp();
const login = await until(`!!document.querySelector('${UP} [data-wfc-email]') && !document.querySelector('${UP} [data-wfc-pk]')`);
await typeIn(`${UP} [data-wfc-email]`, 'me@example.com'); await until(`document.querySelector('${UP} [data-wfc-send-code]')?.disabled === false`); await click(`${UP} [data-wfc-send-code]`);
await until(`!!document.querySelector('${UP} [data-wfc-code]')`); const boxes1 = await ev(`document.querySelectorAll('${UP} [data-wfc-code]').length`); await typeIn(`${UP} [data-wfc-code]`, '123456');
await until(`document.querySelector('${UP} [data-wfc-verify]')?.disabled === false`); await click(`${UP} [data-wfc-verify]`);
const step1 = await until(`document.querySelector('${UP} [data-wfc-pk-wf]') ? 'in' : document.querySelector('${UP} [data-wfc-nick]') ? 'nick' : ''`, 10000);
if (step1 === 'nick') { await typeIn(`${UP} [data-wfc-nick]`, 'hypo_lab'); await until(`document.querySelector('${UP} [data-wfc-nick-ok]')?.disabled === false`); await click(`${UP} [data-wfc-nick-ok]`); }
const logged = await until(`!!document.querySelector('${UP} [data-wfc-pk-wf]') && !document.querySelector('${UP} [data-wfc-me]')`, 10000); // 머리 닉네임 칩 없음 (12-14 주인 Q12)
r.U1_로그인먼저 = !!login && boxes1 === 1 && step1 === 'nick' && !!logged;
if (!r.U1_로그인먼저) console.log('U1', login, boxes1, step1, logged);

// K3 같은 탭 · 경로 · 앱 ← 로 Community · Ctrl+클릭 = 새 탭 · 화면 안 ← · X 없음
const k3 = await ev(`(() => { const on = document.querySelector('[data-k~=aw-tab][data-k~=on]'); return { tab: on?.dataset.tab, n: document.querySelectorAll('[data-k~=aw-tab]').length, path: [...document.querySelectorAll('${PANE} [data-nav-row] [data-k~=aw-crumb], ${PANE} [data-nav-row] b, ${PANE} [data-nav-row] span')].map((e) => e.textContent.trim()).filter(Boolean).join(' '), x: !!document.querySelector('${UP} [data-k~=bi-x], ${UP} [data-wfc-back]') }; })()`);
await appBack();
const k3back = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'page:workflows' && !document.querySelector('${UP}') && document.querySelectorAll('[data-k~=aw-tab]').length === ${k3?.n}`);
await until(`!!document.querySelector('[data-workflows-page] [data-wf-upload]:not([disabled])')`);
await ev(`(() => { const b = document.querySelector('[data-workflows-page] [data-wf-upload]'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, ctrlKey: true })); b.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); return true; })()`);
const k3new = await until(`document.querySelectorAll('[data-k~=aw-tab]').length === ${(k3?.n || 0) + 1} && document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'upload:new' && !!document.querySelector('[data-tab="page:workflows"]')`);
r.K3_같은탭_경로_앱뒤로_Ctrl새탭 = k3?.tab === 'upload:new' && k3.path.startsWith('커뮤니티 / 워크플로 올리기') && !k3.x && !!k3back && !!k3new;
if (!r.K3_같은탭_경로_앱뒤로_Ctrl새탭) console.log('K3', k3, k3back, k3new);

// U2 1단계 고르기 = 한 목록(최신순) · agent 칩으로 거름 · 고르기 전엔 2단계 아님
await until(`document.querySelectorAll('${UP} [data-wfc-pk-agent]').length > 2`); // 새 탭(Ctrl) = 새로 띄운 올리기 화면 → 목록 받기 기다림
const pk0 = await ev(`(() => { const q = (s) => [...document.querySelectorAll('${UP} ' + s)];
  return { agents: q('[data-wfc-pk-agent]').map((e) => e.dataset.wfcPkAgent), onA: q('[data-wfc-pk-agent][aria-pressed=true]').map((e) => e.dataset.wfcPkAgent).join(), first: q('[data-wfc-pk-wf]')[0]?.dataset.wfcPkWf,
    av: !!document.querySelector('${UP} [data-wfc-pk-agent="${ag.id}"] [data-k~=aw-agav]'), soloIc: !!document.querySelector('${UP} [data-wfc-pk-agent="solo"] svg') }; })()`);
await click(`${UP} [data-wfc-pk-agent="${ag.id}"]`);
await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]') && !document.querySelector('${UP} [data-wfc-pk-wf="${dS.planId}"]')`);
const pk1 = await ev(`(() => { const w = [...document.querySelectorAll('${UP} [data-wfc-pk-wf]')];
  return { wfs: w.map((e) => e.dataset.wfcPkWf), meta: w[0]?.querySelector('[data-wfc-pk-meta]')?.textContent, view: w.every((e) => !!e.querySelector('[data-wfc-view]')), step2: !!document.querySelector('${UP}[data-wfc-plan]') }; })()`);
await shot('upload-pick.png');
r.U2_고르기 = pk0?.agents[0] === 'all' && pk0.agents[1] === ag.id && pk0.agents.at(-1) === 'solo' && pk0.onA === 'all' && pk0.first === dS.planId && pk0.av && pk0.soloIc
  && pk1.wfs.join() === `${dA2.planId},${dA1.planId}` && /· 3단계$/.test(pk1.meta || '') && pk1.view && !pk1.step2;
if (!r.U2_고르기) console.log('U2', pk0, pk1);

// U3 [보기] → 읽기 전용 캔버스 창 → X
await click(`${UP} [data-wfc-view="${dA2.planId}"]`);
const v3 = await until(`(() => { const v = document.querySelector('[data-wfc-viewer="${dA2.planId}"]'), nm = v?.querySelector('[data-wfc-viewer-name]'); return v && v.querySelector('[data-plan-node]') && { name: nm?.textContent, icon: !!nm?.parentElement.querySelector('svg'), btns: nm?.parentElement.querySelectorAll('button').length,
  nodes: v.querySelectorAll('[data-plan-node]').length, run: !!v.querySelector('[data-wf-run], [data-wf-import], [data-wf-copy]') }; })()`, 10000);
await shot('upload-view.png');
await click('[data-wfc-viewer-x]');
const closed3 = await until(`!document.querySelector('[data-wfc-viewer]') && !!document.querySelector('${UP}')`);
r.U3_보기창 = v3?.name === '가설 → 증거 → 판정' && v3.icon && v3.btns === 1 && v3.nodes >= 3 && !v3.run && closed3;
if (!r.U3_보기창) console.log('U3', v3, closed3);

// U4 고름(dA2) → 2단계: 왼쪽 읽기 전용 캔버스 · 오른쪽 칸 → [미리보기] = 남이 보는 모양 · 요청에 따라 다름 = 시간 칸 꺼짐
await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
await until(`document.querySelector('${UP}')?.dataset.wfcPlan === '${dA2.planId}' && !!document.querySelector('${ED}')`);
const cv4 = await until(`document.querySelectorAll('${UP} [data-plan-editor] [data-plan-node]').length >= 3`, 10000);
await typeIn(`${UP} [data-wfc-title]`, '가설 검증 리서치'); await typeIn(`${UP} [data-wfc-summary]`, '그 주장을 결정의 근거로 써도 되는지');
await typeIn(`${UP} [data-wfc-tmin]`, '25'); await typeIn(`${UP} [data-wfc-tmax]`, '40'); await click(`${UP} [data-wfc-type="research"]`);
const pressed4 = await until(`document.querySelector('${UP} [data-wfc-type="research"]').getAttribute('aria-pressed') === 'true'`);
const preview = async () => { await click(`${UP} [data-wfc-preview]`); const t = await until(`document.querySelector('${UP} [data-wfc-preview]').getAttribute('aria-pressed') === 'true' && document.querySelector('${UP} [data-wfc-scroll] h2') && document.querySelector('${UP} section').textContent`); await click(`${UP} [data-wfc-preview]`); await until(`!!document.querySelector('${UP} [data-wfc-title]')`); return t || ''; };
const p4 = await preview();
await shot('upload-first.png');
await click(`${UP} [data-wfc-vary]`);
const c4b = await until(`document.querySelector('${UP} [data-wfc-tmin]').disabled && document.querySelector('${UP} [data-wfc-tmax]').disabled`);
const p4b = await preview();
await click(`${UP} [data-wfc-vary]`); await until(`!document.querySelector('${UP} [data-wfc-tmin]').disabled`); await typeIn(`${UP} [data-wfc-tmin]`, ''); await typeIn(`${UP} [data-wfc-tmax]`, '40');
const p4c = await preview();
await typeIn(`${UP} [data-wfc-tmin]`, '25');
r.U4_칸_미리보기 = !!cv4 && !!pressed4 && ['가설 검증 리서치', '그 주장을 결정의 근거로 써도 되는지', '25~40분', 'hypo_lab', '리서치'].every((x) => p4.includes(x)) && !!c4b && p4b.includes('요청에 따라 다름') && p4c.includes('~40분') && !p4c.includes('25~40분');
if (!r.U4_칸_미리보기) console.log('U4', { cv4, pressed4, p4, c4b, p4b, p4c });

// U5 기본 소개 = ## 7개 · workflow 블록 · 단계에서 만든 prompt 블록 (v13) · 자유 글 한 칸 (LiveMd)
const d5 = await doc();
const heads5 = (d5.replace(/```prompt\n[\s\S]*?\n```/, '').match(/^## .+$/gm) || []).join('|'); // 프롬프트 블록 속 '## 1단계'는 제목이 아님
r.U5_기본소개 = heads5 === '## 결과물|## 작동 방식|## 프롬프트 만들기|## 왜 이 방법인가|## 내 상황에 맞게 쓰기|## 쓰기 전에|## 참고' && d5.includes('## 작동 방식\n\n```workflow\n```') && /```prompt\n[\s\S]*1단계[\s\S]*\n```/.test(d5);
if (!r.U5_기본소개) console.log('U5', JSON.stringify(d5));

// U5b 쓰는 skill (v13): 말 → 등록된 것 · GitHub 저장소 · 스킬 없는 저장소 = 한 줄 오류 · 고르면 칩(등록 안 된 것 = 점선) · 빼기 · 임시 저장에 실림
const SKQ = `${UP} [data-wfc-skill-q]`;
const skAdd = async () => { await click(`${UP} [data-wfc-skill-add]`); return until(`document.activeElement === document.querySelector('${SKQ}')`); }; // [+] → 작은 창 · 찾기 칸 자동 초점
const sk0 = await skAdd() && await until(`(() => { const l = [...document.querySelectorAll('${UP} [data-wfc-skill-list] [data-wfc-skill-pick]')]; return l.length > 0 && l.every((e) => e.dataset.src === 'community') && l.map((e) => e.dataset.wfcSkillPick).join(); })()`); // 빈 말 = 등록된 것 전부
await typeIn(SKQ, 'seo');
const sk1 = await until(`(() => { const l = [...document.querySelectorAll('${UP} [data-wfc-skill-pick]')]; return l.length === 2 && l.map((e) => e.dataset.wfcSkillPick + ':' + e.dataset.src).join(); })()`);
await click(`${UP} [data-wfc-skill-pick="acme/empty"]`);
const sk2 = await until(`/SKILL\\.md가 있는 저장소만/.test(document.querySelector('${UP} [data-wfc-err]')?.textContent || '') && !document.querySelector('${UP} [data-wfc-skill]')`);
await click(`${UP} [data-wfc-skill-pick="acme/seo-kit"]`);
const sk3 = await until(`(() => { const c = document.querySelector('${UP} [data-wfc-skill="acme/seo-kit"]'); return c && c.dataset.new === '1' && !document.querySelector('${SKQ}'); })()`, 15000); // 고르면 작은 창 닫힘 (저장소 확인이 느릴 수 있음)
const sk3tip = await tip(`${UP} [data-wfc-skill="acme/seo-kit"]`);
await skAdd(); await typeIn(SKQ, '사람');
const sk4 = await until(`document.querySelector('${UP} [data-wfc-skill-pick="blader/humanizer"]')?.dataset.src === 'community'`);
await click(`${UP} [data-wfc-skill-pick="blader/humanizer"]`);
const sk5 = await until(`(() => { const c = [...document.querySelectorAll('${UP} [data-wfc-skill]')]; return c.length === 2 && !c[1].dataset.new && c[1].textContent.trim() === '사람 글처럼'; })()`);
await click(`${UP} [data-wfc-skill="acme/seo-kit"] [data-wfc-skill-x]`);
const sk6 = await until(`document.querySelectorAll('${UP} [data-wfc-skill]').length === 1`);
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none' }); // 툴팁 위에 남은 마우스 치움 (열린 툴팁이 다음 Esc를 먹음)
await sleep(2200);
const skPid = await ev(`document.querySelector('${UP}')?.dataset.wfcPlan`);
const skSaved = (await api('GET', `/api/wf-community/draft?${Q}&planId=${encodeURIComponent(skPid)}`)).draft?.fields?.skills?.join();
r.U5b_쓰는skill = !!sk0 && sk0.includes('blader/humanizer') && sk1 === 'acme/seo-kit:github,acme/empty:github' && !!sk2 && !!sk3 && sk3tip === '검토 뒤 연결됩니다' && !!sk4 && !!sk5 && !!sk6 && skSaved === 'blader/humanizer';
if (!r.U5b_쓰는skill) console.log('U5b', { sk0, sk1, sk2, sk3, sk3tip, sk4, sk5, sk6, skPid, skSaved });

// U6 '/' 목록 (시안 IntroEdit): '/' = 9개 · 글자로 거름 · Enter = 넣음 · ↓ = 다음 · Esc = 닫음(글 그대로) · 우클릭 = 같은 목록
const ins = async (text) => { await call('Input.insertText', { text }); await sleep(150); };
const key = async (k, code = k) => { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[k] }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code }); await sleep(150); };
const items = () => ev(`[...document.querySelectorAll('${UP} [data-wfc-slash-item]')].map((e) => e.dataset.wfcSlashItem).join()`);
const g6 = {};
await setDoc('', 0); await ins('/'); g6.all = await until(`document.querySelectorAll('${UP} [data-wfc-slash-item]').length === 9`);
await shot('upload-slash.png');
await ins('작은'); g6.f = await items(); await key('Enter'); g6.h2 = await doc(); g6.gone = await ev(`!document.querySelector('${UP} [data-wfc-slash]')`);
await setDoc('abc', 3); await ins(' /'); await until(`!!document.querySelector('${UP} [data-wfc-slash]')`); await key('ArrowDown'); await key('Enter'); g6.down = await doc();
await setDoc('x', 1); await ins(' /'); await until(`!!document.querySelector('${UP} [data-wfc-slash]')`); await key('Escape'); g6.esc = await until(`!document.querySelector('${UP} [data-wfc-slash]')`); g6.escDoc = await doc();
await setDoc('abc', 3);
await ev(`(() => { const e = document.querySelector('${UP} [data-wfc-intro]'), b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.left + 30, clientY: b.top + 20 })); return true; })()`);
g6.rc = await until(`document.querySelectorAll('[data-slot=context-menu-content] [data-slot=context-menu-item]').length`);
await ev(`[...document.querySelectorAll('[data-slot=context-menu-item]')][5]?.click(), true`);
g6.quote = await until(`(() => { const t = document.querySelector('${ED}').cmView.state.doc.toString(); return t !== 'abc' && t; })()`, 3000);
r.U6_슬래시목록 = !!g6.all && g6.f === 'h2' && g6.h2 === '## ' && g6.gone && g6.down === 'abc \n## ' && g6.esc && g6.escDoc === 'x /' && g6.rc === 9 && g6.quote === 'abc\n> ';
if (!r.U6_슬래시목록) console.log('U6', g6);

// U7 '/' → ↑ = 영상 링크 → 링크 칸 (YouTube·Vimeo·Loom만) → 한 줄 링크 · 커서 없는 줄 = 표지
await setDoc('', 0); await ins('/'); await until(`document.querySelectorAll('${UP} [data-wfc-slash-item]').length === 9`);
await key('ArrowUp', 'ArrowUp'); await until(`document.querySelector('${UP} [data-wfc-slash-item="video"]')?.getAttribute('aria-selected') === 'true'`); await key('Enter'); // ↑ = 맨 끝(영상 링크)
const v7 = await until(`document.activeElement === document.querySelector('${UP} [data-wfc-video]')`);
await typeIn(`${UP} [data-wfc-video]`, 'abc'); const bad7 = await until(`document.querySelector('${UP} [data-wfc-video]')?.parentElement.textContent.length > 0`);
await typeIn(`${UP} [data-wfc-video]`, 'https://youtu.be/dQw4w9WgXcQ');
await ev(`document.querySelector('${UP} [data-wfc-video]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), true`);
const d7 = await until(`(() => { const t = document.querySelector('${ED}').cmView.state.doc.toString(); return t.startsWith('https://') && t; })()`);
const media7 = await until(`document.querySelector('${ED}').textContent.includes('YouTube')`);
// 미리보기(남이 보는 모양 = Community 상세와 같은 IntroView): 영상 줄 = 표지(재생 단추 · 사이트 이름) → 누르면 그 자리에서 iframe (youtube-nocookie)
await click(`${UP} [data-wfc-preview]`);
const cover7 = await until(`(() => { const v = document.querySelector('${UP} [data-wfc-scroll] [data-intro-video="YouTube"]'); return v && !!v.querySelector('[data-intro-play]') && !v.querySelector('iframe') && v.textContent.trim() === 'YouTube'; })()`);
await click(`${UP} [data-intro-play]`);
const frame7 = await until(`document.querySelector('${UP} [data-intro-frame]')?.getAttribute('src')`);
await click(`${UP} [data-wfc-preview]`); await until(`!!document.querySelector('${ED}')`);
r.U7_영상링크_재생 = !!v7 && !!bad7 && d7 === 'https://youtu.be/dQw4w9WgXcQ\n' && !!media7 && !!cover7 && frame7 === 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1';
if (!r.U7_영상링크_재생) console.log('U7', { v7, bad7, d7, media7, cover7, frame7 });

// U8 그림 붙여넣기 → draft: 주소 · zip = 한 줄 오류, 글 그대로
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const paste = (b64, name, type) => ev(`(() => { const bin = atob(${JSON.stringify(b64)}), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const dt = new DataTransfer(); dt.items.add(new File([u], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
  return document.querySelector('${ED} .cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) === false; })()`);
const BASE8 = '## 결과물 미리보기\n';
await setDoc(BASE8, BASE8.length);
const pasted = await paste(PNG, '화면.png', 'image/png');
const d8 = await until(`(() => { const t = document.querySelector('${ED}').cmView.state.doc.toString(); return /!\\[\\]\\(draft:/.test(t) && t; })()`);
const addr8 = (d8 || '').match(/!\[\]\((draft:[^)]+)\)/)?.[1] || '';
const img8 = await fetch(`${BASE}/api/wf-file/draft/${addr8.slice('draft:'.length)}`);
await paste(Buffer.from('PK\x03\x04' + '\0'.repeat(40), 'binary').toString('base64'), '묶음.zip', 'application/zip');
const err8 = await until(`document.querySelector('${UP} [data-wfc-err]')?.textContent`);
const same8 = (await doc()) === d8;
r.U8_그림붙여넣기 = pasted && new RegExp(`^draft:${dA2.planId}/[a-z0-9]+\\.png$`).test(addr8) && d8 === `${BASE8}![](${addr8})` && img8.status === 200 && /넣을 수 있어요/.test(err8 || '') && same8
  && !!(await ev(`document.querySelectorAll('${UP} [data-wfc-err]').length === 1 && document.querySelector('${UP} [data-wfc-err]').offsetHeight < 24`));
if (!r.U8_그림붙여넣기) console.log('U8', pasted, addr8, JSON.stringify(d8), img8.status, err8, same8);

// U9 임시 저장 → 고르기로 돌아가 다른 workflow → 다시 고름 = 이어 씀 · 화면 다시 열어도
const README9 = `## 활용 목적\n- **이럴 때:** 들은 주장을 가려야 할 때\n\n## 결과물 미리보기\n![](${addr8})\n`;
await setDoc(README9, README9.length);
const nosave9 = await ev(`!document.querySelector('${UP} [data-wfc-save]')`);
const saved9 = await until(`document.querySelector('${UP} [data-wfc-saved]')?.textContent === '저장됨' && !!document.querySelector('${UP} [data-wfc-saved]').closest('[data-wfc-head]')`, 6000) && /^저장됨 \d\d:\d\d · /.test(await tip(`${UP} [data-wfc-saved]`)); // 머리 줄 · 시각 = 툴팁
await appBack(); await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA1.planId}"]')`);
await click(`${UP} [data-wfc-pk-wf="${dA1.planId}"]`);
const other9 = await until(`document.querySelector('${UP} [data-wfc-title]')?.value === ${JSON.stringify(String(dA1.convTitle || '').slice(0, 40))} && document.querySelector('${ED}')?.cmView.state.doc.toString().startsWith('## 결과물\\n\\n## 작동 방식')`);
await appBack(); await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]')`);
await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
const back9 = await until(`document.querySelector('${UP} [data-wfc-title]')?.value === '가설 검증 리서치' && document.querySelector('${ED}')?.cmView.state.doc.toString() === ${JSON.stringify(README9)}
  && document.querySelector('${UP} [data-wfc-tmin]').value === '25' && document.querySelector('${UP} [data-wfc-tmax]').value === '40' && document.querySelector('${UP} [data-wfc-type="research"]').getAttribute('aria-pressed') === 'true'`);
await toCommunity();
await openUp();
await until(`!!document.querySelector('${UP} [data-wfc-pk-wf]')`, 10000);
await click(`${UP} [data-wfc-pk-agent="${ag.id}"]`); await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]')`); await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
const re9 = await until(`document.querySelector('${UP} [data-wfc-summary]')?.value === '그 주장을 결정의 근거로 써도 되는지' && document.querySelector('${ED}')?.cmView.state.doc.toString() === ${JSON.stringify(README9)}`);
r.U9_임시저장_이어씀 = nosave9 && !!saved9 && !!other9 && !!back9 && !!re9;
if (!r.U9_임시저장_이어씀) console.log('U9', nosave9, saved9, other9, back9, re9);

// U9b 다른 곳이 같은 초안을 고침(base 없이 = AI 도구와 같은 길) → 화면에서 고침 → 409 → 최신 다시 읽음 (한 줄 알림)
const g9 = (await api('GET', `/api/wf-community/draft?${Q}&planId=${dA2.planId}`)).draft;
await api('PUT', '/api/wf-community/draft', { as: ME, planId: dA2.planId, fields: { ...g9.fields, summary: 'AI가 고친 설명' }, readme: g9.readme, base: g9.rev });
await typeIn(`${UP} [data-wfc-title]`, '가설 검증 리서치 (창)');
const re9b = await until(`document.querySelector('${UP} [data-wfc-summary]')?.value === 'AI가 고친 설명' && document.querySelector('${UP} [data-wfc-title]')?.value === '가설 검증 리서치' && !!document.querySelector('${UP} [data-wfc-err]')`, 6000);
r.U9b_409_최신읽음 = !!re9b;
if (!re9b) console.log('U9b', await ev(`({ s: document.querySelector('${UP} [data-wfc-summary]')?.value, t: document.querySelector('${UP} [data-wfc-title]')?.value, e: document.querySelector('${UP} [data-wfc-err]')?.textContent })`));
await typeIn(`${UP} [data-wfc-summary]`, '그 주장을 결정의 근거로 써도 되는지');

// 화면 사진: 2단계 · 소개까지 내림
if (SHOTS) {
  await ev(`document.activeElement?.blur(), true`); await sleep(300); await shot('upload-edit.png');
  await ev(`(() => { const s = document.querySelector('${UP} [data-wfc-scroll]'); s.scrollTop = s.scrollHeight; return true; })()`); await sleep(500); await shot('upload-intro.png');
}

// U10 올리기 → 검수 대기 · 가짜 Supabase 행 (작성자 토큰으로 읽음)
const sub10 = await ev(`(() => { const b = document.querySelector('${UP} [data-wfc-submit]'); return b.textContent + ':' + !!b.querySelector('svg') + ':' + (b.offsetWidth > 300); })()`); // 꽉 찬 [검수 요청]
await click(`${UP} [data-wfc-submit]`);
const done10 = await until(`!!document.querySelector('${UP} [data-wfc-done]')`, 10000);
const fk = async (p, o = {}) => (await fetch(FK_URL + p, { ...o, headers: { apikey: 'fake-anon-key', 'content-type': 'application/json', ...(o.headers || {}) } })).json();
const tok = (await fk('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email: 'me@example.com', token: '123456' }) })).access_token;
const rows = await fk('/rest/v1/workflows?select=*', { headers: { authorization: `Bearer ${tok}` } });
const row = (Array.isArray(rows) ? rows : []).find((x) => x.title === '가설 검증 리서치' && x.status === 'pending');
const rd = row?.pack?.readme || '';
const left = fs.existsSync(`${process.env.DATA_DIR}/wf_drafts/${dA2.planId}`);
r.U10_올리기 = sub10 === '검수 요청:true:true' && !!done10 && !!row && row.types.join() === 'research' && row.time_min === 25 && row.time_max === 40 && JSON.stringify(row.pack.time) === '{"min":25,"max":40}' && !row.author_name && !('author' in row.pack) && row.summary === '그 주장을 결정의 근거로 써도 되는지'
  && JSON.stringify(row.map) === JSON.stringify(packMap(dA2.plan)) && rd.startsWith('## 활용 목적\n- **이럴 때:**') && /!\[\]\(community:[^/]+\/[^/]+\/1\.png\)/.test(rd) && !rd.includes('draft:') && !left;
if (!r.U10_올리기) console.log('U10', sub10, done10, row && { types: row.types, time: row.time_min, map: row.map, rd }, left);
await toCommunity();

// U11~U13 (v19 U10) 내가 올린 것: 머리의 사람 아이콘 → 창 (줄 = 이름 · 검수 대기) · 올리기 창 안에는 목록 없음 · ⋮ 보기 = 읽기 전용 캔버스
//   수정 = 올리기 창이 올린 내용으로 채워짐 (고르기 없음) → 제목 고쳐 올리기 → 같은 행이 바뀜 · 삭제 = 확인 창 → 행 없어짐
const MP = '[data-wf-mine-pop]', MR = `${MP} [data-wf-mine-row="${row?.id}"]`;
const noList = await ev(`!document.querySelector('[data-wfc-mine]')`);
await click('[data-workflows-page] [data-wf-mine]');
const pop = await until(`(() => { const e = document.querySelector('${MR}'); return e ? { st: e.dataset.status, text: e.textContent } : null; })()`);
await shot('mine-pop.png');
const menuOf = async (act) => { await click(`${MR} [data-item-more]`); await until(`!!document.querySelector('[data-item-menu="wfpub"]')`); return click(`[data-item-menu="wfpub"] ${act}`); };
await menuOf('[data-item-act="view"]');
const viewer = await until(`!!document.querySelector('[data-wfc-viewer="${row?.id}"] [data-wfc-viewer-body]')`); await click('[data-wfc-viewer-x]');
const still = await until(`!document.querySelector('[data-wfc-viewer]') && !!document.querySelector('${MP}')`);
r.U11_내가올린것_창 = !!noList && pop?.st === 'pending' && pop.text.includes('가설 검증 리서치') && !!viewer && !!still;
if (!r.U11_내가올린것_창) console.log('U11', noList, pop, viewer, still);

await menuOf('[data-item-act="edit"]');
const ed12 = await until(`(() => { const t = document.querySelector('${UP} [data-wfc-title]'); return t && document.querySelector('${ED}')?.cmView ? { title: t.value, pk: !!document.querySelector('${UP} [data-wfc-pk]'), pop: !!document.querySelector('${MP}') } : null; })()`, 10000);
const doc12 = ed12 ? await doc() : '', sub12 = await ev(`document.querySelector('${UP} [data-wfc-submit]')?.textContent`);
await shot('mine-edit.png');
await typeIn(`${UP} [data-wfc-title]`, '가설 검증 리서치 2'); await until(`document.querySelector('${UP} [data-wfc-submit]')?.disabled === false`); await click(`${UP} [data-wfc-submit]`);
const done12 = await until(`!!document.querySelector('${UP} [data-wfc-done]')`, 10000);
const rows12 = await fk('/rest/v1/workflows?select=*', { headers: { authorization: `Bearer ${tok}` } }), row12 = (Array.isArray(rows12) ? rows12 : []).find((x) => x.id === row?.id);
await toCommunity();
r.U12_수정 = sub12 === '고쳐서 다시 검수 요청' && ed12?.title === '가설 검증 리서치' && ed12.pk === false && ed12.pop === false && doc12 === rd && !!done12 && row12?.title === '가설 검증 리서치 2' && row12.status === 'pending' && row12.version === '1.0.1' && row12.pack.readme === rd
  && JSON.stringify(row12.map) === JSON.stringify(row.map) && rows12.length === rows.length; // 새 행이 아니라 같은 행이 바뀜
if (!r.U12_수정) console.log('U12', sub12, ed12, doc12 === rd, done12, row12 && { t: row12.title, st: row12.status, v: row12.version, n: [rows.length, rows12.length] });

await click('[data-workflows-page] [data-wf-mine]');
const pop13 = await until(`document.querySelector('${MR}')?.textContent.includes('가설 검증 리서치 2')`);
await menuOf('[data-item-del]');
const ask13 = await until(`document.querySelector('[data-del-ask="wfpub"]')?.textContent || ''`); await shot('mine-del.png');
await click('[data-del-ok]');
const gone13 = await until(`!document.querySelector('[data-del-ask]') && !document.querySelector('${MR}') && !!document.querySelector('${MP}')`, 10000);
const rows13 = await fk('/rest/v1/workflows?select=id', { headers: { authorization: `Bearer ${tok}` } });
r.U13_삭제 = !!pop13 && ask13.includes('가설 검증 리서치 2') && !!gone13 && Array.isArray(rows13) && !rows13.some((x) => x.id === row?.id);
if (!r.U13_삭제) console.log('U13', pop13, ask13, gone13, rows13);

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
