import React, { useState } from 'react';
import { api, uiHeaders } from './awUtil.js';
import { IconChat, IconCheck, IconSend } from './icons.jsx';
import './question.css';

/**
 * 만들기 전 질문 카드 (대화 · 아티팩트 패널 공용, docs/specs/batch-night-2.md [다])
 * a = 승인 기록 {id, tool:'AskUserQuestion', questions:[{question, header, multiSelect, options:[{label, description}]}], status, answers?}
 * 질문마다 보기 버튼(여러 개 고르기 지원) + [직접 입력] + [보내기]. 권장 보기 = 라벨에 '(권장)' 또는 첫 보기 → 표시만 다름. 보기 설명은 툴팁만
 * 보내기 = POST /api/approvals/:id/answer {as, answers:{질문: '라벨, 라벨, 직접 입력 글'}} (사람만·바탕화면 앱만: 화면 비밀값 머리 uiHeaders)
 * 끝난 질문(status 'answered')은 고른 답을 읽기 전용으로 보여 줌 (대화를 다시 열어도 남음)
 * selector: .qc[data-question] · [data-qc-opt] · [data-qc-custom-btn] · [data-qc-custom] · [data-qc-send] · [data-qc-answer]
 */
export const answerQuestion = async (id, answers, as) => api('POST', `/api/approvals/${encodeURIComponent(id)}/answer`, { as, answers }, await uiHeaders());

// 대화 글 + 답한 질문을 시간순으로 섞음 → [{m} | {q}]. 대기 중 질문은 호출 쪽이 맨 아래에 그림
export const withAnswered = (messages, approvals) => [
  ...messages.map((m) => ({ m, at: m.createdAt || '9' })),
  ...(approvals || []).filter((a) => a.questions?.length && a.status === 'answered').map((q) => ({ q, at: q.createdAt || '' })),
].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));

const kOf = (q) => q.key ?? q.question; // 답의 열쇠 (서버가 준 원래 질문 글)
const isRec =(o, i) => /\(권장\)|\(추천\)/.test(o.label) || (i === 0 && !/\(권장\)|\(추천\)/.test(o.label));

export default function QuestionCard({ a, as, onDone, flash }) {
  const qs = a.questions || [];
  const [sel, setSel] = useState({});    // 질문 → 고른 라벨 배열
  const [cus, setCus] = useState({});    // 질문 → 직접 입력 글 (null/없음 = 안 씀)
  const [busy, setBusy] = useState(false);
  const done = a.status === 'answered';
  const pick = (q, label) => setSel((s) => {
    const cur = s[kOf(q)] || [];
    const next = q.multiSelect ? (cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]) : [label];
    return { ...s, [kOf(q)]: next };
  });
  const onOpt = (q, label) => { pick(q, label); if (!q.multiSelect) setCus((c) => ({ ...c, [kOf(q)]: null })); };
  const onCustom = (q) => {
    if (cus[kOf(q)] != null) { setCus((c) => ({ ...c, [kOf(q)]: null })); return; }
    setCus((c) => ({ ...c, [kOf(q)]: '' }));
    if (!q.multiSelect) setSel((s) => ({ ...s, [kOf(q)]: [] }));
  };
  const val = (q) => [...(sel[kOf(q)] || []), (cus[kOf(q)] || '').trim()].filter(Boolean);
  const ready = qs.length > 0 && qs.every((q) => val(q).length);
  const send = async () => {
    if (busy || !ready) return; setBusy(true);
    try { await answerQuestion(a.id, Object.fromEntries(qs.map((q) => [kOf(q), val(q).join(', ')])), as); onDone?.(); }
    catch (e) { flash?.(e.status === 409 ? '이미 끝난 질문이에요' : `보내지 못했어요 (${e.reason || e.message})`); onDone?.(); }
    finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="qc done" data-question={a.id} data-qc-done role="group" aria-label="질문과 답">
        {qs.map((q, qi) => (
          <div className="qc-q" key={qi}>
            <div className="qc-t">{q.question}</div>
            <div className="qc-a" data-qc-answer><IconCheck size={13} /><span>{a.answers?.[kOf(q)] || ''}</span></div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="qc" data-question={a.id} role="group" aria-label="AI의 질문">
      {qs.map((q, qi) => (
        <div className="qc-q" key={qi}>
          <div className="qc-h"><span className="qc-ic"><IconChat size={14} /></span>{q.header && <span className="qc-hd">{q.header}</span>}</div>
          <div className="qc-t">{q.question}</div>
          <div className="qc-opts">
            {q.options.map((o, i) => (
              <button key={o.label} type="button" className={`qc-opt ${isRec(o, i) ? 'rec' : ''} ${(sel[kOf(q)] || []).includes(o.label) ? 'on' : ''}`} data-qc-opt data-rec={isRec(o, i) ? '1' : '0'}
                aria-pressed={(sel[kOf(q)] || []).includes(o.label)} title={o.description || o.label} disabled={busy} onClick={() => onOpt(q, o.label)}>{o.label}</button>
            ))}
            <button type="button" className={`qc-opt ${cus[kOf(q)] != null ? 'on' : ''}`} data-qc-custom-btn aria-pressed={cus[kOf(q)] != null} title="직접 입력" disabled={busy} onClick={() => onCustom(q)}>직접 입력</button>
          </div>
          {cus[kOf(q)] != null && (
            <input className="qc-in" data-qc-custom autoFocus maxLength={300} value={cus[kOf(q)]} disabled={busy} onChange={(e) => setCus((c) => ({ ...c, [kOf(q)]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }} />
          )}
        </div>
      ))}
      <div className="qc-acts">
        <button className="aw-btn pri" data-qc-send disabled={busy || !ready} title="보내기" onClick={send}><IconSend size={13} />보내기</button>
      </div>
    </div>
  );
}
