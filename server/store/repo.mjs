// 저장소 = 메모리 속 도메인(d.people·agents·convs·messages·dashboards·automations·approvals·proposals …) ↔ 파일 (docs/specs/storage-engine-v0.md 2절)
// 바깥 약속은 그대로: server.mjs loadDomainStore()/mutateDomain(). 이 모듈은 그 밑에서 읽기(load = 파일 → 도메인)·쓰기(save = 바뀐 것만 파일로)만 함
//
// 사용자 자산 HOME (보이는 폴더)                         앱 내부 상태 DATA (숨은 폴더)
//   agents\<agent 이름>\agent.json  {schema,id,name,…}    state.json        {schema, home(정해진 HOME), people, wfSaved, wfTrust, …그 밖 작은 칸}
//                       지침.md     (agent.instructions)   convs\<agent id | _assistant>\index.json  {schema, convs:[대화 기록]}
//                       memory\MEMORY.md(목차)+주제                                              <대화 id>.jsonl  한 줄 = 글 기록 (고침도 덧붙임, 같은 id는 마지막 것)
//                       automations\<이름>.json {schema,id,title,plan} (Automation의 workflow)   automations.json  {schema, items:[켜짐·다음·마지막 실행, workflow 경로]}
//                       artifacts\<이름>\meta.json · index.html · data.json            approvals.jsonl · proposals.jsonl (같은 방식)
//                       files\      (agent 작업 폴더 = Claude cwd)                     engines\claude\sessions.json (workspace.mjs)
//   automations\<이름>.json  (agent 없는 Automation)
//   artifacts\<이름>\       (agent 없는 아티팩트 = 기본 비서가 저장한 것, 짜임은 agent 폴더 안과 같음)
//   files\                 (기본 비서 작업 폴더)
//   .deleted\              (지운 agent 폴더를 옮겨 둠, 앱이 지우지 않음)
//
// - 이름 폴더: id는 파일 안에 고정, 폴더·파일 이름은 표시 이름 (safeName + 같은 이름이면 ' (2)'). 이름을 바꾸면 폴더도 바꿈
// - 쓰기 = 계획 → 실행 → 성공해야 기억 확정: 이름 자리·쓴 내용 기억은 사본에서 고치고, 끝까지 성공해야 바꿔 끼움. 중간에 실패하면 디스크를 다시 읽어 맞춤 (e.domain)
// - .jsonl: 새 기록·고친 기록을 끝에 덧붙임. 지운 기록이 있거나 쓸모없는 줄이 많아지면 통째로 다시 씀 (옛 파일의 지운 표시 {id, _deleted}도 읽음). 읽을 때 id마다 마지막 기록
// - 덧붙이다 꺼져 끝 줄이 깨졌으면 읽을 때 그 줄을 버리고 다음 쓰기에서 파일을 다시 씀
// - v19 B2: Automation 폴더 이름 workflows → automations. 그 묶음(agent · HOME)의 데이터 버전이 이름을 정함 (migrations.mjs WF_SINCE). 시작 때 폴더를 옮기고(moveOld) 못 옮긴 묶음은 옛 버전·옛 이름으로 남아 다음 시작 때 다시
// - 손으로 바꾼 폴더 (server/artwatch.mjs): rescanArts·rescanWfs가 그 묶음만 다시 읽어 도메인에 맞춤 (mutateDomain 안에서 부름)
// - 디스크 대기는 모두 async (Windows 잠금 다시 시도 중에도 서버가 멈추지 않게)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { safeName, uniqueName } from './paths.mjs';
import { SCHEMA, MIGRATIONS, migrate, WF_SINCE, wfFolder } from './migrations.mjs';

