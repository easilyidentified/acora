// 저장소 시험 (11-30 P1, server/store/repo.mjs · paths.mjs · migrations.mjs). 서버 없음, 임시 폴더만
// S1 이름 규칙 (금지 문자·끝 점·예약 이름) · S2 같은 이름 ' (2)' (대소문자 무시) · S3 첫 실행 구조 · S4 agent 이름 바꾸기 = 폴더 바꿈 + 안 파일·참조 그대로
// S5 지침 = 지침.md 왕복 · S6 대화 글 덧붙이기 / 고치면 다시 쓰기 · S7 바뀐 것만 씀 · S8 끝 줄 깨짐(덧붙이다 꺼짐)·남은 임시 파일
// S9 데이터 버전 올리기 · S10 옛 store.json → <DATA>.old (지우지 않음, 설치 앱·설정은 그대로) · S11 Automation = workflow 파일 + automations.json
// S12 agent 지우기 = HOME\.deleted로 옮김 · S13 아티팩트 제목 바꾸기 = 폴더 바꿈, 지우기 = 폴더째 · S14 대화를 agent로 옮김 = 파일도 옮김 · S15 다시 읽으면 같은 도메인
// S16 옛 데이터 옮기기 한 번만 · S17 HOME 한 번 정하면 그대로 · S18 workflow 파일 없어도 Automation 남음 · S19 쓰다 실패 → 디스크로 맞춤 · S20 중복 id 정리 · S21 사라진 폴더 안 만듦 · S22 앞 점 제목 (검토 반영)
// S24 옛 메모리 (v18 2단계): agent schema 1 + MEMORY.md 한 파일 → old-memory.md + 목차, 한 번만, 빈 메모리 그대로
// S23 옛 저장 모양 (v16 1단계): workflow 파일 schema 1(when 규칙 하나) · automations.json schema 1(lastRun) → 읽으면 메모리·파일 모두 rules·runs, schema 2, 올린 파일만 다시 씀
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { safeName, uniqueName, resolveHome } from '../server/store/paths.mjs';
import { createRepo, writeAtomic } from '../server/store/repo.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-store-'));
let n = 0;
const fresh = () => { n++; return { dataDir: path.join(ROOT, `d${n}`, 'data'), home: path.join(ROOT, `d${n}`, 'home') }; };
const ls = (d) => { try { return fs.readdirSync(d).sort(); } catch { return []; } };
const rd = (f) => fs.readFileSync(f, 'utf8');
const clone = (x) => structuredClone(x);
const writes = (repo, from) => repo.ops.slice(from).map((o) => `${o.op} ${path.basename(o.file)}`);

// S1
const s1 = [safeName('a/b:c*?'), safeName('보고서. '), safeName('CON'), safeName('nul.txt'), safeName(''), safeName('..'), safeName('x'.repeat(80)).length];
log('S1 이름 규칙', s1[0] === 'a_b_c__' && s1[1] === '보고서' && s1[2] === '_CON' && s1[3] === '_nul.txt' && s1[4] === '이름없음' && s1[5] === '이름없음' && s1[6] === 60, JSON.stringify(s1));

// S2
const taken = new Set(['abc', 'abc (2)']);
log('S2 같은 이름', uniqueName('ABC', (x) => taken.has(x.toLowerCase())) === 'ABC (3)' && uniqueName('새', () => false, '.json') === '새.json');

// S3 첫 실행 + agent 둘 (이름이 같아지는 둘: 'a*b' → a_b, 'a_b')
const P = fresh(); let repo = createRepo(P);
let d = (await repo.load());
const s3a = fs.existsSync(path.join(P.dataDir, 'state.json')) && d.people[0].handle === '@나' && fs.existsSync(P.home);
d = clone(d);
d.agents.push({ id: 'AG-1', name: 'a*b', owner: '@나', role: '조사', instructions: '첫 지침', createdAt: 't0' }, { id: 'AG-2', name: 'A_B', owner: '@나', createdAt: 't0' });
await repo.save(d);
const ag = ls(path.join(P.home, 'agents'));
const aj = JSON.parse(rd(path.join(P.home, 'agents', 'a_b', 'agent.json')));
log('S3 첫 실행·agent 폴더', s3a && ag.join('|') === 'A_B (2)|a_b' && aj.schema === 2 /* v18 agent schema 2 */ && aj.id === 'AG-1' && !('instructions' in aj), ag.join('|'));

