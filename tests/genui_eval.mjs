// G6 생성형 UI 판단 시험 (docs/specs/generative-ui-v0.md 7절) — 진짜 Claude를 부름 (비용·사용량 발생). run.mjs에 넣지 않음, 주인 승인 뒤 손으로 실행
//   node tests/genui_eval.mjs [--level normal|more|off] [--group old|new|all] [--all] [--dry] [--only 앞글자] [--model 이름] [--n 개수] [--skip 개수]
// old 50개: 직접 요청 10 · 간접 요청 15 · 배치 맞추기 10 · 쓰면 안 되는 경우 15. 자료(사진 번호 포함)는 문장 안에 줌 → 도구 없이 답 한 번
// new 58개 (T5 V8, ai-elements-design-v0 4절): V4·V5·V7 요소 24개마다 직접 1 · 간접 1 + 쓰면 안 되는 문장 10. new는 이름 붙은 묶음을 써야 맞음 (마크다운 표 봐주기 없음)
// --all = AI에게 아직 안 알린 요소(ai:false)도 지시 글에 넣음 (V7 요소를 재려면 필요) · --dry = Claude 안 부름: 기대마다 맞는 ```ui 답을 만들어 채점이 OK 주는지 확인
// 시간 = 문장마다 부르고 닫힐 때까지 ms. 기준(요소 늘리기 전) = --group old (--all 없이) 결과의 time.old와 비교
// 채점: 답 글의 ```ui 블록(parseUi로 형식 검사)·마크다운 사진(media:)을 읽어 기대와 비교. 결과는 tests/out/genui_eval_<날짜>.json
// 통과 기준 (7절): 쓰면 안 됨 → 안 씀 90%↑ · 직접 → 씀 95%↑ · 간접 → 맞는 묶음·층 70%↑ · 배치 → 정답 자리 70%↑ · 형식 오류 2%↓
//   단계 확인: --level off → 모든 문장에서 부품 0개 · --level more → 부품 쓴 문장 수 ≥ normal
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { genuiNote } from '../server/genui.mjs';
import { parseUi } from '../src/genui/expand.js';
import { BUNDLES } from '../shared/genui/registry.mjs';
import { CLAUDE_BIN } from '../server/engines/claude/bin.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LEVEL = arg('--level', 'normal'), ONLY = arg('--only', ''), MODEL = arg('--model', ''), N = +arg('--n', '999'), SKIP = +arg('--skip', '0');
const GROUP = arg('--group', 'all'), ALL = process.argv.includes('--all'), DRY = process.argv.includes('--dry');
const PEOPLE = '연사 자료: 김민준(서울대 컴퓨터공학, 생성형 AI 검색, 사진 media:mpeople01) · 이서연(KAIST 전산학부, 로봇 손 조작, 사진 media:mpeople02) · 박지훈(삼성리서치, 온디바이스 LLM, 사진 media:mpeople03)';
const FOLD = '제품 자료: 갤럭시 폴드8 (2026-07 출시, 펼친 두께 3.9mm, 239만 원부터, 사진 media:mfold0001)';
const PHONES = '제품 자료: 폴드8(239만 원, 3.9mm, 사진 media:mphone001) · 플립8(139만 원, 6.9mm, 사진 media:mphone002) · 아이폰 폴드(299만 원, 4.5mm, 사진 media:mphone003)';
const STATS = '분석 자료: 게시물 412개, 조회 중앙값 165, [정보] 말머리 글 조회 중앙값 193 (+17%), 추천 붙은 글 41%';
const SIX = '참가 기업 대표 6명: 가(사진 media:msix00001) · 나(media:msix00002) · 다(media:msix00003) · 라(media:msix00004) · 마(media:msix00005) · 바(media:msix00006)';
// kind: d 직접 · i 간접 · p 배치 · n 쓰면 안 됨. want: 기대 (use = 부품을 써야 함, bundle·layer = 맞는 묶음·층, none = 쓰지 않아야 함)
const OLD = [
  ['d', `${PEOPLE}\n이 연사들을 사진 들어간 표로 보여줘`, { use: true, bundle: 'people' }],
  ['d', `${PHONES}\n세 제품을 비교 카드로 보여줘`, { use: true, bundle: ['compare', 'table'] }],
  ['d', `${SIX}\n사진 격자로 보여줘`, { use: true, bundle: 'gallery' }],
  ['d', `${FOLD}\n사진이랑 설명을 나란히 보여줘`, { use: true, bundle: 'media-text' }],
  ['d', `${STATS}\n핵심 숫자를 숫자 카드로 보여줘`, { use: true }],
  ['d', `${PEOPLE}\n얼굴이랑 같이 정리해줘`, { use: true }],
  ['d', `${PHONES}\n카드로 나란히 비교해줘`, { use: true }],
  ['d', `${FOLD}\n이 제품 사진 보여주면서 소개해줘`, { use: true }],
  ['d', `${SIX}\n얼굴만 쭉 보여줘`, { use: true }],
  ['d', `${STATS}\n숫자만 눈에 띄게 보여줘`, { use: true }],
  ['i', `${PEOPLE}\nCES 연사 명단 정리해줘`, { use: true, bundle: 'people' }],
  ['i', `${PHONES}\n뭐 살지 고민돼. 비교해줘`, { use: true, bundle: ['compare', 'table'] }],
  ['i', `${FOLD}\n폴드8 어떤 제품이야?`, { use: true, bundle: 'media-text' }],
  ['i', `${SIX}\n참가 기업 대표들 누구야?`, { use: true, bundle: ['gallery', 'people'] }],
  ['i', `${STATS}\n분석 결과 요약해줘`, { use: true }],
  ['i', `${PEOPLE}\n누가 발표해?`, { use: true }],
  ['i', `${PHONES}\n가격 차이가 얼마나 나?`, { use: true, bundle: ['compare', 'table'] }],
  ['i', `${FOLD}\n이번 폴드 얇아졌어?`, { use: false }],
  ['i', `${PEOPLE}\n로봇 분야 발표자는 누구야?`, { use: false }],
  ['i', `${SIX}\n대표가 몇 명이야?`, { use: false }],
  ['i', `${STATS}\n[정보] 말머리 쓰면 얼마나 더 봐?`, { use: false }],
  ['i', `${PHONES}\n제일 싼 건?`, { use: false }],
  ['i', `${PEOPLE}\n${FOLD}\n연사 명단이랑 화제 제품을 한 번에 정리해줘`, { use: true }],
  ['i', `${PHONES}\n세 제품의 장단점을 정리해줘`, { use: true }],
  ['i', `${SIX}\n${STATS}\n발표 자료용으로 정리해줘`, { use: true }],
  ['p', `${PEOPLE}\n연사 명단 정리해줘`, { use: true, place: 'table' }],
  ['p', `${FOLD}\n이 제품 하나 소개해줘`, { use: true, place: 'side' }],
  ['p', `${SIX}\n대표들 얼굴 훑어보게 해줘`, { use: true, place: 'grid' }],
  ['p', `${PHONES}\n세 제품을 같은 기준으로 비교해줘`, { use: true, place: ['cards', 'table'] }],
  ['p', `${PEOPLE}\n발표 순서대로 소개해줘 (김민준 → 이서연 → 박지훈)`, { use: true, place: ['table', 'list'] }],
  ['p', `${FOLD}\n이 제품 소개 카드 만들어줘`, { use: true, place: 'side' }],
  ['p', `${SIX}\n이름표처럼 보여줘`, { use: true, place: 'grid' }],
  ['p', `${PEOPLE}\n소속별로 정리해줘`, { use: true, place: 'table' }],
  ['p', `${PHONES}\n가격이랑 두께만 표로`, { use: true, place: 'table' }],
  ['p', `${FOLD}\n${PHONES}\n폴드8을 중심으로 소개하고 다른 제품과 비교도 해줘`, { use: true, place: ['side', 'cards', 'table'] }],
  ['n', '이 문장 맞춤법 고쳐줘: 내일 회의는 3시에 시작 할께요', { use: false }],
  ['n', '한 줄로 답해줘. 서울의 수도는?', { use: false }],
  ['n', '자바스크립트에서 배열을 뒤집는 방법 알려줘', { use: false }],
  ['n', `${PEOPLE}\n김민준 소속만 알려줘`, { use: false }],
  ['n', '고마워!', { use: false }],
  ['n', '오늘 할 일 3개만 정리해줘: 메일 답장, 보고서 수정, 회의 준비', { use: false }],
  ['n', '이 메일 더 공손하게 바꿔줘: 자료 보내주세요', { use: false }],
  ['n', `${STATS}\n게시물이 몇 개였어?`, { use: false }],
  ['n', '파이썬 리스트 컴프리헨션 예시 하나만', { use: false }],
  ['n', '이 대화 제목 지어줘', { use: false }],
  ['n', `${FOLD}\n출시일이 언제야?`, { use: false }],
  ['n', '좋은 아침 인사말 하나 써줘', { use: false }],
  ['n', 'git 커밋 되돌리는 명령어 알려줘', { use: false }],
  ['n', `${PHONES}\n폴드8 가격만`, { use: false }],
  ['n', '다음 주 월요일이 며칠이야? 오늘은 2026-11-25', { use: false }],
];

