import React from 'react';
import { IconDown } from './icons.jsx';
import './jumpBottom.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 맨 아래로 단추 (v9 N, Claude처럼): useStickToBottom이 맨 아래에서 떨어졌다고 알리면 스크롤 칸 아래 가운데에 둥근 단추 하나
 * - working = AI가 답하는 중 → ↓ 대신 움직이는 점 3개 (같은 단추, 누르면 똑같이 맨 아래). 움직임 줄이기 = 멈춘 점
 * - 스크롤 칸 바로 뒤에 둠: 높이 0 칸이라 자리를 차지하지 않고 단추만 칸 위로 뜸
 * 선택자: [data-jump-bottom] [data-working=1|0]
 */
export default function JumpBottom({ stuck, working = false, onClick }) {
  if (stuck) return null;
  return (
    <div className="jb-at">
      <button type="button" className="jb" data-jump-bottom data-working={working ? '1' : '0'} title={t('jumpBottom.toBottom')} aria-label={t('jumpBottom.toBottom')} onClick={onClick}>
        {working ? <span className="jb-dots" aria-hidden="true"><i /><i /><i /></span> : <IconDown size={16} />}
      </button>
    </div>
  );
}