// S5 지침 = 지침.md
const md = path.join(P.home, 'agents', 'a_b', '지침.md');
const s5a = rd(md) === '첫 지침';
d = clone(d); d.agents[0].instructions = '고친 지침\n둘째 줄'; await repo.save(d);
const s5b = rd(md) === '고친 지침\n둘째 줄';
fs.writeFileSync(md, '사람이 파일에서 고친 지침'); // 다시 읽으면 파일이 원본
const back = (await createRepo(P).load());
log('S5 지침 왕복 · 다시 읽은 순서 = 폴더 이름순 (Mac APFS readdir 순서와 무관, 12-01 M2)', s5a && s5b && back.agents.find((a) => a.id === 'AG-1').instructions === '사람이 파일에서 고친 지침' && back.agents.map((a) => a.id).join() === 'AG-1,AG-2', back.agents.map((a) => a.id).join());

// S4 이름 바꾸기: 폴더 바뀜, 안의 파일(작업 파일·아티팩트) 그대로, id·대화 참조 그대로
repo = createRepo(P); d = clone((await repo.load()));
d.dashboards.push({ id: 'DB-1', projectId: 'AG-1', title: '매출 표', kind: 'html', versions: [], createdAt: 't', updatedAt: 't' });
d.convs.push({ id: 'CV-1', owner: '@나', projectId: 'AG-1', title: '대화', updatedAt: 't' });
d.messages.push({ id: 'M1', channelId: 'conv:CV-1', author: '@나', authorType: 'human', text: '안녕', createdAt: '2026-01-01T00:00:01Z' });
await repo.save(d);
const work = path.join(repo.agentPaths('AG-1').files, '보고서.txt'); fs.mkdirSync(path.dirname(work), { recursive: true }); fs.writeFileSync(work, '내 파일');
fs.writeFileSync(path.join(repo.artifactDir('DB-1'), 'index.html'), '<p>1</p>');
d = clone(d); d.agents[0].name = '리서치'; await repo.save(d);
const nd = path.join(P.home, 'agents', '리서치');
log('S4 이름 바꾸기', ls(path.join(P.home, 'agents')).join('|') === 'A_B (2)|리서치' && rd(path.join(nd, 'files', '보고서.txt')) === '내 파일'
  && rd(path.join(nd, 'artifacts', '매출 표', 'index.html')) === '<p>1</p>' && JSON.parse(rd(path.join(nd, 'agent.json'))).id === 'AG-1'
  && repo.agentDir('AG-1') === nd && JSON.parse(rd(path.join(P.dataDir, 'convs', 'AG-1', 'index.json'))).convs[0].projectId === 'AG-1', ls(path.join(P.home, 'agents')).join('|'));

// S6 글 덧붙이기 / 고치면 다시 쓰기
const jf = path.join(P.dataDir, 'convs', 'AG-1', 'CV-1.jsonl');
let o = repo.ops.length;
d = clone(d); d.messages.push({ id: 'M2', channelId: 'conv:CV-1', author: '리서치', authorType: 'agent', text: '네', createdAt: '2026-01-01T00:00:02Z' }); d.convs[0].updatedAt = 't2'; await repo.save(d);
const w6a = writes(repo, o);
o = repo.ops.length;
d = clone(d); d.messages[0].brief = '인사'; await repo.save(d);
const w6b = writes(repo, o), lines = rd(jf).trim().split('\n').map((l) => JSON.parse(l));
o = repo.ops.length; d = clone(d); d.messages = d.messages.filter((m) => m.id !== 'M2'); await repo.save(d); const w6c = writes(repo, o), after6 = rd(jf);
const back6 = (await createRepo(P).load({ write: false })).messages.filter((m) => m.channelId === 'conv:CV-1');
d = clone(d); d.messages.push({ id: 'M2', channelId: 'conv:CV-1', author: '리서치', authorType: 'agent', text: '네', createdAt: '2026-01-01T00:00:02Z' }); await repo.save(d);
// 고침은 끝에 덧붙임 (같은 id는 마지막 기록) · 지움은 통째로 다시 씀 = 지운 글이 디스크에 안 남음 (12-02 B3a) → 다시 읽으면 고친 것·지운 것 그대로
log('S6 덧붙이기 (새 글·고침·지움)', w6a.includes('append CV-1.jsonl') && !w6a.includes('write CV-1.jsonl') && w6b.join() === 'append CV-1.jsonl' && w6c.join() === 'write CV-1.jsonl'
  && lines.length === 3 && lines[2].id === 'M1' && lines[2].brief === '인사' && !('channelId' in lines[0])
  && back6.length === 1 && back6[0].brief === '인사' && !after6.includes('M2') && after6.trim().split('\n').length === 1, `${w6a.join(',')} / ${w6b.join(',')} / ${w6c.join(',')}`);

