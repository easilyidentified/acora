// 테마 조절 (생성형 UI 규격 10절 T1 · v3 설정 창 S2~S4): 테마 · 강조색 · 글자 크기 · 간격 · 모서리 · 움직임 정도. 이 PC에만
//   테마 = localStorage 'acora.theme' (cream|gray|dark|system, 옛 light = cream) · 나머지 = 'acora.themePrefs'
// 원리: Acora 화면과 생성형 UI(A2UI) 부품이 같은 토큰(src/tokens.css --a-*)을 씀 → <html> style에 토큰을 덮어쓰면 둘 다 함께 바뀜
// - 테마 (시안 v3): 저장값 넷(cream·gray·dark·system). 그리는 밝기는 둘(<html data-theme="light"> | 없음) + 밝을 때 색조(data-tone="gray")
//   밝기만 읽는 곳(아티팩트·창 버튼·차트)은 data-theme 그대로. system = OS 값을 따름(밝으면 크림)
// - 강조색: 판 id 또는 '#rrggbb'. Silver = 무채색(기본 토큰). 강조색 위 글자색 = 흰·검 중 대비 큰 쪽. 지금 바탕과 대비 3:1 미만이면 적용 안 함 (WCAG 1.4.11)
//   덮어쓰는 곳 = 원본 --a-accent* (src/tokens.css) → Tailwind 화면·앱 SDK 색(src/apps/host.js)도 같이 바뀜
// - 글자 크기: 배수 (대화 글·부품만, --msg-scale). 메뉴·편집기 글자는 그대로 (대화 속 캔버스는 vendor/flow.css가 제 배율로 되돌림: 좌표가 zoom에 흔들리지 않게)
// - 간격: 배수 (--msg-gap 24px · --gu-gap 12px 기준) · 모서리: 기준 px r → --r-ctl·--r-md·--r-lg·--r-card = r×0.75 · r · r×1.25 · r×1.5
// - 움직임 정도: 0~1.5 → <html>의 --m (움직임 토큰이 모든 시간에 곱함, docs/specs/next-build-v3.md 8절)
// 옛 저장값(s·m·l, blue 등)은 읽을 때 ALIAS 표 한 곳에서만 바꿈
export const THEME_KEY = 'acora.theme';
export const THEME_PREFS_KEY = 'acora.themePrefs';
export const ACCENTS = [['azure', 'Azure', '#5b8def'], ['iris', 'Iris', '#8b87f6'], ['orchid', 'Orchid', '#c58af0'], ['jade', 'Jade', '#34b89a'], ['honey', 'Honey', '#e3a64a'], ['coral', 'Coral', '#ee7a6d'], ['silver', 'Silver', null]];
// 연속 값의 범위 (설정 슬라이더도 이 표를 씀)
export const RANGES = { size: [0.85, 1.3], density: [0.8, 1.4], radius: [0, 16], motion: [0, 1.5] };
export const DEFAULT_PREFS = { accent: 'silver', size: 1, density: 1, radius: 8, motion: 1, recent: [] };
// 옛 이름 → 새 값 (한 곳). accent는 Bots 얼굴 색(look.color)도 이 표로 읽음
const ALIAS = {
  accent: { mono: 'silver', blue: 'azure', violet: 'iris', teal: 'jade', green: 'jade', orange: 'honey', rose: 'coral' },
  size: { s: 0.92, m: 1, l: 1.12 },
  density: { tight: 0.8, normal: 1, loose: 1.4 },
  radius: { sharp: 4, normal: 8, round: 14 },
};
const HEX = /^#[0-9a-f]{6}$/i;
export const accentId = (v) => ALIAS.accent[v] || v;
// 강조색 값 → 색 (판 id면 판 색, '#rrggbb'면 그대로, Silver·모르는 값 = null 무채색)
export const accentColor = (v) => (HEX.test(v || '') ? v.toLowerCase() : ACCENTS.find((a) => a[0] === accentId(v))?.[2] || null);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h) => { const [r, g, b] = hex(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const bgOf = (theme) => (theme === 'light' ? '#fffdf9' : '#212124'); // src/tokens.css --a-box
export const accentOk = (color, theme) => !color || contrast(color, bgOf(theme)) >= 3;
const mix = (h, t, k) => '#' + hex(h).map((c, i) => Math.round((c * (1 - k) + hex(t)[i] * k) * 255).toString(16).padStart(2, '0')).join('');

const num = (k, v) => { const x = typeof v === 'number' ? v : ALIAS[k]?.[v]; const [lo, hi] = RANGES[k]; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : DEFAULT_PREFS[k]; };
// 저장값 → 지금 형식 (옛 이름·깨진 값 정리)
export function normalizePrefs(o = {}) {
  const a = accentId(o.accent);
  return {
    accent: HEX.test(a || '') ? a.toLowerCase() : ACCENTS.some((x) => x[0] === a) ? a : DEFAULT_PREFS.accent,
    size: num('size', o.size), density: num('density', o.density), radius: num('radius', o.radius), motion: num('motion', o.motion),
    recent: Array.isArray(o.recent) ? o.recent.filter((c) => HEX.test(c)).map((c) => c.toLowerCase()).slice(0, 8) : [],
  };
}
export function loadThemePrefs() {
  try { return normalizePrefs(JSON.parse(localStorage.getItem(THEME_PREFS_KEY) || '{}')); } catch { return normalizePrefs(); }
}
export const renderedTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
// 토큰 덮어쓰기 (강조색이 Silver거나 대비가 모자라면 지움 → tokens.css 그대로)
export function applyThemePrefs(p = loadThemePrefs()) {
  const st = document.documentElement.style, theme = renderedTheme();
  const color = accentColor(p.accent), ok = !!color && accentOk(color, theme);
  for (const k of ['--a-accent', '--a-accent-hover', '--a-accent-soft', '--a-accent-line', '--a-on-accent']) st.removeProperty(k);
  if (ok) {
    const on = contrast(color, '#ffffff') >= contrast(color, '#111113') ? '#ffffff' : '#111113';
    st.setProperty('--a-accent', color); st.setProperty('--a-on-accent', on);
    st.setProperty('--a-accent-hover', mix(color, theme === 'light' ? '#000000' : '#ffffff', 0.15));
    st.setProperty('--a-accent-soft', mix(color, bgOf(theme), 0.82)); st.setProperty('--a-accent-line', mix(color, bgOf(theme), 0.6));
  }
  st.setProperty('--msg-scale', String(p.size));
  st.setProperty('--msg-gap', `${Math.round(24 * p.density)}px`); st.setProperty('--gu-gap', `${Math.round(12 * p.density)}px`);
  [0.75, 1, 1.25, 1.5].forEach((k, i) => st.setProperty(['--r-ctl', '--r-md', '--r-lg', '--r-card'][i], `${Math.round(p.radius * k)}px`));
  st.setProperty('--m', String(p.motion));
  document.documentElement.dataset.themeAccent = ok ? p.accent : 'silver';
}
export function saveThemePrefs(p) {
  const n = normalizePrefs(p);
  try { localStorage.setItem(THEME_PREFS_KEY, JSON.stringify(n)); } catch { /* 저장소 못 씀 */ }
  applyThemePrefs(n);
  return n;
}

// ---- 테마 (cream | gray | dark | system) ----
const osDark = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null);
export const THEMES = ['cream', 'gray', 'dark', 'system'];
export const loadTheme = () => { try { const t = localStorage.getItem(THEME_KEY); return t === 'light' ? 'cream' : THEMES.includes(t) ? t : 'dark'; } catch { return 'dark'; } };
// 저장값 → 그리는 밝기 (light | dark)
export const resolveTheme = (t) => (t === 'system' ? (osDark()?.matches === false ? 'light' : 'dark') : t === 'cream' || t === 'gray' || t === 'light' ? 'light' : 'dark');
export function applyTheme(t = loadTheme()) {
  const r = resolveTheme(t);
  const d = document.documentElement.dataset;
  if (r === 'light') d.theme = 'light'; else delete d.theme;
  if (r === 'light' && t === 'gray') d.tone = 'gray'; else delete d.tone;
  window.acoraDesktop?.setTheme?.(r); // 바탕화면 앱: 창 버튼 영역 색 맞춤
  applyThemePrefs(); // 강조색 대비는 바탕에 따라 다름 → 다시 계산
  window.dispatchEvent(new Event('acora:theme')); // 설정 창이 지금 그린 테마로 대비를 다시 봄
}
export function saveTheme(t) {
  try { localStorage.setItem(THEME_KEY, t); } catch { /* 저장소 못 씀 */ }
  applyTheme(t);
}
// 시작 때 한 번: 저장한 테마 적용 + OS 값이 바뀌면 (system일 때) 다시 적용
export function startTheme() {
  applyTheme();
  osDark()?.addEventListener?.('change', () => { if (loadTheme() === 'system') applyTheme('system'); });
}
