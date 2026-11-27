// 시험 전체 실행: node tests/run.mjs [engine] [api] [ui] [이름...]   (아무것도 안 주면 전부)
// 규칙: 남은 메모리 1500MB 초과일 때만 서버·Edge 시작, 시험 중 900MB 미만이면 즉시 중단
//       서버 1개 + Edge 1개(CDP 9338)씩, 포트 4315, 데이터는 임시 폴더. 협업툴 실서버(4200)·그 data/ 금지
//       두 줄 동시 실행: TEST_PORT·TEST_CDP로 포트를 바꿈 (예: TEST_PORT=4317 TEST_CDP=9340). 시험 파일마다 새 임시 폴더
//       화면 시험은 이 폴더의 dist/를 씀 (먼저 npx vite build)
import { startFakeSupabase } from './fake-supabase.mjs';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.TEST_PORT || 4315), CDP = +(process.env.TEST_CDP || 9338), BASE = `http://localhost:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const ENGINE = ['blocks_engine', 'workflow_engine', 'app_kit', 'genui_engine']; // genui_engine = 생성형 UI 읽기·지시문·사진 경로 (서버 없음) // app_kit = 앱 개발자 키트 검사기 (서버 없음)
const API = ['project_flow', 'grid_api', 'blocks_api', 'workflow_api', 'wfchat_api', 'agent_avatar_api', 'pins_api', 'wf_catalog_api']; // 각자 4315에 서버를 띄우고 끔
API.push('artifact_lib_api'); // 아티팩트 재료 (/lib/·artifact_guide·저장 단계 기본 화면)
API.push('artifact_check_api'); // artifact_check 서버 쪽 (가짜 IPC, 서버·Electron 없음)
API.push('perm_api'); // 권한 모드 + Workflow AI 단계 승인 (가짜 claude tests/fake-claude.mjs)
API.push('question_api'); // 만들기 전 질문 카드 (AskUserQuestion) — 가짜 claude
API.push('artifact_data_api'); // 아티팩트 데이터 칸 Acora.data ([라])
API.push('panel_conv_api'); // 패널 대화 = agent 대화 · 패널 맥락 (가짜 claude, [가])
API.push('queue_api'); // 대화 대기열·멈춤·진행 한 줄 (가짜 claude, [마])
API.push('plan_api'); // 계획 저장·단계 차례 실행·중단·대기열 (가짜 claude, 프롬프팅 시각화 C1)
API.push('brief_api'); // AI 대화 제목·글별 요약·backfill (가짜 claude)
API.push('app_api'); // 앱 실행: 목록·앱 파일 CSP·경로·통로 권한·저장 상한·대화 주인·X-Acora-App 거절·하루 한도·외부 앱 자동 모드 예외 (가짜 claude, 앱 규격 L3)
API.push('app_manage_api'); // 앱 관리·설치: 사람 전용 경계·zip·내 폴더 설치 검사·게시자 신뢰·권한 바로 반영·민감 권한 동의·버전 고정·삭제·활동 기록 (앱 규격 L4·L5)
API.push('proposal_api'); // 설정 제안 (11-27 보안 규칙 1·2): 지침·Automation 바꾸기 = 제안 → 사람 [적용]·[거절], 자동 허용 목록
API.push('plugins_api'); // 플러그인 화면 서버: 가짜 Claude Code CLI로 목록 해석·켜기·설치·마켓·MCP 입력 검사·사람/바탕화면 경계·대기열
const UI = ['project_ui', 'agent_ui', 'grid_board', 'blocks_ui', 'blocks_import_ui', 'workflow_ui', 'chat_html_ui']; // 아래에서 띄운 서버 1개 + Edge 1개를 함께 씀
UI.push('wf_card_ui'); // 채팅 Workflow 카드 펼침 ([바])
UI.push('widget_ui'); // 채팅 위젯 (D, 2차)
UI.push('artifact_view_ui'); // 아티팩트 보기 화면 (F, 2차)
UI.push('perm_ui'); // 승인 메시지·권한 모드·Workflow 승인 띠
UI.push('question_ui'); // 질문 카드 화면
UI.push('shell_nav_ui'); // 탭 탐색(뒤로/앞으로)·마지막 탭 닫기·채팅 입력칸 높이
UI.push('plan_ui'); // 계획 그리드·단계 bar·단계 카드 (프롬프팅 시각화 C1)
UI.push('plan_input_ui'); // 계획 노드 입력칸(가운데 커서·한글 조합) · 캔버스 조작(휠·네모 고르기·오른쪽 메뉴)
UI.push('plan_bar_ui'); // 프롬프트 bar: 글+계획 n/N·목록·갈래 아님 줄·올리면 팝오버·휠 한 줄·가져오기 (11-24)
UI.push('app_shell_ui'); // 앱 전환 드롭다운, Agent 유지, 가짜 앱 전환, 마지막 앱 복원, App 관리 (L2)
UI.push('app_security_ui'); // 앱 격리: 악성 앱(서버 API·다른 출처·window.top·새 창·사칭·허락 안 한 함수) 차단 + hello 왕복 + 승인 카드는 호스트가 (앱 규격 L3)
UI.push('app_manage_ui'); // App 관리 화면: 목록·zip 설치(게시자 신뢰·권한 동의)·상세 스위치·민감 권한 창(앱 위)·끄기·삭제 (앱 규격 L4·L5)
UI.push('app_chat_ui'); // 채팅 앱 v1: agent 목록·보내기 말풍선·한글 조합 Enter·새 대화·대화 바꾸기·기억 (앱 규격 L7)
UI.push('sidebar_new_ui'); // 사이드바 New 메뉴(대화·agent)·App·Plugins 줄·위 줄 + 없음
UI.push('plugins_ui');
UI.push('genui_ui'); // 생성형 UI: 마크다운 속 사진 · ```ui 묶음·조각(A2UI) · 테마 토큰 · 결과물 자리 표시 · 시각화 정도·사진 포함 설정 // 플러그인 화면: CLI 없음 한 줄 오류 · 목록·거르기·켜기·마켓 추가 확인 창·설치·제거 (창 안 fetch 가짜)
UI.push('bots_ui'); // Bots 화면 (그록봇식)
UI.push('composer_ui'); // 입력칸 (11-27): workflow↔키보드 · + · Mode · 모델 · 생각 깊이 · 사용량 · / 명령 · 첨부
UI.push('wf_ui'); // Workflows 화면 · 바로 써보기 (11-27 F·G)
const UI_SECRET = 'ui-test-' + Math.random().toString(36).slice(2); // 화면 비밀값 (바탕화면 앱 흉내). 화면 시험은 localStorage 'acora.uiSecret'로 씀
const args = process.argv.slice(2);
const pick = (group, name) => !args.length || args.includes(group) || args.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freeMB = () => +execFileSync('powershell', ['-NoProfile', '-Command', '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)']).toString().trim();
const children = new Set();
const killAll = () => { for (const c of children) try { execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} children.clear(); };
const guard = setInterval(() => { const m = freeMB(); if (m < 900) { console.error(`남은 메모리 ${m}MB < 900MB → 중단`); killAll(); process.exit(2); } }, 5000);
guard.unref();
const needMem = () => { const m = freeMB(); if (m <= 1500) { console.error(`남은 메모리 ${m}MB ≤ 1500MB → 시작 안 함`); process.exit(2); } return m; };

