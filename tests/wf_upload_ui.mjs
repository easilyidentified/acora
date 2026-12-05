// workflow 올리기 창 시험 (v7 Z3, src/apps/WfUpload.jsx · src/slots/MdEditor.jsx · 시안 docs/mockups/v7-workflows Main900·900b·900c). 진짜 claude 없음
// 실행: node tests/run.mjs wf_upload_ui   (가짜 Supabase = tests/run.mjs, 메일 코드 123456)   SHOTS=<폴더> = 1500×900 화면 사진 (첫 화면 · 소개 쓰기)
// U1 로그인 안 함 = 계정 먼저 → 이메일 → 코드 6칸 → (닉네임 없으면) 닉네임 → 고르기 · 머리 = 계정 칩(닉네임) · U2 고르기 3열(agent + 독립 대화 → 대화 → workflow 최신순) · 고른 줄 = 바탕색만(체크 없음) · 처음 = 가장 최근
// U3 [보기] = 읽기 전용 캔버스 창(머리 = 아이콘·이름·X) → X 닫힘 · U4 칸 → 카드 미리보기(WfCard: 지도·유형·제목·설명·시간·닉네임) · '요청에 따라 다름' = 시간 null
// U5 기본 소개 = ## 5개 · 줄 번호 · U6 툴바 = 감싸기·줄 앞·블록 markdown · U7 라이브 모드(표시 숨김·제목 꾸밈·커서 줄 원문·```workflow 위젯 → 보기 창 · 끄면 줄 번호)
// U8 그림 붙여넣기 → ![](draft:<planId>/…) · zip = 한 줄 오류, 글 그대로 · U9 자동 임시 저장(고칠 때만 1.5초 뒤 · '저장됨 hh:mm' · 단추 없음) → 다른 workflow → 다시 고름 = 이어 씀 · 창 다시 열어도 이어 씀
// U9b 다른 곳(AI 도구)이 같은 초안을 고침 → 창의 다음 저장 409 → 최신 다시 읽음 · U10 올리기 → 검수 대기 · 가짜 Supabase 행 = readme(community: 바꿈)·map·types·time 범위·이름 칸 없음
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
const UP = '[data-wfc-up]', ED = `${UP} [data-md-ed]`;
const doc = () => ev(`document.querySelector('${ED}').cmView.state.doc.toString()`);
const setDoc = (text, from = 0, to = from) => ev(`(() => { const v = document.querySelector('${ED}').cmView; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: ${JSON.stringify(text)} }, selection: { anchor: ${from}, head: ${to} } }); v.focus(); return true; })()`);
const openUp = async () => { await click('[data-side-workflows]'); await until(`!!document.querySelector('[data-workflows-page] [data-wf-upload]:not([disabled])')`); await click('[data-workflows-page] [data-wf-upload]'); return until(`!!document.querySelector('${UP}')`); };

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await api('POST', '/api/wf-community/logout', { as: ME }); // 다른 시험이 로그인해 두었을 수 있음

// U1 로그인 먼저 → 코드 로그인 → 고르기
await openUp();
const login = await until(`!!document.querySelector('${UP} [data-wfc-email]') && !document.querySelector('${UP} [data-wfc-pk]')`);
await typeIn(`${UP} [data-wfc-email]`, 'me@example.com'); await until(`document.querySelector('${UP} [data-wfc-send-code]')?.disabled === false`); await click(`${UP} [data-wfc-send-code]`);
await until(`!!document.querySelector('${UP} [data-wfc-code]')`); const boxes1 = await ev(`document.querySelectorAll('${UP} [data-wfc-code]').length`); await typeIn(`${UP} [data-wfc-code="0"]`, '123456');
await until(`document.querySelector('${UP} [data-wfc-verify]')?.disabled === false`); await click(`${UP} [data-wfc-verify]`);
const step1 = await until(`document.querySelector('${UP} [data-wfc-pk-wf]') ? 'in' : document.querySelector('${UP} [data-wfc-nick]') ? 'nick' : ''`, 10000);
if (step1 === 'nick') { await typeIn(`${UP} [data-wfc-nick]`, 'hypo_lab'); await until(`document.querySelector('${UP} [data-wfc-nick-ok]')?.disabled === false`); await click(`${UP} [data-wfc-nick-ok]`); }
const logged = await until(`!!document.querySelector('${UP} [data-wfc-pk-wf]') && !!document.querySelector('${ED}') && document.querySelector('${UP} [data-wfc-me]')?.textContent.includes('hypo_lab')`, 10000);
r.U1_로그인먼저 = !!login && boxes1 === 6 && step1 === 'nick' && !!logged;
if (!r.U1_로그인먼저) console.log('U1', login, boxes1, step1, logged);

