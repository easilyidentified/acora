// 생성형 UI 서버·순수 함수 시험 (docs/specs/generative-ui-v0.md). 서버·진짜 claude 없음
// U1 ```ui 읽기: 묶음 4종 펼침 · 허용 목록 · 사진 주소 · 링크 · 크기·형식 오류 · 사진 끔 · 시각화 끔 글
// U2 AI 지시문: 단계별 (끔·보통·많이 · 사진 끔)
// U3 사진 경로: 그림 판정(SVG·가짜 거절) · 허용 폴더 밖 파일 거절 · 내 PC 주소 받기 거절 · 화면 주소(형식·nosniff·info) · 대화 지우면 사진도 지움
// U4 image_fetch 도구: 사진 끔이면 거절 · 경로 등록 → media:번호 · 세션마다 개수 상한
// U7 (T5 V4·V5) 새 묶음 펼침: 차트 compare·highlight·share · 표 · 값 고르기 · 할 일 · 고치는 목록 · 고르기·일정 · 초안
// U8 (T5 V7) 더 많은 요소 펼침: 차트 7(빈 값 = null 자리 유지 · scatter x·y · heatmap 행 · combo 막대·선 · radar compare) · 이름·값 · 꼬리표 · 탭·접기(칸 = 글 조각) · 칸반 · 달력(달 추정·오류) · 빈 내용 · 끔 글
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseUi, uiPlainText } from '../src/genui/expand.js';
import { genuiNote } from '../server/genui.mjs';
import { checkForm, formAnswers, formByLabel, FORM_FIELDS_MAX, FORM_FORMAT } from '../shared/genuiForm.mjs';
import { createMedia, sniffImage, MEDIA_RATE } from '../server/media.mjs';
import { createAppTools } from '../server/agents/apptools.mjs';
import { cleanQuestions } from '../server/agents/workspace.mjs';

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const P = (o, opt) => parseUi(JSON.stringify(o), opt);
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b80000000049454e44ae426082', 'hex');

// U1
const ppl = P({ bundle: 'people', rows: [{ photo: 'media:mabc1234', name: '김민준', org: '서울대', note: 'AI' }, { photo: 'https://x.test/a.jpg', name: '이서연', org: 'KAIST' }] });
const root = ppl.components?.[0], imgs = (ppl.components || []).filter((c) => c.component === 'Image');
const mt = P({ bundle: 'media-text', photo: 'media:mabc1234', title: '폴드8', text: '얇음', side: 'right' });
const gal = P({ bundle: 'gallery', columns: 9, items: [{ photo: 'media:mabc1234', caption: 'a' }, { photo: 'media:mabc1235', caption: 'b' }] });
const cmp = P({ bundle: 'compare', items: [{ title: 'A', rows: [['가격', '1']] }, { title: 'B', rows: [['가격', '2']] }] });
const bad = [P({ components: [{ id: 'root', component: 'Iframe', url: 'https://a.test' }] }), P({ components: [{ id: 'x', component: 'Text', text: 'a' }] }),
  P({ components: [{ id: 'root', component: 'Link', title: 't', url: 'javascript:alert(1)' }] }), parseUi('{bad'), parseUi('"' + 'x'.repeat(17000) + '"'), P({ bundle: 'compare', items: [{ title: 'A' }] }), P({ bundle: 'nope' })];
const ext = P({ components: [{ id: 'root', component: 'Image', url: 'https://evil.test/a.png', description: '외부' }] });
const off = P({ bundle: 'people', rows: [{ photo: 'media:mabc1234', name: '김', org: '서울대' }] }, { photos: false });
const a2 = parseUi(JSON.stringify([{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'x', theme: { primaryColor: '#f00' }, components: [{ id: 'root', component: 'Text', text: 'hi' }] } }]));
log('U1 묶음 펼침', root?.component === 'Table' && root.columns === 4 && root.header.join() === '사진,이름,소속,메모' && imgs.length === 1 && imgs[0].url === '/api/media/mabc1234' && imgs[0].variant === 'avatar'
  && mt.components[0].component === 'Card' && mt.components.find((c) => c.component === 'Row').children.at(-1).startsWith('img') && gal.components[0].columns === 4 && cmp.components[0].component === 'Grid' && cmp.components[0].columns === 2,
  JSON.stringify({ root, imgs, gal: gal.components?.[0] }));
