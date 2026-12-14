// 위젯 표기 (docs/specs/batch-next-2.md '위젯 표기'): 코드 펜스 ```widget + JSON {type, title?, data}
// type: chart {kind:'line'|'bar'|'share'|'pie', labels:[], series:[{name, values:[]}]} · table {columns:[], rows:[[]]} · image {src} (옛 workflow·automation = 연결도 Automation, 11-28 제거 → 모르는 종류)
// 검사만 (화면 없음). 실패 = { error: 한 줄 } → 화면은 코드 그대로 + 한 줄 오류
export const WIDGET_TYPES = ['chart', 'table', 'image', 'ui']; // ui = 생성형 UI ```ui 블록 그대로 (H1, docs/specs/generative-ui-v0.md)
import { PART_BYTES_MAX } from '../../shared/parts.mjs';
import { t } from '../../shared/i18n/index.mjs';
const UI_WIDGET_MAX = PART_BYTES_MAX + 8 * 1024; // 대화 속 ```ui (workflow 묶음 포함, 11-28 S3)
export const WIDGET_MAX = 48 * 1024; // JSON 바이트 상한
const CHART_KINDS = ['line', 'bar', 'share', 'pie', 'area', 'radar', 'combo', 'funnel', 'treemap', 'scatter', 'heatmap']; // share = 한 줄 비중 막대 (T5 V4 시안 Share) · area~heatmap = T5 V7 (AI는 ui 묶음으로 냄)
const isArr = Array.isArray;
const isObj = (v) => !!v && typeof v === 'object' && !isArr(v);
const cell = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

const CHECK = {
  chart: (d) => {
    if (!CHART_KINDS.includes(d.kind)) return t('parse.check.chartKind');
    if (!isArr(d.labels) || !d.labels.every(cell)) return t('parse.check.chartLabels');
    if (!isArr(d.series) || !d.series.length) return t('parse.check.chartSeriesEmpty');
    if (!d.series.every((s) => isObj(s) && isArr(s.values) && s.values.every((v) => v === null || Number.isFinite(v)))) return t('parse.check.chartSeriesValues');
    return null;
  },
  table: (d) => {
    if (!isArr(d.columns) || !d.columns.every(cell)) return t('parse.check.tableColumns');
    if (!isArr(d.rows) || !d.rows.every((r) => isArr(r) && r.every(cell))) return t('parse.check.tableRows');
    return null;
  },
  image: (d) => (typeof d.src === 'string' && d.src.trim() ? null : t('parse.check.imageSrc')),
  ui: (d) => (typeof d.raw === 'string' && d.raw.trim() && d.raw.length <= UI_WIDGET_MAX ? null : t('parse.check.uiRaw')), // 묶음별 상한은 genui/expand.js parseUi
};

// 이미 객체인 위젯 검사 → { widget } | { error }
export function checkWidget(w) {
  if (!isObj(w)) return { error: t('parse.widgetNotObject') };
  if (!WIDGET_TYPES.includes(w.type)) return { error: t('parse.unknownType', { v: String(w.type ?? t('common.none')).slice(0, 30) }) };
  if (!isObj(w.data)) return { error: t('parse.noData') };
  const bad = CHECK[w.type](w.data);
  if (bad) return { error: bad };
  return { widget: { type: w.type, title: typeof w.title === 'string' ? w.title.slice(0, 120) : '', data: w.data } };
}

// 펜스 본문 글 → { widget } | { error }
export function parseWidget(raw) {
  const s = String(raw || '');
  const bytes = new TextEncoder().encode(s).length;
  if (bytes > UI_WIDGET_MAX) return { error: t('parse.tooLarge') };
  let w;
  try { w = JSON.parse(s); } catch { return { error: t('parse.jsonError') }; }
  if (bytes > WIDGET_MAX && w?.type !== 'ui') return { error: t('parse.tooLarge') }; // 대화 속 화면 요소(ui)는 workflow 묶음 상한까지 (S3)
  return checkWidget(w);
}

// 이미지: 앱 안 파일만 (같은 출처의 옛 agent 자료 링크 = 작업 폴더 '자료' 폴더 · Workflow 결과 파일). 그 밖은 null → 그리지 않고 이름만
const APP_FILE = /^\/api\/(projects|workflows)\/[\w.-]{1,80}\/files\/[^/?#\\]+(\?[^#\\]*)?$/;
export function appImageSrc(src, as) {
  const s = String(src || '').trim();
  if (!APP_FILE.test(s) || /(^|\/)\.\.(\/|$)|%2e%2e|%2f|%5c/i.test(s)) return null;
  const u = new URL(s, 'http://x');
  u.search = ''; if (as) u.searchParams.set('as', as); // 자료 내려받기는 보는 사람(as)으로만 — AI가 넣은 쿼리는 버림
  const old = u.pathname.match(/^\/api\/projects\/([\w.-]+)\/files\/([^/]+)$/);
  if (old) { // 옛 agent 자료 링크 (12-02 F11 전 글): 자료 파일은 작업 폴더 '자료' 폴더에 그대로 있음 → 작업 폴더 파일 API로 (서버가 작업 폴더 안인지 확인)
    u.pathname = `/api/agents/${old[1]}/work/file`; try { u.searchParams.set('path', `자료/${decodeURIComponent(old[2])}`); } catch { return null; }
  }
  return u.pathname + u.search;
}
export const fileName = (src) => { const t = String(src || '').split(/[?#]/)[0].split(/[/\\]/).filter(Boolean).pop() || String(src || ''); try { return decodeURIComponent(t).slice(0, 80); } catch { return t.slice(0, 80); } };
