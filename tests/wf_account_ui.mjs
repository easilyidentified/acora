// Community 계정·닉네임 화면 시험 (v9 B4~B6 · G2, 시안 계정·닉네임 보드 1~5). 진짜 claude 없음, 가짜 Supabase = tests/run.mjs (메일 코드 123456)
// 실행: node tests/run.mjs wf_account_ui
// A1 설정 > 계정: 이메일 → 코드 6칸(붙여넣기 = 6칸 채움) → 닉네임: 이미 쓰는 이름 · 금지 이름 = 서버 오류 한 줄 → 정함 → 닉네임·이메일(자물쇠)·로그아웃
// A2 [바꾸기] → 닉네임 단계(지금 이름) → 저장 · A3 이미 로그인돼 있고 닉네임 없음 → 올리기 창 = 바로 닉네임 단계(이메일 칸 없음) → 정하면 고르기
// A4 왼쪽 아래 '나' 계정 메뉴 = Community 이메일 · [로그아웃] → 설정 > 계정 · A5 채팅 [올리기 창 열기] 카드 → Community 화면 + 그 workflow를 고치는 올리기 화면(고르기 건너뜀)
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const typeIn = (sel, v) => ev(`(() => { const t = document.querySelector(${JSON.stringify(sel)}); if (!t) return false; const set = Object.getOwnPropertyDescriptor(t.constructor.prototype, 'value').set; set.call(t, ${JSON.stringify(v)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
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
const fire = (name, detail) => ev(`window.dispatchEvent(new CustomEvent(${JSON.stringify(name)}, { detail: ${JSON.stringify(detail)} })), true`);
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call);
await call('Emulation.setFocusEmulationEnabled', { enabled: true }); // 코드 첫 칸 포커스 확인
const ME = '@나', r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
const ROW = '[data-set-row="community"]', UP = '[data-wfc-up]';
const errOf = (root) => ev(`document.querySelector('${root} [data-wfc-err]')?.textContent || ''`);
const nickTry = async (root, v) => { await typeIn(`${root} [data-wfc-nick]`, v); await until(`document.querySelector('${root} [data-wfc-nick-ok]')?.disabled === false`); await click(`${root} [data-wfc-nick-ok]`); };

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await api('POST', '/api/wf-community/logout', { as: ME });
await until(`!!document.querySelector('[data-k~=aw-side-foot] [data-k~=aw-me]')`);

// A1 설정 > 계정 → 가입 3단계
await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]')); await until(`!!document.querySelector('[data-set-cat="acct"]')`); await click('[data-set-cat="acct"]');
await until(`!!document.querySelector('${ROW} [data-community-login]')`, 12000); await click(`${ROW} [data-community-login]`);
await until(`!!document.querySelector('${ROW} [data-wfc-email]')`);
const tip1 = await tip(`${ROW} [data-wfc-email]`);
await typeIn(`${ROW} [data-wfc-email]`, 'acct@example.com'); await click(`${ROW} [data-wfc-send-code]`);
const code1 = await until(`document.querySelectorAll('${ROW} [data-wfc-code]').length === 1 && document.activeElement === document.querySelector('${ROW} [data-wfc-code]') && document.activeElement.autocomplete === 'one-time-code' && document.activeElement.inputMode === 'numeric'`);
// 인증번호 칸 (v19 A1): 5자리 = [확인] 꺼짐 · 숫자만 · 6자리부터 켜짐
await typeIn(`${ROW} [data-wfc-code]`, '12345'); await sleep(150);
const five1 = await ev(`document.querySelector('${ROW} [data-wfc-code]').value === '12345' && document.querySelector('${ROW} [data-wfc-verify]').disabled === true`);
await typeIn(`${ROW} [data-wfc-code]`, '12a34 56');
const full1 = await until(`document.querySelector('${ROW} [data-wfc-code]').value === '123456' && document.querySelector('${ROW} [data-wfc-verify]').disabled === false`);
await click(`${ROW} [data-wfc-verify]`);
const nick1 = await until(`!!document.querySelector('${ROW} [data-wfc-step="nick"] [data-wfc-nick]')`);
await nickTry(ROW, 'insight_lab'); const taken = await until(`document.querySelector('${ROW} [data-wfc-err]')?.textContent`);
await nickTry(ROW, 'acct kim'); await until(`(() => { const x = document.querySelector('${ROW} [data-wfc-err]')?.textContent || ''; return !!x && x !== ${JSON.stringify(taken || '')}; })()`); const reserved = await errOf(ROW);
await typeIn(`${ROW} [data-wfc-nick]`, 'acct_kim'); const av1 = await ev(`document.querySelector('${ROW} [data-wfc-nick-av]')?.textContent`);
await nickTry(ROW, 'acct_kim');
const set1 = await until(`(() => { const v = document.querySelector('${ROW}'); return v.querySelector('[data-community-nick]')?.textContent === 'acct_kim' && { mail: v.querySelector('[data-community-me]')?.textContent, lock: !!v.querySelector('[data-community-me]')?.parentElement.querySelector('svg'),
  lockTip: v.querySelector('[data-community-me]')?.parentElement.title, out: !!v.querySelector('[data-community-logout]'), rename: !!v.querySelector('[data-community-rename]'), form: !!v.querySelector('[data-wfc-nick]') }; })()`);
r.A1_가입3단계_오류한줄 = tip1 === '로그인에만 씀 · 다른 사람에게 보이지 않음' && !!code1 && !!five1 && !!full1 && !!nick1 && taken === '이미 쓰는 닉네임이에요.' && reserved === "닉네임은 2~20자, 띄어쓰기·기호 없이 지어 주세요. 'AI' 한 단어는 쓸 수 없어요." && av1 === 'A'
  && set1?.mail === 'acct@example.com' && set1.lock && set1.lockTip === '나만 보임' && set1.out && set1.rename && !set1.form;
if (!r.A1_가입3단계_오류한줄) console.log('A1', { tip1, code1, five1, full1, nick1, taken, reserved, av1, set1 });

// A2 바꾸기 (D A4 시안 Account): 연필 → 그 자리 입력칸 (단추 없음). Enter = 저장 · 남이 쓰는 이름 = 빨간 한 줄 · Esc = 취소(설정 창 그대로) · 바깥 = 저장
const NI = `${ROW} [data-community-nick-in]`;
const keyIn = (k) => ev(`document.querySelector('${NI}').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true })), true`);
await click(`${ROW} [data-community-rename]`);
const pre2 = await until(`document.querySelector('${NI}')?.value`);
const bare2 = await ev(`!document.querySelector('${ROW} [data-wfc-nick-ok]') && !document.querySelector('${ROW} [data-community-nick]')`);
await typeIn(NI, 'insight_lab'); await keyIn('Enter');
const taken2 = await until(`[...document.querySelectorAll('${ROW} .text-err')].map((e) => e.textContent).join('')`);
await keyIn('Escape');
const esc2 = await until(`document.querySelector('${ROW} [data-community-nick]')?.textContent === 'acct_kim' && !document.querySelector('${NI}') && !!document.querySelector('[data-settings]') && !document.querySelector('${ROW} .text-err')`);
await click(`${ROW} [data-community-rename]`); await until(`!!document.querySelector('${NI}')`);
await typeIn(NI, 'acct_kim2'); await keyIn('Enter');
const set2 = await until(`document.querySelector('${ROW} [data-community-nick]')?.textContent === 'acct_kim2'`);
await click(`${ROW} [data-community-rename]`); await until(`!!document.querySelector('${NI}')`);
await typeIn(NI, 'acct_kim3'); await ev(`(() => { const e = document.querySelector('${NI}'); e.focus(); e.blur(); return true; })()`);
const blur2 = await until(`document.querySelector('${ROW} [data-community-nick]')?.textContent === 'acct_kim3'`);
r.A2_바꾸기 = pre2 === 'acct_kim' && bare2 && taken2 === '이미 쓰는 닉네임이에요.' && !!esc2 && !!set2 && !!blur2;
if (!r.A2_바꾸기) console.log('A2', { pre2, bare2, taken2, esc2, set2, blur2 });
await click('[data-settings-close]'); await until(`!document.querySelector('[data-settings]')`);

// A3 로그인돼 있고 닉네임 없음 (다른 계정) → 올리기 창 = 닉네임 단계부터
await api('POST', '/api/wf-community/logout', { as: ME });
await api('POST', '/api/wf-community/login', { as: ME, email: 'nonick@example.com' }); const vf3 = await api('POST', '/api/wf-community/verify', { as: ME, email: 'nonick@example.com', code: '123456' });
const conv = (await api('POST', '/api/convs', { as: ME })).conv;
const plan = { nodes: [{ id: 'a', kind: 'step', name: '모으기', items: [{ type: 'query', text: '모은다' }], pos: { x: 0, y: 0 } }, { id: 'b', kind: 'step', name: '정리', items: [{ type: 'query', text: '정리한다' }], pos: { x: 330, y: 0 } }], edges: [{ from: ['a', 'out'], to: ['b', 'in'] }] };
await api('POST', `/api/convs/${conv.id}/plan`, { as: ME, plan });
const dr = ((await api('GET', `/api/wf-community/drafts?as=${encodeURIComponent(ME)}`)).drafts || []).find((x) => x.convId === conv.id);
await click('[data-side-workflows]'); await until(`!!document.querySelector('[data-workflows-page] [data-wf-upload]:not([disabled])')`); await click('[data-workflows-page] [data-wf-upload]');
const nick3 = await until(`!!document.querySelector('${UP} [data-wfc-step="nick"] [data-wfc-nick]') && !document.querySelector('${UP} [data-wfc-email]')`);
await nickTry(UP, 'nonick_park');
const in3 = await until(`!!document.querySelector('${UP} [data-wfc-pk-wf]') && !document.querySelector('${UP} [data-wfc-me]')`, 10000); // 머리 닉네임 칩 없음 (12-14 주인 Q12)
r.A3_닉네임없음_바로닉네임 = vf3.me?.nickname === '' && !!dr && !!nick3 && !!in3;
if (!r.A3_닉네임없음_바로닉네임) console.log('A3', vf3.me, !!dr, nick3, in3, await ev(`document.querySelector('${UP} [data-wfc-me]')?.textContent`));

// A4 (12-14 W9) 로그인한 뒤 왼쪽 아래 '나' 계정 메뉴 = 머리에 Community 이메일 · 맨 아래 [로그아웃](빨강) → 설정 > 계정 = 닉네임
await ev(`document.querySelector('[data-k~=aw-pane][style*="display: flex"] [data-k~=aw-crumb]')?.click(), true`); await until(`!document.querySelector('${UP}')`); // 올리기 = 페이지 (K3): 경로의 커뮤니티로 나감
await click('[data-k~=aw-side-foot] [data-k~=aw-me]');
const a4m = await until(`(() => { const m = document.querySelector('[data-acct-menu]'), e = m?.querySelector('[data-acct-email]'), lo = m?.querySelector('[data-acct-logout]'); return e && lo && { email: e.textContent, last: [...m.querySelectorAll('[role=menuitem]')].pop() === lo, red: lo.dataset.variant === 'destructive' }; })()`);
await click('[data-acct-settings]'); await until(`!!document.querySelector('[data-set-cat="acct"]')`); await click('[data-set-cat="acct"]');
const a4 = await until(`document.querySelector('[data-set-pane]')?.dataset.setPane === 'acct' && document.querySelector('${ROW} [data-community-nick]')?.textContent === 'nonick_park'`);
r.A4_계정메뉴_이메일_로그아웃 = /@/.test(a4m?.email || '') && a4m.last && a4m.red && !!a4;
if (!r.A4_계정메뉴_이메일_로그아웃) console.log('A4', a4m, a4);
await click('[data-settings-close]'); await until(`!document.querySelector('[data-settings]')`);

// A5 채팅 카드 → 그 workflow가 골라진 올리기 창
await fire('mmp:open-conv', { id: conv.id });
const pane = `[data-pane="conv:${conv.id}"]`;
await until(`document.querySelector('${pane}')?.style.display === 'flex'`); await sleep(400);
await fire('acora:test-msg', { convId: conv.id, msg: { id: 'WUP', authorType: 'agent', author: 'AI', text: '', wfUpload: { planId: dr?.planId } } });
const card5 = await until(`!!document.querySelector('${pane} [data-msg="WUP"] [data-wf-upload-card="${dr?.planId}"] [data-wf-upload-open]')`);
await click(`${pane} [data-msg="WUP"] [data-wf-upload-open]`);
const a5 = await until(`document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'upload:${dr?.planId}' && document.querySelector('${UP}[data-wfc-plan]')?.dataset.wfcPlan === ${JSON.stringify(dr?.planId || '')}`, 10000);
r.A5_채팅카드_올리기창 = !!card5 && !!a5;
if (!r.A5_채팅카드_올리기창) console.log('A5', card5, a5, await ev(`({ tab: document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab, on: document.querySelector('${UP}[data-wfc-plan]')?.dataset.wfcPlan })`));
await ev(`document.querySelector('[data-k~=aw-pane][style*="display: flex"] [data-k~=aw-crumb]')?.click(), true`);
await api('POST', '/api/wf-community/logout', { as: ME });

// A6 인증번호 (v19 A1): 429 = '잠시 뒤 다시 해 주세요.' 한 줄 (코드 틀림 문구 아님) · 8자리 = 잘리지 않고 서버로 (가짜 Supabase: code8@ 메일은 12345678만 맞음)
await click('[data-k~=aw-side-foot] [data-k~=aw-me]').then(() => until(`!!document.querySelector('[data-acct-settings]')`)).then(() => click('[data-acct-settings]')); await until(`!!document.querySelector('[data-set-cat="acct"]')`); await click('[data-set-cat="acct"]');
await until(`!!document.querySelector('${ROW} [data-community-login]')`, 12000); await click(`${ROW} [data-community-login]`);
await until(`!!document.querySelector('${ROW} [data-wfc-email]')`);
await typeIn(`${ROW} [data-wfc-email]`, 'rate@example.com'); await click(`${ROW} [data-wfc-send-code]`);
await until(`!!document.querySelector('${ROW} [data-wfc-code]')`); await typeIn(`${ROW} [data-wfc-code]`, '123456');
await until(`document.querySelector('${ROW} [data-wfc-verify]')?.disabled === false`); await click(`${ROW} [data-wfc-verify]`);
const rate6 = await until(`document.querySelector('${ROW} [data-wfc-err]')?.textContent`);
await click(`${ROW} [data-wfc-email-change]`); await until(`!!document.querySelector('${ROW} [data-wfc-email]')`);
await typeIn(`${ROW} [data-wfc-email]`, 'code8@example.com'); await click(`${ROW} [data-wfc-send-code]`);
await until(`document.querySelector('${ROW} [data-wfc-code]')?.value === ''`); await typeIn(`${ROW} [data-wfc-code]`, '12345678');
const kept6 = await until(`document.querySelector('${ROW} [data-wfc-code]')?.value === '12345678' && document.querySelector('${ROW} [data-wfc-verify]')?.disabled === false`);
await click(`${ROW} [data-wfc-verify]`);
const in6 = await until(`!!document.querySelector('${ROW} [data-wfc-step="nick"] [data-wfc-nick]')`);
r.A6_인증번호_8자리_429 = rate6 === '잠시 뒤 다시 해 주세요.' && !!kept6 && !!in6;
if (!r.A6_인증번호_8자리_429) console.log('A6', { rate6, kept6, in6, err: await errOf(ROW) });
await click('[data-settings-close]'); await until(`!document.querySelector('[data-settings]')`);
await api('POST', '/api/wf-community/logout', { as: ME });

ws.close();
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
