import React, { lazy, Suspense, useMemo, useState } from 'react';
import { api } from './awUtil.js';
import { ArrowUp, Check } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { ASK_CARD, AskHead, PILL, PILL_MAIN } from './ApprovalCard.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 만들기 전 질문 카드 (대화 · 아티팩트 패널 공용, docs/specs/batch-night-2.md [다])
 * a = 승인 기록 {id, tool:'mcp__acora__ask_user', questions:[{question, header, multiSelect, options:[{label, description}]}], status, answers?}
 * 질문마다 보기 버튼(여러 개 고르기 지원) + [직접 입력] + [보내기]. 권장 보기 = 라벨에 '(권장)' 또는 첫 보기 → 표시만 다름. 보기 설명은 툴팁만
 * 보내기 = POST /api/approvals/:id/answer {as, answers:{질문: '라벨, 라벨, 직접 입력 글'}} (사람만·바탕화면 앱만: 화면 비밀값 머리는 api()가 붙임)
 * 끝난 질문(status 'answered')은 고른 답을 읽기 전용으로 보여 줌 (대화를 다시 열어도 남음)
 * v6 U7a: 양식 질문 a.form = {title, header?, fields:[{key, label, type: text|long|number|choice|multi|check, options?, value?}], submit?} (questions 대신)
 *   칸 그림 = 대화 속 양식과 같은 생성형 UI 양식 (UiBlock form 묶음, 긴 글 = md 글 칸) · 답 = {칸 key: 값} (multi = 목록, check = 참·거짓) · 끝난 카드 = 칸 이름 → 값
 *   질문 카드는 시간 상한 없음 (서버가 취소하지 않음, 답·거절·중단까지)
 * onSend (T5 V5): 대화 속 고르기·일정 고르기 요소가 같은 보기 카드를 씀 → 답은 대화로 (승인 API 대신)
 * selector: [data-question] · [data-qc-opt] · [data-qc-custom-btn] · [data-qc-custom] · [data-qc-send] · [data-qc-answer] · [data-qc-form] [data-qc-field=key]
 */
const UiBlock = lazy(() => import('../genui/UiBlock.jsx')); // 생성형 UI (처음 쓸 때만 불러옴, 채팅 위젯과 같은 부품)
// 질문 카드로 그릴 승인 기록 (보기 질문 · 양식 질문). 나머지는 승인 카드
export const isQuestion = (a) => !!(a.questions?.length || a.form?.fields?.length);
export const answerQuestion = (id, answers, as) => api('POST', `/api/approvals/${encodeURIComponent(id)}/answer`, { as, answers });

// 대화 글 + 답한 질문 + 고른 승인(한 줄, ApprovalCard)을 시간순으로 섞음 → [{m} | {q} | {apv}]. 대기 중 카드는 호출 쪽이 맨 아래에 그림
export const withAnswered = (messages, approvals) => [
  ...messages.map((m) => ({ m, at: m.createdAt || '9' })),
  ...(approvals || []).filter((a) => isQuestion(a) && a.status === 'answered').map((q) => ({ q, at: q.createdAt || '' })),
  ...(approvals || []).filter((a) => !isQuestion(a) && (a.status === 'allowed' || a.status === 'denied')).map((apv) => ({ apv, at: apv.createdAt || '' })),
].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));

const kOf = (q) => q.key ?? q.question; // 답의 열쇠 (서버가 준 원래 질문 글)
const isRec =(o, i) => /\(권장\)|\(추천\)/.test(o.label) || (i === 0 && !/\(권장\)|\(추천\)/.test(o.label));

// 답을 마친 카드 = 주의 색 없이 옅은 상자 (기다림이 끝남)
const DONE_CARD = 'flex flex-col rounded-2xl bg-tint p-4 text-[14px] text-ink';
const Q_TEXT = 'text-[15px] leading-[1.5] font-semibold break-words text-ink';
export default function QuestionCard(props) { return props.a.form ? <FormCard {...props} /> : <ChoiceCard {...props} />; }