// S7 바뀐 것만: 대화 제목만 바꾸면 index.json 하나만
o = repo.ops.length;
d = clone(d); d.convs[0].title = '새 제목'; await repo.save(d);
const w7 = writes(repo, o);
o = repo.ops.length; await repo.save(clone(d)); const w7b = writes(repo, o);
log('S7 바뀐 것만 씀', w7.join(',') === 'write index.json' && w7b.length === 0, w7.join(','));

// S8 덧붙이다 꺼짐(끝 줄 반쪽) + 남은 임시 파일 → 읽기는 성공, 깨진 줄은 버리고 파일을 다시 씀
fs.appendFileSync(jf, '{"id":"M3","text":"반쪽');
fs.writeFileSync(path.join(P.dataDir, 'state.json.999.tmp'), '{깨진');
repo = createRepo(P); d = (await repo.load());
const lines8 = rd(jf).trim().split('\n');
await writeAtomic(path.join(ROOT, 'atom.json'), 'a'); await writeAtomic(path.join(ROOT, 'atom.json'), 'b');
log('S8 꺼짐에 안전', d.messages.filter((m) => m.channelId === 'conv:CV-1').length === 2 && lines8.length === 2 && lines8.every((l) => JSON.parse(l))
  && rd(path.join(ROOT, 'atom.json')) === 'b' && !ls(ROOT).some((f) => f.startsWith('atom.json.')), `${lines8.length}줄`);

// S9 데이터 버전 올리기: agent schema 2 → 3 (시험용 표: engine 칸 추가), 올린 파일만 다시 씀 (v18부터 앱 agent = 2)
const mig = { agent: { 3: (a) => ({ ...a, schema: 3, engine: a.engine || 'claude' }) } };
const P9 = fresh(); fs.cpSync(P.home, P9.home, { recursive: true }); fs.cpSync(P.dataDir, P9.dataDir, { recursive: true }); // 따로 된 사본에서
const repo9 = createRepo({ ...P9, migrations: mig, schema: { agent: 3 } });
const d9 = (await repo9.load()), a9 = d9.agents.find((a) => a.id === 'AG-1');
const f9 = JSON.parse(rd(path.join(P9.home, 'agents', '리서치', 'agent.json')));
log('S9 버전 올리기', a9.engine === 'claude' && !('schema' in a9) && f9.schema === 3 && f9.engine === 'claude' && repo9.ops.every((x) => ['agent.json', 'state.json'].includes(path.basename(x.file))), repo9.ops.map((x) => path.basename(x.file)).join(','));

// S10 옛 store.json → <DATA>.old, 지우지 않음, 설치 앱·설정은 제자리
const Q = fresh(); fs.mkdirSync(path.join(Q.dataDir, 'apps', 'x'), { recursive: true }); fs.mkdirSync(path.join(Q.dataDir, 'agent_work', 'AG-9'), { recursive: true });
fs.writeFileSync(path.join(Q.dataDir, 'store.json'), JSON.stringify({ version: 9, people: [{ handle: '@옛', name: '옛' }], agents: [{ id: 'AG-9', name: '옛agent' }] }));
fs.writeFileSync(path.join(Q.dataDir, 'settings.json'), '{"permissionMode":"manual"}'); fs.writeFileSync(path.join(Q.dataDir, 'workspace_sessions.json'), '{}');
const dq = (await createRepo(Q).load()), old = Q.dataDir + '.old';
log('S10 옛 데이터 → .old', dq.people[0].handle === '@나' && !dq.agents.length && ls(old).join(',') === 'agent_work,store.json,workspace_sessions.json'
  && JSON.parse(rd(path.join(old, 'store.json'))).version === 9 && fs.existsSync(path.join(Q.dataDir, 'apps', 'x')) && fs.existsSync(path.join(Q.dataDir, 'settings.json')) && !fs.existsSync(path.join(Q.dataDir, 'store.json')),
  ls(old).join(','));

