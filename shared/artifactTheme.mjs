// 아티팩트 테마 전달 + HTML이 아닌 내용의 기본 화면 (서버·화면 공용, 의존성 없음)
// 테마 값 = 앱 화면 document.documentElement.dataset.theme ('light' | 없음 = 어두움). /lib/acora-artifact.css가 :root[data-theme=light]·기본(어두움)을 정의
import { t, fmtNum, getLang } from './i18n/index.mjs';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// <html> 태그에 data-theme="dark|light"를 넣은 HTML (기존 data-theme는 바꿈). 태그가 없으면 감쌈 (<!DOCTYPE>은 맨 앞 유지)
export function themeHtml(html, theme) {
  const t = theme === 'light' ? 'light' : 'dark', s = String(html ?? '');
  const m = /<html(?=[\s>])([^>]*)>/i.exec(s);
  if (m) {
    const attrs = m[1].replace(/\sdata-theme\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '');
    return s.slice(0, m.index) + `<html${attrs} data-theme="${t}">` + s.slice(m.index + m[0].length);
  }
  const d = /^\s*<!doctype[^>]*>/i.exec(s), head = d ? d[0] : '<!DOCTYPE html>', rest = d ? s.slice(d[0].length) : s; // 조각도 표준 모드로
  return `${head}<html data-theme="${t}">${rest}</html>`;
}

// ---------- HTML이 아닌 내용(JSON·글) → 읽기 좋은 기본 화면 (Workflow 저장 단계) ----------
const ROWS_MAX = 500, COLS_MAX = 20, DEPTH_MAX = 3;
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const cell = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const fmt = (v) => (isNum(v) ? fmtNum(v) : cell(v));

function table(rows) {
  const cols = [];
  for (const r of rows.slice(0, ROWS_MAX)) for (const k of Object.keys(r)) if (!cols.includes(k) && cols.length < COLS_MAX) cols.push(k);
  const numCol = cols.map((k) => rows.every((r) => r[k] === undefined || r[k] === null || isNum(r[k])));
  const th = cols.map((k, i) => `<th${numCol[i] ? ' class="num"' : ''}>${esc(k)}</th>`).join('');
  const tr = rows.slice(0, ROWS_MAX).map((r) => `<tr>${cols.map((k, i) => `<td${numCol[i] ? ' class="num"' : ''}>${esc(fmt(r[k]))}</td>`).join('')}</tr>`).join('');
  const more = rows.length > ROWS_MAX ? `<p class="faint">${esc(t('artifactTheme.rowsOf', { n: fmtNum(rows.length), max: ROWS_MAX }))}</p>` : '';
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>${more}`;
}

function render(v, depth) {
  if (Array.isArray(v)) {
    if (!v.length) return `<p class="empty">${esc(t('artifactTheme.empty'))}</p>`;
    if (v.every(plain)) return table(v);
    return `<ul>${v.slice(0, ROWS_MAX).map((x) => `<li>${plain(x) || Array.isArray(x) ? (depth < DEPTH_MAX ? render(x, depth + 1) : esc(cell(x))) : esc(fmt(x))}</li>`).join('')}</ul>`;
  }
  if (plain(v)) {
    const ks = Object.keys(v);
    if (!ks.length) return `<p class="empty">${esc(t('artifactTheme.empty'))}</p>`;
    const flat = ks.filter((k) => !(v[k] !== null && typeof v[k] === 'object') || depth >= DEPTH_MAX);
    const deep = ks.filter((k) => !flat.includes(k));
    const kv = flat.length ? `<dl class="kv">${flat.map((k) => `<dt>${esc(k)}</dt><dd>${esc(fmt(v[k]))}</dd>`).join('')}</dl>` : '';
    const H = depth === 0 ? 'h2' : 'h3';
    return kv + deep.map((k) => `<${H}>${esc(k)}</${H}>${render(v[k], depth + 1)}`).join('');
  }
  return `<p style="white-space:pre-wrap;max-width:none">${esc(cell(v))}</p>`;
}

// content: 문자열(글 또는 JSON 글) | 값. 반환 = /lib/acora-artifact.css를 쓰는 HTML 한 장
export function dataPage(title, content) {
  let v = content;
  if (typeof v === 'string' && /^\s*[[{]/.test(v)) { try { v = JSON.parse(v); } catch { /* JSON 아님 → 글 */ } }
  const wrap = typeof v === 'string' ? 'report' : 'page';
  return `<!DOCTYPE html><html lang="${getLang()}"><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="/lib/acora-artifact.css"></head>`
    + `<body><div class="${wrap}"><h1>${esc(title)}</h1>${render(v, 0)}</div></body></html>`;
}