function run(file, env = {}) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(ROOT, 'tests', file + '.mjs')], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(c); let out = '';
    c.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
    c.stderr.on('data', (d) => { out += d; process.stderr.write(d); });
    c.on('exit', (code) => {
      children.delete(c);
      const m = [...out.matchAll(/(\d+)\/(\d+)(?: 통과| (?:PASS|FAIL))/g)].pop();
      resolve({ file, code, pass: m ? +m[1] : 0, total: m ? +m[2] : 0 });
    });
  });
}

const results = [];
for (const f of ENGINE) if (pick('engine', f)) results.push(await run(f));
for (const f of API) if (pick('api', f)) { needMem(); results.push(await run(f, { PORT: String(PORT), TEST_PORT: String(PORT), TEST_DIR: fs.mkdtempSync(path.join(os.tmpdir(), `acora-${f}-`)) })); }

const ui = UI.filter((f) => pick('ui', f));
if (ui.length) {
  console.log('남은 메모리', needMem(), 'MB');
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist 없음: 먼저 npx vite build');
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-agent-ui-'));
  const STORE = path.join(DIR, 'store.json');
  fs.writeFileSync(STORE, JSON.stringify({ version: 1, people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }],
    canvases: [{ id: 'CV-free', name: '옛 자유 캔버스', nodes: [{ id: 'n1', kind: 'memo', x: 0, y: 0, data: { text: 'x' } }] }] })); // 옛 캔버스 숨김 시험용 1개
  // Community 서버 = 가짜 Supabase (wf_ui U10): 공개 workflow 1개
  const FK = await startFakeSupabase(PORT + 2);
  FK.seed({ id: 'kim.weekly-report', version: '1.0.0', title: '주간 보고서 쓰기', summary: '한 주 일을 보고서로', industries: ['marketing'], time_min: 2, time_max: 4, author_name: '김', reviewed: true, step_names: ['정리'],
    pack: { id: 'kim.weekly-report', version: '1.0.0', title: '주간 보고서 쓰기', industries: ['marketing'], time: { min: 2, max: 4 }, author: '김',
      plan: { nodes: [{ id: 'a', kind: 'step', name: '정리', items: [{ type: 'blank', label: '이번 주 메모', text: '' }, { type: 'query', text: '보고서로 정리' }] }], edges: [] } } });
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR,
    CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_UI_SECRET: UI_SECRET, ACORA_SUPABASE_URL: FK.url, ACORA_SUPABASE_ANON_KEY: FK.key, ACORA_RELEASES_REPO: '' } });
  children.add(srv); let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/canvases')).ok) break; } catch {} await sleep(250); }
  const edgeExe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
  const edge = spawn(edgeExe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(DIR, 'edge')}`, '--window-size=1500,950', '--no-first-run', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--renderer-process-limit=3', 'about:blank'], { stdio: 'ignore' });
  children.add(edge);
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${CDP}/json`)).ok) break; } catch {} await sleep(250); }
  try {
    for (const f of ui) results.push(await run(f, { BASE, CDP_PORT: String(CDP), TEST_PORT: String(PORT), TEST_CDP: String(CDP), STORE, DATA_DIR: DIR, UI_SECRET }));
  } finally {
    killAll(); await FK.close();
    if (results.some((r) => r.code) && srvLog) console.log('[srv]', srvLog.slice(-1500));
  }
}

console.log('\n=== 결과');
for (const r of results) console.log(`${r.code ? 'FAIL' : 'PASS'} ${r.file} ${r.pass}/${r.total}`);
process.exit(results.some((r) => r.code) ? 1 : 0);
