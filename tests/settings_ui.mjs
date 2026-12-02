// 설정 창 시험 (v3 S1~S5, docs/specs/next-build-v3.md 9·10절, CDP headless Edge). tests/run.mjs가 띄운 시험 서버 + 시험 창
// W1 창: 왼쪽 아래 상자 → 앱 위에 뜨는 창(바탕 어둡게) · 범주 7개(표 순서) · 검색 없음 · Esc·×·바탕 누름으로 닫힘 · 뒤 탭은 그대로 보임
// W2 범주: 줄마다 '이름 | 값' · 툴팁은 이름에만 · 'AI 엔진'에 앱 AI 줄 없음 · 정보 = 버전(/api/app/info)·[새 버전 확인] 한 줄·GitHub·문제 보고·AGPL-3.0 · 계정 = [로그인] → 이메일 칸
// W3 슬라이더 (--m은 저장값 = html 인라인 값을 봄: 시험은 OS 움직임 줄이기라 계산값은 0): 모서리·간격·글자 크기·움직임 정도 → 토큰(--r-*, --msg-gap, --msg-scale, --m) · 미리보기 글자 크기 · 고르기 손잡이가 고른 칸 위
// W4 테마 '시스템': OS 밝음 → 밝게 · OS 어두움으로 바뀌면 다시 어둡게 (저장값 system 그대로) · 강조색 대비도 다시 계산(밝은 바탕에서 안 보이는 색 = 적용 안 함 + 오류 한 줄)
// W5 원하는 색: 상자 → 코드 입력 → 토큰·저장 · Esc = 상자만 닫힘 · 최근에 들어감 · 바탕과 대비 모자란 색 = 적용 안 함 + 오류 한 줄
// W6 옛 저장값: blue·l·tight·round → 별칭 표로 azure·1.12·0.8·14 (토큰·설정 화면)
// W7 (12-02 R9) AI 엔진 Claude in Chrome 스위치 = Claude 엔진이 있을 때만 · 켜기·끄기 = 앱 AI 설정 engineOpts · 모르는 칸 400
//   실행: node tests/run.mjs settings_ui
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
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const key = (k) => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true })), true`); // document → window 순 (색 상자가 먼저 받음)
const setVal = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(String(v))}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const tok = (k) => ev(`getComputedStyle(document.documentElement).getPropertyValue('${k}').trim()`);
const osTheme = (v) => call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const shot = async (name) => { if (!process.env.SHOTS) return; const fs = await import('node:fs'); fs.mkdirSync(process.env.SHOTS, { recursive: true }); const x = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${process.env.SHOTS}/${name}`, Buffer.from(x.result.data, 'base64')); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
await osTheme('dark');
const fresh = async (extra = '') => {
  await go(`${BASE}/?mode=agent`);
  await ev(`localStorage.clear(); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); ${extra} true`);
  await go(`${BASE}/?mode=agent`);
  await until(`!!document.querySelector('.aw-side-foot .aw-me')`);
};
const open = async (cat) => { if (!(await ev(`!!document.querySelector('[data-settings]')`))) await click('.aw-side-foot .aw-me'); await until(`!!document.querySelector('[data-set-cat="${cat}"]')`); await click(`[data-set-cat="${cat}"]`); return until(`document.querySelector('[data-set-pane]')?.dataset.setPane === '${cat}'`); };
const isOpen = () => ev(`!!document.querySelector('[data-settings]')`);

// W1
await fresh();
await click('.aw-side-foot .aw-me');
const w1 = await until(`(() => { const d = document.querySelector('[data-settings]'); if (!d) return null; const back = d.parentElement;
  return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), fixed: getComputedStyle(back).position, scrim: getComputedStyle(back).backgroundColor, cats: [...d.querySelectorAll('[data-set-cat]')].map((b) => b.dataset.setCat + ':' + b.textContent).join(),
    search: !!d.querySelector('input[type=search], [role=search]'), icons: [...d.querySelectorAll('[data-set-cat]')].every((b) => !!b.querySelector('svg')),
    radius: getComputedStyle(d).borderRadius }; })()`);
