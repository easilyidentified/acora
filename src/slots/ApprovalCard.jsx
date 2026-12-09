import React, { useState } from 'react';
import { api } from './awUtil.js';
import { IconShield, IconAlert } from './icons.jsx';
import './approval.css';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 승인 메시지 (대화 · 아티팩트 패널 · Workflow 화면 띠 공용, docs/specs/batch-perm.md)
 * 한 카드 = 무엇을(도구 종류 + 쉬운 말 한 줄, 명령 도구는 AI 설명 + 실제 명령 줄 apvText) · 경고 한 줄(warn, 있으면) · 자세히(원래 입력, 접힘) · [허용] [허용, 다시 묻지 않음](Claude 제안이 있을 때) [거절]
 * 승인 기록 a = { id, tool, what(명령 도구는 실제 명령 첫 줄), note?(AI가 쓴 설명 → 툴팁만), warn?, detail?, mcp?(외부 도구의 정체 {server, tool}) } (server/agents/workspace.mjs ask)
 * 허용·거절 = POST /api/approvals/:id/allow|deny (사람만·바탕화면 앱만: 화면 비밀값 머리는 api()가 붙임)
 * 다시 묻지 않음 = Claude Code가 준 제안(a.always, 예 'Bash(npm test:*)')을 그대로 허용 규칙으로 (allow {always:true}). 11-26: 앱 전체를 자동 모드로 바꾸던 [항상 허용] 제거
 * selector: .apv[data-approval] · [data-apv-what] · [data-apv-warn] · [data-apv-detail] · [data-apv-allow] · [data-apv-deny] · [data-apv-always]
 */
const TOOL_WORD = { Bash: t('approvalCard.tool.runCommand'), PowerShell: t('approvalCard.tool.runCommand'), Write: t('approvalCard.tool.createFile'), Edit: t('approvalCard.tool.editFile'), MultiEdit: t('approvalCard.tool.editFile'), NotebookEdit: t('approvalCard.tool.editNotebook'),
  Read: t('approvalCard.tool.readFile'), Glob: t('approvalCard.tool.findFiles'), Grep: t('approvalCard.tool.searchContents'), WebFetch: t('approvalCard.tool.readWebPage'), WebSearch: t('approvalCard.tool.webSearch'), Task: t('approvalCard.tool.subtask'), Agent: t('approvalCard.tool.subtask') };
// 외부 도구: 서비스 'Google Sheets' · 동작 'get values' = 기록의 mcp {server, tool} (엔진 번역기가 줌: 엔진마다 다른 이름 머리는 번역기가 뺌, Z2b). mcp가 없는 옛 기록·단계 글은 공통 이름 mcp__<서버>__<도구>에서
const mcpParts = (t, mcp) => { const [, srv = '', fn = ''] = String(t).split('__'); return [String(mcp?.server ?? srv).replace(/_/g, ' ').trim(), String(mcp?.tool ?? fn).replace(/[_-]/g, ' ').trim()]; };
export const toolWord = (t_ = '', mcp = null) => TOOL_WORD[t_] || (String(t_).startsWith('mcp__') ? t('approvalCard.tool.external', { v: mcpParts(t_, mcp)[0] }).trim() : String(t_ || t('approvalCard.tool.fallback')));
// 카드 본문 (11-25): 쉬운 말 한 줄 + 실제 명령(있으면). 명령 도구 = AI가 쓴 설명(note) + 실제 명령 첫 줄(what) 둘 다 보임 (설명이 명령과 다를 수 있어 명령도 늘 보임)
//   외부 도구의 what이 입력 JSON이면 동작 이름으로 (원래 입력은 '자세히')
const isCmd = (t) => t === 'Bash' || t === 'PowerShell';
export const apvText = (a) => {
  if (isCmd(a.tool)) return a.note ? { main: a.note, code: a.what } : { main: a.what, code: '' };
  if (String(a.tool || '').startsWith('mcp__') && /^\s*[[{]/.test(a.what || '')) return { main: mcpParts(a.tool, a.mcp)[1] || a.what, code: '' };
  return { main: a.what, code: '' };
};
export const decideApproval = (id, verb, as, extra = {}) => api('POST', `/api/approvals/${encodeURIComponent(id)}/${verb}`, { as, ...extra });
export const setPermMode = (mode, as) => api('PUT', '/api/settings/permission', { as, mode });

export default function ApprovalCard({ a, as, onDone, flash }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    if (busy) return; setBusy(true);
    try { await fn(); onDone?.(); } catch (e) { flash?.(e.status === 409 ? t('approvalCard.alreadyDone') : t('approvalCard.processFail', { v: e.reason || e.message })); onDone?.(); } finally { setBusy(false); }
  };
  const decide = (verb, extra) => run(() => decideApproval(a.id, verb, as, extra));
  const t_ = apvText(a);
  return (
    <div className={`apv ${a.warn ? 'has-warn' : ''}`} data-approval={a.id} role="group" aria-label={t('approvalCard.groupLabel')}>
      <div className="apv-h"><span className="apv-ic"><IconShield size={14} /></span><span className="apv-tool">{toolWord(a.tool, a.mcp)}</span></div>
      <div className="apv-what" data-apv-what title={t_.main}>{t_.main}</div>
      {t_.code && <code className="apv-cmd" data-apv-cmd title={t_.code}>{t_.code}</code>}
      {a.warn && <div className="apv-warn" data-apv-warn><IconAlert size={13} /><span className="aw-ellipsis">{a.warn}</span></div>}
      {a.detail && <details className="apv-more"><summary>{t('approvalCard.details')}</summary><pre data-apv-detail>{`${a.tool}\n${a.detail}`}</pre></details>}
      <div className="apv-acts">
        <button className="aw-btn pri" data-apv-allow disabled={busy} onClick={() => decide('allow')}>{t('approvalCard.allow')}</button>
        {a.always && <button className="aw-btn apv-always" data-apv-always disabled={busy} title={t('approvalCard.alwaysTip', { always: a.always })} onClick={() => decide('allow', { always: true })}>{t('approvalCard.allowAlways')}</button>}
        <button className="aw-btn" data-apv-deny disabled={busy} onClick={() => decide('deny')}>{t('common.deny')}</button>
      </div>
    </div>
  );
}
