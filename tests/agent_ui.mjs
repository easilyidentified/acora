// agent 화면 시험 (CDP, headless Edge): 왼쪽 New 메뉴 · 새 agent · 이름 바로 고치기 · 사진 올리기 · 작업 폴더 칸 · agent profile 창
// 실서버(4200)에 쓰지 말 것. tests/run.mjs가 띄운 시험 서버 + 시험 창에서 실행
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/agent] node tests/agent_ui.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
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
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const type = (sel, text) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const key = (sel, k) => ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true })), true`);
// 숨은 파일 칸에 파일 넣기 (CDP DOM.setFileInputFiles → change 이벤트)
const setFiles = async (sel, files) => {
  const doc = await call('DOM.getDocument', { depth: 0 });
  const q = await call('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: sel });
  if (!q.result?.nodeId) return false;
  await call('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files });
  return true;
};
// 16×16 그림 (위아래 두 색) — 사진 올리기 시험용
const png = (() => {
  const crc = (b) => { const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(b) >>> 0); return c; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([len, td, crc(td)]); };
  const W = 16, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: W }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: W }, () => (y < 8 ? [94, 106, 210] : [240, 180, 80])).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
})();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-agent-ui-files-'));
const PNG = path.join(TMP, 'face.png'); fs.writeFileSync(PNG, png);
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 1. 왼쪽: 위 줄에 종만(+ 없음) / 큰 'New' 버튼 / 섹션별 '+' 없음 / Workflow·보드 섹션 없음 / New 메뉴 2개
await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('.aw-side .aw-newbtn')`);
const side = await ev(`(() => ({
  bell: !!document.querySelector('[data-side-head] [data-nav="back"]') && !document.querySelector('[data-side-head] .aw-wf-bell'), // 11-27: 종 자리 = 뒤로·앞로 · 12-01 맨 위 줄 = App.jsx 하나
  wsPlus: document.querySelectorAll('[data-side-head] .aw-plus:not(.aw-wf-bell)').length,
  newbtn: (document.querySelector('.aw-side .aw-newbtn')?.textContent || '').trim(),
  capPlus: document.querySelectorAll('.aw-nav .aw-cap button, .aw-nav section > button').length,
  caps: [...document.querySelectorAll('.aw-nav .aw-cap')].map((e) => e.textContent.trim()),
}))()`);
await click('.aw-side .aw-newbtn');
const menu = await until(`(() => { const m = document.querySelector('.aw-new-menu'); return m && [...m.querySelectorAll('[data-new]')].map((b) => b.dataset.new + ':' + b.textContent.trim()); })()`);
await shot('1_sidebar_plus_menu.png');
r.왼쪽_구성 = side.bell && side.newbtn === 'New' && side.wsPlus === 0 && side.capPlus === 0 && !side.caps.some((c) => /workflow/i.test(c)) && side.caps.includes('agent') && !side.caps.includes('보드')
  && JSON.stringify(menu) === JSON.stringify(['conv:대화', 'agent:agent']);
if (!r.왼쪽_구성) console.log({ side, menu });

// 2. New → agent → '새agent…' 이름으로 바로 생기고 그 agent 페이지 탭이 열림
const before = new Set(((await api('GET', '/api/org?as=%40나')).agents || []).map((a) => a.id));
await click('[data-new="agent"]');
const aTab = await until(`(() => { const t = document.querySelector('.aw-tab.on')?.dataset.tab; return t && t.startsWith('project:') && document.querySelector('[data-pane="' + t + '"] .ag-head') && t.slice(8); })()`);
const made = ((await api('GET', '/api/org?as=%40나')).agents || []).find((a) => a.id === aTab);
const pane = `[data-pane="project:${aTab}"]`;
r.새agent = !!made && !before.has(aTab) && /^새agent\d*$/.test(made.name) && made.owner === '@나'
  && (await until(`(document.querySelector('${pane} .ag-inl.ag-name')?.textContent || '') === ${JSON.stringify(made?.name || '')}`))
  && !!(await until(`!!document.querySelector('.aw-side [data-project="${aTab}"]')`));
if (!r.새agent) console.log({ aTab, made });

