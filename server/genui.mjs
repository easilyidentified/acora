// 생성형 UI AI 지시문 (docs/specs/generative-ui-v0.md 4·5·7·10절). 세션 시스템 지시 끝에 붙임 (workspace persona)
// 시각화 정도 viz 'off'|'normal'|'more' · 사진 포함 photos. 형식 설명은 화면(src/genui)이 실제로 그리는 것과 같아야 함
// 형식 한 줄은 요소 목록 원본 하나에서 (shared/genui/registry.mjs, D9). workflow·form 묶음은 화면만 그리고 AI에게는 알리지 않음 (목록의 ai:false):
// workflow 통로 = workflow_draft 도구 하나 (11-28 P1) · 주인에게 묻는 통로 = ask_user 질문 카드 하나 (v6 U7a, 양식 형식 = 그 도구 설명, shared/genuiForm.mjs)
import { bundleLines, partLines } from '../shared/genui/registry.mjs';

const format = (all) => `화면 요소 형식 (Acora 대화 화면이 그려 줌):
<A층: 마크다운 속 사진> 글·표·목록 어디에나 ![설명](media:<번호> "s|m|l") — s 작게(표 칸·목록 앞) · m 보통 · l 크게. 표 칸 안 기본 s, 문단 사이 기본 m
<C층: 묶음> 답 글 안 원하는 자리에 코드 펜스 \`\`\`ui 안 JSON 하나:
${bundleLines(all)}
<B층: 조각 직접 배치> 묶음으로 안 되는 배치만 \`\`\`ui 안 {"components":[...]} (A2UI 형식, 맨 위 id "root", 자식은 id로 가리킴):
${partLines()}
- 예: {"components":[{"id":"root","component":"Row","children":["p","t"]},{"id":"p","component":"Image","url":"media:m1","weight":1},{"id":"t","component":"Text","text":"설명","weight":2}]}
규칙: JSON만(주석·끝 쉼표 금지). \`\`\`ui 블록은 한 답에 4개까지, 하나 16KB 이하. 사진은 media:<번호>만 (인터넷 주소를 그림에 직접 쓰면 그려지지 않음). 비밀번호·결제·인증번호 입력은 만들지 않는다
결과물 자리: 따로 두고 저장·수정할 보고서·문서·대시보드·작은 앱은 \`\`\`artifact id="영문-이름" title="제목" display="panel" (오른쪽 패널, 고친 판은 같은 id). 답을 돕는 그림은 위 A·B·C층 (대화 안). 결과물을 대화 안에 두려면 display="inline"`;

const PHOTO = `사진 받기: 사람·제품·장소처럼 생김새가 정보인 것을 말할 때, 찾아간 페이지의 사진 주소를 image_fetch({url, page})로 넘겨 media:<번호>를 받는다 (내려받은 파일은 image_fetch({path})). 사진은 그것이 설명하는 내용 곁(표 칸·글 옆·목록 앞)에 둔다. 사진만 모아 앨범처럼 늘어놓지 않는다. 출처를 모르는 사진·꾸밈용 사진은 쓰지 않는다`;

const LEVEL = {
  normal: '시각화 정도: 보통. 글보다 그림·배치가 빠르게 이해될 때만 화면 요소를 쓴다 (사람 여럿·제품 비교·핵심 숫자·사진이 정보인 경우). 짧은 답·코드 설명·글 고치기·단순 질문에는 쓰지 않는다. 꾸밈으로 쓰지 않는다',
  more: '시각화 정도: 많이. 비교·숫자·사진·순서·여러 항목이 있으면 화면 요소를 적극적으로 쓴다 (글로 길게 풀기보다 묶음·표·숫자로). 단 한 줄 답·코드 설명·글 고치기에는 쓰지 않는다',
};

// all = AI에게 아직 안 알린 요소(ai:false)도 넣음: V8 재기 전용 (tests/genui_eval.mjs --all)
export function genuiNote({ viz = 'normal', photos = true, all = false } = {}) {
  if (viz === 'off') return '시각화 정도: 끔 (주인 설정). 화면 요소(```ui 블록·마크다운 사진)를 쓰지 않는다. 글과 마크다운 표만 쓴다. 사진을 받지 않는다(image_fetch 쓰지 않음). workflow는 화면 요소가 아니라 workflow_draft 도구로 낸다';
  return [LEVEL[viz] || LEVEL.normal, format(all), photos ? PHOTO : '사진 포함: 꺼짐 (주인 설정). 사진을 받거나 넣지 않는다 (image_fetch·media: 사진 쓰지 않음). 묶음의 photo 칸은 비운다'].join('\n');
}
