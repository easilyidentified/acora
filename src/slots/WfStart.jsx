import React, { useState } from 'react';
import { Clock, Compass, Play, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/Tip';
import { packBlanks, timeText } from '../../shared/wfpack.mjs';
import { itemOptional } from '../../shared/plan.mjs';
import BlankField from './BlankField.jsx';
import { t } from '../../shared/i18n/index.mjs';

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
    <div data-k="wfs" className="flex max-w-[560px] flex-col gap-3 rounded-2xl bg-box p-4 shadow-soft" data-wf-start={w.id || ''}>
      <div className="flex items-center gap-2"><Compass className="size-[15px] shrink-0 text-sub" /><b className="text-[15px] font-semibold">{w.title}</b>{w.id && <Tip label={t('wfStart.authorEstimate')}><span data-k="wfs-time" className="ml-auto inline-flex items-center gap-1 text-[12px] text-sub tabular-nums"><Clock className="size-3" />{timeText(w.time)}</span></Tip>}</div>
      {w.summary && <div className="text-[13px] leading-[1.5] text-ink-2">{w.summary}</div>}
      <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">{steps.map((n, i) => <li key={n.id} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-tint pr-3 pl-1 text-[12.5px]"><span className="grid size-5 place-items-center rounded-full bg-box text-[11px] font-semibold">{i + 1}</span>{n.name || t('wfStart.step')}{n.pause && <Tip label={t('wfStart.reviewTip')}><span className="text-[11px] text-warn">{t('wfStart.review')}</span></Tip>}</li>)}</ol>
      {blanks.length > 0 && (
        <div className="flex flex-col gap-2">{blanks.map((b) => {
          const k = `${b.node}.${b.i}`;
          return (
            <div key={k} data-k="wfs-field" className="flex flex-col gap-1"><span className="text-[12px] font-semibold text-ink-2">{b.label}{!b.opt && <Tip label={t('wfStart.required')}><span className="ml-[3px] font-semibold text-[#f04438]" data-wf-req>*</span></Tip>}</span>
              <BlankField format={b.format} options={b.options} label={b.label} data-wf-blank={k} value={vals[k]} disabled={started} placeholder={b.opt ? t('wfStart.optionalPlaceholder') : t('wfStart.requiredPlaceholder')}
                onChange={(x) => setVals((v) => ({ ...v, [k]: x }))} /></div>
          );
        })}</div>
      )}
      {started ? <div className="self-end text-[12.5px] text-ok" data-wf-started>{t('wfStart.started')}</div> : (
        <div className="flex justify-end gap-2">
          <Tip label={t('wfStart.editStepsTip')}><Button variant="secondary" size="lg" className="rounded-full px-4" data-wf-edit onClick={() => onEdit(fill(w.plan, vals))}><Workflow />{t('wfStart.editSteps')}</Button></Tip>
          <Tip label={missing ? t('wfStart.fillBlanks') : null}><span className="inline-flex"><Button size="lg" className="rounded-full px-4" data-wf-go disabled={busy || missing} onClick={go}><Play />{t('wfStart.startAsIs')}</Button></span></Tip>{/* 꺼진 단추는 마우스를 못 받음: 툴팁은 감싼 칸이 */}
        </div>
      )}
    </div>
  );
}
