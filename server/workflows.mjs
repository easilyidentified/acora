// Workflow (n8n식 자동화) 서버: 저장(d.workflows[]) · 검사 · 실행(화면 없이 서버에서) · 예약 · 실행 기록 · 결과 파일 · 알림 · '말로 만들기'
// 규격: ../블록규격_v0_2026-11-21.md 12절. 검사·실행 규칙은 shared/workflow.mjs (보드 연결도 엔진과 같은 규칙)
// 권한: 주인만 (목록·보기·고치기·실행·기록·파일). 신원은 다른 모듈처럼 as
// 소속: Workflow마다 agentId (= 주인의 agent id). 안 주면 주인의 기본 agent. 서버 시작 때 agentId 없는 옛 Workflow를 옮김 (migrate)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { startsDetached, validateWorkflow, runWorkflow, stepFlow, scheduleStamp, lastScheduled, toCsv, plainError, WF_TRIGGERS, FILE_FORMATS, CMD_TIMEOUT, WF_COMMAND_GUIDE } from '../shared/workflow.mjs';
import { COND_OPS } from '../shared/flow.mjs';
import { dataPage } from '../shared/artifactTheme.mjs';
import { callModel } from './ai/llm.mjs';
import { addAgent, freeAgentName } from './agents/registry.mjs';
import { childEnv, hasUiSecret, uiOk } from './uisecret.mjs';

const RUN_MAX = 30, NOTICE_MAX = 100, FILE_MAX = 5 * 1024 * 1024, OUT_COUNT_MAX = 200, OUT_BYTES_MAX = 200 * 1024 * 1024; // 결과 파일: Workflow마다 200개·200MB 넘으면 오래된 것부터 지움
const AGENT_MS = +(process.env.WORKFLOW_AGENT_TIMEOUT_MS || 10 * 60 * 1000);
const MOCK_AGENT = process.env.WORKFLOW_AGENT_MOCK === '1'; // 시험용: agent 노드가 Claude 대신 받은 지시를 그대로 돌려줌
const MOCK_AGENT_MS = MOCK_AGENT ? +(process.env.WORKFLOW_AGENT_MOCK_MS || 0) : 0; // 시험용: 가짜 agent가 이만큼 기다림 (겹침·중지·시간 상한 시험)
const STEP_MS = +(process.env.WORKFLOW_STEP_TIMEOUT_MS || AGENT_MS + 60000); // '이 단계만 실행' 전체 시간 상한 (agent 한 턴 상한 + 1분)
const STEP_PREVIEW = 200 * 1024, INPUT_MAX = 1024 * 1024, INPUTS_MAX = 8 * 1024 * 1024; // 단계 실행 응답 미리보기 200KB · 저장하는 노드 입력: 하나 1MB, Workflow마다 8MB
const TEST_HOOKS = process.env.WORKFLOW_TEST_HOOKS === '1'; // 시험용: POST /api/workflows/_tick {now} (가짜 시각으로 예약 판정)
const DEFAULT_AGENT = '기본agent'; // 소속 없는 Workflow를 모으는 agent 이름 (겹치면 기본agent2, 3 …)
// 실패 알림에 쓰는 단계 이름 (화면 src/slots/nodeCatalog.js와 같은 말. 설치본에 src가 없어 서버에 따로 둠)
const STEP_LABEL = { 'trigger.manual': '직접 시작', 'trigger.schedule': '정해진 시간', fetch: '가져오기', map: '칸 정리', condition: '조건 나누기', agent: 'agent', 'save.dashboard': '아티팩트 저장', 'save.file': '파일 저장', notify: '알림 보내기', command: '명령 실행' };
const CMD_OUT_MAX = 64 * 1024; // 명령 실행 단계: stdout·stderr 각각 앞 64KB만 남김