await key('Escape'); const esc = await until(`!document.querySelector('[data-settings]')`);
await click('.aw-side-foot .aw-me'); await until(`!!document.querySelector('[data-settings]')`);
await click('[data-settings-close]'); const xClose = await until(`!document.querySelector('[data-settings]')`);
await click('.aw-side-foot .aw-me'); await until(`!!document.querySelector('[data-settings]')`);
await ev(`(() => { const b = document.querySelector('[data-settings]').parentElement; b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()`);
const scrimClose = await until(`!document.querySelector('[data-settings]')`);
r.W1_창 = w1?.role === 'dialog' && w1.modal === 'true' && w1.fixed === 'fixed' && w1.scrim !== 'rgba(0, 0, 0, 0)' && w1.cats === 'acct:계정,look:화면,ai:AI 엔진,wf:workflow,bell:알림,data:데이터,info:정보'
  && !w1.search && w1.icons && w1.radius === '12px' && !!esc && !!xClose && !!scrimClose;
if (!r.W1_창) console.log({ w1, esc, xClose, scrimClose });

// W2
await open('ai');
const w2a = await until(`(() => { const p = document.querySelector('[data-set-pane="ai"]'); const rows = [...p.querySelectorAll('.st-row')]; return rows.length && { labels: rows.map((x) => x.querySelector('.st-k').textContent).join(), app: !!p.querySelector('[data-ai-settings="app"]'), model: !!p.querySelector('[data-ai-settings="default"] [data-ai-engine]'),
  tips: rows.every((x) => !x.querySelector('.st-v').title), small: p.querySelectorAll('.aw-muted, small').length }; })()`);
// W2l 한도 제한이 풀렸을 때 (v5 S3): 기본 = 자동 시작 · 멈춤 고르면 저장 · 되돌림
const limG = async () => (await (await fetch(BASE + '/api/settings/ai')).json()).limitResume;
const l0 = await until(`document.querySelector('[data-limit-pick][aria-checked="true"]')?.dataset.limitPick`);
await click('[data-limit-pick="stop"]');
let l1 = null; for (let i = 0; i < 30 && l1 !== 'stop'; i++) { l1 = await limG(); await sleep(200); }
const l1ui = await until(`document.querySelector('[data-limit-pick][aria-checked="true"]')?.dataset.limitPick === 'stop'`);
await click('[data-limit-pick="auto"]');
let l2 = null; for (let i = 0; i < 30 && l2 !== 'auto'; i++) { l2 = await limG(); await sleep(200); }
r.W2l_한도_풀렸을때_전체값 = l0 === 'auto' && l1 === 'stop' && !!l1ui && l2 === 'auto';
if (!r.W2l_한도_풀렸을때_전체값) console.log({ l0, l1, l1ui, l2 });
await open('info');
const w2i = await until(`(() => { const p = document.querySelector('[data-set-pane="info"]'); const v = p.querySelector('[data-app-version]')?.textContent; return v && { v, gh: p.querySelector('[data-link-github]')?.href, is: p.querySelector('[data-link-issues]')?.href, lic: p.querySelector('[data-license]')?.textContent, tgt: p.querySelector('[data-link-github]')?.target }; })()`);
const pkg = (await (await fetch(BASE + '/api/app/update')).json()).current;
await click('[data-update-check]');
const upd = await until(`(() => { const p = document.querySelector('[data-set-pane="info"]'); const e = p.querySelector('[data-update-err], [data-update-none], [data-update-get]'); return e && { hook: Object.keys(e.dataset)[0], text: e.textContent }; })()`);
await shot('settings_3_info.png');
await open('acct');
if (await until(`!!document.querySelector('[data-community-logout]')`, 3000)) await click('[data-community-logout]'); // 앞 시험(wf_ui)이 로그인해 두었으면 로그아웃부터 (로그아웃 줄도 함께 확인)
const acct0 = await until(`(() => { const v = document.querySelector('[data-set-row="community"] .st-v'); return v && !v.textContent.includes('확인 중') && !v.querySelector('[data-community-logout]') && { text: v.textContent, tip: document.querySelector('[data-set-row="community"] .st-k').title }; })()`, 12000);
await click('[data-community-login]');
const acct = await until(`!!document.querySelector('[data-set-row="community"] [data-wfc-email]')`);
r.W2_범주 = w2a?.labels === '기본 Mode,기본 모델,한도 제한이 풀렸을 때' && !w2a.app && w2a.model && w2a.tips && w2a.small === 0
  && w2i?.v === pkg && w2i.gh === 'https://github.com/easilyidentified/acora' && w2i.is === 'https://github.com/easilyidentified/acora/issues' && w2i.lic === 'AGPL-3.0' && w2i.tgt === '_blank'
  && upd?.hook === 'updateErr' && upd.text === '확인하지 못했어요' /* 시험 서버는 ACORA_RELEASES_REPO 빈 값 */ && acct0?.text === '로그인 안 됨로그인' && acct0.tip === 'workflow를 올리고 받을 때만' && !!acct;
