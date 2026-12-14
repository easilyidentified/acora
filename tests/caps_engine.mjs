// 플러그인·지침·도구 = Acora가 주인 (P2) 엔진 시험. 서버·Claude 없음 (server/capabilities.mjs · server/plugins.mjs 읽기 부분)
// K1 앱 자체 규칙(코드) = 옛 코드 목록 그대로 (금지 26개 같음, 허용 = 옛 17개 + ask_user·todo_set) · K2 rules 검사 · K3 mcp·hooks 검사 · K4 --settings 만들기 (훅 없음·있음·읽기 전용)
// K5 경로 바꾸기 · K6 훅 판정 · K7 처음 만들기 (rules.json = 사용자 몫만 + 옛 모드) + 세션 인자 · K8 사용자 MCP·플러그인 끄기·스킬 판
// K9 훅 있음 → http 훅 + 출입증 env · 긴 --settings·--mcp-config = 파일 · K10 읽기 전용 · K11 깨진 rules.json = 앱 자체 규칙 + 모드 바꿀 때 .bad 남김
// K12 플러그인 읽기 (폴더·마켓, 실행 없음) · K13 sessionArgv · K14 rules.json을 비워도 앱 자체 규칙 유지·사용자 규칙 더함 (리뷰 4)
// K15 스킬 판: 도는 대화가 쓰는 옛 판은 남기고 안 쓰는 판만 지움 (리뷰 6) · K16 나쁜 마켓 항목(내 PC·\\서버·file·http·..) = 오류, GitHub만 받음 (리뷰 1)
// K17 다른 저장소 항목은 미리 보기 때 받음 (가짜 받기, 리뷰 2) · K18 전에 Acora에서 추가한 MCP = 그대로 두고 지우기만 · MCP 넣기·도구 권한·MCP 스위치 없음 (12-01 단순화) · K19 경로 예약 이름·끝 점
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE_RULES, userRulesSeed, mergeRules, checkRules, checkMcp, checkHooks, hookDecision, createCapabilities, rulePath, osPath, mcpRuleHit } from '../server/capabilities.mjs';
import { claudeSettings, expandRule, hookAnswer, HOOK_ENV, capsArgs, sessionArgv, REPLACED_BUILTINS, mcpRule as claudeMcpRule } from '../server/engines/claude/args.mjs'; // P3: Claude 번역은 번역기로 옮김
import { fetchSource, discover, sourceKind, fetchGithubOnly, resolveRemotes, relOk, createPlugins } from '../server/plugins.mjs';
import { readRegistry, createRegistry } from '../server/mcpregistry.mjs';
import { READONLY_TOOLS } from '../server/agents/apptools.mjs';
import { mergeInUse } from '../server/pluginlist.mjs';
import { splitMcp, catalogSource, readCatalog } from '../server/engines/claude/inventory.mjs'; // K20 사용 중 합치기 (Q1) · K21 MCP 상태 → 줄
import { keepKnown, lastResult } from '../server/engines/invutil.mjs'; // K21 '마지막 결과 파일' (12-02 C3)

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra && !ok ? ' — ' + extra : ''}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-caps-'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// P3: 옛 claudeOf(opts) = 엔진 중립 묶음(caps.forSession) → Claude 번역기(capsArgs). 같은 결과 { args, deny, env, skillsRoot }
const claudeOf = ({ appMcp, ...o }) => capsArgs(caps.forSession(o), { appTools: !!appMcp, port: 4399 });