// U2 고르기 3열 · 처음 = 가장 최근(독립 대화의 것) · 바탕색만
const pk0 = await ev(`(() => { const q = (s) => [...document.querySelectorAll('${UP} ' + s)]; const on = (s) => q(s).filter((e) => e.classList.contains('on')).map((e) => Object.values(e.dataset)[0]);
  return { cols: q('.wfu-col').length, heads: q('.wfu-ch').map((e) => e.textContent).join('|'), agents: q('[data-wfc-pk-agent]').map((e) => e.dataset.wfcPkAgent), onA: on('[data-wfc-pk-agent]'), onC: on('[data-wfc-pk-conv]'), onW: on('[data-wfc-pk-wf]'),
    av: !!document.querySelector('${UP} [data-wfc-pk-agent="${ag.id}"] .aw-agav'), soloIc: !!document.querySelector('${UP} [data-wfc-pk-agent="solo"] .wfu-ic svg') }; })()`);
await click(`${UP} [data-wfc-pk-agent="${ag.id}"]`);
await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]')`);
const pk1 = await ev(`(() => { const q = (s) => [...document.querySelectorAll('${UP} ' + s)]; const w = q('[data-wfc-pk-wf]'), on = document.querySelector('${UP} [data-wfc-pk-conv].on'), off = document.querySelector('${UP} [data-wfc-pk-agent="solo"]');
  return { wfs: w.map((e) => e.dataset.wfcPkWf), meta: w[0]?.querySelector('.wfu-t span')?.textContent, view: w.every((e) => !!e.querySelector('[data-wfc-view]')), flow: !!w[0]?.querySelector('.wfu-ic svg'),
    onBg: on && getComputedStyle(on).backgroundColor, offBg: off && getComputedStyle(off).backgroundColor, checks: q('.wfu-r.on polyline[points="5 12 10 17 19 7"]').length,
    still: document.querySelector('${UP} [data-wfc-pk-wf].on')?.dataset.wfcPkWf }; })()`);
r.U2_고르기3열 = pk0?.cols === 3 && pk0.heads === 'agent|대화|workflow(최신순)' && pk0.agents[0] === ag.id && pk0.agents.at(-1) === 'solo' && pk0.onA.join() === 'solo' && pk0.onC.join() === cS.id && pk0.onW.join() === dS.planId && pk0.av && pk0.soloIc
  && pk1.wfs.join() === `${dA2.planId},${dA1.planId}` && /· 3단계$/.test(pk1.meta || '') && pk1.view && pk1.flow && pk1.onBg !== pk1.offBg && pk1.checks === 0 && pk1.still === undefined;
if (!r.U2_고르기3열) console.log('U2', pk0, pk1);

// U3 [보기] → 읽기 전용 캔버스 창 → X
await click(`${UP} [data-wfc-view="${dA2.planId}"]`);
const v3 = await until(`(() => { const v = document.querySelector('[data-wfc-viewer="${dA2.planId}"]'); return v && v.querySelector('[data-plan-node]') && { name: v.querySelector('.bi-head b')?.textContent, icon: !!v.querySelector('.wfu-vh svg'), btns: v.querySelectorAll('.bi-head button').length,
  nodes: v.querySelectorAll('[data-plan-node]').length, run: !!v.querySelector('[data-wf-run], [data-wf-import], [data-wf-copy]') }; })()`, 10000);
await shot('upload-view.png');
await click('[data-wfc-viewer-x]');
const closed3 = await until(`!document.querySelector('[data-wfc-viewer]') && !!document.querySelector('${UP}')`);
r.U3_보기창 = v3?.name === '가설 → 증거 → 판정' && v3.icon && v3.btns === 1 && v3.nodes >= 3 && !v3.run && closed3;
if (!r.U3_보기창) console.log('U3', v3, closed3);

