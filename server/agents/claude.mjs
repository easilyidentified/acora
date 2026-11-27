// Claude Code 대화형 세션 1개 = 프로세스 1개. stream-json을 파이프로 주고받음 (agent-desk에서 검증한 방식)
import { spawn, execFile } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { childEnv } from '../uisecret.mjs';

export const CLAUDE_BIN = process.env.CLAUDE_BIN ||
  path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');

// 바탕화면 앱이 넘긴 '내 API 키'(ACORA_ANTHROPIC_API_KEY): 서버 환경에서 지우고 claude 프로세스에만 ANTHROPIC_API_KEY로 줌
const API_KEY = process.env.ACORA_ANTHROPIC_API_KEY || '';
delete process.env.ACORA_ANTHROPIC_API_KEY;
export const claudeEnv = () => childEnv(API_KEY ? { ANTHROPIC_API_KEY: API_KEY } : {}); // 화면 비밀값(ACORA_UI_SECRET)은 절대 안 넘김 (server/uisecret.mjs)

// AI가 스스로 권한을 넓히지 못하게만 막음 (11-26 사용자 결정: 그 밖의 절대 규칙 없음, 예약 작업 등록 등은 Claude 승인 흐름에 맡김): 서버가 띄우는 모든 Claude Code 세션에 --disallowedTools로 붙임
// 규칙 문법 = Claude Code 권한 규칙 'Bash(…)'·'PowerShell(…)', * = 아무 글자. 거부 규칙은 승인 카드보다 먼저 막음 (이름에 쉼표 없음 — 규칙마다 따로 넘김)
// 대소문자: 두 도구 모두 원래 모양 + 소문자 짝. 낱말 사이 *로 띄어쓰기·따옴표 변형도 잡음. 같은 글자가 들어간 무해한 명령도 막힐 수 있음 (막는 쪽이 목적, 'sc…create' 등 감수)
// 내 앱 API를 명령으로 직접 부르기 (승인·권한 설정을 AI가 스스로 바꾸지 못하게. 진짜 경계는 서버의 화면 비밀값, 이건 보조)
const DENY_CMDS = ['*127.0.0.1*/api/*', '*localhost*/api/*'];
const cases = (c) => [...new Set([c, c.toLowerCase()])];
// 앱 설정 파일(권한 모드)을 AI가 파일 도구로 고치지 못하게: 기본 데이터 폴더 · 아무 위치의 Acora/data · ACORA_DATA_DIR (절대 경로 규칙 '//c/…', limit: Windows 경로 규칙 해석은 진짜 claude로 확인 못 함)
const posixAbs = (p) => '/' + path.resolve(p).replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase());
const SETTINGS_FILES = ['settings.json', 'store.json'].flatMap((f) => [`~/AppData/Roaming/Acora/data/${f}`, `**/Acora/data/${f}`, ...(process.env.ACORA_DATA_DIR ? ['/' + posixAbs(path.join(process.env.ACORA_DATA_DIR, f))] : [])]); // 11-26: 대화·agent별 Mode가 store.json에 있어 같이 막음
export const DENY_RULES = [...DENY_CMDS.flatMap((c) => cases(c).flatMap((x) => [`Bash(${x})`, `PowerShell(${x})`])),
  ...SETTINGS_FILES.flatMap((f) => [`Write(${f})`, `Edit(${f})`])].filter((r) => !r.includes(','));