// S11 Automation = workflow 파일(agent 폴더 / agent 없으면 HOME\workflows) + automations.json(상태만)
repo = createRepo(P); d = clone((await repo.load()));
const plan = { nodes: [{ id: 's', kind: 'start', when: { every: 'day', at: '09:00' } }], edges: [] };
d.automations.push({ id: 'AUTO-1', owner: '@나', agentId: 'AG-1', convId: 'CV-1', title: '아침 보고', plan, enabled: true, nextAt: null, lastRun: null },
  { id: 'AUTO-2', owner: '@나', agentId: null, convId: 'CV-x', title: '아침 보고', plan, enabled: false, nextAt: null, lastRun: null });
await repo.save(d);
const wf1 = JSON.parse(rd(path.join(nd, 'workflows', '아침 보고.json'))), au = JSON.parse(rd(path.join(P.dataDir, 'automations.json')));
o = repo.ops.length; d = clone(d); d.automations[0].nextAt = '2026-12-01T00:00:00Z'; await repo.save(d); const w11 = writes(repo, o);
o = repo.ops.length; d = clone(d); d.automations[0].title = '저녁 보고'; await repo.save(d); const w11b = writes(repo, o);
const d11 = (await createRepo(P).load());
log('S11 Automation 파일', wf1.id === 'AUTO-1' && wf1.plan.nodes[0].when.at === '09:00' && fs.existsSync(path.join(P.home, 'workflows', '아침 보고.json'))
  && au.items[0].workflow === 'agents/리서치/workflows/아침 보고.json' && !('plan' in au.items[0]) && w11.join(',') === 'write automations.json'
  && ls(path.join(nd, 'workflows')).join() === '저녁 보고.json' && w11b.includes('unlink 아침 보고.json')
  && d11.automations.find((a) => a.id === 'AUTO-1').title === '저녁 보고' && d11.automations.find((a) => a.id === 'AUTO-2').plan.nodes.length === 1, `${w11.join(',')} / ${w11b.join(',')}`);

// S13 아티팩트 제목 바꾸기 = 폴더 바꿈, 지우기 = 폴더째
d = clone(d); d.dashboards[0].title = '매출 차트'; await repo.save(d);
const s13a = rd(path.join(nd, 'artifacts', '매출 차트', 'index.html')) === '<p>1</p>' && JSON.parse(rd(path.join(nd, 'artifacts', '매출 차트', 'meta.json'))).id === 'DB-1';
d = clone(d); d.dashboards = []; await repo.save(d);
log('S13 아티팩트 폴더', s13a && ls(path.join(nd, 'artifacts')).length === 0);

// S14 기본 비서 대화를 agent로 옮김 = 대화 파일도 옮김
d = clone(d); d.convs.push({ id: 'CV-2', owner: '@나', title: '비서', updatedAt: 't' }); d.messages.push({ id: 'M9', channelId: 'conv:CV-2', text: 'x', createdAt: '2026-01-02T00:00:00Z' }); await repo.save(d);
const s14a = fs.existsSync(path.join(P.dataDir, 'convs', '_assistant', 'CV-2.jsonl'));
d = clone(d); d.convs.find((c) => c.id === 'CV-2').projectId = 'AG-2'; await repo.save(d);
log('S14 대화 옮김', s14a && fs.existsSync(path.join(P.dataDir, 'convs', 'AG-2', 'CV-2.jsonl')) && !fs.existsSync(path.join(P.dataDir, 'convs', '_assistant')));

// S12 agent 지우기 = .deleted로 옮김 (작업 파일 보존)
d = clone(d); d.agents = d.agents.filter((a) => a.id !== 'AG-1'); await repo.save(d);
const del = ls(path.join(P.home, '.deleted'));
log('S12 agent 지우기', !fs.existsSync(nd) && del.length === 1 && del[0].startsWith('리서치 ') && rd(path.join(P.home, '.deleted', del[0], 'files', '보고서.txt')) === '내 파일'
  && (await createRepo(P).load()).agents.every((a) => a.id !== 'AG-1'), del.join());