// U4 이 workflow 고름(dA2) → 칸 → 카드 미리보기
await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
await until(`document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]')?.classList.contains('on')`);
await typeIn(`${UP} [data-wfc-title]`, '가설 검증 리서치'); await typeIn(`${UP} [data-wfc-summary]`, '그 주장을 결정의 근거로 써도 되는지');
await typeIn(`${UP} [data-wfc-tmin]`, '25'); await typeIn(`${UP} [data-wfc-tmax]`, '40'); await click(`${UP} [data-wfc-type="research"]`);
const pv = (k) => `document.querySelector('${UP} [data-wfc-preview] ${k}')`;
const c4 = await until(`(() => { const c = ${pv('[data-wf-card]')}; return c && ${pv('.wfp-ct')}?.textContent === '가설 검증 리서치' && { sum: ${pv('[data-wf-sum]')}?.textContent, time: ${pv('[data-wf-time]')}?.textContent,
  by: ${pv('[data-wf-by] .aw-ellipsis')}?.textContent, types: ${pv('[data-wf-types]')}?.textContent, map: ${pv('[data-plan-map][data-card]')}?.querySelectorAll('rect').length, still: c.classList.contains('still'),
  pressed: document.querySelector('${UP} [data-wfc-type="research"]').getAttribute('aria-pressed') }; })()`);
await shot('upload-first.png');
await click(`${UP} [data-wfc-vary]`);
const c4b = await until(`${pv('[data-wf-time]')}?.textContent === '요청에 따라 다름' && document.querySelector('${UP} [data-wfc-tmin]').disabled && document.querySelector('${UP} [data-wfc-tmax]').disabled`);
await click(`${UP} [data-wfc-vary]`); await typeIn(`${UP} [data-wfc-tmin]`, ''); await typeIn(`${UP} [data-wfc-tmax]`, '40');
const c4c = await until(`${pv('[data-wf-time]')}?.textContent === '~40분'`);
await typeIn(`${UP} [data-wfc-tmin]`, '25');
r.U4_카드미리보기 = c4?.sum === '그 주장을 결정의 근거로 써도 되는지' && c4.time === '25~40분' && !!c4c && c4.by === 'hypo_lab' && !(await ev(`!!document.querySelector('${UP} [data-wfc-author]')`)) && c4.types === '리서치' && c4.map === packMap(dA2.plan).nodes.filter((x) => x.kind !== 'start').length && c4.still && c4.pressed === 'true' && !!c4b;
if (!r.U4_카드미리보기) console.log('U4', c4, c4b);