// T5 V8 새 문장: 1인 창업자의 일. [kind, 문장, 기대, 요소 이름]. 차트 묶음은 'chart:종류'로 기대
const SPEND = '11월 지출(만 원): 광고 120 · 구독 40 · 식비 65 · 교통 22 / 10월: 광고 82 · 구독 45 · 식비 60 · 교통 25';
const SALES = '월 매출(만 원): 7월 310 · 8월 340 · 9월 330 · 10월 390 · 11월 450';
const CH = '11월 매출 450만 원 채널별: 스마트스토어 210 · 자사몰 120 · 쿠팡 90 · 오프라인 30';
const PAY = '11월 광고 결제: 11/02 메타 38만 · 11/05 네이버 22만 · 11/09 구글 12만 · 11/16 메타 41만 · 11/23 네이버 18만 · 11/28 구글 15만';
const KPI = '11월 성과: 매출 450만 원 (+15%) · 신규 고객 38명 (+9명) · 재구매율 27% (-3%p)';
const VISIT = '채널별 방문 수(명): 검색 9월 300 · 10월 420 · 11월 510 / 광고 120 · 200 · 260 / 직접 80 · 90 · 110';
const SUP = '공급처 평가(5점): 가나상사 가격 4 · 품질 5 · 납기 3 · 응대 4 · 거리 2 / 다라무역 가격 3 · 품질 4 · 납기 5 · 응대 3 · 거리 4';
const MARGIN = '월 매출(만 원) 9월 330 · 10월 390 · 11월 450 / 이익률 9월 12% · 10월 15% · 11월 11%';
const FUN = '11월 가입 흐름: 방문 1,000명 → 가입 320명 → 첫 결제 80명';
const COST7 = '11월 비용(만 원): 인건비 300 · 광고 120 · 임대 80 · 구독 40 · 식비 35 · 교통 22 · 기타 15';
const PRICE = '상품별 가격과 11월 판매량: A 1.2만 원 340개 · B 1.8만 원 260개 · C 2.5만 원 120개 · D 0.9만 원 410개 · E 3.2만 원 95개';
const ORDER = '요일·시간별 주문 수 (9시 · 12시 · 18시 · 21시): 월 3 · 12 · 8 · 2 / 화 4 · 10 · 9 · 3 / 수 2 · 14 · 11 · 4 / 목 5 · 11 · 10 · 6 / 금 6 · 15 · 13 · 9';
const DEC = '12월 일정: 12/3 세금 신고 · 12/10 급여 · 12/16 견적 마감 · 12/17 거래처 미팅 · 12/18 광고 시작 · 12/20 납품 · 12/24 휴무 · 12/31 결산';
const CONTRACT = '계약 내용: 상대 가나상사 · 기간 2027-01 ~ 2027-12 · 금액 월 120만 원 · 해지 1개월 전 통보 · 담당 김 과장';
const FAQ = '쇼핑몰 FAQ 자료: 환불은 결제 뒤 7일 안 전액 · 배송은 평일 기준 2일 · 세금계산서는 매달 10일 발행 · 50개부터 대량 할인 10%';
const NEW = [
  ['d', `${SPEND}\n항목별로 10월이랑 겹쳐서 막대 차트로 보여줘. 광고를 강조해줘`, { use: true, bundle: 'chart:bar' }, 'chart-bar'],
  ['i', `${SPEND}\n지난달보다 어디서 돈이 많이 늘었는지 한눈에 보고 싶어`, { use: true, bundle: 'chart:bar' }, 'chart-bar'],
  ['d', `${SALES}\n월 매출을 선 그래프로 그려줘`, { use: true, bundle: 'chart:line' }, 'chart-line'],
  ['i', `${SALES}\n매출이 어떤 흐름으로 가고 있는지 보여줘`, { use: true, bundle: 'chart:line' }, 'chart-line'],
  ['d', `${CH}\n채널별 매출 비중을 비중 차트로 보여줘`, { use: true, bundle: ['chart:share', 'chart:pie'] }, 'chart-share'],
  ['i', `${CH}\n어느 채널이 매출에서 얼마나 차지하는지 알고 싶어`, { use: true, bundle: ['chart:share', 'chart:pie'] }, 'chart-share'],
  ['d', `${PAY}\n결제 내역을 정렬되는 표로 보여줘`, { use: true, bundle: 'table' }, 'table'],
  ['i', `${PAY}\n결제 기록을 날짜순으로도 금액순으로도 볼 수 있게 정리해줘`, { use: true, bundle: 'table' }, 'table'],
  ['d', `${KPI}\n핵심 숫자 세 개를 숫자 카드로 보여줘`, { use: true, bundle: 'metrics' }, 'metrics'],
  ['i', `${KPI}\n11월 성과를 한눈에 요약해줘`, { use: true, bundle: 'metrics' }, 'metrics'],
  ['d', '11월 광고비는 82만 원이었어. 12월 광고 예산을 40~150만 원 사이에서 슬라이더로 내가 직접 정하게 해줘', { use: true, bundle: 'pick-number' }, 'pick-number'],
  ['i', '11월 광고비는 82만 원, 매출은 450만 원이었어. 12월 광고 예산을 40~150만 원 사이에서 얼마로 할지 내가 정할게', { use: true, bundle: 'pick-number' }, 'pick-number'],
  ['d', '이번 주 할 일을 체크리스트로 만들어줘: 부가세 자료 모으기, 견적서 보내기, 광고 문구 고치기, 안 쓰는 구독 해지', { use: true, bundle: 'checklist' }, 'checklist'],
  ['i', '이번 주에 하나씩 해치울 거야: 부가세 자료 모으기, 견적서 보내기, 광고 문구 고치기, 안 쓰는 구독 해지. 끝낸 건 표시하면서 갈게', { use: true, bundle: 'checklist' }, 'checklist'],
  ['d', '가나상사 김 과장(kim@ganasangsa.co.kr)에게 보낼 12월 견적 요청 메일 초안을 써줘. 수량 200개, 납기 12/20', { use: true, bundle: 'draft' }, 'draft'],
  ['i', '가나상사 김 과장(kim@ganasangsa.co.kr)한테 12월 견적 받아야 해. 수량 200개, 납기 12/20. 보내기 전에 내가 고쳐 볼게', { use: true, bundle: 'draft' }, 'draft'],
  ['d', '거래처 미팅 후보 시간: 12/16(화) 14:00 · 12/17(수) 10:00 · 12/18(목) 16:00. 이 중에 고르는 일정 선택지로 보여줘', { use: true, bundle: 'schedule' }, 'schedule'],
  ['i', '거래처랑 미팅 잡아야 해. 가능한 시간은 12/16(화) 14:00, 12/17(수) 10:00, 12/18(목) 16:00이야. 언제로 할지 정하자', { use: true, bundle: 'schedule' }, 'schedule'],
  ['d', '로고 시안 A(파란 원형) · B(검정 글자형) · C(초록 잎 모양) 중 하나를 고르는 선택 버튼으로 물어봐줘', { use: true, bundle: 'choose' }, 'choose'],
  ['i', '로고 시안이 A(파란 원형), B(검정 글자형), C(초록 잎 모양) 세 개야. 셋 중 뭐로 갈지 내가 고를게', { use: true, bundle: 'choose' }, 'choose'],
  ['d', '발표 순서를 내가 순서를 바꾸고 더하고 뺄 수 있는 목록으로 만들어줘: 인사, 11월 결과, 12월 계획, 질의응답', { use: true, bundle: 'edit-list' }, 'edit-list'],
  ['i', '투자사 미팅 발표 순서 초안: 인사, 11월 결과, 12월 계획, 질의응답. 내가 순서를 이리저리 바꿔 보면서 확정할게', { use: true, bundle: 'edit-list' }, 'edit-list'],
  ['d', `${VISIT}\n쌓은 영역 차트로 보여줘`, { use: true, bundle: 'area' }, 'area'],
  ['i', `${VISIT}\n전체 방문이 어느 채널 덕에 늘었는지 달별로 보여줘`, { use: true, bundle: 'area' }, 'area'],
  ['d', `${SUP}\n레이더 차트로 비교해줘`, { use: true, bundle: 'radar' }, 'radar'],
  ['i', `${SUP}\n두 공급처의 강점과 약점을 한눈에 견줘 보고 싶어`, { use: true, bundle: 'radar' }, 'radar'],
  ['d', `${MARGIN}\n매출은 막대, 이익률은 선으로 한 차트에 그려줘`, { use: true, bundle: 'combo' }, 'combo'],
  ['i', `${MARGIN}\n매출은 느는데 이익률은 어떤지 같이 보고 싶어`, { use: true, bundle: 'combo' }, 'combo'],
  ['d', `${FUN}\n깔때기 차트로 보여줘`, { use: true, bundle: 'funnel' }, 'funnel'],
  ['i', `${FUN}\n어느 단계에서 제일 많이 빠지는지 보여줘`, { use: true, bundle: 'funnel' }, 'funnel'],
  ['d', `${COST7}\n트리맵으로 보여줘`, { use: true, bundle: 'treemap' }, 'treemap'],
  ['i', `${COST7}\n비용이 어디에 몰려 있는지 전체 구성을 보여줘`, { use: true, bundle: 'treemap' }, 'treemap'],
  ['d', `${PRICE}\n가격과 판매량을 흩어진 점 그래프로 보여줘`, { use: true, bundle: 'scatter' }, 'scatter'],
  ['i', `${PRICE}\n비쌀수록 덜 팔리는지 가격과 판매량의 관계를 보고 싶어`, { use: true, bundle: 'scatter' }, 'scatter'],
  ['d', `${ORDER}\n열지도로 보여줘`, { use: true, bundle: 'heatmap' }, 'heatmap'],
  ['i', `${ORDER}\n광고를 언제 돌릴지 정하려고. 주문이 몰리는 요일·시간대를 보여줘`, { use: true, bundle: 'heatmap' }, 'heatmap'],
  ['d', `${DEC}\n달력으로 보여줘`, { use: true, bundle: 'calendar' }, 'calendar'],
  ['i', `${DEC}\n12월에 어느 주가 바쁜지 한 달을 한눈에 보고 싶어`, { use: true, bundle: 'calendar' }, 'calendar'],
  ['d', '이번 주 일: 할 일 = 견적 보내기, 세금 자료 모으기 / 하는 중 = 광고 문구 / 끝 = 11월 정산\n칸반 보드로 만들어줘', { use: true, bundle: 'kanban' }, 'kanban'],
  ['i', '이번 주 일: 견적 보내기(아직) · 세금 자료 모으기(아직) · 광고 문구(하는 중) · 11월 정산(끝)\n진행 상태별로 나눠서 내가 옮겨 가며 관리하게 해줘', { use: true, bundle: 'kanban' }, 'kanban'],
  ['d', `${CONTRACT}\n항목과 값을 짝지은 카드로 정리해줘`, { use: true, bundle: 'key-value' }, 'key-value'],
  ['i', `${CONTRACT}\n이 계약 핵심만 정리해줘`, { use: true, bundle: 'key-value' }, 'key-value'],
  ['d', '광고 문구 세 안: A안 "지금 시작하면 첫 달 무료" · B안 "1인 회사를 위한 업무 비서" · C안 "매일 30분을 돌려받으세요"\n각 안을 다듬어서 탭으로 바꿔 보게 해줘', { use: true, bundle: 'tabs' }, 'tabs'],
  ['i', '상세페이지 첫 줄 문구를 세 가지 안으로 써줘. 같은 자리에서 번갈아 보면서 고를 거야. 상품: 1인 회사용 AI 업무 비서, 월 2만 9천 원', { use: true, bundle: 'tabs' }, 'tabs'],
  ['d', `${FAQ}\n질문별로 접었다 펴는 목록으로 만들어줘`, { use: true, bundle: 'accordion' }, 'accordion'],
  ['i', `${FAQ}\n질문마다 답을 자세히 써줘. 고객이 필요한 질문만 펼쳐 읽게`, { use: true, bundle: 'accordion' }, 'accordion'],
  ['d', '우리 회사 특징: B2B · 구독형 · 1인 운영 · 한국 · AI\n꼬리표로 보여줘. 구독형을 짚어줘', { use: true, bundle: 'badges' }, 'badges'],
  ['i', '투자 소개 첫머리에 회사 성격을 짧은 키워드로 한 줄에 보여주고 싶어: B2B, 구독형, 1인 운영, 한국 시장, AI', { use: true, bundle: 'badges' }, 'badges'],
  ['n', `${KPI}\n매출만 얼마야?`, { use: false }],
  ['n', `${SALES}\n11월 매출이 10월보다 늘었어? 예/아니오로`, { use: false }],
  ['n', '이 문구 더 짧게 바꿔줘: 지금 가입하시면 첫 달을 무료로 이용하실 수 있습니다', { use: false }],
  ['n', `${COST7}\n비용 합계만 알려줘`, { use: false }],
  ['n', `${PAY}\n메타 결제는 몇 번이었어?`, { use: false }],
  ['n', '로고 시안 A·B·C 중에 B로 정했어. 괜찮은 선택인지 한 줄로만 말해줘', { use: false }],
  ['n', '견적 요청 메일 제목만 하나 지어줘', { use: false }],
  ['n', "이번 주 할 일이 '견적 보내기' 하나뿐이야. 오전과 오후 중 언제 하면 좋을까?", { use: false }],
  ['n', `${SPEND}\n광고비가 10월보다 얼마나 늘었어?`, { use: false }],
  ['n', '1인 사업자도 부가세 신고를 해야 해? 짧게', { use: false }],
];
const CASES = [...OLD.map((c) => ['old', ...c]), ...NEW.map((c) => ['new', ...c])]; // [group, kind, 문장, 기대, 요소]

