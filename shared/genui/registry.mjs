// AI 요소 목록 원본 하나 (D9, build-v3-tailwind-viz-plan T5 V1). 서버 지시 글(server/genui.mjs) · 화면 허용 목록(src/genui/expand.js) · 상자(src/genui/Box.jsx)가 여기서 읽음
// 항목 = name · ai(AI에게 알리는지) · label(묶음 이름, 지시 글 머리) · format(AI용 한 줄 형식) · when(언제 쓰는지) · example(```ui 안 JSON 그대로, 시험이 화면 검사로 돌려 봄) · box
// box: save = 상자 + 전체 화면 + 아티팩트로 저장 · full = 상자 + 전체 화면 · plain = 제목 상자만 (주인이 누르는 요소, 시안 Budget·Todo) · bare = 상자 없이 (숫자·강조 상자처럼 글 사이에 놓이는 것)
// 주인이 누르는 요소(T5 V5): 체크·고친 값 = 대화마다 요소 상태(서버 conv.uiState) · [정하기]·[보내기 요청]만 대화에 말로 남음 (acora-ui-action). 요소가 직접 실행하지 않음 (ai-elements-design-v0 1절)
// 화면은 그릴 줄 알지만 AI에게 알리지 않는 것 (ai:false): workflow(통로 = workflow_draft 도구, 11-28) · form(통로 = ask_user 질문 카드, v6 U7a)
// T5 V7 더 많은 요소 13: V8 진짜 재기(12-14, 104/108문장)에서 직접·간접 둘 다 통과한 12개는 ai:true, area만 ai:false (화면은 그림)
//   요청 목록 중 donut = chart kind pie(가운데 빈 원) · timeline = steps 묶음이 이미 맡음 (같은 일에 길 하나)

const root = (component, props, more = []) => ({ components: [{ id: 'root', component, ...props }, ...more] });
const plan = { nodes: [{ id: 's0', kind: 'step', name: '조사', items: [{ type: 'query', text: '경쟁사 가격 모으기' }] }], edges: [] };