// U5 기본 소개 = ## 7개 · workflow 블록 · 단계에서 만든 prompt 블록 (v13) · 줄 번호 (소스 모드)
const d5 = await doc();
const heads5 = (d5.replace(/```prompt\n[\s\S]*?\n```/, '').match(/^## .+$/gm) || []).join('|'); // 프롬프트 블록 속 '## 1단계'는 제목이 아님
r.U5_기본제목5 = heads5 === '## 결과물|## 작동 방식|## 프롬프트 만들기|## 왜 이 방법인가|## 내 상황에 맞게 쓰기|## 쓰기 전에|## 참고' && d5.includes('## 작동 방식\n\n```workflow\n```') && /```prompt\n[\s\S]*1단계[\s\S]*\n```/.test(d5) && !!(await ev(`!!document.querySelector('${ED} .cm-lineNumbers') && document.querySelector('${ED}').dataset.live === '0'`));
if (!r.U5_기본제목5) console.log('U5', JSON.stringify(d5));

// U5b 쓰는 skill (v13): 말 → 등록된 것 · GitHub 저장소 · 스킬 없는 저장소 = 한 줄 오류 · 고르면 칩(등록 안 된 것 = 점선) · 빼기 · 임시 저장에 실림
const SKQ = `${UP} [data-wfc-skill-q]`;
await typeIn(SKQ, 'seo');
const sk1 = await until(`(() => { const l = [...document.querySelectorAll('${UP} [data-wfc-skill-pick]')]; return l.length === 2 && l.map((e) => e.dataset.wfcSkillPick + ':' + e.dataset.src).join(); })()`);
await click(`${UP} [data-wfc-skill-pick="acme/empty"]`);
const sk2 = await until(`/SKILL\\.md가 있는 저장소만/.test(document.querySelector('${UP} [data-wfc-err]')?.textContent || '') && !document.querySelector('${UP} [data-wfc-skill]')`);
await click(`${UP} [data-wfc-skill-pick="acme/seo-kit"]`);
const sk3 = await until(`(() => { const c = document.querySelector('${UP} [data-wfc-skill="acme/seo-kit"]'); return c && c.dataset.new === '1' && c.title === '검토 뒤 연결됩니다' && document.querySelector('${SKQ}').value === ''; })()`);
await typeIn(SKQ, '사람');
const sk4 = await until(`document.querySelector('${UP} [data-wfc-skill-pick="blader/humanizer"]')?.dataset.src === 'community'`);
await click(`${UP} [data-wfc-skill-pick="blader/humanizer"]`);
const sk5 = await until(`(() => { const c = [...document.querySelectorAll('${UP} [data-wfc-skill]')]; return c.length === 2 && !c[1].dataset.new && c[1].textContent.trim() === '사람 글처럼'; })()`);
await click(`${UP} [data-wfc-skill="acme/seo-kit"] [data-wfc-skill-x]`);
const sk6 = await until(`document.querySelectorAll('${UP} [data-wfc-skill]').length === 1`);
await sleep(2200);
const skPid = await ev(`document.querySelector('${UP} [data-wfc-pk-wf].on')?.dataset.wfcPkWf`);
const skSaved = (await api('GET', `/api/wf-community/draft?${Q}&planId=${encodeURIComponent(skPid)}`)).draft?.fields?.skills?.join();
r.U5b_쓰는skill = sk1 === 'acme/seo-kit:github,acme/empty:github' && !!sk2 && !!sk3 && !!sk4 && !!sk5 && !!sk6 && skSaved === 'blader/humanizer';
if (!r.U5b_쓰는skill) console.log('U5b', { sk1, sk2, sk3, sk4, sk5, sk6, skPid, skSaved });

// U6 툴바: 'abc' 고르고 누름 → markdown
const tb = async (k, text = 'abc', from = 0, to = 3) => { await setDoc(text, from, to); if (/^h\d$/.test(k)) { await click(`${UP} [data-md-tb="h"]`); await until(`!!document.querySelector('${UP} [data-md-menu]')`); } await click(`${UP} [data-md-tb="${k}"]`); return doc(); };
const want6 = { b: '**abc**', i: '*abc*', s: '~~abc~~', code: '`abc`', h2: '## abc', ul: '- abc', quote: '> abc', task: '- [ ] abc', link: '[abc](https://)', codeblock: '```\nabc\n```\n', html: '```artifact title="제목"\nabc\n```\n' };
const got6 = {};
for (const k of Object.keys(want6)) got6[k] = await tb(k);
got6.ol = await tb('ol', 'a\nb', 0, 3);
got6.h1 = await tb('h1', '### abc', 2, 2);
got6.hr = await tb('hr', 'abc', 3, 3); got6.table = await tb('table', '', 0, 0); got6.workflow = await tb('workflow', 'abc', 1, 1);
const tips = await ev(`[...document.querySelectorAll('${UP} [data-md-tb]')].filter((e) => e.offsetParent).every((e) => e.title && !e.textContent.trim())`); // 아이콘만 · 툴팁
const groups = await ev(`document.querySelectorAll('${UP} .mde-tb .mde-sep').length`);
r.U6_툴바 = Object.keys(want6).every((k) => got6[k] === want6[k]) && got6.ol === '1. a\n2. b' && got6.h1 === '# abc' && got6.hr === 'abc\n\n---\n' && got6.table === '| 칸 | 칸 |\n|---|---|\n|  |  |\n' && got6.workflow === 'abc\n\n```workflow\n```\n' && tips && groups === 3;
if (!r.U6_툴바) console.log('U6', got6, tips, groups);

// U6b 켜고 끄기 (v9 C1·C2, Obsidian처럼): 같은 단추·단축키 두 번 = 원래 글 · 꾸밈 안 커서 = 표시 빼기 · ***안 Ctrl+I = 기울임만 · 빈 칸 두 번 = 빈 글 · Ctrl+U 밑줄 · 라이브 밑줄
const press6 = (k) => click(`${UP} [data-md-tb="${k}"]`);
const key6 = async (k) => { const o = { key: k, code: 'Key' + k.toUpperCase(), modifiers: 2, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }; await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...o }); await call('Input.dispatchKeyEvent', { type: 'keyUp', ...o }); await sleep(120); return doc(); };
const g6 = {};
await setDoc('abc', 0, 3); await press6('i'); g6.i1 = await doc(); await press6('i'); g6.i2 = await doc();
await setDoc('**abc**', 4, 4); await press6('b'); g6.bIn = await doc();
await setDoc('***abc***', 3, 6); await press6('i'); g6.bi = await doc();
await setDoc('', 0, 0); await press6('b'); g6.e1 = await doc(); await press6('b'); g6.e2 = await doc();
await setDoc('~~abc~~ x', 3, 3); await press6('s'); g6.s = await doc();
await setDoc('abc', 0, 3); g6.u1 = await key6('u'); g6.u2 = await key6('u');
await setDoc('abc', 0, 3); g6.k1 = await key6('i'); g6.k2 = await key6('i');
r.U6b_켜고끄기 = g6.i1 === '*abc*' && g6.i2 === 'abc' && g6.bIn === 'abc' && g6.bi === '**abc**' && g6.e1 === '****' && g6.e2 === '' && g6.s === 'abc x' && g6.u1 === '<u>abc</u>' && g6.u2 === 'abc' && g6.k1 === '*abc*' && g6.k2 === 'abc';
if (!r.U6b_켜고끄기) console.log('U6b', g6);
await click(`${UP} [data-wfc-live]`);
await setDoc('가 <u>밑줄</u> 나\n\n끝', 14);
const u6 = await until(`(() => { const e = document.querySelector('${ED}'); if (e.dataset.live !== '1') return null; const u = e.querySelector('.mde-u'); return u && { u: u.textContent, line: e.querySelector('.cm-line').textContent }; })()`, 4000);
r.U6b_라이브밑줄 = u6?.u === '밑줄' && u6.line === '가 밑줄 나';
if (!r.U6b_라이브밑줄) console.log('U6b live', u6);
await click(`${UP} [data-wfc-live]`);
await until(`document.querySelector('${ED}').dataset.live === '0'`, 3000);

