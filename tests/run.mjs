// 시험 전체 실행: node tests/run.mjs [engine] [api] [ui] [이름...]   (아무것도 안 주면 전부)
// 규칙: 남은 메모리 1500MB 초과일 때만 서버·Edge 시작, 시험 중 900MB 미만이면 즉시 중단
//       서버 1개 + Edge 1개(CDP 9338)씩, 포트 4315, 데이터는 임시 폴더. 협업툴 실서버(4200)·그 data/ 금지
//       두 줄 동시 실행: TEST_PORT·TEST_CDP로 포트를 바꿈 (예: TEST_PORT=4317 TEST_CDP=9340). 시험 파일마다 새 임시 폴더
//       화면 시험은 이 폴더의 dist/를 씀 (먼저 npx vite build)
//       사용자 자산 폴더(ACORA_HOME)도 시험마다 임시 폴더 (문서Acora를 건드리지 않게): 시험 파일 env + 화면 서버
//       엔진 바꿔 돌리기: ENGINES=codex node tests/run.mjs api → 가짜 codex만 설치된 상태 · ENGINES=claude,codex → 둘 다 설치 (tests/seed.mjs fakeEngineEnv, 기본 = 가짜 claude만)
//         엔진이 받은 것은 tests/engine-view.mjs로 읽음 (엔진마다 그 엔진의 번역으로). docs/specs/engine-neutral-build-v1.md R4
import { startFakeSupabase } from './fake-supabase.mjs';
import { packMap } from '../shared/wfpack.mjs';
import { seedStore, homeOf } from './seed.mjs';
import { reduceMotion } from './reduce-motion.mjs';
import { spawn, execFileSync } from 'node:child_process';
import osx from '../shared/os.cjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.TEST_PORT || 4315), CDP = +(process.env.TEST_CDP || 9338), BASE = `http://localhost:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
// 임시 뿌리 = 이 실행 하나의 임시 파일 전부: TEMP·TMP·TMPDIR를 여기로 → 시험·서버·Edge가 os.tmpdir()에 만드는 것이 모두 이 안
//   지우는 곳 = 종료 처리 한 곳 (정상 끝·메모리 중단·오류 모두 'exit'를 지남): 남은 프로세스 끄기 → 지우기. 못 지우면 경고 한 줄, 결과와 섞지 않음
//   Windows는 끈 프로세스(Edge 등)의 손잡이가 조금 늦게 풀려 EPERM → 10초까지 0.5초마다 다시 (rmSync maxRetries는 이 경우를 다시 시도하지 않음, 12-08 확인)
const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-run-'));
for (const k of ['TEMP', 'TMP', 'TMPDIR']) process.env[k] = TMP_ROOT;
process.on('exit', () => {
  killAll();
  for (const end = Date.now() + 10000; ;) {
    try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); break; } catch (e) {
      if (Date.now() > end) { console.error(`임시 폴더 못 지움 ${TMP_ROOT} (${e.code})`); break; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); // 'exit' 안은 동기만 → 잠깐 멈춤
    }
  }
});
console.log('임시 폴더', TMP_ROOT);
const ENGINE = ['telemetry_unit', 'store_engine', 'caps_engine', 'engine_contract', 'engine_claude', 'engine_codex', 'desktop_engines', 'desktop_platform', 'desktop_update', 'app_kit', 'addrs_engine', 'genui_engine', 'terms_check', 'parts_engine', 'plan_engine', 'plan_ops_engine', 'i18n_engine', 'wftr_engine', 'selector_check']; // selector_check = UI 시험이 화면 class로 요소를 찾지 않음 (D6, 서버 없음) // engine_contract = 엔진 연결층 공통 약속 (가짜 엔진으로 workspace 끝까지, P3) // engine_claude = Claude 번역기 골든 인자·이벤트 번역·세션·models (가짜 claude, P3) // engine_codex = Codex 번역기 골든 칸·모드 표·규칙 번역·이벤트·승인·보호 거절·세션·http MCP·workspace 끝까지 (가짜 codex, C1) // caps_engine = 플러그인·지침·도구 원본 capabilities (P2, 서버 없음) // terms_check = 용어 원본·AI가 보는 이름 (11-28 S1, 서버 없음) // genui_engine = 생성형 UI 읽기·지시문·사진 경로 (서버 없음) // app_kit = 앱 개발자 키트 검사기 (서버 없음) // desktop_platform = 운영체제 차이 원본 (Mac·Linux 분기를 Windows에서: 데이터 폴더·엔진 후보·설치 명령·셸 PATH·단축키 글자, M)
const API = ['project_flow', 'hook_api', 'agent_avatar_api', 'wf_catalog_api', 'wf_drafts_api']; // 각자 4315에 서버를 띄우고 끔 (보드·블록·옛 Automation·Pinned 시험은 11-28 archive/tests/)
API.push('artifact_lib_api'); // 아티팩트 재료 (/lib/·artifact_guide·저장 단계 기본 화면)
API.push('artifact_watch_api'); // 아티팩트 파일 직접 고치기·감시 (v9 S6)
API.push('artifact_csp_api'); // 아티팩트 CSP = Claude와 같은 접속 · 지침 원문 주제 (v9 A)
API.push('artifact_check_api'); // artifact_check 서버 쪽 (가짜 IPC, 서버·Electron 없음)
API.push('perm_api'); // 권한 모드 + Workflow AI 단계 승인 (가짜 claude tests/fake-claude.mjs)
API.push('question_api'); // 만들기 전 질문 카드 (앱 도구 ask_user, P3부터 내장 AskUserQuestion 꺼짐) — 가짜 claude
API.push('artifact_data_api'); // 아티팩트 데이터 칸 Acora.data ([라])
API.push('artifact_mcp_api'); // 아티팩트가 그 agent의 커넥터 부르기 (v15 3단계): 선언·허용·부르기·오류 코드·Codex = null·페이지 도우미 (가짜 claude mcp_call)
API.push('mcp_apps_api'); // MCP 앱 (T5b): 엔진 흐름 → 단계 app · ui:// 화면 · 앱 도구 = 승인 카드·규칙 · 앱 전용 도구만 · 사람·주인만 · 중계 페이지 머리 (가짜 claude MCPAPP: + tests/fixtures/mcp-app-server.mjs)
API.push('panel_conv_api'); // 패널 대화 = agent 대화 · 패널 맥락 (가짜 claude, [가])
API.push('queue_api'); // 대화 대기열·멈춤·진행 한 줄 (가짜 claude, [마])
API.push('telemetry_api'); // 익명 사용 통계: main이 넘기는 CFG로 띄운 서버 → 이벤트 5종·화면 오류 라우트·누출 없음 (가짜 받는 서버, 12-09)
API.push('automation_api'); // Automation = 시작점에 '언제'가 걸린 workflow: 제안·적용·예약(가짜 시각)·지금 실행·끄기·지우기 (가짜 claude, 11-28 C3)
API.push('conv_surface_api'); // 대화 화면(conv.surface) 한 규칙 (12-01 C): 목록 = 같은 화면 것만 · Automation 전용 대화 숨김 · 옛 데이터 옮김 · 보낸 화면 (가짜 claude)
API.push('plan_api'); // 계획 저장·단계 차례 실행·중단·대기열 (가짜 claude, 프롬프팅 시각화 C1)
API.push('engine_switch_api'); // 엔진·모델 자유 이동 (v19 E): 첫 말 뒤 엔진 바꿈 = 기록 넘기기 · 노드별 모델 · 병렬 + 다른 모델 = 새 맥락 노드 (가짜 claude + 가짜 codex 둘 다)
API.push('branch_api'); // 갈래 (C4, Esc Esc 되돌리기): 되돌려 보냄 = 새 갈래·옛 이어짐 남음 · 앞 답 자리에서 잘라 이어 감(--resume-session-at) · 갈래 고르기 · 옛 갈래에서 보냄 = 옛 세션 · 맨 앞 = 새 세션 · 일하는 중 409 (가짜 claude)
API.push('plan_wait_api'); // 단계 끝 = 남긴 하위 agent까지 (v5 S2): 기다리는 중 → 하위 끝 + 이어 쓴 글 = 단계 결과 · 병렬 묶음 · 신호 끊김 상한 (가짜 claude SUBWAIT·SUBHANG)
API.push('resume_api'); // workflow 중단 → 재개 (11-29 H): 멈춘 자리 유지·중단 뒤 말은 보통 대화·재개 API·재시작 뒤 재개·말로 재개(workflow_resume) (가짜 claude)
API.push('brief_api'); // AI 대화 제목·글별 요약·backfill (가짜 claude)
API.push('app_api'); // 앱 실행: 목록·앱 파일 CSP·경로·통로 권한·저장 상한·대화 주인·X-Acora-App 거절·하루 한도·외부 앱 자동 모드 예외 (가짜 claude, 앱 규격 L3)
API.push('app_manage_api'); // 앱 관리·설치: 사람 전용 경계·zip·내 폴더 설치 검사·게시자 신뢰·권한 바로 반영·민감 권한 동의·버전 고정·삭제·활동 기록 (앱 규격 L4·L5)
API.push('proposal_api');
API.push('parts_api'); // 대화 조각 (11-28 S2): 글 + 파일·사진·workflow 조각 저장·세션 펼침·거절·긴 인용 (가짜 claude ECHO:) // 설정 제안 (11-27 보안 규칙 1·2): 지침·Automation 바꾸기 = 제안 → 사람 [적용]·[거절], 자동 허용 목록
API.push('plugins_api'); // 플러그인 화면 서버 (P2): 폴더·마켓 불러오기 → MCP·스킬만 capabilities에 · 켜기·끄기·지우기 · 세션 인자 · 실행 없음 · 사람/바탕화면 경계
API.push('conv_agents_api'); // 채팅 옆 패널 (12-01 E): 하위 agent = conv.agents (가짜 엔진 SUBAGENT:) · GET …/agents 한 곳·주인만 · artifact_save = 만든 대화 id
API.push('btw_api'); // btw (12-01 G5): Claude /btw = side_question · 메인 턴 중에도 답 · 메인 기록에 없음 · 앞 질문 같이 · 세션 띄움 · 주인만 · Codex = 없음
API.push('backup_api'); // 데이터 모양 바꾸기 직전 사본 (12-14): data(캐시 제외)+home(작업 폴더 뺌) · 정션 안 따라감 · 앞 사본 안 지움 · 임시 이름 → 이름 바꿈 · 서버 자동 백업·/api/backup 없음
API.push('caps_api'); // 플러그인·지침·도구 = Acora 주인 (P2): --settings·--mcp-config·스킬 인자 · ask_user·todo_set = 같은 카드·bar · 훅 끝점 · 지침.md 다시 읽기 · 모드 = rules.json
API.push('plan_simple_api'); // 간단히 보기 (12-01 G6): 노드마다 몇 단어 · 같은 판 = AI 안 부름 · 글 바뀜 = 새로 · 동시 1회 · 실패 저장 안 함 · 사람만 (가짜 claude)
API.push('conv_delete_api'); // 지우기 (12-02 B3a·E1·B3b): 대화 지우기 주인·사람만 · 지운 id가 데이터 폴더 어디에도 없음 · Automation 전용 대화 409 · Automation 지우기 = 전용 대화도 · 할당 바꾸기 · agent 지우기 개수·백업·딸린 것·.deleted (가짜 claude)
API.push('limit_api'); // 한도 풀렸을 때 (v5 S3): 엔진 한도 → 기다림 · 전체/대화 값 · 가짜 시계 예약 · 시각 모름 = 지금 이어가기 · workflow 재개 · 켜질 때 (가짜 claude LIMIT:)
API.push('work_api'); // 작업 폴더 (12-02 F1~F5): 목록·점 파일 숨김·파일 Range·밖 경로 거절(정션)·ops 복사본·내 PC 복사 사람만·resolve 메인만·폴더 바꾸기 검사·폴더 없음 한 줄 오류(Agent·Bots·Automation)·일하는 중 409 (가짜 claude)
const UI = ['project_ui', 'agent_ui', 'chat_html_ui']; // 아래에서 띄운 서버 1개 + Edge 1개를 함께 씀
UI.push('widget_ui'); // 채팅 위젯 (D, 2차)
UI.push('artifact_view_ui'); // 아티팩트 보기 화면 (F, 2차)
UI.push('viz_save_ui'); // 대화 속 요소 → 아티팩트로 저장 (T5 V6): source·'저장됨'·같은 요소·Acora.data·테마
UI.push('mcp_app_ui'); // MCP 앱 카드 (T5b): 저장된 결과로 2겹 iframe · 앱 도구 → 승인 카드 → 허용·거절 · ui/message → 주인 말 · 전체 화면(같은 iframe) · 다시 열기 · 나쁜 앱 막힘
UI.push('perm_ui'); // 승인 메시지·권한 모드·Workflow 승인 띠
UI.push('question_ui'); // 질문 카드 화면
UI.push('shell_nav_ui'); // 탭 탐색(뒤로/앞으로)·마지막 탭 닫기·채팅 입력칸 높이
UI.push('tabs_ui'); // 탭 줄 (11-29 Track E): 같은 너비·함께 줄어듦·최소 너비·+ 새 탭(빈 화면)
UI.push('plan_ui'); // 계획 그리드·단계 bar·단계 카드 (프롬프팅 시각화 C1)
UI.push('plan_input_ui'); // 계획 노드 입력칸(가운데 커서·한글 조합) · 캔버스 조작(휠·네모 고르기·오른쪽 메뉴)
UI.push('plan_icon_ui'); // 아이콘 노드 (노드 v2 N2): 동그라미·제목·엔진·깃발·꼬다리 · 설명 창 · 아이콘 고르기 · 시작점 여럿
UI.push('plan_edges_ui'); // workflow 편집기 화살표 (Track D): 근처·몸통에 놓아도 이음 · 굵은 선 · 되돌아가는 길 노드 아래로 · 꺾는 점 bend 저장
UI.push('resume_ui'); // workflow 중단 → 재개 (11-29 H): 멈춘 workflow 줄에만 [재개]·누르면 재개 API · 도는 workflow가 bar에 안 보이면 n/N 빛남
UI.push('plan_bar_ui'); // 대화 칩 줄(S3): 보이는 workflow 따라감·칩 = 설명 창·지도 창·실행 메시지·병렬·다시 돌 차례·실행 기록 줄
UI.push('app_shell_ui'); // 맨 위 줄 (12-01): 한 줄 순서 · Agent·Bots 같은 자리 · 드롭다운 Agent·Bots만 · 메뉴 접기·떠서 보기·Ctrl+B·기억
UI.push('app_security_ui'); // 앱 격리: 악성 앱(서버 API·다른 출처·window.top·새 창·사칭·허락 안 한 함수) 차단 + hello 왕복 + 승인 카드는 호스트가 (앱 규격 L3)
UI.push('app_chat_ui'); // 채팅 앱 v1: agent 목록·보내기 말풍선·한글 조합 Enter·새 대화·대화 바꾸기·기억 (앱 규격 L7)
UI.push('sidebar_new_ui'); // 사이드바 New 메뉴(대화·agent)·App·Plugins 줄·위 줄 + 없음
UI.push('plugins_ui');
UI.push('genui_ui'); // 생성형 UI: 마크다운 속 사진 · ```ui 묶음·조각(A2UI) · 테마 토큰 · 결과물 자리 표시 · 시각화 정도·사진 포함 설정 // 플러그인 화면: CLI 없음 한 줄 오류 · 목록·거르기·켜기·마켓 추가 확인 창·설치·제거 (창 안 fetch 가짜)
UI.push('bots_ui'); // Bots 화면 (그록봇식)
UI.push('composer_ui'); // 입력칸 (11-27): workflow↔키보드 · + · Mode · 모델 · 생각 깊이 · 사용량 · / 명령 · 첨부
UI.push('branch_ui'); // 갈래 화면 (12-14 C4·C5): 빈 입력칸 Esc Esc → 대화 히스토리 · 고름 → 그 앞까지 + 입력칸 · 보냄 → ‹ 2/2 › · 넘기면 옛 답 · 일하는 중 = 없음 · 다음 말 추천 흐린 글 + Tab
UI.push('parts_ui'); // 대화 조각 화면 (11-28 S3): workflow·사진 칩 · 말풍선 미리보기 · 옛 첨부 · workflow 부품 가져오기·덧붙이기·복사
UI.push('wf_ui'); // Workflows 화면 · 바로 써보기 (11-27 F·G)
UI.push('wf_upload_ui'); // workflow 올리기 창 (v7 Z3): 로그인 먼저 · 고르기 3열·바탕색·[보기] 창 · 칸 → 카드 미리보기 · 기본 ## 5개 · 툴바 · 라이브 모드 · 그림 붙여넣기 draft:·zip 한 줄 · 임시 저장 이어 씀 · 올리기 → 가짜 Supabase
UI.push('bg_tasks_ui'); // 뒤 작업 칩·목록·하나 멈춤·패널 멈춤 (v14 1절)
UI.push('msg_scale_ui'); // 대화 글 크기(zoom) 안 겹침창 = 화면 그대로 (v14 2절)
UI.push('plan_list_ui'); // workflow 편집 구조 (11-29 Track I): 화살표 + 끼우기·되돌리기·Delete 이어 줌·Space 화면 이동·지도·전구·보기 전환 기억·목록 보기 넘기기·편집
UI.push('status_ui'); // 상태 4종 + 알림 2단계 (P6): 대화 목록·agent 줄·배지·OS 알림(나를 기다림·실패만)·workflow 칩·Automation 줄
UI.push('card_editor_ui'); // 대화 속 workflow 카드·Automation 제안 카드 = 입력칸과 같은 편집기 (11-29 C6·C7): 고쳐서 실행·가져오기·적용, 가져온 뒤 화면 맞춤, 안 이은 노드 표시
UI.push('automation_ui'); // Automation 화면 (A3): agent 페이지 줄 → 탭 · workflow 전체 편집·저장·되돌리기 · 전용 대화 · 제안 [적용] 뒤 캔버스 · 스위치·지금 실행
UI.push('part_preview_ui'); // v10 D 첨부 미리보기: 파일 조각 → 보기 창 · 없으면 한 줄 오류
UI.push('resize_ui'); // v10 B 패널 폭 끌기: 옆 패널 최소·최대·기억·두 번 누르면 기본 · 왼쪽 메뉴
UI.push('chat_side_panel_ui'); // 채팅 옆 패널 (12-01 E): 머리 아이콘·열림 기억·도는 점·Sub Agent 3줄·제목 줄·대화 그대로(읽기만)·아티팩트 두 묶음·목록/갤러리·패널 안 보기·크게
UI.push('btw_ui'); // btw 탭 (12-01 G5): 세 번째 탭 · 입력칸 + · workflow만 · 질문 → 도는 점 → 답 · 메인 대화에 없음 · 붙이기 메인만 · 없는 엔진 한 줄
UI.push('artifacts_ui'); // Artifacts 화면 (v19 B2): 왼쪽 메뉴 줄 · agent별 묶음·소속 없음 · 칩 거르기 · 줄 → 아티팩트 탭 · 기본 비서 대화 저장 · 폴더를 손으로 넣음·지움 = 바로 줄
UI.push('automations_page_ui'); // Automation 화면 목록 (12-01 C): agent별 묶음·소속 없음 · 줄(언제·상태·지금 실행·스위치) · 전용 대화 목록에 없음 · 줄 → 탭 → 맨 위 ←
UI.push('plan_simple_ui'); // 간단히 보기 (12-01 G6): 눈 → 같은 노드·화살표, 글만 짧게 · 보기 전용 · 다시 누르면 원래 · 목록 보기로 넘기면 원래 · 도는 고리 · 실패 한 줄
UI.push('item_menu_ui'); // 항목 메뉴·삭제 확인 창 (12-01 G3): 우클릭(아티팩트 줄·카드·Automation 줄·목록·작업 폴더 줄·왼쪽 메뉴) · 보기 ⋮ · 확인 창 Esc·바깥·취소·삭제 · 탭 닫힘
UI.push('wf_account_ui'); // Community 계정·닉네임 (v9 B·G2): 가입 3단계 · 오류 한 줄 · 바꾸기 · 닉네임 없음 → 닉네임 단계 · 계정 칩 · 채팅 올리기 카드
UI.push('settings_ui'); // 설정 창 (v3 S1~S5): 창 열고 닫기·범주 7개·줄 '이름 | 값'·앱 AI 줄 없음·정보·슬라이더 → 토큰·테마 시스템(OS 따라)·원하는 색·대비 오류 한 줄·옛 저장값 별칭
UI.push('motion_ui'); // 화면 움직임 (12-02 M1~M3): 줄이기 = 토큰 0 · --m 곱하기 · 닫힌 메뉴는 움직임 뒤 지움 · 도는 단계 빛
UI.push('workfolder_ui'); // 작업 폴더 칸 (12-02 F7~F10): 펼치기·여러 개 고르기·Ctrl+C/V 복사본·끌어 옮기기·보기 창 종류별(md·그림·csv 표·PDF·카드)·← →·첨부·크게 보기(2×2 공용)·▾ 창·폴더 바꾸기(PATCH)·시스템 폴더 한 줄·폴더 없음
UI.push('chat_scroll_ui'); // 대화 스크롤 따라가기 (v4 R1): 처음 맨 아래 · 맨 아래면 흘려보내는 답 따라감 · 위로 올리면 안 끌려감 · 맨 아래로 내리면 다시 · 보내면 맨 아래 (useStickToBottom 하나)
UI.push('icon_button_ui'); // 아이콘만 있는 버튼 (v6 U4): 화면에 보이는 글자 없는 아이콘 버튼 모두 = .ib 하나 · 테두리 0 · 켜짐 = accent-soft (agent 페이지 · 대화 아티팩트 창 · workflow 카드 · Workflows)
UI.push('md_ui'); // 공용 마크다운 (v9 D1·I·C3): ~ 하나 글자 · ~~ 취소선 · <u> 밑줄 · 다른 HTML 글자 · 코드 상자 복사
UI.push('file_link_ui'); // 이 PC 위치 링크 (v9 K): file:/// 칩 · 다리 revealPath · 없는 위치 한 줄 · 남의 PC 주소 = 링크 아님
UI.push('ext_art_ui'); // 바깥 주소 아티팩트 (v8): 대화 카드 지구·호스트 → 대화 옆 창 UrlView · html 저장본도 옆 창 · 옆 창 목록·agent 칸 줄 · 우클릭 3묶음·툴팁·링크 복사·원본 두 항목 · 이름 바꾸기·같은 주소 이름 유지 · 탭 · 목록에서 빼기
process.env.CODEX_BIN ||= path.join(os.tmpdir(), 'acora-no-codex.exe'); // 시험은 진짜 codex를 부르지 않음 (가짜 엔진 시험은 fakeEngineEnv가 다시 정함)
const UI_SECRET = 'ui-test-' + Math.random().toString(36).slice(2); // 화면 비밀값 (바탕화면 앱 흉내). 화면 시험은 localStorage 'acora.uiSecret'로 씀
const args = process.argv.slice(2);
const pick = (group, name) => !args.length || args.includes(group) || args.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 남은 메모리(MB): Windows = PowerShell · Mac = vm_stat 빈+비활성+투기 페이지 (os.freemem은 Mac에서 '빈' 페이지만이라 너무 작음) · Linux = os.freemem (MemAvailable)
const freeMB = () => {
  if (process.platform === 'win32') return +execFileSync('powershell', ['-NoProfile', '-Command', '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)']).toString().trim();
  if (process.platform === 'darwin') { const t = execFileSync('vm_stat').toString(), n = (k) => +(t.match(new RegExp(`Pages ${k}:\\s+(\\d+)`))?.[1] || 0); return Math.round((n('free') + n('inactive') + n('speculative')) * +(t.match(/page size of (\d+)/)?.[1] || 4096) / 1048576); }
  return Math.round(os.freemem() / 1048576);
};
const children = new Set();
const killAll = () => { for (const c of children) osx.killTree(c, { wait: true }); children.clear(); };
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
for (const f of API) if (pick('api', f)) { needMem(); const TEST_DIR = fs.mkdtempSync(path.join(os.tmpdir(), `acora-${f}-`)); results.push(await run(f, { PORT: String(PORT), TEST_PORT: String(PORT), TEST_DIR, ACORA_HOME: homeOf(TEST_DIR), ACORA_BACKUP_DIR: path.join(TEST_DIR, 'backups') })); } // ACORA_HOME: 시험이 깜빡해도 문서 폴더에 안 쓰게 (시험 서버는 보통 자기 DIRhome) · ACORA_BACKUP_DIR: 시작 때 자동 백업이 임시 폴더 옆(%TEMP%ackups)에 쌓이지 않게

