import React, { useEffect, useRef, useState } from 'react';
import { api, uiHeaders, testMode } from './awUtil.js';
import { IconSend, IconPlus, IconFlow, IconKeyboard, IconMic, IconClip, IconSlash, IconCheck, IconDown, IconX } from './icons.jsx';
import './composer.css';

/**
 * 입력칸 (11-27 C단계, Claude Code 앱처럼 최소화). Agent 대화 · Bots · 아티팩트 패널 대화 공용
 *   [입력칸 ↵]
 *   + · workflow · 음성 ………… Mode ▾ · 모델 ▾ · 생각 깊이 ▾ · 사용량   (11-27 사용자 정정: workflow 아이콘은 가운데, Mode는 오른쪽)
 * - workflow 전환: 아래 줄 + 오른쪽. 누르면 workflow(단계 계획) 편집기, 같은 자리 아이콘이 키보드로 → 누르면 다시 글 (기본 = 글)
 *   켜면 위 상자(캔버스)만 넓어지고 아래 줄은 그대로
 *   data-mode = 누르면 갈 쪽 ('plan'|'text') · data-mode-toggle aria-pressed = workflow 켜짐
 * - +: 파일·사진 올리기(Ctrl+U, 붙여넣기·끌어 놓기도) → POST /api/convs/:id/files → 보낼 때 글 끝에 경로 · 명령·스킬(/) 목록 (Claude Code initialize의 commands)
 * - 음성: 바탕화면 앱에서만 (Windows 음성 입력 Win+H, desktop/main.cjs voiceType)
 * - Mode(대화) · 모델 · 생각 깊이: 이 대화만 (PUT /api/convs/:id/mode · /opts). 고르지 않으면 agent → 앱 기본값 → 내 Claude Code 설정
 * - 모델·생각 깊이·명령·사용량·기본값 = GET /api/claude/info (Claude Code가 주는 값). 못 받으면 그 버튼만 숨김
 * 선택자: [data-composer] [data-mode-toggle] [data-cmp-plus] [data-cmp-file] [data-cmp-mic] [data-cmp-mode] [data-cmp-model] [data-cmp-effort] [data-cmp-usage] [data-cmp-menu=plus|mode|model|effort|usage|slash] [data-cmp-attach]
 */
export const MODE_ITEMS = [['auto', 'Auto', 'Claude가 권한 판단을 맡음'], ['manual', 'Manual', '바꾸기 전에 항상 묻기'], ['acceptEdits', 'Accept edits', '파일 수정은 모두 자동 허용'], ['plan', 'Plan', '바꾸기 전에 계획부터']];
const MODE_NAME = Object.fromEntries(MODE_ITEMS.map(([k, n]) => [k, n]));
const EFFORT_NAME = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

// Claude 정보 (앱 전체 한 번, 사용량은 메뉴 열 때 새로)
let infoP = null, infoV = null;
const subs = new Set();
const setInfo = (v) => { infoV = v; subs.forEach((f) => f(v)); };
export const loadClaudeInfo = (fresh = false) => {
  if (!fresh && infoP) return infoP;
  infoP = api('GET', `/api/claude/info${fresh ? '?fresh=1' : ''}`).then((d) => { if (d?.ok) setInfo(d); return infoV; }).catch(() => infoV);
  return infoP;
};
if (typeof window !== 'undefined') window.addEventListener('acora:test-claude-info', (e) => setInfo(e.detail)); // 시험 고리 (진짜 claude 없이)
function useClaudeInfo() {
  const [v, setV] = useState(infoV);
  useEffect(() => { subs.add(setV); if (!testMode()) loadClaudeInfo(); return () => subs.delete(setV); }, []);
  return v;
}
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
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(file); });
const resetIn = (iso) => { const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return ''; const h = Math.floor(ms / 3600000); return h >= 24 ? `${Math.floor(h / 24)}일 뒤 초기화` : h ? `${h}시간 뒤 초기화` : `${Math.ceil(ms / 60000)}분 뒤 초기화`; };

