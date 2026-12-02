import React, { useState } from 'react';
import { api } from './awUtil.js';
import { useEngines } from './engines.js';
import { IconClock } from './icons.jsx';
import './limit.css';

/**
 * 한도 기다림 줄 (v5 S3, docs/specs/next-build-v5.md S3): 대화 끝, conv.limit(엔진 한도로 막힌 일)이 있을 때만. 대화 화면·패널 공용
 * - 한도 풀렸을 때 = 이 대화 값 ?? 전체 값 (conv.limitResume ?? 설정 limitResume, 서버 limitMode와 같은 규칙)
 * - 풀리는 시각 있음: 자동 시작 = '…에 자동으로 이어감' · 멈춤 = '…에 풀림' + [자동으로 이어가기] (이 대화 값을 'auto'로, PUT …/limit)
 * - 풀리는 시각 모름(엔진이 안 줌) = 자동 없음 → [이어가기] (지금 이어감, POST …/limit/resume)
 * 선택자: [data-limit-line=auto|stop|now] [data-limit-auto] [data-limit-now]
 */
const fmt = (iso) => {
  const d = new Date(iso), t = d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} ${t}`;
};
export function LimitLine({ conv, ME, flash }) {
  const { ai } = useEngines();
  const [busy, setBusy] = useState(false);
  const l = conv?.limit;
  if (!l) return null;
  const mode = conv.limitResume || ai?.limitResume || 'auto', at = l.resetsAt ? fmt(l.resetsAt) : '';
  const kind = !at ? 'now' : mode;
  const act = (f) => { setBusy(true); f().catch((e) => flash?.(`바꾸지 못했어요 (${e.reason || e.message})`)).finally(() => setBusy(false)); };
  const id = encodeURIComponent(conv.id);
  return (
    <div className="aw-msg" data-limit-line={kind}>
      <div className="lim-line">
        <IconClock size={14} />
        <span>{kind === 'auto' ? `사용량 한도 · ${at}에 자동으로 이어감` : kind === 'stop' ? `사용량 한도 · ${at}에 풀림` : '사용량 한도'}</span>
        {kind === 'stop' && <button className="aw-btn" data-limit-auto disabled={busy} title="한도가 풀리면 이 대화를 자동으로 이어감 (이 대화 설정이 자동 시작으로 바뀜)"
          onClick={() => act(() => api('PUT', `/api/convs/${id}/limit`, { as: ME, resume: 'auto' }))}>자동으로 이어가기</button>}
        {kind === 'now' && <button className="aw-btn" data-limit-now disabled={busy} title="멈춘 일을 지금 이어감"
          onClick={() => act(() => api('POST', `/api/convs/${id}/limit/resume`, { as: ME }))}>이어가기</button>}
      </div>
    </div>
  );
}