const ui = UI.filter((f) => pick('ui', f));
if (ui.length) {
  console.log('남은 메모리', needMem(), 'MB');
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('dist 없음: 먼저 npx vite build');
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-agent-ui-'));
  await seedStore(DIR, { people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }] });
  // Community 서버 = 가짜 Supabase (wf_ui U10): 공개 workflow 1개
  const FK = await startFakeSupabase(PORT + 2);
  const KIM = '22222222-2222-3333-4444-555555555555'; FK.profiles.set(KIM, '김'); FK.profiles.set('11111111-2222-3333-4444-555555555555', 'insight_lab'); // 작성자 이름 = profiles (v9 B2)
  FK.seed({ id: 'kim.weekly-report', version: '1.0.0', title: '주간 보고서 쓰기', summary: '한 주 일을 보고서로', types: ['marketing'], time_min: null, time_max: 3, author_id: KIM, reviewed: true, map: { nodes: [{ id: 'a', kind: 'step', pos: { x: 0, y: 0 } }], edges: [] },
    pack: { id: 'kim.weekly-report', version: '1.0.0', title: '주간 보고서 쓰기', types: ['marketing'], time: { max: 3 }, readme: '## 활용 목적\n한 주 일을 보고서로',
      plan: { nodes: [{ id: 'a', kind: 'step', name: '정리', items: [{ type: 'blank', label: '이번 주 메모', text: '' }, { type: 'query', text: '보고서로 정리' }] }], edges: [] } } });
  // 소개(readme)가 있는 workflow (wf_ui v7): 그림 2장(넘겨 보기, Storage community:) · 빈 ```workflow 블록 · 병렬·되돌아감 지도
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), UID = '11111111-2222-3333-4444-555555555555';
  FK.putFile(`${UID}/park.hypo-check/1.png`, PNG, 'image/png'); FK.putFile(`${UID}/park.hypo-check/2.png`, PNG, 'image/png');
  const hypo = { nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } }, { id: 'a', kind: 'step', name: '가설', items: [{ type: 'blank', label: '검증할 가설', text: '' }], pos: { x: 120, y: 0 } },
    { id: 'b1', kind: 'step', name: '증거', items: [{ type: 'query', text: '증거 찾기' }], pos: { x: 450, y: -110 } }, { id: 'b2', kind: 'step', name: '반증', items: [{ type: 'query', text: '반증 찾기' }], pos: { x: 450, y: 110 } },
    { id: 'c', kind: 'branch', name: '충분한가', items: [{ type: 'query', text: '증거가 충분한가' }], pos: { x: 780, y: 0 } }, { id: 'd', kind: 'step', name: '판정', items: [{ type: 'query', text: '판정 표' }], pos: { x: 1110, y: 0 } }],
    edges: [['s', 'out', 'a'], ['a', 'out', 'b1'], ['a', 'out', 'b2'], ['b1', 'out', 'c'], ['b2', 'out', 'c'], ['c', 'yes', 'd'], ['c', 'no', 'a']].map(([f, o, t]) => ({ from: [f, o], to: [t, 'in'] })) };
  FK.seed({ id: 'park.hypo-check', version: '1.0.0', title: '가설 검증 리서치', summary: '그 주장을 결정의 근거로 써도 되는지', types: ['research', 'ops'], time_min: null, author_id: UID, likes: 3, tries: 7, map: packMap(hypo),
    pack: { id: 'park.hypo-check', version: '1.0.0', title: '가설 검증 리서치', summary: '그 주장을 결정의 근거로 써도 되는지', types: ['research', 'ops'], time: null, plan: hypo, skills: ['blader/humanizer'],
      readme: `## 활용 목적
- **이럴 때:** 들은 주장이 사실인지 가려야 할 때

## 결과물 미리보기
| 증거 | 출처 |
|---|---|
| E1 | 원문 확인 |

![판정 화면](community:${UID}/park.hypo-check/1.png)
![증거 표](community:${UID}/park.hypo-check/2.png)

## 단계 상세
\`\`\`workflow
\`\`\`

[예시 표](community:${UID}/park.hypo-check/1.png)

\`\`\`prompt
사이트에서만 보이는 글
\`\`\`` } }, UID);
  // skill 1개 (wf_ui v13, 맨 뒤에 오게 옛 날짜) + 가짜 GitHub 폴더 (설치 · 올리기 창 저장소 찾기·확인)
  FK.addSkill({ id: 'skill.humanizer', repo: 'blader/humanizer', ref: 'a'.repeat(40), plugin: 'humanizer', title: '사람 글처럼', summary: 'AI 티 나는 글을 고침', types: ['dev'], stars: 77000, readme: '## 이럴 때 쓰세요\n글을 사람이 쓴 것처럼 고칠 때', created_at: '2020-01-01T00:00:00.000Z' });
  const GH = path.join(DIR, 'gh'), ghPut = (rel, text) => { const f = path.join(GH, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  ghPut('blader/humanizer/SKILL.md', '---\nname: humanizer\ndescription: 글 고치기\n---\n본문'); ghPut('acme/seo-kit/SKILL.md', '---\nname: seo-kit\ndescription: SEO\n---\n본문'); ghPut('acme/empty/README.md', '없음');
  ghPut('search.json', JSON.stringify({ seo: [{ repo: 'acme/seo-kit', description: 'SEO 점검', stars: 35000 }, { repo: 'acme/empty', description: '빈 저장소', stars: 12 }] }));
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_TEST_GH_DIR: GH, ACORA_HOME: homeOf(DIR), ACORA_BACKUP_DIR: path.join(DIR, 'backups'),
    CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_TEST_HOOKS: '1', ACORA_UI_SECRET: UI_SECRET, ACORA_SUPABASE_URL: FK.url, ACORA_SUPABASE_ANON_KEY: FK.key, ACORA_MCP_REGISTRY_URL: '' } }); // ACORA_MCP_REGISTRY_URL 빈 값 = 시험 중 바깥 레지스트리를 받지 않음
  children.add(srv); let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  const edgeExe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
  const edge = spawn(edgeExe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(DIR, 'edge')}`, '--window-size=1500,950', '--no-first-run', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--renderer-process-limit=3', 'about:blank'], { stdio: 'ignore' });
  children.add(edge);
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${CDP}/json`)).ok) break; } catch {} await sleep(250); }
  const calm = await reduceMotion(CDP); // 모든 창 = OS '움직임 줄이기' (8절: 자리 재기 시험이 움직임에 흔들리지 않게, 시험용 스위치 없이)
  try {
    for (const f of ui) results.push(await run(f, { BASE, CDP_PORT: String(CDP), TEST_PORT: String(PORT), TEST_CDP: String(CDP), DATA_DIR: DIR, HOME_DIR: homeOf(DIR), UI_SECRET }));
  } finally {
    calm.close(); killAll(); await FK.close();
    if (results.some((r) => r.code) && srvLog) console.log('[srv]', srvLog.slice(-1500));
  }
}

// 영어 화면 (v15 4-5): 자기 서버·Edge를 띄움 (시험 데이터가 영어) → 화면 시험 서버를 끈 뒤에
if (pick('ui', 'i18n_ui')) { needMem(); results.push(await run('i18n_ui', { TEST_PORT: String(PORT), TEST_CDP: String(CDP) })); }

console.log('\n=== 결과');
for (const r of results) console.log(`${r.code ? 'FAIL' : 'PASS'} ${r.file} ${r.pass}/${r.total}`);
process.exit(results.some((r) => r.code) ? 1 : 0);