const COLLECTIONS = ['version', 'agents', 'convs', 'messages', 'dashboards', 'automations', 'approvals', 'proposals']; // 나머지 칸은 모두 state.json
const DEFAULT_PEOPLE = () => [{ handle: '@나', name: '나' }];
const ASSISTANT = '_assistant';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Windows: 백신·탐색기가 잠깐 잡고 있으면 EPERM/EBUSY → 조금 기다려 다시 (기다림은 async)
async function retry(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) { if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(e.code)) throw e; await sleep(25 * (i + 1)); }
  }
}
const renameRetry = (a, b) => retry(() => fsp.rename(a, b));
const rmRetry = (p) => retry(() => fsp.rm(p, { recursive: true, force: true }));
// 임시 파일에 쓰고 바꿔치기. 같은 파일은 한 줄로 (늦게 부른 것이 마지막에 남음), 임시 이름은 부를 때마다 다름
const chains = new Map(); let seq = 0;
export function writeAtomic(file, text) {
  const run = async () => {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${++seq}.tmp`;
    await fsp.writeFile(tmp, text);
    try { await renameRetry(tmp, file); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
  };
  const p = (chains.get(file) || Promise.resolve()).then(run);
  const tail = p.catch(() => {}); chains.set(file, tail);
  tail.then(() => { if (chains.get(file) === tail) chains.delete(file); });
  return p;
}

// 옛 구조(store.json 하나) 첫 실행: 옛 데이터를 <DATA>.old로 옮겨 두고 새로 시작 (옮겨 담기·지우기 없음, 사용자 결정 11-30)
// - 새 구조(state.json)가 이미 있으면 안 함: 옛 버전 앱이 빈 store.json을 다시 만들어도 새 데이터를 옮기지 않게
// - 옮기는 것 = 새 구조가 쓰지 않는 옛 저장만. store.json은 맨 끝에 (중간에 실패하면 다음 시작 때 이어 감)
const OLD_ITEMS = ['agent_work', 'dashboards', 'workspace_sessions.json', 'workflow_state.json', 'block_runlog.json'];
export async function retireOldData(dataDir) {
  if (!fs.existsSync(path.join(dataDir, 'store.json')) || fs.existsSync(path.join(dataDir, 'state.json'))) return null;
  let to = dataDir + '.old';
  for (let i = 2; fs.existsSync(to) && fs.existsSync(path.join(to, 'store.json')); i++) to = `${dataDir}.old-${i}`; // 이어 가기: store.json이 아직 안 옮겨진 .old는 다시 씀
  await fsp.mkdir(to, { recursive: true });
  for (const n of [...OLD_ITEMS, 'store.json']) { const f = path.join(dataDir, n); if (fs.existsSync(f)) await renameRetry(f, path.join(to, n)); }
  console.error('[store] 옛 데이터 →', to);
  return to;
}

// 읽은 폴더·파일 이름이 어떤 이름에서 왔나 (끝의 ' (2)' 떼기). 이름과 다르면 첫 save가 이름에 맞춰 바꿈 (못 바꿨던 것·손으로 바꾼 것)
const baseOf = (n) => n.replace(/ \(\d+\)$/, '');
// 지운 agent 폴더 이름 끝에 붙는 시각 (내 PC 시각, 예 2026-11-30-01-20-05)
const localStamp = (t = new Date()) => [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds()].map((v) => String(v).padStart(2, '0')).join('-');
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const readJson = (f) => { const t = readText(f); if (t === null) return null; try { return JSON.parse(t); } catch { console.error('[store] 깨진 파일:', f); return null; } };
// 폴더 읽는 순서 = 이름순 (대문자로 맞춰 비교 = Windows NTFS 순서). 운영체제마다 readdir 순서가 달라(Mac APFS = 해시 순) 다시 읽은 agent·아티팩트 순서가 바뀌지 않게 (12-01 M2)
const byName = (a, b) => { const x = a.toUpperCase(), y = b.toUpperCase(); return x < y ? -1 : x > y ? 1 : 0; };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort(byName); } catch { return []; } };
const jsonFiles = (d) => { try { return fs.readdirSync(d).filter((n) => n.endsWith('.json')).sort(byName); } catch { return []; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const json = (o) => JSON.stringify(o, null, 2) + '\n';
// workflow 파일로 읽을 수 있나: id + plan.nodes 목록 (손으로 고치다 틀린 파일 = 깨진 파일과 같이 봄: 기록은 두고 plan 없음). 읽기(load)·다시 읽기(rescanWfs) 같은 검사
const wfOk = (w, f) => { if (!w?.id) return false; if (Array.isArray(w.plan?.nodes)) return true; console.error('[store] workflow 모양이 아닌 파일:', f); return false; };
const newer = (a, b) => String(a?.updatedAt || a?.createdAt || '') > String(b?.updatedAt || b?.createdAt || ''); // 같은 id가 둘이면 더 최근 것
// .jsonl 읽기 → { items(id마다 마지막 기록, 처음 나온 순서), lines(디스크 줄 수), bad(깨진 줄 수) }
function readJsonl(f) {
  const t = readText(f); if (t === null) return { items: [], lines: 0, bad: 0 };
  const byId = new Map(); let bad = 0, lines = 0, anon = 0;
  for (const line of t.split('\n')) {
    if (!line.trim()) continue; lines++;
    let o; try { o = JSON.parse(line); } catch { bad++; continue; }
    const id = o?.id ?? `#${anon++}`;
    if (o?._deleted) byId.delete(id); else byId.set(id, o);
  }
  if (bad) console.error('[store] 깨진 줄', bad, '개 버림:', f);
  return { items: [...byId.values()], lines, bad };
}