log('U1 거절 (허용 목록 밖·root 없음·위험 링크·JSON·16KB·비교 1개·모르는 묶음)', bad.every((x) => x.error), bad.map((x) => x.error).join(' | '));
log('U1 인터넷 사진 → 설명 글 · 사진 끔 → 사진 칸 없음 · A2UI 메시지 그대로(테마 버림)', ext.components?.[0].component === 'Text' && ext.components[0].text === '(사진: 외부)' && !('url' in ext.components[0])
  && off.components[0].header.join() === '이름,소속' && !off.components.some((c) => c.component === 'Image') && a2.components?.length === 1 && !JSON.stringify(a2).includes('#f00'), JSON.stringify({ ext, off: off.components?.[0], a2 }));
const plain = uiPlainText(ppl.components);
log('U1 시각화 끔 글', /김민준/.test(plain) && /서울대/.test(plain) && !/사진/.test(plain), plain);

// U5 (G7) 묶음 4개 더: 숫자 묶음·단계·강조 상자·차트
const g7m = P({ bundle: 'metrics', items: [{ label: '조회', value: '193', delta: '+17%' }, { label: '글', value: '412' }] });
const g7s = P({ bundle: 'steps', items: [{ date: '1/6', title: '개막', text: '라스베가스' }, { title: '폐막', photo: 'media:mabc1234' }] });
const g7c = P({ bundle: 'callout', tone: 'warn', title: '주의', text: '시트 권한 없음' });
const g7h = P({ bundle: 'chart', kind: 'bar', title: '매출', labels: ['1월', '2월'], series: [{ name: '매출', values: [3, '5', 'x'] }] });
log('U5 G7 묶음', g7m.components?.[0].component === 'Grid' && g7m.components.filter((c) => c.component === 'Metric').length === 2 && P({ bundle: 'metrics', items: [{ label: 'a', value: '1' }] }).error
  && g7s.components?.[0].component === 'Column' && g7s.components.some((c) => c.component === 'Image') && g7c.components?.[0].tone === 'warn' && g7h.components?.[0].series[0].values.join() === '3,5'
  && /시트 권한 없음/.test(uiPlainText(g7c.components)) && /매출 3·5/.test(uiPlainText(g7h.components)), JSON.stringify({ g7m: g7m.components?.[0], g7s: g7s.components?.[0], g7h: g7h.components?.[0] }));

// U6 (H2) 양식: 펼침·기본값·보내기 버튼 · 낱말 필터 없음('결제일'·'카드 번호' 칸 통과, v19 A5) · 가린 입력칸 거절 · 함수 호출 버튼 거절 · 양식 끈 곳(보드)에서는 거절
const fm = P({ bundle: 'form', title: '검색 조건', fields: [{ key: 'q', label: '검색어', value: 'CES' }, { key: 'k', label: '분야', type: 'choice', options: ['AI', '로봇'] }, { key: 'm', label: '사진 포함', type: 'check', value: true }], submit: '검색' });
const btn = fm.components?.find((c) => c.component === 'Button');
const words = [P({ bundle: 'form', title: '결제 정보', fields: [{ label: '결제일' }] }), P({ bundle: 'form', fields: [{ label: '카드 번호' }] }), P({ components: [{ id: 'root', component: 'TextField', label: '로그인', placeholder: 'password 입력', value: 'x' }] })];
const phish = [P({ components: [{ id: 'root', component: 'TextField', label: '이름', value: 'x', variant: 'obscured' }] }), P({ components: [{ id: 'root', component: 'Button', child: 't', action: { functionCall: { call: 'openUrl' } } }, { id: 't', component: 'Text', text: 'a' }] })];
const noForm = parseUi(JSON.stringify({ bundle: 'form', fields: [{ label: '검색어' }] }), { forms: false });
log('U6 H2 양식', fm.components?.[0].component === 'Card' && fm.dataModel?.form?.q === 'CES' && Array.isArray(fm.dataModel.form.k) && fm.dataModel.form.m === true && btn?.action?.event?.name === 'submit'
  && btn.action.event.context['검색어']?.['@path'] === '/form/q' && phish.every((x) => /비밀번호|보내기/.test(x.error || '')) && words.every((x) => !x.error && x.components?.length) && /양식/.test(noForm.error || ''),
  JSON.stringify({ fm: fm.dataModel, btn: btn?.action, phish: phish.map((x) => x.error), words: words.map((x) => x.error), noForm }));