// U7 라이브 모드: 표시 숨김 · 제목 꾸밈 · 커서 줄 = 원문 · ```workflow 위젯(소개 렌더러) → 보기 창 · 끄면 줄 번호
const LIVE = '## 활용 목적\n\n**굵게** 글과 *기울임*\n\n- 목록\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n\n```artifact title="표"\n<p>x</p>\n```\n\n```workflow\n```\n\n끝';
await setDoc(LIVE, LIVE.length);
await click(`${UP} [data-wfc-live]`);
await ev(`(() => { const s = document.querySelector('${UP} .wfu-scroll'); s.scrollTop = s.scrollHeight; return true; })()`); // 편집기는 보이는 곳만 그림 (CodeMirror) · 위젯 = React 뿌리라 한 박자 뒤에 그림
const l7 = await until(`(() => { const e = document.querySelector('${ED}'); if (e.dataset.live !== '1' || !e.querySelector('[data-md-w="workflow"] [data-readme-wf]') || !e.querySelector('[data-md-w="artifact"] [data-artifact]')) return null; const ls = [...e.querySelectorAll('.cm-line')];
  return { h2: ls[0]?.classList.contains('mde-h2') && ls[0].textContent, strong: e.querySelector('.mde-strong')?.textContent, line2: ls.find((l) => l.querySelector('.mde-strong'))?.textContent,
    bul: !!e.querySelector('.mde-bul'), w: !!e.querySelector('[data-md-w="workflow"] [data-readme-wf]'), art: !!e.querySelector('[data-md-w="artifact"] [data-artifact]'), table: !!e.querySelector('[data-md-w="table"] table'), nums: !!e.querySelector('.cm-lineNumbers'), last: ls.at(-1)?.textContent }; })()`, 8000);