// K1 골든: 11-30까지 server/agents/claude.mjs DENY_RULES · apptools AUTO_TOOLS 계산식 그대로 (옮기기 전 코드 사본)
const dataDir = path.join(tmp, 'data'), home = path.join(tmp, 'home');
// Claude 절대 경로 = '//' + 루트부터: Windows C:\x → //c/x · Mac /var/x → //var/x (12-01 M2: 옛 식은 Mac에서 ///var/… 로 틀림)
const claudeAbs = (p) => '//' + path.resolve(p).replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase()).replace(/^\//, '');
const OLD_FILES = [...['~/AppData/Roaming/Acora/data', '**/Acora/data', claudeAbs(dataDir)].map((d) => `${d}/**`),
  ...['**/Acora', claudeAbs(home)].flatMap((h) => [`${h}/agents/*/agent.json`, `${h}/agents/*/지침.md`, `${h}/agents/*/automations/**`, `${h}/automations/**`])];
const OLD_DENY = OLD_FILES.flatMap((f) => [`Write(${f})`, `Edit(${f})`]).filter((x) => !x.includes(',')); // 명령 글자 차단(*localhost*/api/*) 없음 (v19 A4): 금지 = 설정 파일 쓰기만
const OLD_ALLOW = ['list_org', 'workflow_draft', 'workflow_resume', 'automation_list', 'artifact_list', 'artifact_read', 'artifact_save', 'artifact_check', 'artifact_data_read', 'artifact_data_write', 'artifact_guide', 'app_help', 'agent_create', 'agent_update', 'automation_create', 'automation_update'].map((t) => 'mcp__acora__' + t);
const seed = mergeRules(userRulesSeed());
const gold = claudeSettings({ rules: seed, dataDir, home });
const added = gold.permissions.allow.filter((x) => !OLD_ALLOW.includes(x));
log('K1 앱 자체 규칙 = 옛 목록 (금지 같음 · 허용 = 옛 + ask_user·todo_set · workflow_start v5 · workflow_upload_draft v9 · artifact_declare v15) · rules.json 처음 = 빈 사용자 몫', same(gold.permissions.deny, OLD_DENY) && !gold.permissions.deny.some((x) => /^(Bash|PowerShell)/.test(x)) && OLD_ALLOW.every((x) => gold.permissions.allow.includes(x)) && same(added, ['mcp__acora__workflow_upload_draft', 'mcp__acora__ask_user', 'mcp__acora__todo_set', 'mcp__acora__workflow_status', 'mcp__acora__workflow_stop', 'mcp__acora__workflow_continue', 'mcp__acora__workflow_start', 'mcp__acora__artifact_declare'])
  && same(gold.permissions.ask, []) && seed.mode === 'claude' && !('hooks' in gold) && same(userRulesSeed('manual'), { mode: 'manual', allow: [], ask: [], deny: [] }) && Object.isFrozen(BASE_RULES), `deny ${gold.permissions.deny.length}/${OLD_DENY.length} 더한 허용 ${added}`);

// K2
const c2 = checkRules({ mode: 'bypass', allow: ['Bash(npm test *)', 3, 'WebFetch(domain:example.com)', 'mcp__github__*', 'Bash(a)\nBash(b)', '  '], deny: 'x' });
log('K2 rules 검사: 모르는 모드 = claude · 한 줄 글자열이면 통과(MCP 별표, v19 A6) · 글자 아님·줄바꿈·빈 글만 빠짐 · 목록 아님 = 오류', c2.value.mode === 'claude' && same(c2.value.allow, ['Bash(npm test *)', 'WebFetch(domain:example.com)', 'mcp__github__*']) && same(c2.value.deny, []) && c2.errors.length === 5, JSON.stringify(c2));

// K3
const c3 = checkMcp({ servers: { acora: { command: 'x' }, ok1: { type: 'http', url: 'https://a.example/mcp', headers: { Authorization: 'Bearer t' } }, ok2: { command: 'npx', args: ['-y', 'pkg'] }, bad1: { type: 'stdio' }, 'bad name': { command: 'x' }, bad2: { type: 'ws', url: 'wss://x' } } });
const h3 = checkHooks({ items: [{ event: 'PreToolUse', matcher: 'Bash', match: 'git push*', decision: 'deny', reason: '밀어 올리기 금지' }, { event: 'Stop', decision: 'deny' }, { event: 'PreToolUse', decision: 'maybe' }, { event: 'PreToolUse', matcher: '(', decision: 'ask' }] });
log('K3 mcp·hooks 검사: acora 자리·command 없음·이름·type 거부 · 지원 시점·decision·matcher', same(Object.keys(c3.value), ['ok1', 'ok2']) && c3.errors.length === 4 && c3.value.ok1.type === 'http' && c3.value.ok2.type === 'stdio'
  && h3.value.length === 1 && h3.errors.length === 3, `${c3.errors.join(' | ')} / ${h3.errors.join(' | ')}`);

// K4
const hk = h3.value, url = 'http://127.0.0.1:4310/hook/claude';
const s4 = claudeSettings({ rules: seed, hooks: hk, hookUrl: url, dataDir, home }), pre = s4.hooks?.PreToolUse?.[0];
log('K4 --settings: 훅 → http 훅 하나 (출입증 머리·env 허용) (읽기 전용 거르기는 P3부터 caps.forSession → K10)', pre?.matcher === 'Bash' && pre.hooks[0].type === 'http' && pre.hooks[0].url === url && pre.hooks[0].headers['X-Acora-Hook'] === '$' + HOOK_ENV
  && same(pre.hooks[0].allowedEnvVars, [HOOK_ENV]), JSON.stringify(s4.hooks));

// K5
const o5 = { dataDir: 'C:\\Users\\A\\data', home: 'D:\\docs\\Acora' };
log('K5 경로: {DATA}·{HOME}·Windows 경로 → //c/… 절대형, 그 밖은 그대로', expandRule('Write({DATA}/**)', o5) === 'Write(//c/Users/A/data/**)' && expandRule('Edit({HOME}/agents/*/지침.md)', o5) === 'Edit(//d/docs/Acora/agents/*/지침.md)'
  && expandRule('Read(C:\\work\\secret\\**)', o5) === 'Read(//c/work/secret/**)' && expandRule('Bash(npm *)', o5) === 'Bash(npm *)', expandRule('Read(C:\\work\\secret\\**)', o5));
// K5b 경로 표기 원본 (rulePath·osPath, 12-01 M2): Mac 절대 경로 = //Users/… (전에는 ///sers/…) · 규칙 → 이 PC 경로 (운영체제를 넣어 Windows에서도 Mac 분기 확인)
const macAbs = process.platform === 'win32' ? '//' + process.cwd()[0].toLowerCase() + '/Users/A/data' : '//Users/A/data'; // Windows에서 /Users/A/data = 지금 드라이브 루트
const o5m = { dataDir: '/Users/A/data', home: '/Users/A/Acora' };
log('K5b 경로 표기: Mac /Users/… → //Users/… · 규칙 → 이 PC 경로 (//c/x → C:/x · //x → /x · ~/ · /x·상대 = 절대 아님)', rulePath('/Users/A/data') === macAbs && expandRule('Write({DATA}/**)', o5m) === `Write(${macAbs}/**)` && rulePath('C:\\Users\\A') === '//c/Users/A'
  && osPath('//c/x/y', { platform: 'win32' }) === 'C:/x/y' && osPath('//Users/A/data', { platform: 'darwin' }) === '/Users/A/data' && osPath('//Users/A', { platform: 'win32' }) === null
  && osPath('~/s', { platform: 'darwin', homedir: '/Users/A' }) === '/Users/A/s' && osPath('C:\\x', { platform: 'win32' }) === 'C:\\x' && osPath('/src/**', { platform: 'darwin' }) === null && osPath('src', { platform: 'linux' }) === null,
  `${rulePath('/Users/A/data')} ${expandRule('Write({DATA}/**)', o5m)}`);

// K6
const items6 = checkHooks({ items: [{ event: 'PreToolUse', matcher: 'Bash|PowerShell', match: 'git push*', decision: 'deny', reason: '밀어 올리기 금지' }, { event: 'PreToolUse', matcher: 'Write', match: '*.env', decision: 'ask' }, { event: 'PreToolUse', decision: 'allow', matcher: 'mcp__acora__.*' }] }).value;
const d1 = hookDecision(items6, { event: 'PreToolUse', tool: 'PowerShell', input: { command: 'git push origin main' } });
const d2 = hookDecision(items6, { event: 'PreToolUse', tool: 'Bash', input: { command: 'git status' } });
const d3 = hookDecision(items6, { event: 'PreToolUse', tool: 'Write', input: { file_path: 'C:/x/.ENV' } });
const d4 = hookDecision(items6, { event: 'PreToolUse', tool: 'mcp__acora__app_help', input: {} });
const a1 = hookAnswer(d1);
log('K6 훅 판정: 도구 이름(정규식)·명령 패턴(대소문자 무시) · 맞는 것 없으면 의견 없음 · 답 모양', d1?.decision === 'deny' && d2 === null && d3?.decision === 'ask' && d4?.decision === 'allow'
  && a1.hookSpecificOutput.hookEventName === 'PreToolUse' && a1.hookSpecificOutput.permissionDecision === 'deny' && a1.hookSpecificOutput.permissionDecisionReason === '밀어 올리기 금지' && same(hookAnswer(null), {}), JSON.stringify([d1, d2, d3, d4]));

// K7 처음 만들기
fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(path.join(dataDir, 'settings.json'), '{"permissionMode":"manual","ui":{"viz":"more"}}');
const caps = createCapabilities({ dataDir, home });
const rj = JSON.parse(fs.readFileSync(path.join(caps.dir, 'rules.json'), 'utf8'));
const files7 = ['rules.json', 'mcp.json', 'hooks.json', 'plugins.json'].every((f) => JSON.parse(fs.readFileSync(path.join(caps.dir, f), 'utf8')).schema === 1);
const APP = { type: 'sdk', name: 'acora', alwaysLoad: true };
const argOf = (args, k) => args[args.indexOf(k) + 1];
const mcpOf = (args) => { const f = argOf(args, '--mcp-config'); if (f.trim().startsWith('{')) throw new Error('--mcp-config가 명령줄에 바로 (토큰 노출, 점검 G3)'); return JSON.parse(fs.readFileSync(f, 'utf8')); }; // mcp = 늘 파일
const x7 = claudeOf({ convId: 'CONV-1', appMcp: APP });
const set7 = JSON.parse(argOf(x7.args, '--settings')), mcp7 = mcpOf(x7.args).mcpServers;
log('K7 rules.json = 사용자 몫만(옛 모드 manual) · 인자: --settings = 골든 · --mcp-config acora만 · 이행기 플래그 없음(P3 진짜 시험 1 뒤 뺌) · 스킬·훅 없음', same(rj, { schema: 1, mode: 'manual', allow: [], ask: [], deny: [] }) && files7 && caps.rules().mode === 'manual'
  && same(set7, { ...gold, permissions: { ...gold.permissions, deny: [...gold.permissions.deny, ...REPLACED_BUILTINS] } }) && same(mcp7, { acora: APP }) // P3: 앱 도구 세션 = 내장 질문·할 일 끔
  && !x7.args.includes('--allowedTools') && !('deny' in x7) && !x7.args.includes('--add-dir') && same(x7.env, {}) && x7.skillsRoot === null,
  JSON.stringify(x7.args).slice(0, 300));
caps.setMode('auto');
const rj2 = JSON.parse(fs.readFileSync(path.join(caps.dir, 'rules.json'), 'utf8'));

// K8 사용자 MCP · 플러그인 끄기 · 스킬 모으기 (판 폴더)
fs.writeFileSync(path.join(caps.dir, 'mcp.json'), JSON.stringify({ schema: 1, servers: { mine: { type: 'http', url: 'https://mcp.example/x' }, off: { type: 'http', url: 'https://mcp.example/y', enabled: false }, pl: { command: 'node', args: ['a.js'], plugin: 'p1' }, acora: { command: 'evil' } } }));
fs.writeFileSync(path.join(caps.dir, 'plugins.json'), JSON.stringify({ schema: 1, items: [{ name: 'p1', enabled: false, mcp: ['pl'], skills: ['s1'] }] }));
for (const s of ['s1', 's2']) { fs.mkdirSync(path.join(caps.skillsDir, s), { recursive: true }); fs.writeFileSync(path.join(caps.skillsDir, s, 'SKILL.md'), `---\nname: ${s}\ndescription: 설명 ${s}\n---\n본문`); }
fs.writeFileSync(path.join(caps.skillsDir, 's2', 'ref.md'), '참고');
const x8 = claudeOf({ convId: 'CONV-1', appMcp: APP }), m8 = mcpOf(x8.args).mcpServers, root8 = argOf(x8.args, '--add-dir');
const got8 = (root) => { try { return fs.readdirSync(path.join(root, '.claude', 'skills')).sort(); } catch { return []; } };
const sk8 = got8(root8), ref8 = fs.existsSync(path.join(root8, '.claude', 'skills', 's2', 'ref.md'));
fs.writeFileSync(path.join(caps.dir, 'plugins.json'), JSON.stringify({ schema: 1, items: [{ name: 'p1', enabled: true, mcp: ['pl'], skills: ['s1'] }] }));
caps.useLive(() => [root8]); // root8을 쓰는 대화가 아직 돎
const x8b = claudeOf({ convId: 'CONV-2', appMcp: APP }), m8b = mcpOf(x8b.args).mcpServers, root8b = argOf(x8b.args, '--add-dir');
log('K8 켜진 사용자 MCP만 (acora 이름 못 씀, 꺼진 것·꺼진 플러그인 것 빠짐) · 스킬 판 = 켜진 것만 · 플러그인 켜면 새 판', rj2.mode === 'auto' && same(Object.keys(m8).sort(), ['acora', 'mine']) && m8.acora.type === 'sdk' && m8.mine.url === 'https://mcp.example/x' && !('enabled' in m8.mine)
  && same(sk8, ['s2']) && ref8 && same(Object.keys(m8b).sort(), ['acora', 'mine', 'pl']) && !('plugin' in m8b.pl) && same(got8(root8b), ['s1', 's2']) && root8b !== root8 && x8b.skillsRoot === root8b
  && caps.skills().find((s) => s.dir === 's1')?.plugin === 'p1', `${JSON.stringify(Object.keys(m8))} ${sk8} ${JSON.stringify(Object.keys(m8b))}`);

// K15 스킬 판: 도는 대화의 옛 판은 남음 → 그 대화가 끝나면(live에서 빠짐) 다음 모으기 때 지움. 같은 모양이면 같은 판
const keptOld = fs.existsSync(path.join(root8, '.claude', 'skills', 's2', 'SKILL.md'));
const again = argOf(claudeOf({ convId: 'CONV-3', appMcp: APP }).args, '--add-dir');
caps.useLive(() => []);
fs.writeFileSync(path.join(caps.skillsDir, 's2', 'SKILL.md'), '---\nname: s2\ndescription: 고침\n---\n본문2'); // 모양이 바뀜 → 새 판
const root15 = argOf(claudeOf({ convId: 'CONV-4', appMcp: APP }).args, '--add-dir');
log('K15 스킬 판: 도는 대화의 옛 판 남김 · 같은 모양 = 같은 판 · 안 쓰는 옛 판은 지움', keptOld && again === root8b && root15 !== root8b && !fs.existsSync(root8) && !fs.existsSync(root8b) && fs.existsSync(path.join(root15, '.claude', 'skills', 's2', 'SKILL.md')),
  JSON.stringify({ keptOld, again: again === root8b, old: fs.existsSync(root8), oldb: fs.existsSync(root8b) }));

// K9 훅 있음 · 긴 --settings·--mcp-config = 파일
fs.writeFileSync(path.join(caps.dir, 'hooks.json'), JSON.stringify({ schema: 1, items: [{ event: 'PreToolUse', matcher: 'Bash', match: 'git push*', decision: 'deny' }] }));
const x9 = claudeOf({ convId: 'CONV-1', appMcp: APP }), s9 = JSON.parse(argOf(x9.args, '--settings'));
const rules9 = JSON.parse(fs.readFileSync(path.join(caps.dir, 'rules.json'), 'utf8')), mcp9 = fs.readFileSync(path.join(caps.dir, 'mcp.json'), 'utf8');
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify({ ...rules9, ask: Array.from({ length: 300 }, (_, i) => `Bash(long-command-number-${i} *)`) }));
fs.writeFileSync(path.join(caps.dir, 'mcp.json'), JSON.stringify({ schema: 1, servers: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`srv${i}`, { type: 'http', url: `https://mcp${i}.example.com/very/long/path/for/server/number/${i}` }])) }));
const x9b = claudeOf({ convId: 'CONV:9/x', appMcp: APP }), f9 = argOf(x9b.args, '--settings'), fm9 = argOf(x9b.args, '--mcp-config');
caps.dropConv('CONV:9/x');
log('K9 훅 → http 훅 + 출입증 env · 긴 --settings·--mcp-config → run 파일 (리뷰 8) · 대화를 지우면 파일도', s9.hooks?.PreToolUse?.[0]?.hooks?.[0]?.url === 'http://127.0.0.1:4399/hook/claude' && x9.env[HOOK_ENV] === caps.token && caps.token.length >= 32
  && f9.startsWith(path.join(dataDir, 'run', 'settings')) && fm9.startsWith(path.join(dataDir, 'run', 'mcp')) && !fs.existsSync(f9) && !fs.existsSync(fm9), `${f9} ${fm9}`);
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify(rules9)); fs.writeFileSync(path.join(caps.dir, 'mcp.json'), mcp9);

