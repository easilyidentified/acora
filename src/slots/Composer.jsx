import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, testMode, when } from './awUtil.js';
import { modKey, kbd } from './keys.js';
import { IconSend, IconPlus, IconFlow, IconKeyboard, IconMic, IconClip, IconSlash, IconCheck, IconDown } from './icons.jsx';
import { PartList } from './PartCard.jsx';
import { KINDS, clipToPart, PASTE_ATTACH, PART_BYTES_MAX, draftFileUrl } from '../../shared/parts.mjs';
import { useComposerDraft } from './useComposerDraft.js';
import { useEngines, loadInfo, engineLabel } from './engines.js';
import './composer.css';
import { useExit } from '../motion.js';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 입력칸 (11-27 C단계, Claude Code 앱처럼 최소화). Agent 대화 · Bots · 아티팩트 패널 대화 공용
 *   [입력칸 ↵]
 *   + · workflow · 음성 ………… Mode ▾ · 모델 ▾ · 생각 깊이 ▾ · 사용량   (11-27 사용자 정정: workflow 아이콘은 가운데, Mode는 오른쪽)
 * - workflow 전환: 아래 줄 + 오른쪽. 누르면 workflow(단계 계획) 편집기, 같은 자리 아이콘이 키보드로 → 누르면 다시 글 (기본 = 글)
 *   켜면 위 상자(캔버스)만 넓어짐 (--cmp-plan-w) · 아래 줄은 두 모드 같은 넓이(--cmp-w) = 아이콘 자리 그대로 (12-02 T1, composer.css 한 곳)
 *   data-mode = 누르면 갈 쪽 ('plan'|'text') · data-mode-toggle aria-pressed = workflow 켜짐
 * - 펼침 목록(cmp-menu 전부): 열 때 위·아래 보이는 높이를 재서 넓은 쪽으로 (data-side=up|down), 최대 높이 = 그 높이, 넘치면 목록 안 스크롤
 * - +: 파일·사진 올리기(Ctrl+U, 붙여넣기·끌어 놓기도) → POST /api/convs/:id/files → 첨부 조각(파일·사진, 11-28 S3 shared/parts.mjs) · 명령·스킬(/) 목록 (Claude Code initialize의 commands)
 * - Ctrl+V: 복사한 조각(workflow 카드 [복사]·캔버스 Ctrl+C의 partToClip 글)이면 글 대신 칩으로 (A1) · PASTE_ATTACH자 이상 글 = 인용 조각 '붙여넣은 글' (v9 M)
 * - 입력 중인 글 = 이 PC에 저장 (v9 J, useComposerDraft): 열쇠 = 입력칸 정체 (붙이는 길 열쇠 slot, 곁 입력칸은 'btw:' 앞붙임 = 같은 대화 메인 칸과 따로)
 * - 첨부 = 조각 목록. 보내면 onSend(글, 조각들). 붙이는 길 하나 = window 'acora:attach' {convId, part?, text?}: 조각은 칩으로, 글은 입력 글로 (붙여넣기 대상 '입력칸', 구조 2 · A2)
 *   그 대화 입력칸이 아직 안 떠 있으면(막 연 대화) 들고 있다가 뜰 때 넘김 (attachWait). 보내지는 않음
 *   대화 전 입력칸(시작 입력칸)은 attachKey가 받는 열쇠 (agent 화면 = 'start:<agent id>': 작업 폴더 칸 [대화에 첨부], 12-02 F9)
 * - 음성: 바탕화면 앱에서만 (Windows 음성 입력 Win+H, desktop/main.cjs voiceType)
 * - Mode(대화) · 엔진 · 모델 · 생각 깊이: 이 대화만 (PUT /api/convs/:id/mode · /opts). 고르지 않으면 agent → 앱 기본값(conv.aiBase) → 엔진 자체 설정
 *   엔진은 모델 메뉴 위쪽, 설치된 엔진이 둘 이상이고 첫 말을 보내기 전에만 (보낸 뒤 고정)
 * - 모델·생각 깊이·명령·사용량·기본값 = GET /api/engines/<대화 엔진>/info (엔진이 주는 값, engines.js). 못 받으면 그 버튼만 숨김
 * - 접힘(fold, S1 시작 입력칸): 입력칸 + 보내기만. 아래 줄은 입력칸에 초점이 있을 때만 (초점이 나가면 늘 접힘, 쓴 글·칩은 칸에 그대로) · data-cmp-open
 * - 곁 입력칸(lite, 채팅 옆 패널 btw 탭 12-01 G5): 아래 줄 = + · workflow · 마이크만 (Mode·모델·생각 깊이·사용량·/ 명령 없음) · 붙이는 길(acora:attach)은 받지 않음 (그 대화의 메인 입력칸 몫)
 * - 대화가 아직 없을 때(onPick, 시작 입력칸): Mode·엔진·모델·생각 깊이를 고르면 onPick({permMode|engine|model|effort})로만 알림 (대화를 만들 때 함께 보냄). 파일은 칩으로 들고 있다가 보낼 때 올림 (조각에 file)
 * 선택자: [data-composer] [data-mode-toggle] [data-cmp-plus] [data-cmp-file] [data-cmp-mic] [data-cmp-mode] [data-cmp-model] [data-cmp-effort] [data-cmp-usage] [data-cmp-menu=plus|mode|model|effort|usage|slash] [data-cmp-attach]
 */
