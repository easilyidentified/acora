import React, { useEffect, useState } from 'react';
import { api } from './awUtil.js';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { IconPlus, IconFlow } from './icons.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 시작 입력칸 (S1): 대화가 아직 없는 자리의 입력칸 하나 = 새 탭 · 첫 화면(탭 없음) · agent 페이지 위쪽
 * - 대화 화면과 같은 Composer를 접힘(fold)으로 씀: 평소 입력칸 + 보내기만, 누르면 아래 줄
 * - 보내면 onStart(agentId|null, {text, parts, plan, picks}) → 부르는 쪽이 대화를 만들고 엶 (새 탭·첫 화면 = 기본 비서, agent 페이지 = 그 agent)
 * - Mode·엔진·모델·생각 깊이: 고른 값(picks)은 여기 state에만 두었다가 대화를 만들 때 함께 보냄 (임시 저장소 없음)
 *   고르지 않았을 때 보이는 값 = GET /api/convs/defaults (서버가 대화를 만들 때와 같은 계산: agent → 앱 → 엔진)
 * props: ME, agent?(그 agent의 새 대화), dkey(workflow 초안 열쇠), flash, onStart, placeholder
 * 붙이는 길(acora:attach) 열쇠 = agent 화면이면 'start:<agent id>' (작업 폴더 칸 [대화에 첨부] → 이 입력칸에 칩, 12-02 F9)
 */
export default function StartComposer({ ME, agent = null, dkey, flash, onStart, placeholder = t('startComposer.composer.placeholder'), inputId }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('text');
  const [picks, setPicks] = useState({}); // {permMode?, engine?, model?, effort?} 고른 것만
  const [base, setBase] = useState(null); // {engine, aiBase}
  const pid = agent?.id || null;
  useEffect(() => {
    let on = true;
    api('GET', `/api/convs/defaults?as=${encodeURIComponent(ME)}${pid ? `&projectId=${encodeURIComponent(pid)}` : ''}${picks.engine ? `&engine=${encodeURIComponent(picks.engine)}` : ''}`).then((d) => { if (on) setBase(d); }).catch(() => {});
    return () => { on = false; };
  }, [ME, pid, picks.engine]);
  // 엔진을 바꾸면 모델·생각 깊이는 비움 (대화의 /opts와 같음)
  const pick = (p) => setPicks((x) => Object.fromEntries(Object.entries('engine' in p ? { permMode: x.permMode, engine: p.engine } : { ...x, ...p }).filter(([, v]) => v != null)));
  const start = async (t_, parts = [], plan = null) => {
    setText('');
    try { await onStart(pid, { text: t_, parts, plan, picks }); setPicks({}); setMode('text'); }
    catch (e) { setText(t_); flash?.(t('startComposer.composer.sendFail', { message: e.message })); if (plan) throw e; }
  };
  return (
    <Composer fold convId={null} conv={{ engine: base?.engine, aiBase: base?.aiBase || {}, ...picks }} agent={agent} ME={ME} mode={mode} setMode={setMode} text={text} setText={setText}
      onSend={start} onPick={pick} attachKey={pid ? `start:${pid}` : null} placeholder={placeholder} inputId={inputId} flash={flash} planEditor={<PlanEditor dkey={dkey} onSend={(plan) => start('', [], plan)} />} />
  );
}

// 시작 화면 (새 탭 · 첫 화면): 제목 + 시작 입력칸 + [agent 만들기] [Community 둘러보기]
export function StartScreen({ ME, dkey, flash, onStart, onNewAgent, onWorkflows }) {
  return (
    <div className="aw-start" data-start>
      <h1>{t('startComposer.start.heading')}</h1>
      <StartComposer ME={ME} dkey={dkey} flash={flash} onStart={onStart} />
      <div className="aw-start-acts">
        <button className="aw-btn" data-start-agent onClick={onNewAgent}><IconPlus size={16} />{t('startComposer.start.newAgent')}</button>
        <button className="aw-btn" data-start-workflows onClick={onWorkflows}><IconFlow size={16} />{t('startComposer.start.browseCommunity')}</button>
      </div>
    </div>
  );
}
