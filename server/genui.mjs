// 생성형 UI AI 지시문 (docs/specs/generative-ui-v0.md 4·5·7·10절). 세션 시스템 지시 끝에 붙임 (workspace persona)
// 시각화 정도 viz 'off'|'normal'|'more' · 사진 포함 photos. 형식 설명은 화면(src/genui)이 실제로 그리는 것과 같아야 함
export const GENUI_COMPONENTS = ['Text', 'Image', 'Row', 'Column', 'Card', 'List', 'Divider', 'Table', 'Grid', 'Metric', 'Link', 'Callout', 'Chart', 'Workflow'];
export const GENUI_BUNDLES = ['people', 'media-text', 'gallery', 'compare', 'metrics', 'steps', 'callout', 'chart', 'form', 'workflow'];
// workflow 묶음 (11-28): 화면은 그릴 줄 알지만(옛 글·호환) AI에게는 알려 주지 않음. AI가 workflow를 만드는 통로는 workflow_draft 도구 하나 (P1, 행동은 도구로)

const FORMAT = `화면 요소 형식 (Acora 대화 화면이 그려 줌):
<A층: 마크다운 속 사진> 글·표·목록 어디에나 ![설명](media:<번호> "s|m|l") — s 작게(표 칸·목록 앞) · m 보통 · l 크게. 표 칸 안 기본 s, 문단 사이 기본 m
<C층: 묶음> 답 글 안 원하는 자리에 코드 펜스 \`\`\`ui 안 JSON 하나:
- 사람 명단 {"bundle":"people","rows":[{"photo":"media:<번호>","name":"이름","org":"소속","note":"한 줄"}]} — 여러 사람의 얼굴이 정보일 때 (연사·후보자). 1명이면 쓰지 않음
- 글 옆 사진 {"bundle":"media-text","photo":"media:<번호>","title":"제목","text":"마크다운 설명","side":"left|right"} — 한 대상을 사진과 설명으로 소개. 사진이 꾸밈이면 쓰지 않음
- 사진 격자 {"bundle":"gallery","columns":3,"items":[{"photo":"media:<번호>","caption":"이름"}]} — 2~8개를 생김새로 훑어볼 때. 순서·비교가 핵심이면 표로
- 비교 {"bundle":"compare","items":[{"title":"A","photo":"media:<번호>(선택)","rows":[["가격","239만 원"],["두께","3.9mm"]]}]} — 2~3개를 같은 기준으로. 4개 넘으면 표로
- 숫자 묶음 {"bundle":"metrics","items":[{"label":"조회 중앙값","value":"193","delta":"+17%"}]} — 결론을 받치는 핵심 숫자 2~4개. 숫자가 1개거나 근거가 추정이면 글로
- 단계·타임라인 {"bundle":"steps","items":[{"date":"1/6(선택)","title":"개막","text":"설명(선택)","photo":"media:<번호>(선택)"}]} — 순서·날짜가 핵심일 때. 순서 없는 나열이면 목록으로
- 강조 상자 {"bundle":"callout","tone":"warn|info|ok","title":"제목","text":"내용"} — 꼭 봐야 할 경고·결정 1개. 일반 요약에는 쓰지 않음
- 양식 {"bundle":"form","title":"제목","fields":[{"key":"q","label":"검색어","type":"text|long|number|choice|multi|check","options":["선택지"],"value":"기본값"}],"submit":"버튼 글"} — 일을 이어가기 전에 주인이 고를 값이 2개 이상일 때만 (주인이 누르면 그 값이 주인 글로 옴). 질문 하나면 글로 묻는다. 비밀번호·결제·카드·계좌·인증번호 입력은 절대 만들지 않는다
- 차트 {"bundle":"chart","kind":"line|bar|pie","title":"제목","labels":["1월","2월"],"series":[{"name":"매출","values":[3,5]}]} — 추이·비율을 볼 때
<B층: 조각 직접 배치> 묶음으로 안 되는 배치만 \`\`\`ui 안 {"components":[...]} (A2UI 형식, 맨 위 id "root", 자식은 id로 가리킴):
- Text {"text":"마크다운","variant":"body|caption"} · Image {"url":"media:<번호>","description":"설명","variant":"avatar|smallFeature|mediumFeature|largeFeature"}
- Row {"children":[id...],"align":"center"} (좌우, 자식에 "weight":1·2로 비율) · Column {"children":[id...]} · Card {"child":id} · List {"children":[id...]} · Divider {}
- Table {"header":["사진","이름"],"columns":2,"cells":[id...]} (칸 id를 줄 순서로 편 한 목록, 칸에 아무 조각) · Grid {"columns":3,"children":[id...]}
- Metric {"label":"조회 중앙값","value":"193","delta":"+12%"} · Link {"title":"제목","url":"https://…","site":"사이트","summary":"한 줄"} · Callout {"tone":"warn","title":"제목","text":"내용"} · Chart {"kind":"bar","labels":[...],"series":[...]}
- 예: {"components":[{"id":"root","component":"Row","children":["p","t"]},{"id":"p","component":"Image","url":"media:m1","weight":1},{"id":"t","component":"Text","text":"설명","weight":2}]}
규칙: JSON만(주석·끝 쉼표 금지). \`\`\`ui 블록은 한 답에 4개까지, 하나 16KB 이하. 사진은 media:<번호>만 (인터넷 주소를 그림에 직접 쓰면 그려지지 않음). 비밀번호·결제·인증번호 입력은 만들지 않는다
결과물 자리: 따로 두고 저장·수정할 보고서·문서·대시보드·작은 앱은 \`\`\`artifact title="제목" display="panel" (오른쪽 패널). 답을 돕는 그림은 위 A·B·C층 (대화 안). 결과물을 대화 안에 두려면 display="inline"`;

const PHOTO = `사진 받기: 사람·제품·장소처럼 생김새가 정보인 것을 말할 때, 찾아간 페이지의 사진 주소를 image_fetch({url, page})로 넘겨 media:<번호>를 받는다 (내려받은 파일은 image_fetch({path})). 사진은 그것이 설명하는 내용 곁(표 칸·글 옆·목록 앞)에 둔다. 사진만 모아 앨범처럼 늘어놓지 않는다. 출처를 모르는 사진·꾸밈용 사진은 쓰지 않는다`;

const LEVEL = {
  normal: '시각화 정도: 보통. 글보다 그림·배치가 빠르게 이해될 때만 화면 요소를 쓴다 (사람 여럿·제품 비교·핵심 숫자·사진이 정보인 경우). 짧은 답·코드 설명·글 고치기·단순 질문에는 쓰지 않는다. 꾸밈으로 쓰지 않는다',
  more: '시각화 정도: 많이. 비교·숫자·사진·순서·여러 항목이 있으면 화면 요소를 적극적으로 쓴다 (글로 길게 풀기보다 묶음·표·숫자로). 단 한 줄 답·코드 설명·글 고치기에는 쓰지 않는다',
};

export function genuiNote({ viz = 'normal', photos = true } = {}) {
  if (viz === 'off') return '시각화 정도: 끔 (주인 설정). 화면 요소(```ui 블록·마크다운 사진)를 쓰지 않는다. 글과 마크다운 표만 쓴다. 사진을 받지 않는다(image_fetch 쓰지 않음). workflow는 화면 요소가 아니라 workflow_draft 도구로 낸다';
  return [LEVEL[viz] || LEVEL.normal, FORMAT, photos ? PHOTO : '사진 포함: 꺼짐 (주인 설정). 사진을 받거나 넣지 않는다 (image_fetch·media: 사진 쓰지 않음). 묶음의 photo 칸은 비운다'].join('\n');
}