// S15 다시 읽으면 같은 도메인 (version 빼고)
const d15 = (await createRepo(P).load());
const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x); // 칸 순서는 따지지 않음
const diff = ['agents', 'convs', 'messages', 'automations', 'dashboards', 'people', 'approvals', 'proposals'].filter((k) => JSON.stringify(canon(d15[k])) !== JSON.stringify(canon(d[k])));
log('S15 다시 읽기 = 같은 도메인', !diff.length && d15.messages.length === 3, diff.join());

// ---------- 검토 반영 (11-30) ----------
// S16 옛 데이터 옮기기는 한 번만: 새 구조(state.json)가 있으면 옛 버전 앱이 store.json을 다시 만들어도 안 옮김. media·avatars는 새 구조가 쓰므로 안 옮김
fs.writeFileSync(path.join(Q.dataDir, 'store.json'), '{"version":1}'); fs.mkdirSync(path.join(Q.dataDir, 'media'), { recursive: true });
await createRepo(Q).load();
const R16 = fresh(); fs.mkdirSync(path.join(R16.dataDir, 'media'), { recursive: true }); fs.writeFileSync(path.join(R16.dataDir, 'store.json'), '{}');
await createRepo(R16).load();
log('S16 옛 데이터 옮기기 한 번만', !fs.existsSync(Q.dataDir + '.old-2') && fs.existsSync(path.join(Q.dataDir, 'store.json')) && fs.existsSync(path.join(Q.dataDir, 'media'))
  && fs.existsSync(path.join(R16.dataDir, 'media')) && ls(R16.dataDir + '.old').join() === 'store.json', ls(Q.dataDir).join());

// S17 HOME은 한 번 정하면 state.json에 적고 다음부터 그것 (실행 방식마다 문서 폴더를 다르게 알아도). ACORA_HOME은 덮어쓰기(적힌 값은 그대로)
const R17 = fresh(), X = path.join(ROOT, 'docsX', 'Acora'), Y = path.join(ROOT, 'docsY', 'Acora');
const h1 = resolveHome({ env: { ACORA_HOME_DEFAULT: X }, dataDir: R17.dataDir });
await createRepo({ dataDir: R17.dataDir, home: h1.home, recordHome: h1.record }).load();
const h2 = resolveHome({ env: { ACORA_HOME_DEFAULT: Y }, dataDir: R17.dataDir }), h3 = resolveHome({ env: { ACORA_HOME: Y }, dataDir: R17.dataDir });
log('S17 HOME 한 번 정하면 그대로', h1.home === X && JSON.parse(rd(path.join(R17.dataDir, 'state.json'))).home === X && h2.home === X && h3.home === Y && h3.record === X, `${h2.home} / ${h3.home}`);

// S18 workflow 파일이 없어도 Automation 기록은 남음 (읽을 때 지우지 않음) → 파일을 되살리면 다시 이어짐
const R18 = fresh(); let r18 = createRepo(R18), d18 = clone(await r18.load());
d18.automations.push({ id: 'AUTO-9', owner: '@나', agentId: null, convId: 'CV-9', title: '주간', plan, enabled: true, nextAt: null, lastRun: null }); await r18.save(d18);
const wf18 = path.join(R18.home, 'workflows', '주간.json'), keep18 = rd(wf18); fs.unlinkSync(wf18);
r18 = createRepo(R18); d18 = clone(await r18.load()); const miss = d18.automations.find((a) => a.id === 'AUTO-9');
d18.people.push({ handle: '@둘', name: '둘' }); await r18.save(d18);
const au18 = JSON.parse(rd(path.join(R18.dataDir, 'automations.json')));
fs.writeFileSync(wf18, keep18); const back18 = (await createRepo(R18).load()).automations.find((a) => a.id === 'AUTO-9');
log('S18 workflow 없어도 Automation 남음', miss && miss.plan === null && au18.items[0]?.workflow === 'workflows/주간.json' && back18?.plan?.nodes?.length === 1, JSON.stringify(au18.items[0]));

