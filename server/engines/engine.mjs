// 엔진 연결층 공통 약속 (docs/specs/storage-engine-v0.md 4절, P3). Acora(workspace·공통 AI)는 이 약속만 보고, 엔진별 글 형식은 번역기(server/engines/<id>/) 안에만
// 두 번째 엔진(Codex, P5)은 번역기 하나를 써서 register()하면 됨
//
// 번역기(adapter) = {
//   id, label
//   start(opts) → 세션 (아래). opts = {
//     convId, cwd, system(시스템 지시 전체 글), model?, effort?, engineOpts?(이 엔진 켜기 칸 값 {key: true}, 위 options), mode(Acora 권한 모드: MODES 또는 'claude' = 엔진 자체 기본 따름),
//     resume(이 엔진이 전에 준 세션 상태 state, 없으면 null = 새 세션. resume.at = 그 세션의 이 답 글(turn_end ref) 뒤를 잘라 이어 감 = C4 갈래, 못 하는 엔진은 무시하고 새 세션 · Codex = 무시: ref를 안 내서 workspace가 at을 주지 않고 새 스레드 + 기록 넘기기), suggest?(턴 뒤 다음 말 추천을 켬, C5), addDirs[](읽기 허용 폴더), appTools(앱 도구 MCP 처리기 msg→답, 없으면 null),
//     caps(규칙·MCP·스킬·훅 = server/capabilities.mjs forSession() 묶음, 엔진 중립. 번역기가 1겹 = 엔진 자체 설정으로 번역)
//     memoryDir?(agent 메모리 폴더: capabilities().memory 엔진의 agent 대화에만. 없으면 엔진 자체 메모리를 끔, v18)
//   }
//   models() → Promise<[{ id, label, desc, efforts[] }]>  엔진이 알려 주는 목록 (고정 목록 아님, 못 받으면 마지막으로 받은 목록)
//   info(fresh) → Promise<{ models:[{value,name,desc,efforts}], commands:[{name,desc}], usage:{session,weekly}|null, plan, defaults:{mode,model,effort} }>  입력칸 아래 줄 (GET /api/engines/<id>/info)
//   fastModel  공통 AI 기본 모델 (앱 AI 설정에서 모델을 고르지 않았을 때, 예 Claude 'haiku')
//   installed() → bool (실행 파일 있음) · status() → Promise<{ installed, signedIn?, plan? }>
//   capabilities() → { rules: 1겹으로 번역되는 규칙 종류[], ask: 묻는 통로 있음, hooks: 훅 통로, mcp, skills, live: 도는 세션에서 바로 바꾸는 것[],
//                      parallelSubagents: 한 턴 안에서 하위 agent로 여러 단계를 동시에 돌림 (true면 workspace가 병렬 묶음을 한 턴에 보냄, 아니면 단계를 하나씩 차례로),
//                      side: 세션에 곁 질문(session.side, Claude /btw)이 있음 → 채팅 옆 패널 btw 탭
//                      memory: agent 메모리 폴더를 엔진이 직접 다룸 (넣는 양·쓰기·정리 = 엔진. Claude = autoMemoryDirectory, v18). 아니면 agent 메모리 없음 }
//   phrases?  지시문 속 엔진 낱말 (아래 PHRASES 칸 중 이 엔진 도구 이름으로 바꿀 것만. 없는 칸 = 뜻으로 쓴 기본 글)
//   complete({ model, system, prompt, schema?, effort?, timeoutMs }) → 공통 AI 한 번 호출 (제목·요약·Workflows 도우미). { ok, output, model, cost_usd, usage, error, … }
//   color { text, dot }  이 엔진의 시그니처 색 (v19 E): 모델 칩 글자 색 text · 모델 메뉴 점 색 dot. 화면(입력칸 칩·노드 칩·단계 카드·Sub Agent 줄)은 GET /api/engines가 준 이 값만 씀
//   historyMax  넘겨받는 기록이 첫 입력에 들어가는 글자 수 상한 (v19 E 기록 넘기기: 그 엔진 맥락 한도 안에 드는 최근 기록. 넘는 앞쪽은 기록 파일에만)
//   short?  화면 라벨에 쓰는 짧은 이름 (예 'Claude'. 없으면 label) · account? { label, url }  계정 소유 항목을 관리하는 곳 (바깥 브라우저로 엶)
//   mcpManage? { url, title }  이 엔진의 MCP 서버(내 MCP·플러그인이 준 것)를 관리하는 법 안내 (엔진 앱에 화면이 없으면 문서. Plugins 커넥터 줄의 [<엔진>에서 관리], title = 툴팁)
//   inventory?({ fresh }) → Promise<{ plugins, mcp, skills, connectors, checkedAt, checking }>  이 엔진에 지금 있는 것 (Plugins '사용 중', server/pluginlist.mjs가 합침). 사본 없음: 부를 때마다 엔진에서 읽음
//     plugins:[{ id('이름@마켓'), name, version, description, source:'user'|'synced'(계정 소유)|'builtin'(엔진에 든 것), enabled, mcp:[{name, url?|command?}], skills:[이름], only:{commands, hooks, agents}(그 엔진 전용, 개수) }]
//     mcp:[{ name, url?|command?, status, error?, enabled?(엔진 설정에서 꺼 둔 내 MCP = false), origin:'user'|'plugin:<id>', server?, tools? }] · skills:[{ name, description, path, origin:'personal'|'plugin:<id>'|'synced' }] · connectors:[{ name, service, status, error?, server?, tools? }] (계정 커넥터)
//     server = 엔진이 쓰는 서버 이름 그대로 (= mcp_status 이벤트의 name). 엔진의 MCP 상태에서 온 줄에만 · tools = [{name, description}] 그 서버의 도구 (엔진이 알려 준 것만)
//     status = 'ok'|'auth'(로그인 필요)|'failed'|'unconfigured'|'pending'|'unknown'. 연결 상태·도구는 느려서 엔진마다 '마지막 결과 파일' 하나 (12-02 C3): checkedAt(ISO|null) · checking(지금 새로 확인 중, fresh = 바로 다시)
//   noteMcpStatus?(servers)  대화 세션의 mcp_status를 그 '마지막 결과 파일'에 덮어씀 (아래 noteMcpStatus(id, servers)가 부름)
//   mcpRule?(server) → 'mcp__…'  서버 이름(inventory server) → 그 서버 통째 권한 규칙 이름 (커넥터 끄기 = 이 규칙을 rules.json deny에, v19 U2. 없으면 'mcp__<서버>')
//   options?  [{ key, label, server? }]  엔진 켜기 칸 (12-02 R9, 엔진에 있는 기능만. 예 Claude chrome = Claude in Chrome). 값 = 앱 설정 state.json engineOpts[id] → start(opts.engineOpts)
//             번역기가 엔진 인자로 바꿈. 같은 엔진을 띄우는 다른 프로세스(MCP 상태 조회 등)도 같은 인자 만들기를 씀
//   setEnabled?(kind, id, on) → Promise  켜고 끄기를 엔진 자체 설정에 적음 (엔진 명령. kind 'plugin'). 계정 소유는 거절 (ACCOUNT_OWNED)
//   catalog?({ fresh }) → Promise<{ items, at, refreshing }>  이 엔진의 마켓에서 추가할 수 있는 플러그인 (Plugins '둘러보기'). 마지막으로 받은 것을 바로 주고 낡았으면 뒤에서 새로
//     items:[{ id('이름@마켓'), name, description, market, official(엔진 공식 마켓), installs(순서용), version, rev(새 판 비교: 버전 또는 커밋), source(GitHub 주소 글 | null = Acora에 못 넣음), link }]
//   route?(req, res, url, helpers) → 이 엔진 전용 HTTP (훅 끝점·입력칸 정보) · setup?(ctx) 서버 시작 때 한 번
//   callTool?({ agentOpts, server, tool, input, denied }) → Promise<{ payload } | { isError: true, code, payload(오류 글) }>  모델 없이 커넥터 도구 하나를 바로 부름 (v15 3단계: 아티팩트가 그 agent의 커넥터 부르기. stopTask와 같은 '되는 엔진만' 칸)
//     agentOpts = 그 agent 세션과 같은 것 { agentId, cwd, engineOpts, caps(forSession) } → 같은 커넥터·MCP를 봄 · server = 커넥터 표시 이름 (inventory connectors[].name, 엔진 서버 이름은 번역기가 그 표에서 읽음)
//     server = 'host:<이름>'이면 이 기기의 MCP 서버 그 이름 (12-07) · denied(엔진 도구 이름 mcp__서버__도구) → true면 부르지 않고 not_granted (사용자의 금지 규칙·훅, 부르는 쪽이 판정 · 12-07)
//     code = server_not_connected · tool_error · timeout · not_granted. 권한은 부르는 쪽(선언·허용, server/agents/projects.mjs)이 먼저 봄. 이 칸이 없는 엔진 = 페이지의 claude.use('mcp')가 null
//   quit?()  앱을 끌 때: 세션 밖에서 띄워 둔 엔진 프로세스를 닫음
// }
//
// 세션 = {
//   state: 저장할 세션 상태 (엔진마다 다름, Acora는 engines\<id>\sessions.json에 그대로 둠. 바꿀 때는 새 객체로 + session_start) · resumed: 이어 가기인지 · skillsRoot: 이 세션이 쓰는 스킬 묶음 폴더 (지우지 않게)
//   alive · exited(Promise) · on(event, fn)
//   send(text, id)  한 턴 보내기 (id = 이 턴 열쇠, turn_start로 돌아옴)
//   respond(requestId, decision)  question·permission_request 답 (공통 모양, 엔진 형식은 번역기가 만듦)
//     decision = { behavior:'allow', answers?(질문 답), remember?(받은 suggestion.opaque = 다시 묻지 않음) } | { behavior:'deny', message }
//   interrupt() · close() (입력을 닫고 5초 뒤 끝냄) · kill()
//   setModel(m) · setEffort(e) · setMode(mode) → 도는 세션에 바로 반영했으면 true (false = 다음 세션부터, 쉴 때 다시 띄움)
//   stopTask?(id) → Promise<boolean>  뒤 작업 하나 멈춤 (v14, background 목록을 내는 엔진만). 멈출 수 있는지는 엔진이 정함 (오류 답·세션 끝 = false). true = 요청을 받음일 뿐: 진짜 Claude는 모르는 id에도 성공 답 (12-05 확인). 바뀐 목록은 다음 background 이벤트로
//   side?(question, history) → Promise<{text, synthetic} | {error}>  엔진 자체 곁 질문 (Claude Code /btw, 12-01 G5): 메인 턴과 따로, 대화 기록에 안 남고 도구 없음
//     history = 앞 곁 질문 [{question, response}] (엔진은 기억하지 않음, 부르는 쪽이 줌) · 그런 기능이 없는 엔진은 이 칸 없음 + capabilities().side = false
// }
//
// 이벤트 (EVENTS, agent_* 밖은 모두 최상위 대화만. 하위 agent 안의 것은 번역기가 거름)
//   session_start {state}         세션 상태가 새로 생기거나 바뀜 (state = 이어 가기용, Acora가 저장. 바뀔 때만 냄)
//   turn_start {id}               보낸 턴을 엔진이 처리하기 시작함 (여기부터 쌓인 글·도구가 이 턴 답)
//   message_start {}              새 답 글이 시작됨 (부분 답 비움)
//   text {delta} | text {text}    부분 답 조각 / 끝난 답 글 하나
//   tool_use {id, name, input, background, mcp?}   도구 호출 (이름 = 공통 도구 이름, server/engines/tools.mjs). mcp = 외부 도구(MCP)의 정체 {server, tool} (tools.mjs mcpIdentity, 화면은 이름 글을 풀지 않고 이것만 읽음)
//   tool_result {id, isError, text} 도구 결과 (tool_use id와 짝. text = 결과 글, 자르기는 workspace 단계 한 곳 v10 E)
//   todo {todos:[{content, status, activeForm?}]}   엔진 내장 할 일 목록 (앱 도구 todo_set과 같은 bar). 내장을 끄고 앱 도구만 쓰는 엔진(Claude)은 안 냄
//   question {requestId, tool, questions:[{question, header, multiSelect, options:[{label, description}]}]}  엔진 내장 질문 요청 (번역기가 이 공통 모양으로 바꿈 = 앱 도구 ask_user와 같은 카드, 예: Codex requestUserInput).
//                                 respond로 답 {behavior:'allow', answers:{질문: 글}}. Claude는 내장을 끄고 ask_user만 (안 냄)
//   permission_request {requestId, tool, input, suggestion, mcp?}  2겹: 엔진이 묻는 승인 (규칙·모드가 못 정한 것). respond로 답. mcp = tool_use와 같음
//                                 suggestion = 엔진의 '다시 묻지 않음' 제안 {label(화면 한 줄), opaque(엔진 것, Acora는 열지 않음)} | null
//   request_cancel {requestId}    엔진이 앞 요청을 거둠
//   turn_end {ok, error, ms, cost, foreign, ref?}   턴 끝. foreign = 보낸 턴이 아닌 것(백그라운드 작업 알림 등)의 끝 · ref = 이 턴 마지막 답 글의 엔진 id (C4 갈래: 여기서 잘라 이어 갈 자리 = start resume.at. 못 하는 엔진은 안 냄)
//   suggestion {text}             턴 뒤 다음 말 추천 (C5, start suggest. Claude --prompt-suggestions) → 입력칸 흐린 글. 그런 기능이 없는 엔진은 안 냄
//   limit {resetsAt}             지금 턴이 엔진 사용량 한도로 거절됨 (v5 S3, 그 턴의 turn_end 앞). resetsAt = 엔진이 알려 준 풀리는 시각(ISO) | null(모름 → 자동 이어가기 없음)
//                                 Claude = rate_limit_event status 'rejected' · Codex = 오류 codexErrorInfo 'usageLimitExceeded'. 한도를 알 길이 없는 엔진은 안 냄
//   usage {costUsd?, usage?, limits?}         사용량. limits = 한 칸 {window:'session'|'weekly', percent, resetsAt(ISO), status?, type?(엔진 낱말)} 또는 둘 {session?, weekly?: {percent, resetsAt}} → workspace가 noteUsage로 '마지막 사용량'에 (12-02 R2). 턴 비용은 turn_end.cost로 글에 저장
//   error {message}               엔진 쪽 오류 한 줄 (예: 실행 파일을 못 띄움). workspace는 서버 로그에
//   mcp_status {servers:[{name, status, tools:[{name, description}]}]}  엔진이 알려 준 MCP 서버별 도구 (12-01 A). 턴이 끝날 때 번역기가 엔진에 물음 (모델 호출 없음)
//                                 name = 엔진의 서버 이름 그대로 (inventory 줄의 server) · status = inventory와 같은 낱말. 못 받으면 안 냄 (화면 오류 없음). 그런 통로가 없는 엔진도 안 냄
//   background {tasks:[{id, type, description}]}  뒤에서 도는 작업 전체 (엔진이 알려 준 지금 목록, 빈 목록 = 없음. 12-04). 턴이 끝나도 이 목록이 비기 전에는 세션을 끝내지 않음. 그런 통로가 없는 엔진은 안 냄
//   exit {code, stderr, started}  세션 프로세스 끝 (started = session_start를 받았나)
//   하위 agent (12-01 E, 채팅 옆 패널 Sub Agent): 엔진 stream이 주는 것만 (엔진이 남기는 파일은 읽지 않음). 상태 낱말 = running·done·failed·stopped
//   agent_start {id, toolUseId, type, description, prompt, background}  하위 agent 시작 (id = 엔진의 작업·스레드 id, type = 하위 agent 종류, 없으면 '')
//   agent_update {id, status?, usage?:{tokens, tools, ms}, lastTool?}  진행·상태 바뀜
//   agent_end {id, status, summary, usage?}  끝 (summary = 엔진이 준 끝 요약)
//   agent_message {id, role:'assistant'|'user', blocks:[{type:'text', text} | {type:'tool', name, input(무엇 한 줄)} | {type:'result', text, isError}]}  하위 agent 대화 한 덩이 (완성 메시지 단위, server/engines/tools.mjs agentText·agentTool·agentResult)
import { t } from '../../shared/i18n/index.mjs';
import { EFFORTS, isEffort, MODEL_RE } from '../../shared/plan.mjs';
export const EVENTS = ['session_start', 'turn_start', 'message_start', 'text', 'tool_use', 'tool_result', 'todo', 'question', 'permission_request', 'request_cancel', 'turn_end', 'limit', 'usage', 'error', 'exit', 'mcp_status', 'background', 'agent_start', 'agent_update', 'agent_end', 'agent_message', 'suggestion'];