// B층 조각 (A2UI). 순서 = 지시 글 순서
export const PARTS = [
  { name: 'Text', ai: true, format: '{"text":"마크다운","variant":"body|caption"}', box: 'bare', example: root('Text', { text: '**요약** 3분기 매출이 늘었어요' }) },
  { name: 'Image', ai: true, format: '{"url":"media:<번호>","description":"설명","variant":"avatar|smallFeature|mediumFeature|largeFeature"}', box: 'bare', example: root('Image', { url: 'media:mabc1234', description: '연사 사진', variant: 'mediumFeature' }) },
  { name: 'Row', ai: true, format: '{"children":[id...],"align":"center"}', when: '좌우, 자식에 "weight":1·2로 비율', box: 'save',
    example: root('Row', { children: ['a', 'b'], align: 'center' }, [{ id: 'a', component: 'Text', text: '왼쪽', weight: 1 }, { id: 'b', component: 'Text', text: '오른쪽', weight: 2 }]) },
  { name: 'Column', ai: true, format: '{"children":[id...]}', box: 'save', example: root('Column', { children: ['a', 'b'] }, [{ id: 'a', component: 'Text', text: '위' }, { id: 'b', component: 'Text', text: '아래' }]) },
  { name: 'Card', ai: true, format: '{"child":id}', box: 'save', example: root('Card', { child: 'a' }, [{ id: 'a', component: 'Text', text: '카드 안 글' }]) },
  { name: 'List', ai: true, format: '{"children":[id...]}', box: 'save', example: root('List', { children: ['a', 'b'] }, [{ id: 'a', component: 'Text', text: '첫째' }, { id: 'b', component: 'Text', text: '둘째' }]) },
  { name: 'Divider', ai: true, format: '{}', box: 'bare', example: root('Divider', {}) },
  { name: 'Table', ai: true, format: '{"header":["사진","이름"],"columns":2,"cells":[id...]}', when: '칸 id를 줄 순서로 편 한 목록, 칸에 아무 조각', box: 'save',
    example: root('Table', { header: ['이름', '지역'], columns: 2, cells: ['a', 'b', 'c', 'd'] }, [{ id: 'a', component: 'Text', text: '가나상사' }, { id: 'b', component: 'Text', text: '서울' }, { id: 'c', component: 'Text', text: '다라무역' }, { id: 'd', component: 'Text', text: '부산' }]) },
  { name: 'Grid', ai: true, format: '{"columns":3,"children":[id...]}', box: 'save', example: root('Grid', { columns: 2, children: ['a', 'b'] }, [{ id: 'a', component: 'Text', text: '하나' }, { id: 'b', component: 'Text', text: '둘' }]) },
  { name: 'Metric', ai: true, format: '{"label":"조회 중앙값","value":"193","delta":"+12%"}', box: 'bare', example: root('Metric', { label: '조회 중앙값', value: '193', delta: '+12%' }) },
  { name: 'Link', ai: true, format: '{"title":"제목","url":"https://…","site":"사이트","summary":"한 줄"}', box: 'bare', example: root('Link', { title: '출처', url: 'https://example.com/a', site: 'example.com', summary: '한 줄' }) },
  { name: 'Callout', ai: true, format: '{"tone":"warn","title":"제목","text":"내용"}', box: 'bare', example: root('Callout', { tone: 'warn', title: '주의', text: '시트 쓰기 권한이 없어요' }) },
  { name: 'Chart', ai: true, format: '{"kind":"bar","labels":[...],"series":[...]}', box: 'save', example: root('Chart', { kind: 'bar', labels: ['1월', '2월'], series: [{ name: '매출', values: [3, 5] }] }) },
  { name: 'Workflow', ai: false, box: 'bare', example: root('Workflow', { title: '리서치', plan }) },
  // 묶음 전용 조각 (T5 V4·V5): AI는 묶음으로만 냄 (ai:false = 조각 목록에 알리지 않음)
  { name: 'SortTable', ai: false, box: 'save', example: root('SortTable', { title: '결제', columns: ['날짜', '금액'], rows: [['11/02', 38], ['11/09', 12]] }) },
  { name: 'PickNumber', ai: false, box: 'plain', example: root('PickNumber', { title: '예산', min: 0, max: 100, step: 5, value: 50 }) },
  { name: 'Checklist', ai: false, box: 'plain', example: root('Checklist', { title: '할 일', items: ['자료 모으기', '보내기'] }) },
  { name: 'Draft', ai: false, box: 'plain', example: root('Draft', { title: '메일 초안', to: 'kim@example.com', subject: '견적', body: '안녕하세요' }) },
  { name: 'EditList', ai: false, box: 'plain', example: root('EditList', { title: '목록', items: ['하나', '둘'] }) },
  { name: 'Choose', ai: false, box: 'bare', example: root('Choose', { title: '어느 쪽?', options: [{ label: 'A' }, { label: 'B' }] }) },
  { name: 'KeyValue', ai: false, box: 'save', example: root('KeyValue', { title: '계약', items: [['상대', '가나상사'], ['기간', '1년']] }) },
  { name: 'Badges', ai: false, box: 'bare', example: root('Badges', { items: ['AI', '로봇'], highlight: 'AI' }) },
  { name: 'Tabs', ai: false, box: 'save', example: root('Tabs', { labels: ['요약', '자세히'], children: ['a', 'b'] }, [{ id: 'a', component: 'Text', text: '짧게' }, { id: 'b', component: 'Text', text: '길게' }]) },
  { name: 'Accordion', ai: false, box: 'save', example: root('Accordion', { labels: ['질문 1', '질문 2'], children: ['a', 'b'] }, [{ id: 'a', component: 'Text', text: '답 1' }, { id: 'b', component: 'Text', text: '답 2' }]) },
  { name: 'Kanban', ai: false, box: 'save', example: root('Kanban', { title: '일', columns: [{ title: '할 일', items: ['견적'] }, { title: '끝', items: [] }] }) },
  { name: 'Calendar', ai: false, box: 'save', example: root('Calendar', { title: '12월', month: '2026-12', events: [{ date: '2026-12-16', title: '마감' }] }) },
];

