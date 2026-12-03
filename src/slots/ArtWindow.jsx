import React, { useRef, useState } from 'react';
import { ArtifactBlock } from './ChatMessage.jsx';
import { usePick, MemoBox, memoText } from './ArtTools.jsx';
import Composer from './Composer.jsx';
import { PlanEditor } from './Plan.jsx';
import { artifactBlock } from '../../shared/artblocks.mjs';
import { PART_BYTES_MAX } from '../../shared/parts.mjs';

/**
 * 대화 옆 아티팩트 창 (저장 안 한 아티팩트, 12-02 R5·R6). 대화 화면(ConvPane)이 panel {key: `${글 id}:${조각 번호}`, title, html}로 엶
 * - 도구 줄 = ArtifactBlock fill (ArtTools 같은 부품): [agent에 저장] | 크게 보기 · 기본 앱에서 보기 · 메모 · AI 패널 · 닫기
 * - iframe = 대화 메시지 속 아티팩트 raw 길 (?pick=1 고르기 스크립트, 저장본 /raw와 같은 응답)
 * - 메모 = 그 iframe 안 요소를 골라 메모 → "이 부분(…): 메모" · AI 패널 = 창 아래 '고칠 점' 입력칸 (Composer lite, 저장본 패널 입력칸과 같은 부품). 둘 중 하나만 열림
 *   보내기 = 이 대화에 그 아티팩트를 인용 조각(quote, shared/parts.mjs)으로 붙여 (onFix → 대화 보내기 길 하나). 고친 새 판은 그 보낸 글의 답(replyTo)으로 ConvPane이 창을 바꿈
 * 선택자: .aw-artpanel [data-art-panel] · [data-art-fix] (고칠 점 칸) · 도구 줄 선택자는 ArtTools.jsx
 */
export default function ArtWindow({ panel, convId, conv, agentId, ME, onOpen, onSaved, onClose, onFix, flash }) {
  const [mode, setMode] = useState(null); // 'memo' | 'fix' | null
  const frame = useRef(null);
  const { pick, clear } = usePick(frame, mode === 'memo', () => setMode(null), panel.key);
  const cut = panel.key.lastIndexOf(':'), src = cut > 0 ? { convId, msgId: panel.key.slice(0, cut), i: Number(panel.key.slice(cut + 1)) } : null;
  const toggle = (m) => () => setMode((x) => (x === m ? null : m));
  // 보내기: 글 + 이 아티팩트 인용 (+ 입력칸 조각). 실패하면 칸을 그대로 둠
  const send = async (body, parts = []) => {
    const quote = { type: 'quote', text: artifactBlock(panel), source: `아티팩트: ${panel.title}` };
    if (new TextEncoder().encode(JSON.stringify(quote)).length > PART_BYTES_MAX) { flash('아티팩트가 커서 인용으로 붙일 수 없어요'); return false; }
    try { await onFix(body, [quote, ...parts]); setMode(null); return true; } catch (e) { flash(`보내지 못했어요 (${e.reason || e.message})`); return false; }
  };
  return (
    <div className="aw-artpanel aw-artwin">
      <ArtifactBlock key={panel.key} fill title={panel.title} html={panel.html} agentId={agentId} as={ME} onOpen={onOpen} onSaved={onSaved} onClose={onClose}
        src={src} frameRef={frame} picking={mode === 'memo'} memo={src && { on: mode === 'memo', toggle: toggle('memo') }} fix={src && { on: mode === 'fix', toggle: toggle('fix'), tip: '고칠 점 · 이 대화로 보냄' }} />
      {mode === 'memo' && pick && <MemoBox pick={pick} onSend={(note) => send(memoText(pick, note))} onCancel={clear} onEsc={() => setMode(null)} />}
      {mode === 'fix' && (
        <div className="aw-artfix" data-art-fix>
          <FixComposer convId={convId} conv={conv} ME={ME} flash={flash} onSend={send} />
        </div>
      )}
    </div>
  );
}

// '고칠 점' 입력칸 (Composer lite + workflow 편집기): 아티팩트 창 · 보충 내용 창(SuppView, v6 U7e)이 같이 씀
// onSend(글, 조각) → Promise<성공 여부>. 실패하면 칸을 그대로 둠
export function FixComposer({ convId, conv, ME, flash, onSend }) {
  const [text, setText] = useState('');
  const [wf, setWf] = useState('text');
  const sendFix = async (t, parts) => { const typed = text; setText(''); if (!(await onSend(t, parts))) setText(typed); };
  return (
    <Composer lite convId={convId} conv={conv} ME={ME} mode={wf} setMode={setWf} text={text} setText={setText} placeholder="고칠 점" flash={flash} inputId={`fix-${convId}`}
      onSend={sendFix} planEditor={<PlanEditor dkey={`fix:${convId}`} onSend={(plan) => onSend('', [{ type: 'workflow', plan }]).then((ok) => { if (ok) setWf('text'); })} />} />
  );
}