export default function Composer({ convId, conv, agent, ME, mode, setMode, text, setText, onSend, onStop, working, placeholder, planEditor, flash, inputId, inputProps = {}, sendProps = {}, onChanged }) {
  const info = useClaudeInfo(), appMode = useAppMode();
  const [menu, setMenu] = useState(null); // 'plus'|'mode'|'model'|'effort'|'usage'
  const [files, setFiles] = useState([]); // [{name, path?, busy}]
  const [slashI, setSlashI] = useState(0);
  const ta = useRef(null), fileIn = useRef(null), wrap = useRef(null);
  const desk = typeof window !== 'undefined' && typeof window.acoraDesktop?.voiceType === 'function';
  useEffect(() => {
    if (!menu) return undefined;
    const down = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setMenu(null); };
    document.addEventListener('mousedown', down); return () => document.removeEventListener('mousedown', down);
  }, [menu]);
  useEffect(() => { setFiles([]); setMenu(null); }, [convId]);

  // Mode: 대화 > agent > 앱 기본값 > (claude면) 내 Claude Code 설정
  const agentMode = agent?.permMode || null;
  const baseMode = agentMode || (appMode !== 'claude' ? appMode : info?.defaults?.mode || '');
  const curMode = conv?.permMode || baseMode;
  const override = !!conv?.permMode;
  const putJson = async (url, body) => api('PUT', url, { as: ME, ...body }, await uiHeaders());
  const pickMode = (m) => { setMenu(null); if (!convId) return; putJson(`/api/convs/${convId}/mode`, { mode: m && m !== baseMode ? m : null }).then(() => onChanged?.()).catch((e) => flash?.(`Mode를 바꾸지 못했어요 (${e.reason || e.message})`)); };
  useEffect(() => { // Mode 메뉴가 열려 있을 때 숫자 1~4
    if (menu !== 'mode') return undefined;
    const k = (e) => { const i = '1234'.indexOf(e.key); if (i >= 0) { e.preventDefault(); pickMode(MODE_ITEMS[i][0]); } if (e.key === 'Escape') setMenu(null); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  // 모델 · 생각 깊이 (이 대화만)
  const models = info?.models || [];
  const curModelV = conv?.model || 'default';
  const curModel = models.find((m) => m.value === curModelV) || models[0] || null;
  const efforts = curModel?.efforts || [];
  const curEffort = conv?.effort || info?.defaults?.effort || '';
  const putOpts = (body) => { setMenu(null); if (!convId) return; putJson(`/api/convs/${convId}/opts`, body).then(() => onChanged?.()).catch((e) => flash?.(`바꾸지 못했어요 (${e.reason || e.message})`)); };
  // 사용량 (이번 주 기준 원)
  const weekly = info?.usage?.weekly?.percent, session = info?.usage?.session?.percent;
  // 명령·스킬: 입력이 '/이름'(띄어쓰기 전)일 때
  const slashQ = mode === 'text' && /^\/[^\s]*$/.test(text) ? text.slice(1).toLowerCase() : null;
  const cmds = slashQ === null ? [] : (info?.commands || []).filter((c) => c.name.toLowerCase().includes(slashQ)).slice(0, 8);
  const pickCmd = (c) => { setText(`/${c.name} `); ta.current?.focus(); };

  const upload = async (list) => {
    if (!convId) return;
    for (const f of [...list].slice(0, 10)) {
      if (f.size > 10 * 1024 * 1024) { flash?.(`${f.name}: 10MB까지 올릴 수 있어요`); continue; }
      const key = `${Date.now()}-${f.name}`;
      setFiles((l) => [...l, { key, name: f.name, busy: true }]);
      try {
        const r = await api('POST', `/api/convs/${convId}/files`, { as: ME, name: f.name, data: await toB64(f) }, await uiHeaders());
        setFiles((l) => l.map((x) => (x.key === key ? { ...x, busy: false, path: r.path, name: r.name } : x)));
      } catch (e) { setFiles((l) => l.filter((x) => x.key !== key)); flash?.(`${f.name}을(를) 올리지 못했어요 (${e.reason || e.message})`); }
    }
  };
  const ready = files.filter((f) => f.path);
  const canSend = (!!text.trim() || ready.length > 0) && !files.some((f) => f.busy);
  const send = () => {
    if (!canSend) return;
    const t = text.trim() || '첨부한 파일을 봐 줘';
    const body = ready.length ? `${t}\n\n첨부:\n${ready.map((f) => `- ${f.path}`).join('\n')}` : t;
    setFiles([]); onSend(body);
  };
  const onKey = (e) => {
    if (cmds.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlashI((i) => (i + 1) % cmds.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSlashI((i) => (i - 1 + cmds.length) % cmds.length); return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) { e.preventDefault(); pickCmd(cmds[Math.min(slashI, cmds.length - 1)]); return; }
    }
    if (e.key === 'u' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); fileIn.current?.click(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  const onPaste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
  const onDrop = (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
  const voice = () => { ta.current?.focus(); window.acoraDesktop?.voiceType?.(); };
  const toggleMenu = (m) => { setMenu(menu === m ? null : m); if (m === 'usage' && menu !== 'usage' && !testMode()) loadClaudeInfo(true); };
  const plan = mode === 'plan';

  return (
    <div className={`cmp ${plan ? 'cmp-plan' : ''}`} ref={wrap} data-composer onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div className={`aw-composer cv cmp-box ${plan ? 'pl-on' : ''}`}>
        <div className="cmp-field">
          {plan ? planEditor : <>
            {files.length > 0 && <div className="cmp-files">{files.map((f) => (
              <span key={f.key} className={`cmp-file ${f.busy ? 'busy' : ''}`} data-cmp-attach title={f.path || f.name}><IconClip size={12} /><span className="aw-ellipsis">{f.name}</span>
                <button aria-label="빼기" title="빼기" onClick={() => setFiles((l) => l.filter((x) => x.key !== f.key))}><IconX size={11} /></button></span>))}</div>}
            <textarea ref={ta} id={inputId} rows={1} value={text} onChange={(e) => { setText(e.target.value); setSlashI(0); }} placeholder={placeholder} title="Enter 보내기 · Shift+Enter 줄바꿈 · / 명령"
              onKeyDown={onKey} onPaste={onPaste} {...inputProps} />
          </>}
        </div>
        {!plan && (working ? <button className="aw-stopnow" data-stop aria-label="멈춤" title="멈춤" onClick={onStop}><span className="cmp-stop" /></button>
          : <button className="aw-send" aria-label="보내기" title="보내기" disabled={!canSend || inputProps.disabled} onClick={send} {...sendProps}><IconSend size={14} /></button>)}
        {plan && working && <button className="aw-stopnow" data-stop aria-label="멈춤" title="멈춤" onClick={onStop}><span className="cmp-stop" /></button>}
        {cmds.length > 0 && (
          <div className="cmp-menu cmp-slash" role="listbox" data-cmp-menu="slash">
            {cmds.map((c, i) => <button key={c.name} role="option" aria-selected={i === slashI} className={i === slashI ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pickCmd(c); }}><b>/{c.name}</b><span className="aw-ellipsis">{c.desc}</span></button>)}
          </div>
        )}
      </div>
      <div className="aw-composer-b cmp-bar">
        <button className="cmp-ib" data-cmp-plus aria-label="파일·명령 추가" title="파일·명령 추가" aria-expanded={menu === 'plus'} onClick={() => toggleMenu('plus')}><IconPlus size={17} /></button>
        <button className={`cmp-ib cmp-wf ${plan ? 'on' : ''}`} data-mode-toggle data-mode={plan ? 'text' : 'plan'} aria-pressed={plan}
          title={plan ? '글로 쓰기' : 'workflow로 쓰기'} aria-label={plan ? '글로 쓰기' : 'workflow로 쓰기'} onClick={() => setMode(plan ? 'text' : 'plan')}>
          {plan ? <IconKeyboard size={17} /> : <IconFlow size={17} />}
        </button>
        {desk && <button className="cmp-ib" data-cmp-mic aria-label="음성 입력" title="음성 입력 (Windows 음성 입력)" onClick={voice}><IconMic size={16} /></button>}
        <span className="cmp-sp" />
        {convId && <button className={`cmp-ib cmp-txt cmp-mode m-${curMode || 'none'}`} data-cmp-mode aria-haspopup="menu" aria-expanded={menu === 'mode'} title="Mode (이 대화)" onClick={() => toggleMenu('mode')}>
          {MODE_NAME[curMode] || 'Mode'}{override && <span className="cmp-dot" title="이 대화만 다른 Mode" />}<IconDown size={12} /></button>}
        {convId && curModel && <button className="cmp-ib cmp-txt" data-cmp-model aria-haspopup="menu" aria-expanded={menu === 'model'} title={curModel.desc || '모델'} onClick={() => toggleMenu('model')}>{curModel.value === 'default' ? (curModel.desc.split('·')[0].trim() || curModel.name) : curModel.name}</button>}
        {convId && efforts.length > 0 && <button className="cmp-ib cmp-txt" data-cmp-effort aria-haspopup="menu" aria-expanded={menu === 'effort'} title="생각 깊이" onClick={() => toggleMenu('effort')}>{EFFORT_NAME[curEffort] || '생각 깊이'}</button>}
        {typeof weekly === 'number' && <button className="cmp-ib" data-cmp-usage aria-label={`사용량 이번 주 ${weekly}%`} title={`이번 주 ${weekly}%${typeof session === 'number' ? ` · 5시간 ${session}%` : ''}`} onClick={() => toggleMenu('usage')}>
          <span className="cmp-ring" style={{ '--p': `${Math.min(100, Math.max(0, weekly))}%` }} aria-hidden="true" /></button>}

        {menu === 'plus' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="plus" style={{ left: 0 }}>
            <button role="menuitem" data-cmp-file onClick={() => { setMenu(null); fileIn.current?.click(); }}><IconClip size={15} /><span>파일·사진 올리기</span><kbd>Ctrl+U</kbd></button>
            <button role="menuitem" data-cmp-cmd disabled={plan} onClick={() => { setMenu(null); setText('/'); setTimeout(() => ta.current?.focus(), 0); }}><IconSlash size={15} /><span>명령·스킬</span><kbd>/</kbd></button>
          </div>
        )}
        {menu === 'mode' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="mode" style={{ right: 0, width: 300 }}>
            <div className="cmp-mh">Mode</div>
            {MODE_ITEMS.map(([k, n, d], i) => (
              <button key={k} role="menuitemradio" aria-checked={curMode === k} className="cmp-mi" data-mode-pick={k} onClick={() => pickMode(k)}>
                <b>{n}</b>{curMode === k && <span className="cmp-ck"><IconCheck size={15} /></span>}<kbd>{i + 1}</kbd><small>{d}</small>
              </button>
            ))}
            <div className="cmp-mf"><span>{agentMode ? `agent 기본: ${MODE_NAME[agentMode]}` : appMode !== 'claude' ? `앱 기본: ${MODE_NAME[appMode] || appMode}` : 'Claude Code 설정을 따름'}</span>
              {override && <button data-mode-reset onClick={() => pickMode(null)}>기본 따르기</button>}</div>
          </div>
        )}
        {menu === 'model' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="model" style={{ right: 60, width: 300 }}>
            <div className="cmp-mh">모델 · 이 대화</div>
            {models.map((m) => (
              <button key={m.value} role="menuitemradio" aria-checked={curModelV === m.value} className="cmp-mi" onClick={() => putOpts({ model: m.value === 'default' ? null : m.value })}>
                <b>{m.name}</b>{curModelV === m.value && <span className="cmp-ck"><IconCheck size={15} /></span>}<small>{m.desc}</small>
              </button>
            ))}
          </div>
        )}
        {menu === 'effort' && (
          <div className="cmp-menu cmp-up" role="menu" data-cmp-menu="effort" style={{ right: 30, width: 220 }}>
            <div className="cmp-mh">생각 깊이 · 이 대화</div>
            {efforts.map((e) => (
              <button key={e} role="menuitemradio" aria-checked={curEffort === e} className="cmp-mi" onClick={() => putOpts({ effort: e === info?.defaults?.effort && !conv?.effort ? null : e })}>
                <b>{EFFORT_NAME[e] || e}</b>{curEffort === e && <span className="cmp-ck"><IconCheck size={15} /></span>}
              </button>
            ))}
            {conv?.effort && <div className="cmp-mf"><span /><button onClick={() => putOpts({ effort: null })}>기본 따르기</button></div>}
          </div>
        )}
        {menu === 'usage' && (
          <div className="cmp-menu cmp-up cmp-usage" data-cmp-menu="usage" style={{ right: 0, width: 260 }}>
            {[['5시간', info?.usage?.session], ['이번 주', info?.usage?.weekly]].filter(([, u]) => u).map(([l, u]) => (
              <div key={l} className="cmp-ub"><div className="cmp-ul"><span>{l}</span><b>{u.percent}%</b></div><div className="cmp-ubar"><i style={{ width: `${Math.min(100, u.percent)}%` }} /></div><small>{resetIn(u.resetsAt)}</small></div>
            ))}
          </div>
        )}
        <input ref={fileIn} type="file" multiple hidden onChange={(e) => { upload(e.target.files || []); e.target.value = ''; }} />
      </div>
    </div>
  );
}