await setDoc(LIVE, 3); // 커서를 제목 줄로 → 그 줄만 원문
const l7b = await until(`(() => { const l = document.querySelector('${ED} .cm-line'); return l && l.textContent === '## 활용 목적' && document.querySelector('${ED} .mde-strong')?.parentElement.textContent === '굵게 글과 기울임'; })()`);
if (!l7b) console.log('U7b', await ev(`({ line: document.querySelector('${ED} .cm-line')?.textContent, focus: document.querySelector('${ED}').cmView.hasFocus, act: document.activeElement?.className, sel: document.querySelector('${ED}').cmView.state.selection.main.head })`));
await click(`${ED} [data-md-w="workflow"] [data-readme-wf]`);
const l7c = await until(`!!document.querySelector('[data-wfc-viewer="${dA2.planId}"]')`);
await click('[data-wfc-viewer-x]');
await click(`${UP} [data-wfc-live]`);
const l7d = await until(`document.querySelector('${ED}').dataset.live === '0' && !!document.querySelector('${ED} .cm-lineNumbers') && document.querySelector('${ED} .cm-line').textContent === '## 활용 목적' && !document.querySelector('${ED} [data-md-w]')`);
r.U7_라이브모드 = l7?.h2 === '활용 목적' && l7.strong === '굵게' && l7.line2 === '굵게 글과 기울임' && l7.bul && l7.w && l7.art && l7.table && !l7.nums && l7.last === '끝' && !!l7b && !!l7c && !!l7d;
if (!r.U7_라이브모드) console.log('U7', l7, l7b, l7c, l7d, await ev(`({ line: document.querySelector('${ED} .cm-line')?.textContent, focus: document.querySelector('${ED}').cmView.hasFocus, act: document.activeElement?.className })`));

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

// U9 임시 저장 → 다른 workflow → 다시 고름 = 이어 씀 · 창 다시 열어도
const README9 = `## 활용 목적\n- **이럴 때:** 들은 주장을 가려야 할 때\n\n## 결과물 미리보기\n![](${addr8})\n`;
await setDoc(README9, README9.length);
const nosave9 = await ev(`!document.querySelector('${UP} [data-wfc-save]')`);
const saved9 = await until(`/^저장됨 \\d\\d:\\d\\d$/.test(document.querySelector('${UP} [data-wfc-saved]')?.textContent || '')`, 6000);
await click(`${UP} [data-wfc-pk-wf="${dA1.planId}"]`);
const other9 = await until(`document.querySelector('${UP} [data-wfc-title]')?.value === ${JSON.stringify(String(dA1.convTitle || '').slice(0, 40))} && document.querySelector('${ED}').cmView.state.doc.toString().startsWith('## 결과물\\n\\n## 작동 방식')`);
await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
const back9 = await until(`document.querySelector('${UP} [data-wfc-title]')?.value === '가설 검증 리서치' && document.querySelector('${ED}').cmView.state.doc.toString() === ${JSON.stringify(README9)}
  && document.querySelector('${UP} [data-wfc-tmin]').value === '25' && document.querySelector('${UP} [data-wfc-tmax]').value === '40' && document.querySelector('${UP} [data-wfc-type="research"]').getAttribute('aria-pressed') === 'true'`);
await click(`${UP} .bi-x`);
await openUp();
await until(`!!document.querySelector('${UP} [data-wfc-pk-wf]')`, 10000);
await click(`${UP} [data-wfc-pk-agent="${ag.id}"]`); await until(`!!document.querySelector('${UP} [data-wfc-pk-wf="${dA2.planId}"]')`); await click(`${UP} [data-wfc-pk-wf="${dA2.planId}"]`);
const re9 = await until(`document.querySelector('${UP} [data-wfc-summary]')?.value === '그 주장을 결정의 근거로 써도 되는지' && document.querySelector('${ED}')?.cmView.state.doc.toString() === ${JSON.stringify(README9)}`);
r.U9_임시저장_이어씀 = nosave9 && !!saved9 && !!other9 && !!back9 && !!re9;
if (!r.U9_임시저장_이어씀) console.log('U9', nosave9, saved9, other9, back9, re9);

// U9b 다른 곳이 같은 초안을 고침(base 없이 = AI 도구와 같은 길) → 창에서 고침 → 409 → 최신 다시 읽음 (한 줄 알림)
const g9 = (await api('GET', `/api/wf-community/draft?${Q}&planId=${dA2.planId}`)).draft;
await api('PUT', '/api/wf-community/draft', { as: ME, planId: dA2.planId, fields: { ...g9.fields, summary: 'AI가 고친 설명' }, readme: g9.readme, base: g9.rev });
await typeIn(`${UP} [data-wfc-title]`, '가설 검증 리서치 (창)');
const re9b = await until(`document.querySelector('${UP} [data-wfc-summary]')?.value === 'AI가 고친 설명' && document.querySelector('${UP} [data-wfc-title]')?.value === '가설 검증 리서치' && !!document.querySelector('${UP} [data-wfc-err]')`, 6000);
r.U9b_409_최신읽음 = !!re9b;
if (!re9b) console.log('U9b', await ev(`({ s: document.querySelector('${UP} [data-wfc-summary]')?.value, t: document.querySelector('${UP} [data-wfc-title]')?.value, e: document.querySelector('${UP} [data-wfc-err]')?.textContent })`));
await typeIn(`${UP} [data-wfc-summary]`, '그 주장을 결정의 근거로 써도 되는지');