export const MODE_ITEMS = [['auto', 'Auto', t('composer.mode.auto.desc')], ['manual', 'Manual', t('composer.mode.manual.desc')], ['acceptEdits', 'Accept edits', t('composer.mode.acceptEdits.desc')], ['plan', 'Plan', t('composer.mode.plan.desc')]];
const MODE_NAME = Object.fromEntries(MODE_ITEMS.map(([k, n]) => [k, n]));
const EFFORT_NAME = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

// 앱 기본 Mode (설정 화면)
function useAppMode() {
  const [m, setM] = useState('claude');
  useEffect(() => {
    api('GET', '/api/settings/permission').then((d) => d?.mode && setM(d.mode)).catch(() => {});
    const on = (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && x.permissionMode) setM(x.permissionMode); };
    window.addEventListener('mmp:sse', on); return () => window.removeEventListener('mmp:sse', on);
  }, []);
  return m;
}
// 파일 하나 올리기 → 조각 (그 대화 폴더에 저장). 시작 입력칸은 대화를 만든 뒤 부름
export const uploadPart = async (convId, ME, f) => { const r = await api('POST', `/api/convs/${convId}/files`, { as: ME, name: f.name, data: await toB64(f) }); return { type: r.kind === 'image' ? 'image' : 'file', path: r.path, name: r.name, ...(r.media ? { media: r.media } : {}) }; };
// 붙이는 길에서 아직 받을 입력칸이 없는 몫: 대화 id → [{part?, text?}] · attachLive = 대화 id → 떠 있는 입력칸 수
const attachWait = new Map(), attachLive = new Map();
if (typeof window !== 'undefined') window.addEventListener('acora:attach', (e) => { const d = e.detail || {}; if (d.convId && !attachLive.get(d.convId)) attachWait.set(d.convId, [...(attachWait.get(d.convId) || []), d]); });
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
const resetIn = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ''; const h = Math.floor(ms / 3600000); return h >= 24 ? t('composer.reset.days', { v: Math.floor(h / 24) }) : h ? t('composer.reset.hours', { h }) : t('composer.reset.minutes', { v: Math.ceil(ms / 60000) }); };

