import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, q, when, onSse } from './awUtil.js';
import { kbd, modKey } from './keys.js';
import { useItemMenu, useAskDelete } from './ItemMenu.jsx';
import { useBig, BigBtn } from './BigBox.jsx';
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Folder, FolderOpen, Plus } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ICB, CAP, BOX } from './pageStyle.js';
import FileViewer, { ItemIcon, kindOf, kindLabel, fmtSize, fileUrl } from './FileViewer.jsx';
import { IconFolder, IconPlus, IconReveal, IconOpen, IconClip, IconCopy, IconEye } from './icons.jsx';
import { useExit } from '../motion.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * agent 작업 폴더 칸 (12-02 F7·F8·F10, docs/specs/workfolder-build-v1.md · 시안 docs/mockups/files.html) — agent 화면 2×2 오른쪽 아래
 * 작업 폴더 = AI가 일하는 폴더 그대로 (서버 원본 workRoot, server/agents/workfolder.mjs). 칸은 그 폴더를 보고 고칠 뿐 따로 저장하지 않음
 * - 읽기: GET /api/agents/:id/work?path= (지금 폴더 + 펼친 폴더만) · 쓰기: POST …/work/ops 하나 (복사·잘라내기 붙여넣기 · 끌어서 옮기기 · 탐색기에서 넣기 · 새 폴더 · 이름 바꾸기)
 *   내 PC 파일(탐색기에서 복사한 것 = clipboardFiles · 끌어다 놓은 것·[+] = pathOfDropped) = ops copy {local} 하나 (바이트를 올리는 길 없음)
 * - 바탕화면 다리(desktop/preload.cjs acoraDesktop)가 있을 때만: 폴더 고르기 · 폴더에서 보기 · 기본 앱에서 열기 · 휴지통(삭제) · 탐색기 파일 넣기. 없으면 그 버튼·메뉴를 안 그림
 * - 작은 칸 = 목록 하나(삼각형 펼치기) · 크게 보기(2×2 틀 공용, BigBox.jsx) = 날짜·종류 칸 + 오른쪽 요약(파일·폴더·여러 개) + ← → 폴더 이동 기록
 * - 고르기: 클릭 · Ctrl(⌘) · Shift 범위(펼친 줄 포함, 보이는 순서) · Ctrl+A · 화살표 · Enter·더블클릭(폴더 = 들어가기, 파일 = 보기 창) · Space(보기 창) · F2 · Delete
 * - 우클릭 = 항목 메뉴 하나(ItemMenu acts) · 삭제 = 확인 창 → OS 휴지통
 * - 작업 폴더 바꾸기 = 맨 앞 폴더 ▾ (OS 폴더 창 → PATCH /api/agents/:id {folder}, '' = 기본). 서버 거절(시스템 폴더·일하는 중 등)은 한 줄
 * - 폴더 없음(missing) = '작업 폴더를 찾을 수 없어요' + 경로 + [다시 고르기] [기본 폴더로]
 * 선택자: [data-box="work"] [data-wf-row=<경로>] [data-wf-tw] [data-wf-crumb=<경로>] [data-wf-root] [data-wf-dd] [data-wf-pop] [data-wf-pick] [data-wf-default] [data-wf-pop-reveal]
 *         [data-wf-reveal] [data-wf-add] [data-wf-back] [data-wf-fwd] [data-wf-openapp] [data-wf-side=none|file|folder|multi] [data-wf-missing] [data-wf-repick] [data-wf-reset] [data-wf-err] [data-wf-ren]
 */
const ERR = { BAD_PATH: t('workFolder.err.badPath'), FILE_NOT_FOUND: t('workFolder.err.fileNotFound'), INVALID_NAME: t('workFolder.err.invalidName'), NOT_A_FOLDER: t('workFolder.err.notAFolder') };
const errText = (e) => e.reason || ERR[e.code] || t('workFolder.err.generic', { message: e.message });
const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const dirOf = (rel) => { const i = rel.lastIndexOf('/'); return i < 0 ? '' : rel.slice(0, i); };
const nameOf = (rel) => rel.slice(rel.lastIndexOf('/') + 1);
const below = (dir, rel) => (dir === '' ? rel !== '' : rel.startsWith(dir + '/'));
// 메뉴 줄 정리: false·빈 값 = 빼기 · null = 구분선 (앞뒤·겹친 구분선 없앰)
const POP_ITEM = 'flex h-9 w-full items-center rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 transition-colors snap hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:text-faint disabled:opacity-60';
const SIDE_BTN = 'inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors snap outline-none focus-visible:ring-2 focus-visible:ring-ring';
const DIM = 'truncate text-[12px] whitespace-nowrap text-faint tabular-nums';
const tidy = (l) => l.filter((x) => x === null || !!x).filter((x, i, a) => x !== null || (i > 0 && a[i - 1] !== null && i < a.length - 1));