// 화면 사진 (시안 1-1 · 1-2와 견줌): 첫 화면 · 소개 쓰기까지 내림 (편집기에 시안 같은 글)
if (SHOTS) {
  const SAMPLE = ['# 흔한 주장, 그대로 믿어도 될까요', '', '브랜드 타겟을 정하기 전에 "남성 뷰티 시장은 커진다"는 말을 검증하려고 만든 workflow입니다.', '', '## 활용 목적',
    '- **이럴 때:** 들은 주장이나 내 가설이 사실인지 근거로 가려야 할 때', '- **정할 수 있는 것:** 그 주장을 결정의 근거로 써도 되는지', '', '## 특징', '반복 검증 · 경쟁 가설 비교(ACH) · 출처 추적(SIFT)', '',
    '## 결과물 미리보기', '**예시 입력:** 한국 남성 뷰티 시장은 색조 화장품 수요 증가로 성장하고 있다', '', '| 증거 | 출처 상태 | H1 | H2 |', '|---|---|---|---|', '| E1 [정부 통계] | 원문 확인 | + | - |', '',
    `![판정 화면](${addr8})`, '', '```artifact title="증거 행렬 탐색기"', '<div id="m">증거 행렬</div>', '```', '', '## 단계 상세', '```workflow', '```', '', '## 내 PC에서 하는 일', '- 검색·웹 읽기만', ''].join('\n');
  await setDoc(SAMPLE, 0); await ev(`document.activeElement?.blur(), true`);
  await ev(`document.querySelector('${UP} .wfu-scroll').scrollTop = 0, true`); await sleep(300); await shot('upload-900.png');
  await ev(`(() => { const s = document.querySelector('${UP} .wfu-scroll'), h = document.querySelector('${UP} .mde'); s.scrollTop += h.getBoundingClientRect().top - s.getBoundingClientRect().top; return true; })()`); await sleep(300); await shot('upload-900b.png');
  await click(`${UP} [data-wfc-live]`); await sleep(1500); await shot('upload-900b-live.png');
  await ev(`document.querySelector('${UP} .wfu-scroll').scrollTop += 500, true`); await sleep(800); await shot('upload-900b-live2.png'); await click(`${UP} [data-wfc-live]`);
  await setDoc(README9, README9.length);
}

// U10 올리기 → 검수 대기 · 가짜 Supabase 행 (작성자 토큰으로 읽음)
await click(`${UP} [data-wfc-submit]`);
const done10 = await until(`!!document.querySelector('${UP} [data-wfc-done]')`, 10000);
const fk = async (p, o = {}) => (await fetch(FK_URL + p, { ...o, headers: { apikey: 'fake-anon-key', 'content-type': 'application/json', ...(o.headers || {}) } })).json();
const tok = (await fk('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email: 'me@example.com', token: '123456' }) })).access_token;
const rows = await fk('/rest/v1/workflows?select=*', { headers: { authorization: `Bearer ${tok}` } });
const row = (Array.isArray(rows) ? rows : []).find((x) => x.title === '가설 검증 리서치' && x.status === 'pending');
const rd = row?.pack?.readme || '';
const left = fs.existsSync(`${process.env.DATA_DIR}/wf_drafts/${dA2.planId}`);
r.U10_올리기 = !!done10 && !!row && row.types.join() === 'research' && row.time_min === 25 && row.time_max === 40 && JSON.stringify(row.pack.time) === '{"min":25,"max":40}' && !row.author_name && !('author' in row.pack) && row.summary === '그 주장을 결정의 근거로 써도 되는지'
  && JSON.stringify(row.map) === JSON.stringify(packMap(dA2.plan)) && rd.startsWith('## 활용 목적\n- **이럴 때:**') && /!\[\]\(community:[^/]+\/[^/]+\/1\.png\)/.test(rd) && !rd.includes('draft:') && !left;
if (!r.U10_올리기) console.log('U10', done10, row && { types: row.types, time: row.time_min, map: row.map, rd }, left);
await click(`${UP} .bi-x`);

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
