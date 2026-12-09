import React, { useState } from 'react';
import { api, q, copyText } from './awUtil.js';
import { IconFile } from './icons.jsx';
import FileViewer, { fileUrl } from './FileViewer.jsx';
import { FixComposer } from './ArtWindow.jsx';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 보충 내용 보기 (v5 S6·S7 → v6 U7e): 짧게·생략 단계가 남긴 파일(경로 = 단계 카드, shared/planOrder.mjs cardFile)을 작업 폴더 보기 창(FileViewer)으로 엶
 * 계획 bar 칩 팝오버 [보충 내용] · 깃발 카드 [보충 내용]이 같은 것을 씀
 * 창 아래 '고칠 점' = 아티팩트 창과 같은 입력칸(FixComposer) → 보내면 이 파일을 붙인 말(파일 조각, shared/parts.mjs)로 이 대화에 감 (onFix = 대화 보내기 길)
 * useSupp({conv, convId, ME, flash, onFix}) → { open(rel) → Promise<bool>, err, view }
 * selector: [data-supp-fix] (고칠 점 칸) · [data-supp-part] (붙는 파일)
 */
export function useSupp({ conv, convId, ME, flash, onFix }) {
  const [supp, setSupp] = useState(null); // 작업 폴더 항목 + rel·abs | {err}
  const agentId = conv?.projectId;
  const open = async (rel) => {
    const cut = rel.lastIndexOf('/'), dir = rel.slice(0, cut), name = rel.slice(cut + 1);
    try {
      const d = await api('GET', `/api/agents/${encodeURIComponent(agentId)}/work?${q(ME)}&path=${encodeURIComponent(dir)}`), it = (d.items || []).find((x) => x.name === name && !x.dir);
      if (!it) throw new Error('NO_FILE');
      const a = d.root.abs.replace(/[\\/]+$/, ''), sep = a.includes('\\') ? '\\' : '/';
      setSupp({ ...it, rel, abs: [a, ...dir.split('/'), name].join(sep) }); return true;
    } catch { setSupp({ err: t('suppView.fileMissing') }); return false; }
  };
  const close = () => setSupp(null);
  const desk = () => window.acoraDesktop || {};
  const part = supp?.rel ? { type: 'file', path: supp.abs, name: supp.name } : null;
  const send = async (body, parts = []) => {
    try { await onFix(String(body || '').trim(), [part, ...parts]); close(); return true; } catch (e) { flash?.(t('suppView.sendFail', { v: e.reason || e.message })); return false; }
  };
  const view = supp?.rel ? (
    <FileViewer url={fileUrl(agentId, ME, supp.rel)} file={supp} where={supp.rel} desk={desk()} onClose={close}
      onCopy={() => copyText(supp.abs).catch(() => {})} onAttach={() => { window.dispatchEvent(new CustomEvent('acora:attach', { detail: { convId, part } })); close(); }}
      onOpen={() => desk().openWork?.(agentId, supp.rel)} onReveal={() => desk().revealWork?.(agentId, supp.rel)}
      footer={onFix && (
        <div className="fv-fix" data-supp-fix>
          <span className="fv-fix-part" data-supp-part title={supp.rel}><IconFile size={12} /><span className="aw-ellipsis">{supp.name}</span></span>
          <FixComposer convId={convId} conv={conv} ME={ME} flash={flash} onSend={send} />
        </div>
      )} />
  ) : null;
  return { open, err: supp?.err || '', clearErr: () => setSupp((x) => (x?.err ? null : x)), view };
}