export default function WorkFolder({ id, ME, flash }) {
  const deskNow = () => window.acoraDesktop || {}; // 바탕화면 다리: 그릴 때(버튼 보이기)와 누를 때(메뉴·실행) 그때마다 봄
  const desk = deskNow();
  const big = useBig('work');
  const menuOf = useItemMenu(), askDel = useAskDelete();
  const base = `/api/agents/${encodeURIComponent(id)}/work`;
  const [root, setRoot] = useState(null);   // {name, abs, custom, missing}
  const [cwd, setCwd] = useState('');       // 지금 폴더 (작업 폴더 안 상대 경로)
  const [hist, setHist] = useState({ back: [], fwd: [] }); // 크게 볼 때 ← →
  const [kids, setKids] = useState({});     // 읽은 폴더 → 항목들
  const [open, setOpen] = useState(() => new Set()); // 펼친 폴더
  const [sel, setSel] = useState(() => new Set());   // 고른 경로
  const anchor = useRef(null), focus = useRef(null); // Shift 범위 기준 경로 · 화살표 커서
  const [clip, setClip] = useState(null);   // {mode: copy|cut, paths, ext: 복사할 때 탐색기 클립보드}
  const [view, setView] = useState(null);   // 보기 창 파일 경로
  const [ren, setRen] = useState(null);     // {rel, name} 이름 바꾸는 중
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);  // OS 파일을 칸 위로 끄는 중
  const [dropAt, setDropAt] = useState(null); // 놓일 폴더 줄
  const [pop, setPop] = useState(false);    // ▾ 창
  const listRef = useRef(null), rootRef = useRef(null), popRef = useRef(null), addIn = useRef(null), drag = useRef(null), renBusy = useRef(false);
  const now = useRef({}); now.current = { cwd, open };

  const read = (rel) => api('GET', `${base}?${q(ME)}&path=${encodeURIComponent(rel)}`);
  // 다시 읽기: 지금 폴더 + 그 아래 펼친 폴더 (못 읽은 펼침은 접음, 지금 폴더가 없어졌으면 맨 위로)
  const refresh = useCallback(async () => {
    const { cwd: c, open: o } = now.current;
    let top;
    try { top = await read(c); } catch (e) { if (c && e.status === 404) { setCwd(''); now.current.cwd = ''; return refresh(); } setErr(errText(e)); return undefined; }
    const was = rootRef.current; rootRef.current = top.root;
    if (was && (was.abs !== top.root.abs || was.missing !== top.root.missing)) setErr(''); // 작업 폴더가 바뀌거나 없어지면 앞 오류는 지움
    setRoot(top.root);
    const next = { [c]: top.items }, keep = new Set();
    await Promise.all([...o].filter((r) => below(c, r)).map((r) => read(r).then((x) => { next[r] = x.items; keep.add(r); }, () => {})));
    setKids(next);
    setOpen((s) => new Set([...s].filter((r) => !below(c, r) || keep.has(r))));
    return top;
  }, [base, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(); }, [refresh, cwd]);
  useEffect(() => onSse((m) => { // AI가 일을 마침 · agent 바뀜(폴더 바꾸기) → 다시 읽음
    if ((m.type === 'CONV_UPDATED' && !m.working) || (m.type === 'DOMAIN_MUTATED' && m.mutation === 'AGENTS_UPDATED')) refresh();
  }), [refresh]);
  useEffect(() => { const f = () => refresh(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [refresh]);
  useEffect(() => { // ▾ 창: 바깥 누름·Esc = 닫힘
    if (!pop) return undefined;
    const down = (e) => { if (!popRef.current?.contains(e.target) && !e.target.closest?.('[data-wf-dd]')) setPop(false); };
    const esc = (e) => { if (e.key === 'Escape') setPop(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [pop]);

  // 보이는 줄 (펼친 폴더 포함, 보이는 순서)
  const rows = [];
  const walk = (dir, depth) => { for (const it of kids[dir] || []) { const rel = join(dir, it.name); rows.push({ ...it, rel, depth }); if (it.dir && open.has(rel)) walk(rel, depth + 1); } };
  walk(cwd, 0);
  const itemOf = (rel) => { const it = (kids[dirOf(rel)] || []).find((x) => x.name === nameOf(rel)); return it && { ...it, rel }; };
  const picked = [...sel].map(itemOf).filter(Boolean);
  // 크게 보기 요약: 고른 폴더 하나 = 그 안 개수 (안 읽었으면 읽어 둠, 펼치지는 않음)
  const oneDir = big.on && picked.length === 1 && picked[0].dir ? picked[0].rel : null;
  useEffect(() => { if (oneDir && !kids[oneDir]) read(oneDir).then((x) => setKids((k) => ({ ...k, [oneDir]: x.items })), () => {}); }, [oneDir]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 이동 ----------
  const go = (rel, push = true) => {
    if (rel === cwd) return;
    if (push) setHist((h) => ({ back: [...h.back, cwd], fwd: [] }));
    setCwd(rel); setSel(new Set()); anchor.current = null; setRen(null);
  };
  const back = () => { const b = hist.back; if (!b.length) return; setHist({ back: b.slice(0, -1), fwd: [cwd, ...hist.fwd] }); go(b[b.length - 1], false); };
  const fwd = () => { const f = hist.fwd; if (!f.length) return; setHist({ back: [...hist.back, cwd], fwd: f.slice(1) }); go(f[0], false); };
  const toggle = (rel) => {
    if (open.has(rel)) { setOpen((s) => new Set([...s].filter((r) => r !== rel && !below(rel, r)))); setSel((s) => new Set([...s].filter((r) => !below(rel, r)))); return; } // 접으면 안의 고른 줄도 풂
    setOpen((s) => new Set(s).add(rel));
    read(rel).then((x) => setKids((k) => ({ ...k, [rel]: x.items })), (e) => setErr(errText(e)));
  };
  const enterOrView = (it) => (it.dir ? go(it.rel) : setView(it.rel));

  // ---------- 고르기 ----------
  const pick = (i, e) => {
    const rel = rows[i].rel, mod = modKey(e), ai = rows.findIndex((r) => r.rel === anchor.current);
    focus.current = rel;
    if (e.shiftKey && ai >= 0) {
      const s = mod ? new Set(sel) : new Set();
      for (let k = Math.min(ai, i); k <= Math.max(ai, i); k++) s.add(rows[k].rel);
      setSel(s); return;
    }
    if (mod) { const s = new Set(sel); s.has(rel) ? s.delete(rel) : s.add(rel); setSel(s); }
    else setSel(new Set([rel]));
    anchor.current = rel;
  };
  const selectAll = () => setSel(new Set(rows.map((r) => r.rel)));
  const selectNew = (items, to) => { if (to !== cwd && !open.has(to) && to) toggle(to); setSel(new Set(items.map((x) => x.path))); anchor.current = focus.current = items[0]?.path || null; };

  // ---------- 쓰기 (모두 ops 하나) ----------
  const ops = async (body) => {
    setErr('');
    try { const r = await api('POST', `${base}/ops`, { as: ME, ...body }); await refresh(); return r; } catch (e) { setErr(errText(e)); return null; }
  };
  const target = () => (picked.length === 1 && picked[0].dir ? picked[0].rel : cwd); // 폴더 하나를 골라 두면 그 안, 아니면 지금 폴더
  const put = async (locals, to) => { // 내 PC 파일 → 작업 폴더 (탐색기 복사·끌어다 놓기·[+] 같은 길)
    if (!locals.length) { setErr(t('workFolder.err.desktopOnlyAdd')); return; }
    const r = await ops({ op: 'copy', from: locals.map((local) => ({ local })), to });
    if (r) selectNew(r.items, to);
  };
  const extClip = async () => { try { return (await deskNow().clipboardFiles?.()) || []; } catch { return []; } };
  const copy = async (mode, paths = [...sel]) => { if (!paths.length) return; const ext = (await extClip()).join('\n'); setClip({ mode, paths, ext }); };
  // 붙여넣기: 탐색기에서 Acora 복사 뒤에 새로 복사한 파일이 있으면 그것, 아니면 Acora 안에서 복사·잘라 둔 것
  const paste = async () => {
    const to = target(), ext = await extClip();
    if (ext.length && (!clip || ext.join('\n') !== clip.ext)) { put(ext, to); return; }
    if (!clip) return;
    const r = await ops({ op: clip.mode === 'cut' ? 'move' : 'copy', from: clip.paths.map((path) => ({ path })), to });
    if (!r) return;
    if (clip.mode === 'cut') setClip(null);
    selectNew(r.items, to);
  };
  const move = async (paths, to) => { const r = await ops({ op: 'move', from: paths.map((path) => ({ path })), to }); if (r) selectNew(r.items, to); };
  const mkdir = async () => { const to = target(), r = await ops({ op: 'mkdir', to, name: t('workFolder.menu.newFolder') }); if (r) { selectNew(r.items, to); setRen({ rel: r.items[0].path, name: r.items[0].name }); } };
  const rename = async () => {
    if (!ren || renBusy.current) return;
    const { rel, name } = ren, t = name.trim();
    if (!t || t === nameOf(rel)) { setRen(null); return; }
    renBusy.current = true;
    const r = await ops({ op: 'rename', from: [{ path: rel }], name: t });
    renBusy.current = false;
    if (r) { setRen(null); setSel(new Set([r.items[0].path])); anchor.current = r.items[0].path; }
  };
  const delItem = (paths) => { const one = paths.length === 1 ? itemOf(paths[0]) : null; return {
    kind: one ? (one.dir ? 'folder' : 'file') : 'items', id: paths.join('|'), name: one ? one.name : t('workFolder.selection.items', { n: paths.length }),
    remove: async () => { const r = await deskNow().trashWork(id, paths); if (!r?.ok) throw Object.assign(new Error('TRASH_FAILED'), { reason: t('workFolder.err.trashFailed') }); setSel(new Set()); await refresh(); } }; };
  const askDelete = (paths) => { if (paths.length && deskNow().trashWork && askDel) askDel(delItem(paths)); };

  // ---------- 바탕화면 다리 · 첨부 ----------
  const bridge = async (name, ...a) => { setErr(''); if (!(await Promise.resolve(deskNow()[name]?.(id, ...a)).catch(() => false))) setErr(t('workFolder.err.openFailed')); };
  const reveal = (rel) => bridge('revealWork', rel);
  const openApp = (rel) => bridge('openWork', rel);
  const absOf = (rel) => { const a = root.abs.replace(/[\\/]+$/, ''), s = a.includes('\\') ? '\\' : '/'; return a + s + rel.split('/').join(s); };
  const attach = (paths) => { // 이 agent 화면 입력칸(새 대화)에 첨부 칩 = 붙이는 길 하나 (Composer acora:attach, 열쇠 start:<agent id>)
    const files = paths.map(itemOf).filter((x) => x && !x.dir);
    for (const f of files) window.dispatchEvent(new CustomEvent('acora:attach', { detail: { convId: `start:${id}`, part: { type: kindOf(f.name) === 'img' ? 'image' : 'file', path: absOf(f.rel), name: f.name } } }));
    if (files.length) flash?.(files.length > 1 ? t('workFolder.flash.attachedMany', { n: files.length }) : t('workFolder.flash.attachedOne', { name: files[0].name }));
  };
  const setFolder = async (folder) => {
    setPop(false); setErr('');
    try { await api('PATCH', `/api/agents/${encodeURIComponent(id)}`, { as: ME, folder }); } catch (e) { setErr(e.reason || ERR[e.code] || t('workFolder.err.changeFailed', { message: e.message })); return; }
    setOpen(new Set()); setSel(new Set()); setHist({ back: [], fwd: [] }); setView(null); setClip(null);
    if (cwd) setCwd(''); else refresh();
  };
  const pickFolder = async () => { setPop(false); const p = await Promise.resolve(deskNow().pickFolder?.()).catch(() => null); if (p) setFolder(p); };

  // ---------- 메뉴 (우클릭) ----------
  const menuFor = (paths) => {
    const desk = deskNow(), items = paths.map(itemOf).filter(Boolean), n = items.length, one = n === 1 ? items[0] : null, file = one && !one.dir, files = items.some((x) => !x.dir);
    return {
      kind: one ? (one.dir ? 'folder' : 'file') : 'items', id: paths.join('|') || cwd, name: one ? one.name : t('workFolder.selection.items', { n }),
      acts: tidy([
        file && { key: 'view', label: t('workFolder.menu.preview'), icon: <IconEye size={16} />, kbd: 'Space', run: () => setView(one.rel) },
        file && desk.openWork && { key: 'open', label: t('workFolder.menu.openDefaultApp'), icon: <IconOpen size={16} />, run: () => openApp(one.rel) },
        one?.dir && { key: 'enter', label: t('common.open'), icon: <IconFolder size={16} />, run: () => go(one.rel) },
        n > 0 && desk.revealWork && { key: 'reveal', label: t('workFolder.menu.revealInFolder'), icon: <IconReveal size={16} />, run: () => reveal(items[0].rel) },
        files && { key: 'attach', label: t('workFolder.menu.attachToChat'), icon: <IconClip size={16} />, run: () => attach(paths) },
        null,
        n > 0 && { key: 'copy', label: t('common.copy'), icon: <IconCopy size={16} />, kbd: kbd('Ctrl+C'), run: () => copy('copy', paths) },
        n > 0 && { key: 'cut', label: t('workFolder.menu.cut'), kbd: kbd('Ctrl+X'), run: () => copy('cut', paths) },
        { key: 'paste', label: clip ? t('workFolder.menu.pasteCount', { n: clip.paths.length }) : t('workFolder.menu.paste'), kbd: kbd('Ctrl+V'), off: !clip && !desk.clipboardFiles, run: paste },
        null,
        one && { key: 'rename', label: t('common.rename'), kbd: 'F2', run: () => setRen({ rel: one.rel, name: one.name }) },
        { key: 'mkdir', label: t('workFolder.menu.newFolder'), icon: <IconPlus size={16} />, run: mkdir },
        n === 0 && { key: 'all', label: t('workFolder.menu.selectAll'), kbd: kbd('Ctrl+A'), run: selectAll },
      ]),
      remove: n > 0 && desk.trashWork ? delItem(paths).remove : null,
    };
  };
  const rowMenu = (e, r) => { let paths = [...sel]; if (!sel.has(r.rel)) { paths = [r.rel]; setSel(new Set(paths)); anchor.current = r.rel; } menuOf(menuFor(paths)).onContextMenu(e); };
  const bgMenu = (e) => { if (e.target.closest('[data-wf-row]')) return; setSel(new Set()); menuOf(menuFor([])).onContextMenu(e); };

  // ---------- 키 (목록에 초점) ----------
  const onKey = (e) => {
    if (ren || e.target !== listRef.current) return;
    const k = e.key, mod = modKey(e), one = picked.length === 1 ? picked[0] : null;
    const stop = () => e.preventDefault();
    if (k === 'ArrowDown' || k === 'ArrowUp') { // 커서(focus) 한 줄 이동 · Shift = 기준(anchor)부터 커서까지
      stop(); if (!rows.length) return;
      const fi = rows.findIndex((r) => r.rel === focus.current), i = Math.max(0, Math.min(rows.length - 1, fi < 0 ? 0 : fi + (k === 'ArrowDown' ? 1 : -1)));
      const ai = rows.findIndex((r) => r.rel === anchor.current);
      if (e.shiftKey && ai >= 0) { const s = new Set(); for (let x = Math.min(ai, i); x <= Math.max(ai, i); x++) s.add(rows[x].rel); setSel(s); }
      else { setSel(new Set([rows[i].rel])); anchor.current = rows[i].rel; }
      focus.current = rows[i].rel;
      listRef.current.querySelector(`[data-wf-row="${CSS.escape(rows[i].rel)}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    else if (k === 'ArrowRight' && one?.dir) { stop(); if (!open.has(one.rel)) toggle(one.rel); }
    else if (k === 'ArrowLeft' && one) { stop(); if (one.dir && open.has(one.rel)) toggle(one.rel); else if (dirOf(one.rel) !== cwd && below(cwd, dirOf(one.rel))) { setSel(new Set([dirOf(one.rel)])); anchor.current = dirOf(one.rel); } }
    else if (k === 'Enter' && one) { stop(); enterOrView(one); }
    else if (e.code === 'Space') { stop(); const f = picked.find((x) => !x.dir); if (f) setView(f.rel); }
    else if (k === 'F2' && one) { stop(); setRen({ rel: one.rel, name: one.name }); }
    else if (k === 'Delete') { stop(); askDelete([...sel]); }
    else if (mod && k.toLowerCase() === 'a') { stop(); selectAll(); }
    else if (mod && k.toLowerCase() === 'c') { stop(); copy('copy'); }
    else if (mod && k.toLowerCase() === 'x') { stop(); copy('cut'); }
    else if (mod && k.toLowerCase() === 'v') { stop(); paste(); }
    else if (k === 'Backspace' && big.on) { stop(); back(); }
  };

  // ---------- 끌기 ----------
  const isOsFiles = (e) => !drag.current && [...(e.dataTransfer?.types || [])].includes('Files');
  const canDropOn = (rel) => drag.current && !drag.current.some((p) => p === rel || below(p, rel) || dirOf(p) === rel);
  const dropped = (e) => [...(e.dataTransfer?.files || [])].map((f) => deskNow().pathOfDropped?.(f) || '').filter(Boolean);
  const rowDrag = (r) => r.dir ? {
    onDragOver: (e) => { if (canDropOn(r.rel) || isOsFiles(e)) { e.preventDefault(); e.stopPropagation(); setDropAt(r.rel); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropAt((x) => (x === r.rel ? null : x)); },
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setDropAt(null); setOver(false); if (drag.current) { if (canDropOn(r.rel)) move(drag.current, r.rel); drag.current = null; } else put(dropped(e), r.rel); },
  } : {};

  // ---------- 그리기 ----------
  const crumbs = cwd ? cwd.split('/').map((x, i, a) => ({ name: x, rel: a.slice(0, i + 1).join('/') })) : [];
  const cut = new Set(clip?.mode === 'cut' ? clip.paths : []);
  const [vRel, vLeaving] = useExit(view); // 보기 창: 닫힐 때 나가는 움직임 뒤 지움 (경로 글로 → 같은 값이면 그대로)
  const vShown = vRel ? itemOf(vRel) : null;
  const sibs = vRel ? (kids[dirOf(vRel)] || []).filter((x) => !x.dir).map((x) => join(dirOf(vRel), x.name)) : [];
  const step = (d) => { const i = sibs.indexOf(view) + d; if (view && i >= 0 && i < sibs.length) { setView(sibs[i]); setSel(new Set([sibs[i]])); anchor.current = focus.current = sibs[i]; } };
  const closeView = () => { setView(null); listRef.current?.focus(); };
  const whereOf = (rel) => [root?.name, ...dirOf(rel).split('/').filter(Boolean)].join(' › ');
  const missing = !!root?.missing;
  const ib = (k, label, icon, onClick, disabled) => <Tip label={label}><button type="button" data-k="ib ag-act" className={ICB} {...{ [`data-wf-${k}`]: '' }} aria-label={label} disabled={disabled} onClick={onClick}>{icon}</button></Tip>;
  const crumbBtn = 'inline-flex h-[26px] max-w-[200px] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-sub transition-colors snap hover:bg-hover hover:text-ink';
  const head = (
    <h3 data-k="ag-cap" className={cn(CAP, 'relative gap-1', big.on && 'pl-1')}>
      {big.on ? <>
        {ib('back', t('workFolder.nav.back'), <ChevronLeft className="size-4" strokeWidth={1.8} />, back, !hist.back.length)}
        {ib('fwd', t('workFolder.nav.forward'), <ChevronRight className="size-4" strokeWidth={1.8} />, fwd, !hist.fwd.length)}
      </> : <><Folder className="mr-1 size-[15px] shrink-0" strokeWidth={1.8} />{t('workFolder.title.workingFolder')}</>}
      <div className="ml-1.5 flex min-w-0 flex-1 items-center gap-px overflow-hidden font-normal">
        <Tip label={root?.abs || ''}><button type="button" className={cn(crumbBtn, 'shrink-0', !crumbs.length && 'font-medium text-ink')} data-wf-crumb="" data-wf-root onClick={() => go('')}><Folder className="size-3.5 shrink-0 text-faint" strokeWidth={1.8} /><span data-k="aw-ellipsis" className="truncate">{root?.name || ''}</span></button></Tip>
        <Tip label={t('workFolder.nav.changeFolder')}><button type="button" data-k="ib" className={cn(crumbBtn, '-ml-1 w-5 shrink-0 justify-center px-0')} data-wf-dd aria-label={t('workFolder.nav.changeFolder')} aria-haspopup="menu" aria-expanded={pop} onClick={() => setPop(!pop)}><ChevronDown className="size-3" strokeWidth={1.8} /></button></Tip>
        {crumbs.map((c, i) => <React.Fragment key={c.rel}><span className="shrink-0 text-[11px] text-faint">›</span><button type="button" className={cn(crumbBtn, i === crumbs.length - 1 && 'font-medium text-ink')} data-wf-crumb={c.rel} onClick={() => go(c.rel)}><span data-k="aw-ellipsis" className="truncate">{c.name}</span></button></React.Fragment>)}
      </div>
      {big.on && desk.openWork && ib('openapp', t('workFolder.menu.openDefaultApp'), <ExternalLink className="size-4" strokeWidth={1.8} />, () => openApp(picked.find((x) => !x.dir).rel), !picked.some((x) => !x.dir))}
      {desk.revealWork && !missing && ib('reveal', t('workFolder.menu.revealInFolder'), <FolderOpen className="size-4" strokeWidth={1.8} />, () => reveal(cwd))}
      {desk.pathOfDropped && !missing && ib('add', t('workFolder.nav.addFiles'), <Plus className="size-4" strokeWidth={1.9} />, () => addIn.current.click())}
      <input ref={addIn} type="file" multiple hidden onChange={(e) => { const l = [...e.target.files].map((f) => deskNow().pathOfDropped?.(f) || '').filter(Boolean); e.target.value = ''; put(l, cwd); }} />
      <BigBtn box="work" />
      {pop && root && (
        <div ref={popRef} role="menu" data-wf-pop className="absolute top-[34px] left-2 z-40 flex w-[340px] flex-col rounded-xl bg-raise p-1.5 text-[13px] font-normal shadow-pop animate-in fade-in-0 zoom-in-95 snap">
          <div data-k="wf-pop-cur" className="flex items-center gap-2.5 px-2 pt-1.5 pb-2.5"><Folder className="size-[22px] shrink-0 text-faint" strokeWidth={1.6} /><div className="min-w-0">
            <b className="block font-semibold text-ink">{root.custom ? root.name : t('workFolder.popover.defaultFolder')}{root.custom && <span data-k="wf-tag" className="ml-1.5 rounded-full bg-chip px-1.5 text-[11px] font-normal text-sub">{t('workFolder.popover.custom')}</span>}</b>
            <code className="mt-0.5 block font-mono text-[11px] break-all text-faint">{root.abs}</code></div></div>
          {desk.pickFolder && <button type="button" role="menuitem" className={POP_ITEM} data-wf-pick onClick={pickFolder}><span>{t('workFolder.popover.pickOther')}</span></button>}
          <button type="button" role="menuitem" className={POP_ITEM} data-wf-default disabled={!root.custom} onClick={() => setFolder('')}><span>{t('workFolder.popover.resetDefault')}</span></button>
          {desk.revealWork && !root.missing && <button type="button" role="menuitem" className={POP_ITEM} data-wf-pop-reveal onClick={() => { setPop(false); reveal(''); }}><span>{t('workFolder.menu.revealInFolder')}</span></button>}
        </div>
      )}
    </h3>
  );
  const one = picked.length === 1 ? picked[0] : null;
  const meta = (rel, at) => <dl className="m-0 grid w-full grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 pt-2.5 text-left text-[12px]"><dt className="text-faint">{t('workFolder.meta.modified')}</dt><dd className="m-0 text-right break-words text-sub">{when(at)}</dd><dt className="text-faint">{t('workFolder.meta.location')}</dt><dd className="m-0 text-right break-words text-sub">{whereOf(rel)}</dd></dl>;
  const acts = (...b) => <div className="flex w-full gap-2">{b.filter(Boolean).map((x, i) => <React.Fragment key={i}>{x}</React.Fragment>)}</div>;
  const btn = (label, onClick, pri, icon) => <button type="button" data-k={pri ? 'aw-btn pri' : 'aw-btn'} onClick={onClick} className={cn(SIDE_BTN, pri ? 'bg-primary text-primary-foreground' : 'bg-tint text-ink hover:bg-hover')}>{icon}{label}</button>;
  const sub = (x) => <div className="-mt-1 text-[12.5px] text-faint">{x}</div>;
  const side = !big.on || missing ? null : (
    <aside className="flex w-[300px] shrink-0 flex-col items-center gap-2.5 overflow-auto rounded-xl bg-tint px-[18px] py-[22px] text-center [&_h3]:m-0 [&_h3]:mt-1 [&_h3]:text-[14px] [&_h3]:font-semibold [&_h3]:break-words [&_h3]:text-ink" data-wf-side={!picked.length ? 'none' : one ? (one.dir ? 'folder' : 'file') : 'multi'}>
      {!picked.length ? <div data-k="wf-side-empty" className="m-auto text-[13px] text-faint">{t('workFolder.side.nothingSelected')}</div>
        : !one ? <>
          <div className="relative h-[120px] w-[150px] shrink-0">{picked.slice(0, 3).map((x, i) => <span key={x.rel} className="absolute inset-0 grid place-items-center rounded-xl bg-raise shadow-pop" style={{ rotate: `${(i - 1) * 6}deg`, translate: `${(i - 1) * 8}px ${-i * 2}px` }}><ItemIcon it={x} size={40} /></span>)}</div>
          <h3>{t('workFolder.side.itemsHeading', { n: picked.length })}</h3>
          {sub(fmtSize(picked.reduce((a, x) => a + (x.dir ? 0 : x.size), 0)))}
          {acts(btn(t('common.copy'), () => copy('copy')), desk.revealWork && btn(t('workFolder.menu.revealInFolder'), () => reveal(picked[0].rel)))}
          {picked.some((x) => !x.dir) && acts(btn(t('workFolder.menu.attachToChat'), () => attach([...sel])))}
        </> : one.dir ? <>
          <div className="grid h-[150px] w-[200px] shrink-0 place-items-center text-faint"><Folder className="size-[72px]" strokeWidth={1.2} /></div>
          <h3>{one.name}</h3>
          {sub(t('workFolder.side.folderKind', { v: kids[one.rel] ? t('workFolder.side.folderCount', { n: kids[one.rel].length }) : '' }))}
          {kids[one.rel]?.length > 0 && <div className="flex flex-wrap justify-center gap-1.5">{kids[one.rel].slice(0, 6).map((k) => <Tip key={k.name} label={k.name}><span className="grid h-7 w-8 place-items-center rounded-md bg-box"><ItemIcon it={k} size={14} /></span></Tip>)}</div>}
          {meta(one.rel, one.mtime)}
          {acts(btn(t('common.open'), () => go(one.rel), true), desk.revealWork && btn(t('workFolder.menu.revealInFolder'), () => reveal(one.rel)))}
        </> : <>
          <div className={cn('grid h-[150px] w-[200px] shrink-0 place-items-center overflow-hidden rounded-xl text-faint', kindOf(one.name) === 'img' && 'bg-raise shadow-pop')}>{kindOf(one.name) === 'img' ? <img src={fileUrl(id, ME, one.rel)} alt="" className="size-full object-cover" /> : <ItemIcon it={one} size={56} />}</div>
          <h3>{one.name}</h3>
          {sub(`${kindLabel(one)} · ${fmtSize(one.size)}`)}
          {meta(one.rel, one.mtime)}
          {desk.openWork && acts(btn(t('workFolder.menu.openDefaultApp'), () => openApp(one.rel), true, <ExternalLink className="size-3.5" strokeWidth={1.8} />))}
          {acts(desk.revealWork && btn(t('workFolder.menu.revealInFolder'), () => reveal(one.rel)), btn(t('workFolder.menu.attachToChat'), () => attach([one.rel])))}
        </>}
    </aside>
  );
  const cols = big.on ? 'grid-cols-[minmax(0,1fr)_110px_72px_104px]' : 'grid-cols-[minmax(0,1fr)_72px]';
  return (
    <section data-k={`ag-box ag-work ${big.on ? 'big' : ''}`} className={cn(BOX, 'relative', over && 'rounded-xl bg-tint outline-1 -outline-offset-1 outline-dashed outline-(--a-accent-line)')} data-box="work" data-big-on={big.on || undefined}
      onDragOver={(e) => { if (!missing && isOsFiles(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOver(false); setDropAt(null); } }}
      onDrop={(e) => { e.preventDefault(); setOver(false); setDropAt(null); if (!drag.current && !missing && isOsFiles(e)) put(dropped(e), cwd); }}>
      {head}
      {err && <Tip label={err}><div data-k="ag-err" className="shrink-0 truncate px-3 pb-1 text-[12.5px] text-err" data-wf-err>{err}</div></Tip>}
      {missing ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-5 text-center text-faint" data-wf-missing>
          <Folder className="size-10" strokeWidth={1.4} />
          <b className="font-semibold text-ink">{t('workFolder.missing.title')}</b>
          <code className="max-w-[90%] font-mono text-[11px] break-all">{root.abs}</code>
          <div className="flex gap-2">{desk.pickFolder && <button type="button" data-k="aw-btn pri" className={cn(SIDE_BTN, 'flex-none bg-primary text-primary-foreground')} data-wf-repick onClick={pickFolder}>{t('workFolder.missing.pickAgain')}</button>}<button type="button" data-k="aw-btn" className={cn(SIDE_BTN, 'flex-none bg-tint text-ink hover:bg-hover')} data-wf-reset onClick={() => setFolder('')}>{t('workFolder.missing.useDefault')}</button></div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-2">
          <div ref={listRef} data-k="wf-list" className="group/wl -mr-2 min-w-0 flex-1 overflow-auto pr-2 pb-1.5 outline-none" tabIndex={0} role="tree" aria-multiselectable="true" onKeyDown={onKey} onContextMenu={bgMenu}
            onMouseDown={(e) => { if (e.target === e.currentTarget) setSel(new Set()); }}>
            {big.on && <div data-k="wf-lh" className={cn('sticky top-0 z-[1] mb-0.5 grid h-[30px] items-center gap-2 bg-box pr-4 pl-[22px] text-[11.5px] text-faint', cols)}><span>{t('common.name')}</span><span>{t('workFolder.meta.modified')}</span><span>{t('workFolder.list.size')}</span><span>{t('workFolder.list.kind')}</span></div>}
            {rows.map((r, i) => {
              const s = sel.has(r.rel), ps = i > 0 && sel.has(rows[i - 1].rel), ns = i < rows.length - 1 && sel.has(rows[i + 1].rel);
              return (
                <div key={r.rel} data-k={`${s ? 'sel' : ''}`} className={cn('grid h-8 cursor-default items-center gap-2 rounded-lg pr-3 pl-1.5 text-[13.5px] text-ink select-none hover:bg-hover', cols,
                  s && 'bg-sel hover:bg-sel group-focus-visible/wl:shadow-[inset_0_0_0_1px_var(--a-accent-line)]', s && ps && 'rounded-t-none', s && ns && 'rounded-b-none', cut.has(r.rel) && 'opacity-45', dropAt === r.rel && 'bg-(--a-accent-soft) shadow-[inset_0_0_0_1px_var(--a-accent-line)]')}
                  data-wf-row={r.rel} data-dir={r.dir || undefined} role="treeitem" aria-selected={s} aria-expanded={r.dir ? open.has(r.rel) : undefined}
                  draggable={!ren} onMouseDown={(e) => { if (e.button === 0 && !e.target.closest('[data-wf-tw], input')) { pick(i, e); listRef.current.focus(); } }}
                  onDoubleClick={(e) => { if (!e.target.closest('[data-wf-tw], input')) enterOrView(r); }} onContextMenu={(e) => rowMenu(e, r)}
                  onDragStart={(e) => { const paths = sel.has(r.rel) ? [...sel] : [r.rel]; if (!sel.has(r.rel)) { setSel(new Set(paths)); anchor.current = r.rel; } drag.current = paths; e.dataTransfer.setData('application/x-acora-work', JSON.stringify(paths)); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragEnd={() => { drag.current = null; setDropAt(null); }} {...rowDrag(r)}>
                  <span data-k="wf-c1" className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: r.depth * 18 }}>
                    {r.dir ? <button type="button" data-k={`ib ${open.has(r.rel) ? 'open' : ''}`} className="grid size-4 shrink-0 place-items-center text-sub" data-wf-tw tabIndex={-1} aria-label={open.has(r.rel) ? t('common.collapse') : t('workFolder.list.expand')} onClick={() => toggle(r.rel)}><ChevronRight className={cn('size-3 transition-transform snap', open.has(r.rel) && 'rotate-90')} strokeWidth={2} /></button> : <span className="size-4 shrink-0" />}
                    <ItemIcon it={r} />
                    {ren?.rel === r.rel
                      ? <input className="h-6 min-w-0 flex-1 rounded-md bg-box px-1.5 text-[13.5px] text-ink shadow-[inset_0_0_0_1px_var(--a-line)] outline-none focus:shadow-[inset_0_0_0_1px_var(--a-off)]" data-wf-ren autoFocus value={ren.name} onChange={(e) => setRen({ ...ren, name: e.target.value })} onFocus={(e) => { const v = e.target.value, d = r.dir ? -1 : v.lastIndexOf('.'); e.target.setSelectionRange(0, d > 0 ? d : v.length); }}
                        onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); rename(); } if (e.key === 'Escape') { setRen(null); listRef.current.focus(); } e.stopPropagation(); }} onBlur={rename} />
                      : <span data-k="aw-ellipsis" className="truncate">{r.name}</span>}
                  </span>
                  {big.on && <span data-k="wf-dim" className={DIM}>{when(r.mtime)}</span>}
                  <span data-k="wf-dim" className={DIM}>{r.dir ? '' : fmtSize(r.size)}</span>
                  {big.on && <span data-k="wf-dim" className={DIM}>{kindLabel(r)}</span>}
                </div>
              );
            })}
          </div>
          {side}
        </div>
      )}
      {big.on && !missing && <div className="flex h-7 shrink-0 items-center justify-between gap-2 px-3 text-[11.5px] text-faint"><span>{picked.length ? t('workFolder.foot.selectedCount', { n: picked.length }) : t('workFolder.side.itemsHeading', { n: (kids[cwd] || []).length })}</span>{clip && <span>{t('workFolder.foot.clipboard', { v: clip.mode === 'cut' ? t('workFolder.foot.cut') : t('workFolder.foot.copied'), n: clip.paths.length, kbd: kbd('Ctrl+V') })}</span>}</div>}
      {vShown && <FileViewer url={fileUrl(id, ME, vShown.rel)} file={vShown} where={whereOf(vShown.rel)} leaving={vLeaving} desk={desk}
        pos={{ i: Math.max(0, sibs.indexOf(vShown.rel)), n: Math.max(1, sibs.length) }} onStep={step} onClose={closeView}
        onCopy={() => copy('copy', [vShown.rel])} onAttach={() => attach([vShown.rel])} onOpen={() => openApp(vShown.rel)} onReveal={() => reveal(vShown.rel)} />}
    </section>
  );
}