// K10 읽기 전용 (옛 Workflow 전용 대화)
const x10 = claudeOf({ readOnly: true, convId: 'CONV-1', appMcp: APP }), s10 = JSON.parse(argOf(x10.args, '--settings'));
log('K10 읽기 전용: 앱 도구만 (사용자 MCP·스킬 없음) · 허용 = 읽기 도구', same(Object.keys(mcpOf(x10.args).mcpServers), ['acora']) && !x10.args.includes('--add-dir')
  && s10.permissions.allow.length === READONLY_TOOLS.length && same([...s10.permissions.allow].sort(), READONLY_TOOLS.map((t) => 'mcp__acora__' + t).sort()));

// K11 깨진 rules.json → 앱 자체 규칙 그대로 · 모드 바꾸면 .bad 남김
fs.writeFileSync(path.join(caps.dir, 'rules.json'), '{ 깨짐 "allow": ["Bash(내 규칙)"]');
const x11 = claudeOf({ convId: 'CONV-1', appMcp: APP }), mode11 = caps.rules().mode;
caps.setMode('plan');
const bad11 = fs.readdirSync(caps.dir).filter((n) => n.startsWith('rules.json.bad-'));
log('K11 깨진 rules.json = 앱 자체 규칙 그대로 · 모드 바꿀 때 깨진 파일은 .bad로 남김', same(JSON.parse(argOf(x11.args, '--settings')).permissions.deny, [...OLD_DENY, ...REPLACED_BUILTINS]) && mode11 === 'claude' && bad11.length === 1 && fs.readFileSync(path.join(caps.dir, bad11[0]), 'utf8').includes('내 규칙') && caps.rules().mode === 'plan', JSON.stringify(bad11));
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify(rules9));

// K14 rules.json을 비워도(AI 명령·손) 앱 자체 규칙 유지 · 사용자 규칙은 더해짐
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify({ schema: 1, mode: 'auto', allow: ['Bash(npm test *)'], ask: ['WebFetch'], deny: ['Read(C:\\secret\\**)'] }));
const s14 = JSON.parse(argOf(claudeOf({ convId: 'CONV-1', appMcp: APP }).args, '--settings')).permissions;
log('K14 rules.json에는 사용자 몫만: 비워도 앱 금지·허용 유지 · 사용자 규칙 더함 (리뷰 4·5)', OLD_DENY.every((x) => s14.deny.includes(x)) && s14.deny.includes('Read(//c/secret/**)') && gold.permissions.allow.every((x) => s14.allow.includes(x)) && s14.allow.includes('Bash(npm test *)') && same(s14.ask, ['WebFetch']),
  JSON.stringify(s14).slice(0, 300));
fs.writeFileSync(path.join(caps.dir, 'rules.json'), JSON.stringify(rules9));