// U6b (v6 U7b) 양식 검사 원본 하나 (shared/genuiForm.mjs): 화면 펼침(expand)과 서버(ask_user)가 같은 검사 · 칸 6개 넘으면 오류 (자르지 않음) · 형식 설명도 같은 상수
const f7 = Array.from({ length: 7 }, (_, i) => ({ key: 'k' + i, label: '칸' + i })), ck7 = checkForm({ fields: f7 }), ck6 = checkForm({ fields: f7.slice(0, 6) });
const ckl = checkForm({ title: '조사', fields: [{ key: 'h', label: '가설', type: 'long', value: '| a | b |\n|---|---|' }, { key: 'n', label: '개수', type: 'number' }, { key: 'm', label: '분야', type: 'multi', options: ['AI', '로봇'], value: ['로봇', 'x'] }] });
log('U6b 양식 검사 공용 · 6개 넘으면 오류', /6개까지/.test(ck7.error || '') && P({ bundle: 'form', fields: f7 }).error === ck7.error && ck6.form?.fields.length === 6 && FORM_FIELDS_MAX === 6 && FORM_FORMAT.includes('6개까지')
  && ckl.form?.fields[0].type === 'long' && ckl.form.fields[2].value.join() === '로봇' && checkForm({ fields: [{ label: '카드 번호' }] }).error === P({ bundle: 'form', fields: [{ label: '카드 번호' }] }).error
  && formAnswers(ckl.form, { h: 'x', m: ['AI'], z: 1 }).m.join() === 'AI' && formAnswers(ckl.form, 'x') === null && JSON.stringify(formByLabel(ckl.form, { h: 'x', n: '3', m: [] })) === '{"가설":"x","개수":"3","분야":[]}',
  JSON.stringify({ ck7, ck6: ck6.error, ckl }));
// U6c (12-06) AI가 쓴 글은 자르지 않음 (양식 · 질문 카드 · 묶음), 주인이 채운 답만 글자 상한
const L = (n) => '가'.repeat(n);
const ckL = checkForm({ title: L(150), submit: L(50), fields: [{ key: 'a', label: L(90), placeholder: L(120), value: L(3000) }, { key: 'b', label: '고르기', type: 'choice', options: [L(80)] }] });
const qL = cleanQuestions({ questions: Array.from({ length: 5 }, (_, i) => ({ question: L(400) + i, header: L(40), options: [{ label: L(150), description: L(400) }, '짧음'] })) });
const coL = P({ bundle: 'callout', title: L(100), text: L(900) }), stL = P({ bundle: 'steps', items: [{ title: L(200), text: L(900) }] });
log('U6c AI 글 안 자름 · 답만 상한', ckL.form?.title.length === 150 && ckL.form.submit.length === 50 && ckL.form.fields[0].label.length === 90 && ckL.form.fields[0].placeholder.length === 120 && ckL.form.fields[0].value.length === 3000
  && ckL.form.fields[1].options[0].value.length === 80 && formAnswers(ckL.form, { a: L(3000) }).a.length === 2000
  && qL?.length === 5 && qL[0].question.length === 401 && qL[0].header.length === 40 && qL[0].options[0].label.length === 150 && qL[0].options[0].description.length === 400
  && coL.components?.[0].title.length === 100 && coL.components[0].text.length === 900 && stL.components?.some((c) => c.text === `**${L(200)}**`) && stL.components.some((c) => c.text === L(900)),
  JSON.stringify({ e: ckL.error, q: qL?.length, co: coL.error, st: stL.error }));