// 대화 세션이 알려 준 MCP 상태 (mcp_status) → 그 엔진의 '마지막 결과 파일' (번역기 noteMcpStatus = inventory와 같은 파일, 12-02 C3). Plugins 커넥터 줄 상태·도구 칸이 읽음
export const noteMcpStatus = (id, servers) => { reg.get(id)?.noteMcpStatus(Array.isArray(servers) ? servers : []); };

// 엔진별 '마지막 사용량' 하나 (12-02 R2): {session?, weekly?: {percent, resetsAt}, limits?: [{kind, model, percent, resetsAt}], at(ISO = 마지막으로 값을 받은 때)}
//   쓰는 곳 둘: 번역기 info의 사용량 조회 (Claude get_usage) · 대화 세션 usage 이벤트의 limits (Claude rate_limit_event). 읽는 곳 = info 응답 usage (입력칸 사용량 창)
//   바뀌면 onUsage 구독자에게 (server.mjs → SSE ENGINE_USAGE {engine, usage} → 화면이 그 자리 갱신)
const usageLast = new Map(), usageSubs = new Set();
const lim = (x) => (x && typeof x.percent === 'number' && Number.isFinite(x.percent) ? { percent: x.percent, resetsAt: typeof x.resetsAt === 'string' ? x.resetsAt : null } : null);
export const lastUsage = (id) => usageLast.get(id) || null;
export const onUsage = (fn) => { usageSubs.add(fn); return () => usageSubs.delete(fn); };
// patch = {session?, weekly?, limits?} (조회 결과 전체) 또는 limits {window, percent, resetsAt} (한 칸)
//   조회 결과의 limits = 엔진 한도 목록 [{kind, model, percent, resetsAt}] (엔진이 준 그대로, C2). 한 칸 값이 오면 목록의 같은 칸(모델 없는 session · weekly_all/weekly)도 그 값으로
const KIND_WIN = { session: 'session', weekly_all: 'weekly', weekly: 'weekly' };
export function noteUsage(id, patch) {
  if (!reg.has(id) || !patch || typeof patch !== 'object') return;
  const add = patch.window ? { [patch.window]: lim(patch) } : { session: lim(patch.session), weekly: lim(patch.weekly) };
  const keep = Object.fromEntries(Object.entries(add).filter(([k, v]) => (k === 'session' || k === 'weekly') && v));
  const list = !patch.window && Array.isArray(patch.limits) ? patch.limits.filter(lim).map((x) => ({ kind: String(x.kind || ''), model: String(x.model || ''), ...lim(x) })) : null;
  if (!Object.keys(keep).length && !list?.length) return;
  const old = usageLast.get(id) || {};
  const limits = list || old.limits?.map((x) => { const w = !x.model && keep[KIND_WIN[x.kind]]; return w ? { ...x, ...w } : x; });
  const v = { ...old, ...keep, ...(limits ? { limits } : {}), at: new Date().toISOString() };
  usageLast.set(id, v);
  for (const fn of usageSubs) { try { fn(id, v); } catch { /* 구독자 오류는 무시 */ } }
}
// 엔진 켜기 칸 값 검사 (12-02 R9): {<등록된 엔진 id>: {<그 엔진 options의 key>: bool}} → 고친 값 | null (모르는 엔진·칸·값 = 거절)
export function cleanEngineOpts(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [id, o] of Object.entries(v)) {
    const keys = (reg.get(id)?.options || []).map((x) => x.key);
    if (!keys.length || !o || typeof o !== 'object' || Array.isArray(o)) return null;
    for (const [k, b] of Object.entries(o)) { if (!keys.includes(k) || typeof b !== 'boolean') return null; (out[id] ||= {})[k] = b; }
  }
  return out;
}

