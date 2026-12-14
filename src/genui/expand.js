// 생성형 UI ```ui 블록 읽기 (docs/specs/generative-ui-v0.md 4·8절). 화면 없이 도는 순수 함수 (시험: tests/genui_unit.mjs)
// parseUi(raw, {photos}) → { components } (A2UI v1.0 조각 목록, 맨 위 id 'root') 또는 { error: 한 줄 }
// - C층 묶음 {"bundle": people|media-text|gallery|compare|… (목록 원본 shared/genui/registry.mjs)} → B층 조각으로 펼침
// - B층 {"components": [...]} → 허용 목록·사진 주소·링크·크기·깊이 검사
// - 글·개수를 자르지 않음 (12-07): 막는 것은 크기(16KB)·깊이뿐. 비교·숫자 묶음은 Grid로 줄바꿈 (최소 2개만)
// - 사진: media:<번호>만 → /api/media/<번호>. 그 밖의 주소는 그리지 않음. photos=false면 사진 조각을 뺌
export const UI_MAX_BYTES = 16 * 1024, UI_MAX_DEPTH = 4;
export const UI_COMPONENTS = PART_NAMES; // 목록 원본 shared/genui/registry.mjs (D9). Workflow = workflow 조각 (11-28 S3, shared/plan.mjs 규격)
export const WORKFLOW_MAX_BYTES = PART_BYTES_MAX; // workflow 묶음은 조각 하나 상한까지 (그 밖의 묶음 16KB)
export const UI_FORM_COMPONENTS = ['TextField', 'ChoicePicker', 'CheckBox', 'Button']; // H2 작은 양식 (규격 8절): 버튼 = 주인이 이 값으로 보냄
// 피싱 막기 (8절): 가린 입력칸(variant obscured)은 만들 수 없음 = 화면이 비밀값을 받는 모양 자체를 막음. 낱말 검사는 없앰 (v19 A5)
import { checkForm, formValue, PHISHING_ERR } from '../../shared/genuiForm.mjs';
import { cleanPlan } from '../../shared/plan.mjs';
import { PART_BYTES_MAX } from '../../shared/parts.mjs';
import { t } from '../../shared/i18n/index.mjs';
import { PART_NAMES } from '../../shared/genui/registry.mjs';
const MEDIA_RE = /^media:(m[0-9a-z]{6,20})$/;
let mediaMap = null; // 저장한 아티팩트 안 (T5 V6): 사진을 문서에 담아 둠 = 번호 → data: 주소 (아티팩트는 /api를 못 읽음, src/genui/artifact.jsx)
export const setMediaMap = (m) => { mediaMap = m; };
export const mediaUrl = (s) => { const m = String(s || '').trim().match(MEDIA_RE); return m ? mediaMap?.[m[1]] || `/api/media/${m[1]}` : null; };
const httpUrl = (s) => { try { const u = new URL(String(s)); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
const str = (v) => String(v ?? ''); // AI가 쓴 글은 자르지 않음 (12-06, 화면이 줄바꿈 · 전체 크기는 UI_MAX_BYTES)
const cut = (v, n) => String(v ?? '').slice(0, n); // 오류 글에 넣는 잘못된 값만 짧게
const IMG_VARIANTS = ['icon', 'avatar', 'smallFeature', 'mediumFeature', 'largeFeature', 'header'];

// 묶음 → 조각
function bundle(b, photos) {
  const out = [], add = (c) => { out.push(c); return c.id; };
  let k = 0; const nid = (p) => `${p}${++k}`;
  const img = (src, desc, variant) => (photos && mediaUrl(src) ? add({ id: nid('img'), component: 'Image', url: String(src).trim(), description: str(desc), variant, fit: 'cover' }) : null); // 주소 바꾸기는 check가
  const text = (t, variant) => add({ id: nid('t'), component: 'Text', text: str(t), ...(variant ? { variant } : {}) });
  const list = (v) => (Array.isArray(v) ? v : []);
  switch (b.bundle) {
    case 'workflow': { // workflow 조각 (S3): AI가 만들거나 고친 workflow → 읽기 전용 그림 + [가져오기] [복사]
      const plan = cleanPlan(b.plan); if (!plan) return { error: t('expand.err.workflowFormat') };
      return { components: [{ id: 'root', component: 'Workflow', title: str(b.title || t('expand.untitledWorkflow')), plan }] };
    }
    case 'people': {
      const rows = list(b.rows); if (!rows.length) return { error: t('expand.err.peopleEmpty') };
      const hasPhoto = photos && rows.some((r) => mediaUrl(r.photo)), hasNote = rows.some((r) => r.note);
      const cells = [];
      for (const r of rows) {
        if (hasPhoto) cells.push(img(r.photo, r.name, 'avatar') || text(' ', 'caption'));
        cells.push(text(`**${str(r.name)}**`)); cells.push(text(str(r.org), 'caption'));
        if (hasNote) cells.push(text(str(r.note)));
      }
      const header = [...(hasPhoto ? [t('expand.col.photo')] : []), t('common.name'), t('expand.col.affiliation'), ...(hasNote ? [t('expand.col.note')] : [])];
      out.unshift({ id: 'root', component: 'Table', header, columns: header.length, cells }); return { components: out };
    }
    case 'media-text': {
      const p = img(b.photo, b.title, 'largeFeature');
      const col = add({ id: nid('col'), component: 'Column', children: [text(`### ${str(b.title)}`), text(str(b.text))], weight: 2 });
      if (!p) { out.unshift({ id: 'root', component: 'Card', child: col }); return { components: out }; }
      out.find((c) => c.id === p).weight = 1;
      const row = add({ id: nid('row'), component: 'Row', children: b.side === 'right' ? [col, p] : [p, col], align: 'center' });
      out.unshift({ id: 'root', component: 'Card', child: row }); return { components: out };
    }
    case 'gallery': {
      const items = list(b.items); if (!items.length) return { error: t('expand.err.photoGridEmpty') };
      const kids = items.map((it) => add({ id: nid('cell'), component: 'Column', children: [img(it.photo, it.caption, 'mediumFeature'), text(str(it.caption), 'caption')].filter(Boolean), align: 'center' }));
      out.unshift({ id: 'root', component: 'Grid', columns: Math.min(4, Math.max(2, +b.columns || 3)), children: kids }); return { components: out };
    }
    case 'compare': {
      const items = list(b.items); if (items.length < 2) return { error: t('expand.err.compareMin') };
      const cards = items.map((it) => {
        const rows = list(it.rows).filter((r) => Array.isArray(r) && r.length >= 2);
        const kids = [img(it.photo, it.title, 'mediumFeature'), text(`### ${str(it.title)}`),
          rows.length ? add({ id: nid('tb'), component: 'Table', columns: 2, cells: rows.flatMap((r) => [text(str(r[0]), 'caption'), text(str(r[1]))]) }) : null].filter(Boolean);
        return add({ id: nid('card'), component: 'Card', child: add({ id: nid('col'), component: 'Column', children: kids }) });
      });
      out.unshift({ id: 'root', component: 'Grid', columns: Math.min(cards.length, 3), children: cards }); return { components: out }; // 줄바꿈: 4개부터 다음 줄
    }
    case 'metrics': { // G7 숫자 묶음: 숫자 카드 격자 (한 줄 4개까지, 넘으면 다음 줄)
      const items = list(b.items); if (items.length < 2) return { error: t('expand.err.statsMin') };
      out.unshift({ id: 'root', component: 'Grid', columns: Math.min(items.length, 4), children: items.map((it) => add({ id: nid('mt'), component: 'Metric', label: str(it.label), value: str(it.value), ...(it.delta ? { delta: str(it.delta) } : {}) })) });
      return { components: out };
    }
    case 'steps': { // G7 단계·타임라인: 번호(또는 날짜) · 제목 · 설명 (+ 사진)
      const items = list(b.items); if (!items.length) return { error: t('expand.err.stepsEmpty') };
      const kids = items.map((it, i) => {
        const head = text(`**${it.date ? str(it.date) : i + 1}**`), body = add({ id: nid('sc'), component: 'Column', children: [text(`**${str(it.title)}**`), ...(it.text ? [text(str(it.text))] : [])], weight: 4 });
        const p = img(it.photo, it.title, 'smallFeature');
        out.find((c) => c.id === head).weight = 1;
        return add({ id: nid('st'), component: 'Row', children: [head, body, ...(p ? [p] : [])] });
      });
      out.unshift({ id: 'root', component: 'Column', children: kids }); return { components: out };
    }
    case 'form': { // H2 작은 양식: 검사 = shared/genuiForm.mjs (ask_user 양식과 같은 원본, v6 U7b). 값은 dataModel /form/<key>, 버튼 = 주인이 이 값으로 보냄
      const ck = checkForm(b); if (ck.error) return ck;
      const model = {}, kids = [], ctx = {};
      for (const f of ck.form.fields) {
        const path = `/form/${f.key}`, v = formValue(f);
        ctx[f.label] = { '@path': path };
        if (f.type === 'choice' || f.type === 'multi') {
          model[f.key] = Array.isArray(v) ? v : v ? [v] : [];
          kids.push(add({ id: nid('ch'), component: 'ChoicePicker', label: f.label, options: f.options, value: { '@path': path }, variant: f.type === 'multi' ? 'multipleSelection' : 'mutuallyExclusive', displayStyle: 'chips' }));
        } else if (f.type === 'check') {
          model[f.key] = v; kids.push(add({ id: nid('cb'), component: 'CheckBox', label: f.label, value: { '@path': path } }));
        } else if (['date', 'link', 'file', 'image'].includes(f.type)) {
          model[f.key] = v; kids.push(add({ id: nid('ff'), component: 'FormField', label: f.label, value: { '@path': path }, format: f.type, ...(f.placeholder ? { placeholder: f.placeholder } : {}) }));
        } else {
          model[f.key] = v;
          kids.push(add({ id: nid('tf'), component: 'TextField', label: f.label, value: { '@path': path }, variant: f.type === 'long' ? 'longText' : f.type === 'number' ? 'number' : 'shortText', ...(f.placeholder ? { placeholder: f.placeholder } : {}) }));
        }
      }
      const btn = add({ id: nid('btn'), component: 'Button', child: text(ck.form.submit || t('common.send')), variant: 'primary', action: { event: { name: 'submit', context: ctx } } });
      const col = add({ id: nid('col'), component: 'Column', children: [...(ck.form.title ? [text(`**${ck.form.title}**`)] : []), ...kids, btn] });
      out.unshift({ id: 'root', component: 'Card', child: col });
      return { components: out, dataModel: { form: model } };
    }
    case 'callout': // G7 강조 상자: 꼭 봐야 할 것 1개
      out.unshift({ id: 'root', component: 'Callout', tone: ['warn', 'info', 'ok'].includes(b.tone) ? b.tone : 'info', ...(b.title ? { title: str(b.title) } : {}), text: str(b.text) });
      return { components: out };
    case 'chart': { // G7 차트 (옛 위젯 차트와 같은 모양) · T5 V4: share(비중) · compare = 지난 기간 계열(겹 막대) · highlight = AI가 짚은 항목 하나
      const ser = (s) => ({ name: str(s?.name), values: list(s?.values).map(Number).filter(Number.isFinite) });
      const labels = list(b.labels).map((x) => str(x)), series = list(b.series).map(ser);
      const kind = ['line', 'bar', 'share', 'pie'].includes(b.kind) ? b.kind : 'bar';
      if (b.compare && typeof b.compare === 'object' && (kind === 'bar' || kind === 'line')) series.splice(1, 0, ser(b.compare)); // 이번 · 지난 순서
      out.unshift({ id: 'root', component: 'Chart', kind, labels, series, ...(b.title ? { title: str(b.title) } : {}), ...(b.highlight != null && b.highlight !== '' ? { highlight: str(b.highlight) } : {}) });
      return { components: out };
    }
    case 'table': { // T5 V4 표: 머리 눌러 정렬 · 5줄 + '외 N건' (칸 값 = 글·숫자)
      const columns = list(b.columns).map((x) => str(x)); if (!columns.length) return { error: t('expand.err.tableColumns') };
      const rows = list(b.rows).filter(Array.isArray).map((r) => columns.map((_, k) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? r[k] : str(r[k]))));
      out.unshift({ id: 'root', component: 'SortTable', columns, rows, ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    }
    case 'pick-number': { // T5 V4 값 고르기 (시안 Budget)
      const n = (v) => (Number.isFinite(+v) && v !== '' && v !== null ? +v : null), min = n(b.min), max = n(b.max), step = n(b.step);
      if (min == null || max == null || !(min < max)) return { error: t('expand.err.pickRange') };
      const base = b.base && n(b.base.value) != null ? { label: str(b.base.label), value: n(b.base.value) } : null;
      out.unshift({ id: 'root', component: 'PickNumber', min, max, step: step > 0 ? step : 1, value: Math.min(max, Math.max(min, n(b.value) ?? min)),
        ...(b.title ? { title: str(b.title) } : {}), ...(b.label ? { label: str(b.label) } : {}), ...(b.unit ? { unit: str(b.unit) } : {}), ...(base ? { base } : {}) });
      return { components: out };
    }
    case 'checklist': case 'edit-list': { // T5 V4 할 일 (시안 Todo) · V5 고치는 목록
      const items = list(b.items).map((x) => str(x?.text ?? x)).filter((x) => x.trim()); if (!items.length && b.bundle === 'checklist') return { error: t('expand.err.listEmpty') };
      out.unshift({ id: 'root', component: b.bundle === 'checklist' ? 'Checklist' : 'EditList', items, ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    }
    case 'draft': // T5 V5 메일·메시지 초안: subject 칸은 AI가 줬을 때만 (메시지는 제목 없음)
      out.unshift({ id: 'root', component: 'Draft', to: str(b.to), body: str(b.body), ...(b.subject != null ? { subject: str(b.subject) } : {}), ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    case 'schedule': case 'choose': { // T5 V5 일정 고르기 · 고르기 = 질문 카드와 같은 부품 (보기 + 직접 입력)
      const options = list(b.options).map((o) => (o && typeof o === 'object' ? { label: str(o.label), ...(o.description ? { description: str(o.description) } : {}) } : { label: str(o) })).filter((o) => o.label.trim());
      if (!options.length) return { error: t('expand.err.optionsEmpty') };
      out.unshift({ id: 'root', component: 'Choose', title: str(b.title), options, multi: b.bundle === 'choose' && !!b.multi });
      return { components: out };
    }
    case 'area': case 'radar': case 'combo': case 'funnel': case 'treemap': case 'scatter': case 'heatmap': { // T5 V7 더 많은 차트 → Chart 조각 (그리는 곳 ChartView 하나). 빈 값 = null (칸·점 자리 유지)
      const nv = (v) => (v === null || v === '' || !Number.isFinite(+v) ? null : +v), ser = (s) => ({ name: str(s?.name), values: list(s?.values).map(nv) });
      let labels = list(b.labels).map(str), series;
      if (b.bundle === 'scatter') { const pts = list(b.points).filter((p) => p && typeof p === 'object'); labels = pts.map((p) => str(p.label)); series = [{ name: str(b.x), values: pts.map((p) => nv(p.x)) }, { name: str(b.y), values: pts.map((p) => nv(p.y)) }]; }
      else if (b.bundle === 'heatmap') { labels = list(b.columns).map(str); series = list(b.rows).map(ser); }
      else if (b.bundle === 'combo') series = [ser(b.bar), ...(b.line ? [ser(b.line)] : [])];
      else if (b.bundle === 'funnel' || b.bundle === 'treemap') series = [{ name: str(b.title), values: list(b.values).map(nv) }];
      else { series = list(b.series).map(ser); if (b.bundle === 'radar' && b.compare && typeof b.compare === 'object') series.push(ser(b.compare)); }
      out.unshift({ id: 'root', component: 'Chart', kind: b.bundle, labels, series, ...(b.title ? { title: str(b.title) } : {}), ...(b.highlight != null && b.highlight !== '' ? { highlight: str(b.highlight) } : {}) });
      return { components: out };
    }
    case 'key-value': { // T5 V7 이름·값: [["이름","값"]] 또는 [{label, value}]
      const items = list(b.items).map((r) => (Array.isArray(r) ? r : r && typeof r === 'object' ? [r.label ?? r.key, r.value] : null)).filter(Boolean).map(([k, v]) => [str(k), typeof v === 'number' && Number.isFinite(v) ? v : str(v)]);
      if (!items.length) return { error: t('expand.err.listEmpty') };
      out.unshift({ id: 'root', component: 'KeyValue', items, ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    }
    case 'badges': { // T5 V7 꼬리표
      const items = list(b.items).map((x) => str(x?.text ?? x)).filter((x) => x.trim()); if (!items.length) return { error: t('expand.err.listEmpty') };
      out.unshift({ id: 'root', component: 'Badges', items, ...(b.highlight != null && b.highlight !== '' ? { highlight: str(b.highlight) } : {}) });
      return { components: out };
    }
    case 'tabs': case 'accordion': { // T5 V7 탭 · 접기: 칸 안 = 마크다운 글 조각
      const items = list(b.items).filter((x) => x && typeof x === 'object'); if (!items.length) return { error: t('expand.err.listEmpty') };
      const kids = items.map((it) => text(str(it.text)));
      out.unshift({ id: 'root', component: b.bundle === 'tabs' ? 'Tabs' : 'Accordion', labels: items.map((it) => str(it.title)), children: kids, ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    }
    case 'kanban': { // T5 V7 칸반: 칸마다 카드 글
      const columns = list(b.columns).filter((c) => c && typeof c === 'object').map((c) => ({ title: str(c.title), items: list(c.items).map((x) => str(x?.text ?? x)).filter((x) => x.trim()) }));
      if (!columns.length) return { error: t('expand.err.columnsEmpty') };
      out.unshift({ id: 'root', component: 'Kanban', columns, ...(b.title ? { title: str(b.title) } : {}) });
      return { components: out };
    }
    case 'calendar': { // T5 V7 달력: month 'YYYY-MM' (없으면 첫 일정의 달)
      const events = list(b.events).filter((e) => e && typeof e === 'object').map((e) => ({ date: str(e.date), title: str(e.title) }));
      const ok = (x) => /^\d{4}-(0[1-9]|1[0-2])$/.test(x), month = ok(str(b.month)) ? str(b.month) : events.map((e) => e.date.slice(0, 7)).find(ok);
      if (!month) return { error: t('expand.err.calendarMonth') };
      out.unshift({ id: 'root', component: 'Calendar', month, events, ...(b.title ? { title: str(b.title) } : {}), ...(b.highlight ? { highlight: str(b.highlight) } : {}) });
      return { components: out };
    }
    default: return { error: t('expand.err.unknownBundle', { cut: cut(b.bundle, 40) }) };
  }
}

// 조각 검사·고치기 (사진 주소 바꾸기, 링크 주소, 허용 목록, 깊이)
function check(comps, photos, forms = false) {
  if (!Array.isArray(comps) || !comps.length) return { error: t('expand.err.noComponents') };
  const byId = new Map(), out = [];
  for (const c0 of comps) {
    if (!c0 || typeof c0 !== 'object' || typeof c0.id !== 'string' || !c0.id) return { error: t('expand.err.noId') };
    if (!UI_COMPONENTS.includes(c0.component) && !(forms && UI_FORM_COMPONENTS.includes(c0.component))) return { error: t('expand.err.badComponent', { cut: cut(c0.component, 40) }) };
    if (UI_FORM_COMPONENTS.includes(c0.component)) {
      if (c0.component === 'TextField' && c0.variant === 'obscured') return { error: PHISHING_ERR };
      if (c0.component === 'Button' && c0.action && !c0.action.event) return { error: t('expand.err.buttonEvent') }; // 함수 호출(call) 금지
    }
    if (byId.has(c0.id)) return { error: t('expand.err.dupId', { cut: cut(c0.id, 40) }) };
    const c = { ...c0 };
    if (c.component === 'Image') {
      const u = photos && mediaUrl(c.url);
      if (!u) { // 그릴 수 없는 사진 (인터넷 주소·사진 끔) → 설명 글 한 줄 (사진 끔이면 빈칸)
        const alt = str(c.description || '');
        for (const k of ['url', 'description', 'fit', 'variant']) delete c[k];
        Object.assign(c, { component: 'Text', text: photos && alt ? t('expand.photoAlt', { alt }) : ' ', variant: 'caption' });
      } else { c.url = u; if (c.variant && !IMG_VARIANTS.includes(c.variant)) delete c.variant; }
    }
    if (c.component === 'Workflow') { const plan = cleanPlan(c.plan); if (!plan) return { error: t('expand.err.workflowFormat') }; c.plan = plan; c.title = str(c.title || t('expand.untitledWorkflow')); }
    if (c.component === 'Link') { const u = httpUrl(c.url); if (!u) return { error: t('expand.err.linkProtocol') }; c.url = u; }
    byId.set(c.id, c); out.push(c);
  }
  if (!byId.has('root')) return { error: t('expand.err.rootId') };
  const kids = (c) => [...(Array.isArray(c.children) ? c.children : []), ...(typeof c.child === 'string' ? [c.child] : []), ...(Array.isArray(c.cells) ? c.cells : [])];
  let tooDeep = false; const seen = new Set();
  const walk = (id, d) => { if (seen.has(id)) return; seen.add(id); if (d > UI_MAX_DEPTH + 2) { tooDeep = true; return; } const c = byId.get(id); if (c) for (const k of kids(c)) walk(k, d + 1); };
  walk('root', 0);
  if (tooDeep) return { error: t('expand.err.tooDeep') };
  return { components: out };
}

export function parseUi(raw, opts = {}) {
  const photos = opts.photos !== false;
  const t_ = String(raw || '');
  const bytes = new TextEncoder().encode(t_).length; // 묶음 종류마다 상한: workflow는 조각 하나 상한, 나머지 16KB
  if (bytes > WORKFLOW_MAX_BYTES) return { error: t('expand.err.tooLarge') };
  let j; try { j = JSON.parse(t_); } catch { return { error: t('expand.err.badJson') }; }
  if (Array.isArray(j)) j = j.find((m) => m?.createSurface)?.createSurface || {}; // A2UI 메시지 그대로 써도 받음 (테마·dataModel은 버림)
  else if (j?.createSurface) j = j.createSurface;
  if (bytes > UI_MAX_BYTES && j?.bundle !== 'workflow') return { error: t('expand.err.tooLarge16') };
  const forms = opts.forms !== false;
  if (j && typeof j.bundle === 'string') { if (j.bundle === 'form' && !forms) return { error: t('expand.err.noForms') }; const r = bundle(j, photos); if (r.error) return r; const c = check(r.components, photos, forms); return c.error ? c : { ...c, bundle: j.bundle, ...(r.dataModel ? { dataModel: r.dataModel } : {}) }; } // bundle = 상자 모양 고르기 (registry boxOf)
  if (j && Array.isArray(j.components)) { const c = check(j.components, photos, forms); if (c.error) return c; const dm = j.data ?? j.dataModel; return dm && typeof dm === 'object' && !Array.isArray(dm) && JSON.stringify(dm).length <= 8192 ? { ...c, dataModel: dm } : c; }
  return { error: t('expand.err.badShape') };
}

// 시각화 끔: 조각의 글만 뽑아 마크다운으로 (사진은 뺌)
export function uiPlainText(comps) {
  const lines = [];
  for (const c of comps || []) {
    if (c.component === 'Text' && String(c.text || '').trim()) lines.push(String(c.text).replace(/^#{1,6}\s*/, '').trim());
    else if (c.component === 'Metric') lines.push(`${c.label}: ${c.value}${c.delta ? ` (${c.delta})` : ''}`);
    else if (c.component === 'Link') lines.push(`[${c.title || c.url}](${c.url})`);
    else if (c.component === 'Callout') lines.push([c.title, c.text].filter(Boolean).join(': '));
    else if (c.component === 'Chart') lines.push(`${c.title || t('expand.chartFallback')}: ${(c.series || []).map((x) => `${x.name} ${x.values.join('·')}`).join(' / ')}`);
    else if (c.component === 'SortTable') lines.push([c.title, (c.columns || []).join(' · '), ...(c.rows || []).map((r) => r.join(' · '))].filter(Boolean).join('\n  '));
    else if (['Checklist', 'EditList', 'Choose'].includes(c.component)) lines.push(`${c.title ? `${c.title}: ` : ''}${(c.items || (c.options || []).map((o) => o.label)).join(', ')}`);
    else if (c.component === 'PickNumber') lines.push(`${c.title || c.label || ''}: ${c.value}${c.unit || ''}`);
    else if (c.component === 'Draft') lines.push([c.title, c.to, c.subject, c.body].filter(Boolean).join('\n  '));
    else if (c.component === 'KeyValue') lines.push([c.title, ...(c.items || []).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('\n  '));
    else if (c.component === 'Badges') lines.push((c.items || []).join(', '));
    else if (c.component === 'Tabs' || c.component === 'Accordion') lines.push((c.labels || []).join(' · ')); // 칸 안 글은 Text 조각으로 뒤따름
    else if (c.component === 'Kanban') lines.push([c.title, ...(c.columns || []).map((x) => `${x.title}: ${x.items.join(', ')}`)].filter(Boolean).join('\n  '));
    else if (c.component === 'Calendar') lines.push([c.title || c.month, ...(c.events || []).map((e) => `${e.date} ${e.title}`)].filter(Boolean).join('\n  '));
  }
  return lines.filter((l) => l && !/^\(사진: /.test(l)).map((l) => `- ${l}`).join('\n');
}