// 권한 모드 (Claude Code --permission-mode, 2.1.330 선택지 acceptEdits·auto·bypassPermissions·manual·dontAsk·plan): 앱 설정 'manual'(기본)|'auto' (server/settings.mjs)
// 11-25: 'claude'(기본) = --permission-mode를 넘기지 않음 → 사용자 Claude Code 설정(~/.claude settings의 defaultMode·허용 목록)을 그대로 따름 (herdr처럼). null 반환
// env AGENT_PERMISSION_MODE가 있으면 그것 우선 (시험용)
// 11-26: Mode = Claude 앱과 같은 4개 (auto · manual · acceptEdits · plan). 'claude' = 플래그 안 넘김. 그 밖의 값 = manual
export const MODES = ['auto', 'manual', 'acceptEdits', 'plan'];
export const permMode = (mode) => process.env.AGENT_PERMISSION_MODE || (mode === 'claude' ? null : MODES.includes(mode) ? mode : 'manual');
// 개인 설정과 분리용 인자 (11-24): 앱 내부 판단 호출(server/ai/llm.mjs)에만 씀. agent 대화는 사용자 결정(11-24)으로 개인 설정(CLAUDE.md·플러그인·커넥터)을 그대로 씀
//   - --setting-sources로는 개인 CLAUDE.md가 안 빠짐(진짜 claude 2.1.331로 확인) → claudeMdExcludes
const USER_MD = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'CLAUDE.md').split(path.sep).join('/');
export const ISOLATE_ARGS = ['--setting-sources', 'project,local', '--strict-mcp-config', '--settings', JSON.stringify({ claudeMdExcludes: [USER_MD] })];
// 세션 실행 인자 (시험이 이 함수로 확인): 기본 + 권한 모드 + 호출자 인자 + 거부 규칙 (규칙마다 따로, 맨 끝 — --disallowedTools는 뒤 값을 여러 개 받음)
// --replay-user-messages (11-25): Claude가 처리를 시작한 사람 글을 uuid째 다시 보냄 → 어느 결과(result)가 내 글의 답인지 맞춤 (workspace.mjs onMsg)
export const sessionArgv = (args = [], mode) => ['-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--replay-user-messages',
  '--permission-prompt-tool', 'stdio', ...(permMode(mode) ? ['--permission-mode', permMode(mode)] : []), ...args, '--disallowedTools', ...DENY_RULES];
// 시험 전용: CLAUDE_BIN 앞에 붙일 인자 (JSON 배열, 예 CLAUDE_BIN=node.exe + ["가짜 claude.mjs"]). 실제 사용자는 안 씀
// CLAUDE_BIN이 node(.exe)일 때만 읽음 (진짜 claude 경로에는 영향 없음)
export const TEST_ARGS = /^node(\.exe)?$/i.test(path.basename(CLAUDE_BIN)) ? (() => { try { const a = JSON.parse(process.env.ACORA_TEST_CLAUDE_ARGS || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } })() : [];

// args: 추가 CLI 인자. mode: 권한 모드('manual'|'auto'). mcp(msg): 앱 전용 도구(type sdk)의 JSON-RPC 처리. onMsg(m): 그 밖의 모든 줄
export function startSession({ args, mode, cwd, mcp, onMsg, onExit }) {
  const child = spawn(CLAUDE_BIN, [...TEST_ARGS, ...sessionArgv(args, mode)], { cwd, env: claudeEnv(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const s = { child, alive: true, stderr: '' };
  child.stdin.on('error', () => {}); // 프로그램이 먼저 끝나 쓰기 실패(EPIPE)해도 서버가 죽지 않게. 종료 처리는 onExit
  const write = (o) => { if (child.stdin.writable) child.stdin.write(JSON.stringify(o) + '\n'); };
  s.say = (text, uuid) => write({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, ...(uuid ? { uuid } : {}) });
  s.reply = (request_id, response) => write({ type: 'control_response', response: { subtype: 'success', request_id, response } });
  s.interrupt = () => write({ type: 'control_request', request_id: 'int_' + Date.now(), request: { subtype: 'interrupt' } });
  s.setModel = (model) => write({ type: 'control_request', request_id: 'model_' + Date.now(), request: { subtype: 'set_model', model } }); // 11-27 (2.1.332 확인)
  s.setEffort = (effortLevel) => write({ type: 'control_request', request_id: 'effort_' + Date.now(), request: { subtype: 'apply_flag_settings', settings: { effortLevel } } }); // 11-27 (2.1.332 확인)
  s.setMode = (mode) => write({ type: 'control_request', request_id: 'mode_' + Date.now(), request: { subtype: 'set_permission_mode', mode } }); // 도는 세션의 Mode를 바로 바꿈 (Claude Code 2.1.332 확인, 11-26)
  s.kill = () => execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  s.end = () => { child.stdin.end(); setTimeout(() => s.alive && s.kill(), 5000); };
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.type === 'control_request' && m.request.subtype === 'mcp_message' && mcp) {
        Promise.resolve().then(() => mcp(m.request.message)).then((r) => s.reply(m.request_id, { mcp_response: r }))
          .catch((e) => s.reply(m.request_id, { mcp_response: { jsonrpc: '2.0', id: m.request.message?.id, error: { code: -32603, message: e.message } } }));
      } else Promise.resolve().then(() => onMsg(m)).catch((e) => console.error('[claude]', e?.message || e)); // 처리 중 오류가 서버를 죽이지 않게
    }
  });
  child.stderr.on('data', (d) => { s.stderr = (s.stderr + d).slice(-1500); });
  const done = (code) => { if (!s.alive) return; s.alive = false; onExit?.(code); };
  child.on('exit', done);
  child.on('error', () => done(-1));
  return s;
}