// S19 쓰다 실패하면 디스크를 다시 읽어 기억을 맞춤 → 다음 쓰기에 ' (2)' 폴더·파일 잃음 없음
const R19 = fresh(); let r19 = createRepo(R19), d19 = clone(await r19.load());
d19.agents.push({ id: 'AG-9', name: '하나', owner: '@나', createdAt: 't' }); d19.dashboards.push({ id: 'DB-9', projectId: 'AG-9', title: '표', kind: 'html', versions: [], updatedAt: 't' }); await r19.save(d19);
fs.writeFileSync(path.join(r19.artifactDir('DB-9'), 'index.html'), '<p>9</p>');
const sf = path.join(R19.dataDir, 'state.json'); fs.rmSync(sf); fs.mkdirSync(sf); // state.json 자리를 막아 쓰기 실패
const bad19 = clone(d19); bad19.agents[0].name = '둘이'; bad19.people.push({ handle: '@셋', name: '셋' });
let e19 = null; try { await r19.save(bad19); } catch (e) { e19 = e; }
fs.rmdirSync(sf);
const again = clone(e19?.domain || d19); again.people = d19.people; await r19.save(again); // 서버가 하는 것처럼: 다시 읽은 도메인으로 이어서
const ag19 = ls(path.join(R19.home, 'agents'));
log('S19 실패 뒤 디스크로 맞춤', !!e19 && !!e19.domain && ag19.length === 1 && !ag19[0].includes('(2)') && rd(path.join(r19.artifactDir('DB-9'), 'index.html')) === '<p>9</p>'
  && JSON.parse(rd(path.join(r19.agentDir('AG-9'), 'agent.json'))).name === e19.domain.agents[0].name, `${e19?.code} ${ag19.join()} ${e19?.domain?.agents?.[0]?.name}`);

// S20 같은 id 중복(옮기다 꺼짐·폴더 복사) → 더 최근 것 하나, 글은 합침, 나머지는 치움 (agent 폴더는 .deleted로)
const R20 = fresh(); let r20 = createRepo(R20), d20 = clone(await r20.load());
d20.agents.push({ id: 'AG-d', name: '중복', owner: '@나', createdAt: 't', updatedAt: '2026-02-01' });
d20.convs.push({ id: 'CV-d', owner: '@나', projectId: 'AG-d', title: '새', updatedAt: '2026-02-02' });
d20.messages.push({ id: 'M1', channelId: 'conv:CV-d', text: '하나', createdAt: '2026-01-01T00:00:01Z' });
d20.automations.push({ id: 'AUTO-d', owner: '@나', agentId: 'AG-d', convId: 'CV-d', title: 'wf', plan, enabled: false, nextAt: null, lastRun: null });
await r20.save(d20);
const ga = path.join(R20.dataDir, 'convs', '_assistant'); fs.mkdirSync(ga, { recursive: true }); // 옛 묶음에 남은 사본 (더 오래됨, 글 M2는 여기만)
fs.writeFileSync(path.join(ga, 'index.json'), JSON.stringify({ schema: 1, convs: [{ id: 'CV-d', owner: '@나', title: '옛', updatedAt: '2026-01-01' }] }));
fs.writeFileSync(path.join(ga, 'CV-d.jsonl'), JSON.stringify({ schema: 1, id: 'M2', text: '둘', createdAt: '2026-01-01T00:00:02Z' }) + '\n');
const adir20 = r20.agentDir('AG-d'); fs.mkdirSync(path.join(R20.home, 'agents', '중복 사본', 'files'), { recursive: true }); // 사용자가 폴더를 복사해 둔 것처럼
fs.writeFileSync(path.join(R20.home, 'agents', '중복 사본', 'agent.json'), JSON.stringify({ schema: 1, id: 'AG-d', name: '중복', updatedAt: '2026-01-01' }));
const wfc = path.join(R20.home, 'workflows'); fs.mkdirSync(wfc, { recursive: true }); fs.copyFileSync(path.join(adir20, 'workflows', 'wf.json'), path.join(wfc, '옛 wf.json'));
const old20 = new Date(Date.now() - 86400000); fs.utimesSync(path.join(wfc, '옛 wf.json'), old20, old20);
const d20b = await createRepo(R20).load();
log('S20 중복 id 정리', d20b.agents.length === 1 && d20b.convs.length === 1 && d20b.convs[0].title === '새' && d20b.messages.map((m) => m.id).join() === 'M1,M2'
  && !fs.existsSync(ga) && ls(path.join(R20.home, 'agents')).join() === '중복' && ls(path.join(R20.home, '.deleted')).length === 1 && ls(wfc).length === 0 && d20b.automations.length === 1
  && rd(path.join(R20.dataDir, 'convs', 'AG-d', 'CV-d.jsonl')).includes('"M2"'), `${ls(path.join(R20.home, 'agents'))} / ${d20b.messages.map((m) => m.id)} / ga ${fs.existsSync(ga)} / wf ${ls(wfc)}`);

