// 공통 도구 이름 + 화면용 한 줄 (엔진 중립). 공통 도구 이름 = Claude Code 도구 이름 (Bash·PowerShell·Read·Write·Edit·MultiEdit·NotebookEdit·Glob·Grep·WebSearch·WebFetch·Agent·Task, MCP = mcp__<서버>__<도구>)
// 다른 엔진 번역기는 자기 도구를 이 이름으로 바꿔 tool_use·permission_request에 실음 (예: Codex commandExecution → Bash, fileChange → Edit). 승인 카드·진행 한 줄·경고는 이 이름만 봄
// (P3에서 server/agents/claude.mjs에서 옮김, 내용 그대로)
// 앱 도구 이름 ↔ 공통 도구 이름 (mcp__acora__<도구>). 엔진이 앱 도구를 어떤 이름으로 부르든 번역기가 이 이름으로 실음
import { t } from '../../shared/i18n/index.mjs';
export const appToolName = (t) => `mcp__acora__${t}`;
export const appTool = (name) => (String(name || '').match(/^mcp__acora__(.+)$/) || [])[1] || '';
// 외부 도구(MCP)의 정체 {server, tool}: 번역기가 tool_use·permission_request에 실음 → 화면은 이것만 읽음 (이름 글을 엔진별로 풀지 않음, Z2b)
//   id = 엔진이 따로 준 값 (Codex mcpToolCall.server·tool). 없으면 공통 이름 mcp__<서버>__<도구>에서. MCP 도구가 아니면 null
export const mcpIdentity = (name, id = null) => { if (id?.server) return { server: String(id.server), tool: String(id.tool || '') }; const m = String(name || '').match(/^mcp__(.+?)__(.+)$/); return m ? { server: m[1], tool: m[2] } : null; };
// 승인 메시지 경고 한 줄 (서버 공용 순수 함수, 시험 workflow_engine W18): 파일을 직접 고치거나 지우는 일 · 외부 서비스 도구. 없으면 null
// 명령 낌새: 지우기·옮기기·덮어쓰기 명령 낱말 또는 > · >> 리다이렉트 (2>&1 · >$null · >nul · >/dev/null 은 뺌). 같은 낱말이 든 무해한 명령도 경고될 수 있음 (경고 쪽이 목적)
const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const RISKY_WORD = /(^|[\s;&|(){}`])(rm|del|erase|rd|rmdir|ri|Remove-Item|Set-Content|Out-File|Add-Content|Clear-Content|Move-Item|mv|move|Rename-Item|ren|Copy-Item|cp|copy|truncate|shred)(?=$|[\s;&|(){}`])/i;
// 그 밖의 위험 낌새: 다른 언어로 감싼 실행(node -e·python -c·powershell -Command), 내려받아 파일로 쓰기, tee, sed -i, git clean·reset --hard, 강제 복사
const RISKY_CMD = [/\bnode(\.exe)?\s+(-e|--eval|-p|--print)\b/i, /\bpython[\d.]*(\.exe)?\s+-c\b/i, /\b(powershell|pwsh)(\.exe)?\b[^|;&]*\s-(c|command|e|enc|encodedcommand)\b/i,
  /\bcurl(\.exe)?\b[^|;&]*\s(-o|-O|--output|--remote-name)\b/, /\bwget\b/i, /\b(Invoke-WebRequest|iwr|Invoke-RestMethod|irm|Start-BitsTransfer)\b/i,
  /(^|[\s|])tee(\.exe)?(\s|$)/i, /\bTee-Object\b/i, /\bsed\b[^|;&]*\s-i/, /\bgit\s+clean\b/i, /\bgit\s+reset\b[^|;&]*--hard\b/i, /\bgit\s+checkout\s+(--\s|\.)/i, /\b(Copy-Item|cp|copy)\b[^|;&]*\s(-Force|-f|\/y)\b/i];
export function warnOf(tool, input) {
  const i = input && typeof input === 'object' ? input : {};
  if (FILE_TOOLS.includes(tool)) return t('tools.warn.fileEdit', { v: String(i.file_path || i.notebook_path || i.path || '').slice(0, 200) }).trim();
  if (tool === 'Bash' || tool === 'PowerShell') {
    const c = String(i.command || '').replace(/\d?>>?\s*(\$null|nul|\/dev\/null)(?![\w.])/gi, ' ').replace(/\d?>&\d/g, ' ');
    if (RISKY_WORD.test(c) || RISKY_CMD.some((r) => r.test(c)) || /(^|[^>=\-])>{1,2}(?!=)/.test(c)) return t('tools.warn.deleteOverwrite');
  }
  if (typeof tool === 'string' && tool.startsWith('mcp__') && !tool.startsWith('mcp__acora__')) return t('tools.warn.externalChange');
  return null;
}
// 승인 메시지의 '무엇을' (기록 what): 명령 도구는 실제 명령 첫 줄 (AI가 쓴 설명 description은 note로 따로 — 설명이 명령과 다를 수 있음)
export const approvalWhat = (tool, i = {}) => ((tool === 'Bash' || tool === 'PowerShell') && i?.command ? String(i.command).split('\n')[0].slice(0, 200) : toolWhat(i || {}));
export const toolWhat = (i = {}) => String(i.description || i.command || i.file_path || i.pattern || i.query || i.url || i.skill || i.prompt || JSON.stringify(i)).split('\n')[0].slice(0, 200);

// 하위 agent 대화 조각 (공통 agent_message blocks, 12-01 E): 글 · 도구(공통 이름 + 무엇 한 줄) · 결과(짧게). 생각 블록은 싣지 않음 (Claude는 빈 글 + 서명만 옴)
export const AGENT_TEXT_MAX = 4000;
export const agentText = (t) => ({ type: 'text', text: String(t || '').slice(0, AGENT_TEXT_MAX) });
export const agentTool = (name, input) => ({ type: 'tool', name: String(name || ''), input: toolWhat(input && typeof input === 'object' ? input : {}) });
export const agentResult = (text, isError) => ({ type: 'result', text: String(text || '').slice(0, 600), isError: !!isError });