// 연결도 검사 (저장·단계 실행·AI 초안 공통, 다른 길 없음): 그래프·노드 형식(shared) + 주인의 agent인지(agent·save.dashboard) + 명령 단계 폴더가 있는지
// ai: AI가 만든 초안 ('말로 만들기'·Workflow 대화·앱 도구) → http fetch 금지 + 트리거 필수. agentId: 비어 있는 projectId를 채울 소속 agent
export function checkFlow(d, flow0, owner, { agentId = null, ai = false } = {}) {
  const flow = !agentId || !Array.isArray(flow0?.nodes) ? flow0 : { ...flow0, nodes: flow0.nodes.map((n) =>
    n && (n.type === 'agent' || n.type === 'save.dashboard') && !n.config?.projectId ? { ...n, config: { ...(n.config || {}), projectId: agentId } } : n) };
  const v = validateWorkflow(flow); if (!v.ok) return v;
  const mine = new Set((d.agents || []).filter((a) => a.owner === owner).map((a) => a.id));
  const n = v.flow.nodes.find((x) => (x.type === 'agent' || x.type === 'save.dashboard') && !mine.has(x.config.projectId));
  if (n) return { ok: false, reason: `${n.type} 노드 ${n.id}: 내 agent가 아님 (${n.config.projectId})` };
  const c = v.flow.nodes.find((x) => x.type === 'command' && x.config.cwd && !isDir(x.config.cwd));
  if (c) return { ok: false, reason: `command 노드 ${c.id}: 폴더가 없음 (${c.config.cwd})` };
  if (ai && v.flow.nodes.some((x) => x.type === 'fetch' && x.config.mode !== 'sample')) return { ok: false, reason: 'AI 초안에는 http fetch 노드를 쓸 수 없음 (sample만)' };
  if (ai && !v.flow.nodes.some((x) => WF_TRIGGERS.includes(x.type))) return { ok: false, reason: '트리거 노드가 없음' };
  return v;
}
const isDir = (p) => { try { return path.isAbsolute(p) && fs.statSync(p).isDirectory(); } catch { return false; } };
// 명령 승인 지문 (승인 = approvals[노드] {key, fp, scripts, at})
// key = sha256(cmd · cwd 설정 · timeoutSec) — 명령 설정이 같은지. fp = key + 명령이 가리키는 스크립트 파일 내용(sha256) — 실행해도 되는지
// 스크립트: cmd 안의 낱말 중 .ps1 .bat .cmd .py .js .mjs .sh .vbs 로 끝나는 것(따옴표 안 경로 포함)을 실제 폴더(cwd, 없으면 Workflow 실행 폴더) 기준으로 찾아 있는 파일만
// limit: 변수·와일드카드·다른 프로그램을 거친 간접 실행($x, *.ps1, python -c …)은 못 잡음. 지문 확인과 실행 사이 아주 짧은 틈도 남음
const SCRIPT_EXT = 'ps1|bat|cmd|py|js|mjs|sh|vbs';
const SCRIPT_RE = new RegExp(`"([^"]+\\.(?:${SCRIPT_EXT}))"|'([^']+\\.(?:${SCRIPT_EXT}))'|([^\\s"'\`;|&<>(),]+\\.(?:${SCRIPT_EXT}))(?![\\w.])`, 'gi');
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
export function commandScripts(cmd, cwd) {
  const out = new Map();
  for (const m of String(cmd || '').matchAll(SCRIPT_RE)) {
    let t = (m[1] || m[2] || m[3] || '').trim();
    if (!t || /[$%*?]/.test(t)) continue; // 변수·와일드카드는 풀지 않음
    if (/^~[\\/]/.test(t)) t = path.join(os.homedir(), t.slice(2));
    const f = path.resolve(cwd || '.', t);
    if (out.has(f.toLowerCase())) continue;
    try { if (fs.statSync(f).isFile()) { const buf = fs.readFileSync(f); out.set(f.toLowerCase(), { path: f, sha: sha(buf), detached: startsDetached(buf.toString('utf8')) }); } } catch { /* 없는 파일 = 스크립트 아님 */ }
  }
  return [...out.values()];
}
export const commandKey = (c) => sha(`${c.cmd}\n${c.cwd || ''}\n${c.timeoutSec || ''}`);
// runCwd = 실제 실행 폴더 (cwd 설정, 없으면 Workflow 실행 폴더)
export function commandFingerprint(c, runCwd) {
  const key = commandKey(c), scripts = commandScripts(c.cmd, runCwd);
  return { key, fp: sha(key + scripts.map((x) => `\n${x.path.toLowerCase()}\0${x.sha}`).join('')), scripts, detached: startsDetached(c.cmd) || scripts.some((x) => x.detached) };
}
// 명령 실행 (Windows: 임시 .ps1(UTF-8 BOM)을 powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File로, 출력은 UTF-8. -EncodedCommand는 stderr가 CLIXML로 나와서 안 씀)
// 임시 파일: tmpDir(앱 데이터 폴더 cmd_tmp) 안 무작위 이름, 새로 만들기만(wx), 끝나면 지움. 환경: 화면 비밀값·API 키 원본 이름 뺌 (childEnv). 시간 초과·중지 → taskkill /T /F (프로세스 트리)
// limit: taskkill /T는 지금 살아 있는 자식 사슬만 끝냄. 명령이 따로 띄운 프로그램(Start-Process 등으로 부모가 먼저 끝나 떨어져 나간 것)은 시간 초과·중지 때 남을 수 있음
//   → 승인 확인 칸에 경고 한 줄 (startsDetached). 작업 개체(Job)로 묶어 끄기는 출시 전 과제
export function runCommand({ cmd, cwd, timeoutSec, tmpDir = path.join(os.tmpdir(), 'acora-cmd') }, stopped = () => false) {
  return new Promise((resolve, reject) => {
    if (!isDir(cwd)) return reject(new Error('COMMAND_CWD_NOT_FOUND'));
    const win = process.platform === 'win32';
    // 종료 코드는 -Command와 비슷하게: 마지막 명령이 실패하면 그 프로그램의 종료 코드(없으면 1), 아니면 0. 명령 안의 exit N은 그대로
    const ps = '$ProgressPreference = "SilentlyContinue"; $OutputEncoding = [Console]::OutputEncoding = [Text.Encoding]::UTF8\n' + cmd
      + '\n$__ok = $?; $__code = $LASTEXITCODE; if (-not $__ok) { if ($__code) { exit $__code }; exit 1 }; exit 0\n';
    const file = win ? path.join(tmpDir, `c-${crypto.randomBytes(12).toString('hex')}.ps1`) : null;
    const rm = () => { if (file) try { fs.rmSync(file, { force: true }); } catch { /* 잠김: 다음 시작 때 지움 */ } };
    let child;
    try {
      if (win) { fs.mkdirSync(tmpDir, { recursive: true }); fs.writeFileSync(file, '﻿' + ps, { flag: 'wx' }); }
      const env = childEnv();
      child = win ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn('/bin/sh', ['-c', cmd], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    } catch { rm(); return reject(new Error('COMMAND_START_FAILED')); }
    const out = { stdout: [], stderr: [] }, size = { stdout: 0, stderr: 0 }, cut = { stdout: false, stderr: false };
    for (const k of ['stdout', 'stderr']) child[k].on('data', (b) => { const room = CMD_OUT_MAX - size[k]; if (room <= 0) { cut[k] = true; return; } if (b.length > room) cut[k] = true; out[k].push(b.subarray(0, room)); size[k] += Math.min(b.length, room); });
    let why = null, killing = Promise.resolve();
    const kill = (w) => { if (why) return; why = w; if (win) killing = new Promise((done) => execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => done())); else try { process.kill(-child.pid, 'SIGKILL'); } catch {} };
    const timer = setTimeout(() => kill('COMMAND_TIMEOUT'), (timeoutSec || CMD_TIMEOUT.def) * 1000);
    const poll = setInterval(() => { if (stopped()) kill('CANCELLED'); }, 300);
    const text = (k) => Buffer.concat(out[k]).toString('utf8') + (cut[k] ? `\n…(${CMD_OUT_MAX / 1024}KB까지만 남김)` : '');
    child.on('error', () => { clearTimeout(timer); clearInterval(poll); rm(); reject(new Error('COMMAND_START_FAILED')); });
    child.on('close', async (code) => {
      clearTimeout(timer); clearInterval(poll); rm();
      if (why) { await killing; return reject(new Error(why)); }
      const r = { exitCode: code ?? -1, stdout: text('stdout'), stderr: text('stderr') };
      if (r.exitCode !== 0) return reject(new Error(`COMMAND_EXIT ${r.exitCode}: ${r.stderr.trim().slice(-300) || r.stdout.trim().slice(-300)}`));
      resolve(r);
    });
  });
}

// 소속 agent: 주인의 agent만. 없는 id 400/404 · 남의 agent 403 (Workflow·보드 공용, server/blocks.mjs도 씀)
const agentErr = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
export const ownAgent = (d, id, owner) => {
  if (typeof id !== 'string' || !id) throw agentErr(400, 'INVALID_AGENT');
  const a = (d.agents || []).find((x) => x && x.id === id); if (!a) throw agentErr(404, 'AGENT_NOT_FOUND');
  if (a.owner !== owner) throw agentErr(403, 'NOT_AGENT_OWNER'); return a;
};
// 주인의 기본 agent (저장소 초안 dd 안에서): 표시(autoDefault) 붙은 것 → 같은 이름인 내 것 → 새로 만듦 (registry와 같은 이름 규칙·만들기 경로). Workflow·보드 공용
export const defaultAgent = (dd, owner) => {
  const mine = (dd.agents || []).filter((a) => a && a.owner === owner);
  const found = mine.find((a) => a.autoDefault) || mine.find((a) => a.name === DEFAULT_AGENT);
  if (found) return { agent: found, created: false };
  return { agent: addAgent(dd, { name: freeAgentName(dd, DEFAULT_AGENT), owner, role: '소속 agent가 없던 Automation·보드를 모아 둔 기본 agent', autoDefault: true }), created: true };
};