// U6d (12-07) 묶음 개수도 자르지 않음: 막는 것은 크기(16KB)·깊이뿐 · 비교·숫자는 Grid 줄바꿈 (최소 2개만 오류)
const N = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const g30 = P({ bundle: 'gallery', items: N(30, (i) => ({ photo: 'media:mabc1234', caption: 'c' + i })) });
const p30 = P({ bundle: 'people', rows: N(30, (i) => ({ photo: 'media:mabc1234', name: 'n' + i, org: 'o', note: 'm' })) });
const ch = P({ bundle: 'chart', kind: 'line', labels: N(100, (i) => 'l' + i), series: N(10, (s) => ({ name: 's' + s, values: N(100, (i) => i) })) });
const st13 = P({ bundle: 'steps', items: N(13, (i) => ({ title: '단계 ' + i, text: '설명 ' + i })) }); // 12-07 실제 대화에서 '조각이 너무 많아요'로 깨졌던 모양
const c4 = P({ bundle: 'compare', items: N(4, (i) => ({ title: 'T' + i, rows: N(15, (j) => ['k' + j, 'v']) })) });
const m5 = P({ bundle: 'metrics', items: N(5, (i) => ({ label: 'L' + i, value: String(i) })) });
const raw100 = P({ components: [{ id: 'root', component: 'Column', children: N(99, (i) => 't' + i) }, ...N(99, (i) => ({ id: 't' + i, component: 'Text', text: 'x' }))] });
const bigG = P({ bundle: 'gallery', items: N(400, (i) => ({ photo: 'media:mabc1234', caption: 'caption ' + i })) });
const c1 = P({ bundle: 'compare', items: [{ title: 'A' }] }), m1 = P({ bundle: 'metrics', items: [{ label: 'a', value: '1' }] });
log('U6d 묶음 개수 안 자름 · 비교·숫자 Grid', g30.components?.[0].children.length === 30 && p30.components?.[0].cells.length === 120
  && ch.components?.[0].labels.length === 100 && ch.components[0].series.length === 10 && ch.components[0].series[9].values.length === 100
  && st13.components?.[0].children.length === 13 && c4.components?.[0].component === 'Grid' && c4.components[0].columns === 3 && c4.components[0].children.length === 4
  && c4.components.filter((c) => c.component === 'Table').every((tb) => tb.cells.length === 30)
  && m5.components?.[0].component === 'Grid' && m5.components[0].columns === 4 && m5.components.filter((c) => c.component === 'Metric').length === 5
  && raw100.components?.length === 100 && /16KB/.test(bigG.error || '') && c1.error === '비교는 2개부터' && m1.error === '숫자 묶음은 2개부터',
  JSON.stringify({ g: g30.error, p: p30.error, ch: ch.error, st: st13.error, c4: c4.error, m5: m5.error, raw: raw100.error, big: bigG.error, c1: c1.error, m1: m1.error }));

