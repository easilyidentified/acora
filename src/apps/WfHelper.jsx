import React, { useEffect, useRef, useState } from 'react';
import { api } from '../slots/awUtil.js';
import { IconBookmark, IconClock, IconPlay, IconSend, IconSpark, IconX } from '../slots/icons.jsx';
import { timeText, timeTip } from '../../shared/wfpack.mjs';
import { useStickToBottom } from '../slots/useStickToBottom.js';

/**
 * Workflow 도우미 (11-27 I단계): 검색칸 옆 AI 아이콘 → 작은 대화창. 기록은 사람마다 하나로 이어짐 (server/wfhelper.mjs)
 * AI가 고른 workflow = 카드 → [열기](오른쪽 패널) · 저장 · [바로 써보기](agent 고르기). AI는 아무것도 바꾸지 않음
 * scope = 'local'(내 Workflows) | 'comm'(Community 목록, 기록 따로). Community는 받기 전이라 [열기]만 (onSave·onTry 없음 → 버튼 없음)
 * selector: [data-wf-ai] [data-wf-helper] [data-wfh-msg=<id>][data-role] [data-wfh-pick=<id>] [data-wfh-open] [data-wfh-save][aria-pressed] [data-wfh-try] [data-wfh-input] [data-wfh-send] [data-wfh-busy]
 */
export default function WfHelper({ ME, scope = 'local', items, saved = [], onOpen, onSave, onTry, onClose }) {
  const q = `as=${encodeURIComponent(ME)}${scope === 'comm' ? '&scope=comm' : ''}`;
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inp = useRef(null);
  const [box, toBottom] = useStickToBottom(); // 맨 아래에 붙어 있을 때만 따라감 (v4 R1)
  useEffect(() => { api('GET', `/api/wf-helper?${q}`).then((d) => setMsgs(d.messages || [])).catch((e) => { setMsgs([]); setErr(`기록을 불러오지 못했어요 (${e.reason || e.message})`); }); }, [q]);
  useEffect(() => { inp.current?.focus(); }, []);
  const send = async () => {
    const t = text.trim(); if (!t || busy) return;
    setBusy(true); setErr(''); setText(''); toBottom();
    setMsgs((m) => [...(m || []), { id: `tmp-${Date.now()}`, role: 'user', text: t }]);
    try { const d = await api('POST', '/api/wf-helper', { as: ME, text: t, scope }); setMsgs((m) => [...m, d.message]); }
    catch (e) { setErr(e.message); api('GET', `/api/wf-helper?${q}`).then((d) => setMsgs(d.messages || [])).catch(() => {}); }
    finally { setBusy(false); inp.current?.focus(); }
  };
  return (
    <div className="wfh" data-wf-helper role="dialog" aria-label="Workflow 도우미" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="wfh-h"><IconSpark size={15} /><b>Workflow 도우미</b><span className="wfp-fill" /><button className="ib bi-x" title="닫기" onClick={onClose}><IconX size={13} /></button></div>
      <div className="wfh-list" ref={box}>
        {msgs === null ? <div className="wfp-muted">불러오는 중</div> : !msgs.length && <div className="wfh-hint">어떤 일을 맡기고 싶은지 말해 보세요</div>}
        {(msgs || []).map((m) => (
          <div key={m.id} className={`wfh-m ${m.role === 'user' ? 'me' : ''} ${m.error ? 'err' : ''}`} data-wfh-msg={m.id} data-role={m.role}>
            <div className="wfh-b">{m.text}</div>
            {m.picks?.map((id) => { const p = items.find((x) => x.id === id); if (!p) return null; const on = saved.includes(id); return (
              <div key={id} className="wfh-card" data-wfh-pick={id}>
                <div className="wfh-ct"><b>{p.title}</b><span className="wfp-time" title={timeTip(p)}><IconClock size={11} />{timeText(p)}</span></div>
                <div className="wfh-acts">
                  <button className="aw-btn" data-wfh-open title="오른쪽에 자세히 보기" onClick={() => onOpen(p)}>열기</button>
                  {onSave && <button className={`ib wfp-icb ${on ? 'on' : ''}`} data-wfh-save aria-pressed={on} title={on ? '저장 풀기' : '저장 (Saved 탭에 고정)'} aria-label="저장" onClick={() => onSave(p, !on)}><IconBookmark size={14} /></button>}
                  {onTry && <button className="aw-btn pri" data-wfh-try title="agent 골라 바로 시작" onClick={() => onTry(p)}><IconPlay size={12} />바로 써보기</button>}
                </div>
              </div>
            ); })}
          </div>
        ))}
        {busy && <div className="wfh-m" data-wfh-busy><div className="wfh-b wfh-dots"><span /><span /><span /></div></div>}
      </div>
      {err && <div className="wfp-err">{err}</div>}
      <div className="wfh-in">
        <textarea ref={inp} data-wfh-input rows={1} placeholder="예: 회의 끝나고 할 일 정리" aria-label="도우미에게 보낼 말" value={text} maxLength={1000}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button className="aw-btn pri wfh-send" data-wfh-send title="보내기 (Enter)" aria-label="보내기" disabled={!text.trim() || busy} onClick={send}><IconSend size={14} /></button>
      </div>
    </div>
  );
}