export default function Composer({ convId, conv, agent, started = false, ME, mode, setMode, text, setText, onSend, onStop, working, placeholder, planEditor, flash, inputId, inputProps = {}, sendProps = {}, onChanged, fold = false, onPick, lite = false, attachKey = null }) {
  const eng = conv?.engine || 'claude' /* 엔진이 안 적힌 옛 대화 = claude */, E = useEngines(eng), info = E.info[eng] || null, appMode = useAppMode();
  const [menu, setMenu] = useState(null); // 'plus'|'mode'|'model'|'effort'|'usage'
  const [shownMenu, menuLeaving, menuBox] = useExit(menu); // 닫힐 때 나가는 움직임 뒤 지움 (src/motion.js)
  const [files, setFiles] = useState([]); // 첨부 조각 [{key, type, name, path?, media?, plan?, title?, busy?}]
  const [slashI, setSlashI] = useState(0);
  const [open, setOpen] = useState(false); // 접힘(fold)일 때 아래 줄 보임 = 입력칸 안에 초점
  const canUpload = !!convId || !!onPick, pickable = canUpload && !lite;
  const ta = useRef(null), fileIn = useRef(null), wrap = useRef(null);
  const desk = typeof window !== 'undefined' && typeof window.acoraDesktop?.voiceType === 'function';
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setMenu(null); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [menu]);
  useEffect(() => { setFiles([]); setMenu(null); }, [convId]);
  const shut = () => { setOpen(false); setMenu(null); };
  useEffect(() => { // 접힘: 바깥을 누르면 접음 (메뉴 항목을 눌러 초점이 사라진 뒤에도)
    if (!fold || !open) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) shut(); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [fold, open]);
  const addPart = (p) => setFiles((l) => [...l, { ...p, key: `${Date.now()}-${l.length}` }]);
  const slot = convId || attachKey; // 붙이는 길의 받는 열쇠
  useComposerDraft(slot ? `${lite ? 'btw:' : ''}${slot}` : '', text, setText);
  useEffect(() => { // 붙여넣기 대상 '입력칸' (S3·S4·A2): 이 대화로 온 조각 = 칩, 글 = 입력 글. 뜨기 전에 온 몫도 받음
    if (!slot || lite) return undefined;
    const take = (d) => { const k = KINDS[d.part?.type], p = k && k(d.part); if (p) addPart(p); if (typeof d.text === 'string' && d.text) setText(d.text); };
    const on = (e) => { const d = e.detail || {}; if (d.convId === slot) take(d); };
    attachLive.set(slot, (attachLive.get(slot) || 0) + 1);
    for (const d of attachWait.get(slot) || []) take(d);
    attachWait.delete(slot);
    window.addEventListener('acora:attach', on);
    return () => { window.removeEventListener('acora:attach', on); attachLive.set(slot, attachLive.get(slot) - 1); };
  }, [slot, lite]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mode: 대화 > agent > 앱 기본값 > ('claude' = 엔진 기본이면) 그 엔진의 기본 모드
  const agentMode = agent?.permMode || null;
  const baseMode = agentMode || (appMode !== 'claude' ? appMode : info?.defaults?.mode || '');
  const curMode = conv?.permMode || baseMode;
  const override = !!conv?.permMode;
  const putJson = (url, body) => api('PUT', url, { as: ME, ...body });
  const pickMode = (m) => { setMenu(null); const v = m && m !== baseMode ? m : null; if (!convId) { onPick?.({ permMode: v }); return; } putJson(`/api/convs/${convId}/mode`, { mode: v }).then(() => onChanged?.()).catch((e) => flash?.(t('composer.modeChangeFail', { v: e.reason || e.message }))); };
  useEffect(() => { // Mode 메뉴가 열려 있을 때 숫자 1~4
    if (menu !== 'mode') return undefined;
    const k = (e) => { const i = '1234'.indexOf(e.key); if (i >= 0) { e.preventDefault(); pickMode(MODE_ITEMS[i][0]); } if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  // 엔진 · 모델 · 생각 깊이 (이 대화만). 기본 = conv.aiBase (agent → 앱 기본값, 서버가 계산) → 엔진 자체 설정
  const models = info?.models || [];
  const baseModel = conv?.aiBase?.model || 'default', baseEffort = conv?.aiBase?.effort || info?.defaults?.effort || '';
  const curModelV = conv?.model || baseModel;
  const curModel = models.find((m) => m.value === curModelV) || (models.length ? { value: curModelV, name: curModelV, desc: '', efforts: models[0].efforts } : null);
  const efforts = curModel?.efforts || [];
  const curEffort = conv?.effort || baseEffort;
  const engs = (E.engines || []).filter((e) => e.installed), canEngine = !started && engs.length > 1;
  const putOpts = (body) => { setMenu(null); if (!convId) { onPick?.(body); return; } putJson(`/api/convs/${convId}/opts`, body).then(() => onChanged?.()).catch((e) => flash?.(t('composer.optsChangeFail', { v: e.reason || e.message }))); };
  // 사용량 (이번 주 기준 원) = 서버의 '마지막 사용량' 하나 (12-02 R2): 누르면 가진 값을 바로 그리고 뒤에서 새로 물음 → SSE ENGINE_USAGE로 그 자리 갱신. 언제 값인지 = 툴팁
  const weekly = info?.usage?.weekly?.percent, session = info?.usage?.session?.percent, usageAt = info?.usage?.at ? t('composer.usageAsOf', { when: when(info.usage.at) }) : '';
  // 명령·스킬: 입력이 '/이름'(띄어쓰기 전)일 때
  const slashQ = !lite && mode === 'text' && /^\/[^\s]*$/.test(text) ? text.slice(1).toLowerCase() : null;
  const cmds = slashQ === null ? [] : (info?.commands || []).filter((c) => c.name.toLowerCase().includes(slashQ)).slice(0, 8);
  const pickCmd = (c) => { setText(`/${c.name} `); ta.current?.focus(); };

  const upload = async (list) => {
    if (!canUpload) return;
    for (const f of [...list].slice(0, 10)) {
      if (f.size > 10 * 1024 * 1024) { flash?.(t('composer.fileTooBig', { name: f.name })); continue; }
      const key = `${Date.now()}-${f.name}`;
      if (!convId) { setFiles((l) => [...l, { key, type: 'file', name: f.name, file: f }]); continue; } // 대화 전: 보낼 때 올림
      setFiles((l) => [...l, { key, type: 'file', name: f.name, busy: true }]);
      try {
        const part = await uploadPart(convId, ME, f);
        setFiles((l) => l.map((x) => (x.key === key ? { key, ...part } : x)));
      } catch (e) { setFiles((l) => l.filter((x) => x.key !== key)); flash?.(t('composer.uploadFail', { name: f.name, v: e.reason || e.message })); }
    }
  };
  const ready = files.filter((f) => !f.busy); // 올리는 중인 것만 뺌 (조각은 종류마다 칸이 다름)
  const canSend = (!!text.trim() || ready.length > 0) && !files.some((f) => f.busy);
  const send = () => {
    if (!canSend) return;
    const parts = ready.map(({ key, busy, ...p }) => p); // eslint-disable-line no-unused-vars
    setFiles([]); onSend(text.trim(), parts);
  };
  const onKey = (e) => {
    if (cmds.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlashI((i) => (i + 1) % cmds.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSlashI((i) => (i - 1 + cmds.length) % cmds.length); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) { e.preventDefault(); pickCmd(cmds[Math.min(slashI, cmds.length - 1)]); return; }
    }
    if (e.key === 'u' && modKey(e)) { e.preventDefault(); fileIn.current?.click(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const onPaste = (e) => { // 파일·사진 = 올리기 · 복사한 조각(workflow 등, partToClip) = 칩 (A1) · 그 밖 = 보통 붙여넣기
    const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); upload(fs); return; }
    const s = e.clipboardData?.getData('text/plain') || '';
    const part = clipToPart(s); if (part) { e.preventDefault(); addPart(part); return; }
    if (s.length >= PASTE_ATTACH) { // 긴 글 = 인용 조각 (칩 미리보기·AI에게 펼치기 = 있는 quote 그대로)
      e.preventDefault();
      if (new TextEncoder().encode(s).length > PART_BYTES_MAX) { flash?.(t('composer.pasteTooLong', { v: PART_BYTES_MAX / 1024 })); return; }
      addPart(KINDS.quote({ text: s, source: t('composer.pastedSource') }));
    }
  };
  const onDrop = (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
  const voice = () => { ta.current?.focus(); window.acoraDesktop?.voiceType?.(); };
  const toggleMenu = (m) => { setMenu(menu === m ? null : m); if (m === 'usage' && menu !== 'usage' && !testMode()) loadInfo(eng, true); };
  const plan = mode === 'plan';
  useLayoutEffect(() => { // 펼침 목록 자리 (모든 cmp-menu 한 곳, 12-01 G2): 붙은 줄 위·아래 보이는 높이를 재서 넓은 쪽으로 · 최대 높이 = 그 높이 (넘치면 목록 안 스크롤)
    for (const el of wrap.current?.querySelectorAll('.cmp-menu') || []) {
      const at = el.offsetParent?.getBoundingClientRect(); if (!at) continue;
      let top = 0, bottom = window.innerHeight; // 보이는 범위 = 창 ∩ 잘라 내는 조상(overflow)
      for (let p = el.offsetParent.parentElement; p; p = p.parentElement) { if (getComputedStyle(p).overflowY !== 'visible') { const b = p.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); } }
      const up = at.top - top, down = bottom - at.bottom;
      el.dataset.side = down > up ? 'down' : 'up';
      el.style.setProperty('--cmp-room', `${Math.max(0, Math.floor(Math.max(up, down)) - 14)}px`); // 띄움 6 + 여백 8
    }
  }, [menu, cmds.length]);

  return (
    <div className={`cmp ${plan ? 'cmp-plan' : ''} ${fold && !open ? 'cmp-shut' : ''}`} ref={wrap} data-composer {...(fold ? { tabIndex: -1, 'data-cmp-open': open ? '1' : '0', onFocus: () => setOpen(true), onBlur: (e) => { if (e.relatedTarget && !wrap.current.contains(e.relatedTarget)) shut(); } } : {})} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div className={`aw-composer cv cmp-box ${plan ? 'pl-on' : ''}`}>
        <div className="cmp-field">
          {plan ? planEditor : <>
            {files.length > 0 && <div className="cmp-files" data-cmp-attach><PartList parts={files} srcOf={(p) => (convId && p.path && !p.busy ? draftFileUrl(convId, p.path, ME) : null)} onRemove={(p) => setFiles((l) => l.filter((x) => x.key !== p.key))} /></div>}
            <textarea ref={ta} id={inputId} rows={1} value={text} onChange={(e) => { setText(e.target.value); setSlashI(0); }} placeholder={placeholder} title={t('composer.inputTip')}
              onKeyDown={onKey} onPaste={onPaste} {...inputProps} />
          </>}
        </div>
        {!plan && (working ? <button className="aw-stopnow" data-stop aria-label={t('composer.stop')} title={t('composer.stop')} onClick={onStop}><span className="cmp-stop" /></button>
          : <button className="aw-send" aria-label={t('common.send')} title={t('common.send')} disabled={!canSend || inputProps.disabled} onClick={send} {...sendProps}><IconSend size={14} /></button>)}
        {plan && working && <button className="aw-stopnow" data-stop aria-label={t('composer.stop')} title={t('composer.stop')} onClick={onStop}><span className="cmp-stop" /></button>}
        {cmds.length > 0 && (
          <div className="cmp-menu cmp-slash" role="listbox" data-cmp-menu="slash">
            {cmds.map((c, i) => <button key={c.name} role="option" aria-selected={i === slashI} className={i === slashI ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pickCmd(c); }}><b>/{c.name}</b><span className="aw-ellipsis">{c.desc}</span></button>)}
          </div>
        )}
      </div>
      <div className="aw-composer-b cmp-bar">
        <button className="ib cmp-ib" data-cmp-plus aria-label={t('composer.addMenu')} title={t('composer.addMenu')} aria-haspopup="menu" aria-expanded={menu === 'plus'} onClick={() => toggleMenu('plus')}><IconPlus size={17} /></button>
        <button className={`ib cmp-ib cmp-wf ${plan ? 'on' : ''}`} data-mode-toggle data-mode={plan ? 'text' : 'plan'} aria-pressed={plan}
          title={plan ? t('composer.writeAsText') : t('composer.writeAsWorkflow')} aria-label={plan ? t('composer.writeAsText') : t('composer.writeAsWorkflow')} onClick={() => setMode(plan ? 'text' : 'plan')}>
          {plan ? <IconKeyboard size={17} /> : <IconFlow size={17} />}
        </button>
        {desk && <button className="ib cmp-ib" data-cmp-mic aria-label={t('composer.voiceInput')} title={t('composer.voiceInputTip')} onClick={voice}><IconMic size={16} /></button>}
        <span className="cmp-sp" />
        {pickable && <button className={`cmp-ib cmp-txt cmp-mode m-${curMode || 'none'}`} data-cmp-mode aria-haspopup="menu" aria-expanded={menu === 'mode'} title={t('composer.modeThisChat')} onClick={() => toggleMenu('mode')}>
          {MODE_NAME[curMode] || 'Mode'}{override && <span className="cmp-dot" title={t('composer.modeOverrideDot')} />}<IconDown size={12} /></button>}
        {pickable && curModel && <button className="cmp-ib cmp-txt" data-cmp-model aria-haspopup="menu" aria-expanded={menu === 'model'} title={curModel.desc || t('common.model')} onClick={() => toggleMenu('model')}>{curModel.value === 'default' ? (curModel.desc.split('·')[0].trim() || curModel.name) : curModel.name}</button>}
        {pickable && efforts.length > 0 && <button className="cmp-ib cmp-txt" data-cmp-effort aria-haspopup="menu" aria-expanded={menu === 'effort'} title={t('composer.thinkingDepth')} onClick={() => toggleMenu('effort')}>{EFFORT_NAME[curEffort] || t('composer.thinkingDepth')}</button>}
        {!lite && typeof weekly === 'number' && <button className="ib cmp-ib" data-cmp-usage aria-label={t('composer.usageWeekAria', { weekly })} title={[t('composer.usageWeekTip', { weekly }), typeof session === 'number' && t('composer.usage5hTip', { session }), usageAt].filter(Boolean).join(' · ')} onClick={() => toggleMenu('usage')}>
          <span className="cmp-ring" style={{ '--p': `${Math.min(100, Math.max(0, weekly))}%` }} aria-hidden="true" /></button>}

        {shownMenu === 'plus' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="plus" ref={menuBox} data-leaving={menuLeaving || undefined} style={{ left: 0 }}>
            <button role="menuitem" data-cmp-file onClick={() => { setMenu(null); fileIn.current?.click(); }}><IconClip size={15} /><span>{t('composer.menu.uploadFile')}</span><kbd>{kbd('Ctrl+U')}</kbd></button>
            {!lite && <button role="menuitem" data-cmp-cmd disabled={plan} onClick={() => { setMenu(null); setText('/'); setTimeout(() => ta.current?.focus(), 0); }}><IconSlash size={15} /><span>{t('composer.menu.commandsSkills')}</span><kbd>/</kbd></button>}
          </div>
        )}
        {shownMenu === 'mode' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="mode" ref={menuBox} data-leaving={menuLeaving || undefined} style={{ right: 0, width: 300 }}>
            <div className="cmp-mh">Mode</div>
            {MODE_ITEMS.map(([k, n, d], i) => (
              <button key={k} role="menuitemradio" aria-checked={curMode === k} className="cmp-mi" data-mode-pick={k} onClick={() => pickMode(k)}>
                <b>{n}</b>{curMode === k && <span className="cmp-ck"><IconCheck size={15} /></span>}<kbd>{i + 1}</kbd><small>{d}</small>
              </button>
            ))}
            <div className="cmp-mf"><span>{agentMode ? t('composer.modeFoot.agent', { v: MODE_NAME[agentMode] }) : appMode !== 'claude' ? t('composer.modeFoot.app', { v: MODE_NAME[appMode] || appMode }) : t('composer.modeFoot.engine', { engineLabel: engineLabel(E.engines, eng) })}</span>
              {override && <button data-mode-reset onClick={() => pickMode(null)}>{t('composer.modeFoot.reset')}</button>}</div>
          </div>
        )}
        {shownMenu === 'model' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="model" ref={menuBox} data-leaving={menuLeaving || undefined} style={{ right: 60, width: 300 }}>
            {canEngine && <>
              <div className="cmp-mh">{t('composer.engineThisChat')}</div>
              {engs.map((e) => (
                <button key={e.id} role="menuitemradio" aria-checked={eng === e.id} className="cmp-mi" data-cmp-engine={e.id} onClick={() => eng !== e.id && putOpts({ engine: e.id })}>
                  <b>{e.label}</b>{eng === e.id && <span className="cmp-ck"><IconCheck size={15} /></span>}
                </button>
              ))}
            </>}
            <div className="cmp-mh" data-cmp-engine-name>{t('composer.engineModel', { engineLabel: engineLabel(E.engines, eng) })}</div>
            {models.map((m) => (
              <button key={m.value} role="menuitemradio" aria-checked={curModelV === m.value} className="cmp-mi" onClick={() => putOpts({ model: m.value === baseModel ? null : m.value })}>
                <b>{m.name}</b>{curModelV === m.value && <span className="cmp-ck"><IconCheck size={15} /></span>}<small>{m.desc}</small>
              </button>
            ))}
            {conv?.model && <div className="cmp-mf"><span /><button data-cmp-model-reset onClick={() => putOpts({ model: null })}>{t('composer.modeFoot.reset')}</button></div>}
          </div>
        )}
        {shownMenu === 'effort' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="effort" ref={menuBox} data-leaving={menuLeaving || undefined} style={{ right: 30, width: 220 }}>
            <div className="cmp-mh">{t('composer.depthThisChat')}</div>
            {efforts.map((e) => (
              <button key={e} role="menuitemradio" aria-checked={curEffort === e} className="cmp-mi" onClick={() => putOpts({ effort: e === baseEffort ? null : e })}>
                <b>{EFFORT_NAME[e] || e}</b>{curEffort === e && <span className="cmp-ck"><IconCheck size={15} /></span>}
              </button>
            ))}
            {conv?.effort && <div className="cmp-mf"><span /><button onClick={() => putOpts({ effort: null })}>{t('composer.modeFoot.reset')}</button></div>}
          </div>
        )}
        {shownMenu === 'usage' && (
          <div className="cmp-menu cmp-up cmp-usage" data-cmp-menu="usage" title={usageAt} ref={menuBox} data-leaving={menuLeaving || undefined} style={{ right: 0, width: 260 }}>
            {[[t('composer.usage.5h'), info?.usage?.session], [t('composer.usage.week'), info?.usage?.weekly]].filter(([, u]) => u).map(([l, u]) => (
              <div key={l} className="cmp-ub"><div className="cmp-ul"><span>{l}</span><b>{u.percent}%</b></div><div className="cmp-ubar"><i style={{ width: `${Math.min(100, u.percent)}%` }} /></div><small>{resetIn(u.resetsAt)}</small></div>
            ))}
          </div>
        )}
        <input ref={fileIn} type="file" multiple hidden onChange={(e) => { upload(e.target.files || []); e.target.value = ''; }} />
      </div>
    </div>
  );
}
