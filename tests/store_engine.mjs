// 저장소 시험 (11-30 P1, server/store/repo.mjs · paths.mjs · migrations.mjs). 서버 없음, 임시 폴더만
// S1 이름 규칙 (금지 문자·끝 점·예약 이름) · S2 같은 이름 ' (2)' (대소문자 무시) · S3 첫 실행 구조 · S4 agent 이름 바꾸기 = 폴더 바꿈 + 안 파일·참조 그대로
// S5 지침 = 지침.md 왕복 · S6 대화 글 덧붙이기 / 고치면 다시 쓰기 · S7 바뀐 것만 씀 · S8 끝 줄 깨짐(덧붙이다 꺼짐)·남은 임시 파일
// S9 데이터 버전 올리기 · S10 옛 store.json → <DATA>.old (지우지 않음, 설치 앱·설정은 그대로) · S11 Automation = workflow 파일 + automations.json
// S12 agent 지우기 = HOME\.deleted로 옮김 · S13 아티팩트 제목 바꾸기 = 폴더 바꿈, 지우기 = 폴더째 · S14 대화를 agent로 옮김 = 파일도 옮김 · S15 다시 읽으면 같은 도메인
// S16 옛 데이터 옮기기 한 번만 · S17 HOME 한 번 정하면 그대로 · S18 workflow 파일 없어도 Automation 남음 · S19 쓰다 실패 → 디스크로 맞춤 · S20 중복 id 정리 · S21 사라진 폴더 안 만듦 · S22 앞 점 제목 (검토 반영)
// S24 옛 메모리 (v18 2단계): agent schema 1 + MEMORY.md 한 파일 → old-memory.md + 목차, 한 번만, 빈 메모리 그대로
// S23 옛 저장 모양 (v16 1단계): workflow 파일 schema 1(when 규칙 하나) · automations.json schema 1(lastRun) → 읽으면 메모리·파일 모두 rules·runs, 올린 파일만 다시 씀 (12-13 workflow 3: N시간마다 → interval 분)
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
log('S3 첫 실행·agent 폴더', s3a && ag.join('|') === 'A_B (2)|a_b' && aj.schema === 3 /* v19 B2 agent schema 3 */ && aj.id === 'AG-1' && !('instructions' in aj), ag.join('|'));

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

// S9 데이터 버전 올리기: agent schema 3 → 4 (시험용 표: engine 칸 추가), 올린 파일만 다시 씀 (v19 B2부터 앱 agent = 3)
const mig = { agent: { 4: (a) => ({ ...a, schema: 4, engine: a.engine || 'claude' }) } };
const P9 = fresh(); fs.cpSync(P.home, P9.home, { recursive: true }); fs.cpSync(P.dataDir, P9.dataDir, { recursive: true }); // 따로 된 사본에서
const repo9 = createRepo({ ...P9, migrations: mig, schema: { agent: 4, state: 4 } });
const d9 = (await repo9.load()), a9 = d9.agents.find((a) => a.id === 'AG-1');
const f9 = JSON.parse(rd(path.join(P9.home, 'agents', '리서치', 'agent.json')));
log('S9 버전 올리기', a9.engine === 'claude' && !('schema' in a9) && f9.schema === 4 && f9.engine === 'claude' && repo9.ops.every((x) => ['agent.json', 'state.json'].includes(path.basename(x.file))), repo9.ops.map((x) => path.basename(x.file)).join(','));

// S10 옛 store.json → <DATA>.old, 지우지 않음, 설치 앱·설정은 제자리
const Q = fresh(); fs.mkdirSync(path.join(Q.dataDir, 'apps', 'x'), { recursive: true }); fs.mkdirSync(path.join(Q.dataDir, 'agent_work', 'AG-9'), { recursive: true });
fs.writeFileSync(path.join(Q.dataDir, 'store.json'), JSON.stringify({ version: 9, people: [{ handle: '@옛', name: '옛' }], agents: [{ id: 'AG-9', name: '옛agent' }] }));
fs.writeFileSync(path.join(Q.dataDir, 'settings.json'), '{"permissionMode":"manual"}'); fs.writeFileSync(path.join(Q.dataDir, 'workspace_sessions.json'), '{}');
const dq = (await createRepo(Q).load()), old = Q.dataDir + '.old';
log('S10 옛 데이터 → .old', dq.people[0].handle === '@나' && !dq.agents.length && ls(old).join(',') === 'agent_work,store.json,workspace_sessions.json'
  && JSON.parse(rd(path.join(old, 'store.json'))).version === 9 && fs.existsSync(path.join(Q.dataDir, 'apps', 'x')) && fs.existsSync(path.join(Q.dataDir, 'settings.json')) && !fs.existsSync(path.join(Q.dataDir, 'store.json')),
  ls(old).join(','));