// U7 (T5 V4·V5) 새 묶음 펼침: 차트 compare = 둘째 계열 · highlight · share · 표 칸 값(글·숫자) 맞춤 · 값 고르기 범위 검사·값 가둠 · 할 일·목록 빈 줄 뺌 · 고르기 보기 · 초안 제목 칸은 줬을 때만 · 시각화 끔 글
{
  const ch = P({ bundle: 'chart', kind: 'bar', labels: ['a', 'b'], series: [{ name: '이번', values: [3, 5] }], compare: { name: '지난', values: [2, 4] }, highlight: 'b' }).components?.[0];
  const sh = P({ bundle: 'chart', kind: 'share', labels: ['a'], series: [{ name: 'x', values: [1] }] }).components?.[0];
  const tb = P({ bundle: 'table', columns: ['날짜', '금액'], rows: [['11/02', 38, '넘침'], ['11/03']] }).components?.[0];
  const pk = P({ bundle: 'pick-number', min: 10, max: 20, value: 99, unit: '만 원' }).components?.[0];
  const cl = P({ bundle: 'checklist', items: ['하나', ' ', { text: '둘' }] }).components?.[0], el0 = P({ bundle: 'edit-list', items: [] }).components?.[0];
  const co = P({ bundle: 'choose', title: 'q', options: ['A', { label: 'B', description: '설명' }, ''], multi: true }).components?.[0], sc = P({ bundle: 'schedule', options: ['12/16 14:00'], multi: true }).components?.[0];
  const dr = P({ bundle: 'draft', to: 'a@b', body: '본문' }).components?.[0], dr2 = P({ bundle: 'draft', to: 'a@b', subject: '', body: 'x' }).components?.[0];
  const plain = uiPlainText([tb, pk, cl, dr]);
  log('U7 새 묶음 펼침', ch?.series.map((x) => x.name).join() === '이번,지난' && ch.highlight === 'b' && sh?.kind === 'share' && tb?.component === 'SortTable' && JSON.stringify(tb.rows) === '[["11/02",38],["11/03",""]]'
    && pk?.component === 'PickNumber' && pk.value === 20 && pk.step === 1 && /min/.test(P({ bundle: 'pick-number', min: 5, max: 5 }).error || '') && cl?.items.join() === '하나,둘' && P({ bundle: 'checklist', items: [] }).error && el0?.items.length === 0
    && co?.component === 'Choose' && co.multi === true && co.options.length === 2 && co.options[1].description === '설명' && sc?.multi === false && P({ bundle: 'choose', options: [] }).error
    && dr?.component === 'Draft' && !('subject' in dr) && dr2?.subject === '' && /11\/02 · 38/.test(plain) && /20만 원/.test(plain) && /하나, 둘/.test(plain) && /a@b/.test(plain),
  JSON.stringify({ ch, tb, pk, co, dr, plain }));
}

// U8 (T5 V7) 더 많은 요소 펼침
{
  const C = (o) => P(o).components?.[0];
  const sc = C({ bundle: 'scatter', x: '가격', y: '판매', points: [{ label: 'A', x: 1, y: 2 }, { label: 'B', x: 'x', y: 3 }], highlight: 'A' });
  const hm = C({ bundle: 'heatmap', columns: ['9시', '12시'], rows: [{ name: '월', values: [1, null] }, { name: '화', values: [2] }] });
  const cb = C({ bundle: 'combo', labels: ['1월'], bar: { name: '매출', values: [3] }, line: { name: '율', values: [5] } });
  const rd = C({ bundle: 'radar', labels: ['a', 'b', 'c'], series: [{ name: 'A', values: [1, 2, 3] }], compare: { name: 'B', values: [3, 2, 1] } });
  const fn = C({ bundle: 'funnel', labels: ['a', 'b'], values: [10, 4] }), tm = C({ bundle: 'treemap', labels: ['a'], values: [1] }), ar = C({ bundle: 'area', labels: ['a'], series: [{ name: 's', values: [1] }] });
  const kv = C({ bundle: 'key-value', items: [['상대', '가나'], { label: '금액', value: 12 }, 'x'] }), bd = C({ bundle: 'badges', items: ['A', ' ', 'B'], highlight: 'B' });
  const tb = P({ bundle: 'tabs', items: [{ title: 'A', text: '**가**' }, { title: 'B', text: '나' }] }), ac = C({ bundle: 'accordion', items: [{ title: '질문', text: '답' }] });
  const kb = C({ bundle: 'kanban', columns: [{ title: '할 일', items: ['x', ' ', { text: 'y' }] }, { title: '끝' }] });
  const ca = C({ bundle: 'calendar', events: [{ date: '2026-12-16', title: '마감' }] }), caBad = P({ bundle: 'calendar', month: '2026-13', events: [] });
  const empties = ['key-value', 'badges', 'tabs', 'accordion', 'kanban'].map((b) => P({ bundle: b, items: [], columns: [] }).error).filter(Boolean).length;
  const plain = uiPlainText([kv, bd, kb, ca, tb.components[0]]);
  log('U8 더 많은 요소 펼침', sc?.kind === 'scatter' && sc.labels.join() === 'A,B' && sc.series[0].name === '가격' && sc.series[0].values[1] === null && sc.highlight === 'A'
    && hm?.labels.join() === '9시,12시' && hm.series.length === 2 && hm.series[0].values[1] === null && cb?.series.map((x) => x.name).join() === '매출,율' && rd?.series.length === 2
    && fn?.series[0].values.join() === '10,4' && tm?.kind === 'treemap' && ar?.kind === 'area' && JSON.stringify(kv?.items) === '[["상대","가나"],["금액",12]]' && bd?.items.join() === 'A,B' && bd.highlight === 'B'
    && tb.components[0].component === 'Tabs' && tb.components[0].labels.join() === 'A,B' && tb.components.slice(1).map((c) => c.text).join() === '**가**,나' && ac?.component === 'Accordion'
    && kb?.columns[0].items.join() === 'x,y' && kb.columns[1].items.length === 0 && ca?.month === '2026-12' && /month/.test(caBad.error || '') && empties === 5
    && /상대: 가나/.test(plain) && /할 일: x, y/.test(plain) && /2026-12-16 마감/.test(plain) && /A · B/.test(plain), JSON.stringify({ sc, hm, kv, kb, ca, caBad, empties, plain }));
}