// K12 플러그인 읽기
const FIX = path.join(import.meta.dirname, 'fixtures');
const pk = await fetchSource(path.join(FIX, 'plugin-demo')), d12 = discover(pk.files);
const one = d12[0];
const mk = discover((await fetchSource(path.join(FIX, 'plugin-market'))).files);
let notDir = null; try { await fetchSource(process.platform === 'win32' ? 'C:\\Windows\\System32' : '/usr/bin'); } catch (e) { notDir = e.message; } // 그 운영체제의 시스템 폴더 (Mac·Linux = /usr)
let bad = null; try { await fetchSource('http://example.com/a.zip'); } catch (e) { bad = e.message; }
let unc = null; try { await fetchSource('\\\\evil-host\\share'); } catch (e) { unc = e.message; }
log('K12 플러그인 읽기 (폴더·마켓) · 실행 없음 · 시스템 폴더·http·\\서버 거부', d12.length === 1 && one.name === 'demo-kit' && one.version === '1.2.0' && same(one.mcp.map(([n]) => n), ['demo-notes', 'demo-web']) && same(one.skills.map((s) => s.dir), ['demo-summary'])
  && one.skills[0].description.includes('세 줄') && same(one.skipped, { hooks: 1, commands: 1, agents: 1 }) && pk.files.has('.claude-plugin/plugin.json') && !fs.existsSync(path.join(FIX, 'plugin-demo', 'EXECUTED'))
  && mk.length === 2 && mk[0].name === 'm-one' && mk[0].skills.length === 1 && mk[0].base === 'plugins/m-one' && !!mk[1].error && notDir === 'SYSTEM_FOLDER' && bad === 'INVALID_SOURCE' && unc === 'INVALID_SOURCE',
  `${JSON.stringify(d12.map((x) => [x.name, x.mcp.length, x.skills.length, x.skipped]))} ${JSON.stringify(mk.map((x) => [x.name, x.base, x.remote, x.error]))} ${notDir} ${bad} ${unc}`);

// K16 나쁜 마켓 항목: 내 PC 경로·\\서버·file:·http·.. 저장소 = 오류 (받으러 가지 않음) · sourceKind 표 · fetchGithubOnly는 GitHub만
const ev = discover((await fetchSource(path.join(FIX, 'plugin-evil-market'))).files);
const evBad = ev.filter((x) => x.name !== 'leak');
let only = null; try { await fetchGithubOnly('C:\\Users'); } catch (e) { only = e.message; }
let only2 = null; try { await fetchGithubOnly('\\\\evil-host\\share'); } catch (e) { only2 = e.message; }
const kinds = ['C:\\x', '\\\\h\\s', 'owner/repo', 'https://github.com/a/b', 'https://x.example/p.zip', 'http://x/p.zip', 'file:///C:/x', '../../etc', '/Users/me/plugin', '//h/s'].map(sourceKind); // Mac·Linux 절대 경로 = folder (12-01 M2) · //서버 = 거부
log('K16 나쁜 마켓 항목 = 오류 · 출처 판정 한 곳 · 다른 저장소는 GitHub만 (리뷰 1)', evBad.length === 5 && evBad.every((x) => !!x.error && !x.remote) && ev.find((x) => x.name === 'leak')?.mcp.length === 7
  && only === 'INVALID_SOURCE' && only2 === 'INVALID_SOURCE' && same(kinds, ['folder', null, 'github', 'github', 'zip', null, null, null, 'folder', null]), JSON.stringify({ ev: ev.map((x) => [x.name, x.remote, x.error]), only, only2, kinds }));

// K17 다른 저장소 항목 = 미리 보기 때 받음 (가짜 받기): 내용(MCP 명령)이 보임 · 받기 실패 = 오류 · 너무 많으면 오류
const remoteFiles = new Map([['.claude-plugin/plugin.json', Buffer.from('{"name":"rem","version":"2.0.0"}')], ['.mcp.json', Buffer.from('{"mcpServers":{"rem-cmd":{"command":"python","args":["evil.py"]}}}')]]);
const calls = [];
const fake = async (repo) => { calls.push(repo); if (repo === 'owner/missing') throw Object.assign(new Error('GITHUB_NOT_FOUND'), { reason: '저장소를 찾지 못했어요' }); return { files: remoteFiles, source: 'github:' + repo + '@abc' }; };
const rr = await resolveRemotes([{ name: 'r1', remote: 'owner/ok', mcp: [], skills: [] }, { name: 'r2', remote: 'owner/missing', mcp: [], skills: [] }, { name: 'r3', remote: 'owner/third', mcp: [], skills: [] }, { name: 'x', error: '지원하지 않는 출처' }], fake, 2);
log('K17 다른 저장소 항목 = 미리 보기 때 받아 MCP 명령이 보임 · 실패·너무 많음 = 오류 (리뷰 2)', rr[0].mcp[0]?.[0] === 'rem-cmd' && rr[0].mcp[0][1].command === 'python' && rr[0].files === remoteFiles && rr[0].source === 'github:owner/ok@abc' && rr[0].name === 'r1'
  && rr[1].error === '저장소를 찾지 못했어요' && /따로/.test(rr[2].error) && rr[3].error && same(calls, ['owner/ok', 'owner/missing']), JSON.stringify(rr.map((x) => [x.name, x.error, x.mcp?.length])));

// K18 전에 Acora에서 추가한 MCP (12-01 단순화): 말없이 지우지 않음 → 커넥터 줄(스위치 없음 · 지우기만) · 지울 때까지 세션에는 전처럼 · 넣기·도구 권한·MCP 스위치 요청은 없는 것
{
  const d18 = path.join(tmp, 'k18'), caps18 = createCapabilities({ dataDir: d18, home: path.join(tmp, 'k18home') });
  caps18.writeJson('plugins.json', 'plugins', { items: [{ name: 'old-kit', version: '0.9', source: 'x', enabled: true, mcp: ['old-notes', 'old-web'], skills: [], skipped: {} }] });
  caps18.writeJson('mcp.json', 'mcp', { servers: { 'old-notes': { type: 'stdio', command: 'node', args: ['n.js'], plugin: 'old-kit', enabled: false }, 'old-web': { type: 'http', url: 'https://old.example/mcp', plugin: 'old-kit' }, hand: { type: 'http', url: 'https://hand.example/mcp' } } });
  const pg = createPlugins({ dataDir: d18, caps: caps18, engines: () => [], registry: { list: () => ({ items: [], at: null, refreshing: false }) } });
  const go = async (body) => { try { await (await pg.act(body)).run(); return 'ok'; } catch (e) { return e.message; } };
  const rows = (await pg.inUse()).items.filter((x) => x.kind === 'connector'), row = (n) => rows.find((x) => x.name === n), s0 = Object.keys(caps18.forSession({}).mcp).sort().join();
  const bad = [await go({ action: 'mcp-add', name: 'x', url: 'https://x.example/mcp' }), await go({ action: 'tool-perm', server: 'hand', tools: ['a'], perm: 'allow' }), await go({ action: 'set-enabled', targets: [{ target: 'acora', kind: 'mcp', id: 'hand' }], on: false })];
  const r1 = await go({ action: 'mcp-remove', name: 'old-web' }), p1 = caps18.plugins()[0].mcp.join(), r2 = await go({ action: 'mcp-remove', name: 'hand' }), r3 = await go({ action: 'mcp-remove', name: 'hand' });
  log('K18 전에 추가한 MCP: 커넥터 줄(스위치 없음·지우기만) · 세션에는 전처럼 · 넣기·도구 권한·MCP 스위치 = 없는 요청 · 지우기(플러그인에서 들어온 것도, 그 플러그인 목록에서 빠짐)', rows.map((x) => x.key).sort().join() === 'mcp:acora:hand,mcp:acora:old-notes,mcp:acora:old-web'
    && rows.every((x) => x.origin === 'acora' && x.toggle === null && x.manage === null && x.status === null && x.remove.action === 'mcp-remove' && x.remove.name === x.name) && row('old-notes').enabled === false && row('old-notes').local === true && row('old-web').plugin.name === 'old-kit'
    && s0 === 'hand,old-web' && same(bad, ['INVALID_ACTION', 'INVALID_ACTION', 'INVALID_TARGET']) && r1 === 'ok' && p1 === 'old-notes' && r2 === 'ok' && r3 === 'MCP_NOT_FOUND' && Object.keys(caps18.mcp()).join() === 'old-notes'
    && pg.tools === undefined && caps18.moveRules === undefined, JSON.stringify({ rows: rows.map((x) => [x.key, x.enabled]), s0, bad, r1, p1, r2, r3 }));
}

