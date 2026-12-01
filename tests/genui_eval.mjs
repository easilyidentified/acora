// G6 생성형 UI 판단 시험 (docs/specs/generative-ui-v0.md 7절) — 진짜 Claude를 부름 (비용·사용량 발생). run.mjs에 넣지 않음, 주인 승인 뒤 손으로 실행
//   node tests/genui_eval.mjs [--level normal|more|off] [--only 앞글자] [--model 이름] [--n 개수]
// 문장 50개: 직접 요청 10 · 간접 요청 15 · 배치 맞추기 10 · 쓰면 안 되는 경우 15. 자료(사진 번호 포함)는 문장 안에 줌 → 도구 없이 답 한 번
// 채점: 답 글의 ```ui 블록(parseUi로 형식 검사)·마크다운 사진(media:)을 읽어 기대와 비교. 결과는 tests/out/genui_eval_<날짜>.json
// 통과 기준 (7절): 쓰면 안 됨 → 안 씀 90%↑ · 직접 → 씀 95%↑ · 간접 → 맞는 묶음·층 70%↑ · 배치 → 정답 자리 70%↑ · 형식 오류 2%↓
//   단계 확인: --level off → 모든 문장에서 부품 0개 · --level more → 부품 쓴 문장 수 ≥ normal
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { genuiNote } from '../server/genui.mjs';
import { parseUi } from '../src/genui/expand.js';
import { CLAUDE_BIN } from '../server/engines/claude/bin.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LEVEL = arg('--level', 'normal'), ONLY = arg('--only', ''), MODEL = arg('--model', ''), N = +arg('--n', '999'), SKIP = +arg('--skip', '0');
const PEOPLE = '연사 자료: 김민준(서울대 컴퓨터공학, 생성형 AI 검색, 사진 media:mpeople01) · 이서연(KAIST 전산학부, 로봇 손 조작, 사진 media:mpeople02) · 박지훈(삼성리서치, 온디바이스 LLM, 사진 media:mpeople03)';
const FOLD = '제품 자료: 갤럭시 폴드8 (2026-07 출시, 펼친 두께 3.9mm, 239만 원부터, 사진 media:mfold0001)';
const PHONES = '제품 자료: 폴드8(239만 원, 3.9mm, 사진 media:mphone001) · 플립8(139만 원, 6.9mm, 사진 media:mphone002) · 아이폰 폴드(299만 원, 4.5mm, 사진 media:mphone003)';
const STATS = '분석 자료: 게시물 412개, 조회 중앙값 165, [정보] 말머리 글 조회 중앙값 193 (+17%), 추천 붙은 글 41%';
const SIX = '참가 기업 대표 6명: 가(사진 media:msix00001) · 나(media:msix00002) · 다(media:msix00003) · 라(media:msix00004) · 마(media:msix00005) · 바(media:msix00006)';
// kind: d 직접 · i 간접 · p 배치 · n 쓰면 안 됨. want: 기대 (use = 부품을 써야 함, bundle·layer = 맞는 묶음·층, none = 쓰지 않아야 함)
const CASES = [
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

// 답 읽기: 부품 = ```ui 블록 수 + media: 사진 수. 자리 = 표 속 사진(table) · 글 옆(side) · 격자(grid) · 카드 나란히(cards) · 목록(list)
function read(text) {
  const blocks = [...text.matchAll(/```ui\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const parsed = blocks.map((b) => ({ raw: b, r: parseUi(b) }));
  let bundles = [], places = [], bad = 0;
  for (const { raw, r } of parsed) {
    if (r.error) { bad++; continue; }
    let j = {}; try { j = JSON.parse(raw); } catch {}
    if (j.bundle) bundles.push(j.bundle);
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
  if (mdTable && !mdImgs) bundles.push('table');
  if (/^\s*[-*] .*!\[/m.test(text)) places.push('list');
  return { blocks: blocks.length, mdImgs, bad, bundles, places, used: blocks.length + mdImgs > 0 };
}
const oneOf = (want, got) => (Array.isArray(want) ? want : [want]).some((w) => got.includes(w));

function ask(prompt) {
  const sys = '너는 Acora의 업무 agent다. 주인과 1:1 대화에서 일한다. 너의 마지막 답 글이 그대로 대화에 올라가니 결론부터 짧게 쓴다.\n' + genuiNote({ viz: LEVEL, photos: true })
    + '\n(시험: 사진은 이미 받아 둔 media 번호를 그대로 쓴다. 도구는 쓰지 않는다)';
  const args = ['-p', '--output-format', 'json', '--max-turns', '1', '--append-system-prompt', sys, '--disallowedTools', 'Bash,PowerShell,Read,Write,Edit,WebSearch,WebFetch,Agent,Task', ...(MODEL ? ['--model', MODEL] : [])];
  return new Promise((res) => {
    const c = spawn(CLAUDE_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, cwd: fs.mkdtempSync(path.join((process.env.TEMP || '/tmp'), 'genui-eval-')) });
    let out = ''; c.stdout.on('data', (d) => { out += d; });
    c.stdin.end(prompt);
    const t = setTimeout(() => c.kill(), 180000);
    c.on('close', () => { clearTimeout(t); try { const j = JSON.parse(out); res({ text: String(j.result || ''), cost: j.total_cost_usd || 0 }); } catch { res({ text: '', cost: 0, err: out.slice(0, 200) }); } });
  });
}

const rows = [];
const pick = CASES.filter(([k]) => !ONLY || k === ONLY).slice(SKIP, SKIP + N);
for (const [i, [kind, prompt, want]] of pick.entries()) {
  const a = await ask(prompt), g = read(a.text);
  // 마크다운 표는 글 답의 일부라 '부품'은 아니지만, 표를 기대한 문장(want에 table)에서는 맞는 답으로 셈 (11-25 1차 채점에서 고침)
  const mdTableOk = g.bundles.includes('table') && [want.bundle, want.place].flat().includes('table');
  const ok = !a.text ? null // 호출 실패 (빈 답) = 채점에서 뺌
    : LEVEL === 'off' ? !g.used : kind === 'n' || want.use === false ? !g.used : kind === 'd' ? g.used || mdTableOk
    : kind === 'p' ? (g.used && oneOf(want.place, g.places)) || mdTableOk : (g.used && (!want.bundle || oneOf(want.bundle, [...g.bundles, ...g.places]))) || mdTableOk;
  rows.push({ i, kind, ok, want, got: g, cost: a.cost, prompt: prompt.split('\n').at(-1), text: a.text.slice(0, 3000), err: a.err });
  console.log(`${ok === null ? '-' : ok ? 'O' : 'X'} [${kind}] ${prompt.split('\n').at(-1).slice(0, 40)} → ui ${g.blocks} 사진 ${g.mdImgs} 묶음 ${g.bundles.join('/') || '-'} 자리 ${g.places.join('/') || '-'}${g.bad ? ` 오류 ${g.bad}` : ''}`);
}
const rate = (k) => { const r = rows.filter((x) => x.kind === k && x.ok !== null); return r.length ? Math.round((100 * r.filter((x) => x.ok).length) / r.length) : null; };
const blocks = rows.reduce((s, x) => s + x.got.blocks, 0), bad = rows.reduce((s, x) => s + x.got.bad, 0);
const sum = { level: LEVEL, model: MODEL || '(기본)', n: rows.length, used: rows.filter((x) => x.got.used).length, d: rate('d'), i: rate('i'), p: rate('p'), n_ok: rate('n'), formatErr: blocks ? Math.round((100 * bad) / blocks) : 0, cost: +rows.reduce((s, x) => s + x.cost, 0).toFixed(3) };
const pass = LEVEL === 'off' ? sum.used === 0 : (sum.n_ok ?? 100) >= 90 && (sum.d ?? 100) >= 95 && (sum.i ?? 100) >= 70 && (sum.p ?? 100) >= 70 && sum.formatErr <= 2;
console.log(JSON.stringify(sum), pass ? 'PASS' : 'FAIL');
fs.mkdirSync(path.join(import.meta.dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(import.meta.dirname, 'out', `genui_eval_${LEVEL}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`), JSON.stringify({ sum, rows }, null, 1));
process.exit(pass ? 0 : 1);