// S11 Automation = workflow 파일(agent 폴더 / agent 없으면 HOME\automations) + automations.json(상태만)
repo = createRepo(P); d = clone((await repo.load()));
const plan = { nodes: [{ id: 's', kind: 'start', when: { every: 'day', at: '09:00' } }], edges: [] };
d.automations.push({ id: 'AUTO-1', owner: '@나', agentId: 'AG-1', convId: 'CV-1', title: '아침 보고', plan, enabled: true, nextAt: null, lastRun: null },
  { id: 'AUTO-2', owner: '@나', agentId: null, convId: 'CV-x', title: '아침 보고', plan, enabled: false, nextAt: null, lastRun: null });
await repo.save(d);
const wf1 = JSON.parse(rd(path.join(nd, 'automations', '아침 보고.json'))), au = JSON.parse(rd(path.join(P.dataDir, 'automations.json')));
o = repo.ops.length; d = clone(d); d.automations[0].nextAt = '2026-12-01T00:00:00Z'; await repo.save(d); const w11 = writes(repo, o);
o = repo.ops.length; d = clone(d); d.automations[0].title = '저녁 보고'; await repo.save(d); const w11b = writes(repo, o);
const d11 = (await createRepo(P).load());
log('S11 Automation 파일', wf1.id === 'AUTO-1' && wf1.plan.nodes[0].when.at === '09:00' && fs.existsSync(path.join(P.home, 'automations', '아침 보고.json'))
  && au.items[0].workflow === 'agents/리서치/automations/아침 보고.json' && !('plan' in au.items[0]) && w11.join(',') === 'write automations.json'
  && ls(path.join(nd, 'automations')).join() === '저녁 보고.json' && w11b.includes('unlink 아침 보고.json')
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
const wf18 = path.join(R18.home, 'automations', '주간.json'), keep18 = rd(wf18); fs.unlinkSync(wf18);
r18 = createRepo(R18); d18 = clone(await r18.load()); const miss = d18.automations.find((a) => a.id === 'AUTO-9');
d18.people.push({ handle: '@둘', name: '둘' }); await r18.save(d18);
const au18 = JSON.parse(rd(path.join(R18.dataDir, 'automations.json')));
fs.writeFileSync(wf18, keep18); const back18 = (await createRepo(R18).load()).automations.find((a) => a.id === 'AUTO-9');
log('S18 workflow 없어도 Automation 남음', miss && miss.plan === null && au18.items[0]?.workflow === 'automations/주간.json' && back18?.plan?.nodes?.length === 1, JSON.stringify(au18.items[0]));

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
const wfc = path.join(R20.home, 'automations'); fs.mkdirSync(wfc, { recursive: true }); fs.copyFileSync(path.join(adir20, 'automations', 'wf.json'), path.join(wfc, '옛 wf.json'));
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

// S21b (점검 G5) agent 폴더가 사라져도 그 agent의 Automation 기록(켜짐·실행 기록)은 automations.json에 남음 → 폴더를 되살리면 이어짐
const R21b = fresh(); let r21b = createRepo(R21b), d21b = clone(await r21b.load());
d21b.agents.push({ id: 'AG-w', name: '자동', owner: '@나', createdAt: 't' }); d21b.automations.push({ id: 'AUTO-w', owner: '@나', agentId: 'AG-w', convId: 'CV-w', title: '매일', plan, enabled: true, nextAt: '2030-01-01T00:00:00.000Z', lastRun: null, runs: [{ at: 't', status: 'started' }] }); await r21b.save(d21b);
const adir21b = r21b.agentDir('AG-w'), keep21b = path.join(R21b.home, '보관'); fs.renameSync(adir21b, keep21b); // 사용자가 폴더를 밖으로 옮김
d21b = clone(d21b); d21b.people.push({ handle: '@셋', name: '셋' }); await r21b.save(d21b);
const au21b = JSON.parse(rd(path.join(R21b.dataDir, 'automations.json'))).items.find((x) => x.id === 'AUTO-w');
fs.renameSync(keep21b, adir21b); const back21b = (await createRepo(R21b).load()).automations.find((a) => a.id === 'AUTO-w');
log('S21b 폴더 사라져도 Automation 기록 남음·되살리면 이어짐', au21b?.enabled === true && au21b?.runs?.length === 1 && au21b?.workflow === 'agents/자동/automations/매일.json' && back21b?.plan?.nodes?.length === 1 && back21b?.enabled === true, JSON.stringify({ au21b, back: !!back21b?.plan }));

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
const wf23 = (t) => path.join(R23.home, 'automations', t + '.json'), af23 = path.join(R23.dataDir, 'automations.json'), j23 = (f) => JSON.parse(rd(f));
for (const f of [wf23('옛'), wf23('틀림'), af23]) fs.writeFileSync(f, JSON.stringify({ ...j23(f), schema: 1 })); // 옛 앱이 쓴 파일 = schema 1
const repo23 = createRepo(R23), m23 = (await repo23.load()).automations, by23 = (id) => m23.find((a) => a.id === id);
const fo = j23(wf23('옛')), fb = j23(wf23('틀림')), fn = j23(wf23('새')), fa = j23(af23), it23 = (id) => fa.items.find((a) => a.id === id);
const w23 = writes(repo23, 0).sort().join(','), again23 = createRepo(R23); await again23.load();
log('S23 옛 저장 모양 → 버전 올리기', by23('AUTO-o').plan.nodes[0].when.rules[0].minutes === 360 && by23('AUTO-o').plan.nodes[0].when.rules[0].m === 0 && by23('AUTO-o').runs.length === 1 && by23('AUTO-o').runs[0].at === run23.at && !m23.some((a) => 'lastRun' in a)
  && by23('AUTO-b').plan.nodes[0].when.at === '8:00' && by23('AUTO-b').runs.length === 0 && by23('AUTO-n').runs.length === 1
  && fo.schema === 3 && fo.plan.nodes[0].when.rules[0].minutes === 360 && !('every' in fo.plan.nodes[0].when) && fb.schema === 3 && fb.plan.nodes[0].when.at === '8:00' && fn.schema === 3 && fn.plan.nodes[0].when.rules[0].at === '08:00'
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
  && JSON.parse(rd(path.join(ad24('메모'), 'agent.json'))).schema === 3 && rd(md24('빔', 'MEMORY.md')) === '  \n' && ls(path.join(ad24('빔'), 'memory')).join() === 'MEMORY.md' && again24.ops.length === 0 && rd(md24('메모', 'MEMORY.md')) === idx24,
  `목차 ${JSON.stringify(idx24)} 다시 ${again24.ops.length}`);

// S25 옛 폴더 옮기기 (v19 B2): agent 폴더·HOME의 workflows → automations. 버전이 이름을 정함 (agent 2 = workflows · 3 = automations, state 3 → 4)
//   옮기기 전 백업 한 번 · 잠겨서 못 옮긴 agent = 옛 버전·옛 이름 그대로 쓰고 다음 시작 때 다시 · 그 뒤 다시 읽으면 쓰기 없음
const R25 = fresh(); const r25 = createRepo(R25), d25 = clone(await r25.load());
d25.agents.push({ id: 'AG-o', name: '옛것', owner: '@나', createdAt: 't' }, { id: 'AG-k', name: '잠김', owner: '@나', createdAt: 't' });
d25.automations.push({ id: 'AUTO-a', owner: '@나', agentId: 'AG-o', convId: 'CV-a', title: '가', plan, enabled: true, nextAt: null, runs: [] },
  { id: 'AUTO-k', owner: '@나', agentId: 'AG-k', convId: 'CV-k', title: '나', plan, enabled: false, nextAt: null, runs: [] },
  { id: 'AUTO-h', owner: '@나', agentId: null, convId: 'CV-h', title: '다', plan, enabled: false, nextAt: null, runs: [] });
await r25.save(d25);
const ag25 = (n, ...p) => path.join(R25.home, 'agents', n, ...p), j25 = (f) => JSON.parse(rd(f)), af25 = path.join(R25.dataDir, 'automations.json'), sf25 = path.join(R25.dataDir, 'state.json');
for (const dir of [ag25('옛것'), ag25('잠김'), R25.home]) fs.renameSync(path.join(dir, 'automations'), path.join(dir, 'workflows')); // 옛 앱이 쓴 모양으로 되돌림
for (const n of ['옛것', '잠김']) fs.writeFileSync(ag25(n, 'agent.json'), JSON.stringify({ ...j25(ag25(n, 'agent.json')), schema: 2 }));
fs.writeFileSync(sf25, JSON.stringify({ ...j25(sf25), schema: 3 })); fs.writeFileSync(af25, rd(af25).replaceAll('automations/', 'workflows/'));
let backups25 = 0, locked25 = 0;
const lock25 = async (a, b) => { if (a.includes('잠김')) { locked25++; throw Object.assign(new Error('locked'), { code: 'EPERM' }); } fs.renameSync(a, b); };
const r25b = createRepo({ ...R25, beforeMove: () => { backups25++; }, renameDir: lock25 }), d25b = clone(await r25b.load());
const s25a = backups25 === 1 && locked25 === 1 && ls(ag25('옛것')).includes('automations') && !ls(ag25('옛것')).includes('workflows') && j25(ag25('옛것', 'agent.json')).schema === 3
  && ls(ag25('잠김')).includes('workflows') && !ls(ag25('잠김')).includes('automations') && j25(ag25('잠김', 'agent.json')).schema === 2
  && ls(R25.home).includes('automations') && !ls(R25.home).includes('workflows') && j25(sf25).schema === 4 && d25b.automations.every((a) => a.plan?.nodes?.length === 1)
  && j25(af25).items.map((x) => x.workflow).join() === 'agents/옛것/automations/가.json,agents/잠김/workflows/나.json,automations/다.json';
d25b.automations.find((a) => a.id === 'AUTO-k').title = '나 둘'; await r25b.save(d25b); // 못 옮긴 agent는 옛 이름 폴더에 계속 씀
const s25b = ls(ag25('잠김', 'workflows')).join() === '나 둘.json' && j25(ag25('잠김', 'agent.json')).schema === 2 && !ls(ag25('잠김')).includes('automations');
const r25c = createRepo({ ...R25, beforeMove: () => { backups25++; } }), d25c = await r25c.load(); // 다음 시작: 잠금 풀림
const s25c = backups25 === 2 && ls(ag25('잠김', 'automations')).join() === '나 둘.json' && !ls(ag25('잠김')).includes('workflows') && j25(ag25('잠김', 'agent.json')).schema === 3
  && j25(af25).items.find((x) => x.id === 'AUTO-k').workflow === 'agents/잠김/automations/나 둘.json' && d25c.automations.length === 3;
const r25d = createRepo({ ...R25, beforeMove: () => { backups25++; } }); await r25d.load();
log('S25 옛 폴더 옮기기 (잠금 1회 실패 → 다음에 성공)', s25a && s25b && s25c && backups25 === 2 && r25d.ops.length === 0, `${s25a} ${s25b} ${s25c} 백업 ${backups25} 잠금 ${locked25} 다시 ${r25d.ops.length}`);

// S26 agent 없는 아티팩트 (v19 B2) = HOME\artifacts\<제목>: 저장·다시 읽기·폴더 → id·제목 바꾸기·지우기 (agent 폴더 안과 같은 길)
const R26 = fresh(); const r26 = createRepo(R26); let d26 = clone(await r26.load());
d26.dashboards.push({ id: 'DB-h', projectId: null, owner: '@나', title: '홈 표', kind: 'html', versions: [], updatedAt: 't' }); await r26.save(d26);
const hd26 = path.join(R26.home, 'artifacts', '홈 표'), s26a = r26.artifactDir('DB-h') === hd26 && JSON.parse(rd(path.join(hd26, 'meta.json'))).id === 'DB-h' && r26.artifactAt(null, '홈 표') === 'DB-h';
fs.writeFileSync(path.join(hd26, 'index.html'), '<p>h</p>');
const b26 = (await createRepo(R26).load()).dashboards;
d26 = clone(d26); d26.dashboards[0].title = '홈 차트'; await r26.save(d26);
const s26b = rd(path.join(R26.home, 'artifacts', '홈 차트', 'index.html')) === '<p>h</p>' && !fs.existsSync(hd26);
d26 = clone(d26); d26.dashboards = []; await r26.save(d26);
log('S26 agent 없는 아티팩트', s26a && b26.length === 1 && b26[0].projectId === null && b26[0].owner === '@나' && s26b && ls(path.join(R26.home, 'artifacts')).length === 0, `${s26a} ${b26.length} ${s26b}`);

// S27 손으로 바꾼 아티팩트 폴더 다시 읽기 (v19 B2 rescanArts): 폴더 복사(같은 id) = 새 아티팩트 · index.html만 있는 폴더 = 새 아티팩트 · 모르는 id = 그대로 더함 · 지움 = 빠짐 · 다른 묶음으로 옮김 = 같은 id
const R27 = fresh(); const r27 = createRepo(R27); let d27 = clone(await r27.load());
d27.agents.push({ id: 'AG-r', name: '손', owner: '@나', createdAt: 't' });
d27.dashboards.push({ id: 'DB-1', projectId: 'AG-r', title: '원본', kind: 'html', versions: [], updatedAt: 't' }, { id: 'DB-2', projectId: 'AG-r', title: '지울것', kind: 'html', versions: [], updatedAt: 't' }, { id: 'DB-3', projectId: 'AG-r', title: '옮길것', kind: 'html', versions: [], updatedAt: 't' });
await r27.save(d27);
const ar27 = path.join(R27.home, 'agents', '손', 'artifacts'), hr27 = path.join(R27.home, 'artifacts'); let mk27 = 0;
const make27 = (name) => ({ id: 'DB-new' + (++mk27), title: name, kind: 'html', versions: [], updatedAt: 't' });
for (const n of ['원본', '지울것', '옮길것']) fs.writeFileSync(path.join(ar27, n, 'index.html'), `<p>${n}</p>`);
const none27 = r27.rescanArts(clone(d27), r27.groups(), make27);
fs.mkdirSync(path.join(ar27, '원본 - 복사본')); for (const n of ls(path.join(ar27, '원본'))) fs.copyFileSync(path.join(ar27, '원본', n), path.join(ar27, '원본 - 복사본', n)); // 폴더 복사 (fs.cpSync는 한글 경로에서 죽는 Node 판이 있음)
fs.mkdirSync(path.join(ar27, '맨손'), { recursive: true }); fs.writeFileSync(path.join(ar27, '맨손', 'index.html'), '<p>맨손</p>');
fs.mkdirSync(path.join(ar27, '빈 폴더'), { recursive: true });
fs.mkdirSync(path.join(hr27, '남의 것'), { recursive: true }); fs.writeFileSync(path.join(hr27, '남의 것', 'meta.json'), JSON.stringify({ schema: 1, id: 'DB-x', title: '남의 것', kind: 'html', versions: [], updatedAt: 't' }));
fs.rmSync(path.join(ar27, '지울것'), { recursive: true }); fs.renameSync(path.join(ar27, '옮길것'), path.join(hr27, '옮긴 것'));
d27 = clone(d27); const res27 = r27.rescanArts(d27, r27.groups(), make27); await r27.save(d27);
const by27 = (id) => d27.dashboards.find((x) => x.id === id), t27 = d27.dashboards.map((x) => `${x.id}:${x.projectId || '-'}:${x.title}`).sort().join(' ');
const again27 = r27.rescanArts(clone(d27), r27.groups(), make27), back27 = (await createRepo(R27).load()).dashboards.map((x) => x.id).sort().join();
log('S27 손으로 바꾼 아티팩트 폴더', !none27.added.length && !none27.removed.length && mk27 === 2 && res27.removed.map((x) => x.id).join() === 'DB-2' && res27.added.length === 4
  && t27 === 'DB-1:AG-r:원본 DB-3:-:옮길것 DB-new1:AG-r:맨손 DB-new2:AG-r:원본 - 복사본 DB-x:-:남의 것' && by27('DB-3').projectId === null
  && JSON.parse(rd(path.join(ar27, '원본 - 복사본', 'meta.json'))).id === 'DB-new2' && JSON.parse(rd(path.join(ar27, '원본', 'meta.json'))).id === 'DB-1' && rd(path.join(r27.artifactDir('DB-3'), 'index.html')) === '<p>옮길것</p>'
  && !again27.added.length && !again27.removed.length && back27 === 'DB-1,DB-3,DB-new1,DB-new2,DB-x', `${t27} / 만듦 ${mk27} 뺌 ${res27.removed.map((x) => x.id)} 다시 ${again27.added.length} 읽기 ${back27}`);

// S28 손으로 바꾼 Automation 파일 다시 읽기 (v19 B2 rescanWfs): 고침 = 반영 · 새 파일 = 꺼진 Automation · 지움·깨짐 = 기록은 남고 plan 없음 (파일은 그대로) · 되살림 = 다시 이음 · 사본 = 새 id
const R28 = fresh(); const r28 = createRepo(R28); let d28 = clone(await r28.load());
d28.agents.push({ id: 'AG-w', name: '자동', owner: '@나', createdAt: 't' });
d28.automations.push({ id: 'AUTO-1', owner: '@나', agentId: 'AG-w', convId: 'CV-1', title: '하나', plan, enabled: true, nextAt: 'n', runs: [{ at: 'r' }] }, { id: 'AUTO-2', owner: '@나', agentId: null, convId: 'CV-2', title: '둘', plan, enabled: true, nextAt: null, runs: [] });
await r28.save(d28);
const wa28 = path.join(R28.home, 'agents', '자동', 'automations'), wh28 = path.join(R28.home, 'automations'), j28 = (f) => JSON.parse(rd(f)); let mk28 = 0;
const make28 = (x, parent) => ({ id: x.id || 'AUTO-new' + (++mk28), owner: '@나', agentId: parent, convId: null, title: x.title, plan: x.plan, enabled: false, runs: [], nextAt: null });
const none28 = r28.rescanWfs(clone(d28), r28.groups(), make28);
const plan2 = { nodes: [{ id: 's', kind: 'start', when: { rules: [{ every: 'day', at: '07:30' }] } }], edges: [] };
fs.writeFileSync(path.join(wa28, '하나.json'), JSON.stringify({ ...j28(path.join(wa28, '하나.json')), title: '하나 고침', plan: plan2 })); // 손으로 고침
fs.writeFileSync(path.join(wa28, '손으로.json'), JSON.stringify({ id: 'AUTO-hand', title: '손으로 넣음', plan: plan2 })); // 새 파일
fs.copyFileSync(path.join(wh28, '둘.json'), path.join(wh28, '둘 - 복사본.json')); // 사본
d28 = clone(d28); const ch28 = r28.rescanWfs(d28, r28.groups(), make28).sort().join(); await r28.save(d28);
const a28 = (id) => d28.automations.find((x) => x.id === id);
const s28a = ch28 === 'AUTO-1,AUTO-hand,AUTO-new1' && a28('AUTO-1').title === '하나 고침' && a28('AUTO-1').plan.nodes[0].when.rules[0].at === '07:30' && a28('AUTO-1').enabled === true && a28('AUTO-1').runs.length === 1
  && a28('AUTO-hand').enabled === false && a28('AUTO-hand').agentId === 'AG-w' && a28('AUTO-new1').title === '둘' && a28('AUTO-new1').agentId === null
  && ls(wa28).join() === '손으로 넣음.json,하나 고침.json' && ls(wh28).join() === '둘 (2).json,둘.json' && j28(path.join(wh28, '둘 (2).json')).id === 'AUTO-new1' && j28(path.join(wh28, '둘.json')).id === 'AUTO-2';
fs.unlinkSync(path.join(wa28, '손으로 넣음.json')); fs.writeFileSync(path.join(wh28, '둘.json'), '{ 고치는 중'); // 지움 · 깨짐
d28 = clone(d28); const ch28b = r28.rescanWfs(d28, r28.groups(), make28).sort().join(); await r28.save(d28);
const s28b = ch28b === 'AUTO-2,AUTO-hand' && a28('AUTO-hand').plan === null && a28('AUTO-2').plan === null && a28('AUTO-2').enabled === true && rd(path.join(wh28, '둘.json')) === '{ 고치는 중'
  && j28(path.join(R28.dataDir, 'automations.json')).items.find((x) => x.id === 'AUTO-2').workflow === 'automations/둘.json';
fs.writeFileSync(path.join(wh28, '둘.json'), JSON.stringify({ id: 'AUTO-2', title: '둘', plan })); // 고쳐 놓음
d28 = clone(d28); const ch28c = r28.rescanWfs(d28, r28.groups(), make28).join(); await r28.save(d28);
const again28 = r28.rescanWfs(clone(d28), r28.groups(), make28), back28 = (await createRepo(R28).load()).automations.map((x) => `${x.id}:${x.plan ? 'o' : 'x'}`).sort().join();
log('S28 손으로 바꾼 Automation 파일', !none28.length && s28a && s28b && ch28c === 'AUTO-2' && a28('AUTO-2').plan?.nodes?.length === 1 && !('workflow' in a28('AUTO-2')) && !again28.length
  && back28 === 'AUTO-1:o,AUTO-2:o,AUTO-hand:x,AUTO-new1:o', `${s28a} (${ch28} · ${ls(wa28)} · ${ls(wh28)}) ${s28b} (${ch28b}) ${ch28c} 다시 ${again28.length} 읽기 ${back28}`);

fs.rmSync(ROOT, { recursive: true, force: true });
const pass =Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${pass}/${all} 통과`);
process.exit(pass === all ? 0 : 1);
