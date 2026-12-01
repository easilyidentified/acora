// Claude 번역기: 공통 AI 한 번 호출 complete() (제목·요약·Workflows 도우미). P3에서 server/ai/llm.mjs를 옮김 (앞단 server/ai/llm.mjs는 연결층만 부름)
// 길: `claude -p` headless CLI (API 키 없음). eval/lib.mjs callClaude에서 옮겨 옴
//
// 미리 켜 두기 (11-16, ../대조시험_데이터/file_test/README.md 11단계): 같은 설정(모델·지시문·형식)의 다음 호출에 쓸
// claude 프로그램을 1개 미리 켜서 대기시킴 → 시작 시간(약 1.6초)을 숨겨 판정 약 4초 → 2초.
//   - 프로그램 1개는 1건만 처리하고 종료 (대화가 쌓이지 않음). 대기 중에는 토큰을 쓰지 않음
//   - 대기 프로그램이 없으면 지금처럼 새로 켬. 10분 동안 안 쓰면 대기 프로그램을 끔 (메모리 절약)
//   - 끄기: 환경변수 LLM_PREWARM=0
import os from 'node:os';
import { spawnClaude, onLines, ISOLATE_SETTINGS } from './bin.mjs';
const PREWARM = process.env.LLM_PREWARM !== '0';
const IDLE_MS = 10 * 60 * 1000;

function buildArgs({ model, system, schema, effort }) {
  const args = ['-p', '--model', model, '--system-prompt', system, '--tools', '', '--strict-mcp-config',
    '--setting-sources', '', '--settings', ISOLATE_SETTINGS, '--no-session-persistence', // 개인 CLAUDE.md도 뺌 (bin.mjs ISOLATE_SETTINGS)
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
  if (schema) args.push('--json-schema', JSON.stringify(schema));
  if (effort) args.push('--effort', effort);
  return args;
}

// 프로그램 1개: 첫 'result' 줄을 기다림
function startProc(args) {
  const child = spawnClaude(args, { cwd: os.tmpdir() });
  const p = { child, alive: true, err: '', idleTimer: null };
  child.stdin.on('error', () => {}); // 프로그램이 먼저 끝나 쓰기 실패(EPIPE)해도 서버가 죽지 않게
  p.result = new Promise((resolve) => {
    onLines(child.stdout, (j) => { if (j.type === 'result') resolve({ j }); });
    child.stderr.on('data', (d) => (p.err += d));
    child.on('error', (e) => { p.alive = false; resolve({ error: String(e) }); });
    child.on('close', () => { p.alive = false; resolve({ error: (p.err || 'claude process exited').slice(0, 500) }); });
  });
  return p;
}

const warm = new Map(); // 설정 → 대기 중인 프로그램 1개
function setRef(p, on) {
  for (const x of [p.child, p.child.stdin, p.child.stdout, p.child.stderr]) try { on ? x?.ref?.() : x?.unref?.(); } catch { /* 무시 */ }
}
function refill(key, args) {
  if (!PREWARM) return;
  const p = startProc(args);
  p.idleTimer = setTimeout(() => { if (warm.get(key) === p) warm.delete(key); p.child.stdin.end(); }, IDLE_MS);
  p.idleTimer.unref?.();
  setRef(p, false); // 대기 중인 프로그램이 node 종료를 막지 않게
  warm.set(key, p);
}
process.on('exit', () => { for (const p of warm.values()) try { p.child.kill(); } catch { /* 이미 종료 */ } });

// model: 'haiku' | 'sonnet' | 'opus'
// returns { ok, output, model, api_ms, ttft_ms, wall_ms, cost_usd, usage, error }
export async function complete({ model, system, prompt, schema, effort, timeoutMs = 240000 }) {
  const t0 = Date.now();
  const args = buildArgs({ model, system, schema, effort });
  const key = JSON.stringify([model, system, schema || null, effort || null]);
  let p = warm.get(key);
  warm.delete(key);
  if (p) { clearTimeout(p.idleTimer); setRef(p, true); }
  if (!p || !p.alive) p = startProc(args);
  refill(key, args); // 다음 호출용
  const timer = setTimeout(() => p.child.kill(), timeoutMs);
  p.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }) + '\n');
  p.child.stdin.end();
  const { j, error } = await p.result;
  clearTimeout(timer);
  if (!j) return { ok: false, error, wall_ms: Date.now() - t0 };
  return {
    ok: !j.is_error && (schema ? j.structured_output != null : true),
    output: schema ? j.structured_output : j.result,
    model: Object.keys(j.modelUsage || {})[0],
    api_ms: j.duration_api_ms, ttft_ms: j.ttft_ms, wall_ms: Date.now() - t0,
    cost_usd: j.total_cost_usd, usage: j.usage, error: j.is_error ? j.result : undefined,
  };
}