// S21 앱이 켜진 동안 사용자가 agent 폴더를 지우거나 옮김 → 빈 폴더를 새로 만들지 않음 / 옮긴 폴더를 id로 찾아 이어 씀
const R21 = fresh(); let r21 = createRepo(R21), d21 = clone(await r21.load());
d21.agents.push({ id: 'AG-a', name: '가나', owner: '@나', createdAt: 't' }, { id: 'AG-b', name: '다라', owner: '@나', createdAt: 't' }); await r21.save(d21);
fs.rmSync(r21.agentDir('AG-a'), { recursive: true }); fs.renameSync(r21.agentDir('AG-b'), path.join(R21.home, 'agents', '옮김'));
d21 = clone(d21); d21.agents[0].role = 'x'; d21.agents[1].role = 'y'; await r21.save(d21);
// 옮긴 폴더는 id로 찾아 이어 쓰고, 폴더 이름은 표시 이름으로 다시 맞춤 (폴더 이름 = agent 이름 규칙). 지운 폴더(가나)는 만들지 않음
log('S21 사라진 폴더 다시 안 만듦·옮긴 폴더 찾음', ls(path.join(R21.home, 'agents')).join() === '다라' && JSON.parse(rd(path.join(R21.home, 'agents', '다라', 'agent.json'))).role === 'y' && r21.agentDir('AG-a') === null, ls(path.join(R21.home, 'agents')).join());

// S22 '.'으로 시작하는 제목: 앞 점을 떼서 다시 읽어도 사라지지 않음
const R22 = fresh(); let r22 = createRepo(R22), d22 = clone(await r22.load());
d22.agents.push({ id: 'AG-p', name: '점', owner: '@나', createdAt: 't' }); d22.dashboards.push({ id: 'DB-p', projectId: 'AG-p', title: '.숨김 보고서', kind: 'html', versions: [], updatedAt: 't' }); await r22.save(d22);
log('S22 앞 점 제목', safeName('.env') === 'env' && safeName('...') === '이름없음' && path.basename(r22.artifactDir('DB-p')) === '숨김 보고서' && (await createRepo(R22).load()).dashboards.length === 1);

// S23 옛 저장 모양 = 데이터 버전 올리기 (진짜 MIGRATIONS): 옛 = when 하나 + lastRun · 틀림 = 틀린 when(그대로 둠) + lastRun null · 새 = 이미 새 모양(파일 안 건드림)
const R23 = fresh(); const r23 = createRepo(R23), d23 = clone(await r23.load());
const run23 = { at: '2026-12-06T00:00:00.000Z', planId: null, status: 'missed' }, st23 = (when) => ({ nodes: [{ id: 'st', kind: 'start', when }, { id: 'a', kind: 'step', items: [{ type: 'query', text: '뉴스' }] }], edges: [{ from: ['st', 'out'], to: ['a', 'in'] }] });
d23.automations.push({ id: 'AUTO-o', owner: '@나', agentId: null, convId: 'CV-o', title: '옛', plan: st23({ every: 'hours', n: 6 }), enabled: false, nextAt: null, lastRun: run23 },
  { id: 'AUTO-b', owner: '@나', agentId: null, convId: 'CV-b', title: '틀림', plan: st23({ every: 'day', at: '8:00' }), enabled: false, nextAt: null, lastRun: null },
  { id: 'AUTO-n', owner: '@나', agentId: null, convId: 'CV-n', title: '새', plan: st23({ rules: [{ every: 'day', at: '08:00' }] }), enabled: false, nextAt: null, runs: [run23] });
