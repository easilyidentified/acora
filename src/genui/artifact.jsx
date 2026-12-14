// 저장한 대화 속 요소 = HTML 아티팩트 안에서 그리는 코드 (T5 V6). 빌드 = /lib/acora-ui.js · acora-ui.css (vite.config.mjs artifactLib)
// 문서(src/genui/vizSave.js vizHtml) = <script type="application/json" id="acora-el">{raw, media?, state?(저장 때 대화에서 보이던 값)}</script> → 대화와 같은 WidgetCard로 그림 (따로 만든 그리기 없음)
// - 사람이 고친 값(체크·고친 값) = Acora.data 행 하나 {key:'el', state} (대화의 uiState 대신). 읽기 전용 화면(기본 앱 등)은 쓰기가 실패해도 화면 안에서는 그대로
// - 대화로 보내는 단추([정하기]·[보내기 요청])는 숨김 (artifact.css): 아티팩트에는 받을 대화가 없음
// - 색 = 앱 토큰, 밝기 = <html data-theme> (앱이 /raw?theme=로 넣음, shared/artifactTheme.mjs)
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../app.css';
import './artifact.css';
import WidgetCard from '../widgets/WidgetCard.jsx';
import { UiState } from './uiState.js';
import { setMediaMap } from './expand.js';
import { setLang } from '../../shared/i18n/index.mjs';

const KEY = 'el';
async function main() {
  setLang(document.documentElement.lang);
  const el = JSON.parse(document.getElementById('acora-el').textContent);
  if (el.media) setMediaMap(Object.fromEntries(Object.entries(el.media).filter(([, v]) => /^data:image\//.test(v)))); // 문서는 AI가 고칠 수 있음 → 그림 data: 주소만
  const D = window.Acora?.data;
  let row = null, timer, q = Promise.resolve();
  try { row = (await D.get()).find((r) => r.key === KEY) || null; } catch { /* 데이터 칸 없음 = 처음 값 */ }
  const store = {
    get: () => (row ? row.state : el.state), // 고친 적 없으면 저장할 때 담은 값 (대화에서 보이던 그대로)
    save: (_, v) => { // 끌기·타자마다 쓰지 않게 0.3초 모아서 · 쓰기는 한 줄로 (처음 add가 끝나기 전에 또 add하지 않게)
      clearTimeout(timer);
      timer = setTimeout(() => { q = q.then(() => (row?._id ? D.update(row._id, { state: v }) : D.add({ key: KEY, state: v }))).then((r) => { row = r; }, () => {}); }, 300);
    },
  };
  createRoot(document.getElementById('acora-ui')).render(<UiState.Provider value={store}><WidgetCard raw={el.raw} stateKey={KEY} /></UiState.Provider>);
}
main();