const shown = (v) => (Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? t('questionCard.yes') : t('questionCard.no')) : String(v ?? ''));
// 양식 질문: 머리(AI가 쓴 짧은 이름) · 제목 · 칸 · [보내기]. 칸 값은 생성형 UI 양식의 값 (고르기 하나 = 글 하나로 보냄)
function FormCard({ a, as, onDone, flash }) {
  const f = a.form, done = a.status === 'answered';
  const [busy, setBusy] = useState(false);
  const raw = useMemo(() => JSON.stringify({ bundle: 'form', fields: f.fields, submit: f.submit || t('common.send') }), [f]);
  const send = async (vals) => {
    if (busy) return; setBusy(true);
    const ans = Object.fromEntries(Object.entries(vals).map(([k, v], i) => [k, f.fields[i]?.type === 'choice' && Array.isArray(v) ? v[0] ?? '' : v]));
    try { await answerQuestion(a.id, ans, as); onDone?.(); }
    catch (e) { flash?.(e.status === 409 ? t('questionCard.alreadyDone') : t('questionCard.sendFail', { v: e.reason || e.message })); onDone?.(); }
    finally { setBusy(false); }
  };
  return (
    <div data-k={`qc ${done ? 'done' : ''}`} className={cn(done ? DONE_CARD : ASK_CARD, 'gap-2')} data-question={a.id} data-qc-form {...(done ? { 'data-qc-done': '' } : {})} role="group" aria-label={done ? t('questionCard.groupLabelAnswered') : t('questionCard.groupLabelAsk')}>
      {f.header && (done ? <div data-k="qc-hd" className="text-[12.5px] text-sub">{f.header}</div> : <AskHead><span data-k="qc-hd" className="truncate">{f.header}</span></AskHead>)}
      {f.title && <div data-k="qc-t" className={Q_TEXT}>{f.title}</div>}
      {done ? f.fields.map((x) => (
        <div className="flex min-w-0 gap-1.5 text-[13px] text-ink-2" key={x.key} data-qc-answer data-qc-field={x.key}><b className="w-[120px] shrink-0 font-normal text-sub">{x.label || x.key}</b><Tip label={shown(a.answers?.[x.key])}><span className="min-w-0 truncate">{shown(a.answers?.[x.key])}</span></Tip></div>
      )) : <div className={cn(busy && 'pointer-events-none opacity-70')}>{/* 양식 상자 테두리 없음 = genui.css [data-qc-form] .gu-ui (옛 .gu-ui 변수가 층 밖이라 거기서 덮음) */}<Suspense fallback={null}><UiBlock raw={raw} always onSubmit={send} /></Suspense></div>}
    </div>
  );
}

function ChoiceCard({ a, as, onDone, flash, onSend }) { // onSend(답) = 승인 기록 대신 받는 곳 (대화 속 고르기 요소, src/genui/elements.jsx Choose)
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
    try { const ans = Object.fromEntries(qs.map((q) => [kOf(q), val(q).join(', ')])); await (onSend ? onSend(ans) : answerQuestion(a.id, ans, as)); onDone?.(); }
    catch (e) { flash?.(e.status === 409 ? t('questionCard.alreadyDone') : t('questionCard.sendFail', { v: e.reason || e.message })); onDone?.(); }
    finally { setBusy(false); }
  };

  if (done) {
    return (
      <div data-k="qc done" className={cn(DONE_CARD, 'gap-3')} data-question={a.id} data-qc-done role="group" aria-label={t('questionCard.groupLabelAnswered')}>
        {qs.map((q, qi) => (
          <div data-k="qc-q" className="flex flex-col gap-1" key={qi}>
            <div data-k="qc-t" className="text-[14px] leading-[1.5] break-words">{q.question}</div>
            <div className="flex items-center gap-1.5 text-[13.5px] text-ink-2" data-qc-answer><Check className="size-[13px] shrink-0 text-sub" /><span>{a.answers?.[kOf(q)] || ''}</span></div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div data-k="qc" className={cn(ASK_CARD, 'gap-4')} data-question={a.id} role="group" aria-label={t('questionCard.groupLabelAsk')}>
      {qs.map((q, qi) => (
        <div data-k="qc-q" className="flex flex-col" key={qi}>
          <AskHead>{q.header && <span data-k="qc-hd" className="truncate">{q.header}</span>}</AskHead>
          <div data-k="qc-t" className={cn(Q_TEXT, 'mb-3')}>{q.question}</div>
          <div className="flex flex-wrap gap-2">
            {q.options.map((o, i) => { const on = (sel[kOf(q)] || []).includes(o.label); return (
              <Tip key={o.label} label={o.description || null}><button type="button" data-k={`${on ? 'on' : ''}`} className={cn(PILL, on ? PILL_MAIN : isRec(o, i) && 'ring-1 ring-sub/40')} data-qc-opt data-rec={isRec(o, i) ? '1' : '0'}
                aria-pressed={on} disabled={busy} onClick={() => onOpt(q, o.label)}>{o.label}</button></Tip>); })}
            <button type="button" data-k={`${cus[kOf(q)] != null ? 'on' : ''}`} className={cn(PILL, cus[kOf(q)] != null && PILL_MAIN)} data-qc-custom-btn aria-pressed={cus[kOf(q)] != null} disabled={busy} onClick={() => onCustom(q)}>{t('questionCard.custom')}</button>
          </div>
          {cus[kOf(q)] != null && (
            <input className="mt-2 h-10 rounded-full bg-box px-4 text-[14px] text-ink shadow-soft outline-none" data-slot="input" data-qc-custom autoFocus maxLength={300} value={cus[kOf(q)]} disabled={busy} onChange={(e) => setCus((c) => ({ ...c, [kOf(q)]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }} />
          )}
        </div>
      ))}
      <div className="flex justify-end">
        <Tip label={t('common.send')}><button type="button" className="grid size-[34px] place-items-center rounded-full bg-primary text-primary-foreground transition-colors snap disabled:bg-off disabled:text-box" data-qc-send data-el-send={onSend ? true : undefined} aria-label={t('common.send')} disabled={busy || !ready} onClick={send}><ArrowUp className="size-[18px]" strokeWidth={2.2} /></button></Tip>
      </div>
    </div>
  );
}