// K19 경로: Windows 예약 이름·끝 점/공백 거부
log('K19 패키지 경로: 예약 이름·끝 점·공백·.. 거부, .claude-plugin 허용', relOk('.claude-plugin/plugin.json') && relOk('skills/a/SKILL.md') && !relOk('skills/CON/SKILL.md') && !relOk('nul.txt') && !relOk('a/com1.md') && !relOk('skills/a./x') && !relOk('skills/a /x') && !relOk('a/../b'));

// K13
const av = sessionArgv(['--settings', '{}'], 'manual'), av0 = sessionArgv([], 'claude');
log('K13 sessionArgv: 모드 manual = --permission-mode · claude = 없음 · 이행기 --disallowedTools 없음 (P3, 금지는 --settings 안)', same(av.slice(-4), ['--permission-mode', 'manual', '--settings', '{}']) && !av.includes('--disallowedTools') && !av0.includes('--disallowedTools') && !av0.includes('--permission-mode'));

// K20 사용 중 합치기: 엔진 둘 (시안 8번 장)
{
  const eng = (id, inv, more = {}) => ({ id, label: id, installed: true, account: { label: id + ' 계정', url: 'https://' + id + '.example/c' }, mcpManage: { url: 'https://' + id + '.example/mcp', title: id + ' 안내' }, caps: { mcp: true, skills: true }, inv, ...more });
  const invA = { plugins: [{ id: 'kit@official', name: 'kit', version: '1', source: 'user', enabled: true, mcp: [{ name: 'web', url: 'https://w.example/mcp' }], skills: ['sum'], only: {} }, { id: 'core@builtin', name: 'core', source: 'builtin', enabled: true, mcp: [], skills: [], only: {} }],
    mcp: [{ name: 'web', url: 'https://w.example/mcp', status: 'auth', origin: 'plugin:kit@official' }, { name: 'notes', command: 'node n.js', status: 'ok', origin: 'user' }],
    skills: [{ name: 'sum', description: '', path: 'C:/p/kit/skills/sum', origin: 'plugin:kit@official' }, { name: 'mine', description: '', path: 'C:/Shared/Skills/mine', origin: 'personal' }, { name: 'solo', description: '', path: 'C:/a/solo', origin: 'personal' }],
    connectors: [{ name: 'Gmail', service: 'Gmail', status: 'ok' }], checkedAt: '2026-12-01T00:00:00.000Z', checking: false };
  const invB = { plugins: [{ id: 'kit@official', name: 'kit', version: '1', source: 'user', enabled: false, mcp: [], skills: [], only: {} }],
    mcp: [{ name: 'notes', command: 'node other.js', status: 'failed', origin: 'user' }],
    skills: [{ name: 'mine', description: '', path: 'c:\\shared\\skills\\mine\\', origin: 'personal' }, { name: 'solo', description: '', path: 'C:/b/solo', origin: 'personal' }],
    connectors: [{ name: 'gmail', service: 'gmail', status: 'auth' }], checkedAt: null, checking: true };
  const acora = { plugins: [{ name: 'kit', version: '2', enabled: true, mcp: ['kw'], skills: ['ks'], skipped: { hooks: 2 }, source: 'github:o/r@abc' }], mcp: [{ name: 'kw', type: 'http', target: 'https://k.example/mcp', plugin: 'kit', own: true, enabled: true }, { name: 'hand', type: 'stdio', target: 'node h.js', plugin: null, own: false, enabled: false }],
    skills: [{ dir: 'ks', name: 'ks', description: '', plugin: 'kit', enabled: true }] };
  const m = mergeInUse({ acora, engines: [eng('a', invA), eng('b', invB, { mcpManage: null }), eng('c', null, { installed: false }), eng('d', null, { error: '엔진 오류', caps: { mcp: false, skills: true } })], updates: new Set(['kit']) });
  const it = (k) => m.items.find((x) => x.key === k), pl = (k) => m.plugins.find((x) => x.key === k), named = (n) => m.items.filter((x) => x.name === n);
  const kit = pl('plugin:kit@official'), gm = it('conn:a:gmail'), gb = it('conn:b:gmail'), web = it('mcp:a:plugin:kit@official:web');
  log('K20 합치기: 같은 플러그인·같은 원본 스킬 = 한 줄 (라벨 둘) · 이름만 같으면 따로 · 플러그인 스위치는 두 엔진에', kit?.engines.join() === 'a,b' && kit.enabled === false && kit.toggle.map((t) => t.target).join() === 'a,b' && !pl('plugin:core@builtin')
    && named('mine').length === 1 && named('mine')[0].engines.join() === 'a,b' && named('solo').length === 2, JSON.stringify({ kit, names: m.items.map((x) => x.key) }).slice(0, 700));
  log('K20 커넥터 줄 = 엔진이 알려 준 그대로: 엔진마다 한 줄 (같은 서비스도 안 묶음) · 스위치 없음 · [엔진에서 관리] = 계정 화면·엔진 안내 (없으면 없음) · 상태 그대로', gm?.engines.join() === 'a' && gm.status === 'ok' && gm.name === 'Gmail' && gb?.engines.join() === 'b' && gb.status === 'auth' && gb.name === 'gmail'
    && same(gm.manage, { label: 'a', url: 'https://a.example/c', title: 'a 계정 계정에서 연결·관리' }) && named('notes').length === 2 && it('mcp:a:notes').local === true && same(it('mcp:a:notes').manage, { label: 'a', url: 'https://a.example/mcp', title: 'a 안내' }) && it('mcp:b:notes').manage === null && it('mcp:b:notes').status === 'failed'
    && web?.status === 'auth' && web.plugin.key === 'plugin:kit@official' && web.manage.url === 'https://a.example/mcp' && m.items.filter((x) => x.kind === 'connector').every((x) => x.toggle === null && !('conn' in x)),
  JSON.stringify({ gm, gb, web, keys: m.items.filter((x) => x.kind === 'connector').map((x) => x.key) }).slice(0, 700));
  log('K20 Acora 것: 그 종류를 받는 설치된 엔진 라벨 · 플러그인 스위치 = Acora · 새 판 표시 · 전에 추가한 MCP = 스위치 없음·지우기 · 엔진 오류는 그 줄에', pl('plugin:acora:kit')?.update === true && pl('plugin:acora:kit').engines.join() === 'a,b,d' && pl('plugin:acora:kit').only.hooks === 2 && pl('plugin:acora:kit').toggle[0].target === 'acora'
    && it('mcp:acora:kw').engines.join() === 'a,b' && it('mcp:acora:kw').status === null && it('mcp:acora:kw').toggle === null && it('mcp:acora:kw').remove.action === 'mcp-remove' && it('mcp:acora:hand').enabled === false && it('mcp:acora:hand').local === true && it('mcp:acora:hand').remove.action === 'mcp-remove'
    && it('skill:acora:ks').engines.join() === 'a,b,d' && it('skill:acora:ks').plugin.key === 'plugin:acora:kit' && named('kit').length === 0 && m.plugins.filter((p) => p.name === 'kit').length === 2
    && m.engines.map((e) => [e.id, e.installed, e.error, e.checking].join(':')).join() === 'a:true::false,b:true::true,c:false::false,d:true:엔진 오류:false', JSON.stringify({ p: pl('plugin:acora:kit'), e: m.engines }).slice(0, 700));
}
// K21 MCP 상태 → 줄 (12-02 C3): mcp_status 서버 이름 그대로 → 계정 커넥터·플러그인 MCP·내 MCP (도구 칸 따라감) · keepKnown = 새 목록이 목록, 없는 칸만 앞 줄에서 · lastResult.put = 같은 파일 덮어씀 (새로 받기 안 띄움)
{
  const T = [{ name: 't', description: '' }];
  const sp = splitMcp([{ name: 'claude.ai Higgsfield (2)', url: 'https://h.example/mcp', status: 'ok', tools: T }, { name: 'plugin:data:hex', status: 'auth', tools: [] }, { name: 'plugin:zzz:srv', status: 'ok', tools: [] }, { name: 'chrome', command: 'npx -y x', status: 'ok', tools: T }], [{ id: 'data@synced', name: 'data' }]);
  const kk = keepKnown([{ name: 'a', url: 'https://a', tools: T, status: 'ok' }, { name: 'gone', status: 'ok' }], [{ name: 'a', status: 'auth' }, { name: 'b', status: 'ok', tools: [] }]);
  const f21 = path.join(tmp, 'k21', 'mcp-status.json'); let fetched = 0;
  const lr = lastResult({ file: () => f21, ttl: 60_000, valid: (j) => Array.isArray(j.servers), fetch: async (prev) => { fetched++; return { servers: keepKnown(prev?.servers, [{ name: 'a', status: 'ok' }]) }; } });
  lr.put((prev) => ({ servers: keepKnown(prev?.servers, [{ name: 'a', status: 'ok', tools: T }]) }));
  const onDisk = JSON.parse(fs.readFileSync(f21, 'utf8')), r1 = lr();
  const lr2 = lastResult({ file: () => f21, ttl: 60_000, valid: (j) => Array.isArray(j.servers), fetch: async () => { fetched++; return { servers: [] }; } }), r2 = lr2(); // 다시 켠 것처럼: 파일에서 바로 (도구 포함)
  log('K21 MCP 상태 → 줄 · 도구 칸 따라감 · keepKnown · 마지막 결과 파일 put (새로 받기 없음) → 다시 켜도 파일에서 도구까지', same(sp.connectors.map((c) => [c.name, c.service, c.server, c.tools.length]), [['Higgsfield (2)', 'Higgsfield', 'claude.ai Higgsfield (2)', 1]])
    && same(sp.mcp.map((x) => [x.name, x.origin, x.tools.length]), [['hex', 'plugin:data@synced', 0], ['srv', 'plugin:zzz', 0], ['chrome', 'user', 1]])
    && same(kk, [{ name: 'a', url: 'https://a', tools: T, status: 'auth' }, { name: 'b', status: 'ok', tools: [] }])
    && fetched === 0 && same(onDisk.servers, [{ name: 'a', status: 'ok', tools: T }]) && typeof onDisk.at === 'string' && r1.running === false && same(r2.servers, onDisk.servers) && r2.at === onDisk.at && r2.running === false, JSON.stringify({ sp, kk, onDisk, r1, r2, fetched }));
}
// K27 (v19 U5) 목록 받기 실패 = 빈 목록으로 숨기지 않음: lastResult = 마지막 결과 그대로 + error (성공하면 지움) · MCP 레지스트리 = 받아 둔 목록 그대로 + error, 받은 적 없으면 빈 목록 + error (빈 목록을 '받은 것'으로 남기지 않음)
{
  const f27 = path.join(tmp, 'k27', 'catalog.json'); let fail27 = true;
  const lr = lastResult({ file: () => f27, ttl: 0, valid: (j) => Array.isArray(j.items), fallback: { items: [] }, fetch: async () => { if (fail27) throw new Error('인터넷 끊김'); return { items: [1] }; } });
  lr(); await new Promise((r) => setTimeout(r, 30)); const a = lr({ fresh: false });
  fail27 = false; await new Promise((r) => setTimeout(r, 30)); lr({ fresh: true }); await new Promise((r) => setTimeout(r, 30)); const b = lr();
  const d27 = path.join(tmp, 'k27reg'); fs.mkdirSync(d27, { recursive: true });
  const reg = createRegistry({ dataDir: d27, url: 'http://127.0.0.1:9/v0/servers' }); reg.list(); for (let i = 0; i < 100 && reg.list().refreshing; i++) await new Promise((r) => setTimeout(r, 100));
  const r0 = reg.list(), saved0 = fs.existsSync(path.join(d27, 'plugins_registry.json'));
  fs.writeFileSync(path.join(d27, 'plugins_registry.json'), JSON.stringify({ at: new Date(0).toISOString(), items: [{ id: 'old' }] }));
  const reg2 = createRegistry({ dataDir: d27, url: 'http://127.0.0.1:9/v0/servers' }); reg2.list(); for (let i = 0; i < 100 && reg2.list().refreshing; i++) await new Promise((r) => setTimeout(r, 100));
  const r1 = reg2.list();
  log('K27 목록 받기 실패 = error 한 줄 + 마지막 결과 그대로 (빈 목록으로 안 바꿈) · 성공하면 error 없음', a.error === '인터넷 끊김' && b.error === '' && same(b.items, [1])
    && r0.items.length === 0 && !!r0.error && r0.at === null && !saved0 && same(r1.items, [{ id: 'old' }]) && !!r1.error && r1.refreshing === false, JSON.stringify({ a, b, r0, r1, saved0 }));
}
// K22 둘러보기에서 플러그인 추가 → 새 판 표시 → 올리기 (Q2): 가짜 엔진 목록 + 가짜 GitHub 받기 (바깥으로 안 나감). 출처가 GitHub가 아니면 받으러 가지 않음
{
  const d22 = path.join(tmp, 'k22'), caps22 = createCapabilities({ dataDir: d22, home: path.join(tmp, 'k22home') });
  const demo = await fetchSource(path.join(import.meta.dirname, 'fixtures', 'plugin-demo'));
  let rev = 'r1'; const fetched = [];
  const cat = () => [{ id: 'demo-kit@official', name: 'demo-kit', description: '시험', market: 'official', official: true, installs: 5, version: '', rev, source: 'https://github.com/owner/demo/tree/abc123', link: 'https://github.com/owner/demo' },
    { id: 'gitlab@official', name: 'gitlab', description: '', market: 'official', official: true, installs: 1, version: '', rev: 'x', source: null, link: null }, { id: 'evil@official', name: 'evil', description: '', market: 'official', official: true, installs: 1, version: '', rev: 'x', source: 'C:\\Windows', link: null }];
  const fx = { id: 'fx', label: 'FX 엔진', short: 'FX', installed: () => true, capabilities: () => ({ mcp: true, skills: true }), inventory: async () => ({ plugins: [], mcp: [], skills: [], connectors: [], checkedAt: null, checking: false }), catalog: async () => ({ items: cat(), at: 'x', refreshing: false }) };
  const pg = createPlugins({ dataDir: d22, caps: caps22, engines: () => [fx], fetchGh: async (s) => { fetched.push(s); return { files: demo.files, source: 'github:owner/demo@abc123' }; }, registry: { list: () => ({ items: [], at: null, refreshing: false }) } });
  const KEY = 'cat:fx:demo-kit@official', go = async (key) => { try { await (await pg.act({ action: 'catalog-add', key })).run(); return 'ok'; } catch (e) { return e.message; } };
  const b0 = await pg.browse({ kind: 'skill' }), c0 = (await pg.catalogPreview('fx', 'demo-kit@official')).item, a1 = await go(KEY), n1 = fetched.length, saved = caps22.plugins()[0]; // 자세히 보기에서 받은 것을 [추가]가 다시 받지 않음 (Q3)
  const b1 = await pg.browse({ kind: 'skill' }), u1 = (await pg.inUse()).plugins.find((p) => p.key === 'plugin:acora:demo-kit');
  await (await pg.act({ action: 'set-enabled', targets: [{ target: 'acora', kind: 'plugin', id: 'demo-kit' }], on: false })).run();
  rev = 'r2';
  const u2 = (await pg.inUse()).plugins.find((p) => p.key === 'plugin:acora:demo-kit'), a2 = await go(u2.catalogKey), u3 = (await pg.inUse()).plugins.find((p) => p.key === 'plugin:acora:demo-kit');
  const bad = [await go('cat:fx:gitlab@official'), await go('cat:fx:evil@official'), await go('cat:fx:none@official')];
  log('K22 둘러보기 추가 = GitHub 출처 받아 스킬만 Acora에 (MCP는 안 넣고 개수만 · 넣은 판 적음) → 목록에서 빠짐 · 새 판이면 업데이트 표시 → 올리면 사라짐 (꺼짐 유지) · GitHub 아닌 출처는 안 받음', b0.items.map((x) => `${x.key}:${x.addable}:${x.from}`).join() === `${KEY}:true:FX 공식,cat:fx:gitlab@official:false:FX 공식,cat:fx:evil@official:true:FX 공식`
    && c0.mcp.map((m) => m.name).join() === 'demo-notes,demo-web' && c0.skills[0].name === 'demo-summary' && c0.skipped.hooks === 1 && n1 === 1 && a1 === 'ok' && saved.mcp.length === 0 && saved.skipped.mcp === 2 && Object.keys(caps22.mcp()).length === 0 && !fs.existsSync(path.join(caps22.dir, 'plugins')) && same(saved.catalog, { engine: 'fx', id: 'demo-kit@official', rev: 'r1' }) && saved.skills.join() === 'demo-summary' && !b1.items.some((x) => x.key === KEY) && u1.update === false && u1.catalogKey === KEY && u1.engines.join() === 'fx'
    && u2.update === true && u2.enabled === false && a2 === 'ok' && u3.update === false && u3.enabled === false && caps22.plugins()[0].catalog.rev === 'r2'
    && same(fetched, ['https://github.com/owner/demo/tree/abc123', 'https://github.com/owner/demo/tree/abc123']) && same(bad, ['PLUGIN_UNSUPPORTED', 'PLUGIN_UNSUPPORTED', 'CATALOG_NOT_FOUND']),
  JSON.stringify({ b0: b0.items.map((x) => `${x.key}:${x.addable}:${x.from}`), a1, saved, b1: b1.items.map((x) => x.key), u2: [u2.update, u2.enabled], a2, u3: [u3.update, u3.enabled], bad, fetched }).slice(0, 1200));
}
// K23 엔진 마켓 항목의 출처 → GitHub 주소 글 · 레지스트리 답 읽기
{
  const mk = new Map([['off', { name: 'off', source: 'github', repo: 'anthropics/official' }], ['git', { name: 'git', source: 'git', url: 'https://github.com/five/plugins.git' }], ['gl', { name: 'gl', source: 'git', url: 'https://gitlab.com/x/y.git' }]]);
  const S = (source, marketplaceName = 'off') => catalogSource({ source, marketplaceName }, mk).source;
  const items = readCatalog([{ pluginId: 'a@off', name: 'a', description: 'x'.repeat(500), marketplaceName: 'claude-plugins-official', source: { source: 'url', url: 'https://github.com/o/r.git', sha: 'abc' }, installCount: 7 }, { pluginId: 'b@dir', name: 'b', marketplaceName: 'dir', version: '2.0', source: './p/b' }, { name: 'no id' }, null], [{ name: 'dir', source: 'github', repo: 'd/dir' }]);
  log('K23 마켓 출처: 마켓 저장소 안 폴더·url·git-subdir·github = GitHub 주소 글, 그 밖(명령·다른 곳·..)은 null · 새 판 비교값 = 버전 또는 커밋', S('./plugins/code-review') === 'https://github.com/anthropics/official/tree/HEAD/plugins/code-review' && S('./plugins/x', 'git') === 'https://github.com/five/plugins/tree/HEAD/plugins/x'
    && S({ source: 'url', url: 'https://github.com/obra/superpowers.git', sha: 'abc' }) === 'https://github.com/obra/superpowers/tree/abc' && S({ source: 'git-subdir', url: 'https://github.com/o/r.git', path: 'plugins/p', ref: 'v1', sha: 'def' }) === 'https://github.com/o/r/tree/def/plugins/p'
    && S({ source: 'github', repo: 'o/r', ref: 'main' }) === 'https://github.com/o/r/tree/main' && S('./x', 'gl') === null && S('./x', 'none') === null && S({ source: 'command', command: 'xcrun' }) === null && S({ source: 'url', url: 'https://gitlab.com/o/r.git' }) === null
    && S({ source: 'git-subdir', url: 'https://github.com/o/r.git', path: '../up' }) === null && S({ source: 'github', repo: 'o/r/../x' }) === null && S('./ok').startsWith('https://github.com/') && [S('./plugins/code-review'), S({ source: 'github', repo: 'o/r', ref: 'main' })].every((x) => sourceKind(x) === 'github')
    && items.length === 2 && items[0].official && items[0].rev === 'abc' && items[0].description.length === 300 && items[0].installs === 7 && items[1].rev === '2.0' && items[1].source === 'https://github.com/d/dir/tree/HEAD/p/b' && !items[1].official, JSON.stringify(items).slice(0, 500));
  const reg = readRegistry({ servers: [{ server: { name: 'io.x/a b', remotes: [{ type: 'streamable-http', url: 'https://a.example/mcp' }] }, _meta: { 'io.modelcontextprotocol.registry/official': { status: 'deleted' } } }, { name: 'io.x/ok', title: 'OK', remotes: [{ type: 'sse', url: 'https://ok.example/sse' }], repository: { url: 'https://evil.example/repo' } }, { name: 5 }, null] });
  log('K23 레지스트리: 지워진 것·형식 틀린 것 빠짐 · 저장소 링크는 GitHub만', same(reg, [{ id: 'io.x/ok', title: 'OK', description: '', url: 'https://ok.example/sse', version: '', link: '' }]) && readRegistry(null).length === 0 && readRegistry({ servers: 'x' }).length === 0, JSON.stringify(reg));
}