// Acora 권한 모드 (11-26, Claude 앱과 같은 4개). 'claude' = 엔진 자체 기본 설정을 따름 (모드를 넘기지 않음). 그 밖의 값 = manual
//   값 이름 'claude'는 저장된 설정과 맞추려고 그대로 둠 (뜻 = '엔진 기본'). P4 고르는 화면 때 이름 바꾸기 (옮기기 장치와 함께)
// env AGENT_PERMISSION_MODE가 있으면 그것 우선 (시험용)
export const MODES = ['auto', 'manual', 'acceptEdits', 'plan'];
export const resolveMode = (mode) => process.env.AGENT_PERMISSION_MODE || (mode === 'claude' ? null : MODES.includes(mode) ? mode : 'manual');

// 지시문 속 엔진 낱말 (Z2b): 공통 지시문(workspace·apptools)은 도구 이름을 직접 쓰지 않고 이 칸을 씀. 기본 = 뜻으로 쓴 글, 번역기가 자기 도구 이름으로 바꿈 (adapter.phrases)
//   self = 엔진을 부르는 이름 · webTools = 웹 검색·읽기 · cmdNote = 명령 도구 설명 쓰는 법 한 줄 (그런 칸이 없는 엔진은 '') · builtins = 내장 질문·할 일 대신 앱 도구를 쓰라는 문장
//   subagent = 하위 agent · background = 백그라운드 실행 · readFile = 파일 읽기
export const PHRASES = Object.freeze({ self: 'AI', webTools: '웹 검색·웹 페이지 읽기', cmdNote: '', builtins: '엔진에 든 질문·할 일 도구 대신 이 둘을 쓴다.', subagent: '하위 agent', background: '백그라운드', readFile: '파일을 직접 읽음' });
export const phrasesOf = (engine) => ({ ...PHRASES, ...(engine?.phrases || {}) });