// 2b. 빈 agent 페이지: 숫자·'없음' 줄 없음, 아티팩트 칸 '주소로 추가' 버튼, 꺼진 '시작'도 글자가 읽힘(대비 4.5 이상)
const contrast = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0;
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number); const bgOf = (x) => { for (; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length && (c[3] === undefined || c[3] > 0)) return c; } return [0, 0, 0]; };
  const L = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = L(rgb(getComputedStyle(e).color)), b = L(bgOf(e)); return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2); })()`;
const empty = await ev(`(() => { const p = document.querySelector('${pane}'); return { n: p.querySelectorAll('.ag-cap .n').length, none: [...p.querySelectorAll('div')].some((x) => x.children.length === 0 && x.textContent.trim() === '없음'),
  add: p.querySelector('[data-box="artifact"] .ag-adddash')?.title || '' }; })()`);
const cStart = await ev(contrast(`${pane} .pp-new textarea`)); // 새 대화 = 시작 입력칸 (S1)
r.빈페이지_간결 = empty.n === 0 && !empty.none && empty.add === '주소로 추가' && cStart >= 4.5;
if (!r.빈페이지_간결) console.log({ empty, cStart });

// 2c. 두 번 눌러도 하나만: New → agent (옛 보드 칸 '+'는 11-28 제거)
const cntA = async () => ((await api('GET', '/api/org?as=%40나')).agents || []).filter((a) => a.owner === '@나').length;
const dbl = async (k) => { await click('.aw-side .aw-newbtn'); await until(`!!document.querySelector('[data-new="${k}"]')`); await ev(`(() => { const b = document.querySelector('[data-new="${k}"]'); b.click(); b.click(); return true; })()`); await sleep(1500); };
const a0 = await cntA(); await dbl('agent'); const a1 = await cntA();
r.두번눌러도_하나 = a1 === a0 + 1;
if (!r.두번눌러도_하나) console.log({ a0, a1 });
await click(`.aw-side [data-project="${aTab}"]`); await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'project:${aTab}'`);

