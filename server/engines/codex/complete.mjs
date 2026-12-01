// Codex 번역기: 공통 AI 한 번 호출 complete() (제목·요약·Workflows 도우미) = `codex exec --json` 한 번 (세션 파일 안 남김, 읽기 전용 격리)
// 근거 (refs/codex @7caec30): 인자 exec/src/cli.rs:78-110 · 출력 줄 exec/src/exec_events.rs:9-130 (thread.started · item.completed{agent_message} · turn.completed{usage} · turn.failed · error)
// 지시문(system)은 넘길 인자가 없어 글 앞에 붙임. 비용(USD)은 프로토콜에 없음 → cost_usd null
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnCodex, killTree } from './bin.mjs';

// 공통 schema → 엄격한 형식 (모든 칸 required + additionalProperties false, 선택 칸은 null 허용). 답에서 null 칸은 뺌
export function strictSchema(s) {
  if (!s || typeof s !== 'object') return s;
  if (s.type === 'array') return { ...s, items: strictSchema(s.items) };
  if (s.type !== 'object' || !s.properties) return s;
  const req = s.required || [];
  return { ...s, additionalProperties: false, required: Object.keys(s.properties),
    properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => { const x = strictSchema(v); return [k, req.includes(k) || !x || typeof x.type !== 'string' ? x : { ...x, type: [x.type, 'null'] }]; })) };
}
const dropNull = (v) => (Array.isArray(v) ? v.map(dropNull) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, dropNull(x)])) : v);
// '-' = 글은 stdin으로
export const execArgs = ({ model, schemaFile, effort, cwd }) => ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', cwd,
  ...(model ? ['-m', model] : []), ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []), ...(schemaFile ? ['--output-schema', schemaFile] : []), '-'];
// 출력 줄들 → { ok, output(마지막 답 글), usage, error }
export function readExec(lines) {
  let text = null, usage = null, error = '', done = false;
  for (const j of lines) {
    if (j.type === 'item.completed' && j.item?.type === 'agent_message') text = String(j.item.text ?? '');
    else if (j.type === 'turn.completed') { done = true; usage = j.usage || null; }
    else if (j.type === 'turn.failed') error = String(j.error?.message || 'turn failed');
    else if (j.type === 'error') error ||= String(j.message || 'error');
  }
  return { ok: done && !error && text !== null, output: text, usage, error: error || (done ? '' : 'codex exec가 끝나지 않음') };
}

// returns { ok, output, model, wall_ms, cost_usd, usage, error } (Claude complete와 같은 칸)
export async function complete({ model, system, prompt, schema, effort, timeoutMs = 240000 }) {
  const t0 = Date.now(), cwd = os.tmpdir();
  const schemaFile = schema ? path.join(cwd, `acora-schema-${crypto.randomBytes(6).toString('hex')}.json`) : null;
  if (schemaFile) fs.writeFileSync(schemaFile, JSON.stringify(strictSchema(schema)));
  try {
    const c = spawnCodex(execArgs({ model, schemaFile, effort, cwd }), { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const end = new Promise((res) => { c.on('error', (e) => res(String(e))); c.on('close', () => res('')); });
    c.stdout.setEncoding('utf8'); c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err = (err + d).slice(-500); });
    c.stdin.on('error', () => {});
    const timer = setTimeout(() => killTree(c), timeoutMs);
    c.stdin.end((system ? `<instructions>\n${system}\n</instructions>\n\n` : '') + prompt);
    const spawnErr = await end; clearTimeout(timer);
    const r = readExec(out.split('\n').flatMap((l) => { try { const j = JSON.parse(l); return j && typeof j === 'object' ? [j] : []; } catch { return []; } }));
    let output = r.output, ok = r.ok, error = r.error;
    if (ok && schema) { try { output = dropNull(JSON.parse(output)); } catch { ok = false; error = '형식(JSON)에 맞지 않는 답'; } }
    return { ok, output: ok ? output : undefined, model, wall_ms: Date.now() - t0, cost_usd: null, usage: r.usage, error: ok ? undefined : String(error || spawnErr || err || 'codex exec 실패').slice(0, 500) };
  } finally { if (schemaFile) fs.rmSync(schemaFile, { force: true }); }
}
