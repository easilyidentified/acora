// 공식 workflow 꾸러미 만들기: node workflows/make-official.mjs → workflows/built/<id>/<version>/workflow.json
// 규격: shared/wfpack.mjs · 시간은 실측 전 추정 (H단계에서 진짜 Claude 3회 측정 후 교체)
import fs from 'node:fs';
import path from 'node:path';
import { checkPack } from '../shared/wfpack.mjs';

const OUT = path.join(import.meta.dirname, 'built');
const q = (text) => ({ type: 'query', text });
const ban = (text) => ({ type: 'ban', text });
const blank = (label, text = '') => ({ type: 'blank', label, text });
const step = (id, name, est, items, extra = {}) => ({ id, kind: 'step', name, est, items, ...extra });
const line = (nodes) => nodes.slice(1).map((n, i) => ({ from: [nodes[i].id, 'out'], to: [n.id, 'in'] }));
const RO = [['고른 파일 읽기', true], ['새 파일 만들기', true], ['파일 옮기기·지우기', false], ['인터넷 접속', false], ['보내기·게시', false]];
const ui = (j) => '```ui\n' + JSON.stringify(j) + '\n```';
const ex = (parts) => parts.join('\n\n'); // 결과물 예시: 화면 패널 미리보기 + 바로 써보기 때 마지막 단계에 '결과물 틀'(레퍼런스)로 붙음 (server/agents/workspace.mjs wf-start)
const NET = [['인터넷 검색·읽기', true], ['새 파일 만들기', true], ['파일 옮기기·지우기', false], ['매매·보내기·게시', false]];

