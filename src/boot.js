// 화면 언어를 먼저 정하고(서버 = settings.json lang 원본) 그 다음에 화면 모듈을 불러옴 → 모듈 맨 위 표의 t()도 그 언어 (v15 4-0)
// 언어가 바뀌면(SSE SETTINGS_UPDATED {lang}) 창을 다시 그림
import { setLang, getLang } from '../shared/i18n/index.mjs';

fetch('/api/settings/lang').then((x) => x.json()).catch(() => null).then((r) => {
  setLang(r?.lang);
  document.documentElement.lang = getLang();
  window.addEventListener('mmp:sse', (e) => { const m = e.detail || {}; if (m.type === 'SETTINGS_UPDATED' && m.lang && m.lang !== getLang()) window.location.reload(); });
  return import('./main.jsx');
});