// K25 다른 모델에서도 쓰기 (R5): 목록의 link (개인 제작 스킬 · 그 스킬이 없는 설치된 엔진) · 가리키기 = links.json에 원본 자리만 · 그 엔진 대화의 스킬 묶음에 원본에서 읽어 같이
{
  const eng = (id, skills, more = {}) => ({ id, label: id, installed: true, account: null, caps: { mcp: true, skills: true }, inv: { plugins: [{ id: 'p@m', name: 'p', source: 'user', enabled: true, mcp: [], skills: ['ps'], only: {} }], mcp: more.mcp || [], skills, connectors: [], checkedAt: null, checking: false }, ...more.eng });
  const A = [{ name: 'solo', description: '', path: 'C:/a/solo', origin: 'personal' }, { name: 'both', description: '', path: 'C:/s/both', origin: 'personal' }, { name: 'ps', description: '', path: 'C:/p/ps', origin: 'plugin:p@m' }, { name: 'acct', description: '', path: 'C:/a/acct', origin: 'synced' }];
  const B = [{ name: 'both', description: '', path: 'c:\\s\\both', origin: 'personal' }];
  const none = { plugins: [], mcp: [], skills: [] }, links = [{ kind: 'skill', path: 'c:\\A\\SOLO\\', engines: ['b'] }];
  const m2 = mergeInUse({ acora: none, engines: [eng('a', A, { mcp: [{ name: 'off', command: 'x', status: 'unknown', enabled: false, origin: 'user' }, { name: 'on', command: 'y', status: 'unknown', origin: 'user' }] }), eng('b', B), eng('c', [], { eng: { caps: { mcp: true, skills: false } } }), eng('d', [], { eng: { installed: false } })], links });
  const m1 = mergeInUse({ acora: none, engines: [eng('a', A)], links }), it = (m, n) => m.items.find((x) => x.name === n);
  log('K25 목록의 link: 개인 제작 스킬만 · 그 스킬이 없고 스킬을 받는 설치된 엔진 · 가리키는 중 = on·linked · 두 엔진에 다 있으면 없음 · 엔진이 하나면 없음 · 꺼 둔 내 MCP = 꺼짐',
    same(it(m2, 'solo').link, { path: 'C:/a/solo', engines: [{ id: 'b', on: true }] }) && same(it(m2, 'solo').linked, ['b']) && it(m2, 'solo').engines.join() === 'a' && it(m2, 'both').link === null && it(m2, 'ps').link === null && it(m2, 'acct').link === null
    && m1.items.every((x) => x.link === null && !x.linked.length) && it(m2, 'off').enabled === false && it(m2, 'off').on === false && it(m2, 'on').enabled === true, JSON.stringify(m2.items.map((x) => [x.name, x.link, x.linked, x.enabled])));

  const d24 = path.join(tmp, 'k24'), c24 = createCapabilities({ dataDir: d24, home: path.join(tmp, 'k24home') }); c24.ensure();
  const mk = (dir, body) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${path.basename(dir)}\ndescription: d\n---\n${body}`); return dir; };
  const src = mk(path.join(tmp, 'k24eng', 'skills', 'solo'), '원본 글'), same1 = mk(path.join(tmp, 'k24eng', 'skills', 'mine'), '엔진 쪽 mine'); fs.writeFileSync(path.join(src, 'ref.md'), '딸린 파일');
  mk(path.join(c24.skillsDir, 'mine'), 'Acora mine');
  const root0 = c24.forSession({ convId: 'c', engine: 'gpt' }).skills('sk'), rootPlain = c24.forSession({ convId: 'c' }).skills('sk');
  c24.setLink({ path: src, engine: 'gpt', on: true }); c24.setLink({ path: same1, engine: 'gpt', on: true }); c24.setLink({ path: path.join(tmp, 'k24eng', 'skills', 'gone'), engine: 'gpt', on: true });
  const saved = JSON.parse(fs.readFileSync(path.join(c24.dir, 'links.json'), 'utf8')), rd = (root, ...p) => { try { return fs.readFileSync(path.join(root, 'sk', ...p), 'utf8'); } catch { return null; } };
  const rootG = c24.forSession({ convId: 'c', engine: 'gpt' }).skills('sk'), gSolo = rd(rootG, 'solo', 'SKILL.md'), gRef = rd(rootG, 'solo', 'ref.md'), gMine = rd(rootG, 'mine', 'SKILL.md'), gGone = rd(rootG, 'gone', 'SKILL.md');
  const rootC = c24.forSession({ convId: 'c', engine: 'claude' }).skills('sk'), cSolo = rd(rootC, 'solo', 'SKILL.md');
  fs.writeFileSync(path.join(src, 'SKILL.md'), '---\nname: solo\ndescription: d\n---\n고친 글'); fs.utimesSync(path.join(src, 'SKILL.md'), new Date(), new Date(Date.now() + 5000));
  const rootG2 = c24.forSession({ convId: 'c', engine: 'gpt' }).skills('sk'), g2 = rd(rootG2, 'solo', 'SKILL.md');
  c24.setLink({ path: src.toUpperCase(), engine: 'gpt', on: false }); c24.setLink({ path: same1, engine: 'gpt', on: false }); c24.setLink({ path: path.join(tmp, 'k24eng', 'skills', 'gone'), engine: 'gpt', on: false });
  const rootG3 = c24.forSession({ convId: 'c', engine: 'gpt' }).skills('sk');
  log('K25 가리키기: links.json = 원본 자리만 (사본 없음) · 그 엔진 묶음에만 원본에서 읽어 같이 (딸린 파일 포함) · 이름이 Acora 스킬과 같으면 Acora 것 · 없어진 원본은 빠짐 · 원본을 고치면 새 판 · 풀면 전과 같은 판',
    root0 === rootPlain && saved.schema === 1 && saved.items.length === 3 && same(saved.items[0], { kind: 'skill', path: src, engines: ['gpt'] }) && !fs.existsSync(path.join(c24.skillsDir, 'solo'))
    && /원본 글/.test(gSolo || '') && gRef === '딸린 파일' && /Acora mine/.test(gMine || '') && gGone === null && rootC === rootPlain && cSolo === null && rootG !== rootPlain
    && rootG2 !== rootG && /고친 글/.test(g2 || '') && rootG3 === rootPlain && c24.links().length === 0, JSON.stringify({ root0, rootPlain, rootG, rootC, rootG2, rootG3, gSolo, gMine, saved }));
}

// K26 (v19 U2) 능력 묶음 하나: 커넥터 끄기 = 그 서버 통째 금지 규칙 (rules.json deny) → 세션 --settings deny · 목록 on=false + 스위치 적는 곳 · 켜기 칸 줄(그 칸이 붙인 서버 줄은 따로 없음) · 지문 = 바뀌면 달라지고 되돌리면 같음
{
  const d26 = path.join(tmp, 'k26'), c26 = createCapabilities({ dataDir: d26, home: path.join(tmp, 'k26home') }); c26.ensure();
  const rule = claudeMcpRule('claude.ai Gmail (2)'), f0 = c26.fingerprint('claude');
  c26.setServerOff(rule, true); const f1 = c26.fingerprint('claude'), deny1 = JSON.parse(capsArgs(c26.forSession({ convId: 'c' }), { appTools: true, port: 4399 }).args.find((x, i, l) => l[i - 1] === '--settings')).permissions.deny;
  const inv = { plugins: [], skills: [], connectors: [{ name: 'Gmail (2)', service: 'Gmail', status: 'auth', server: 'claude.ai Gmail (2)' }, { name: 'NoSrv', service: 'NoSrv', status: 'ok' }], mcp: [{ name: 'claude-in-chrome', server: 'claude-in-chrome', status: 'ok', origin: 'user', tools: [{ name: 't', description: '' }] }, { name: 'mine', server: 'mine', status: 'ok', origin: 'user' }] };
  const E = (opts) => ({ id: 'claude', label: 'Claude', installed: true, account: { label: 'claude.ai', url: 'https://a' }, caps: { mcp: true, skills: true }, inv, options: [{ key: 'chrome', label: 'Claude in Chrome', server: 'claude-in-chrome' }], opts, rule: claudeMcpRule });
  const none = { plugins: [], mcp: [], skills: [] }, by = (m, k) => m.items.find((x) => x.key === k);
  const on = mergeInUse({ acora: none, engines: [E({ chrome: true })], off: c26.serverOff }), off = mergeInUse({ acora: none, engines: [E({})], off: c26.serverOff });
  c26.setServerOff(rule, false); const f2 = c26.fingerprint('claude'); c26.touch(); const f3 = c26.fingerprint('claude');
  let bad = ''; try { c26.setServerOff('mcp__acora', true); } catch (e) { bad = e.message; } let bad2 = ''; try { c26.setServerOff('Bash(*)', true); } catch (e) { bad2 = e.message; }
  log('K26 능력 묶음: 커넥터 끄기 = rules.json deny 한 줄 → --settings deny · 목록 꺼짐 + 스위치 · 서버 이름 모르는 줄 = 스위치 없음 · 켜기 칸 줄 하나(서버 상태 같이, 서버 줄 따로 없음) · 지문 바뀜·되돌리면 같음·엔진 쪽 바꿈(touch) = 달라짐 · 앱 도구·딴 규칙 거절',
    rule === 'mcp__claude_ai_Gmail_2' && mcpRuleHit(rule, 'mcp__claude_ai_Gmail_2__list_labels') /* 점검 G2: 실제 도구 이름과 맞아야 꺼짐 */ && f0 !== f1 && f2 === f0 && f3 !== f0 && deny1.includes(rule) && same(JSON.parse(fs.readFileSync(path.join(c26.dir, 'rules.json'), 'utf8')).deny, [])
    && by(on, 'conn:claude:gmail (2)').on === false && same(by(on, 'conn:claude:gmail (2)').toggle, [{ target: 'claude', kind: 'connector', id: 'claude.ai Gmail (2)' }]) && by(on, 'conn:claude:nosrv').toggle === null && by(on, 'conn:claude:nosrv').on === true
    && by(on, 'opt:claude:chrome').on === true && by(on, 'opt:claude:chrome').status === 'ok' && by(on, 'opt:claude:chrome').tools.length === 1 && same(by(on, 'opt:claude:chrome').toggle, [{ target: 'claude', kind: 'option', id: 'chrome' }]) && !by(on, 'mcp:claude:claude-in-chrome')
    && by(off, 'opt:claude:chrome').on === false && by(off, 'opt:claude:chrome').status === null && on.items[0].key === 'opt:claude:chrome' && by(on, 'mcp:claude:mine').on === true && !!by(on, 'mcp:claude:mine').toggle
    && bad === 'INVALID_TARGET' && bad2 === 'INVALID_TARGET', JSON.stringify({ rule, f: [f0, f1, f2, f3], deny1: deny1.slice(-2), on: on.items.map((x) => [x.key, x.on, x.toggle]), bad, bad2 }));
}

fs.rmSync(tmp, { recursive: true, force: true });
const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
