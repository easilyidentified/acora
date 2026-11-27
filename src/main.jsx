import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import AppTestMount, { appTestId } from './apps/AppTestMount.jsx';
import PluginsPage from './apps/PluginsPage.jsx';
import { ME } from './me.js';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'; // 글꼴을 앱에 묶음 (Google 글꼴 안 씀, 인터넷 없이도 같음)
import './shell.css';
import { applyThemePrefs } from './themePrefs.js';

// 테마: 기본 어두움, 설정에서 고른 값(localStorage)을 그리기 전에 적용 (깜빡임 없게)
try { if (localStorage.getItem('acora.theme') === 'light') document.documentElement.dataset.theme = 'light'; } catch { /* 저장소 못 씀 → 기본 */ }
// 바탕화면 앱: 창 버튼(최소화·최대화·닫기)이 위 44px 줄 위에 그려짐 → 전체 화면 덮개(크게 보기 등)는 그 줄 아래에서 시작 (--tb, 11-27)
if (typeof window !== 'undefined' && window.acoraDesktop) document.documentElement.style.setProperty('--tb', '44px');
applyThemePrefs(); // 테마 조절 (강조색·글자 크기·간격·모서리, src/themePrefs.js)

// 시험 전용 (localStorage 'acora.test' === '1' + 주소 ?pluginstest): 플러그인 화면 하나만 띄움 (사이드바 연결 전 시험, tests/plugins_ui.mjs)
const pluginsTest = () => { try { return localStorage.getItem('acora.test') === '1' && new URLSearchParams(window.location.search).has('pluginstest'); } catch { return false; } };
const rootEl = document.getElementById('root');
createRoot(rootEl).render(
  <React.StrictMode>
    {appTestId() ? <AppTestMount appId={appTestId()} /> : pluginsTest() ? <div style={{ position: 'fixed', inset: 0, overflow: 'auto', padding: 24 }}><PluginsPage ME={ME} /></div> : <App />}
  </React.StrictMode>
);