// U2 (11-28 P1: workflow는 화면 요소가 아니라 workflow_draft 도구 → 지시문 어디에도 묶음 없음 · v6 U7a: 양식도 같음, 묻기 = ask_user 하나)
const n0 = genuiNote({ viz: 'off' }), n1 = genuiNote({ viz: 'normal', photos: true }), n2 = genuiNote({ viz: 'more', photos: true }), n3 = genuiNote({ viz: 'normal', photos: false });
log('U2 지시문 단계', /끔/.test(n0) && !/"bundle":"people"/.test(n0) && !/"bundle":"workflow"/.test(n0) && /보통/.test(n1) && /image_fetch\(\{url, page\}\)/.test(n1) && /"bundle":"people"/.test(n1) && /"bundle":"metrics"/.test(n1) && /"bundle":"chart"/.test(n1) && ![n0, n1, n2].some((n) => /"bundle":"form"/.test(n)) && /비밀번호·결제·인증번호/.test(n1) && /display="panel"/.test(n1)
  && /많이/.test(n2) && /사진 포함: 꺼짐/.test(n3) && !/image_fetch\(\{url, page\}\)/.test(n3), [n0, n2.slice(0, 40), n3.slice(-80)].join(' | '));

// U3
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-genui-')), work = path.join(DIR, 'agent_work', 'AG-1'); fs.mkdirSync(work, { recursive: true });
const media = createMedia({ dataDir: DIR });
fs.writeFileSync(path.join(work, 'face.png'), PNG); fs.writeFileSync(path.join(work, 'fake.png'), '<svg onload=alert(1)>'); fs.writeFileSync(path.join(DIR, 'secret.png'), PNG);
const tryErr = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
const id1 = media.fromFile(path.join(work, 'face.png'), [path.join(DIR, 'agent_work')], { convId: 'CONV-1', page: 'https://site.test/p' });
const eFake = await tryErr(() => media.fromFile(path.join(work, 'fake.png'), [path.join(DIR, 'agent_work')]));
const eOut = await tryErr(() => media.fromFile(path.join(DIR, 'secret.png'), [path.join(DIR, 'agent_work')]));
const eDot = await tryErr(() => media.fromFile(path.join(work, '..', '..', 'secret.png'), [path.join(DIR, 'agent_work')]));
const eLocal = await tryErr(() => media.fetchUrl('http://127.0.0.1:4310/api/media/x'));
const eFile = await tryErr(() => media.fetchUrl('file:///C:/Windows/win.ini'));
log('U3 그림 판정·허용 폴더·내 PC 주소', /^m[0-9a-z]+$/.test(id1) && sniffImage(PNG) === 'png' && sniffImage(Buffer.from('<svg></svg>xxxxxxxx')) === null && eFake === 'NOT_IMAGE' && eOut === 'FILE_OUTSIDE' && eDot === 'FILE_OUTSIDE'
  && eLocal === 'INVALID_URL' && eFile === 'INVALID_URL', JSON.stringify({ id1, eFake, eOut, eDot, eLocal, eFile }));