await r23.save(d23);
const wf23 = (t) => path.join(R23.home, 'workflows', t + '.json'), af23 = path.join(R23.dataDir, 'automations.json'), j23 = (f) => JSON.parse(rd(f));
for (const f of [wf23('옛'), wf23('틀림'), af23]) fs.writeFileSync(f, JSON.stringify({ ...j23(f), schema: 1 })); // 옛 앱이 쓴 파일 = schema 1
const repo23 = createRepo(R23), m23 = (await repo23.load()).automations, by23 = (id) => m23.find((a) => a.id === id);
const fo = j23(wf23('옛')), fb = j23(wf23('틀림')), fn = j23(wf23('새')), fa = j23(af23), it23 = (id) => fa.items.find((a) => a.id === id);
const w23 = writes(repo23, 0).sort().join(','), again23 = createRepo(R23); await again23.load();
log('S23 옛 저장 모양 → 버전 올리기', by23('AUTO-o').plan.nodes[0].when.rules[0].n === 6 && by23('AUTO-o').plan.nodes[0].when.rules[0].m === 0 && by23('AUTO-o').runs.length === 1 && by23('AUTO-o').runs[0].at === run23.at && !m23.some((a) => 'lastRun' in a)
  && by23('AUTO-b').plan.nodes[0].when.at === '8:00' && by23('AUTO-b').runs.length === 0 && by23('AUTO-n').runs.length === 1
  && fo.schema === 2 && fo.plan.nodes[0].when.rules[0].n === 6 && !('every' in fo.plan.nodes[0].when) && fb.schema === 2 && fb.plan.nodes[0].when.at === '8:00' && fn.schema === 2 && fn.plan.nodes[0].when.rules[0].at === '08:00'
  && fa.schema === 2 && !rd(af23).includes('lastRun') && it23('AUTO-o').runs[0].at === run23.at && it23('AUTO-b').runs.length === 0 && it23('AUTO-n').runs.length === 1
  && w23 === 'write automations.json,write 옛.json,write 틀림.json' && again23.ops.length === 0, `${w23} · 다시 읽기 ${again23.ops.length}`);

// S24 옛 메모리 = 데이터 버전 올리기 (v18): agent.json schema 1 + 큰 MEMORY.md + 다른 .md → old-memory.md(머리 + 옛 글 전체) · 새 목차 = .md마다 한 줄 · agent.json schema 2 · 다시 읽어도 그대로 · 빈 메모리 agent = 손대지 않음
const R24 = fresh(); const r24 = createRepo(R24), d24 = clone(await r24.load());
d24.agents.push({ id: 'AG-m', name: '메모', owner: '@나', createdAt: 't' }, { id: 'AG-e', name: '빔', owner: '@나', createdAt: 't' }); await r24.save(d24);
const ad24 = (n) => path.join(R24.home, 'agents', n), md24 = (n, f) => path.join(ad24(n), 'memory', f), old24 = '# 메모\n' + Array.from({ length: 300 }, (_, i) => '- 기억 ' + i).join('\n');
for (const n of ['메모', '빔']) { const f = path.join(ad24(n), 'agent.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(rd(f)), schema: 1 })); fs.mkdirSync(path.join(ad24(n), 'memory'), { recursive: true }); }
fs.writeFileSync(md24('메모', 'MEMORY.md'), old24); fs.writeFileSync(md24('메모', 'archive.md'), '보관'); fs.writeFileSync(md24('빔', 'MEMORY.md'), '  \n');
await createRepo(R24).load();
const idx24 = rd(md24('메모', 'MEMORY.md')), om24 = rd(md24('메모', 'old-memory.md')), again24 = createRepo(R24); await again24.load();
log('S24 옛 메모리 → 목차 + 주제 파일', om24.startsWith('---\nname: old-memory') && om24.endsWith(old24) && idx24.split('\n').filter(Boolean).length === 2 && idx24.includes('](old-memory.md)') && idx24.includes('[archive](archive.md)')
  && JSON.parse(rd(path.join(ad24('메모'), 'agent.json'))).schema === 2 && rd(md24('빔', 'MEMORY.md')) === '  \n' && ls(path.join(ad24('빔'), 'memory')).join() === 'MEMORY.md' && again24.ops.length === 0 && rd(md24('메모', 'MEMORY.md')) === idx24,
  `목차 ${JSON.stringify(idx24)} 다시 ${again24.ops.length}`);

fs.rmSync(ROOT, { recursive: true, force: true });
const pass = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${pass}/${all} 통과`);
process.exit(pass === all ? 0 : 1);
