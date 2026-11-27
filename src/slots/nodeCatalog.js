// Workflow 단계 고르기(피커)·캔버스 표시용 이름표 모음. 순수 데이터 + 작은 순수 함수 (의존 없음, DOM 없음)
// 규격: docs/specs/wf-step3-picker.md. 엔진 노드 종류 = shared/workflow.mjs WF_TYPES (+ 보드 전용 block)
// 화면 규칙: 아이콘 + 1~3 단어 한국어 이름만 보임. 긴 설명은 tooltip(마우스 올림)만. 개발 용어 금지
// icon = src/slots/icons.jsx 의 Icon<이름> (예: 'Clock' → IconClock). 'Globe'·'Search'는 새 아이콘 (SVG는 규격 문서)
// 자체 점검: node -e "import('./src/slots/nodeCatalog.js').then(m=>m.selfCheck())"

// ---------- 작은 도우미 ----------
const clip = (s, n = 24) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// 예시 데이터·자주 쓰는 칸 이름 → 쉬운 말 (모르는 이름은 그대로)
const WORD = {
  customers: '고객', failedPayments: '결제 실패', byCustomer: '고객별 묶음',
  text: '글', html: '화면', title: '제목', name: '이름', company: '회사', plan: '요금제', mrr: '월 매출',
  amount: '금액', reason: '사유', date: '날짜', count: '개수', id: '번호',
};
// $.a.b[0]['c'] · {{노드.a}} 안쪽 → 쉬운 말. '$' = 받은 내용, 끝의 length = 개수, [n] = n+1번째
export function pathWords(p) {
  let s = String(p ?? '').trim(), head = '';
  if (s[0] !== '$') { const m = s.match(/^([\w-]+)(.*)$/); if (!m) return null; head = m[1]; s = m[2]; } else s = s.slice(1);
  const words = [];
  const re = /\.([\w\-가-힣]+)|\[(\d+)\]|\[(['"])([^'"\]]*)\3\]|\[([\w\-가-힣]+)\]/y;
  let m;
  while (s && (m = re.exec(s))) { s = s.slice(m[0].length); re.lastIndex = 0; words.push(m[2] !== undefined ? `${+m[2] + 1}번째` : m[1] ?? m[4] ?? m[5]); }
  if (s) return null; // 문법 밖
  const last = words.at(-1) === 'length' ? (words.pop(), '개수') : null;
  const body = words.map((w) => WORD[w] || w);
  const out = [head, ...body, last].filter(Boolean).join(' ');
  return out || '받은 내용';
}
// ---------- 조사 (받침 따라 이/가 · 을/를 · 은/는 · 과/와 · 으로/로) ----------
// 받침: 한글 = 마지막 글자 종성, 숫자 = 한국어 읽기(일·칠·팔 = ㄹ, 영·삼·육 = 받침, 이·사·오·구 = 없음), 영어 = 끝 글자 어림(l = ㄹ, 자음 뒤 t·k·p = 없음, m·n·ng·k·p·t·b = 받침)
// 반환 true(받침) · 'ㄹ'(ㄹ 받침) · false(없음) · null(모름: 빈 값·기호)
export function finalOf(word) {
  const s = String(word ?? '').trim(); if (!s) return null;
  const ch = s[s.length - 1], c = ch.charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) { const j = (c - 0xac00) % 28; return j === 0 ? false : j === 8 ? 'ㄹ' : true; }
  if (/[0-9]/.test(ch)) return { 0: true, 1: 'ㄹ', 2: false, 3: true, 4: false, 5: false, 6: true, 7: 'ㄹ', 8: 'ㄹ', 9: false }[ch];
  if (/[a-z]/i.test(ch)) return /l$/i.test(s) ? 'ㄹ' : /[^aeiouc][tkp]$/i.test(s) ? false : /(m|n|ng|k|p|t|b)$/i.test(s) ? true : false; // 자음 뒤 t·k·p는 '트·크·프'로 읽음 (agent → 에이전트, chart → 차트)
  return null;
}
const JOSA = { '이/가': ['이', '가', '이(가)'], '을/를': ['을', '를', '을(를)'], '은/는': ['은', '는', '은(는)'], '과/와': ['과', '와', '과(와)'], '으로/로': ['으로', '로', '(으)로'] };
// josa('금액', '이/가') → '이' · 앞 말을 모르면 '이(가)'
export function josa(word, kind) {
  const [a, b, both] = JOSA[kind] || [kind, kind, kind], f = finalOf(word);
  if (f === null) return both;
  if (kind === '으로/로') return f === true ? a : b; // ㄹ 받침은 '로'
  return f ? a : b;
}
// 칩 이름(받은 것 · 글)으로 글 틀 읽기: {{$.text}} → 받은 것 · 글, 목록 첫 줄([0])은 이름에서 뺌
export const chipText = (s) => String(s ?? '').replace(/\{\{([^{}]+)\}\}/g, (_, x) => {
  const t = x.trim();
  if (t[0] === '$') { const w = pathWords(t.replace(/^\$\[0\]/, '$')); return w && w !== '받은 내용' ? `받은 것 · ${w}` : '받은 것'; }
  return pathWords(t) || '앞 단계 값';
});
// 글 틀 안의 {{...}} → [쉬운 말]
export const plainTemplate = (s) => String(s ?? '').replace(/\{\{([^{}]+)\}\}/g, (_, x) => `[${pathWords(x) || '앞 단계 값'}]`);
// 식 하나(조건 왼쪽·오른쪽) → 쉬운 말. 못 바꾸면 null
const exprWords = (e) => {
  if (typeof e === 'number') return String(e);
  if (typeof e === 'boolean') return e ? '맞음' : '아님'; // 조건 출력 이름(PORT_WORD)과 같은 말
  if (e === null) return '빈 값';
  if (typeof e !== 'string') return null;
  if (e[0] === '$') return pathWords(e);
  const w = e.match(/^\{\{([^{}]+)\}\}$/); if (w) return pathWords(w[1]);
  return e.includes('{{') ? plainTemplate(e) : `'${e}'`;
};

// ---------- 조건 요약 ----------
const OP_WORD = { eq: (l, r) => `${l} = ${r}`, ne: (l, r) => `${l} ≠ ${r}`, gt: (l, r) => `${l} ${r} 초과`, gte: (l, r) => `${l} ${r} 이상`,
  lt: (l, r) => `${l} ${r} 미만`, lte: (l, r) => `${l} ${r} 이하`, exists: (l) => `${l} 있음`, contains: (l, r) => `${l}에 ${r} 포함` };
export function conditionWords(c = {}) {
  const left = c.left ?? '$', op = c.op, right = c.right;
  if (!OP_WORD[op]) return '조건 확인';
  const L = exprWords(left); if (!L) return '조건 확인';
  const isCount = typeof left === 'string' && /length$/.test(left.replace(/^\{\{|\}\}$/g, '').trim());
  if (isCount && typeof right === 'number' && Number.isInteger(right)) { // 개수: "1건 이상" 식으로
    const pre = L === '개수' ? '' : L.replace(/ 개수$/, '') + ' ';
    if ((op === 'gt' && right === 0) || (op === 'gte' && right === 1)) return `${pre}1건 이상`;
    if (op === 'eq' && right === 0) return `${pre}0건`;
    const n = { gt: `${right}건 초과`, gte: `${right}건 이상`, lt: `${right}건 미만`, lte: `${right}건 이하`, eq: `${right}건`, ne: `${right}건 아님` }[op];
    if (n) return pre + n;
  }
  if (op === 'exists') return OP_WORD.exists(L);
  const R = exprWords(right); if (R === null) return '조건 확인';
  return clip(OP_WORD[op](L, R), 28);
}

// ---------- 노드별 표시 ----------
// summary(config, ctx) → 캔버스 노드 아래 한 줄. ctx(선택): { projectName(id) → 이름 }
const FORMAT_WORD = { csv: '엑셀 표', json: '데이터 파일', md: '문서', txt: '글' };
const SAMPLE_WORD = { '$.customers': '예시: 고객 목록', '$.failedPayments': '예시: 결제 실패', '$.byCustomer': '예시: 고객별 묶음' };
const host = (u) => { try { return new URL(String(u).replace(/\{\{[^{}]*\}\}/g, 'x')).host || null; } catch { return null; } };

export const NODE_UI = {
  'trigger.manual': {
    label: '직접 시작', icon: 'Play', category: 'start',
    tooltip: '실행 버튼을 누를 때마다 시작합니다.',
    summary: () => '실행 버튼으로',
  },
  'trigger.schedule': {
    label: '정해진 시간', icon: 'Clock', category: 'start',
    tooltip: '정해 둔 시각이나 간격마다 저절로 시작합니다. 앱이 켜져 있을 때만 돕니다.',
    summary: (c = {}) => (c.mode === 'daily' && c.at ? `매일 ${c.at}` : c.mode === 'weekly' && c.at && c.days?.length ? `매주 ${c.days.map((x) => '일월화수목금토'[x]).join('·')} ${c.at}` : c.mode === 'every' && c.hours ? `${c.hours}시간마다` : '시간 정하기'),
  },
  fetch: {
    label: '가져오기', icon: 'Download', category: 'get',
    tooltip: '예시 데이터나 인터넷 주소에서 내용을 가져옵니다.',
    summary: (c = {}) => {
      if (c.mode === 'http') { const h = host(c.url); return h ? `인터넷: ${clip(h, 20)}` : '인터넷 주소 정하기'; }
      if (c.mode === 'sample') return SAMPLE_WORD[c.path] || (c.path ? `예시: ${clip(pathWords(c.path) || c.path, 18)}` : '가져올 곳 정하기');
      return '가져올 곳 정하기';
    },
  },
  map: {
    label: '칸 정리', icon: 'Table', category: 'shape',
    tooltip: '받은 내용에서 필요한 칸만 골라 새 표의 칸으로 정리합니다.',
    summary: (c = {}) => {
      const ks = Object.keys(c.map && typeof c.map === 'object' ? c.map : {});
      if (!ks.length) return '만들 칸 정하기';
      const ws = ks.map((k) => WORD[k] || k);
      return clip(ws.length > 3 ? `${ws.slice(0, 3).join(', ')} 외 ${ws.length - 3}개` : ws.join(', '), 26);
    },
  },
  condition: {
    label: '조건 나누기', icon: 'Branch', category: 'shape',
    tooltip: '조건에 맞으면 위쪽, 아니면 아래쪽 길로 보냅니다.',
    summary: (c) => conditionWords(c),
  },
  agent: {
    label: 'agent', icon: 'Spark', category: 'ai',
    tooltip: '고른 agent에게 할 일을 맡기고 답을 받습니다.',
    summary: (c = {}, ctx = {}) => {
      const who = c.projectId ? (ctx.projectName?.(c.projectId) || '') : '';
      const job = c.prompt ? plainTemplate(String(c.prompt).split('\n').find((l) => l.trim()) || '').replace(/[:：]\s*$/, '') : '';
      if (!c.projectId) return '맡길 agent 고르기';
      if (!job) return who ? `${clip(who, 12)} · 할 일 쓰기` : '할 일 쓰기';
      return clip(who ? `${who} · ${job}` : job, 28);
    },
  },
  'save.dashboard': {
    label: '아티팩트 저장', icon: 'Chart', category: 'save',
    tooltip: '받은 내용을 agent 아티팩트에 새 판으로 저장합니다.',
    summary: (c = {}) => (!c.projectId ? 'agent 고르기' : c.mode === 'data-add' ? (c.dashboardId ? '데이터에 추가' : '아티팩트 고르기') : c.title ? clip(c.title, 24) : c.dashboardId ? '고른 아티팩트' : '새 아티팩트'),
  },
  'save.file': {
    label: '파일 저장', icon: 'File', category: 'save',
    tooltip: '받은 내용을 이 PC에 파일로 남깁니다. 이름 앞에 실행 시각이 붙습니다.',
    summary: (c = {}) => `${clip(c.name || '결과', 16)} (${FORMAT_WORD[c.format] || '형식 고르기'})`,
  },
  // 명령 실행: 이 PC 터미널 명령. 처음·바뀐 뒤엔 사람 승인 (서버가 지문 비교, 아니면 NEEDS_APPROVAL)
  command: {
    label: '명령 실행', icon: 'Terminal', category: 'run',
    tooltip: '이 PC에서 터미널 명령을 실행합니다. 처음과 바뀐 뒤에는 승인이 있어야 돕니다.',
    summary: (c = {}) => (c.cmd && String(c.cmd).trim() ? clip(c.cmd, 24) : '명령 쓰기'),
  },
  notify: {
    label: '알림 보내기', icon: 'Bell', category: 'save',
    tooltip: '앱 안 알림으로 내용을 보냅니다.',
    summary: (c = {}) => (c.message ? clip(chipText(c.message), 20) : '알림'),
  },
  // 보드(GridBoard) 전용: 보드 칸 블록. 피커에는 나오지 않음 (보드가 칸을 자동으로 노드로 보여 줌)
  block: {
    label: '블록', icon: 'Box', category: null,
    tooltip: '보드에 놓인 블록입니다.',
    summary: (_c, _ctx, node) => (node?.tile ? clip(node.tile, 24) : ''),
  },
};

// 노드 하나 → 표시 값 (모르는 종류도 깨지지 않게)
export const uiOf = (type) => NODE_UI[type] || { label: String(type), icon: 'Box', category: null, tooltip: '', summary: () => '' };
export const summaryText = (node, ctx = {}) => { try { return uiOf(node?.type).summary(node?.config || {}, ctx, node) || ''; } catch { return ''; } };

// ---------- 피커: 두 질문 ----------
// 항목 = 노드 종류 + 처음 설정(preset). 같은 종류라도 자주 쓰는 모양은 따로 보여 줌 (예: 매일 / 몇 시간마다)
// preset은 shared/workflow.mjs 검사 형식 그대로. projectId '' 는 넣은 뒤 고르게 함 (지금 WorkflowTab PALETTE와 같은 방식)
// keywords: 검색에만 씀 (화면에 안 보임). 영어 종류 이름도 넣어 둠
// icon: 범주 아이콘 (Icon<이름>). title: 그 질문 (STAGE_TITLE에서 가져옴, 글은 한 곳에만)
// preset은 깊게 얼려 둠 (읽기 전용) → 넣을 때는 copyPreset(item) 또는 깊은 복사본을 config로
export const STAGE_TITLE = { start: '언제 시작할까요?', next: '다음에 무엇을 할까요?' };
export const CATEGORIES = [
  { key: 'start', stage: 'start', title: STAGE_TITLE.start, label: '시작', icon: 'Clock', items: [
    { key: 'manual', type: 'trigger.manual', label: '직접 시작', icon: 'Play', preset: {}, tooltip: '실행 버튼을 누를 때마다 시작합니다.', keywords: ['수동', '버튼', '지금', 'manual'] },
    { key: 'daily', type: 'trigger.schedule', label: '매일 정한 시각', icon: 'Clock', preset: { mode: 'daily', at: '09:00' }, tooltip: '매일 같은 시각에 저절로 시작합니다.', keywords: ['예약', '아침', '매일', 'schedule'] },
    { key: 'weekly', type: 'trigger.schedule', label: '매주 정한 요일', icon: 'Clock', preset: { mode: 'weekly', days: [1], at: '09:00' }, tooltip: '정한 요일마다 같은 시각에 저절로 시작합니다.', keywords: ['예약', '요일', '매주', '주간', 'weekly', 'schedule'] },
    { key: 'every', type: 'trigger.schedule', label: '몇 시간마다', icon: 'Clock', preset: { mode: 'every', hours: 6 }, tooltip: '정한 시간 간격마다 저절로 시작합니다.', keywords: ['예약', '간격', '반복', 'schedule'] },
  ] },
  { key: 'ai', stage: 'next', title: STAGE_TITLE.next, label: 'AI에게 맡기기', icon: 'Spark', items: [
    { key: 'agent', type: 'agent', label: 'agent', icon: 'Spark', preset: { projectId: '', prompt: '아래 내용을 짧게 요약해줘:\n{{$}}' }, tooltip: '고른 agent에게 요약·분석·글쓰기를 맡깁니다.', keywords: ['요약', '분석', '글쓰기', 'claude', '에이전트', 'agent'] },
  ] },
  { key: 'get', stage: 'next', title: STAGE_TITLE.next, label: '가져오기', icon: 'Download', items: [
    { key: 'fetch-http', type: 'fetch', label: '인터넷에서', icon: 'Globe', preset: { mode: 'http', url: 'https://' }, tooltip: '공개된 인터넷 주소에서 내용을 가져옵니다.', keywords: ['주소', '웹', '사이트', 'http', 'fetch', 'url'] },
    { key: 'fetch-sample', type: 'fetch', label: '예시 데이터', icon: 'Download', preset: { mode: 'sample', path: '$.failedPayments' }, tooltip: '연습용 예시 데이터(고객·결제 실패)를 가져옵니다.', keywords: ['예시', '연습', '샘플', 'sample', 'fetch'] },
  ] },
  { key: 'shape', stage: 'next', title: STAGE_TITLE.next, label: '나누기·정리', icon: 'Branch', items: [
    { key: 'condition', type: 'condition', label: '조건 나누기', icon: 'Branch', preset: { left: '$.length', op: 'gt', right: 0 }, tooltip: '조건에 맞을 때와 아닐 때 길을 나눕니다.', keywords: ['조건', '만약', '분기', '갈림', 'if', 'condition'] },
    { key: 'map', type: 'map', label: '칸 정리', icon: 'Table', preset: { map: { text: '{{$}}' } }, tooltip: '필요한 칸만 골라 새 표의 칸으로 정리합니다.', keywords: ['변환', '고르기', '바꾸기', '정리', '다듬기', '칸', '표', 'map'] },
  ] },
  { key: 'run', stage: 'next', title: STAGE_TITLE.next, label: 'PC 명령', icon: 'Terminal', items: [
    { key: 'command', type: 'command', label: '명령 실행', icon: 'Terminal', preset: { cmd: '' }, tooltip: '이 PC에서 터미널 명령을 실행합니다. 승인한 명령만 돕니다.', keywords: ['터미널', '명령', '스크립트', '프로그램', 'cmd', 'shell', 'powershell', 'command'] },
  ] },
  { key: 'save', stage: 'next', title: STAGE_TITLE.next, label: '저장·보내기', icon: 'File', items: [
    { key: 'save.dashboard', type: 'save.dashboard', label: '아티팩트 저장', icon: 'Chart', preset: { projectId: '', title: 'Automation 결과' }, tooltip: 'agent 아티팩트에 새 판으로 저장합니다.', keywords: ['보고서', '화면', '아티팩트', '대시보드', 'dashboard', 'artifact'] },
    { key: 'save.file', type: 'save.file', label: '파일 저장', icon: 'File', preset: { format: 'csv', name: '결과' }, tooltip: '이 PC에 엑셀 표·문서 파일로 남깁니다.', keywords: ['엑셀', 'csv', '파일', '내보내기', 'file'] },
    { key: 'notify', type: 'notify', label: '알림 보내기', icon: 'Bell', preset: { message: '{{$.text}}' }, tooltip: '앱 안 알림으로 알려 줍니다.', keywords: ['알림', '알려', '메시지', 'notify'] },
  ] },
];
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
CATEGORIES.forEach((c) => c.items.forEach((i) => deepFreeze(i.preset)));
// 피커 항목 → 새 노드 config로 쓸 깊은 복사본 (얼지 않음, 고쳐도 됨)
export const copyPreset = (item) => JSON.parse(JSON.stringify(item?.preset ?? {}));

// 이 질문(stage)에 보일 범주. allowed(선택): 이 편집기가 쓰는 종류 목록 (보드 = fetch·map·condition만)
export const categoriesFor = (stage, allowed) => CATEGORIES.filter((c) => c.stage === stage)
  .map((c) => ({ ...c, items: allowed ? c.items.filter((i) => allowed.includes(i.type)) : c.items }))
  .filter((c) => c.items.length);

// 검색: 이름·설명·숨은 낱말에 띄어쓰기 무시하고 포함. 두 질문 모두에서 찾되 stage가 주어지면 그 질문만
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');
export function searchItems(q, { stage, allowed } = {}) {
  const k = norm(q);
  const all = CATEGORIES.filter((c) => !stage || c.stage === stage).flatMap((c) => c.items.map((i) => ({ ...i, category: c.key, categoryLabel: c.label })));
  const ok = all.filter((i) => !allowed || allowed.includes(i.type));
  if (!k) return ok;
  return ok.filter((i) => [i.label, i.tooltip, i.categoryLabel, ...(i.keywords || [])].some((t) => norm(t).includes(k)));
}

// ---------- 설정 칸 이름표 ----------
// group: in 받은 것 / do 하는 일 / out 내놓은 것. advanced: '자세히' 안에 숨김. tip: 마우스 올림 설명 (화면 글 아님)
export const FIELD_GROUPS = { in: '받은 것', do: '하는 일', out: '내놓은 것' };
export const fieldLabels = {
  'trigger.manual': {},
  'trigger.schedule': {
    mode: { label: '반복', group: 'do', options: { daily: '매일', weekly: '매주', every: '몇 시간마다' } },
    at: { label: '시각', group: 'do' },
    hours: { label: '간격(시간)', group: 'do', tip: '1~168시간. 매일 0시부터 셉니다.' },
  },
  fetch: {
    mode: { label: '어디서', group: 'do', options: { sample: '예시 데이터', http: '인터넷 주소' } },
    path: { label: '가져올 부분', group: 'do', tip: '예시 데이터 안에서 고를 목록입니다.', options: { '$.customers': '고객 목록', '$.failedPayments': '결제 실패', '$.byCustomer': '고객별 묶음' } },
    url: { label: '주소', group: 'do', tip: '공개 주소만 됩니다. 8초·1MB까지.' },
    pick: { label: '일부만 남기기', group: 'out', advanced: true, tip: '가져온 내용 중 이 부분만 다음 단계로 넘깁니다.' },
  },
  map: {
    map: { label: '만들 칸', group: 'out', tip: '왼쪽은 새 칸 이름, 오른쪽은 들어갈 값입니다.' },
  },
  condition: {
    left: { label: '무엇을', group: 'do', tip: '비교할 값입니다. 앞 단계 값을 골라 넣을 수 있습니다.' },
    op: { label: '어떻게', group: 'do', options: { eq: '같음', ne: '다름', gt: '보다 큼', gte: '이상', lt: '보다 작음', lte: '이하', exists: '값이 있음', contains: '포함' } },
    right: { label: '기준', group: 'do' },
  },
  agent: {
    projectId: { label: '맡길 agent', group: 'do' },
    prompt: { label: '할 일', group: 'do', tip: '앞 단계에서 받은 내용을 끼워 넣을 수 있습니다.' },
    timeoutSec: { label: '최대 기다림(초)', group: 'do', advanced: true, tip: '10~3600초. 넘으면 이 단계를 실패로 멈춥니다.' },
  },
  'save.dashboard': {
    projectId: { label: 'agent', group: 'out' },
    dashboardId: { label: '아티팩트', group: 'out', tip: '비우면 처음 실행 때 새로 만들고 다음부터 같은 곳에 저장합니다.' },
    title: { label: '제목', group: 'out' },
    mode: { label: '저장 방식', group: 'out', options: { html: '화면 덮어쓰기', 'data-add': '데이터에 추가' } },
    key: { label: '기준 칸', group: 'out', tip: '이 칸 값이 같은 행이 이미 있으면 건너뜁니다.' },
    content: { label: '저장할 내용', group: 'in', advanced: true, tip: '비우면 받은 내용을 그대로 저장합니다.' },
  },
  'save.file': {
    format: { label: '형식', group: 'out', options: FORMAT_WORD },
    name: { label: '파일 이름', group: 'out', tip: '앞에 실행 시각이 붙습니다.' },
    content: { label: '저장할 내용', group: 'in', advanced: true, tip: '비우면 받은 내용을 그대로 저장합니다.' },
  },
  notify: {
    message: { label: '알림 내용', group: 'do', tip: '비우면 받은 내용을 그대로 보냅니다.' },
  },
  command: {
    cmd: { label: '명령', group: 'do', tip: '터미널에서 칠 명령 그대로. 여러 줄 가능' },
    cwd: { label: '폴더', group: 'do', advanced: true, tip: '명령을 실행할 폴더. 비우면 기본 폴더' },
    timeoutSec: { label: '최대 시간(초)', group: 'do', advanced: true, tip: '넘으면 멈추고 실패로 봅니다. 기본 120초' },
  },
  block: {},
};
// 화살표(연결선) 설정: 다음 단계로 넘길 값 고치기 = 받은 쪽에서 보면 '받은 것'
export const EDGE_FIELDS = { map: { label: '넘길 값 고치기', group: 'in', advanced: true, tip: '비우면 앞 단계 값을 그대로 넘깁니다.' } };
// 출력 칸 이름 (여러 출력일 때만 노드 옆에 보임)
export const PORT_WORD = { true: '맞음', false: '아님', out: '', result: '', in: '', run: '' };

// ---------- 자체 점검 ----------
// 엔진 종류(WF_TYPES·NODE_TYPES)마다 항목이 있는지, 피커 preset이 엔진 검사를 통과하는지(projectId 빈 칸 제외), 요약이 오류 없이 글을 내는지
const ENGINE_PENDING = ['command']; // 화면이 먼저 들어간 종류 (shared/workflow.mjs가 아직 모를 수 있음)
export async function selfCheck() {
  const wf = await import('../../shared/workflow.mjs');
  const fl = await import('../../shared/flow.mjs');
  const bad = [];
  for (const t of [...wf.WF_TYPES, ...fl.NODE_TYPES]) {
    const u = NODE_UI[t];
    if (!u) { bad.push(`NODE_UI 없음: ${t}`); continue; }
    if (!u.label || !u.icon || !u.tooltip || typeof u.summary !== 'function') bad.push(`NODE_UI 칸 빠짐: ${t}`);
    if (!fieldLabels[t]) bad.push(`fieldLabels 없음: ${t}`);
    if (u.category && !CATEGORIES.some((c) => c.key === u.category)) bad.push(`없는 범주: ${t} → ${u.category}`);
  }
  for (const t of wf.WF_TYPES) if (!CATEGORIES.some((c) => c.items.some((i) => i.type === t))) bad.push(`피커에 없음: ${t}`);
  for (const c of CATEGORIES) for (const i of c.items) {
    if (!wf.WF_TYPES.includes(i.type)) {
      if (ENGINE_PENDING.includes(i.type)) { console.log(`(엔진 대기: ${i.type} — 서버 쪽이 WF_TYPES에 넣으면 검사됨)`); continue; }
      bad.push(`피커 항목이 엔진에 없는 종류: ${i.key} (${i.type})`); continue;
    }
    const cfg = { ...i.preset }; if ('projectId' in cfg) cfg.projectId = 'P-check'; if ('cmd' in cfg && !cfg.cmd) cfg.cmd = 'echo check';
    const nodes = [{ id: 't', type: 'trigger.manual', config: {} }, ...(i.type === 'trigger.manual' ? [] : [{ id: 'n', type: i.type, config: cfg }])];
    const v = wf.validateWorkflow({ nodes, edges: [] });
    if (!v.ok) bad.push(`preset 검사 실패: ${i.key} — ${v.reason}`);
    const s = summaryText({ type: i.type, config: i.preset });
    if (typeof s !== 'string' || !s) bad.push(`요약 비어 있음: ${i.key}`);
    if (Array.isArray(i.label) || i.label.split(' ').length > 3) bad.push(`이름이 3단어 넘음: ${i.key}`);
  }
  // 요약 예시 (눈으로 확인)
  const samples = [
    { type: 'trigger.schedule', config: { mode: 'daily', at: '09:00' } },
    { type: 'trigger.schedule', config: { mode: 'weekly', days: [1], at: '09:00' } },
    { type: 'trigger.schedule', config: { mode: 'every', hours: 6 } },
    { type: 'fetch', config: { mode: 'sample', path: '$.failedPayments' } },
    { type: 'fetch', config: { mode: 'http', url: 'https://api.example.com/v1/x?q={{$.id}}' } },
    { type: 'map', config: { map: { title: '$.name', text: '{{$}}', amount: '$.amount', mrr: '$.mrr' } } },
    { type: 'condition', config: { left: '$.length', op: 'gte', right: 1 } },
    { type: 'condition', config: { left: '$.length', op: 'gt', right: 0 } },
    { type: 'condition', config: { left: '$.customers.length', op: 'gt', right: 3 } },
    { type: 'condition', config: { left: '$.plan', op: 'eq', right: 'pro' } },
    { type: 'condition', config: { left: '{{n1.text}}', op: 'contains', right: '긴급' } },
    { type: 'condition', config: { left: '$', op: 'exists' } },
    { type: 'condition', config: { left: { a: 1 }, op: 'eq', right: 1 } },
    { type: 'agent', config: { projectId: 'P1', prompt: '아래 내용을 짧게 요약해줘:\n{{$}}' } },
    { type: 'save.dashboard', config: { projectId: 'P1', title: '주간 결제 실패' } },
    { type: 'save.file', config: { format: 'csv', name: '결과' } },
    { type: 'notify', config: { message: '결제 실패 {{$.length}}건' } },
    { type: 'command', config: { cmd: 'python scripts/daily_report.py --out reports' } },
    { type: 'command', config: { cmd: '' } },
  ];
  for (const n of samples) console.log(`${uiOf(n.type).label.padEnd(8)} | ${summaryText(n, { projectName: () => '마케팅' })}`);
  console.log(bad.length ? `점검 실패 ${bad.length}건:\n- ${bad.join('\n- ')}` : `점검 통과: 엔진 종류 ${new Set([...wf.WF_TYPES, ...fl.NODE_TYPES]).size}개 모두 항목 있음, 피커 항목 ${CATEGORIES.reduce((t, c) => t + c.items.length, 0)}개 preset 검사 통과`);
  return bad;
}