// ---------- 등록 ----------
export const DEFAULT_ENGINE = 'claude'; // 엔진이 안 적힌 옛 데이터의 엔진 (P3 전 대화 = 모두 claude)
const reg = new Map();
// Plugins 약속(inventory·setEnabled·catalog)을 안 쓴 엔진 = 그 엔진에서 온 항목 없음 · 켜고 끌 것 없음. 규칙은 여기 한 곳 (부르는 쪽은 있는지 묻지 않음)
const NO_PLUGINS = {
  inventory: async () => ({ plugins: [], mcp: [], skills: [], connectors: [], checkedAt: null, checking: false }),
  catalog: async () => ({ items: [], at: null, refreshing: false }),
  setEnabled: async () => { throw Object.assign(new Error('INVALID_TARGET'), { statusCode: 400, reason: t('engine.err.nothingToToggle') }); },
  noteMcpStatus: () => {},
};
export const register = (adapter) => { for (const k of Object.keys(NO_PLUGINS)) adapter[k] ??= NO_PLUGINS[k]; reg.set(adapter.id, adapter); return adapter; };
export const engines = () => [...reg.values()];
export function getEngine(id = DEFAULT_ENGINE) {
  const e = reg.get(id || DEFAULT_ENGINE); if (!e) throw Object.assign(new Error(`모르는 엔진: ${id}`), { statusCode: 400, code: 'UNKNOWN_ENGINE' });
  return e;
}
// 준비됨 (v19 B1) = 설치 + 로그인 또는 API 키. 원본 = 바탕화면 앱의 엔진 줄 결과 (desktop/engines/index.cjs statusOf). main이 확인할 때마다 넘김: 시작 때 환경 ACORA_ENGINE_READY, 그 뒤 IPC 'acora:engine-ready' (server.mjs)
//   서버는 받기만 함 (스스로 판정 안 함: 서버 status()는 API 키를 모름 → 요금제·사용량에만). 받은 적 없음(브라우저·개발) = 아무도 '준비됨' 아님 → 첫 후보
let ready = (() => { try { return JSON.parse(process.env.ACORA_ENGINE_READY || 'null'); } catch { return null; } })();
export const setReady = (m) => { ready = m && typeof m === 'object' ? m : null; };
// 엔진 순서 (state.json aiOrder [{engine, model?, effort?}], 설정 'AI 엔진'의 줄 순서): 등록된 엔진 전체. 저장된 줄(등록된 것·겹치지 않게) + 빠진 엔진은 등록 순서로 뒤에
export const fullOrder = (list) => {
  const out = [];
  for (const x of [...(Array.isArray(list) ? list : []), ...engines().map((e) => ({ engine: e.id }))]) if (x && reg.has(x.engine) && !out.some((y) => y.engine === x.engine)) out.push(x);
  return out;
};
export const orderRow = (list, engine) => (Array.isArray(list) ? list : []).find((x) => x?.engine === engine) || null; // 그 엔진 줄의 모델·생각 깊이 (aiOpts의 앱 기본값 칸)
// 고르기 (v19 B1, 대화를 만들 때·앱 AI) 규칙 하나: 후보 = [agent 엔진(agent.ai.engine), ...순서(aiOrder)] → 위에서부터 '준비됨' 첫 엔진 → 없으면 첫 후보 (보낼 때 한 줄 오류)
//   등록 안 된 이름은 후보가 아님. 엔진이 안 적힌 옛 대화는 convEngine = DEFAULT_ENGINE 그대로
// agent 기본 엔진 = agent.ai의 맨 위 줄 (옛 한 줄이면 그 줄)
export const agentEngine = (ai) => (Array.isArray(ai) ? ai[0] : ai)?.engine;
export const pickEngine = (agentEngine, order) => {
  const c = [...new Set([agentEngine, ...fullOrder(order).map((x) => x.engine)].filter((x) => typeof x === 'string' && reg.has(x)))];
  return c.find((id) => ready?.[id] === true) || c[0] || DEFAULT_ENGINE;
};
// 모델·생각 깊이 고르는 순서 (4-3, P4): 대화 → agent 기본값(agent.ai) → 앱 기본값(state.json aiOrder의 그 엔진 줄, orderRow) → 엔진 자체 기본(undefined)
//   agent·앱 기본값 {engine, model?, effort?}은 그 엔진 것일 때만 씀 (다른 엔진의 모델 이름을 넘기지 않음)
//   layer는 한 줄 또는 줄 목록 (agent.ai = 옛 한 줄 {engine…} 또는 엔진 순서 목록 [{engine…}…], S4 C10) → 펴서 그 엔진 줄만
export const aiOpts = (engine, conv, ...layers) => {
  const fit = layers.flat().filter((l) => l && l.engine === engine);
  return { model: conv?.model || fit.find((l) => l.model)?.model || undefined, effort: conv?.effort || fit.find((l) => l.effort)?.effort || undefined };
};
// 모델 이름·생각 깊이 형식 = shared/plan.mjs 한 곳 (workflow 노드 칸과 같은 검사, v19 E)
export { EFFORTS, isEffort, MODEL_RE };
// 모델 → 엔진 (v19 E, workflow 노드 칸 model): 엔진은 모델에서 정해짐 = 그 모델이 목록에 있는 엔진 (목록 원본 = 엔진이 주는 models(), 순서 = 등록 순서). 어느 목록에도 없으면 null (보낼 때 한 줄 오류)
export const engineOfModel = async (model) => {
  for (const e of engines()) { try { if ((await e.models()).some((m) => m.id === model)) return e.id; } catch { /* 목록을 못 받은 엔진은 건너뜀 */ } }
  return null;
};
export const isEngine = (id) => typeof id === 'string' && reg.has(id);
// 대화의 엔진 = conv.engine (입력칸 모델 메뉴에서 고름, 첫 말 뒤에도 바꿀 수 있음 v19 E. 옛 대화 = 기본). 모르는 이름이면 다른 엔진으로 바꾸지 않고 오류 (UNKNOWN_ENGINE)
export const convEngine = (conv) => getEngine(conv?.engine || DEFAULT_ENGINE).id;
