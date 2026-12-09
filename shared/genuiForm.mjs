// 생성형 UI 양식(form) 검사 원본 하나 (v6 U7b, 12-03). 화면(src/genui/expand.js 옛 메시지 속 양식)과 서버(앱 도구 ask_user 양식 질문 카드)가 같이 씀. 화면 API 없음
// form = {title?, fields:[{key, label, type: text|long|number|choice|multi|check, options?, value?, placeholder?}], submit?}
// - 칸 1~FORM_FIELDS_MAX개: 넘으면 오류 (말없이 자르지 않음 → AI가 같은 턴에서 고침)
// - AI가 쓴 글(제목·칸 이름·보기·안내·버튼·기본값)은 자르지 않음, 화면이 줄바꿈 (12-06). 글자 상한은 주인이 채운 답에만
// - long = 긴 글 칸 (마크다운 글 하나, 표도 그대로 글). 답도 글
// - 비밀번호·결제·카드·계좌·인증번호 입력은 만들 수 없음 (피싱 막기, docs/specs/generative-ui-v0.md 8절)
export const FORM_TYPES = ['text', 'long', 'number', 'choice', 'multi', 'check'];
export const FORM_FIELDS_MAX = 6, FORM_OPTIONS_MAX = 12;
const LONG_MAX = 20000, TEXT_MAX = 2000;
export const PHISHING_RE = /비밀\s*번호|패스워드|password|passcode|\bpin\b|카드\s*번호|card\s*number|cvc|cvv|유효\s*기간|결제|계좌|인증\s*번호|otp|주민(등록)?\s*번호|보안\s*코드|security\s*code/i;
export const PHISHING_ERR = '비밀번호·결제·인증 입력은 만들 수 없어요';
const KEY = /^[a-z][\w]{0,30}$/i;
const str = (v) => String(v ?? '');
const optOf = (o) => (typeof o === 'string' ? { label: str(o), value: str(o) } : { label: str(o?.label), value: str(o?.value ?? o?.label) });
// 칸 값 정리 (기본값·답 같은 규칙): 글 칸 = 글 · choice = 보기 값 하나('' 허용) · multi = 보기 값 목록 · check = 참거짓. ai = AI가 쓴 기본값 (글자 상한 없음)
function valueOf(f, v, ai = false) {
  if (f.type === 'check') return v === true || v === 'true';
  if (f.type === 'choice' || f.type === 'multi') {
    const ok = new Set(f.options.map((o) => o.value)), list = (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(String).filter((x) => ok.has(x));
    return f.type === 'multi' ? [...new Set(list)] : list[0] || '';
  }
  return v == null ? '' : ai ? str(v) : str(v).slice(0, f.type === 'long' ? LONG_MAX : TEXT_MAX);
}

// 검사·정리 → { form } | { error: 한 줄 (화면 오류·AI 도구 오류에 그대로) }
export function checkForm(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: '양식은 {title, fields, submit} 객체' };
  const raws = Array.isArray(raw.fields) ? raw.fields : [];
  if (!raws.length) return { error: '양식 칸이 비었어요' };
  if (raws.length > FORM_FIELDS_MAX) return { error: `양식 칸은 ${FORM_FIELDS_MAX}개까지 (지금 ${raws.length}개)` };
  const fields = [], keys = new Set(), labels = new Set();
  for (const [i, f0] of raws.entries()) {
    const f = f0 && typeof f0 === 'object' ? f0 : {};
    const type = f.type == null || f.type === '' ? 'text' : f.type;
    if (!FORM_TYPES.includes(type)) return { error: `양식 칸 ${i + 1}: type은 ${FORM_TYPES.join('·')}` };
    const key = KEY.test(f.key || '') ? f.key : `f${i + 1}`;
    if (keys.has(key)) return { error: `양식 칸 key "${key}" 중복` };
    keys.add(key);
    const x = { key, label: str(f.label || key), type };
    if (labels.has(x.label)) return { error: `양식 칸 이름 "${x.label}" 중복` }; // 답은 칸 이름으로 AI에게 감
    labels.add(x.label);
    if (type === 'choice' || type === 'multi') {
      x.options = (Array.isArray(f.options) ? f.options : []).map(optOf).filter((o) => o.label);
      if (!x.options.length) return { error: `양식 칸 ${i + 1}(${x.label}): ${type}는 보기(options)가 있어야 함` };
      if (x.options.length > FORM_OPTIONS_MAX) return { error: `양식 칸 ${i + 1}(${x.label}): 보기는 ${FORM_OPTIONS_MAX}개까지` };
    }
    if (f.placeholder) x.placeholder = str(f.placeholder);
    if (PHISHING_RE.test([x.label, x.placeholder, ...(x.options || []).map((o) => o.label)].filter(Boolean).join(' '))) return { error: PHISHING_ERR };
    if (f.value != null) x.value = valueOf(x, f.value, true);
    fields.push(x);
  }
  const title = str(raw.title).trim(), submit = str(raw.submit).trim();
  if (PHISHING_RE.test(title)) return { error: PHISHING_ERR };
  return { form: { ...(title ? { title } : {}), fields, ...(submit ? { submit } : {}) } };
}
// 칸 기본값 (화면 양식 처음 값)
export const formValue = (f) => (f.value !== undefined ? f.value : valueOf(f));
// 주인의 답 {key: 값} → 양식에 맞춰 정리한 {key: 값} (모든 칸, 빠진 칸은 빈 값) | null (객체 아님)
export function formAnswers(form, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return null;
  return Object.fromEntries(form.fields.map((f) => [f.key, valueOf(f, answers[f.key])]));
}
// AI에게 돌려줄 답: 칸 이름 → 값
export const formByLabel = (form, values) => Object.fromEntries(form.fields.map((f) => [f.label, values?.[f.key] ?? valueOf(f)]));
// 형식 설명 하나 (ask_user 도구 설명). 검사(checkForm)와 같은 상수에서 만듦
export const FORM_FORMAT = `form = 양식 하나 {"title":"제목","fields":[{"key":"영문 키","label":"칸 이름","type":"${FORM_TYPES.join('|')}","options":["보기 (choice·multi만)"],"value":"기본값 (선택)"}],"submit":"버튼 글 (선택)"}. 칸 ${FORM_FIELDS_MAX}개까지(넘으면 오류), 보기 ${FORM_OPTIONS_MAX}개까지. text 한 줄 · long 긴 글(마크다운, 표도 됨: 주인이 채울 표를 value에 마크다운 표로 넣으면 주인이 칸을 채워 돌려줌) · number 숫자 · choice 하나 고르기 · multi 여러 개 · check 예/아니오. 비밀번호·결제·카드·계좌·인증번호 입력은 만들 수 없다`;
