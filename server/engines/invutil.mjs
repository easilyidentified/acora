// 번역기들이 같이 쓰는 '이 엔진에 지금 있는 것' 읽기 조각 (공통 약속 inventory·catalog = engine.mjs). 엔진마다 다른 것(명령·폴더 자리·출력 모양)은 각 번역기 inventory.mjs
//   엔진 명령 한 번 · 폴더 읽기(스킬·받은 플러그인) · 마켓 항목 출처 → GitHub 주소 글 · 마지막으로 받은 것 + 뒤에서 새로
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { skillMeta } from '../capabilities.mjs';
import { t } from '../../shared/i18n/index.mjs';

export const fail = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
const FILE_MAX = 256 * 1024;

// 엔진 명령 한 번 → 표준 출력 글 (대화 아님, 모델 호출 없음). spawn = 그 엔진의 실행 함수 (args, opts) → 자식 프로세스
export function runCli(spawn, args, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const c = spawn(args, { cwd: os.tmpdir(), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '', done = false;
    const end = (e) => { if (done) return; done = true; clearTimeout(t_); e ? reject(e) : resolve(out); };
    const t_ = setTimeout(() => { try { c.kill(); } catch {} end(fail(504, 'ENGINE_TIMEOUT', t('invutil.err.engineTimeout'))); }, timeoutMs);
    c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8');
    c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
    c.on('error', () => end(fail(502, 'ENGINE_NOT_FOUND', t('invutil.err.engineNotRun'))));
    c.on('close', (code) => end(code === 0 || out.trim() ? null : fail(502, 'ENGINE_FAILED', (err.trim().split('\n').pop() || '엔진 명령 실패').slice(0, 200))));
  });
}
// 출력 글 → JSON (전체가 JSON이거나, 마지막 줄이 JSON 한 줄)
export const lastJson = (text) => { try { return JSON.parse(text); } catch {} try { return JSON.parse(String(text).trim().split(/\r?\n/).pop()); } catch { return null; } };

// ---------- 폴더 읽기 ----------
export const subdirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name); } catch { return []; } };
export const readSmall = (f) => { try { const st = fs.statSync(f); return st.isFile() && st.size <= FILE_MAX ? fs.readFileSync(f) : null; } catch { return null; } };
// 스킬 폴더들의 부모 → [{name, description, path}]
export function readSkills(parent, max = 500) {
  return subdirs(parent).slice(0, max).flatMap((d) => {
    const md = readSmall(path.join(parent, d, 'SKILL.md')); if (!md) return [];
    const m = skillMeta(md.toString('utf8'));
    return [{ name: m.name || d, description: m.description, path: path.join(parent, d) }];
  });
}
// 받은 플러그인 폴더 → server/plugins.mjs inspectPlugin이 보는 파일만 (큰 파일·나머지는 안 읽음. 명령·agent는 이름만)
//   manifests = 그 엔진이 플러그인 정보를 두는 자리 (먼저 있는 것). inspectPlugin이 읽는 자리('.claude-plugin/plugin.json')에 놓음 → 읽는 곳은 하나
export function pluginFiles(root, manifests = ['.claude-plugin/plugin.json'], mcpFiles = ['.mcp.json']) {
  const files = new Map(), read = (rel) => readSmall(path.join(root, ...rel.split('/')));
  const first = (rels, as) => { for (const rel of rels) { const b = read(rel); if (b) { files.set(as, b); return; } } };
  first(manifests, '.claude-plugin/plugin.json'); first(mcpFiles, '.mcp.json'); first(['hooks/hooks.json'], 'hooks/hooks.json');
  for (const d of subdirs(path.join(root, 'skills')).slice(0, 200)) { const b = read(`skills/${d}/SKILL.md`); if (b) files.set(`skills/${d}/SKILL.md`, b); }
  for (const k of ['commands', 'agents']) { let fsx = []; try { fsx = fs.readdirSync(path.join(root, k)).filter((f) => /\.md$/i.test(f)); } catch {} for (const f of fsx.slice(0, 500)) files.set(`${k}/${f}`, Buffer.alloc(0)); }
  return files;
}
export const mcpTarget = (x) => (x?.url ? { url: String(x.url) } : x?.command ? { command: [x.command, ...(Array.isArray(x.args) ? x.args : [])].join(' ').slice(0, 200) } : {});