export function createWorkflows({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir, workspace, projects, blocks, onDelete = null }) { // onDelete(id): Workflow를 지운 뒤 부름 (예: 대화 기록 wfchat.drop)
  const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
  const makeId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  // { runs: { wfId: [...] }, notices: [...], dash: { 'wfId:nodeId': 대시보드 id }, fired: { 'wfId:nodeId': 마지막 예약 stamp }, lastTick } — 도메인 저장소 밖 (보드 실행 기록과 같은 방식)
  // dash: 대시보드를 고르지 않은 저장 노드가 처음 만든 대시보드 (사용자의 연결도는 고치지 않음). fired·lastTick: 재시작해도 같은 예약을 두 번 돌리지 않고, 꺼져 있던 동안 놓친 예약을 알림
  const stateFile = path.join(dataDir, 'workflow_state.json');
  const outDir = (id) => path.join(dataDir, 'workflow_out', id);
  const runDir = (id) => path.join(dataDir, 'workflow_run', id); // 명령 단계 기본 폴더 (빈 폴더, 파일 저장·결과 폴더와 따로)
  const CMD_TMP = path.join(dataDir, 'cmd_tmp'); // 명령 임시 .ps1 (시작 때 남은 것 지움)
  try { fs.rmSync(CMD_TMP, { recursive: true, force: true }); } catch { /* 없음·잠김 */ }
  const fpOf = (id, c) => commandFingerprint(c, c.cwd || runDir(id));
  const readState = () => { let s = {}; try { s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {} return { runs: s.runs || {}, notices: s.notices || [], dash: s.dash || {}, fired: s.fired || {}, lastTick: s.lastTick || null }; };
  let stateQ = Promise.resolve();
  const editState = (fn) => (stateQ = stateQ.then(() => { const s = readState(), r = fn(s); const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); return r; }));
  const toOwner = (owner, ev) => sendSseTo((cl) => cl.as === owner, ev);
  const running = new Set(); // 실행 중인 workflow id (한 workflow는 한 번에 하나)
  const cancelled = new Set(); // 실행 중에 지운 workflow id → 남은 노드 실행 안 함
  const stepping = new Map(); // '이 단계만 실행' 중인 workflow id → { cancel() } (한 workflow는 실행·단계 실행 합쳐 한 번에 하나)
  const draining = new Set(); // 중지·시간 상한으로 응답은 돌려줬지만 노드가 아직 끝나는 중인 workflow id → 끝날 때까지 새 실행·단계 실행 막음
  const busy = (id) => running.has(id) || stepping.has(id) || draining.has(id);
  const busyErr = (id) => err(409, 'ALREADY_RUNNING', !running.has(id) && !stepping.has(id) && draining.has(id) ? '앞 실행이 아직 끝나는 중이에요.' : undefined);
  // 노드별 마지막 입력(원본): 트리거로 이어지지 않은 노드를 '이 단계만 실행'할 때 씀 (기록의 미리보기는 잘릴 수 있어서)
  // 칸 두 개: 저장된 연결도 전체 실행 = workflow_inputs/<id>.json, 단계 실행(저장 안 한 연결도일 수 있음) = <id>.step.json. 단계 실행은 step 칸 먼저, 없으면 저장 칸
  const inputsFile = (id, slot = '') => path.join(dataDir, 'workflow_inputs', `${id}${slot ? '.' + slot : ''}.json`);
  const readInputs = (id, slot) => { try { return JSON.parse(fs.readFileSync(inputsFile(id, slot), 'utf8')); } catch { return {}; } };
  const writeInputs = (id, slot, all) => { const text = JSON.stringify(all); if (text.length > INPUTS_MAX) return;
    try { const f = inputsFile(id, slot); fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, text); fs.renameSync(tmp, f); } catch (e) { console.error('[workflows] inputs', e.message); } };
  function saveInputs(id, inputs, merge, slot) {
    if (!inputs) return;
    const all = merge ? readInputs(id, slot) : {};
    for (const [k, v] of Object.entries(inputs)) { if (v === undefined) continue; const t = JSON.stringify(v) ?? 'null'; if (t.length > INPUT_MAX) delete all[k]; else all[k] = v; }
    writeInputs(id, slot, all);
    if (!slot) { const st = readInputs(id, 'step'), old = Object.keys(inputs).filter((k) => k in st); if (old.length) { for (const k of old) delete st[k]; writeInputs(id, 'step', st); } } // 전체 실행이 더 새 값 → 같은 노드의 단계 실행 값은 버림
  }

  // ---------- 저장 ----------
  const person = (d, as) => { if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const own = (d, id, as) => {
    const w = (d.workflows || []).find((x) => x.id === id); if (!w) throw err(404, 'WORKFLOW_NOT_FOUND');
    if (w.owner !== person(d, as)) throw err(403, 'NOT_OWNER'); return w;
  };
  // 검사: checkFlow (위). ai = AI가 보낸 요청 (앱 도구: X-Origin-Id app-tools 또는 X-Agent-Id)
  const check = (d, flow, owner, agentId, ai = false) => checkFlow(d, flow, owner, { agentId, ai });
  const fromAI = (req) => req.headers['x-origin-id'] === 'app-tools' || !!req.headers['x-agent-id'];
  // 명령 단계 승인 상태 { 노드id: true|false } (화면 표시용)
  // 승인됨 = { ok: true, at }, 아니면 false
  const approvalOf = (w) => Object.fromEntries(w.flow.nodes.filter((n) => n.type === 'command').map((n) => { const a = w.approvals?.[n.id], f = fpOf(w.id, n.config); return [n.id, a?.fp === f.fp ? { ok: true, at: a.at, scripts: f.scripts.map((x) => x.path) } : false]; }));
  // 승인 확인 칸에 보일 스크립트 파일 (저장된 명령 기준, 지금 승인하면 내용 지문이 들어갈 파일)
  // + detached: 명령이나 그 스크립트가 따로 프로그램을 띄우는지 (승인 확인 칸 경고)
  const scriptsOf = (w) => Object.fromEntries(w.flow.nodes.filter((n) => n.type === 'command').map((n) => { const f = fpOf(w.id, n.config); return [n.id, { files: f.scripts.map((x) => x.path), detached: f.detached }]; }));
  // 연결도가 바뀌면 없어진 노드·명령(또는 폴더)이 바뀐 노드의 승인을 지움 (되돌려도 다시 승인)
  // 명령 설정(key)이 같으면 남김 → 스크립트 내용만 바뀐 경우 실행 때 '스크립트 내용이 바뀌어…'로 알려 줌
  const keepApprovals = (ap, flow) => Object.fromEntries(Object.entries(ap || {}).filter(([id, a]) => { const n = flow.nodes.find((x) => x.id === id); return n?.type === 'command' && a?.key === commandKey(n.config); }));
  const cleanName = (s, def) => String(s ?? '').trim().slice(0, 60) || def;
  const summary = (w, st) => { const r = st.runs[w.id]?.at(-1); return { id: w.id, name: w.name, agentId: w.agentId || null, enabled: !!w.enabled, updatedAt: w.updatedAt, nodes: w.flow.nodes.length,
    triggers: w.flow.nodes.filter((n) => WF_TRIGGERS.includes(n.type)).map((n) => n.type === 'trigger.schedule' ? (n.config.mode === 'daily' ? `매일 ${n.config.at}` : n.config.mode === 'weekly' ? `매주 ${n.config.days.map((x) => '일월화수목금토'[x]).join('·')} ${n.config.at}` : `${n.config.hours}시간마다`) : '수동'),
    projects: [...new Set(w.flow.nodes.map((n) => n.config?.projectId).filter((x) => typeof x === 'string' && x))], // 화면 '연결된 Workflow'용
    lastRun: r ? { at: r.at, status: r.status } : null, running: running.has(w.id), needsApproval: Object.values(approvalOf(w)).filter((x) => !x).length }; };
  const changed = (d, id) => broadcastSse({ type: 'DOMAIN_MUTATED', version: d.version, originId: 'workflows', mutation: 'WORKFLOWS_UPDATED', entity: { id } });

  // ---------- 노드 실행기 (handlers) ----------
  // logs: { 노드id: [steps, …] } agent 단계가 한 일 요약 (출력 {text} 밖, 실행 기록 단계의 log로 붙임). runAt: 실행 기록 시각 (승인 기록에 붙임, 단계 실행은 없음)
  // onHold(true|false): agent 단계가 도구 승인을 기다리는 동안 부르는 쪽 시간 상한을 멈춤 ('이 단계만 실행' STEP_MS)
  const handlersFor = (w, made = {}, stopped = () => false, logs = null, runAt = null, onHold = null) => ({
    fetch: (c) => blocks.doFetch(c), // 보드 fetch 노드와 같은 대행 (sample = 예시 데이터, http = 내 PC·사내망 거부 · 8초 · 1MB)
    agent: async (c, n) => { // 대화 없이 1회성 턴 (workspace.agentTurn). 출력은 {text}만 (뒤 단계 {{n1.text}}), 한 일 요약은 logs로
      let r;
      if (MOCK_AGENT) { { const mm = /\[mock-ms:(\d+)\]/.exec(String(c.prompt)); const ms = mm ? Math.min(+mm[1], 5000) : MOCK_AGENT_MS; if (ms) await new Promise((x) => setTimeout(x, ms)); } const d = await loadDomainStore(); const a = (d.agents || []).find((x) => x.id === c.projectId && x.owner === w.owner); if (!a) throw new Error('내 agent가 아님'); r = { text: `[가짜 agent ${a.name}] ${c.prompt}`, steps: [{ kind: 'tool', name: 'WebSearch', summary: `가짜 검색 ${String(c.prompt).slice(0, 100)}` }] }; }
      else r = await workspace.agentTurn({ owner: w.owner, projectId: c.projectId, text: c.prompt, timeoutMs: c.timeoutSec ? c.timeoutSec * 1000 : AGENT_MS, stopped,
        workflowId: w.id, node: n?.id, runAt, onHold, onWait: (x) => notice(w.owner, { workflowId: w.id, workflowName: w.name, level: 'warn', text: `승인 대기 — ${x.what}` }) }); // 도구 승인 대기 → 알림(종) 1건
      if (logs && n && r.steps?.length) (logs[n.id] ||= []).push(r.steps);
      return { text: r.text };
    },
    saveDashboard: async (c, content, n) => {
      const d = await loadDomainStore();
      if (!(d.agents || []).some((a) => a.id === c.projectId && a.owner === w.owner)) throw new Error('내 agent가 아님');
      if (c.mode === 'data-add') { // 고른 아티팩트의 데이터 칸에 행 추가 (key가 같은 행은 건너뜀). 화면(HTML)은 그대로
        let v = content;
        if (typeof v === 'string') { try { v = JSON.parse(v.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')); } /* agent 답의 코드 펜스는 벗김 */ catch { throw new Error('데이터에 추가할 값은 객체 또는 목록(JSON)'); } }
        const rows = Array.isArray(v) ? v : [v];
        if (!rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new Error('데이터에 추가할 값은 객체 또는 객체 목록');
        const r = await projects.dataWrite(c.projectId, c.dashboardId, { op: 'add', rows, key: c.key });
        return { dashboardId: c.dashboardId, added: r.added, skipped: r.skipped };
      }
      const html = typeof content === 'string' && /^\s*<(!doctype|[a-z][\w-]*[\s>/])/i.test(content) ? content : dataPage(c.title || w.name, content); // HTML이 아니면(JSON·글) 표·목록 기본 화면 (/lib/acora-artifact.css)
      const save = (id) => projects.dashSave(c.projectId, { id, title: c.title || w.name, html, note: `Automation: ${w.name}`, by: 'workflow' });
      if (c.dashboardId) { const x = await save(c.dashboardId); return { dashboardId: x.id, title: x.title }; } // 사용자가 고른 대시보드에 덮어씀 (없어졌으면 오류)
      // 고르지 않음: 이 실행에서 이미 만든 것(갈래가 합쳐져 두 번 와도 하나) → 기억한 것 → 새로 만듦. 기억한 것이 지워졌으면 새로 만들고 기억을 바꿈
      const key = `${w.id}:${n.id}`, remembered = made[n.id] || readState().dash[key];
      const mine = remembered && (d.dashboards || []).some((x) => x.id === remembered && x.projectId === c.projectId);
      const x = await save(mine ? remembered : undefined);
      made[n.id] = x.id;
      if (x.id !== remembered) await editState((st) => { st.dash[key] = x.id; });
      return { dashboardId: x.id, title: x.title };
    },
    saveFile: async (c, content) => {
      const t = new Date(), p2 = (x) => String(x).padStart(2, '0'), stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}`; // 이 PC 시각
      const base = String(c.name || 'output').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 60) || 'output';
      const ext = c.format;
      const text = ext === 'csv' ? toCsv(content) : ext === 'json' ? JSON.stringify(content, null, 2) : typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      if (Buffer.byteLength(text) > FILE_MAX) throw new Error('파일이 5MB를 넘음');
      fs.mkdirSync(outDir(w.id), { recursive: true });
      let name = `${stamp}-${base}.${ext}`; for (let i = 2; fs.existsSync(path.join(outDir(w.id), name)); i++) name = `${stamp}-${base}-${i}.${ext}`; // 같은 초에 또 실행해도 덮어쓰지 않음
      const f = path.join(outDir(w.id), name); fs.writeFileSync(f, ext === 'csv' ? '﻿' + text : text); // CSV는 엑셀에서 한글이 깨지지 않게 BOM
      pruneOut(w.id);
      return { path: f, name, size: fs.statSync(f).size };
    },
    command: async (c, n) => { // 저장된 Workflow의 승인 지문과 같을 때만 (단계 실행의 저장 안 한 연결도도 같은 규칙). 폴더를 안 정했으면 결과 폴더
      const cur = ((await loadDomainStore()).workflows || []).find((x) => x.id === w.id);
      let cwd = c.cwd; if (!cwd) { cwd = runDir(w.id); fs.mkdirSync(cwd, { recursive: true }); }
      const a = cur?.approvals?.[n.id], f = commandFingerprint(c, cwd);
      if (!a || a.fp !== f.fp) throw new Error(a && a.key === f.key ? 'NEEDS_APPROVAL: 스크립트 내용이 바뀌어 다시 승인이 필요해요.' : 'NEEDS_APPROVAL');
      return runCommand({ cmd: c.cmd, cwd, timeoutSec: c.timeoutSec, tmpDir: CMD_TMP }, stopped);
    },
    notify: async (c, message) => { const nt = await notice(w.owner, { workflowId: w.id, workflowName: w.name, level: 'info', text: message }); return { sent: true, message: nt.text }; },
  });
  // 결과 파일 상한: 이름이 시각 순이라 이름 순으로 오래된 것부터 지움
  function pruneOut(id) {
    const list = listFiles(id).reverse(); // 오래된 것 먼저
    let total = list.reduce((t, x) => t + x.size, 0), n = list.length;
    for (const x of list) { if (n <= OUT_COUNT_MAX && total <= OUT_BYTES_MAX) break; fs.rmSync(path.join(outDir(id), x.name), { force: true }); n--; total -= x.size; }
  }
  async function notice(owner, { workflowId, workflowName, level, text }) {
    const nt = { id: makeId('NT'), owner, workflowId, workflowName, level, text: String(text || '').slice(0, 1000), at: new Date().toISOString(), read: false };
    await editState((s) => { const mine = s.notices.filter((x) => x.owner === owner); const drop = new Set(mine.slice(0, Math.max(0, mine.length + 1 - NOTICE_MAX)).map((x) => x.id)); s.notices = [...s.notices.filter((x) => !drop.has(x.id)), nt]; }); // 사람마다 최근 100개
    toOwner(owner, { type: 'WORKFLOW_NOTICE', notice: nt });
    return nt;
  }

  // 한 번 실행: 시작 트리거 고르기 → 엔진 → 기록 → 실패면 주인에게 알림
  async function execute(w, trigger, startIds) {
    if (busy(w.id)) throw busyErr(w.id);
    const start = startIds || (() => { const m = w.flow.nodes.filter((n) => n.type === 'trigger.manual'); return (m.length ? m : w.flow.nodes.filter((n) => n.type === 'trigger.schedule')).map((n) => n.id); })();
    const run = { id: makeId('RUN'), at: new Date().toISOString(), trigger, status: 'running', steps: [], ms: 0 };
    if (!start.length) { run.status = 'error'; run.error = '트리거 노드가 없음 (수동 실행 또는 예약 노드를 넣으세요)'; }
    running.add(w.id);
    toOwner(w.owner, { type: 'WORKFLOW_RUN', workflowId: w.id, runId: run.id, status: 'running' });
    try {
      if (start.length) { const logs = {}; const { inputs, ...r } = await runWorkflow({ flow: w.flow, start, trigger, handlers: handlersFor(w, {}, () => cancelled.has(w.id), logs, run.at), cancelled: () => cancelled.has(w.id), onStep: (node, state, ms) => toOwner(w.owner, { type: 'WORKFLOW_STEP', workflowId: w.id, runId: run.id, id: w.id, node, state, ...(ms !== undefined ? { ms } : {}) }) }); Object.assign(run, r); if (!cancelled.has(w.id)) saveInputs(w.id, inputs, false);
        for (const s of run.steps) if (s.type === 'agent' && s.status === 'ok' && logs[s.node]?.length) s.log = logs[s.node].shift(); } // agent 단계 한 일 요약 → 기록 단계의 log (실행 기록 '자세히')
    } catch (e) { run.status = 'error'; run.error = String(e?.message || e).slice(0, 300); }
    finally { running.delete(w.id); }
    if (cancelled.delete(w.id)) return { ...run, status: 'cancelled' }; // 지운 Workflow: 기록·알림 없음
    const live = new Set(((await loadDomainStore()).workflows || []).map((x) => x.id));
    await editState((s) => { s.runs[w.id] = [...(s.runs[w.id] || []), run].slice(-RUN_MAX); for (const k of Object.keys(s.runs)) if (!live.has(k)) delete s.runs[k]; });
    toOwner(w.owner, { type: 'WORKFLOW_RUN', workflowId: w.id, runId: run.id, status: run.status });
    if (run.status === 'error') {
      const bad = run.steps.filter((s) => s.status === 'error').map((s) => `'${STEP_LABEL[s.type] || s.type}' 단계: ${plainError(s.error)}`).join(' · ') || plainError(run.error); // 쉬운 말만 (코드·id는 실행 기록 '자세히')
      await notice(w.owner, { workflowId: w.id, workflowName: w.name, level: 'error', text: `실행 실패 — ${bad}` });
    }
    return run;
  }

  // '이 단계만 실행': 화면의 (저장 안 한) 연결도에서 그 노드까지만. 트리거로 이어지면 트리거부터, 아니면 그 노드만 (입력 = 보낸 input → 저장된 마지막 입력)
  // 기록·알림 없음 (결과는 응답으로만). 노드 실행기는 보통 실행과 같음 (agent는 WORKFLOW_AGENT_MOCK 따름, 저장·알림 노드도 실제로 함)
  // 끝나는 경우: 다 돎 · 중지(POST step/cancel, Workflow 지우기) · 시간 상한(STEP_MS). 중지·상한이면 남은 노드는 실행 안 함, stepping은 항상 비움
  // 중지·상한이면 응답은 바로 돌려주되, 돌던 노드가 실제로 끝날 때까지 draining으로 새 실행·단계 실행을 막음 (409 '앞 실행이 아직 끝나는 중이에요.')
  // 입력은 step 칸에만 저장 (저장 안 한 연결도의 실험이 저장된 연결도 전체 실행의 입력을 덮지 않게)
  async function stepRun(w, flow, nodeId, input) {
    const sub = stepFlow(flow, nodeId), target = sub.nodes.find((n) => n.id === nodeId);
    const trig = sub.nodes.filter((n) => n.type === 'trigger.manual'), start = (trig.length ? trig : sub.nodes.filter((n) => n.type === 'trigger.schedule')).map((n) => n.id);
    const at = new Date().toISOString();
    if (!start.length && input === undefined) { for (const slot of ['step', '']) { const saved = readInputs(w.id, slot); if (nodeId in saved) { input = saved[nodeId]; break; } } }
    if (input === undefined && target.type === 'fetch') input = null; // 가져오기는 들어온 값 없이도 됨
    if (!start.length && input === undefined) return { status: 'error', steps: [{ node: nodeId, type: target.type, status: 'error', in: 'null', error: 'NO_INPUT', ms: 0, at }], ms: 0 };
    let stop = false, timer, end;
    const ended = new Promise((r) => { end = r; });
    stepping.set(w.id, { cancel: () => { stop = true; end({ status: 'cancelled', error: 'CANCELLED', steps: [], ms: 0 }); } });
    // 전체 상한 STEP_MS: agent 단계가 도구 승인을 기다리는 동안은 멈춤 (held = 기다리는 agent 단계 수), 다시 걸 때 남은 시간 최소 30초
    let left = STEP_MS, since = Date.now(), held = 0;
    const startT = () => { since = Date.now(); timer = setTimeout(() => { stop = true; end({ status: 'error', error: 'STEP_TIMEOUT', steps: [{ node: nodeId, type: target.type, status: 'error', in: 'null', error: 'STEP_TIMEOUT', ms: STEP_MS, at }], ms: STEP_MS }); }, left); };
    const onHold = (on) => { if (on) { if (held++ === 0) { clearTimeout(timer); left = Math.max(30000, left - (Date.now() - since)); } } else if (held > 0 && --held === 0 && !stop) startT(); };
    startT();
    let work = null, settled = false;
    try {
      work = runWorkflow({ flow: sub, start, trigger: 'manual', handlers: handlersFor(w, {}, () => stop || cancelled.has(w.id), null, null, onHold), cancelled: () => stop || cancelled.has(w.id), previewMax: STEP_PREVIEW, onStep: (node, state, ms) => toOwner(w.owner, { type: 'WORKFLOW_STEP', workflowId: w.id, id: w.id, node, state, ...(ms !== undefined ? { ms } : {}) }), ...(start.length ? {} : { entry: { node: nodeId, input } }) })
        .then(({ inputs, ...r }) => { if (!stop) saveInputs(w.id, inputs, true, 'step'); return r; });
      work.then(() => { settled = true; }, () => { settled = true; });
      return await Promise.race([work, ended]);
    } catch (e) { return { status: 'error', error: String(e?.message || e).slice(0, 300), steps: [], ms: 0 }; }
    finally {
      clearTimeout(timer); stepping.delete(w.id);
      if (work && !settled) { draining.add(w.id); work.then(() => draining.delete(w.id), () => draining.delete(w.id)); }
    }
  }

  // ---------- 예약 (서버가 켜져 있을 때만, 20초마다) ----------
  async function tick(now = new Date()) {
    const d = await loadDomainStore(), st = readState(), out = [], fire = {}, missed = [];
    const gap = st.lastTick && now - new Date(st.lastTick) > 90000; // 서버가 꺼져 있었음 (20초마다 도는데 90초 넘게 빔)
    for (const w of d.workflows || []) {
      if (!w.enabled) continue;
      for (const n of w.flow.nodes.filter((x) => x.type === 'trigger.schedule')) {
        const k = `${w.id}:${n.id}`;
        if (gap) { // 꺼져 있던 동안의 마지막 예약은 늦게 돌리지 않고 알림만
          const ls = lastScheduled(n.config, now);
          if (ls && ls.at > new Date(st.lastTick) && st.fired[k] !== ls.stamp) { fire[k] = ls.stamp; missed.push({ w, stamp: ls.stamp }); }
        }
        const stamp = scheduleStamp(n.config, now);
        if (!stamp || st.fired[k] === stamp) continue;
        fire[k] = stamp;
        if (busy(w.id)) { missed.push({ w, stamp, busy: true }); continue; }
        out.push([w, n.id]);
      }
    }
    await editState((x) => { Object.assign(x.fired, fire); x.lastTick = now.toISOString(); const live = new Set((d.workflows || []).map((w) => w.id)); for (const k of Object.keys(x.fired)) if (!live.has(k.split(':')[0])) delete x.fired[k]; });
    for (const m of missed) await notice(m.w.owner, { workflowId: m.w.id, workflowName: m.w.name, level: 'warn', text: m.busy ? `예약 시각(${m.stamp})에 앞 실행이 아직 끝나지 않아 건너뜀` : `서버가 꺼져 있어 예약(${m.stamp})을 놓침 — 늦게 돌리지 않았어요` });
    return Promise.all(out.map(([w, id]) => execute(w, 'schedule', [id]).catch((e) => console.error('[workflows]', e.message))));
  }
  const timer = setInterval(() => tick().catch((e) => console.error('[workflows] tick', e.message)), 20000);
  timer.unref?.();

  // ---------- '말로 만들기' (AI 초안, 저장 안 함) ----------
  const DRAFT_SYS = `너는 협업툴 Acora의 'Automation'(n8n식 자동화)를 짜는 도우미다. 사용자 문장을 보고 Automation 연결도 JSON 하나만 출력한다. 설명·마크다운 금지.
형식: {"nodes":[...],"edges":[...]}  화살표: {"from":["<노드id>","<출력>"],"to":["<노드id>","<입력>"],"map":{...선택}}
노드 종류 (type, 설정 config, 입력 → 출력):
- trigger.manual: {} · 입력 없음 → out  ('지금 실행' 버튼)
- trigger.schedule: {"mode":"daily","at":"HH:MM"} 또는 {"mode":"weekly","days":[0~6 일=0],"at":"HH:MM"} 또는 {"mode":"every","hours":N} · 입력 없음 → out
- fetch: {"mode":"sample","path":"<경로>"} · run → result. sample = 예시 데이터에서 경로로 값을 고름. (mode "http"는 사람만 편집 화면에서 넣음. 너는 절대 쓰지 않는다)
- map: {"map":{"<칸>":"<식>"}} · in → out
- condition: {"left":"<식>","op":"${COND_OPS.join('|')}","right":<식>} · in → true / false
- agent: {"projectId":"<agent id>","prompt":"<지시 글, {{...}} 틀 가능>"} · in → out ({"text": 답}). agent에게 한 턴 맡김. 이 agent의 아티팩트는 읽을 수 있다(dashboard_list·dashboard_read). 기존 아티팩트를 이어 쓰거나 누적할 때는 prompt에 '아티팩트 「제목」을 dashboard_read로 읽고 그 내용·디자인을 그대로 살려 새 내용만 더한다'처럼 쓴다. 누적용 복사본 파일을 따로 만들거나 명령 실행으로 앱 데이터 폴더를 읽고 쓰지 않는다 (아티팩트가 원본, 사람이 패널에서 고친 것도 거기 있음)
- save.dashboard: {"projectId":"<agent id>","title":"<제목>"} (+ "dashboardId" 있으면 그 아티팩트에 덮어써 저장) · in → out. 받은 값의 text를 그 agent의 아티팩트로 저장. {"mode":"data-add","dashboardId":"<아티팩트 id>","key":"<중복 기준 칸, 선택>"}이면 화면은 그대로 두고 받은 객체·목록을 그 아티팩트 데이터 칸에 행으로 추가 (출력 {dashboardId, added, skipped})
- save.file: {"format":"${FILE_FORMATS.join('|')}","name":"<파일 이름>"} · in → out. 받은 값을 파일로 저장
- notify: {"message":"<알림 글, {{...}} 틀 가능>"} · in → out. 앱 안 알림
${WF_COMMAND_GUIDE}
경로 문법: $ 다음에 .이름 · [숫자] · ['이름'] 만. 배열 길이는 $.length
식 문법 (임의 코드 금지): "$" = 지금 값 전체, "$.a.b[0]" = 지금 값 안 경로, "{{노드id.칸}}" = 그 노드의 마지막 출력 값, "{{$}}"·"{{$.a}}" = 지금 값, 글자에 섞으면 글자 틀, 그 밖의 값은 상수
규칙: 트리거 노드 하나 이상. 순환 금지. 노드 id는 영문·숫자·_·- 만. projectId는 아래 목록의 id만.`;
  const parseJson = (s) => { const t = String(s || ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
  async function draft(d, as, sentence) {
    const projs = (d.agents || []).filter((a) => a.owner === as).map((a) => ({ id: a.id, name: a.name, role: a.role || '' }));
    const dashes = (d.dashboards || []).filter((x) => projs.some((p) => p.id === x.projectId) && x.kind === 'html').map((x) => ({ id: x.id, projectId: x.projectId, title: x.title }));
    let prompt = `사용자 문장: ${sentence}\n\n내 agent:\n${JSON.stringify(projs, null, 1)}\n\n내 아티팩트:\n${JSON.stringify(dashes, null, 1)}\n\n예시 데이터 (fetch sample 모드로 읽음, 모양만 일부):\n${JSON.stringify(blocks.sampleShape(), null, 1)}\n\n연결도 JSON만 출력.`;
    let reason = '', calls = 0, raw = '';
    for (let i = 0; i < 2; i++) { // 형식·검사 실패면 이유를 붙여 1번 더
      calls++;
      const r = await callModel({ model: 'sonnet', system: DRAFT_SYS, prompt, timeoutMs: 180000 });
      if (!r.ok) { reason = `AI 호출 실패: ${String(r.error || '').slice(0, 200)}`; continue; }
      raw = String(r.output || '').slice(0, 3000);
      let j = parseJson(r.output); if (j?.flow) j = j.flow;
      const v = j ? check(d, j, as, null, true) : { ok: false, reason: 'JSON이 아님' };
      if (v.ok) return { ok: true, flow: v.flow, calls };
      reason = v.reason;
      prompt += `\n\n직전 답이 검사에서 떨어짐: ${reason}\n고쳐서 연결도 JSON만 다시 출력.`;
    }
    return { ok: false, reason, calls, raw };
  }

  // ---------- 결과 파일 ----------
  const listFiles = (id) => { try { return fs.readdirSync(outDir(id)).map((name) => { const s = fs.statSync(path.join(outDir(id), name)); return s.isFile() ? { name, size: s.size, at: s.mtime.toISOString() } : null; }).filter(Boolean).sort((a, b) => b.name.localeCompare(a.name)); } catch { return []; } };
  const fileOf = (id, name) => { const n = path.basename(String(name)); if (!n || n !== name || n.startsWith('.')) throw err(400, 'INVALID_NAME'); const f = path.join(outDir(id), n); if (!fs.existsSync(f)) throw err(404, 'FILE_NOT_FOUND'); return f; };
  const MIME = { csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8', md: 'text/markdown; charset=utf-8', txt: 'text/plain; charset=utf-8' };

  // ---------- 이전: agentId 없는(또는 주인의 agent가 아닌) Workflow에 소속 붙이기 (여러 번 해도 같음) ----------
  // 연결도 노드가 주인의 agent 하나만 쓰면 그 agent, 아니면 주인의 기본 agent(없으면 만듦). 바꿀 것이 없으면 저장소에 안 씀
  // 깨진 항목: 객체가 아니거나 id·주인이 없는 Workflow는 빼고(로그), 연결도가 없으면 빈 연결도, null 노드는 뺌 → 목록·실행이 죽지 않게
  // 실패하면 기억하지 않음 (다음 호출·다음 시작에 다시 시도)
  let migrating = null;
  const migrate = () => (migrating ||= migrateNow().catch((e) => { console.error('[workflows] 이전 실패 (다음에 다시 시도)', e?.message || e); migrating = null; return { moved: [], created: [], dropped: [] }; }));
  const badWf = (w) => !w || typeof w !== 'object' || typeof w.id !== 'string' || typeof w.owner !== 'string';
  const badFlow = (w) => !w.flow || typeof w.flow !== 'object' || !Array.isArray(w.flow.nodes) || !Array.isArray(w.flow.edges) || w.flow.nodes.some((n) => !n || typeof n !== 'object');
  async function migrateNow() {
    const d = await loadDomainStore();
    const lost = (dd, w) => !(dd.agents || []).some((a) => a && a.id === w.agentId && a.owner === w.owner);
    const list0 = Array.isArray(d.workflows) ? d.workflows : [];
    if (!list0.some((w) => badWf(w) || badFlow(w) || lost(d, w))) return { moved: [], created: [], dropped: [] };
    const { domain, result } = await mutateDomain((dd) => {
      const moved = [], created = [], dropped = [], fixed = [];
      if (!Array.isArray(dd.workflows)) dd.workflows = [];
      dd.workflows = dd.workflows.filter((w) => { if (badWf(w)) { dropped.push(JSON.stringify(w)?.slice(0, 120) ?? String(w)); return false; } return true; });
      for (const w of dd.workflows) {
        if (badFlow(w)) {
          const f = w.flow && typeof w.flow === 'object' ? w.flow : {};
          w.flow = { ...f, nodes: (Array.isArray(f.nodes) ? f.nodes : []).filter((n) => n && typeof n === 'object'), edges: Array.isArray(f.edges) ? f.edges.filter((e) => e && typeof e === 'object') : [] };
          fixed.push(w.id);
        }
        if (!lost(dd, w)) continue;
        const refs = [...new Set(w.flow.nodes.map((n) => n.config?.projectId).filter((id) => (dd.agents || []).some((a) => a && a.id === id && a.owner === w.owner)))];
        let agent = refs.length === 1 ? dd.agents.find((a) => a && a.id === refs[0]) : null;
        if (!agent) { const r = defaultAgent(dd, w.owner); agent = r.agent; if (r.created) created.push({ id: agent.id, name: agent.name, owner: w.owner }); }
        moved.push({ id: w.id, name: w.name, owner: w.owner, from: w.agentId || null, agentId: agent.id, agentName: agent.name });
        w.agentId = agent.id;
      }
      return { moved, created, dropped, fixed };
    });
    for (const x of result.dropped) console.log(`[workflows] 이전: 깨진 Automation 항목 뺌 ${x}`);
    for (const id of result.fixed) console.log(`[workflows] 이전: Automation ${id} 연결도의 깨진 노드·연결 정리`);
    for (const a of result.created) console.log(`[workflows] 이전: 기본 agent 만듦 ${a.name} (${a.id}, 주인 ${a.owner})`);
    for (const m of result.moved) console.log(`[workflows] 이전: Automation ${m.name} (${m.id}) → agent ${m.agentName} (${m.agentId})${m.from ? `, 전 소속 ${m.from}` : ''}`);
    if (result.created.length) broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'workflows', mutation: 'AGENTS_UPDATED', entity: { ids: result.created.map((a) => a.id) } });
    broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'workflows', mutation: 'WORKFLOWS_UPDATED', entity: { ids: result.moved.map((m) => m.id) } });
    return result;
  }

  // ---------- HTTP ----------
  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (!p.startsWith('/api/workflows')) return false;
    if (migrating) await migrating.catch(() => {}); // 시작 때 이전이 끝난 뒤에 응답 (목록의 agentId가 비지 않게)
    const body = ['POST', 'PUT', 'PATCH'].includes(M) ? await readJsonBody(req) : null;
    const d = await loadDomainStore();
    const as = body?.as ?? url.searchParams.get('as') ?? '';
    const ok = (x, s = 200) => { sendJson(res, s, { ok: true, ...x }); return true; };

    if (p === '/api/workflows/_tick' && M === 'POST' && TEST_HOOKS) { const now = new Date(body.now); if (isNaN(now)) throw err(400, 'INVALID_NOW'); const runs = await tick(now); return ok({ ran: runs.length }); }
    if (p === '/api/workflows' && M === 'GET') { // ?agent=ID 이면 그 agent 소속만
      person(d, as); const st = readState(), ag = url.searchParams.get('agent');
      return ok({ workflows: (d.workflows || []).filter((w) => w.owner === as && (!ag || w.agentId === ag)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((w) => summary(w, st)) });
    }
    if (p === '/api/workflows' && M === 'POST') { // { as, name?, flow?, enabled?, agentId? } agentId 없으면 주인의 기본 agent (없으면 만듦)
      person(d, as);
      const agentId = body.agentId == null ? null : ownAgent(d, body.agentId, as).id;
      const ai = fromAI(req), flow = body.flow ?? (ai ? undefined : { nodes: [], edges: [] }), v = check(d, flow, as, agentId, ai); // AI는 연결도 필수 (트리거 포함)
      if (!v.ok) { sendJson(res, 400, { ok: false, error: 'INVALID_FLOW', reason: v.reason }); return true; }
      let made = null;
      const { domain, result } = await mutateDomain((dd) => {
        let aid = agentId;
        if (aid) ownAgent(dd, aid, as); // 검사 뒤에 지워졌을 수 있음
        else { const r = defaultAgent(dd, as); aid = r.agent.id; if (r.created) made = r.agent; }
        const now = new Date().toISOString(), w = { id: makeId('WF'), name: cleanName(body.name, '새 Automation'), owner: as, agentId: aid, flow: v.flow, enabled: body.enabled === true, createdAt: now, updatedAt: now };
        (dd.workflows ||= []).push(w); return w;
      });
      if (made) broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'workflows', mutation: 'AGENTS_UPDATED', entity: made });
      changed(domain, result.id);
      return ok({ workflow: result }, 201);
    }
    if (p === '/api/workflows/draft' && M === 'POST') {
      person(d, as);
      const sentence = String(body.sentence || '').trim().slice(0, 500); if (!sentence) throw err(400, 'INVALID_SENTENCE');
      const r = await draft(d, as, sentence);
      sendJson(res, r.ok ? 200 : 422, r.ok ? { ok: true, flow: r.flow, calls: r.calls } : { ok: false, error: 'DRAFT_FAILED', reason: r.reason, calls: r.calls, raw: r.raw }); return true;
    }
    if (p === '/api/workflows/notices' && M === 'GET') { person(d, as); const all = readState().notices.filter((n) => n.owner === as).slice(-NOTICE_MAX).reverse(); return ok({ notices: all, unread: all.filter((n) => !n.read).length }); }
    if (p === '/api/workflows/notices/read' && M === 'POST') { person(d, as); await editState((s) => { for (const n of s.notices) if (n.owner === as) n.read = true; }); return ok({}); }

    const m = p.match(/^\/api\/workflows\/([\w-]+)(?:\/(run|step|step\/cancel|approve|runs|files|files\/open|files\/([^/]+)))?$/);
    if (!m) return false;
    const w = own(d, m[1], as), sub = m[2];
    if (!sub && M === 'GET') return ok({ workflow: { ...w, running: running.has(w.id), approval: approvalOf(w), approvalScripts: scriptsOf(w) } });
    if (!sub && M === 'PUT') {
      let v = null;
      const agentId = body.agentId === undefined ? w.agentId : ownAgent(d, body.agentId, as).id; // agentId를 주면 그 agent로 옮김
      if (body.flow !== undefined) { v = check(d, body.flow, as, agentId, fromAI(req)); if (!v.ok) { sendJson(res, 400, { ok: false, error: 'INVALID_FLOW', reason: v.reason }); return true; } }
      if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw err(400, 'INVALID_ENABLED');
      const { domain, result } = await mutateDomain((dd) => {
        const x = (dd.workflows || []).find((y) => y.id === w.id); if (!x) throw err(404, 'WORKFLOW_NOT_FOUND');
        if (v) { x.flow = v.flow; x.approvals = keepApprovals(x.approvals, v.flow); }
        if (body.agentId !== undefined) { ownAgent(dd, agentId, as); x.agentId = agentId; }
        if (typeof body.name === 'string') x.name = cleanName(body.name, x.name);
        if (body.enabled !== undefined) x.enabled = body.enabled;
        x.updatedAt = new Date().toISOString(); return x;
      });
      changed(domain, w.id);
      return ok({ workflow: { ...result, approval: approvalOf(result), approvalScripts: scriptsOf(result) } });
    }
    if (!sub && M === 'DELETE') {
      if (running.has(w.id)) cancelled.add(w.id); // 실행 중이면 남은 노드는 실행 안 함
      stepping.get(w.id)?.cancel(); // 단계 실행 중이면 멈춤
      for (const slot of ['', 'step']) fs.rmSync(inputsFile(w.id, slot), { force: true });
      const { domain } = await mutateDomain((dd) => { dd.workflows = (dd.workflows || []).filter((y) => y.id !== w.id); dd.approvals = (dd.approvals || []).filter((y) => y.workflowId !== w.id); }); // 그 Workflow의 승인 기록도 지움 (대기 중이면 단계는 '중단됨')
      await editState((s) => { delete s.runs[w.id]; for (const o of [s.dash, s.fired]) for (const k of Object.keys(o)) if (k.startsWith(w.id + ':')) delete o[k]; });
      try { await onDelete?.(w.id); } catch (e) { console.error('[workflows] onDelete', e.message); }
      changed(domain, w.id);
      return ok({}); // 결과 파일(workflow_out/<id>)은 사용자 자료라 남김
    }
    if (sub === 'run' && M === 'POST') {
      if (busy(w.id)) throw busyErr(w.id);
      const p2 = execute(w, 'manual');
      if (body.wait) return ok({ run: await p2 });
      p2.catch(() => {}); // 오래 걸릴 수 있음 (agent) → 기록·SSE로 알림
      if (running.has(w.id)) return ok({ started: true }, 202);
      return ok({ run: await p2 }); // 바로 끝났거나 실행 못 함(409)
    }
    if (sub === 'step' && M === 'POST') { // { node, flow?(편집 중인 것, 없으면 저장된 것), input?(앞 실행의 입력 JSON) } → { run }
      if (busy(w.id)) throw busyErr(w.id);
      const v = body.flow !== undefined ? check(d, body.flow, as, w.agentId, fromAI(req)) : { ok: true, flow: w.flow };
      if (!v.ok) { sendJson(res, 400, { ok: false, error: 'INVALID_FLOW', reason: v.reason }); return true; }
      if (typeof body.node !== 'string' || !v.flow.nodes.some((n) => n.id === body.node)) throw err(400, 'INVALID_NODE');
      return ok({ run: await stepRun(w, v.flow, body.node, body.input) });
    }
    if (sub === 'approve' && M === 'POST') { // { as, node } 저장된 연결도의 명령 단계를 지금 명령·폴더·시간 상한·스크립트 내용 그대로 승인
      // 경계: 바탕화면 앱 화면만 아는 비밀값(머리 X-Acora-UI, server/uisecret.mjs). AI 도구 요청·Origin 없는 요청도 거절
      if (fromAI(req) || !req.headers.origin) throw err(403, 'HUMAN_ONLY', '승인은 Acora 화면에서만 할 수 있어요.');
      if (!hasUiSecret()) throw err(403, 'DESKTOP_ONLY', '바탕화면 앱에서만 승인할 수 있어요.');
      if (!uiOk(req)) throw err(403, 'HUMAN_ONLY', '승인은 Acora 화면에서만 할 수 있어요.');
      const n = w.flow.nodes.find((x) => x.id === body.node && x.type === 'command'); if (!n) throw err(400, 'INVALID_NODE');
      const f = fpOf(w.id, n.config);
      const { domain, result } = await mutateDomain((dd) => {
        const x = (dd.workflows || []).find((y) => y.id === w.id); if (!x) throw err(404, 'WORKFLOW_NOT_FOUND');
        const cur = x.flow.nodes.find((y) => y.id === n.id); if (!cur || cur.type !== 'command' || commandKey(cur.config) !== f.key) throw err(409, 'FLOW_CHANGED', '승인하는 동안 명령이 바뀌었어요.');
        x.approvals = { ...keepApprovals(x.approvals, x.flow), [n.id]: { key: f.key, fp: f.fp, scripts: f.scripts.map((s) => s.path), at: new Date().toISOString() } }; return x;
      });
      changed(domain, w.id);
      return ok({ node: n.id, approval: approvalOf(result) });
    }
    if (sub === 'step/cancel' && M === 'POST') { const x = stepping.get(w.id); x?.cancel(); return ok({ cancelled: !!x }); }
    if (sub === 'runs' && M === 'GET') return ok({ runs: (readState().runs[w.id] || []).slice().reverse(), running: running.has(w.id) });
    if (sub === 'files' && M === 'GET') return ok({ files: listFiles(w.id), dir: outDir(w.id) });
    if (sub === 'files/open' && M === 'POST') { // 이 PC의 탐색기로 결과 폴더 열기 (로컬 앱)
      fs.mkdirSync(outDir(w.id), { recursive: true });
      if (process.platform === 'win32') spawn('explorer.exe', [outDir(w.id)], { detached: true, stdio: 'ignore' }).unref();
      return ok({ dir: outDir(w.id) });
    }
    if (m[3] && M === 'GET') {
      let name; try { name = decodeURIComponent(m[3]); } catch { throw err(400, 'INVALID_NAME'); }
      const f = fileOf(w.id, name), ext = path.extname(f).slice(1);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(f)); return true;
    }
    return false;
  }
  return { route, tick, migrate, quit: () => clearInterval(timer) };
}