if (!r.W2_범주) console.log({ w2a, w2i, pkg, upd, acct0, acct });

// W3
await open('look');
await setVal('[data-theme-slider="radius"]', 12); await setVal('[data-theme-slider="density"]', 1.2); await setVal('[data-theme-slider="size"]', 1.2); await setVal('[data-theme-slider="motion"]', 0.5);
const w3 = await ev(`(() => { const s = getComputedStyle(document.documentElement), p = document.querySelector('[data-theme-preview]'), val = (k) => document.querySelector('[data-theme-slider="' + k + '"]').nextElementSibling.textContent;
  return { ctl: s.getPropertyValue('--r-ctl').trim(), md: s.getPropertyValue('--r-md').trim(), card: s.getPropertyValue('--r-card').trim(), gap: s.getPropertyValue('--msg-gap').trim(), gu: s.getPropertyValue('--gu-gap').trim(), scale: s.getPropertyValue('--msg-scale').trim(), m: document.documentElement.style.getPropertyValue('--m').trim(),
    prevFont: getComputedStyle(p).fontSize, prevRadius: getComputedStyle(p).borderRadius, vals: ['size', 'density', 'radius', 'motion'].map(val).join(), fill: document.querySelector('[data-theme-slider="radius"]').style.getPropertyValue('--p'),
    saved: JSON.parse(localStorage.getItem('acora.themePrefs')) }; })()`);
await shot('settings_1_look.png');
const thumb = await ev(`(() => { const g = document.querySelector('[data-set-row="viz"] .st-seg'), t = g.querySelector('.st-thumb'), b = g.querySelector('button.on'); return !!t && Math.abs(t.offsetLeft - b.offsetLeft) < 1 && Math.abs(t.offsetWidth - b.offsetWidth) < 1; })()`);
r.W3_슬라이더 = w3.ctl === '9px' && w3.md === '12px' && w3.card === '18px' && w3.gap === '34px' && w3.gu === '14px' && w3.scale === '1.2' && w3.m === '0.5' && w3.prevFont === '16.8px' && w3.prevRadius === '12px'
  && w3.vals === '16.8px,1.20×,12px,0.50' && w3.fill === '75%' && w3.saved?.radius === 12 && w3.saved.motion === 0.5 && thumb;
if (!r.W3_슬라이더) console.log({ w3, thumb });

