// 작업 폴더 칸 시험 (12-02 F7~F10, docs/specs/workfolder-build-v1.md · src/slots/WorkFolder.jsx · FileViewer.jsx). CDP · headless Edge. 진짜 claude 없음
//   실행: node tests/run.mjs workfolder_ui   (dist 먼저: npx vite build)
// K1 머리 '작업 폴더' · 맨 앞 폴더 = 작업 폴더 이름 · 폴더 먼저·이름 순 · 점 파일 숨김
// K2 펼치기 (삼각형): 하위 줄이 들여쓰기로 · 두 단계
// K3 고르기: 클릭 · Ctrl 더하기 · Shift 범위(펼친 줄 포함, 보이는 순서) · Ctrl+A · 화살표
// K4 Ctrl+C → Ctrl+V = 같은 폴더에 '이름 복사본' (서버 ops) · 고른 줄 = 새 파일
// K5 끌어서 폴더 줄에 놓기 = 옮기기 (ops move)
// K6 보기 창 (v5 S7 가운데 팝업 · 바깥 누르기 닫기): 더블클릭·Enter·Space · md(대화 글 그리기) · 모르는 종류(카드) · ← → 같은 폴더 다음 파일 · n / N · 그림 · csv(표) · PDF(iframe) · Esc 닫기 · [대화에 첨부] → 입력칸 칩
// K7 크게 보기 (2×2 틀 공용): 다른 칸 숨김 · 날짜·종류 칸 · 오른쪽 요약 없음/파일/폴더/여러 개 · 되돌리기
// K8 ▾ 창: 다리 없으면 [기본 폴더로 되돌리기](꺼짐)만 · 다리 있으면 [다른 폴더 고르기…][기본 폴더로 되돌리기][폴더에서 보기]
// K9 폴더 바꾸기 = 폴더 창(가짜 pickFolder) → PATCH {folder} (같은 저장 길) · 시스템 폴더 = 서버 이유 한 줄
// K10 그 폴더를 지우면 '작업 폴더를 찾을 수 없어요' + 경로 + [다시 고르기][기본 폴더로] → 기본 폴더로
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { reduceMotionOn } from './reduce-motion.mjs';

const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const SHOTS = process.env.SHOTS || '';
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const H = { 'Content-Type': 'application/json', origin: BASE, 'x-acora-ui': process.env.UI_SECRET || '' };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: H, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ...j, status: r.status }; };
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)
const ME = '@나', Q = `as=${encodeURIComponent(ME)}`, r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });

// 준비: agent 하나 + 작업 폴더에 파일 (디스크에 바로 = 탐색기로 넣은 것과 같음)
const png = (() => { // 16×16 그림
  const crc = (b) => { const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(b) >>> 0); return c; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([len, td, crc(td)]); };
  const W = 16, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: W }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: W }, () => [94, 106, 210]).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
})();
const ag = (await api('POST', '/api/agents', { as: ME, name: '폴더봇' + Date.now().toString(36).slice(-4), role: '시험' })).agent;
const work = await api('GET', `/api/agents/${ag.id}/work?${Q}`);
const W = work.root?.abs;
if (!ag || !W) { console.log('준비 실패', { ag, work }); process.exit(1); }
fs.mkdirSync(path.join(W, '자료', '2026'), { recursive: true });
fs.writeFileSync(path.join(W, '자료', '2026', '그림.png'), png);
fs.writeFileSync(path.join(W, '자료', '2026', '표.csv'), '이름,값\n"서울, 중구",3\n부산,5\n');
fs.writeFileSync(path.join(W, '자료', '2026', '안내.pdf'), '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF');
fs.writeFileSync(path.join(W, '메모.md'), '# 제목\n\n- 하나\n- 둘\n');
fs.writeFileSync(path.join(W, '노트.txt'), '그냥 글');
fs.writeFileSync(path.join(W, '보고서.bin'), Buffer.from([1, 2, 3]));
fs.writeFileSync(path.join(W, '.숨김'), 'x');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-wf-ui-')), PICK = path.join(TMP, '고른폴더');
fs.mkdirSync(PICK); fs.writeFileSync(path.join(PICK, '바깥.txt'), '고른 폴더 파일');

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); localStorage.setItem('acora.uiSecret', ${JSON.stringify(process.env.UI_SECRET || '')}); true`);
await go(`${BASE}/?mode=agent`);
await until(`!!document.querySelector('[data-k~=aw-side] [data-project="${ag.id}"]')`);
await click(`[data-k~=aw-side] [data-project="${ag.id}"]`);
const pane = `[data-pane="project:${ag.id}"]`, box = `${pane} [data-box="work"]`, list = `${box} [data-k~=wf-list]`;
const row = (rel) => `${box} [data-wf-row="${rel}"]`;
const rows = () => ev(`[...document.querySelectorAll('${box} [data-wf-row]')].map((e) => e.dataset.wfRow)`);
const selected = () => ev(`[...document.querySelectorAll('${box} [data-wf-row][aria-selected="true"]')].map((e) => e.dataset.wfRow)`);
const down = (rel, mods = {}) => ev(`(() => { const e = document.querySelector(${JSON.stringify(row(rel))}); if (!e) return false; e.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, ${Object.entries(mods).map(([k, v]) => `${k}: ${v}`).join(', ')} })); return true; })()`);
const dbl = (rel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(row(rel))}); if (!e) return false; e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true; })()`);
const key = (sel, k, mods = {}) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, code: ${JSON.stringify(k === ' ' ? 'Space' : k)}, bubbles: true, cancelable: true, ${Object.entries(mods).map(([a, v]) => `${a}: ${v}`).join(', ')} })); return true; })()`);
const srvNames = async (rel = '') => ((await api('GET', `/api/agents/${ag.id}/work?${Q}&path=${encodeURIComponent(rel)}`)).items || []).map((x) => x.name);

// K1 머리 · 맨 앞 폴더 · 순서 · 점 파일 숨김
const k1 = await until(`(() => { const b = document.querySelector('${box}'); const rs = [...b.querySelectorAll('[data-wf-row]')].map((e) => e.dataset.wfRow); return rs.length === 4 && { title: [...b.querySelector('[data-k~=ag-cap]').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(), root: b.querySelector('[data-wf-root]')?.textContent.trim(), rs }; })()`, 10000);
r.K1_머리_작업폴더_순서_점파일숨김 = k1?.title === '작업 폴더' && k1.root === work.root.name && k1.rs.join('|') === '자료|노트.txt|메모.md|보고서.bin';
if (!r.K1_머리_작업폴더_순서_점파일숨김) console.log({ k1 });

// K2 펼치기 두 단계 (들여쓰기)
await click(`${row('자료')} [data-wf-tw]`);
await until(`!!document.querySelector(${JSON.stringify(row('자료/2026'))})`);
await click(`${row('자료/2026')} [data-wf-tw]`);
const k2 = await until(`(() => { const e = document.querySelector(${JSON.stringify(row('자료/2026/표.csv'))}); return e && { pad: parseInt(e.querySelector('[data-k~=wf-c1]').style.paddingLeft), open: document.querySelector(${JSON.stringify(row('자료'))}).getAttribute('aria-expanded') }; })()`);
const k2rows = await rows();
r.K2_펼치기_두단계 = k2?.pad === 36 && k2.open === 'true' && k2rows.join('|') === '자료|자료/2026|자료/2026/그림.png|자료/2026/안내.pdf|자료/2026/표.csv|노트.txt|메모.md|보고서.bin';
if (!r.K2_펼치기_두단계) console.log({ k2, k2rows });
await shot('wf_1_small_expanded.png');

// K3 고르기: 클릭 · Ctrl · Shift 범위(펼친 줄 포함) · Ctrl+A · 화살표
await down('노트.txt'); await down('보고서.bin', { ctrlKey: true });
const s1 = await selected();
await down('자료/2026'); await down('노트.txt', { shiftKey: true });
const s2 = await selected();
await key(list, 'a', { ctrlKey: true }); const s3 = (await selected()).length;
await down('메모.md'); await key(list, 'ArrowUp'); const s4 = await selected();
await key(list, 'ArrowDown', { shiftKey: true }); const s5 = await selected();
r.K3_고르기_클릭_Ctrl_Shift_CtrlA_화살표 = s1.join('|') === '노트.txt|보고서.bin' && s2.join('|') === '자료/2026|자료/2026/그림.png|자료/2026/안내.pdf|자료/2026/표.csv|노트.txt'
  && s3 === 8 && s4.join('|') === '노트.txt' && s5.join('|') === '노트.txt|메모.md';
if (!r.K3_고르기_클릭_Ctrl_Shift_CtrlA_화살표) console.log({ s1, s2, s3, s4, s5 });

// K4 Ctrl+C → Ctrl+V = '노트 복사본.txt' (같은 폴더) · 고른 줄 = 새 파일
await down('노트.txt'); await key(list, 'c', { ctrlKey: true }); await sleep(200); await key(list, 'v', { ctrlKey: true });
const k4 = await until(`document.querySelector(${JSON.stringify(row('노트 복사본.txt'))})?.getAttribute('aria-selected') === 'true'`);
const k4s = await srvNames();
r.K4_복사_붙여넣기_복사본 = !!k4 && k4s.includes('노트 복사본.txt') && k4s.includes('노트.txt') && fs.readFileSync(path.join(W, '노트 복사본.txt'), 'utf8') === '그냥 글';
if (!r.K4_복사_붙여넣기_복사본) console.log({ k4, k4s });

// K5 끌어서 폴더 줄에 놓기 = 옮기기
await ev(`(() => { const dt = new DataTransfer(), a = document.querySelector(${JSON.stringify(row('노트 복사본.txt'))}), b = document.querySelector(${JSON.stringify(row('자료'))});
  a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
  b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return true; })()`);
const k5 = await until(`!!document.querySelector(${JSON.stringify(row('자료/노트 복사본.txt'))}) && !document.querySelector(${JSON.stringify(row('노트 복사본.txt'))})`);
r.K5_끌어서_폴더로_옮기기 = !!k5 && (await srvNames('자료')).includes('노트 복사본.txt') && !(await srvNames()).includes('노트 복사본.txt');
if (!r.K5_끌어서_폴더로_옮기기) console.log({ k5, top: await srvNames(), sub: await srvNames('자료') });

// K6 보기 창: md · ← → · 카드 · 그림 · csv 표 · PDF · Esc · Enter · Space · [대화에 첨부]
const vinfo = () => ev(`(() => { const v = document.querySelector('[data-viewer]'); return v && { kind: v.dataset.viewer, name: v.querySelector('[data-k~=fv-t] b')?.textContent, pos: v.querySelector('[data-viewer-pos]')?.textContent,
  h1: v.querySelector('[data-k~=fv-md] h1')?.textContent, li: v.querySelectorAll('[data-k~=fv-md] li').length, img: v.querySelector('[data-k~=fv-img]')?.naturalWidth || 0, th: [...v.querySelectorAll('[data-k~=fv-sheet] th')].map((x) => x.textContent), td: [...v.querySelectorAll('[data-k~=fv-sheet] tbody tr')].map((tr) => [...tr.children].map((x) => x.textContent).join('/')),
  pdf: v.querySelector('iframe[data-k~=fv-pdf]')?.getAttribute('src') || '', card: !!v.querySelector('[data-viewer-card]'), prev: v.querySelector('[data-viewer-prev]').disabled, next: v.querySelector('[data-viewer-next]').disabled }; })()`);
await dbl('메모.md');
const v1 = await until(`document.querySelector('[data-viewer="md"] [data-k~=fv-md] h1') && true`) && await vinfo();
await shot('wf_2_viewer_md.png');
// v5 S7 팝업: 바탕(창 버튼 줄 아래부터) 위 가운데 창 · 열기 버튼은 아이콘만 · 바깥 누르기 = 닫기
const pop = await ev(`(() => { const b = document.querySelector('[data-viewer-back]'), v = b?.querySelector('[data-viewer]'); if (!v) return null; const r = v.getBoundingClientRect(), br = b.getBoundingClientRect();
  return { top: Math.round(br.top), inside: r.left > br.left && r.right < br.right && r.top > br.top && r.bottom < br.bottom, mid: Math.abs((r.left + r.right) / 2 - (br.left + br.right) / 2) < 2, openText: (v.querySelector('[data-viewer-open]')?.textContent || '').trim() }; })()`);
await ev(`(() => { const b = document.querySelector('[data-viewer-back]'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); return true; })()`);
const popClosed = await until(`!document.querySelector('[data-viewer]')`);
r.K6p_보기창_팝업_바깥_닫기 = pop?.top === 0 && pop.inside && pop.mid && pop.openText === '' && !!popClosed;
if (!r.K6p_보기창_팝업_바깥_닫기) console.log({ pop, popClosed });
await dbl('메모.md');
await until(`document.querySelector('[data-viewer="md"] [data-k~=fv-md] h1') && true`);
await key('[data-viewer]', 'ArrowRight');
const v2 = await until(`document.querySelector('[data-viewer="card"]') && true`) && await vinfo();
await key('[data-viewer]', 'ArrowLeft'); await key('[data-viewer]', 'ArrowLeft');
const v3 = await until(`document.querySelector('[data-viewer="text"] [data-k~=fv-pre]')?.textContent === '그냥 글'`) && await vinfo();
await key('[data-viewer]', 'Escape');
const closed = await until(`!document.querySelector('[data-viewer]')`);
await down('자료/2026/그림.png'); await key(list, 'Enter');
const v4 = await until(`(document.querySelector('[data-viewer="img"] [data-k~=fv-img]')?.naturalWidth || 0) === 16`) && await vinfo();
await key('[data-viewer]', 'ArrowRight');
const v5 = await until(`document.querySelector('[data-viewer="pdf"] iframe') && true`) && await vinfo();
await key('[data-viewer]', 'ArrowRight');
const v6 = await until(`document.querySelectorAll('[data-viewer="sheet"] [data-k~=fv-sheet] tbody tr').length === 2`) && await vinfo();
await shot('wf_3_viewer_csv.png');
await key('[data-viewer]', ' ');
const closed2 = await until(`!document.querySelector('[data-viewer]')`);
const selAfter = await selected();
await down('메모.md'); await key(list, ' ');
await until(`!!document.querySelector('[data-viewer="md"]')`);
await click('[data-viewer-attach]');
const chip = await until(`(document.querySelector('${pane} [data-k~=pp-new] [data-cmp-attach]')?.textContent || '').includes('메모.md')`);
await click('[data-viewer-close]');
await until(`!document.querySelector('[data-viewer]')`);
r.K6_보기창_종류별_좌우_닫기_첨부 = v1?.h1 === '제목' && v1.li === 2 && v1.pos === '2 / 3' && v1.name === '메모.md' && v2?.name === '보고서.bin' && v2.card && v2.next === true && v2.pos === '3 / 3'
  && v3?.name === '노트.txt' && v3.prev === true && !!closed && v4?.img === 16 && v5?.pdf.includes('/work/file') && v5.pdf.includes(encodeURIComponent('안내.pdf'))
  && v6?.th.join('|') === '이름|값' && v6.td.join('|') === '서울, 중구/3|부산/5' && v6.pos === '3 / 3' && !!closed2 && selAfter.join('|') === '자료/2026/표.csv' && !!chip;
if (!r.K6_보기창_종류별_좌우_닫기_첨부) console.log({ v1, v2, v3, closed, v4, v5, v6, closed2, selAfter, chip });

// K7 크게 보기: 2×2 틀 공용 버튼 · 다른 칸 숨김 · 날짜·종류 칸 · 오른쪽 요약 · 되돌리기
await click(`${box} [data-big-btn="work"]`);
const b1 = await until(`(() => { const g = document.querySelector('${pane} [data-k~=ag-grid]'); return g?.dataset.big === 'work' && { others: [...g.querySelectorAll(':scope > [data-k~=ag-box]:not([data-box="work"])')].every((x) => !x.offsetParent), lh: [...document.querySelectorAll('${box} [data-k~=wf-lh] span')].map((x) => x.textContent), side: document.querySelector('${box} [data-wf-side]')?.dataset.wfSide, back: !!document.querySelector('${box} [data-wf-back]'), title: (document.querySelector('${box} [data-k~=ag-cap]').textContent || '').includes('작업 폴더'), w: Math.round(document.querySelector('${box}').getBoundingClientRect().width), gw: Math.round(g.getBoundingClientRect().width) }; })()`);
await ev(`(() => { const l = document.querySelector('${list}'); l.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); return true; })()`); // 빈 곳 누름 = 고르기 풂
const b1n = await until(`document.querySelector('${box} [data-wf-side]')?.dataset.wfSide === 'none' && document.querySelector('${box} [data-k~=wf-side-empty]')?.textContent`);
await down('메모.md');
const b2 = await until(`document.querySelector('${box} [data-wf-side="file"] h3')?.textContent === '메모.md' && document.querySelector('${box} [data-wf-side="file"]').textContent.includes('Markdown 글')`);
await down('자료');
const b3 = await until(`document.querySelector('${box} [data-wf-side="folder"] h3')?.textContent === '자료'`);
await down('메모.md', { ctrlKey: true });
const b4 = await until(`document.querySelector('${box} [data-wf-side="multi"] h3')?.textContent === '2개 항목'`);
await shot('wf_4_big.png');
await dbl('자료');
const b5 = await until(`[...document.querySelectorAll('${box} [data-wf-crumb]')].map((x) => x.dataset.wfCrumb).join('|') === '|자료' && !!document.querySelector(${JSON.stringify(row('자료/2026'))}) && !document.querySelector('${box} [data-wf-back]').disabled`);
await click(`${box} [data-wf-back]`);
const b6 = await until(`!!document.querySelector(${JSON.stringify(row('메모.md'))}) && !document.querySelector('${box} [data-wf-fwd]').disabled`);
await click(`${box} [data-big-btn="work"]`);
const b7 = await until(`(() => { const g = document.querySelector('${pane} [data-k~=ag-grid]'); return !!g && !g.dataset.big && [...g.querySelectorAll(':scope > [data-k~=ag-box]')].every((x) => !!x.offsetParent) && !document.querySelector('${box} [data-wf-side]') && !document.querySelector('${box} [data-k~=wf-lh]'); })()`);
r.K7_크게보기_요약_이동_되돌리기 = !!b1 && b1.others && b1.lh.join('|') === '이름|수정한 날|크기|종류' && b1.side === 'file' && b1n === '고른 항목 없음' && b1.back && !b1.title && b1.w === b1.gw && !!b2 && !!b3 && !!b4 && !!b5 && !!b6 && !!b7;
if (!r.K7_크게보기_요약_이동_되돌리기) console.log({ b1, b1n, b2, b3, b4, b5, b6, b7 });

// K8 ▾ 창: 다리 없음 → 되돌리기(꺼짐)만 · 다리 있음 → 세 줄 + 지금 폴더 경로
const popInfo = () => ev(`(() => { const p = document.querySelector('${box} [data-wf-pop]'); return p && { items: [...p.querySelectorAll('button')].map((b) => b.textContent.trim() + (b.disabled ? '(꺼짐)' : '')), cur: p.querySelector('[data-k~=wf-pop-cur] b')?.textContent, abs: p.querySelector('[data-k~=wf-pop-cur] code')?.textContent }; })()`);
await click(`${box} [data-wf-dd]`);
const p1 = await until(`!!document.querySelector('${box} [data-wf-pop]')`) && await popInfo();
await click(`${box} [data-wf-dd]`); await until(`!document.querySelector('${box} [data-wf-pop]')`);
await ev(`window.__pick = ${JSON.stringify(PICK)}; window.acoraDesktop = { pickFolder: async () => window.__pick, revealWork: async (id, p) => { window.__reveal = [id, p]; return true; } }; true`); // 바탕화면 다리 흉내 (OS 폴더 창은 사람이 고름 → 시험은 고른 값만)
await click(`${box} [data-wf-dd]`);
const p2 = await until(`!!document.querySelector('${box} [data-wf-pick]')`) && await popInfo();
await click(`${box} [data-wf-pop-reveal]`);
const rv = await until(`JSON.stringify(window.__reveal)`);
r.K8_폴더창_항목 = p1?.items.join('|') === '기본 폴더로 되돌리기(꺼짐)' && p1.cur === '기본 작업 폴더' && p1.abs === W
  && p2?.items.join('|') === '다른 폴더 고르기…|기본 폴더로 되돌리기(꺼짐)|폴더에서 보기' && rv === JSON.stringify([ag.id, '']);
if (!r.K8_폴더창_항목) console.log({ p1, p2, rv });

// K9 폴더 바꾸기 = 고른 폴더 → PATCH {folder} · 시스템 폴더 = 서버 이유 한 줄
await click(`${box} [data-wf-dd]`); await until(`!!document.querySelector('${box} [data-wf-pick]')`);
await click(`${box} [data-wf-pick]`);
const c1 = await until(`document.querySelector('${box} [data-wf-root]')?.textContent.trim() === '고른폴더' && !!document.querySelector(${JSON.stringify(row('바깥.txt'))})`);
const srvFolder = ((await api('GET', `/api/org?${Q}`)).agents || []).find((a) => a.id === ag.id)?.folder;
await click(`${box} [data-wf-dd]`);
const p3 = await until(`!!document.querySelector('${box} [data-wf-pop] [data-k~=wf-tag]')`) && await popInfo();
await click(`${box} [data-wf-dd]`); await until(`!document.querySelector('${box} [data-wf-pop]')`);
await ev(`window.__pick = ${JSON.stringify(process.env.SystemRoot || 'C:\\Windows')}; true`);
await click(`${box} [data-wf-dd]`); await until(`!!document.querySelector('${box} [data-wf-pick]')`);
await click(`${box} [data-wf-pick]`);
const e1 = await until(`document.querySelector('${box} [data-wf-err]')?.textContent`);
const srvFolder2 = ((await api('GET', `/api/org?${Q}`)).agents || []).find((a) => a.id === ag.id)?.folder;
r.K9_폴더바꾸기_PATCH_시스템폴더_한줄 = !!c1 && path.resolve(srvFolder || '.') === path.resolve(PICK) && p3?.cur === '고른폴더직접 고름' && p3.items.join('|') === '다른 폴더 고르기…|기본 폴더로 되돌리기|폴더에서 보기'
  && e1 === '시스템·Acora 폴더는 쓸 수 없어요' && srvFolder2 === srvFolder;
if (!r.K9_폴더바꾸기_PATCH_시스템폴더_한줄) console.log({ c1, srvFolder, p3, e1, srvFolder2 });

// K10 고른 폴더를 지움 → 폴더 없음 화면 → [기본 폴더로]
fs.rmSync(PICK, { recursive: true, force: true });
await ev(`window.dispatchEvent(new Event('focus')), true`); // 칸은 창 초점에 다시 읽음
const m1 = await until(`(() => { const m = document.querySelector('${box} [data-wf-missing]'); return m && { t: m.querySelector('b')?.textContent, code: m.querySelector('code')?.textContent, btns: [...m.querySelectorAll('button')].map((b) => b.textContent) }; })()`);
await shot('wf_5_missing.png');
await click(`${box} [data-wf-reset]`);
const m2 = await until(`!document.querySelector('${box} [data-wf-missing]') && !!document.querySelector(${JSON.stringify(row('메모.md'))}) && document.querySelector('${box} [data-wf-root]')?.textContent.trim() === ${JSON.stringify(work.root.name)}`);
const srvFolder3 = ((await api('GET', `/api/org?${Q}`)).agents || []).find((a) => a.id === ag.id)?.folder;
await ev(`delete window.acoraDesktop; delete window.__pick; true`);
r.K10_폴더없음_기본폴더로 = m1?.t === '작업 폴더를 찾을 수 없어요' && path.resolve(m1.code || '.') === path.resolve(PICK) && m1.btns.join('|') === '다시 고르기|기본 폴더로' && !!m2 && srvFolder3 === '';
if (!r.K10_폴더없음_기본폴더로) console.log({ m1, m2, srvFolder3 });

fs.rmSync(TMP, { recursive: true, force: true });
const keys = Object.keys(r), ok = keys.filter((k) => r[k]);
for (const k of keys) console.log(`${r[k] ? 'PASS' : 'FAIL'} ${k}`);
console.log(`${ok.length}/${keys.length} 통과`);
ws.close();
process.exit(ok.length === keys.length ? 0 : 1);