const PACKS = [
  {
    id: 'acora.meeting-todo', rank: 1, title: '회의록 → 할 일 정리', summary: '회의록에서 결정과 할 일을 뽑아 담당·기한이 붙은 표와 공유용 요약을 만듦',
    rec: true, time: { min: 1, max: 3 }, does: RO, result: { cols: ['할 일', '담당', '기한'], kind: 'table' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '결정', value: '3' }, { label: '할 일', value: '6' }, { label: '담당 미정', value: '1' }] }),
  '| 할 일 | 담당 | 기한 | 근거 |\n|---|---|---|---|\n| 3분기 예산안 초안 | 김지원 | 7/12 | "예산안은 지원 님이 다음 주 금요일까지" |\n| 고객 인터뷰 5건 일정 | 박서준 | 7/15 | "인터뷰는 서준 님이 맡기로" |\n| 가격 정책 비교표 | 미정 | 미정 | "가격 비교는 다음에 정하기로" |',
  '**공유용 요약**\n- 3분기 예산안 초안 7/12까지\n- 고객 인터뷰 5건 진행 확정\n- 가격 정책 담당은 다음 회의에서 결정',
  ui({ bundle: 'callout', tone: 'warn', title: '확인 필요', text: '담당·기한 미정 1건: 가격 정책 비교표' }),
  '저장: `회의록_할일.xlsx`',
]) },
    nodes: [
      step('read', '회의록 읽기', 20, [blank('회의록', ''), q('위 회의록(파일 경로면 그 파일을 읽고, 글이면 그대로)을 끝까지 읽고 참석자·안건·결정 사항을 파악한다.')]),
      step('pick', '결정·할 일 뽑기', 60, [q('결정 사항과 할 일을 모두 뽑는다. 할 일마다 담당·기한·근거 문장을 붙인다.'), ban('회의록에 없는 담당·기한 지어내기 (없으면 "미정")')]),
      step('out', '할 일 표', 40, [q('할 일 표를 엑셀(xlsx)로 회의록과 같은 폴더에 저장하고(열: 할 일·담당·기한·근거), 대화에는 표와 3줄 공유용 요약을 보여 준다.')]),
    ],
  },
  {
    id: 'acora.doc-summary', rank: 2, title: '긴 문서·계약서 요약', summary: 'PDF·Word 문서의 핵심 조항·기한·금액·위험을 쪽수와 함께 1쪽으로 요약',
    rec: true, time: { min: 2, max: 5 }, does: RO, result: { cols: ['조항', '내용', '쪽'], kind: 'doc' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '계약 기간', value: '2년' }, { label: '금액', value: '월 450만 원' }, { label: '해지 통보', value: '90일 전' }] }),
  '| 조항 | 내용 | 쪽 |\n|---|---|---|\n| 제3조 계약 기간 | 2026.8.1부터 2년, 자동 갱신 | 3 |\n| 제7조 대금 | 월 450만 원, 매월 10일 지급 | 5 |\n| 제12조 해지 | 만료 90일 전 서면 통보 | 12 |',
  ui({ bundle: 'callout', tone: 'warn', title: '주의할 점', text: '자동 갱신(12쪽) · 위약금 3개월분(14쪽) · 상대방 일방 단가 인상 가능(9쪽)' }),
  '저장: `계약서_요약.docx`',
]) },
    nodes: [
      step('read', '구조 파악', 40, [blank('문서', ''), q('위 문서 파일을 읽고 목차·구성(장·조항)을 파악한다.')]),
      step('key', '조항·기한·금액·위험', 120, [q('핵심 조항, 날짜·기한, 금액, 상대방 의무, 나에게 불리하거나 주의할 조항을 뽑는다. 항목마다 쪽수를 붙인다.'), ban('쪽수 없는 인용, 문서에 없는 내용 추측')]),
      step('out', '1쪽 요약', 60, [q('1쪽 요약을 Word(docx)로 문서와 같은 폴더에 저장하고, 대화에는 요약 표(조항·내용·쪽)와 주의할 점 3가지를 보여 준다.')]),
    ],
  },
  {
    id: 'acora.folder-plan', rank: 3, title: '폴더 구조 제안·만들기', summary: '폴더를 훑어 업무에 맞는 폴더 구조와 이름 규칙을 제안하고, 확인 후 빈 폴더만 만듦',
    rec: true, time: { min: 2, max: 4 }, does: [['폴더 목록 읽기', true], ['새 빈 폴더 만들기', true], ['파일 옮기기·지우기', false], ['인터넷 접속', false]], result: { cols: ['폴더', '넣을 것', '이름 규칙'], kind: 'table' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '만든 폴더', value: '12' }, { label: '옮긴 파일', value: '0' }] }),
  '```\n업무/\n├─ 01_계약/\n│  ├─ 진행중/\n│  └─ 완료/\n├─ 02_재무/\n│  ├─ 세금계산서/\n│  └─ 영수증/\n└─ 03_고객/\n```',
  '| 폴더 | 넣을 것 | 이름 규칙 |\n|---|---|---|\n| 01_계약/진행중 | 서명 전 계약서 | 날짜_상대방_계약명 |\n| 02_재무/영수증 | 경비 영수증 | 날짜_가게_금액 |',
]) },
    nodes: [
      step('scan', '지금 폴더 훑기', 40, [blank('폴더', ''), blank('업무 종류', ''), q('위 폴더의 하위 폴더·파일 목록을 읽고 파일 종류·날짜 분포를 정리한다.')]),
      step('plan', '구조안·이름 규칙', 60, [q('업무 종류에 맞는 폴더 구조(최대 3단)와 파일 이름 규칙을 표로 제안한다.')], { pause: true }),
      step('make', '빈 폴더 만들기', 30, [q('확인받은 구조대로 새 빈 폴더만 만들고 만든 목록을 보여 준다.'), ban('기존 파일 옮기기·이름 바꾸기·지우기')]),
    ],
  },
  {
    id: 'acora.duplicate-report', rank: 8, title: '중복 파일 찾기', summary: '폴더에서 내용이 같은 파일을 찾아 중복 보고서를 만듦 (지우지 않음)',
    rec: false, unit: '1,000개', time: { min: 2, max: 5 }, does: [['파일 목록·내용 읽기', true], ['보고서 파일 만들기', true], ['파일 옮기기·지우기', false], ['인터넷 접속', false]], result: { cols: ['파일', '같은 파일', '크기'], kind: 'table' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '중복 묶음', value: '14' }, { label: '중복 파일', value: '31' }, { label: '아낄 용량', value: '2.3GB' }] }),
  '| 파일 | 같은 파일 | 크기 |\n|---|---|---|\n| 사진/IMG_0412.jpg | 다운로드/IMG_0412 (1).jpg | 4.1MB |\n| 문서/제안서_v3.pptx | 바탕화면/제안서_최종.pptx | 18MB |',
  ui({ bundle: 'callout', tone: 'info', title: '지운 파일 없음', text: '보고서만 만들었어요. 지울지는 직접 정해 주세요.' }),
  '저장: `중복_보고서.xlsx`',
]) },
    nodes: [
      step('scan', '파일 목록', 60, [blank('폴더', ''), q('위 폴더(하위 포함)의 파일 목록과 크기를 모은다. 크기가 같은 것끼리 묶는다.')]),
      step('hash', '내용 비교', 90, [q('크기가 같은 파일끼리 해시(SHA-256)로 내용을 비교해 진짜 중복 묶음을 찾는다.'), ban('파일 지우기·옮기기')]),
      step('out', '중복 보고서', 40, [q('중복 묶음 표(파일·같은 파일·크기)와 아낄 수 있는 용량을 보고서(xlsx)로 폴더에 저장하고 대화에 요약한다.')]),
    ],
  },
  {
    id: 'acora.receipt-expense', rank: 7, title: '영수증 → 경비 엑셀', summary: '영수증 사진·PDF를 읽어 날짜·가게·금액·분류가 있는 경비 엑셀을 만듦',
    rec: false, unit: '20장', time: { min: 4, max: 8 }, does: [['영수증 파일 읽기', true], ['새 엑셀 만들기', true], ['원본 옮기기·지우기', false], ['인터넷 접속', false]], result: { cols: ['날짜', '가게', '금액'], kind: 'table' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '영수증', value: '18장' }, { label: '합계', value: '412,300원' }, { label: '확인 필요', value: '2건' }] }),
  ui({ bundle: 'chart', kind: 'pie', title: '분류별 합계', labels: ['식비', '교통', '소모품'], series: [{ name: '금액', values: [238000, 96300, 78000] }] }),
  '| 날짜 | 가게 | 금액 | 분류 |\n|---|---|---|---|\n| 7/2 | 김밥천국 역삼점 | 12,000원 | 식비 |\n| 7/3 | 카카오T | 18,400원 | 교통 |\n| 7/5 | (흐림) | 확인 필요 | 소모품 |',
  ui({ bundle: 'callout', tone: 'ok', title: '검산', text: '분류별 합계와 행 합이 같음 (412,300원)' }),
  '저장: `경비_7월.xlsx`',
]) },
    nodes: [
      step('read', '영수증 읽기', 180, [blank('영수증 폴더', ''), blank('기간', ''), q('위 폴더의 영수증 사진·PDF를 하나씩 읽어 날짜·가게·금액·결제 수단을 뽑는다. 기간 밖은 뺀다.')]),
      step('sort', '분류·합계', 60, [q('식비·교통·소모품 등으로 분류하고 분류별 합계를 낸다. 확신이 낮은 행은 표시한다.'), ban('읽지 못한 금액 추측 (빈칸 + 확인 필요)')]),
      step('out', '경비 엑셀', 40, [q('경비 엑셀(xlsx)을 폴더에 저장하고, 합계가 행 합과 맞는지 검산 결과와 함께 대화에 요약한다.')]),
    ],
  },
  {
    id: 'acora.morning-brief', rank: 4, title: '보유 종목 아침 브리핑', summary: '보유 종목마다 전일 종가·공시·뉴스를 출처와 함께 3줄로 정리',
    industries: ['invest'], rec: true, unit: '5종목', time: { min: 2, max: 4 }, does: NET, result: { cols: ['종목', '종가', '3줄'], kind: 'cards' , ex: ex([
  '기준 7/10 08:30 · 투자 권유 아님',
  ui({ bundle: 'metrics', items: [{ label: '삼성전자', value: '71,200원', delta: '-1.2%' }, { label: 'NVIDIA', value: '$121.4', delta: '+2.8%' }, { label: 'SK하이닉스', value: '198,500원', delta: '+0.5%' }] }),
  '### 삼성전자\n- 전일 종가 71,200원 (-1.2%), 외국인 3일 연속 순매도\n- 공시: 자기주식 취득 결과 보고 (7/9)\n- 뉴스: HBM3E 12단 고객사 인증 지연 보도\n\n출처: [KRX](https://data.krx.co.kr) · [DART](https://dart.fss.or.kr)',
  '### SK하이닉스\n- 새 소식 없음',
]) },
    nodes: [
      step('get', '종가·공시·뉴스', 90, [blank('보유 종목', ''), q('종목마다 전일 종가·등락률(기준 시각 표기), 최근 24시간 공시(국내 DART 전자공시·미국 EDGAR), 주요 뉴스 5건 이내를 웹에서 찾는다. 숫자마다 출처 주소를 남긴다.'), ban('출처 없는 숫자, 기억 속 숫자')]),
      step('write', '종목별 3줄', 60, [q('종목마다 무슨 일이 있었는지·숫자·출처를 3줄로 쓴다. 소식이 없으면 "새 소식 없음"으로 둔다.'), ban('매수·매도 의견, 목표가, 추천')]),
      step('check', '숫자 대조', 30, [q('3줄 속 숫자를 찾은 원자료와 다시 대조하고, 틀린 것은 고친다. 맨 위에 기준 시각과 "투자 권유 아님" 한 줄을 둔다.')]),
    ],
  },
  {
    id: 'acora.company-memo', rank: 6, title: '회사 첫 검토 메모', summary: '상장사 하나의 개요·재무 3년·공시·뉴스·실사 질문을 1장 메모로',
    industries: ['pe', 'invest'], rec: true, time: { min: 4, max: 8 }, does: NET, result: { cols: ['항목', '내용', '출처'], kind: 'doc' , ex: ex([
  ui({ bundle: 'metrics', items: [{ label: '매출 (2025)', value: '1.82조', delta: '+12%' }, { label: '영업이익률', value: '8.4%' }, { label: '부채비율', value: '96%' }] }),
  ui({ bundle: 'chart', kind: 'bar', title: '재무 3년 (억 원)', labels: ['2023', '2024', '2025'], series: [{ name: '매출', values: [14800, 16250, 18200] }, { name: '영업이익', values: [1020, 1290, 1530] }] }),
  ui({ bundle: 'steps', items: [{ date: '2025.3', title: '최대주주 변경', text: '창업자 → 사모펀드 A' }, { date: '2025.9', title: '유상증자 300억', text: '시설 투자 목적' }] }),
  '**실사 질문**\n1. 2025년 매출 증가분 중 신규 고객 비중\n2. 유상증자 자금 집행 현황\n3. 상위 3개 고객 매출 집중도',
  ui({ bundle: 'callout', tone: 'info', title: '데이터 한계', text: '2025년은 반기보고서 기준, 뉴스는 최근 12개월 9건' }),
  '저장: `회사명_첫검토메모.docx`',
]) },
    nodes: [
      step('find', '회사 확인', 30, [blank('회사명', ''), q('위 회사를 DART 전자공시(dart.fss.or.kr)에서 찾는다. 이름이 같은 회사가 여럿이면 목록을 보여 주고 멈춘다.')], { pause: true }),
      step('get', '공시·재무·뉴스', 180, [q('최근 3년 사업보고서의 매출·영업이익·순이익·부채비율, 최근 12개월 주요 공시(유상증자·최대주주 변경·감사의견 등), 뉴스 8~10건을 모은다. 숫자마다 기준일·출처 주소.'), ban('추정 재무, 출처 없는 숫자')]),
      step('memo', '1장 메모', 120, [q('개요 3줄 · 재무 3년 표 · 공시 이벤트 · 뉴스/산업 · 강점·약점 · 실사 질문 5~7개 · 데이터 한계 한 줄로 메모를 쓰고 Word(docx)로 저장한다.')]),
    ],
  },
  {
    id: 'acora.market-blog', rank: 5, title: '이번 주 시황 → 블로그 글', summary: '주제의 이번 주 지표·뉴스를 모아 출처가 붙은 블로그 초안과 제목 3안을 만듦',
    industries: ['blog', 'creator'], rec: true, time: { min: 5, max: 10 }, does: [['인터넷 검색·읽기', true], ['새 파일 만들기', true], ['게시', false]], result: { cols: ['숫자', '출처', '기준일'], kind: 'doc' , ex: ex([
  '**제목 3안**\n1. 금리 동결 3개월째, 시장은 이미 인하를 보고 있다\n2. 이번 주 채권 시장이 말해 주는 것\n3. 숫자 3개로 보는 이번 주 금리',
  ui({ bundle: 'metrics', items: [{ label: '미국 10년물', value: '4.21%', delta: '-0.12%p' }, { label: '기준금리', value: '3.50%' }, { label: '원/달러', value: '1,382원', delta: '+0.4%' }] }),
  ui({ bundle: 'chart', kind: 'line', title: '미국 10년물 금리 (3개월)', labels: ['4월', '5월', '6월', '7월'], series: [{ name: '10년물', values: [4.48, 4.39, 4.33, 4.21] }] }),
  '| 숫자 | 출처 | 기준일 |\n|---|---|---|\n| 10년물 4.21% | [FRED DGS10](https://fred.stlouisfed.org/series/DGS10) | 7/9 |',
  '초안 저장: `2026-07-10_금리.md` (2,140자) · 투자 권유 아님',
]) },
    nodes: [
      step('get', '지표·뉴스 모으기', 180, [blank('주제', ''), blank('지난 글 (선택)', ''), q('주제와 관련된 최근 3개월 지표(FRED 등 공개 자료)와 이번 주 뉴스 5~8건을 모은다. 숫자마다 기준일·출처 주소.')]),
      step('pick', '핵심 3가지', 120, [q('이번 주 핵심 3가지를 숫자 1개 + 원인 1개씩으로 정리하고, 추이 차트 1~2개를 만든다.')]),
      step('write', '초안', 180, [q('제목 3안과 1,500~2,500자 초안(소제목 3개, 출처 표, "투자 권유 아님" 문구)을 쓰고 md 파일로 저장한다. 지난 글이 있으면 그 말투를 따른다.'), ban('출처 없는 숫자, 자동 게시, 매매 권유')]),
    ],
  },
];

let n = 0;
for (const p of PACKS) {
  const { nodes, ...rest } = p;
  const m = { version: '1.0.0', industries: [], setup: [], author: '', ...rest, plan: { nodes: nodes.map((x, i) => ({ ...x, pos: { x: i * 300, y: 0 } })), edges: line(nodes) } };
  const c = checkPack(m, { official: true });
  if (c.error) throw new Error(`${p.id}: ${c.error}`);
  const dir = path.join(OUT, p.id, m.version);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'workflow.json'), JSON.stringify(m, null, 2) + '\n');
  n++;
}
console.log(`공식 workflow ${n}개`);