// 3. 이름 바로 고치기: 눌러서 입력 → Enter → 머리·왼쪽 줄 바뀜. 남이 쓰는 이름 → 빨간 한 줄, 서버 이름 그대로
const nm = '기획봇' + Date.now().toString(36).slice(-4);
const rename = async (v) => { await click(`${pane} .ag-inl.ag-name`); await until(`!!document.querySelector('${pane} input.ag-inl-in.ag-name')`); await type(`${pane} input.ag-inl-in.ag-name`, v); await key(`${pane} input.ag-inl-in.ag-name`, 'Enter'); };
await rename(nm);
const renamed = await until(`(document.querySelector('${pane} .ag-inl.ag-name')?.textContent || '') === '${nm}' && (document.querySelector('.aw-side [data-project="${aTab}"]')?.textContent || '').includes('${nm}')`);
const other = (await api('POST', '/api/agents', { as: '@나', name: '겹침' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
await rename(other.name);
const err = await until(`(() => { const e = document.querySelector('${pane} .ag-err'); if (!e) return null; const c = getComputedStyle(e).color.match(/\\d+/g).map(Number); return { t: e.textContent, red: c[0] > 150 && c[0] > c[1] + 40 }; })()`);
await shot('4_inline_rename_error.png');
await key(`${pane} input.ag-inl-in.ag-name`, 'Escape');
const kept = ((await api('GET', '/api/org?as=%40나')).agents || []).find((a) => a.id === aTab)?.name;
r.이름고치기 = !!renamed && kept === nm && !!err && err.red && /이미/.test(err.t) && (await until(`(document.querySelector('${pane} .ag-inl.ag-name')?.textContent || '') === '${nm}'`));
if (!r.이름고치기) console.log({ renamed, err, kept });

// 설명도 넣어 둠 (스크린샷용)
await click(`${pane} .ag-inl.ag-desc`); await until(`!!document.querySelector('${pane} input.ag-inl-in.ag-desc')`);
await type(`${pane} input.ag-inl-in.ag-desc`, '주간 기획·보고서 담당'); await key(`${pane} input.ag-inl-in.ag-desc`, 'Enter');
await until(`(document.querySelector('${pane} .ag-inl.ag-desc')?.textContent || '').includes('주간 기획')`);

// 4. 사진 올리기: 숨은 파일 칸 → 머리·왼쪽 줄에 사진
const setOk = await setFiles(`${pane} .ag-av input[type=file]`, [PNG]);
const pic = await until(`(() => { const h = document.querySelector('${pane} .ag-av img'), s = document.querySelector('.aw-side [data-project="${aTab}"] img.aw-agav');
  return h && s && h.complete && h.naturalWidth === 16 && s.naturalWidth === 16 && h.src.includes('/api/agents/${aTab}/avatar') && { h: h.src, s: s.src }; })()`, 10000);
r.사진올리기 = setOk && !!pic;
if (!r.사진올리기) console.log({ setOk, pic });

// (옛 연결도 Automation 줄 목록·켜기 시험은 11-28 제거. 새 Automation 칸은 project_ui 9)
// 4b. 작업 폴더 칸 (12-02 F7, 자세한 시험 = workfolder_ui): 머리 '작업 폴더' · 작업 폴더에 둔 파일이 줄로 보임 · 옛 자료 칸 없음
const wbox = `${pane} [data-box="work"]`;
const work = await api('GET', `/api/agents/${aTab}/work?as=%40나`);
if (work.root?.abs) fs.writeFileSync(path.join(work.root.abs, '자료메모.txt'), '분기 목표: 매출 20% 성장');
await ev(`window.dispatchEvent(new Event('focus')), true`); // 칸은 창 초점·AI 일 끝남에 다시 읽음
const wrow = await until(`(() => { const b = document.querySelector('${wbox}'); const e = b?.querySelector('[data-wf-row="자료메모.txt"]'); return e && { title: [...b.querySelector('.ag-cap').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(), root: b.querySelector('[data-wf-root]')?.textContent.trim(), size: e.querySelector('.wf-dim')?.textContent }; })()`, 8000);
await shot('2b_agent_work.png');
r.작업폴더칸 = !!work.root && work.root.custom === false && wrow?.title === '작업 폴더' && wrow.root === work.root.name && /B$/.test(wrow.size)
  && !(await ev(`!!document.querySelector('${pane} [data-box="files"], ${pane} [data-files-count]')`));
if (!r.작업폴더칸) console.log({ work, wrow });

await sleep(400);
await shot('2_agent_page_owner.png');

// 5. agent profile 창: 열림 · 탭 바꾸기 · 지침 저장 · 저장 안 한 고침 닫기 막기 · '자료' 탭 없음 (12-01 G4: agent 화면 파일 칸으로)
// v18 메모리 폴더 (목차 + 주제 파일)를 먼저 넣어 둠 → 프로필 메모리 칸
await api('PUT', `/api/projects/${aTab}/memory/MEMORY.md`, { as: '@나', text: '# 목차\n- [고객](고객.md) — 고객 3곳' });
await api('PUT', `/api/projects/${aTab}/memory/${encodeURIComponent('고객.md')}`, { as: '@나', text: '고객 셋 MEMX' });
await click(`${pane} .ag-prof`);
const opened = !!(await until(`!!document.querySelector('.ap[role=dialog] [data-ap-tab="instructions"][aria-selected="true"] ') && !!document.querySelector('.ap .ap-ta')`));
await click('.ap [data-ap-tab="memory"]');
const tabMem = !!(await until(`document.querySelector('.ap [data-ap-tab="memory"]')?.getAttribute('aria-selected') === 'true' && !document.querySelector('.ap .ap-ta[aria-label="지침"]')`));
// 5b v18 메모리 칸: 파일 줄(MEMORY.md 맨 앞) · 고르면 그 파일 · [고치기] = 그 파일만 · 60KB 글도 저장 (상한 없음)
const memRow = !!(await until(`[...document.querySelectorAll('.ap [data-mem-file]')].map((e) => e.dataset.memFile).join() === 'MEMORY.md,고객.md' && !!document.querySelector('.ap [data-mem-view="MEMORY.md"]')?.textContent.includes('목차')`));
await click('.ap [data-mem-file="고객.md"]');
const memPick = !!(await until(`!!document.querySelector('.ap [data-mem-view="고객.md"]')?.textContent.includes('MEMX')`));
await shot('3b_profile_memory.png');
await click('.ap [data-mem-edit]');
await until(`!!document.querySelector('.ap .ap-ta[aria-label="고객.md"]')`);
const bigMem = '고객 셋 MEMX\n' +'x'.repeat(60 * 1024);
await ev(`(() => { const e = document.querySelector('.ap .ap-ta[aria-label="고객.md"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, ${JSON.stringify(bigMem)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
await click('.ap .ap-acts .aw-btn.pri');
const memSaved = !!(await until(`!!document.querySelector('.ap .ap-ok') && !document.querySelector('.ap .ap-ta[aria-label="고객.md"]')`)) && (await api('GET', `/api/projects/${aTab}/memory/${encodeURIComponent('고객.md')}?as=%40나`)).text === bigMem;
r.프로필_메모리_파일칸 = memRow && memPick && memSaved;
if (!r.프로필_메모리_파일칸) console.log({ memRow, memPick, memSaved, files: await ev(`[...document.querySelectorAll('.ap [data-mem-file]')].map((e) => e.dataset.memFile).join()`), err: await ev(`document.querySelector('.ap .ap-err-line, .ap .ap-err')?.textContent || ''`) });
await click('.ap [data-ap-tab="instructions"]');
await until(`!!document.querySelector('.ap .ap-ta[aria-label="지침"]')`);
await type('.ap .ap-ta[aria-label="지침"]', '보고서는 표 하나로 요약');
await click('.ap [data-ap-close]');
const guard = !!(await until(`!!document.querySelector('.ap .ap-warn')`)) && (await ev(`!!document.querySelector('.ap[role=dialog]')`));
await shot('3_profile_instructions.png');
await click('.ap .ap-acts .aw-btn.pri');
const saved = !!(await until(`!!document.querySelector('.ap .ap-ok')`)) && (await api('GET', `/api/projects/${aTab}?as=%40나`)).project?.instructions === '보고서는 표 하나로 요약';
r.프로필_열기_탭 = opened && tabMem;
r.프로필_지침저장_닫기막기 = guard && saved;
if (!r.프로필_지침저장_닫기막기) console.log({ guard, saved });
const apTabs = await ev(`[...document.querySelectorAll('.ap [data-ap-tab]')].map((e) => e.dataset.apTab + ':' + e.textContent.trim())`);
r.프로필_자료탭없음 = apTabs.length === 4 && !apTabs.some((t) => t.startsWith('files:') || t.includes('자료')) && !(await ev(`!!document.querySelector('.ap input[type=file]')`));
if (!r.프로필_자료탭없음) console.log({ apTabs });
// P4 Mode·모델 탭: 기본 모델 (앱 기본값 따름 → Claude Code · Sonnet) = agent.ai
await ev(`localStorage.setItem('acora.test', '1'), localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}), true`); // 사람 전용 API (화면 비밀값 머리)
await click('.ap [data-ap-tab="mode"]');
await until(`!!document.querySelector('.ap [data-ai-pick] [data-ai-engine]')`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-engines', { detail: [{ id: 'claude', label: 'Claude Code', installed: true, models: [{ id: 'default', label: 'Default', desc: '', efforts: [] }, { id: 'sonnet', label: 'Sonnet 5.5', desc: '', efforts: ['low', 'high'] }] }] })), true`);
await until(`!!document.querySelector('.ap [data-ai-engine] option[value="claude"]')`);
const pickSel = (sel, v) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const follow0 = await ev(`(() => { const e = document.querySelector('.ap [data-ai-engine]'); return e.value === '' && !document.querySelector('.ap [data-ai-model]'); })()`);
await pickSel('.ap [data-ai-engine]', 'claude');
await until(`!!document.querySelector('.ap [data-ai-model]')`);
await pickSel('.ap [data-ai-model]', 'sonnet');
const ai5 = await (async () => { for (let i = 0; i < 25; i++) { const p = (await api('GET', `/api/projects/${aTab}?as=%40나`)).project; if (p?.ai?.model === 'sonnet') return p.ai; await sleep(200); } return null; })();
await shot('3c_profile_model.png');
await pickSel('.ap [data-ai-engine]', '');
const ai5b = await (async () => { for (let i = 0; i < 25; i++) { const p = (await api('GET', `/api/projects/${aTab}?as=%40나`)).project; if (p && !p.ai) return true; await sleep(200); } return false; })();
r.프로필_기본모델 = follow0 && ai5?.engine === 'claude' && ai5b;
if (!r.프로필_기본모델) console.log({ follow0, ai5, ai5b, err: await ev(`document.querySelector('.ap .ap-err-line')?.textContent || ''`) });
await click('.ap [data-ap-close]');
r.프로필_닫기 = !!(await until(`!document.querySelector('.ap[role=dialog]')`));

// 6. 멤버 보기: 공유받은 agent는 아티팩트만
await api('PUT', `/api/projects/${aTab}/share`, { as: '@나', members: ['@동료'] });
await api('POST', `/api/projects/${aTab}/dashboards`, { as: '@나', kind: 'html', title: '주간 매출', html: '<p>매출</p>' });
await go(`${BASE}/?mode=agent&as=@동료`);
await until(`!!document.querySelector('.aw-side [data-project="${aTab}"]')`);
await click(`.aw-side [data-project="${aTab}"]`);
const mv = await until(`(() => { const p = document.querySelector('${pane}'); return p && p.querySelector('.pp-member .pp-dashrow') && { rows: p.querySelectorAll('.pp-dashrow').length,
  extra: !!p.querySelector('.pp-new, .ag-grid, .ag-autos, .ag-prof, .ag-inl, input[type=file], .ag-adddash') }; })()`);
await sleep(300);
await shot('5_member_view.png');
r.멤버_아티팩트만 = !!mv && mv.rows === 1 && !mv.extra;
if (!r.멤버_아티팩트만) console.log({ mv });

ws.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(r);
const ok = Object.values(r).every(Boolean);
console.log(`${Object.values(r).filter(Boolean).length}/${Object.keys(r).length}`, ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
