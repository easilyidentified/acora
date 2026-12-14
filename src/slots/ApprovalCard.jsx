import React, { useState } from 'react';
import { api } from './awUtil.js';
import { ShieldCheck, TriangleAlert } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 승인 메시지 (대화 · 아티팩트 패널 · Workflow 화면 띠 공용, docs/specs/batch-perm.md)
 * 한 카드 (시안 Approve) = '허락이 필요해요' · 도구 종류 + 무엇을(쉬운 말 한 줄, 명령 도구는 AI 설명 + 실제 명령 줄 apvText) · 경고 한 줄(warn, 있으면) · 자세히(원래 입력, 접힘) · [허용] [허용, 다시 묻지 않음](엔진 제안이 있을 때) [거절]
 * 고른 뒤(status allowed·denied) = 한 줄로 접힘: 도구 · 무엇을 · 허용함|거절함 (대화 시간 순서 자리, QuestionCard withAnswered). 선택지·범위는 엔진이 준 것만
 * 승인 기록 a = { id, tool, what(명령 도구는 실제 명령 첫 줄), note?(AI가 쓴 설명 → 툴팁만), warn?, detail?, mcp?(외부 도구의 정체 {server, tool}) } (server/agents/workspace.mjs ask)
 * 허용·거절 = POST /api/approvals/:id/allow|deny (사람만·바탕화면 앱만: 화면 비밀값 머리는 api()가 붙임)
 * 다시 묻지 않음 = Claude Code가 준 제안(a.always, 예 'Bash(npm test:*)')을 그대로 허용 규칙으로 (allow {always:true}). 11-26: 앱 전체를 자동 모드로 바꾸던 [항상 허용] 제거
 * selector: [data-approval] · [data-apv-done=allowed|denied] · [data-apv-what] · [data-apv-warn] · [data-apv-detail] · [data-apv-allow] · [data-apv-deny] · [data-apv-always]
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
// 답을 기다리는 카드 모양 하나 (시안 Chat Ask·Approve): 질문 · 승인 · 제안 카드가 같이 씀. 주의 색 = 기다림 (색은 주의에만)
export const ASK_CARD = 'flex flex-col rounded-2xl bg-warn-soft/60 p-4 pt-3.5 text-[14px] text-ink shadow-[0_0_0_1px_color-mix(in_srgb,var(--a-warn-fill)_28%,transparent)]';
export const AskHead = ({ children }) => <div className="mb-1 flex min-w-0 items-center gap-2 text-[12.5px] font-semibold text-warn"><span className="size-[7px] shrink-0 rounded-full bg-warn-fill" />{children}</div>;
export const PILL = 'inline-flex h-9 items-center gap-1.5 rounded-full bg-box px-4 text-[14px] font-medium text-ink-2 shadow-soft transition-all snap hover:text-ink hover:shadow-pop disabled:opacity-50 disabled:hover:shadow-soft [&_svg]:size-3.5';
export const PILL_MAIN = 'bg-primary text-primary-foreground hover:text-primary-foreground';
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
  if (a.status === 'allowed' || a.status === 'denied') return (
    <p data-k="apv-done" className="m-0 flex min-w-0 items-center gap-2 text-[13.5px] text-sub" data-approval={a.id} data-apv-done={a.status}>
      <ShieldCheck className="size-4 shrink-0" strokeWidth={1.8} /><span className="truncate">{toolWord(a.tool, a.mcp)} · {t_.main} · {t(a.status === 'allowed' ? 'approvalCard.allowed' : 'approvalCard.denied')}</span>
    </p>
  );
  return (
    <div data-k={`apv ${a.warn ? 'has-warn' : ''}`} className={cn(ASK_CARD, 'gap-1.5')} data-approval={a.id} role="group" aria-label={t('approvalCard.groupLabel')}>
      <AskHead>{t('approvalCard.head')}</AskHead>
      <Tip label={t_.main}><div className="line-clamp-3 text-[15px] leading-[1.5] font-semibold break-words"><span data-k="apv-tool">{toolWord(a.tool, a.mcp)}</span> <span className="font-normal text-ink-2" data-apv-what>{t_.main}</span></div></Tip>
      {t_.code && <Tip label={t_.code}><code className="block truncate rounded-lg bg-box px-2.5 py-1.5 font-mono text-[12px] leading-[1.5] text-ink-2" data-apv-cmd>{t_.code}</code></Tip>}
      {a.warn && <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-warn" data-apv-warn><TriangleAlert className="size-[13px] shrink-0" /><span className="truncate">{a.warn}</span></div>}
      {a.detail && <details><summary className="w-max cursor-pointer text-[12px] text-sub hover:text-ink">{t('approvalCard.details')}</summary><pre className="mt-1.5 mb-0 max-h-[220px] overflow-auto rounded-lg bg-box px-2.5 py-2 font-mono text-[12px] leading-[1.5] break-all whitespace-pre-wrap" data-apv-detail>{`${a.tool}\n${a.detail}`}</pre></details>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={cn(PILL, PILL_MAIN)} data-apv-allow disabled={busy} onClick={() => decide('allow')}>{t('approvalCard.allow')}</button>
        {a.always && <Tip label={t('approvalCard.alwaysTip', { always: a.always })}><button type="button" className={PILL} data-apv-always aria-description={t('approvalCard.alwaysTip', { always: a.always })} disabled={busy} onClick={() => decide('allow', { always: true })}>{t('approvalCard.allowAlways')}</button></Tip>}
        <button type="button" className={PILL} data-apv-deny disabled={busy} onClick={() => decide('deny')}>{t('common.deny')}</button>
      </div>
    </div>
  );
}
