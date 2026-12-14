import React, { useState } from 'react';
import { api } from './awUtil.js';
import { useEngines } from './engines.js';
import { Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/Tip';
import { t, fmtDate, fmtTime } from '../../shared/i18n/index.mjs';

/**
 * 한도 기다림 줄 (v5 S3, docs/specs/next-build-v5.md S3): 대화 끝, conv.limit(엔진 한도로 막힌 일)이 있을 때만. 대화 화면·패널 공용
 * - 한도 풀렸을 때 = 이 대화 값 ?? 전체 값 (conv.limitResume ?? 설정 limitResume, 서버 limitMode와 같은 규칙)
 * - 풀리는 시각 있음: 자동 시작 = '…에 자동으로 이어감' · 멈춤 = '…에 풀림' + [자동으로 이어가기] (이 대화 값을 'auto'로, PUT …/limit)
 * - 풀리는 시각 모름(엔진이 안 줌) = 자동 없음 → [이어가기] (지금 이어감, POST …/limit/resume)
 * 선택자: [data-limit-line=auto|stop|now] [data-limit-auto] [data-limit-now]
 */
const fmt = (iso) => {
  const d = new Date(iso), t = fmtTime(d);
  return d.toDateString() === new Date().toDateString() ? t : `${fmtDate(d, { month: 'long', day: 'numeric' })} ${t}`;
};
export function LimitLine({ conv, ME, flash }) {
  const { ai } = useEngines();
  const [busy, setBusy] = useState(false);
  const l = conv?.limit;
  if (!l) return null;
  const mode = conv.limitResume || ai?.limitResume || 'auto', at = l.resetsAt ? fmt(l.resetsAt) : '';
  const kind = !at ? 'now' : mode;
  const act = (f) => { setBusy(true); f().catch((e) => flash?.(t('limitLine.err.changeFailed', { v: e.reason || e.message }))).finally(() => setBusy(false)); };
  const id = encodeURIComponent(conv.id);
  return (
    <div data-k="aw-msg" className="flex flex-col" data-limit-line={kind}>
      <div className="inline-flex w-max max-w-full items-center gap-2 rounded-md border border-[color-mix(in_srgb,var(--a-warn)_35%,transparent)] px-2.5 py-1.5 text-[13px] text-warn">
        <Clock className="size-3.5 shrink-0" />
        <span>{kind === 'auto' ? t('limitLine.autoResume', { at }) : kind === 'stop' ? t('limitLine.liftsAt', { at }) : t('limitLine.label')}</span>
        {kind === 'stop' && <Tip label={t('limitLine.autoTip')}><Button variant="outline" size="sm" className="text-ink" data-k="aw-btn" data-limit-auto disabled={busy}
          onClick={() => act(() => api('PUT', `/api/convs/${id}/limit`, { as: ME, resume: 'auto' }))}>{t('limitLine.autoBtn')}</Button></Tip>}
        {kind === 'now' && <Tip label={t('limitLine.nowTip')}><Button variant="outline" size="sm" className="text-ink" data-k="aw-btn" data-limit-now disabled={busy}
          onClick={() => act(() => api('POST', `/api/convs/${id}/limit/resume`, { as: ME }))}>{t('limitLine.nowBtn')}</Button></Tip>}
      </div>
    </div>
  );
}