// 앱 전용 도구 묶음(MCP, JSON-RPC): tools = [{name, description, inputSchema}], call(name, args) → 문자열
export function mcpServer(tools, call) {
  return async (msg) => {
    if (msg.id === undefined) return {}; // 알림
    const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    if (msg.method === 'initialize') return ok({ protocolVersion: msg.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'acora', version: '1' } });
    if (msg.method === 'tools/list') return ok({ tools });
    if (msg.method === 'tools/call') {
      try { const r = await call(msg.params.name, msg.params.arguments || {}); return ok({ content: Array.isArray(r?.content) ? r.content : [{ type: 'text', text: String(r) }] }); } // call이 {content:[...]}를 주면 그대로 (image 등)
      catch (err) { return ok({ content: [{ type: 'text', text: err.message }], isError: true }); }
    }
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'unknown method' } };
  };
}

// 마지막 결과 텍스트: 최상위(하위 agent 아님) assistant 글만
export const topText = (m) => m.type === 'assistant' && !m.parent_tool_use_id
  ? m.message.content.filter((b) => b.type === 'text' && b.text.trim()).map((b) => b.text).join('\n') : '';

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
  if (FILE_TOOLS.includes(tool)) return `파일 수정: ${String(i.file_path || i.notebook_path || i.path || '').slice(0, 200)}`.trim();
  if (tool === 'Bash' || tool === 'PowerShell') {
    const c = String(i.command || '').replace(/\d?>>?\s*(\$null|nul|\/dev\/null)(?![\w.])/gi, ' ').replace(/\d?>&\d/g, ' ');
    if (RISKY_WORD.test(c) || RISKY_CMD.some((r) => r.test(c)) || /(^|[^>=\-])>{1,2}(?!=)/.test(c)) return '파일 삭제·덮어쓰기 가능';
  }
  if (typeof tool === 'string' && tool.startsWith('mcp__') && !tool.startsWith('mcp__acora__')) return '외부 서비스 변경 가능';
  return null;
}
// 승인 메시지의 '무엇을' (기록 what): 명령 도구는 실제 명령 첫 줄 (AI가 쓴 설명 description은 note로 따로 — 설명이 명령과 다를 수 있음)
export const approvalWhat = (tool, i = {}) => ((tool === 'Bash' || tool === 'PowerShell') && i?.command ? String(i.command).split('\n')[0].slice(0, 200) : toolWhat(i || {}));
export const toolWhat = (i = {}) => String(i.description || i.command || i.file_path || i.pattern || i.query || i.url || i.skill || i.prompt || JSON.stringify(i)).split('\n')[0].slice(0, 200);