// W4
const YEL = '#ffd84d'; // 어두운 바탕에선 보이고 밝은 바탕에선 3:1 미만
await click('[data-theme-pick="system"]');
await osTheme('light');
const w4a = await until(`document.documentElement.dataset.theme === 'light' && { saved: localStorage.getItem('acora.theme'), on: document.querySelector('[data-theme-pick="system"]').getAttribute('aria-checked') }`);
await osTheme('dark');
const w4b = await until(`!document.documentElement.dataset.theme && localStorage.getItem('acora.theme')`);
await click('[data-accent-custom]'); await until(`!!document.querySelector('[data-color-pop]')`);
await setVal('[data-cp-hex]', YEL);
const yDark = await until(`(() => { const a = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); return a === '${YEL}' && !document.querySelector('[data-accent-err]') && a; })()`);
await osTheme('light');
const yLight = await until(`(() => { const a = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); const e = document.querySelector('[data-accent-err]'); return a !== '${YEL}' && !!e && { a, err: e.textContent, lines: e.getClientRects().length, azure: document.querySelector('[data-accent="azure"]').disabled }; })()`);
await osTheme('dark');
const yBack = await until(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '${YEL}' && !document.querySelector('[data-accent-err]')`);
r.W4_시스템테마 = w4a?.saved === 'system' && w4a.on === 'true' && w4b === 'system' && yDark === YEL && yLight?.err === '이 바탕에서 잘 안 보여 적용하지 않았어요' && yLight.lines === 1 && yLight.azure === false && !!yBack;
if (!r.W4_시스템테마) console.log({ w4a, w4b, yDark, yLight, yBack });

// W5 (상자가 열린 채로 이어서)
await setVal('[data-cp-hex]', '#ff8800');
await sleep(300); await shot('settings_2_color.png');
const c1 = await until(`(() => { const s = getComputedStyle(document.documentElement); return s.getPropertyValue('--accent').trim() === '#ff8800' && { on: s.getPropertyValue('--on-accent').trim(), saved: JSON.parse(localStorage.getItem('acora.themePrefs')).accent, hex: document.querySelector('[data-accent-hex]').textContent, custom: document.querySelector('[data-accent-custom]').classList.contains('on') }; })()`);
await key('Escape');
const c2 = await until(`!document.querySelector('[data-color-pop]') && !!document.querySelector('[data-settings]') && JSON.parse(localStorage.getItem('acora.themePrefs')).recent`);
await click('[data-accent-custom]'); await until(`!!document.querySelector('[data-color-pop]')`);
const rec = await ev(`[...document.querySelectorAll('[data-cp-recent]')].map((b) => b.dataset.cpRecent).join()`);
await setVal('[data-cp-hex]', '#202024');
const dim = await until(`(() => { const e = document.querySelector('[data-accent-err]'); return e && getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#e4e4e7' && e.textContent; })()`);
await key('Escape');
await click('[data-accent="silver"]');
const silver = await until(`getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#e4e4e7' && !document.querySelector('[data-accent-err]') && JSON.parse(localStorage.getItem('acora.themePrefs')).accent`);
r.W5_원하는색 = c1?.saved === '#ff8800' && c1.hex === '#FF8800' && c1.custom && !!c1.on && Array.isArray(c2) && c2[0] === '#ff8800' && rec.split(',')[0] === '#ff8800' && dim === '이 바탕에서 잘 안 보여 적용하지 않았어요' && silver === 'silver';
if (!r.W5_원하는색) console.log({ c1, c2, rec, dim, silver });
await key('Escape'); await until(`!document.querySelector('[data-settings]')`);

// W6 옛 저장값 (11-25 판 이름) → 별칭 표
await fresh(`localStorage.setItem('acora.themePrefs', JSON.stringify({ accent: 'blue', size: 'l', density: 'tight', radius: 'round' }));`);
const w6 = await ev(`(() => { const s = getComputedStyle(document.documentElement); return { accent: s.getPropertyValue('--accent').trim(), scale: s.getPropertyValue('--msg-scale').trim(), gap: s.getPropertyValue('--msg-gap').trim(), card: s.getPropertyValue('--r-card').trim(), m: document.documentElement.style.getPropertyValue('--m').trim() }; })()`);
await open('look');
const w6b = await ev(`({ on: document.querySelector('[data-accent][aria-checked="true"]')?.dataset.accent, r: document.querySelector('[data-theme-slider="radius"]').value, d: document.querySelector('[data-theme-slider="density"]').value, sz: document.querySelector('[data-theme-slider="size"]').value, th: document.querySelector('[data-theme-pick][aria-checked="true"]')?.dataset.themePick })`);
r.W6_옛값 = w6.accent === '#5b8def' && w6.scale === '1.12' && w6.gap === '22px' && w6.card === '21px' && w6.m === '1' && w6b.on === 'azure' && w6b.r === '14' && w6b.d === '0.8' && w6b.sz === '1.12' && w6b.th === 'dark';
if (!r.W6_옛값) console.log({ w6, w6b });

await ev(`localStorage.removeItem('acora.themePrefs'); localStorage.removeItem('acora.theme'); true`);
await go(`${BASE}/?mode=agent`);
await open('ai'); await sleep(500); await shot('settings_4_ai.png');

// W7 (12-02 R9) 'AI 엔진' Claude in Chrome 스위치: Claude 엔진이 있을 때만 (설치 안 됨·Codex만 = 줄 없음) · 켜면 앱 AI 설정 engineOpts에 저장 · 끄면 지움 · 모르는 칸 = 400
const engs = (list) => ev(`window.dispatchEvent(new CustomEvent('acora:test-engines', { detail: ${JSON.stringify(list)} })), true`);
const CL = { id: 'claude', label: 'Claude Code', models: [], options: [{ key: 'chrome', label: 'Claude in Chrome' }] }, CX = { id: 'codex', label: 'Codex', installed: true, models: [], options: [] };
const chromeRow = () => ev(`(() => { const r = document.querySelector('[data-set-pane="ai"] [data-set-row="opt-claude-chrome"]'); return r ? { k: r.querySelector('.st-k').textContent, tip: !!r.querySelector('.st-k').title, on: r.querySelector('[data-engine-opt-claude-chrome]').checked } : null; })()`);
const getOpts = async () => (await (await fetch(`${BASE}/api/settings/ai`)).json()).engineOpts || {};
await engs([{ ...CL, installed: false }, CX]); await sleep(300);
const w7none = await chromeRow();
await engs([CX]); await sleep(300);
const w7codex = await chromeRow();
await engs([{ ...CL, installed: true }, CX]);
const w7a = await until(`!!document.querySelector('[data-engine-opt-claude-chrome]')`) && await chromeRow();
await click('[data-engine-opt-claude-chrome]');
let w7on = null; for (let t = 0; t < 4000 && !w7on?.claude?.chrome; t += 200) { w7on = await getOpts(); await sleep(200); }
const w7b = await until(`document.querySelector('[data-engine-opt-claude-chrome]')?.checked === true`);
await shot('settings_5_chrome.png');
await click('[data-engine-opt-claude-chrome]');
let w7off = null; for (let t = 0; t < 4000; t += 200) { w7off = await getOpts(); if (!w7off.claude) break; await sleep(200); }
const bad7 = await (await fetch(`${BASE}/api/settings/ai`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: BASE, 'X-Acora-UI': process.env.UI_SECRET || '' }, body: JSON.stringify({ as: '@나', engineOpts: { claude: { nope: true } } }) })).json().catch(() => ({}));
r.W7_ClaudeInChrome_스위치 = w7none === null && w7codex === null && w7a?.k === 'Claude in Chrome' && w7a.tip && w7a.on === false && w7on?.claude?.chrome === true && !!w7b && !w7off?.claude && bad7.error === 'INVALID_ENGINE_OPTS';
if (!r.W7_ClaudeInChrome_스위치) console.log({ w7none, w7codex, w7a, w7on, w7b, w7off, bad7 });
const ok = Object.values(r).filter(Boolean).length, total = Object.keys(r).length;
console.log(r);
console.log(`\n${ok}/${total} 통과`);
ws.close();
process.exit(ok === total ? 0 : 1);
