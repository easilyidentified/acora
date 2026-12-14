// Codex 실행 파일·환경·연결 (번역기 안에서만 씀). 근거: docs/specs/engine-neutral-build-v1.md C1 (refs codex-integration 1절)
// 연결 = `codex app-server` stdio, 한 줄 = JSON 하나 ("jsonrpc" 칸 없음). 요청 {id, method, params} · 알림 {method, params} · 답 {id, result | error}
// 실행 파일: CODEX_BIN(시험·직접 지정) → 공식 설치기 → npm 꾸러미 안 네이티브 codex(.exe) → PATH의 codex(.exe). Windows: 셔임(codex.cmd)은 안 씀 (프로세스 3겹 · spawn에 shell 필요)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { childEnv } from '../../uisecret.mjs';

import codexPaths from '../../../shared/codex-bin.cjs'; // 후보 목록 원본 하나 (바탕화면 앱 엔진 줄 desktop/engines/codex.cjs와 같이 씀, 운영체제별)
import osx from '../../../shared/os.cjs';

const candidates = () => codexPaths.candidates();
let found = null;
// 찾은 경로 (없으면 첫 후보 = 설치 안 됨). 못 찾았으면 부를 때마다 다시 찾음 (앱을 켠 채 설치한 경우)
export function codexBin() {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
  if (found && fs.existsSync(found)) return found;
  const c = candidates(); found = c.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
  return found || c[0];
}
export const installed = () => fs.existsSync(codexBin());

// 시험 전용: CODEX_BIN이 node(.exe)일 때만 앞에 붙일 인자 (JSON 배열, 예 ["tests/fake-codex.mjs"]). 실제 사용자는 안 씀
const testArgs = () => { if (!/^node(\.exe)?$/i.test(path.basename(codexBin()))) return []; try { const a = JSON.parse(process.env.ACORA_TEST_CODEX_ARGS || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
export const spawnCodex = (args, opts = {}) => spawn(codexBin(), [...testArgs(), ...args], { windowsHide: true, detached: process.platform !== 'win32', ...opts, env: { ...childEnv(), ...(opts.env || {}) } }); // 화면 비밀값은 절대 안 넘김 (server/uisecret.mjs)
// 프로세스 트리째 끝냄 (래퍼만 죽으면 app-server가 남음)
export const killTree = (child) => osx.killTree(child); // 운영체제별 (shared/os.cjs: Windows = taskkill /T /F)

const LINE_MAX = 32 * 1024 * 1024; // 한 줄 상한 (넘는 줄은 버림)
function onLines(stream, fn) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(line); } catch { continue; } if (m && typeof m === 'object') fn(m); }
    if (buf.length > LINE_MAX) buf = '';
  });
}
// 줄 단위 연결. on = { notify(method, params), request({id, method, params}) }
export function connect(child, on) {
  let next = 1; const wait = new Map();
  const write = (o) => { if (child.stdin.writable) child.stdin.write(JSON.stringify(o) + '\n'); };
  child.stdin.on('error', () => {}); // 프로그램이 먼저 끝나 쓰기 실패(EPIPE)해도 서버가 죽지 않게
  onLines(child.stdout, (m) => {
    if (typeof m.method === 'string') { if (m.id !== undefined) on.request?.(m); else on.notify?.(m.method, m.params || {}); return; }
    const w = wait.get(m.id); if (!w) return;
    wait.delete(m.id); clearTimeout(w.t);
    if (m.error) w.rej(Object.assign(new Error(String(m.error.message || 'codex 오류')), { code: m.error.code })); else w.res(m.result || {});
  });
  const failAll = (msg) => { for (const w of wait.values()) { clearTimeout(w.t); w.rej(new Error(msg)); } wait.clear(); };
  child.on('exit', () => failAll('codex 프로세스가 끝남')); child.on('error', () => failAll('codex를 띄우지 못함'));
  return {
    request: (method, params = {}, timeoutMs = 60000) => new Promise((res, rej) => { const id = next++; wait.set(id, { res, rej, t: setTimeout(() => { wait.delete(id); rej(new Error(`codex 응답 없음: ${method}`)); }, timeoutMs) }); write({ id, method, params }); }),
    notify: (method, params) => write({ method, ...(params ? { params } : {}) }),
    reply: (id, result) => write({ id, result }), // 서버 요청의 id는 받은 그대로 (정수·글 모두)
    fail: (id, code, message) => write({ id, error: { code, message } }),
  };
}
export const INIT = { clientInfo: { name: 'acora', title: 'Acora', version: '1' }, capabilities: { experimentalApi: true } };
// initialize → initialized (15초). 그 전의 다른 요청은 -32600
export async function handshake(rpc) { const r = await rpc.request('initialize', INIT, 15000); rpc.notify('initialized'); return r; }