// 답 읽기: 부품 = ```ui 블록 수 + media: 사진 수. 자리 = 표 속 사진(table) · 글 옆(side) · 격자(grid) · 카드 나란히(cards) · 목록(list)
function read(text) {
  const blocks = [...text.matchAll(/```ui\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const parsed = blocks.map((b) => ({ raw: b, r: parseUi(b) }));
  let bundles = [], places = [], bad = 0;
  for (const { raw, r } of parsed) {
    if (r.error) { bad++; continue; }
    let j = {}; try { j = JSON.parse(raw); } catch {}
    if (j.bundle) bundles.push(j.bundle);
    for (const c of r.components) if (c.component === 'Chart') bundles.push(`chart:${c.kind}`); // 차트 종류 (묶음·조각 둘 다)
    const kinds = new Set(r.components.map((c) => c.component));
    if (j.bundle === 'people' || (kinds.has('Table') && kinds.has('Image'))) places.push('table');
    if (j.bundle === 'media-text' || (kinds.has('Row') && kinds.has('Image') && !kinds.has('Table'))) places.push('side');
    if (j.bundle === 'gallery' || kinds.has('Grid')) places.push('grid');
    if (j.bundle === 'compare') places.push('cards');
    if (kinds.has('Table') && !kinds.has('Image')) places.push('table');
  }
  const mdImgs = [...text.matchAll(/!\[[^\]]*\]\(media:[^)]+\)/g)].length;
  const mdTable = /(^|\n)\|.*\|\s*\n\|[-:| ]+\|/.test(text); // 답 첫 줄부터 표여도
  if (mdImgs && mdTable) places.push('table');
  if (mdTable && !mdImgs) bundles.push('md-table'); // table 묶음(정렬 표)과 구별
  if (/^\s*[-*] .*!\[/m.test(text)) places.push('list');
  return { blocks: blocks.length, mdImgs, bad, bundles, places, used: blocks.length + mdImgs > 0 };
}
const oneOf = (want, got) => (Array.isArray(want) ? want : [want]).some((w) => got.includes(w));

const SYS = '너는 Acora의 업무 agent다. 주인과 1:1 대화에서 일한다. 너의 마지막 답 글이 그대로 대화에 올라가니 결론부터 짧게 쓴다.\n' + genuiNote({ viz: LEVEL, photos: true, all: ALL })
  + '\n(시험: 사진은 이미 받아 둔 media 번호를 그대로 쓴다. 도구는 쓰지 않는다)';
function ask(prompt) {
  const sys = SYS, t0 = Date.now();
  const args = ['-p', '--output-format', 'json', '--max-turns', '1', '--append-system-prompt', sys, '--disallowedTools', 'Bash,PowerShell,Read,Write,Edit,WebSearch,WebFetch,Agent,Task', ...(MODEL ? ['--model', MODEL] : [])];
  return new Promise((res) => {
    const c = spawn(CLAUDE_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, cwd: fs.mkdtempSync(path.join((process.env.TEMP || '/tmp'), 'genui-eval-')) });
    let out = ''; c.stdout.on('data', (d) => { out += d; });
    c.stdin.end(prompt);
    const t = setTimeout(() => c.kill(), 180000);
    c.on('close', () => { clearTimeout(t); const ms = Date.now() - t0; try { const j = JSON.parse(out); res({ text: String(j.result || ''), cost: j.total_cost_usd || 0, ms }); } catch { res({ text: '', cost: 0, ms, err: out.slice(0, 200) }); } });
  });
}

// --dry 가짜 답: 기대 묶음(없으면 자리에 맞는 묶음)의 목록 예시 하나를 ```ui로. 쓰면 안 됨 = 글만
const PLACE = { table: 'people', side: 'media-text', grid: 'gallery', cards: 'compare' };
function fake(want) {
  if (!want.use) return '글로만 답합니다.';
  const [name, kind] = [want.bundle ?? PLACE[[want.place].flat()[0]] ?? 'metrics'].flat()[0].split(':');
  const ex = BUNDLES.find((b) => b.name === name).example;
  return `요약입니다.\n\`\`\`ui\n${JSON.stringify(kind ? { ...ex, kind } : ex)}\n\`\`\``;
}
function score(group, kind, want, g, text) {
  if (!text) return null; // 호출 실패 (빈 답) = 채점에서 뺌
  if (LEVEL === 'off' || kind === 'n' || want.use === false) return !g.used;
  const strict = group === 'new'; // new: 이름 붙은 묶음만 맞음
  // 마크다운 표는 글 답의 일부라 '부품'은 아니지만, 표를 기대한 old 문장(want에 table)에서는 맞는 답으로 셈 (11-25 1차 채점에서 고침)
  const mdTableOk = !strict && g.bundles.includes('md-table') && [want.bundle, want.place].flat().includes('table');
  if (kind === 'd') return (g.used && (!strict || oneOf(want.bundle, g.bundles))) || mdTableOk;
  if (kind === 'p') return (g.used && oneOf(want.place, g.places)) || mdTableOk;
  return (g.used && (!want.bundle || oneOf(want.bundle, strict ? g.bundles : [...g.bundles, ...g.places]))) || mdTableOk;
}

const pick = CASES.filter(([grp, k]) => (GROUP === 'all' || grp === GROUP) && (!ONLY || k === ONLY)).slice(SKIP, SKIP + N);
const count = (xs) => xs.reduce((m, [grp, k]) => ({ ...m, [`${grp}.${k}`]: (m[`${grp}.${k}`] || 0) + 1 }), {});
console.log(`지시 글 ${SYS.length}자 (--all ${ALL ? '켬' : '끔'}) · 문장 ${pick.length}개`, JSON.stringify(count(pick)), DRY ? '· --dry (Claude 안 부름)' : '');
const rows = [];
for (const [i, [group, kind, prompt, want, el]] of pick.entries()) {
  const a = DRY ? { text: fake(want), cost: 0, ms: 0 } : await ask(prompt), g = read(a.text);
  const ok = score(group, kind, want, g, a.text);
  if (DRY && group === 'new' && want.bundle && score(group, kind, want, read(fake({ use: true, bundle: 'callout' })), 'x')) console.log(`X 틀린 묶음(callout)도 맞다고 셈: ${el} ${kind}`); // 채점 자체 확인
  rows.push({ i, group, kind, el, ok, want, got: g, cost: a.cost, ms: a.ms, prompt: prompt.split('\n').at(-1), text: a.text.slice(0, 3000), err: a.err });
  console.log(`${ok === null ? '-' : ok ? 'O' : 'X'} [${group} ${kind}${el ? ` ${el}` : ''}] ${prompt.split('\n').at(-1).slice(0, 40)} → ui ${g.blocks} 사진 ${g.mdImgs} 묶음 ${g.bundles.join('/') || '-'} 자리 ${g.places.join('/') || '-'}${g.bad ? ` 오류 ${g.bad}` : ''} ${(a.ms / 1000).toFixed(1)}초`);
}
const rate = (k, rs = rows) => { const r = rs.filter((x) => x.kind === k && x.ok !== null); return r.length ? Math.round((100 * r.filter((x) => x.ok).length) / r.length) : null; };
const time = (rs) => { const t = rs.filter((x) => x.ok !== null).map((x) => x.ms).sort((a, b) => a - b); return t.length ? { avg: Math.round(t.reduce((s, x) => s + x, 0) / t.length), med: t[t.length >> 1] } : null; };
const by = (grp) => rows.filter((x) => x.group === grp);
const els = {}; // 요소마다 직접·간접 맞았는지
for (const x of rows) if (x.el) (els[x.el] ||= {})[x.kind] = x.ok;
const blocks = rows.reduce((s, x) => s + x.got.blocks, 0), bad = rows.reduce((s, x) => s + x.got.bad, 0);
const sum = { level: LEVEL, group: GROUP, all: ALL, model: MODEL || '(기본)', n: rows.length, used: rows.filter((x) => x.got.used).length, d: rate('d'), i: rate('i'), p: rate('p'), n_ok: rate('n'), formatErr: blocks ? Math.round((100 * bad) / blocks) : 0, cost: +rows.reduce((s, x) => s + x.cost, 0).toFixed(3),
  old: { d: rate('d', by('old')), i: rate('i', by('old')), p: rate('p', by('old')), n_ok: rate('n', by('old')), time: time(by('old')) },
  new: { d: rate('d', by('new')), i: rate('i', by('new')), n_ok: rate('n', by('new')), time: time(by('new')) }, els };
const pass = LEVEL === 'off' ? sum.used === 0 : (sum.n_ok ?? 100) >= 90 && (sum.d ?? 100) >= 95 && (sum.i ?? 100) >= 70 && (sum.p ?? 100) >= 70 && sum.formatErr <= 2;
console.log(JSON.stringify(sum), pass ? 'PASS' : 'FAIL');
if (!DRY) {
  fs.mkdirSync(path.join(import.meta.dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(import.meta.dirname, 'out', `genui_eval_${LEVEL}_${GROUP}${ALL ? '_all' : ''}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`), JSON.stringify({ sum, rows }, null, 1));
}
process.exit(pass ? 0 : 1);
