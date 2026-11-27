import React, { useEffect } from 'react';
import AppFrame from './AppFrame.jsx';
import { ME } from '../me.js';

// 시험 전용 (localStorage 'acora.test' === '1' + 주소 ?apptest=<앱 id>): 앱 전환(L2)이 붙기 전에 AppFrame 하나만 띄움. SSE는 App.jsx와 같은 방식
export const appTestId = () => { try { return localStorage.getItem('acora.test') === '1' ? new URLSearchParams(window.location.search).get('apptest') : null; } catch { return null; } };
export default function AppTestMount({ appId }) {
  useEffect(() => {
    const es = new EventSource(`/api/events?originId=apptest&as=${encodeURIComponent(ME)}`);
    es.onopen = () => window.dispatchEvent(new CustomEvent('mmp:sse', { detail: { type: 'SSE_OPEN' } }));
    es.onmessage = (ev) => { try { window.dispatchEvent(new CustomEvent('mmp:sse', { detail: JSON.parse(ev.data) })); } catch { /* 깨진 알림 */ } };
    return () => es.close();
  }, []);
  return <div style={{ position: 'fixed', inset: 0, display: 'flex' }}><AppFrame appId={appId} ME={ME} active /></div>;
}