// beforeMove = 옛 폴더를 옮기기 직전 한 번 (서버 = Acora 데이터 사본, server/backup.mjs) · renameDir = 옛 폴더 옮기기 (시험이 잠금 실패를 넣음)
export function createRepo({ dataDir, home, recordHome = home, migrations = MIGRATIONS, schema = SCHEMA, beforeMove = null, renameDir = renameRetry }) {
  const agentsRoot = path.join(home, 'agents');
  // 기억 = 이름 자리 id → { parent, name, base, gone? } + 파일 열쇠 → 지난번 쓴 내용 + 다음 save가 치울 것
  //   base = 이름에서 만든 폴더 이름 (이름이 그대로면 폴더도 그대로). gone = 앱이 켜진 동안 폴더가 사라짐 (사용자가 지움) → 그 아래는 쓰지 않음
  //   old = 옛 폴더 이름(workflows)을 쓰는 agent id (못 옮긴 것) · oldHome = HOME 바로 아래도 옛 이름
  const fresh = () => ({ agents: new Map(), arts: new Map(), wfs: new Map(), cache: new Map(), cleanup: [], old: new Set(), oldHome: false });
  const copy = (m) => new Map([...m].map(([k, v]) => [k, { ...v, ...(v.ids ? { ids: new Map(v.ids) } : {}) }]));
  let st = fresh();
  const ops = []; // 시험·점검용: 최근 디스크 작업 [{op, file}]
  const op = (o, file) => { ops.push({ op: o, file }); if (ops.length > 500) ops.shift(); };

  const agentDir = (id) => { const x = st.agents.get(id); return x && !x.gone ? path.join(agentsRoot, x.name) : null; };
  // 묶음(parent = agent id | null = agent 없음)의 아티팩트·Automation 폴더. agent 폴더가 없으면 null
  const artsDir = (parent) => (parent ? (agentDir(parent) ? path.join(agentDir(parent), 'artifacts') : null) : path.join(home, 'artifacts'));
  const artifactDir = (id) => { const x = st.arts.get(id), p = x && !x.gone && artsDir(x.parent); return p ? path.join(p, x.name) : null; };
  // 폴더 이름 → 아티팩트 id (파일 감시 server/artwatch.mjs가 씀). 모르는 폴더 = null
  //   agentName = agent 폴더 이름 | null (HOME\artifacts)
  const agentAt = (name) => { for (const [id, x] of st.agents) if (!x.gone && x.name === name) return id; return null; };
  const artifactAt = (agentName, artName) => { const p = agentName === null ? null : agentAt(agentName); if (agentName !== null && !p) return null; for (const [id, x] of st.arts) if (!x.gone && x.name === artName && (x.parent || null) === p) return id; return null; };
  // 감시가 본 폴더 → 묶음 {id: agent id | null, wf: 그 묶음의 Automation 폴더 이름} (모르는 agent 폴더 = null)
  const groupAt = (agentName) => { if (agentName === null) return { id: null, wf: wfFolder(st.oldHome) }; const id = agentAt(agentName); return id ? { id, wf: wfFolder(st.old.has(id)) } : null; };
  const groups = () => [null, ...[...st.agents].filter(([, x]) => !x.gone).map(([id]) => id)];
  const wfDir = (agentId) => (agentId ? (agentDir(agentId) ? path.join(agentDir(agentId), wfFolder(st.old.has(agentId))) : null) : path.join(home, wfFolder(st.oldHome)));
  const wfFile = (id) => { const x = st.wfs.get(id), d = x && wfDir(x.parent); return d ? path.join(d, x.name) : null; };
  const wasWfFile = (id) => { const x = st.wfs.get(id), ag = x?.parent && st.agents.get(x.parent); return ag ? path.join(agentsRoot, ag.name, wfFolder(st.old.has(x.parent)), x.name) : null; }; // 사라진(gone) 폴더 안 자리 = 기록용 경로
  const convDir = (group) => path.join(dataDir, 'convs', safeName(group, ASSISTANT));
  const groupOf = (c) => c.projectId || ASSISTANT;
  const capOf = (kind) => Math.min(schema[kind] || 1, WF_SINCE[kind] - 1); // 옛 폴더로 남은 묶음의 버전 (옮기기 전 번호)
  const stamp = (o, kind, old = false) => ({ schema: old ? capOf(kind) : schema[kind] || 1, ...o });
  const unstamp = (o) => { const { schema: _s, ...x } = o; return x; };
  const mig = (kind, o, mark, old = false) => { const r = migrate(kind, o, migrations, old ? { ...schema, [kind]: capOf(kind) } : schema); if (r.changed) mark(); return unstamp(r.value); };
  // 옛 폴더 옮기기 (v19 B2): <dir>\workflows → automations. → true = 새 이름을 씀 (옮겼거나 옮길 것이 없음) · false = 못 옮김 (옛 이름·옛 버전 그대로, 다음 시작 때 다시)
  //   moved = 이번 실행에서 새 이름이 된 묶음 (버전 파일을 다시 쓰기 전에 디스크를 다시 읽어도 새 이름) · 옮기기 전 백업은 실행마다 한 번, 백업이 안 되면 옮기지 않음
  const moved = new Set(), HOME_KEY = ':home'; let backed = null;
  async function moveOld(key, dir) {
    if (moved.has(key)) return true;
    const from = path.join(dir, wfFolder(true)), to = path.join(dir, wfFolder(false));
    if (fs.existsSync(from)) {
      try { await (backed ||= Promise.resolve().then(() => beforeMove?.())); await renameDir(from, to); }
      catch (e) { console.error('[store] 옛 폴더 옮기기 실패 (다음 시작 때 다시):', from, e.code || e.message); return false; }
      op('rename', to);
    }
    moved.add(key); return true;
  }

  // 이름 자리 정하기: 이름(base)·부모가 그대로면 그대로, 아니면 부모 폴더 안에서 겹치지 않는 이름 (대소문자 무시, 디스크에 있는 남의 폴더도 피함)
  function place(map, id, parent, base, parentDir, ext = '') {
    const cur = map.get(id);
    if (cur && cur.parent === parent && cur.base === base) return null;
    const own = cur && cur.parent === parent ? cur.name.toLowerCase() : null;
    const sib = new Set([...map].filter(([k, v]) => k !== id && v.parent === parent).map(([, v]) => v.name.toLowerCase()));
    const name = uniqueName(base, (n) => sib.has(n.toLowerCase()) || (n.toLowerCase() !== own && fs.existsSync(path.join(parentDir, n))), ext);
    map.set(id, { parent, name, base });
    return { cur, name };
  }
  // 폴더가 옮겨지면 그 안 파일의 기억도 새 경로로
  const rebase = (from, to) => { for (const v of st.cache.values()) if (v.file.startsWith(from + path.sep)) v.file = to + v.file.slice(from.length); };
  const forget = (dir) => { for (const [k, v] of st.cache) if (v.file.startsWith(dir + path.sep)) st.cache.delete(k); };
  // 폴더 옮기기(이름 바뀜) 또는 만들기. 옮기기에 실패하면(그 폴더를 쓰는 프로그램이 있음) 옛 이름 그대로 두고 false → 다음 시작 때 다시 맞춤
  async function moveDir(from, to) {
    if (from && from !== to && fs.existsSync(from)) {
      try { await fsp.mkdir(path.dirname(to), { recursive: true }); await renameRetry(from, to); } catch (e) { console.error('[store] 폴더 이름 바꾸기 실패 (다음 시작 때 다시):', from, '→', to, e.code || e.message); return false; }
      op('rename', to); rebase(from, to);
    } else if (!fs.existsSync(to)) { await fsp.mkdir(to, { recursive: true }); op('mkdir', to); }
    return true;
  }
  // 있던 폴더가 사라졌으면(앱이 켜진 동안 사용자가 옮기거나 지움): 같은 id의 폴더를 찾아 이어 가고, 없으면 gone (빈 폴더를 새로 만들지 않음)
  function verify(map, id, dir, parentDir, idFile) {
    const cur = map.get(id);
    if (!cur || cur.gone || fs.existsSync(dir(id))) return;
    const found = dirs(parentDir).find((n) => readJson(path.join(parentDir, n, idFile))?.id === id);
    if (found) { forget(dir(id)); map.set(id, { ...cur, name: found, base: baseOf(found) }); console.error('[store] 옮겨진 폴더를 찾음:', found); }
    else { forget(dir(id)); map.set(id, { ...cur, gone: true }); console.error('[store] 폴더가 사라짐 (다시 만들지 않음):', id); }
  }
  // 자리를 정하고 폴더를 맞춤. 못 옮겼으면 이름 자리는 옛 폴더로 (base는 새 이름 — 같은 save가 계속 다시 시도하지 않게)
  async function placeDir(map, id, parent, base, parentDir, dirOf) {
    if (map.get(id)?.gone) return;
    const before = map.has(id) ? dirOf(id) : null, r = place(map, id, parent, base, parentDir);
    if (r && !(await moveDir(before, dirOf(id)))) map.set(id, { ...map.get(id), name: r.cur.name, parent: r.cur.parent });
  }

  // 도메인 → 파일 목록 (열쇠 → {file, text} | {file, items:[[id, 줄]]})
  function layout(d) {
    const out = new Map();
    const rest = {}; for (const [k, v] of Object.entries(d)) if (!COLLECTIONS.includes(k)) rest[k] = v;
    out.set('state', { file: path.join(dataDir, 'state.json'), text: json(stamp({ ...(recordHome ? { home: recordHome } : {}), ...rest }, 'state', st.oldHome)) });
    for (const a of d.agents || []) {
      const dir = agentDir(a.id); if (!dir) continue;
      const { instructions, ...x } = a;
      out.set('agent:' + a.id, { file: path.join(dir, 'agent.json'), text: json(stamp(x, 'agent', st.old.has(a.id))) });
      out.set('instr:' + a.id, { file: path.join(dir, '지침.md'), text: String(instructions || '') });
    }
    for (const x of d.dashboards || []) {
      const dir = artifactDir(x.id); if (!dir) continue;
      const { projectId: _p, ...m } = x;
      out.set('art:' + x.id, { file: path.join(dir, 'meta.json'), text: json(stamp(m, 'artifact')) });
    }
    const autos = [];
    for (const a of d.automations || []) {
      const { title, plan, workflow, ...s } = a;
      if (!plan) { if (workflow) autos.push({ ...s, workflow }); continue; } // workflow 파일이 없어진 Automation: 기록은 그대로 둠 (파일을 되살리면 다시 이어짐)
      const file = wfFile(a.id);
      if (!file) { const was = wasWfFile(a.id); if (was) autos.push({ ...s, workflow: path.relative(home, was).split(path.sep).join('/') }); continue; } // agent 폴더가 사라짐: 위와 같은 규칙 = 기록은 둠, 파일은 안 씀 (점검 G5)
      out.set('wf:' + a.id, { file, text: json(stamp({ id: a.id, title, plan }, 'workflow')) });
      autos.push({ ...s, workflow: path.relative(home, file).split(path.sep).join('/') });
    }
    if (autos.length) out.set('automations', { file: path.join(dataDir, 'automations.json'), text: json(stamp({ items: autos }, 'automations')) });
    const groups = new Map(), convGroup = new Map();
    for (const c of d.convs || []) { const g = groupOf(c); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); convGroup.set(c.id, g); }
    for (const [g, list] of groups) out.set('convs:' + g, { file: path.join(convDir(g), 'index.json'), text: json(stamp({ convs: list }, 'convs')) });
    const msgs = new Map();
    for (const m of d.messages || []) {
      const cid = typeof m.channelId === 'string' && m.channelId.startsWith('conv:') ? m.channelId.slice(5) : null;
      if (!cid || !convGroup.has(cid)) continue; // 대화가 없는 글은 저장하지 않음
      const { channelId: _c, ...x } = m;
      if (!msgs.has(cid)) msgs.set(cid, []); msgs.get(cid).push([m.id, JSON.stringify(stamp(x, 'message'))]);
    }
    for (const [cid, items] of msgs) out.set('msgs:' + cid, { file: path.join(convDir(convGroup.get(cid)), safeName(cid) + '.jsonl'), items });
    const jl = (key, list, kind, name) => { if (list?.length) out.set(key, { file: path.join(dataDir, name), items: list.map((x, i) => [x.id ?? `#${i}`, JSON.stringify(stamp(x, kind))]) }); };
    jl('approvals', d.approvals, 'approval', 'approvals.jsonl');
    jl('proposals', d.proposals, 'proposal', 'proposals.jsonl');
    return out;
  }
  // v18 (agent schema 2): 옛 메모리 한 파일 → 주제 파일 old-memory.md + 새 목차 MEMORY.md (폴더의 .md마다 한 줄). 내용은 판단하지 않음, 나누기·정리는 그 뒤 agent(엔진)가
  //   차례 = 주제 파일 먼저 → 목차: 그 사이 꺼지면 옛 글이 두 곳에 남음 (잃지 않음). 비었거나 없으면 아무것도 안 함
  async function memIndex(dir) {
    const idx = path.join(dir, 'MEMORY.md'); let old;
    try { old = await fsp.readFile(idx, 'utf8'); } catch { return; }
    if (!old.trim()) return;
    const names = new Set(await fsp.readdir(dir)); let n = 'old-memory.md';
    for (let i = 2; names.has(n); i++) n = `old-memory-${i}.md`;
    await writeAtomic(path.join(dir, n), `---\nname: old-memory\ndescription: v18 전 메모리 한 파일 전체 (주제별 파일로 나눠 옮길 것)\nmetadata:\n  type: project\n---\n\n${old}`); op('write', path.join(dir, n));
    const files = [...names, n].filter((f) => /\.md$/i.test(f) && f !== 'MEMORY.md').sort();
    const line = (f) => (f === n ? `- [이전 메모리](${f}) — v18 전 메모리 한 파일 전체. 주제별 파일로 나눠 옮기고 이 줄을 고칠 것` : `- [${f.replace(/\.md$/i, '')}](${f})`);
    await writeAtomic(idx, files.map(line).join('\n') + '\n'); op('write', idx);
  }
  const unlink = async (f) => { try { await retry(() => fsp.unlink(f)); op('unlink', f); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
  async function trash(from, label) {
    const bin = path.join(home, '.deleted'), to = path.join(bin, uniqueName(`${label} ${localStamp()}`, (n) => fs.existsSync(path.join(bin, n))));
    await fsp.mkdir(bin, { recursive: true }); await renameRetry(from, to); op('trash', to);
  }
  // jsonl: 같은 파일이면 바뀐 기록만 덧붙임. 처음·다른 경로·쓸모없는 줄이 많으면 통째로
  //   지운 기록이 있으면 통째로 (12-02 B3a: 지운 것의 옛 줄이 디스크에 남지 않게. 읽기는 옛 파일의 지운 표시 줄도 그대로 앎)
  async function writeJsonl(k, w, c) {
    const ids = new Map(w.items);
    if (!c || c.file !== w.file || !c.ids || c.lines > 2 * w.items.length + 50 || [...c.ids.keys()].some((id) => !ids.has(id))) {
      await writeAtomic(w.file, w.items.map(([, l]) => l).join('\n') + '\n'); op('write', w.file);
      return { file: w.file, ids, lines: w.items.length };
    }
    const add = w.items.filter(([id, l]) => c.ids.get(id) !== l).map(([, l]) => l);
    if (add.length) { await retry(() => fsp.appendFile(w.file, add.join('\n') + '\n')); op('append', w.file); }
    return { file: w.file, ids, lines: c.lines + add.length };
  }

  // 바뀐 것만 디스크로. 실패하면 디스크를 다시 읽어 기억을 맞추고, 그 도메인을 e.domain에 실어 던짐 (server.mjs가 메모리를 그것으로 바꿈)
  async function save(d) {
    const prev = st;
    st = { agents: copy(prev.agents), arts: copy(prev.arts), wfs: copy(prev.wfs), cache: copy(prev.cache), cleanup: [...prev.cleanup], old: new Set(prev.old), oldHome: prev.oldHome };
    try { await apply(d); }
    catch (e) {
      console.error('[store] 쓰기 실패 → 디스크를 다시 읽음:', e.code || e.message);
      try { st = fresh(); e.domain = await load({ write: false }); } catch (e2) { st = prev; console.error('[store] 다시 읽기 실패:', e2.message); }
      throw e;
    }
  }
  async function apply(d) {
    // 1. agent 폴더: 지운 agent는 .deleted로 옮김 (작업 파일이 들어 있음). 못 옮기면 폴더는 두고 agent.json 등은 5에서 지움 → 다시 읽히지 않음
    const ids = new Set((d.agents || []).map((a) => a.id));
    for (const [id, x] of [...st.agents]) {
      if (ids.has(id)) continue;
      const from = path.join(agentsRoot, x.name);
      st.agents.delete(id); st.old.delete(id);
      for (const m of [st.arts, st.wfs]) for (const [k, v] of [...m]) if (v.parent === id) m.delete(k);
      if (x.gone || !fs.existsSync(from)) { forget(from); continue; }
      try { await trash(from, x.name); forget(from); } catch (e) { console.error('[store] 지운 agent 폴더 옮기기 실패:', from, e.code || e.message); }
    }
    for (const a of d.agents || []) {
      verify(st.agents, a.id, agentDir, agentsRoot, 'agent.json');
      await placeDir(st.agents, a.id, null, safeName(a.name, 'agent'), agentsRoot, agentDir);
    }
    // 2. 아티팩트 폴더: 지운 것은 폴더째 지움 (전과 같음), 제목이 바뀌면 폴더 이름도
    const live = (x) => !x.projectId || !!agentDir(x.projectId); // agent 없음 = HOME\artifacts
    const arts = new Set((d.dashboards || []).filter(live).map((x) => x.id));
    for (const [id, x] of [...st.arts]) {
      if (arts.has(id) || (x.parent && st.agents.get(x.parent)?.gone)) continue;
      const dir = artifactDir(id); st.arts.delete(id);
      if (dir) { await rmRetry(dir); op('rmdir', dir); forget(dir); }
    }
    for (const x of d.dashboards || []) {
      if (!live(x)) continue;
      const pdir = artsDir(x.projectId || null);
      if (st.arts.has(x.id)) verify(st.arts, x.id, artifactDir, pdir, 'meta.json');
      await placeDir(st.arts, x.id, x.projectId || null, safeName(x.title, '아티팩트'), pdir, artifactDir);
    }
    // 3. workflow 파일 이름 (파일 자체는 4에서 씀): agent가 없으면 HOME\automations, agent 폴더가 사라졌으면 쓰지 않음
    const autos = new Set((d.automations || []).filter((a) => a.plan).map((a) => a.id));
    for (const [id] of [...st.wfs]) if (!autos.has(id)) st.wfs.delete(id);
    for (const a of d.automations || []) {
      if (!a.plan) continue;
      const parent = a.agentId && st.agents.has(a.agentId) ? a.agentId : null;
      const pdir = wfDir(parent); if (!pdir) continue;
      place(st.wfs, a.id, parent, safeName(a.title, 'workflow'), pdir, '.json');
    }
    // 4. 파일: 내용이 다를 때만 (jsonl은 바뀐 기록만 덧붙임)
    const want = layout(d);
    for (const [k, w] of want) {
      const c = st.cache.get(k);
      if (w.items) st.cache.set(k, await writeJsonl(k, w, c));
      else { if (!c || c.file !== w.file || c.text !== w.text) { await writeAtomic(w.file, w.text); op('write', w.file); } st.cache.set(k, w); }
      if (c && c.file !== w.file) await unlink(c.file);
    }
    // 5. 치우기: 읽을 때 찾은 중복 · 이제 없는 파일 · 빈 대화 묶음 폴더
    for (const x of st.cleanup) { try { if (x.op === 'trash') await trash(x.file, x.label); else if (x.op === 'memIndex') await memIndex(x.file); else await unlink(x.file); } catch (e) { console.error('[store] 치우기 실패:', x.file, e.code || e.message); } }
    st.cleanup = [];
    const empty = new Set();
    for (const [k, c] of [...st.cache]) if (!want.has(k)) { await unlink(c.file); st.cache.delete(k); if (k.startsWith('convs:') || k.startsWith('msgs:')) empty.add(path.dirname(c.file)); }
    for (const dir of empty) try { fs.rmdirSync(dir); } catch {} // 안 비었으면 그대로
  }

  // 파일 → 도메인. 옛 버전(schema)은 migrations로 올리고, 올렸거나 깨졌거나 중복이 있던 파일은 바로 다시 씀 (write=false: 읽기만)
  async function load({ write = true } = {}) {
    if (write) { await retireOldData(dataDir); await fsp.mkdir(dataDir, { recursive: true }); await fsp.mkdir(home, { recursive: true }); }
    const dirty = new Map(), lineCount = new Map(); // 열쇠 → 파일 (그 파일은 다음 save가 통째로 다시 쓰거나 지움)
    const mark = (k, f) => () => dirty.set(k, f);
    st.cleanup = [];
    const ver = (o) => (Number.isInteger(o?.schema) ? o.schema : 1);
    // 옛 이름으로 남는가: 버전이 낮고, 이번에 못 옮김 (읽기만 = 옮기지 않음: 이번 실행에서 옮긴 것만 새 이름)
    const stays = async (kind, o, key, dir) => ver(o) < WF_SINCE[kind] && !(write ? await moveOld(key, dir) : moved.has(key));
    let movedAny = false; const was = moved.size;
    const sf = path.join(dataDir, 'state.json'), sj = readJson(sf);
    st.oldHome = sj ? await stays('state', sj, HOME_KEY, home) : false; st.old = new Set();
    const d = sj ? mig('state', sj, mark('state', sf), st.oldHome) : {};
    if (!sj || (recordHome && d.home !== recordHome)) dirty.set('state', sf); // 처음 · HOME을 아직 적지 않음
    delete d.home;
    d.people ||= DEFAULT_PEOPLE();
    d.agents = []; d.dashboards = []; d.automations = []; d.convs = []; d.messages = []; d.approvals = []; d.proposals = [];
    // agent: 같은 id 폴더가 둘이면 더 최근 것 (다른 것은 .deleted로)
    const agentPick = new Map();
    for (const name of dirs(agentsRoot)) {
      const aj = readJson(path.join(agentsRoot, name, 'agent.json')); if (!aj?.id) continue;
      const cur = agentPick.get(aj.id);
      if (!cur || newer(aj, cur.aj)) { if (cur) st.cleanup.push({ op: 'trash', file: path.join(agentsRoot, cur.name), label: cur.name + ' 중복' }); agentPick.set(aj.id, { name, aj }); }
      else st.cleanup.push({ op: 'trash', file: path.join(agentsRoot, name), label: name + ' 중복' });
    }
    // 아티팩트: 그 묶음 폴더 안 <이름>\meta.json (agent 폴더 · HOME 같은 길)
    const readArts = (parent) => {
      const pdir = artsDir(parent);
      for (const an of dirs(pdir)) {
        const mf = path.join(pdir, an, 'meta.json'), m = readJson(mf); if (!m?.id || st.arts.has(m.id)) continue;
        const x = mig('artifact', m, mark('art:' + m.id, mf));
        d.dashboards.push({ ...x, projectId: parent }); st.arts.set(x.id, { parent, name: an, base: baseOf(an) });
      }
    };
    const wfPick = new Map(); // 같은 id workflow 파일이 둘이면 더 최근에 고친 파일
    const readWfs = (dir, agentId) => {
      for (const n of jsonFiles(dir)) {
        const f = path.join(dir, n), w = readJson(f); if (!wfOk(w, f)) continue;
        const cur = wfPick.get(w.id), t = mtime(f);
        if (cur && cur.t >= t) { st.cleanup.push({ op: 'unlink', file: f }); continue; }
        if (cur) st.cleanup.push({ op: 'unlink', file: cur.f });
        wfPick.set(w.id, { w, f, t, agentId, n });
      }
    };
    for (const [, { name, aj }] of agentPick) {
      const dir = path.join(agentsRoot, name);
      if (await stays('agent', aj, aj.id, dir)) st.old.add(aj.id);
      if (!(aj.schema >= 2)) st.cleanup.push({ op: 'memIndex', file: path.join(dir, 'memory') }); // v18: 옛 메모리 한 파일 → 목차 + 주제 파일 (한 번)
      const a = mig('agent', aj, mark('agent:' + aj.id, path.join(dir, 'agent.json')), st.old.has(aj.id));
      const instr = readText(path.join(dir, '지침.md')); if (instr) a.instructions = instr;
      d.agents.push(a); st.agents.set(a.id, { parent: null, name, base: baseOf(name) });
      readArts(a.id);
      readWfs(wfDir(a.id), a.id);
    }
    readArts(null);
    readWfs(wfDir(null), null);
    movedAny = moved.size > was;
    const wfs = new Map();
    for (const [id, p] of wfPick) { const x = mig('workflow', p.w, mark('wf:' + id, p.f)); wfs.set(id, x); st.wfs.set(id, { parent: p.agentId, name: p.n, base: baseOf(p.n.slice(0, -5)) }); }
    const af = path.join(dataDir, 'automations.json'), au = readJson(af);
    if (au && movedAny) dirty.set('automations', af); // 폴더를 옮김 → 적어 둔 workflow 경로가 옛 이름
    if (au) {
      for (const it of mig('automations', au, mark('automations', af)).items || []) {
        const w = wfs.get(it.id);
        if (w) { const { workflow: _w, ...x } = it; d.automations.push({ ...x, title: w.title, plan: w.plan }); continue; }
        // workflow 파일이 없음: 기록은 지우지 않고 그대로 둠 (실행은 안 됨, 파일을 되살리면 다시 이어짐)
        console.error('[store] workflow 파일이 없는 Automation (기록은 둠):', it.id, it.workflow);
        d.automations.push({ ...it, title: path.basename(String(it.workflow || it.id), '.json'), plan: null });
      }
    }
    // 대화: 같은 id가 두 묶음에 있으면(옮기다 꺼짐) 더 최근 것. 글은 두 파일을 합침 (이긴 쪽 파일이 나중 = 우선)
    const convPick = new Map();
    for (const g of dirs(path.join(dataDir, 'convs'))) {
      const gdir = path.join(dataDir, 'convs', g), xf = path.join(gdir, 'index.json'), idx = readJson(xf); if (!idx) continue;
      for (const c of mig('convs', idx, mark('convs:' + g, xf)).convs || []) {
        const one = { c, g, xf, jf: path.join(gdir, safeName(c.id) + '.jsonl') }, cur = convPick.get(c.id);
        if (!cur) { convPick.set(c.id, one); continue; }
        const [win, lose] = newer(c, cur.c) ? [one, cur] : [cur, one];
        convPick.set(c.id, { ...win, losers: [...(cur.losers || []), lose] });
      }
    }
    for (const [cid, p] of convPick) {
      d.convs.push(p.c);
      const byId = new Map(), mk = 'msgs:' + cid;
      for (const src of [...(p.losers || []), p]) {
        const { items, lines, bad } = readJsonl(src.jf);
        if (src === p) { lineCount.set(mk, lines); if (bad) dirty.set(mk, src.jf); }
        for (const m of items) byId.set(m.id, mig('message', m, mark(mk, p.jf)));
      }
      for (const l of p.losers || []) { dirty.set('convs:' + l.g, l.xf); dirty.set(mk, p.jf); if (l.jf !== p.jf) st.cleanup.push({ op: 'unlink', file: l.jf }); }
      for (const m of byId.values()) d.messages.push({ channelId: 'conv:' + cid, ...m });
    }
    d.messages.sort((p, q) => String(p.createdAt || '').localeCompare(String(q.createdAt || ''))); // 대화 사이 순서 = 시각
    for (const [key, kind, name] of [['approvals', 'approval', 'approvals.jsonl'], ['proposals', 'proposal', 'proposals.jsonl']]) {
      const f = path.join(dataDir, name), { items, lines, bad } = readJsonl(f); lineCount.set(key, lines); if (bad) dirty.set(key, f);
      d[key] = items.map((x) => mig(kind, x, mark(key, f)));
    }
    d.version = 1;
    // 기억 = 디스크. 다시 써야 할 파일은 '모르는 내용'으로 기억 → 다음 save가 통째로 다시 쓰거나(도메인에 있음) 지움(없음)
    const want = layout(d);
    for (const [k, w] of want) {
      if (dirty.has(k)) st.cache.set(k, w.items ? { file: dirty.get(k) } : { file: dirty.get(k), text: null });
      else st.cache.set(k, w.items ? { file: w.file, ids: new Map(w.items), lines: lineCount.get(k) ?? w.items.length } : w);
    }
    for (const [k, f] of dirty) if (!want.has(k)) st.cache.set(k, { file: f, text: null });
    if (write && (dirty.size || st.cleanup.length)) await save(d);
    return d;
  }

  // ---------- 손으로 바꾼 폴더 다시 읽기 (v19 B2, server/artwatch.mjs) ----------
  // 부르는 곳 = mutateDomain 안 (앞선 쓰기가 모두 끝난 디스크 = 원본). d(초안)와 이름 자리를 디스크에 맞추고, 파일 쓰기는 뒤따르는 save가 함. 묶음들(parents = agent id | null)만
  // 아티팩트 폴더: 아는 폴더 = 그대로 · 모르는 id = 더함 · 아는 id인데 옛 폴더가 없음 = 옮겨짐(이름·묶음 바뀜) · 기록 없음/사본(같은 id 폴더가 살아 있음) + index.html = 새 아티팩트 make(폴더 이름) · 폴더가 없어짐 = 뺌
  //   → { added:[새로 보이거나 옮겨진 기록], removed:[빠진 기록] } (둘 다 비면 바뀐 것 없음)
  // 먼저 가볍게 견줌 (도메인을 건드리기 전): 디스크의 폴더·파일 이름과 내용이 이름 자리·지난번 쓴 내용과 같으면 false = 다시 읽을 것 없음 (Acora 자신의 쓰기는 늘 같음)
  const sameSet = (a, b) => a.length === b.length && a.every((n) => b.includes(n));
  const artsDiffer = (parents) => parents.some((parent) => {
    const pdir = artsDir(parent); if (!pdir) return false;
    const disk = dirs(pdir).filter((n) => fs.existsSync(path.join(pdir, n, 'meta.json')) || fs.existsSync(path.join(pdir, n, 'index.html')));
    return !sameSet(disk, [...st.arts.values()].filter((v) => !v.gone && (v.parent || null) === parent).map((v) => v.name));
  });
  const wfsDiffer = (parents) => parents.some((parent) => {
    const dir = wfDir(parent); if (!dir) return false;
    const mine = [...st.wfs].filter(([, v]) => (v.parent || null) === parent);
    return !sameSet(jsonFiles(dir), mine.map(([, v]) => v.name)) || mine.some(([id, v]) => readText(path.join(dir, v.name)) !== st.cache.get('wf:' + id)?.text);
  });
  function rescanArts(d, parents, make) {
    const added = [], removed = [], seen = new Set();
    const list = (d.dashboards ||= []);
    for (const parent of parents) {
      const pdir = artsDir(parent); if (!pdir) continue;
      const known = new Map([...st.arts].filter(([, v]) => !v.gone && (v.parent || null) === parent).map(([id, v]) => [v.name, id]));
      for (const an of dirs(pdir)) {
        if (known.has(an)) { seen.add(known.get(an)); continue; }
        const m = readJson(path.join(pdir, an, 'meta.json')), cur = m?.id ? st.arts.get(m.id) : null, at = cur ? artifactDir(m.id) : null;
        let x = null;
        if (m?.id && !(at && fs.existsSync(at))) { // 새 폴더 · 옮겨진 폴더
          if (at) forget(at);
          x = list.find((y) => y.id === m.id);
          if (x) x.projectId = parent; else { x = { ...unstamp(migrate('artifact', m, migrations, schema).value), projectId: parent }; list.push(x); }
        } else if (fs.existsSync(path.join(pdir, an, 'index.html'))) { x = { ...make(an), projectId: parent }; list.push(x); }
        else continue;
        st.arts.set(x.id, { parent, name: an, base: baseOf(an) }); seen.add(x.id); added.push(x);
      }
    }
    for (const parent of parents) {
      if (!artsDir(parent)) continue;
      for (const [id, v] of [...st.arts]) {
        if (v.gone || (v.parent || null) !== parent || seen.has(id) || fs.existsSync(artifactDir(id))) continue;
        forget(artifactDir(id)); st.arts.delete(id);
        const i = list.findIndex((y) => y.id === id); if (i >= 0) removed.push(...list.splice(i, 1));
      }
    }
    return { added, removed };
  }
  // Automation workflow 파일: 원본 나눔 = 파일(제목·workflow·언제) / DATA automations.json(켜짐·다음 실행·기록)
  //   아는 파일 = 내용이 다르면 도메인에 반영 · 모르는 id = make({id, title, plan}, parent) (켜짐 기록 없음 = 꺼짐) · 기록만 남은 id(파일이 없었음) = 다시 이음
  //   옮겨진 파일 = 자리만 맞춤 (소속은 기록의 agentId, 읽기와 같음) · 사본(같은 id 파일이 살아 있음) = 새 id (make에 id 없이) · 파일이 없어짐·깨짐 = 기록은 두고 plan 없음 (읽기와 같음, 파일은 건드리지 않음)
  //   → 바뀐 Automation id 목록
  function rescanWfs(d, parents, make) {
    const changed = [], seen = new Set();
    const list = (d.automations ||= []);
    const same = (a, x) => a.title === x.title && JSON.stringify(a.plan) === JSON.stringify(x.plan);
    for (const parent of parents) {
      const dir = wfDir(parent); if (!dir) continue;
      for (const n of jsonFiles(dir)) {
        const f = path.join(dir, n), w = readJson(f); if (!wfOk(w, f)) continue;
        const x = unstamp(migrate('workflow', w, migrations, schema).value); x.title = String(x.title || n.slice(0, -5));
        const cur = st.wfs.get(w.id), at = cur ? wfFile(w.id) : null, here = !!cur && (cur.parent || null) === parent && cur.name === n;
        const copy = !here && !!at && fs.existsSync(at);
        let a = copy ? null : list.find((y) => y.id === w.id);
        if (a) { if (!same(a, x)) { a.title = x.title; a.plan = x.plan; delete a.workflow; changed.push(a.id); } }
        else { a = make({ id: copy ? null : x.id, title: x.title, plan: x.plan }, parent); list.push(a); changed.push(a.id); }
        if (!here) { st.wfs.set(a.id, { parent, name: n, base: baseOf(n.slice(0, -5)) }); st.cache.set('wf:' + a.id, { file: f, text: null }); } // 다음 save가 이름·내용을 맞춰 다시 씀 (손으로 붙인 이름의 파일은 그때 치움)
        seen.add(a.id);
      }
    }
    for (const parent of parents) {
      if (!wfDir(parent)) continue;
      for (const [id, v] of [...st.wfs]) {
        if ((v.parent || null) !== parent || seen.has(id)) continue;
        const f = wfFile(id), a = list.find((y) => y.id === id);
        st.wfs.delete(id); st.cache.delete('wf:' + id); // 파일은 그대로 둠 (깨진 채 고치는 중일 수 있음)
        if (a?.plan) { a.plan = null; a.workflow = path.relative(home, f).split(path.sep).join('/'); changed.push(id); }
      }
    }
    return changed;
  }

  const agentPaths = (id) => {
    const dir = agentDir(id); if (!dir) throw Object.assign(new Error('AGENT_DIR_NOT_FOUND'), { statusCode: 404 });
    return { dir, memDir: path.join(dir, 'memory'), mem: path.join(dir, 'memory', 'MEMORY.md'), files: path.join(dir, 'files') };
  };
  // 지침.md 지금 글 (손으로 고친 것 포함, 없으면 null). 세션을 열 때마다 읽음 (workspace freshInstructions, P2)
  const readInstructions = (id) => { const dir = agentDir(id); return dir ? readText(path.join(dir, '지침.md')) : null; };
  return { load, save, agentDir, agentPaths, artifactDir, artifactAt, groupAt, groups, artsDiffer, wfsDiffer, rescanArts, rescanWfs, agentsRoot, readInstructions, assistantDir: () => path.join(home, 'files'), home, dataDir, ops };
}