// U3b AVIF (v19 A8-3): 받는 형식(accept)에 든 avif를 판정·저장·보내기까지 앎
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif'), Buffer.alloc(24)]);
const idA = media.save(AVIF);
log('U3b AVIF 저장', sniffImage(AVIF) === 'avif' && /^m[0-9a-z]+$/.test(idA) && fs.existsSync(path.join(DIR, 'media', idA + '.avif')) && sniffImage(Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypmp42'), Buffer.alloc(24)])) === null, idA);
const fakeRes = () => { const r = { status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; r.headers = h; }, end(b) { r.body = b; } }; return r; };
const sendJson = (res, s, o) => { res.status = s; res.body = o; };
const r1 = fakeRes(); await media.route({ method: 'GET' }, r1, new URL(`http://x/api/media/${id1}`), { sendJson });
const r2 = fakeRes(); await media.route({ method: 'GET' }, r2, new URL(`http://x/api/media/${id1}/info`), { sendJson });
const r3 = fakeRes(); await media.route({ method: 'GET' }, r3, new URL('http://x/api/media/..%2Fsettings'), { sendJson });
log('U3 화면 주소', r1.status === 200 && r1.headers['Content-Type'] === 'image/png' && r1.headers['X-Content-Type-Options'] === 'nosniff' && /default-src 'none'/.test(r1.headers['Content-Security-Policy'])
  && r2.body?.page === 'https://site.test/p' && r3.status === 404, JSON.stringify({ s1: r1.status, h: r1.headers, info: r2.body, s3: r3.status }));
const dropped = media.dropConvs(['CONV-1']);
const r4 = fakeRes(); await media.route({ method: 'GET' }, r4, new URL(`http://x/api/media/${id1}`), { sendJson });
log('U3 대화 지우면 사진도', dropped === 1 && r4.status === 404 && !fs.existsSync(path.join(DIR, 'media', `${id1}.png`)), `${dropped} ${r4.status}`);

// U4 (MCP 처리기를 직접 부름)
let uiPrefs = { viz: 'normal', photos: false };
const tools = createAppTools({ loadDomainStore: async () => ({}), port: () => 0, projects: {}, media, ui: () => uiPrefs, dataDir: DIR });
const mcp = tools({ id: 'AG-1', owner: '@나' }, { convId: 'CONV-2' });
const callTool = async (args) => { const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'image_fetch', arguments: args } }); return r.result; };
const list = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const t0 = await callTool({ path: path.join(work, 'face.png') });
uiPrefs = { viz: 'normal', photos: true };
const t1 = await callTool({ path: path.join(work, 'face.png'), page: 'https://site.test/p' });
const got = String(t1?.content?.[0]?.text || '').match(/media:(m[0-9a-z]+)/)?.[1];
let lastErr = null; for (let i = 1; i < MEDIA_RATE.n + 1; i++) { const t = await callTool({ path: path.join(work, 'face.png') }); if (t.isError) { lastErr = t.content[0].text; break; } }
log('U4 image_fetch', list.result.tools.some((t) => t.name === 'image_fetch') && t0.isError && /사진 포함이 꺼져/.test(t0.content[0].text) && !t1.isError && !!got && media.has(got) && /10분에 24장/.test(lastErr || ''),
  JSON.stringify({ t0, t1, lastErr }));

fs.rmSync(DIR, { recursive: true, force: true });
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} ${pass === results.length ? '통과' : '실패'}`);
process.exit(pass === results.length ? 0 : 1);
