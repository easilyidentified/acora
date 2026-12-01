// 생성형 UI ```ui 블록 읽기 (docs/specs/generative-ui-v0.md 4·8절). 화면 없이 도는 순수 함수 (시험: tests/genui_unit.mjs)
// parseUi(raw, {photos}) → { components } (A2UI v1.0 조각 목록, 맨 위 id 'root') 또는 { error: 한 줄 }
// - C층 묶음 {"bundle": people|media-text|gallery|compare, ...} → B층 조각으로 펼침
// - B층 {"components": [...]} → 허용 목록·사진 주소·링크·크기·깊이 검사
// - 사진: media:<번호>만 → /api/media/<번호>. 그 밖의 주소는 그리지 않음. photos=false면 사진 조각을 뺌
export const UI_MAX_BYTES = 16 * 1024, UI_MAX_COMPONENTS = 60, UI_MAX_DEPTH = 4;
export const UI_COMPONENTS = ['Text', 'Image', 'Row', 'Column', 'Card', 'List', 'Divider', 'Table', 'Grid', 'Metric', 'Link', 'Callout', 'Chart', 'Workflow']; // Workflow = workflow 조각 (11-28 S3, shared/plan.mjs 규격)
export const WORKFLOW_MAX_BYTES = PART_BYTES_MAX; // workflow 묶음은 조각 하나 상한까지 (그 밖의 묶음 16KB)
export const UI_FORM_COMPONENTS = ['TextField', 'ChoicePicker', 'CheckBox', 'Button']; // H2 작은 양식 (규격 8절): 버튼 = 주인이 이 값으로 보냄
// 피싱 막기 (8절): 비밀번호·결제·카드·계좌·인증번호·주민번호 입력은 만들 수 없음
export const PHISHING_RE = /비밀\s*번호|패스워드|password|passcode|\bpin\b|카드\s*번호|card\s*number|cvc|cvv|유효\s*기간|결제|계좌|인증\s*번호|otp|주민(등록)?\s*번호|보안\s*코드|security\s*code/i;
import { cleanPlan } from '../../shared/plan.mjs';
import { PART_BYTES_MAX } from '../../shared/parts.mjs';
const MEDIA_RE = /^media:(m[0-9a-z]{6,20})$/;
export const mediaUrl = (s) => { const m = String(s || '').trim().match(MEDIA_RE); return m ? `/api/media/${m[1]}` : null; };
const httpUrl = (s) => { try { const u = new URL(String(s)); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
const str = (v, n = 2000) => String(v ?? '').slice(0, n);
const IMG_VARIANTS = ['icon', 'avatar', 'smallFeature', 'mediumFeature', 'largeFeature', 'header'];

// 묶음 → 조각
function bundle(b, photos) {
  const out = [], add = (c) => { out.push(c); return c.id; };
  let k = 0; const nid = (p) => `${p}${++k}`;
  const img = (src, desc, variant) => (photos && mediaUrl(src) ? add({ id: nid('img'), component: 'Image', url: String(src).trim(), description: str(desc, 200), variant, fit: 'cover' }) : null); // 주소 바꾸기는 check가
  const text = (t, variant) => add({ id: nid('t'), component: 'Text', text: str(t), ...(variant ? { variant } : {}) });
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  switch (b.bundle) {
    case 'workflow': { // workflow 조각 (S3): AI가 만들거나 고친 workflow → 읽기 전용 그림 + [가져오기] [복사]
      const plan = cleanPlan(b.plan); if (!plan) return { error: 'workflow 형식이 맞지 않아요' };
      return { components: [{ id: 'root', component: 'Workflow', title: str(b.title || '이름 없는 workflow', 120), plan }] };
    }
    case 'people': {
      const rows = list(b.rows, 20); if (!rows.length) return { error: '사람 명단이 비었어요' };
      const hasPhoto = photos && rows.some((r) => mediaUrl(r.photo)), hasNote = rows.some((r) => r.note);
      const cells = [];
      for (const r of rows) {
        if (hasPhoto) cells.push(img(r.photo, r.name, 'avatar') || text(' ', 'caption'));
        cells.push(text(`**${str(r.name, 80)}**`)); cells.push(text(str(r.org, 120), 'caption'));
        if (hasNote) cells.push(text(str(r.note, 300)));
      }
      const header = [...(hasPhoto ? ['사진'] : []), '이름', '소속', ...(hasNote ? ['메모'] : [])];
      out.unshift({ id: 'root', component: 'Table', header, columns: header.length, cells }); return { components: out };
    }
    case 'media-text': {
      const p = img(b.photo, b.title, 'largeFeature');
      const col = add({ id: nid('col'), component: 'Column', children: [text(`### ${str(b.title, 120)}`), text(str(b.text))], weight: 2 });
      if (!p) { out.unshift({ id: 'root', component: 'Card', child: col }); return { components: out }; }
      out.find((c) => c.id === p).weight = 1;
      const row = add({ id: nid('row'), component: 'Row', children: b.side === 'right' ? [col, p] : [p, col], align: 'center' });
      out.unshift({ id: 'root', component: 'Card', child: row }); return { components: out };
    }
    case 'gallery': {
      const items = list(b.items, 12); if (!items.length) return { error: '사진 격자가 비었어요' };
      const kids = items.map((it) => add({ id: nid('cell'), component: 'Column', children: [img(it.photo, it.caption, 'mediumFeature'), text(str(it.caption, 120), 'caption')].filter(Boolean), align: 'center' }));
      out.unshift({ id: 'root', component: 'Grid', columns: Math.min(4, Math.max(2, +b.columns || 3)), children: kids }); return { components: out };
    }
    case 'compare': {
      const items = list(b.items, 3); if (items.length < 2) return { error: '비교는 2~3개' };
      const cards = items.map((it) => {
        const rows = list(it.rows, 12).filter((r) => Array.isArray(r) && r.length >= 2);
        const kids = [img(it.photo, it.title, 'mediumFeature'), text(`### ${str(it.title, 80)}`),
          rows.length ? add({ id: nid('tb'), component: 'Table', columns: 2, cells: rows.flatMap((r) => [text(str(r[0], 80), 'caption'), text(str(r[1], 300))]) }) : null].filter(Boolean);
        return add({ id: nid('card'), component: 'Card', child: add({ id: nid('col'), component: 'Column', children: kids }), weight: 1 });
      });
      out.unshift({ id: 'root', component: 'Row', children: cards }); return { components: out };
    }
    case 'metrics': { // G7 숫자 묶음: 행에 숫자 카드 2~4개
      const items = list(b.items, 4); if (items.length < 2) return { error: '숫자 묶음은 2~4개' };
      out.unshift({ id: 'root', component: 'Row', children: items.map((it) => add({ id: nid('mt'), component: 'Metric', label: str(it.label, 60), value: str(it.value, 40), ...(it.delta ? { delta: str(it.delta, 20) } : {}), weight: 1 })) });
      return { components: out };
    }
    case 'steps': { // G7 단계·타임라인: 번호(또는 날짜) · 제목 · 설명 (+ 사진)
      const items = list(b.items, 12); if (!items.length) return { error: '단계가 비었어요' };
      const kids = items.map((it, i) => {
        const head = text(`**${it.date ? str(it.date, 30) : i + 1}**`), body = add({ id: nid('sc'), component: 'Column', children: [text(`**${str(it.title, 120)}**`), ...(it.text ? [text(str(it.text, 600))] : [])], weight: 4 });
        const p = img(it.photo, it.title, 'smallFeature');
        out.find((c) => c.id === head).weight = 1;
        return add({ id: nid('st'), component: 'Row', children: [head, body, ...(p ? [p] : [])] });
      });
      out.unshift({ id: 'root', component: 'Column', children: kids }); return { components: out };
    }
    case 'form': { // H2 작은 양식: 칸 1~6개 + 보내기 버튼. 값은 dataModel /form/<key>, 버튼 = 주인이 이 값으로 보냄
      const fields = list(b.fields, 6); if (!fields.length) return { error: '양식 칸이 비었어요' };
      const model = {}, kids = [], ctx = {};
      fields.forEach((f, i) => {
        const key = /^[a-z][\w]{0,30}$/i.test(f?.key || '') ? f.key : `f${i + 1}`, label = str(f?.label || key, 60), path = `/form/${key}`;
        ctx[label] = { '@path': path };
        if (f.type === 'choice' || f.type === 'multi') {
          const options = list(f.options, 12).map((o) => (typeof o === 'string' ? { label: str(o, 60), value: str(o, 60) } : { label: str(o?.label, 60), value: str(o?.value ?? o?.label, 60) }));
          model[key] = Array.isArray(f.value) ? f.value.map(String) : f.value ? [String(f.value)] : [];
          kids.push(add({ id: nid('ch'), component: 'ChoicePicker', label, options, value: { '@path': path }, variant: f.type === 'multi' ? 'multipleSelection' : 'mutuallyExclusive', displayStyle: 'chips' }));
        } else if (f.type === 'check') {
          model[key] = !!f.value; kids.push(add({ id: nid('cb'), component: 'CheckBox', label, value: { '@path': path } }));
        } else {
          model[key] = f.value != null ? String(f.value) : '';
          kids.push(add({ id: nid('tf'), component: 'TextField', label, value: { '@path': path }, variant: f.type === 'long' ? 'longText' : f.type === 'number' ? 'number' : 'shortText', ...(f.placeholder ? { placeholder: str(f.placeholder, 80) } : {}) }));
        }
      });
      const btn = add({ id: nid('btn'), component: 'Button', child: text(str(b.submit || '보내기', 30)), variant: 'primary', action: { event: { name: 'submit', context: ctx } } });
      const col = add({ id: nid('col'), component: 'Column', children: [...(b.title ? [text(`**${str(b.title, 80)}**`)] : []), ...kids, btn] });
      out.unshift({ id: 'root', component: 'Card', child: col });
      return { components: out, dataModel: { form: model } };
    }
    case 'callout': // G7 강조 상자: 꼭 봐야 할 것 1개
      out.unshift({ id: 'root', component: 'Callout', tone: ['warn', 'info', 'ok'].includes(b.tone) ? b.tone : 'info', ...(b.title ? { title: str(b.title, 80) } : {}), text: str(b.text, 600) });
      return { components: out };
    case 'chart': { // G7 차트 (옛 위젯 차트와 같은 모양)
      const labels = list(b.labels, 60).map((x) => str(x, 40)), series = list(b.series, 8).map((s) => ({ name: str(s?.name, 40), values: list(s?.values, 60).map(Number).filter(Number.isFinite) }));
      out.unshift({ id: 'root', component: 'Chart', kind: ['line', 'bar', 'pie'].includes(b.kind) ? b.kind : 'bar', labels, series, ...(b.title ? { title: str(b.title, 80) } : {}) });
      return { components: out };
    }
    default: return { error: `모르는 묶음: ${str(b.bundle, 40)}` };
  }
}

// 조각 검사·고치기 (사진 주소 바꾸기, 링크 주소, 허용 목록, 개수·깊이)
function check(comps, photos, forms = false) {
  if (!Array.isArray(comps) || !comps.length) return { error: '조각이 없어요' };
  if (comps.length > UI_MAX_COMPONENTS) return { error: `조각이 너무 많아요 (${UI_MAX_COMPONENTS}개까지)` };
  const byId = new Map(), out = [];
  for (const c0 of comps) {
    if (!c0 || typeof c0 !== 'object' || typeof c0.id !== 'string' || !c0.id) return { error: '조각에 id가 없어요' };
    if (!UI_COMPONENTS.includes(c0.component) && !(forms && UI_FORM_COMPONENTS.includes(c0.component))) return { error: `쓸 수 없는 조각: ${str(c0.component, 40)}` };
    if (UI_FORM_COMPONENTS.includes(c0.component)) {
      if (c0.component === 'TextField' && c0.variant === 'obscured') return { error: '비밀번호·결제·인증 입력은 만들 수 없어요' };
      const words = [c0.label, c0.placeholder, ...(Array.isArray(c0.options) ? c0.options.map((o) => o?.label) : [])].filter((x) => typeof x === 'string').join(' ');
      if (PHISHING_RE.test(words)) return { error: '비밀번호·결제·인증 입력은 만들 수 없어요' };
      if (c0.component === 'Button' && c0.action && !c0.action.event) return { error: '버튼은 보내기(event)만 쓸 수 있어요' }; // 함수 호출(call) 금지
    }
    if (byId.has(c0.id)) return { error: `같은 id가 두 번: ${str(c0.id, 40)}` };
    const c = { ...c0 };
    if (c.component === 'Image') {
      const u = photos && mediaUrl(c.url);
      if (!u) { // 그릴 수 없는 사진 (인터넷 주소·사진 끔) → 설명 글 한 줄 (사진 끔이면 빈칸)
        const alt = str(c.description || '', 200);
        for (const k of ['url', 'description', 'fit', 'variant']) delete c[k];
        Object.assign(c, { component: 'Text', text: photos && alt ? `(사진: ${alt})` : ' ', variant: 'caption' });
      } else { c.url = u; if (c.variant && !IMG_VARIANTS.includes(c.variant)) delete c.variant; }
    }
    if (c.component === 'Workflow') { const plan = cleanPlan(c.plan); if (!plan) return { error: 'workflow 형식이 맞지 않아요' }; c.plan = plan; c.title = str(c.title || '이름 없는 workflow', 120); }
    if (c.component === 'Link') { const u = httpUrl(c.url); if (!u) return { error: '링크 주소는 http·https만' }; c.url = u; }
    byId.set(c.id, c); out.push(c);
  }
  if (!byId.has('root')) return { error: '맨 위 조각 id는 root' };
  const kids = (c) => [...(Array.isArray(c.children) ? c.children : []), ...(typeof c.child === 'string' ? [c.child] : []), ...(Array.isArray(c.cells) ? c.cells : [])];
  let tooDeep = false; const seen = new Set();
  const walk = (id, d) => { if (seen.has(id)) return; seen.add(id); if (d > UI_MAX_DEPTH + 2) { tooDeep = true; return; } const c = byId.get(id); if (c) for (const k of kids(c)) walk(k, d + 1); };
  walk('root', 0);
  if (tooDeep) return { error: '조각이 너무 깊게 겹쳤어요' };
  return { components: out };
}

export function parseUi(raw, opts = {}) {
  const photos = opts.photos !== false;
  const t = String(raw || '');
  const bytes = new TextEncoder().encode(t).length; // 묶음 종류마다 상한: workflow는 조각 하나 상한, 나머지 16KB
  if (bytes > WORKFLOW_MAX_BYTES) return { error: '화면 요소가 너무 커요' };
  let j; try { j = JSON.parse(t); } catch { return { error: '형식이 맞지 않아요 (JSON)' }; }
  if (Array.isArray(j)) j = j.find((m) => m?.createSurface)?.createSurface || {}; // A2UI 메시지 그대로 써도 받음 (테마·dataModel은 버림)
  else if (j?.createSurface) j = j.createSurface;
  if (bytes > UI_MAX_BYTES && j?.bundle !== 'workflow') return { error: '화면 요소가 너무 커요 (16KB까지)' };
  const forms = opts.forms !== false;
  if (j && typeof j.bundle === 'string') { if (j.bundle === 'form' && !forms) return { error: '여기서는 양식을 쓸 수 없어요' }; const r = bundle(j, photos); if (r.error) return r; const c = check(r.components, photos, forms); return c.error ? c : { ...c, ...(r.dataModel ? { dataModel: r.dataModel } : {}) }; }
  if (j && Array.isArray(j.components)) { const c = check(j.components, photos, forms); if (c.error) return c; const dm = j.data ?? j.dataModel; return dm && typeof dm === 'object' && !Array.isArray(dm) && JSON.stringify(dm).length <= 8192 ? { ...c, dataModel: dm } : c; }
  return { error: '형식이 맞지 않아요 (bundle 또는 components)' };
}

// 시각화 끔: 조각의 글만 뽑아 마크다운으로 (사진은 뺌)
export function uiPlainText(comps) {
  const lines = [];
  for (const c of comps || []) {
    if (c.component === 'Text' && String(c.text || '').trim()) lines.push(String(c.text).replace(/^#{1,6}\s*/, '').trim());
    else if (c.component === 'Metric') lines.push(`${c.label}: ${c.value}${c.delta ? ` (${c.delta})` : ''}`);
    else if (c.component === 'Link') lines.push(`[${c.title || c.url}](${c.url})`);
    else if (c.component === 'Callout') lines.push([c.title, c.text].filter(Boolean).join(': '));
    else if (c.component === 'Chart') lines.push(`${c.title || '차트'}: ${(c.series || []).map((x) => `${x.name} ${x.values.join('·')}`).join(' / ')}`);
  }
  return lines.filter((l) => l && !/^\(사진: /.test(l)).map((l) => `- ${l}`).join('\n');
}
