import React, { useState } from 'react';
import { IconCompass, IconClock, IconPlay, IconFlow } from './icons.jsx';
import { packBlanks, timeText, timeTip } from '../../shared/wfpack.mjs';
import { itemOptional } from '../../shared/plan.mjs';
import './wfStart.css';

/**
 * 바로 써보기 (11-27 G): agent가 먼저 말 거는 글 (msg.wfStart, 서버 POST /api/convs/:id/wf-start). 진짜 AI 호출 없음
 * v6 U7g: [실행]·workflow_start도 필수 빈칸이 비면 같은 카드 (꾸러미 칸 id·summary·time 없음). 필수 = itemOptional 아님 → 이름 옆 빨간 별표, 다 채워야 [이대로 시작]
 * 단계 그림 + 빈칸 양식 → [이대로 시작] = 빈칸을 채운 workflow를 보냄 (onStart(plan) → POST …/plan) · [단계 고치기] = 입력칸 workflow 편집으로 (onEdit(plan))
 * 이 카드에서 보낸 workflow가 있으면(plan.fromMsg = 이 글) 버튼 대신 '시작함'
 * selector: [data-wf-start=<꾸러미 id>] [data-wf-blank=<노드>.<i>] [data-wf-req] [data-wf-go] [data-wf-edit] [data-wf-started]
 */
const fill = (plan, vals) => ({ ...plan, nodes: plan.nodes.map((n) => ({ ...n, items: n.items.map((it, i) => (it.type === 'blank' ? { ...it, text: vals[`${n.id}.${i}`] ?? it.text } : it)) })) });

export default function WfStart({ msg, conv, onStart, onEdit }) {
  const w = msg.wfStart, blanks = packBlanks(w.plan).map((b) => ({ ...b, opt: itemOptional(w.plan.nodes.find((n) => n.id === b.node).items[b.i]) }));
  const [vals, setVals] = useState(() => Object.fromEntries(blanks.map((b) => [`${b.node}.${b.i}`, b.text || ''])));
  const [busy, setBusy] = useState(false);
  const started = (conv?.plans || []).some((p) => p.fromMsg === msg.id);
  const missing = blanks.some((b) => !b.opt && !String(vals[`${b.node}.${b.i}`] || '').trim());
  const steps = w.plan.nodes.filter((n) => n.kind === 'step');
  // 성공하면 '시작함'으로 바뀔 때까지 눌린 채 (두 번 보내기 막기). 서버가 시작 대신 빈칸 카드를 다시 올리면({card}) 다시 누를 수 있게
  const go = async () => { setBusy(true); try { const r = await onStart(fill(w.plan, vals), msg.id); if (r?.card) setBusy(false); } catch { setBusy(false); /* 오류 알림은 onStart가 띄움 */ } };
  return (
    <div className="wfs" data-wf-start={w.id || ''}>
      <div className="wfs-h"><IconCompass size={15} /><b>{w.title}</b>{w.time && <span className="wfs-time" title={timeTip(w)}><IconClock size={12} />{timeText(w)}</span>}</div>
      {w.summary && <div className="wfs-sum">{w.summary}</div>}
      <ol className="wfs-steps">{steps.map((n, i) => <li key={n.id}><span className="wfs-num">{i + 1}</span>{n.name || '단계'}{n.pause && <span className="wfs-chk" title="이 단계 뒤 멈추고 확인">확인</span>}</li>)}</ol>
      {blanks.length > 0 && (
        <div className="wfs-form">{blanks.map((b) => {
          const k = `${b.node}.${b.i}`;
          return (
            <label key={k} className="wfs-field"><span>{b.label}{!b.opt && <span className="wfs-req" data-wf-req title="필수">*</span>}</span>
              <textarea data-wf-blank={k} rows={1} value={vals[k]} disabled={started} placeholder={b.opt ? '비워도 됨' : '파일 경로 또는 내용'}
                onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} /></label>
          );
        })}</div>
      )}
      {started ? <div className="wfs-done" data-wf-started>시작함</div> : (
        <div className="wfs-acts">
          <button className="aw-btn" data-wf-edit title="입력칸의 workflow 편집으로 가져가서 단계를 고침" onClick={() => onEdit(fill(w.plan, vals))}><IconFlow size={13} />단계 고치기</button>
          <button className="aw-btn pri" data-wf-go disabled={busy || missing} title={missing ? '빈칸을 채워 주세요' : '이대로 시작'} onClick={go}><IconPlay size={13} />이대로 시작</button>
        </div>
      )}
    </div>
  );
}
