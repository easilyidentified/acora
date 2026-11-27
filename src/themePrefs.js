// 테마 조절 (생성형 UI 규격 10절, T1): 강조색 · 글자 크기 · 간격 · 모서리. 이 PC에만 (localStorage 'acora.themePrefs')
// 원리: Acora 화면과 생성형 UI(A2UI) 부품이 같은 토큰(src/shell.css)을 씀 → <html> style에 토큰을 덮어쓰면 둘 다 함께 바뀜
// - 강조색: 무채색(기본 토큰) 또는 판 6색. 강조색 위 글자색 = 흰·검 중 대비 큰 쪽. 지금 바탕과 대비 3:1 미만인 색은 고를 수 없음 (WCAG 1.4.11)
// - 글자 크기: 대화 글·부품만 (--msg-scale, .aw-msgs zoom). limit: 메뉴·편집기 글자는 그대로 (편집기 좌표가 zoom에 흔들림)
// - 간격: 대화 글 사이·부품 칸 간격 (--msg-gap, --gu-gap) · 모서리: --r-ctl·--r-md·--r-card
export const THEME_PREFS_KEY = 'acora.themePrefs';
export const ACCENTS = [['mono', '무채색', null], ['blue', '파랑', '#3b82f6'], ['teal', '청록', '#0d9488'], ['green', '초록', '#16a34a'], ['violet', '보라', '#8b5cf6'], ['orange', '주황', '#ea580c'], ['rose', '장미', '#e11d48']];
export const SIZES = [['s', '작게', 0.92], ['m', '보통', 1], ['l', '크게', 1.12]];
export const DENSITY = [['tight', '촘촘', 18, 8], ['normal', '보통', 28, 12], ['loose', '넉넉', 40, 18]];
export const RADII = [['sharp', '각지게', [3, 4, 6]], ['normal', '보통', [6, 8, 12]], ['round', '둥글게', [10, 14, 20]]];
export const DEFAULT_PREFS = { accent: 'mono', size: 'm', density: 'normal', radius: 'normal' };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h) => { const [r, g, b] = hex(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const bgOf = (theme) => (theme === 'light' ? '#ffffff' : '#1f1f21'); // src/shell.css --bg
export const accentOk = (color, theme) => !color || contrast(color, bgOf(theme)) >= 3;
const mix = (h, t, k) => '#' + hex(h).map((c, i) => Math.round((c * (1 - k) + hex(t)[i] * k) * 255).toString(16).padStart(2, '0')).join('');

export function loadThemePrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(THEME_PREFS_KEY) || '{}') }; } catch { return { ...DEFAULT_PREFS }; }
}
// 토큰 덮어쓰기 (기본값이면 지움 → shell.css 그대로)
export function applyThemePrefs(p = loadThemePrefs()) {
  const st = document.documentElement.style, theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const color = ACCENTS.find((a) => a[0] === p.accent)?.[2];
  for (const k of ['--accent', '--accent-hover', '--accent-soft', '--accent-line', '--on-accent']) st.removeProperty(k);
  if (color && accentOk(color, theme)) {
    const on = contrast(color, '#ffffff') >= contrast(color, '#111113') ? '#ffffff' : '#111113';
    st.setProperty('--accent', color); st.setProperty('--on-accent', on);
    st.setProperty('--accent-hover', mix(color, theme === 'light' ? '#000000' : '#ffffff', 0.15));
    st.setProperty('--accent-soft', mix(color, bgOf(theme), 0.82)); st.setProperty('--accent-line', mix(color, bgOf(theme), 0.6));
  }
  const size = SIZES.find((s) => s[0] === p.size)?.[2] ?? 1;
  const den = DENSITY.find((d) => d[0] === p.density) || DENSITY[1];
  const rad = (RADII.find((r) => r[0] === p.radius) || RADII[1])[2];
  st.setProperty('--msg-scale', String(size)); st.setProperty('--msg-gap', `${den[2]}px`); st.setProperty('--gu-gap', `${den[3]}px`);
  ['--r-ctl', '--r-md', '--r-card'].forEach((k, i) => st.setProperty(k, `${rad[i]}px`));
  document.documentElement.dataset.themeAccent = color && accentOk(color, theme) ? p.accent : 'mono';
}
export function saveThemePrefs(p) {
  try { localStorage.setItem(THEME_PREFS_KEY, JSON.stringify(p)); } catch { /* 저장소 못 씀 */ }
  applyThemePrefs(p);
}
