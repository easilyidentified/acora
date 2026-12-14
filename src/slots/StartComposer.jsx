import React, { useEffect, useState } from 'react';
import { api } from './awUtil.js';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { Bot, Compass } from 'lucide-react';
import { NavRow } from '../app/NavRow.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 시작 입력칸 (S1): 대화가 아직 없는 자리의 입력칸 하나 = 새 탭 · 첫 화면(탭 없음) · agent 페이지 위쪽
 * - 대화 화면과 같은 Composer를 접힘(fold)으로 씀: 평소 입력칸 + 보내기만, 누르면 아래 줄
 * - 보내면 onStart(agentId|null, {text, parts, plan, picks}) → 부르는 쪽이 대화를 만들고 엶 (새 탭·첫 화면 = 기본 비서, agent 페이지 = 그 agent)
 * - Mode·엔진·모델·생각 깊이: 고른 값(picks)은 여기 state에만 두었다가 대화를 만들 때 함께 보냄 (임시 저장소 없음)
 *   고르지 않았을 때 보이는 값 = GET /api/convs/defaults (서버가 대화를 만들 때와 같은 계산: agent → 앱 → 엔진)
 * props: ME, agent?(그 agent의 새 대화), dkey(workflow 초안 열쇠), flash, onStart, placeholder
 * 붙이는 길(acora:attach)·입력 임시 저장 열쇠 = 'start' (새 탭·첫 화면) · agent 화면이면 'start:<agent id>' (작업 폴더 칸 [대화에 첨부] → 이 입력칸에 칩, 12-02 F9)
 *   글·첨부는 이 열쇠로 서버에 남음 (v19 A7): 다른 화면에 갔다 와도 그대로 · 보낼 때 열쇠(draft)를 같이 보내 서버가 기록을 거둠
 */
export default function StartComposer({ ME, agent = null, dkey, flash, onStart, placeholder = t('startComposer.composer.placeholder'), inputId }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('text');
  const [picks, setPicks] = useState({}); // {permMode?, engine?, model?, effort?} 고른 것만
  const [base, setBase] = useState(null); // {engine, aiBase}
  const pid = agent?.id || null, key = pid ? `start:${pid}` : 'start';
  useEffect(() => {
    let on = true;
    api('GET', `/api/convs/defaults?as=${encodeURIComponent(ME)}${pid ? `&projectId=${encodeURIComponent(pid)}` : ''}${picks.engine ? `&engine=${encodeURIComponent(picks.engine)}` : ''}`).then((d) => { if (on) setBase(d); }).catch(() => {});
    return () => { on = false; };
  }, [ME, pid, picks.engine]);
  // 엔진을 바꾸면 모델·생각 깊이는 비움 (대화의 /opts와 같음)
  const pick = (p) => setPicks((x) => Object.fromEntries(Object.entries('engine' in p ? { permMode: x.permMode, engine: p.engine, model: p.model, effort: p.effort } : { ...x, ...p }).filter(([, v]) => v != null)));
  const start = async (t_, parts = [], plan = null) => {
    setText('');
    try { await onStart(pid, { text: t_, parts, plan, picks, draft: key }); setPicks({}); setMode('text'); return true; }
    catch (e) { setText(t_); flash?.(t('startComposer.composer.sendFail', { message: e.reason || e.message })); if (plan) throw e; return false; }
  };
  return (
    <Composer fold convId={null} conv={{ engine: base?.engine, aiBase: base?.aiBase || {}, ...picks }} agent={agent} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText}
      onSend={start} onPick={pick} attachKey={key} placeholder={placeholder} inputId={inputId} flash={flash} planEditor={<PlanEditor dkey={dkey} onSend={(plan) => start('', [], plan)} />} />
  );
}

// 시작 화면 (새 탭 · 첫 화면): 인사 한 줄 + 제목 + 시작 입력칸 + [agent 만들기] [Community 둘러보기] (12-14 주인 댓글: 제목 위 인사)
// 시안 Start: 위에서 28% 자리에 고정 = 입력칸이 펼쳐질 때 아래로만 자람 · 입력칸이 펼쳐진 동안 아래 버튼은 숨김
// 12-13: 상자 맨 위 = 세 버튼만 (NavRow, 경로 없음). 그 높이(52px)만큼 위 여백을 줄여 제목 자리는 그대로
const START_BTN = 'inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-medium text-sub transition-colors snap hover:bg-chip hover:text-ink [&>svg]:size-4';
export function StartScreen({ ME, dkey, flash, onStart, onNewAgent, onWorkflows }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-2xl bg-box" data-start>
      <NavRow />
      <div className="group/start flex min-h-0 flex-1 flex-col items-center gap-6 overflow-y-auto px-8 pt-[calc(28vh-52px)] pb-24">
        <div className="flex flex-col items-center gap-2">
          <div className="text-center text-[16px] font-medium text-sub" data-start-welcome>{t('startComposer.start.welcome')}</div>
          <h1 className="text-center text-[29px] font-bold text-ink">{t('startComposer.start.heading')}</h1>
        </div>
        <StartComposer ME={ME} dkey={dkey} flash={flash} onStart={onStart} />
        <div data-k="aw-start-acts" className="flex justify-center gap-1 transition-opacity snap group-has-[[data-cmp-open='1']]/start:pointer-events-none group-has-[[data-cmp-open='1']]/start:opacity-0">
          <button type="button" data-k="aw-btn" className={START_BTN} data-start-agent onClick={onNewAgent}><Bot />{t('startComposer.start.newAgent')}</button>
          <button type="button" data-k="aw-btn" className={START_BTN} data-start-workflows onClick={onWorkflows}><Compass />{t('startComposer.start.browseCommunity')}</button>
        </div>
      </div>
    </div>
  );
}