// C층 묶음. 순서 = 지시 글 순서
export const BUNDLES = [
  { name: 'people', ai: true, label: '사람 명단', format: '{"bundle":"people","rows":[{"photo":"media:<번호>","name":"이름","org":"소속","note":"한 줄"}]}', when: '여러 사람의 얼굴이 정보일 때 (연사·후보자). 1명이면 쓰지 않음', box: 'save',
    example: { bundle: 'people', rows: [{ photo: 'media:mabc1234', name: '김민준', org: '서울대', note: '생성형 AI' }, { photo: 'media:mabc1235', name: '이서연', org: 'KAIST', note: '로봇' }] } },
  { name: 'media-text', ai: true, label: '글 옆 사진', format: '{"bundle":"media-text","photo":"media:<번호>","title":"제목","text":"마크다운 설명","side":"left|right"}', when: '한 대상을 사진과 설명으로 소개. 사진이 꾸밈이면 쓰지 않음', box: 'save',
    example: { bundle: 'media-text', photo: 'media:mabc1236', title: '갤럭시 폴드8', text: '펼친 두께 3.9mm', side: 'left' } },
  { name: 'gallery', ai: true, label: '사진 격자', format: '{"bundle":"gallery","columns":3,"items":[{"photo":"media:<번호>","caption":"이름"}]}', when: '2~8개를 생김새로 훑어볼 때. 순서·비교가 핵심이면 표로', box: 'save',
    example: { bundle: 'gallery', columns: 3, items: [{ photo: 'media:mabc1240', caption: '가' }, { photo: 'media:mabc1241', caption: '나' }, { photo: 'media:mabc1242', caption: '다' }] } },
  { name: 'compare', ai: true, label: '비교', format: '{"bundle":"compare","items":[{"title":"A","photo":"media:<번호>(선택)","rows":[["가격","239만 원"],["두께","3.9mm"]]}]}', when: '2~3개를 같은 기준으로. 4개 넘으면 표로', box: 'save',
    example: { bundle: 'compare', items: [{ title: 'A', rows: [['가격', '239만 원'], ['두께', '3.9mm']] }, { title: 'B', rows: [['가격', '199만 원'], ['두께', '5.1mm']] }] } },
  { name: 'metrics', ai: true, label: '숫자 묶음', format: '{"bundle":"metrics","items":[{"label":"조회 중앙값","value":"193","delta":"+17%"}]}', when: '결론을 받치는 핵심 숫자 2~4개. 숫자가 1개거나 근거가 추정이면 글로', box: 'bare',
    example: { bundle: 'metrics', items: [{ label: '게시물', value: '412' }, { label: '조회 중앙값', value: '193', delta: '+17%' }] } },
  { name: 'steps', ai: true, label: '단계·타임라인', format: '{"bundle":"steps","items":[{"date":"1/6(선택)","title":"개막","text":"설명(선택)","photo":"media:<번호>(선택)"}]}', when: '순서·날짜가 핵심일 때. 순서 없는 나열이면 목록으로', box: 'save',
    example: { bundle: 'steps', items: [{ date: '1/6', title: '개막', text: '라스베가스' }, { date: '1/9', title: '폐막' }] } },
  { name: 'callout', ai: true, label: '강조 상자', format: '{"bundle":"callout","tone":"warn|info|ok","title":"제목","text":"내용"}', when: '꼭 봐야 할 경고·결정 1개. 일반 요약에는 쓰지 않음', box: 'bare',
    example: { bundle: 'callout', tone: 'warn', title: '주의', text: '시트 쓰기 권한이 없어요' } },
  { name: 'chart', ai: true, label: '차트', format: '{"bundle":"chart","kind":"bar|line|share|pie","title":"제목","labels":["광고","구독"],"series":[{"name":"11월","values":[120,40]}],"compare":{"name":"10월","values":[82,45]},"highlight":"광고"}', when: 'bar = 항목끼리 비교(compare = 지난 기간 겹 막대, 선택) · line = 시간 추이 · share = 전체 중 비중(series 하나). highlight = 짚을 항목 하나(선택, 없으면 강조 없음)', box: 'save',
    example: { bundle: 'chart', kind: 'bar', title: '11월 항목별 사용', labels: ['광고', '구독', '식비'], series: [{ name: '11월', values: [120, 40, 65] }], compare: { name: '10월', values: [82, 45, 60] }, highlight: '광고' } },
  { name: 'table', ai: true, label: '표', format: '{"bundle":"table","title":"제목","columns":["날짜","어디","금액"],"rows":[["11/02","광고 A",38]]}', when: '줄이 여럿인 기록(거래·목록)을 정렬해 볼 때. 칸 값은 글 또는 숫자. 사진이 정보인 사람 명단은 people', box: 'save',
    example: { bundle: 'table', title: '11월 광고 결제', columns: ['날짜', '어디', '금액'], rows: [['11/02', '광고 A', 38], ['11/09', '광고 B', 12], ['11/16', '광고 A', 41]] } },
  { name: 'pick-number', ai: true, label: '값 고르기', format: '{"bundle":"pick-number","title":"12월 광고 예산","min":40,"max":150,"step":5,"value":90,"unit":"만 원","base":{"label":"11월","value":82}}', when: '주인이 숫자 하나를 정할 때 (예산·목표). 끌어서 고르고 [정하기]를 누르면 값이 대화로 옴. base = 비교할 값(선택)', box: 'plain',
    example: { bundle: 'pick-number', title: '12월 광고 예산', min: 40, max: 150, step: 5, value: 90, unit: '만 원', base: { label: '11월', value: 82 } } },
  { name: 'checklist', ai: true, label: '할 일', format: '{"bundle":"checklist","title":"이번 주 할 일","items":["한도 확인","구독 정리"]}', when: '주인이 하나씩 해 나갈 일. 체크는 이 대화에 남음', box: 'plain',
    example: { bundle: 'checklist', title: '이번 주 할 일', items: ['광고 플랫폼 A 자동 충전 한도 확인', '안 쓰는 구독 정리', '12월 예산을 장부에 적기'] } },
  { name: 'draft', ai: true, label: '메일·메시지 초안', format: '{"bundle":"draft","title":"메일 초안","to":"받는 사람","subject":"제목(메일만)","body":"본문"}', when: '보내기 전에 주인이 고칠 메일·메시지. [보내기 요청]을 누르면 고친 값이 대화로 옴 → 그때 평소 권한 흐름으로 보냄 (요소가 보내지 않음)', box: 'plain',
    example: { bundle: 'draft', title: '메일 초안', to: 'kim@example.com', subject: '12월 견적 요청', body: '안녕하세요.\n12월 견적을 부탁드립니다.' } },
  { name: 'schedule', ai: true, label: '일정 고르기', format: '{"bundle":"schedule","title":"회의 시간","options":["12/16(화) 14:00","12/17(수) 10:00"]}', when: '후보 시간 중 하나를 고르거나 직접 적게 할 때', box: 'bare',
    example: { bundle: 'schedule', title: '회의 시간', options: ['12/16(화) 14:00', '12/17(수) 10:00'] } },
  { name: 'choose', ai: true, label: '고르기', format: '{"bundle":"choose","title":"질문","options":["A","B"],"multi":false}', when: '대화 흐름 속 짧은 고르기 (multi = 여럿). 답을 받아야 다음 일을 할 수 있으면 ask_user', box: 'bare',
    example: { bundle: 'choose', title: '어느 안으로 갈까요?', options: ['A안', 'B안'], multi: false } },
  { name: 'edit-list', ai: true, label: '고치는 목록', format: '{"bundle":"edit-list","title":"장보기 목록","items":["우유","빵"]}', when: '주인이 항목을 더하고·지우고·순서를 바꿔 정할 목록. [정하기]를 누르면 목록이 대화로 옴', box: 'plain',
    example: { bundle: 'edit-list', title: '발표 순서', items: ['인사', '지난달 결과', '12월 계획'] } },
  // T5 V7 더 많은 요소: V8 진짜 재기(12-14) 직접·간접 둘 다 통과한 12개만 ai:true, area는 간접 실패로 ai:false. 차트 7 = Chart 조각 · 나머지 = 묶음 전용 조각
  { name: 'area', ai: false, label: '쌓은 영역', format: '{"bundle":"area","title":"제목","labels":["1월","2월"],"series":[{"name":"검색","values":[30,42]},{"name":"광고","values":[12,20]}]}', when: '여러 계열이 시간에 따라 쌓여 전체를 이룰 때. 계열이 하나면 chart line', box: 'save',
    example: { bundle: 'area', title: '채널별 방문', labels: ['9월', '10월', '11월'], series: [{ name: '검색', values: [30, 42, 51] }, { name: '광고', values: [12, 20, 26] }, { name: '직접', values: [8, 9, 11] }] } },
  { name: 'radar', ai: true, label: '레이더', format: '{"bundle":"radar","title":"제목","labels":["가격","품질","속도"],"series":[{"name":"A","values":[4,5,3]}],"compare":{"name":"B","values":[3,4,5]}}', when: '한 대상을 3~8개 기준 점수로 볼 때. compare = 견줄 대상 하나(선택)', box: 'save',
    example: { bundle: 'radar', title: '공급처 평가', labels: ['가격', '품질', '속도', '응대', '거리'], series: [{ name: '가나상사', values: [4, 5, 3, 4, 2] }], compare: { name: '다라무역', values: [3, 4, 5, 3, 4] } } },
  { name: 'combo', ai: true, label: '막대+선', format: '{"bundle":"combo","title":"제목","labels":["1월","2월"],"bar":{"name":"매출","values":[120,140]},"line":{"name":"이익률(%)","values":[12,15]},"highlight":"2월"}', when: '단위가 다른 두 값(양과 비율)을 같은 기간에. 막대 = 양, 선 = 오른쪽 축', box: 'save',
    example: { bundle: 'combo', title: '월 매출과 이익률', labels: ['9월', '10월', '11월'], bar: { name: '매출', values: [120, 140, 132] }, line: { name: '이익률(%)', values: [12, 15, 11] }, highlight: '10월' } },
  { name: 'funnel', ai: true, label: '깔때기', format: '{"bundle":"funnel","title":"제목","labels":["방문","가입","결제"],"values":[1000,320,80],"highlight":"결제"}', when: '단계마다 줄어드는 수(전환). 첫 단계 대비 %가 같이 보임', box: 'save',
    example: { bundle: 'funnel', title: '11월 가입 단계', labels: ['방문', '가입', '첫 결제'], values: [1000, 320, 80], highlight: '첫 결제' } },
  { name: 'treemap', ai: true, label: '트리맵', format: '{"bundle":"treemap","title":"제목","labels":["광고","인건비"],"values":[120,300]}', when: '항목이 많은(6개 넘는) 전체 중 비중. 적으면 chart share', box: 'save',
    example: { bundle: 'treemap', title: '11월 비용 구성', labels: ['인건비', '광고', '임대', '구독', '식비', '교통', '기타'], values: [300, 120, 80, 40, 35, 22, 15] } },
  { name: 'scatter', ai: true, label: '흩어진 점', format: '{"bundle":"scatter","title":"제목","x":"가격(만 원)","y":"판매(개)","points":[{"label":"A","x":12,"y":340}],"highlight":"A"}', when: '두 숫자 사이 관계를 점으로 (항목마다 x·y)', box: 'save',
    example: { bundle: 'scatter', title: '가격과 판매', x: '가격(만 원)', y: '판매(개)', points: [{ label: 'A', x: 12, y: 340 }, { label: 'B', x: 18, y: 260 }, { label: 'C', x: 25, y: 120 }, { label: 'D', x: 9, y: 410 }], highlight: 'C' } },
  { name: 'heatmap', ai: true, label: '열지도', format: '{"bundle":"heatmap","title":"제목","columns":["9시","12시","18시"],"rows":[{"name":"월","values":[3,12,8]}]}', when: '두 기준(행×열)에 걸친 크기·빈도를 칸 진하기로', box: 'save',
    example: { bundle: 'heatmap', title: '요일·시간별 주문', columns: ['9시', '12시', '15시', '18시', '21시'], rows: [{ name: '월', values: [3, 12, 6, 8, 2] }, { name: '화', values: [4, 10, 7, 9, 3] }, { name: '수', values: [2, 14, 5, 11, 4] }] } },
  { name: 'calendar', ai: true, label: '달력', format: '{"bundle":"calendar","title":"제목","month":"2026-12","events":[{"date":"2026-12-16","title":"견적 마감"}],"highlight":"2026-12-16"}', when: '한 달 안 날짜에 놓인 일정·마감을 볼 때. 날짜가 몇 개뿐이면 steps', box: 'save',
    example: { bundle: 'calendar', title: '12월 일정', month: '2026-12', events: [{ date: '2026-12-03', title: '세금 신고' }, { date: '2026-12-16', title: '견적 마감' }, { date: '2026-12-24', title: '휴무' }], highlight: '2026-12-16' } },
  { name: 'kanban', ai: true, label: '칸반', format: '{"bundle":"kanban","title":"제목","columns":[{"title":"할 일","items":["견적 보내기"]},{"title":"하는 중","items":[]},{"title":"끝","items":[]}]}', when: '일을 상태별 칸으로 나눠 주인이 옮기며 볼 때. 옮긴 상태는 이 대화에 남음', box: 'save',
    example: { bundle: 'kanban', title: '이번 주 일', columns: [{ title: '할 일', items: ['견적 보내기', '세금 자료 모으기'] }, { title: '하는 중', items: ['광고 문구'] }, { title: '끝', items: ['11월 정산'] }] } },
  { name: 'key-value', ai: true, label: '이름·값', format: '{"bundle":"key-value","title":"제목","items":[["상대","가나상사"],["기간","1년"]]}', when: '한 대상의 속성 몇 개. 여러 대상 비교는 compare, 줄 기록은 table', box: 'save',
    example: { bundle: 'key-value', title: '계약 요약', items: [['상대', '가나상사'], ['기간', '2027-01 ~ 2027-12'], ['금액', '월 120만 원'], ['해지', '1개월 전 통보']] } },
  { name: 'tabs', ai: true, label: '탭', format: '{"bundle":"tabs","title":"제목","items":[{"title":"A안","text":"마크다운"},{"title":"B안","text":"마크다운"}]}', when: '같은 자리에서 바꿔 볼 2~5개 글 (안별·언어별)', box: 'save',
    example: { bundle: 'tabs', title: '광고 문구 안', items: [{ title: 'A안', text: '**지금 시작하면** 첫 달 무료' }, { title: 'B안', text: '1인 회사를 위한 **업무 비서**' }, { title: 'C안', text: '매일 30분을 돌려받으세요' }] } },
  { name: 'accordion', ai: true, label: '접기', format: '{"bundle":"accordion","title":"제목","items":[{"title":"질문","text":"마크다운 답"}]}', when: '펼쳐 볼 긴 설명 여러 개 (FAQ·세부 근거). 처음엔 접힘', box: 'save',
    example: { bundle: 'accordion', title: '자주 묻는 것', items: [{ title: '환불은 언제 되나요?', text: '결제 뒤 **7일 안**이면 전액' }, { title: '세금계산서는?', text: '매달 10일에 보냄' }] } },
  { name: 'badges', ai: true, label: '꼬리표', format: '{"bundle":"badges","items":["AI","로봇"],"highlight":"AI"}', when: '짧은 분류·상태 여러 개를 한 줄로. highlight = 짚을 것 하나(선택)', box: 'bare',
    example: { bundle: 'badges', items: ['B2B', '구독형', '1인 운영', '한국'], highlight: '구독형' } },
  { name: 'form', ai: false, box: 'bare', example: { bundle: 'form', title: '검색 조건', fields: [{ key: 'q', label: '검색어', value: '' }, { key: 'k', label: '분야', type: 'choice', options: ['AI', '로봇'] }], submit: '검색' } },
  { name: 'workflow', ai: false, box: 'bare', example: { bundle: 'workflow', title: '리서치', plan } },
];

export const PART_NAMES = PARTS.map((p) => p.name);
export const BUNDLE_NAMES = BUNDLES.map((b) => b.name);

// 상자 모양: 묶음이면 묶음 항목, 조각 직접 배치면 맨 위(root) 조각 항목. 모르면 save (상자 안이 안전)
export const boxOf = ({ bundle, root } = {}) => (bundle ? BUNDLES.find((b) => b.name === bundle) : PARTS.find((p) => p.name === root))?.box || 'save';

// AI 지시 글 두 덩어리 (server/genui.mjs가 앞뒤 규칙 글과 붙임)
// all = ai:false라도 형식이 있는 묶음까지 (V8 재기 tests/genui_eval.mjs --all 전용, 앱은 안 씀)
export const bundleLines = (all = false) => BUNDLES.filter((b) => b.ai || (all && b.format)).map((b) => `- ${b.label} ${b.format} — ${b.when}`).join('\n');
export const partLines = () => PARTS.filter((p) => p.ai).map((p) => `- ${p.name} ${p.format}${p.when ? ` (${p.when})` : ''}`).join('\n');