// ---------- 마켓 항목 출처 ----------
export const ghRepo = (u) => (String(u || '').match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i) || [])[1] || null;
// 저장소·판·안쪽 폴더 → GitHub 주소 글 (server/plugins.mjs fetchSource가 받는 모양). GitHub가 아니거나 모양이 이상하면 null (Acora에 추가 못 함)
export function githubSource(repo, ref = '', sub = '') {
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]*$/.test(ref + sub) || (ref + sub).includes('..')) return { source: null, link: null };
  return { source: `https://github.com/${repo}/tree/${ref || 'HEAD'}${sub ? '/' + sub : ''}`, link: `https://github.com/${repo}` };
}

// ---------- 마지막으로 받은 것 + 뒤에서 새로 ----------
// 느린 엔진 명령의 결과: 마지막 것을 바로 주고(파일에도 남겨 다음 실행 때 바로 보임), 낡았거나(ttl) fresh면 뒤에서 새로 받음
//   file() = 남길 곳 (null이면 안 남김) · fetch(앞 값|null) → Promise<{…값}> · valid(읽은 것) · fallback = 실패했고 받은 것이 없을 때 둘 값 (있으면 ttl 동안 되풀이하지 않음, 없으면 다음에 또 해 봄)
//   → read({fresh}) = { …값, at(ISO|null), running } · read.put(앞 값 → 새 값) = 다른 길로 알게 된 새 값으로 덮어씀 (같은 파일, at = 지금. 새로 받기를 띄우지 않음)
export function lastResult({ file, ttl, fetch, valid, fallback = null, tag = '[engine]' }) {
  let cur, run = null, err = ''; // cur = { at, …값 } | null (undefined = 아직 파일을 안 읽음) · err = 마지막 받기가 실패한 이유 (성공하면 지움, v19 U5: 실패를 빈 목록으로 숨기지 않음)
  const load = () => { if (cur !== undefined) return cur; cur = null; try { const j = JSON.parse(fs.readFileSync(file(), 'utf8')); if (typeof j.at === 'string' && valid(j)) cur = j; } catch {} return cur; };
  const save = (v) => {
    cur = { at: new Date().toISOString(), ...v };
    try { const f = file(); if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(cur)); } } catch {}
  };
  const read = ({ fresh = false } = {}) => {
    const c = load();
    if (!run && (fresh || !c || Date.now() - Date.parse(c.at) > ttl)) {
      run = fetch(c).then((v) => { save(v); err = ''; }).catch((e) => { console.error(tag, e.message); err = String(e.reason || e.message || e).slice(0, 200); if (fallback) cur ||= { at: new Date().toISOString(), ...fallback }; }).finally(() => { run = null; });
    }
    return { ...(c || {}), at: c?.at || null, running: !!run, error: err };
  };
  read.put = (make) => { save(make(load())); };
  return read;
}
// MCP 상태 '마지막 결과' 한 벌 = 서버마다 [{name, status, error?, url?|command?, enabled?, tools?}] (엔진마다 파일 하나, 번역기 inventory.mjs)
//   새로 알게 된 목록이 그대로 목록이 됨 (없어진 서버는 빠짐). 새 줄에 없는 칸(예: 상태 조회에는 주소가 없음 · 설정 목록에는 도구가 없음)만 같은 이름의 앞 줄에서 이어 씀
export const keepKnown = (prev, next) => {
  const old = new Map((Array.isArray(prev) ? prev : []).map((s) => [s.name, s]));
  return (Array.isArray(next) ? next : []).map((s) => ({ ...old.get(s.name), ...s }));
};
