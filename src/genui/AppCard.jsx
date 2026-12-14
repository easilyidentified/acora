// MCP 앱 카드 (T5b, docs/specs/mcp-apps-v0.md 3·4절): 대화 속 상자(Box.jsx Block · Full) 안에 2겹 iframe
// <AppCard app={단계의 app} convId msgId step as />
// - 화면(ui:// HTML)·도구 부르기는 서버가 그 단계의 서버로만 (/api/mcp-apps/resource|call). 이 화면은 "어느 단계"만 말함
// - 바깥 iframe = 서버 중계 페이지(/mcp-app/proxy, 출처 없음) · 안 iframe = 앱 (중계가 만듦, allow-same-origin 없음)
// - 받는 메시지 = 바깥 iframe 창에서 온 것만 (source + origin 'null'). 앱이 top.postMessage로 바로 보내면 source가 달라 버림
// - 전체 화면 = 같은 iframe을 옮김 (moveBefore = 상태 유지, 없으면 다시 읽음 → 앱이 다시 initialize)
// 선택자: [data-mcp-app=서버] [data-mcp-tool] [data-mcp-app-frame] [data-mcp-app-loading] [data-mcp-app-broken] · 상자·전체 화면은 Box.jsx 것 ([data-viz-box] [data-viz-full-open] [data-viz-full])
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Block, Full } from './Box.jsx';
import { Tip } from '@/components/Tip';
import { api } from '../slots/awUtil.js';
import { useAppTheme } from '../widgets/theme.js';
import { appCsp, APP_SANDBOX, MSG_MAX } from '../../shared/mcpapp.mjs';
import { t, locale } from '../../shared/i18n/index.mjs';

const H_MIN = 40, H_MAX = 800, H_START = 120, PROTO = '2026-01-26';
const FULL_H = 'calc(100vh - 140px)'; // 전체 화면 창(inset-6) − 머리 58 − 아래 여백

// iframe을 담은 host를 이 자리로 (on일 때). 같은 문서 안 옮김이라 moveBefore면 iframe이 다시 읽히지 않음
function Slot({ host, on, style }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const s = ref.current; if (!on || !s || host.parentNode === s) return;
    if (s.moveBefore && host.isConnected) s.moveBefore(host, null); else s.appendChild(host);
  }, [on, host]);
  return <div ref={ref} className="w-full overflow-hidden rounded-xl" style={style} />;
}

export default function AppCard({ app, convId, msgId, step, as }) {
  const [res, setRes] = useState(null); // {html, csp, tool?} | {error}
  const [h, setH] = useState(H_START);
  const [full, setFull] = useState(false);
  const theme = useAppTheme();
  const [host] = useState(() => { const d = document.createElement('div'); d.style.cssText = 'width:100%;height:100%'; return d; });
  const frame = useRef(null), wrap = useRef(null), inited = useRef(false);
  const now = useRef({}); now.current = { res, full, theme, app, at: { as, convId, msgId, step } };

  useEffect(() => {
    let live = true;
    api('POST', '/api/mcp-apps/resource', { as, convId, msgId, step }).then((r) => live && setRes(r), (e) => live && setRes({ error: e.message }));
    return () => { live = false; };
  }, [as, convId, msgId, step]);

  const post = (m) => frame.current?.contentWindow?.postMessage({ jsonrpc: '2.0', ...m }, '*'); // 받는 쪽 = 우리 중계 페이지 (출처 없음이라 '*')
  const hostCtx = () => { const c = now.current; return { theme: c.theme, displayMode: c.full ? 'fullscreen' : 'inline', availableDisplayModes: ['inline', 'fullscreen'], locale: locale(), platform: 'desktop', ...(c.res?.tool ? { toolInfo: { id: step, tool: c.res.tool } } : {}) }; };

  useEffect(() => {
    if (!res?.html) return undefined;
    const reply = (id, result) => post({ id, result }), fail = (id, code, message) => post({ id, error: { code, message: String(message).slice(0, 300) } });
    const on = async (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow || e.origin !== 'null') return;
      const m = e.data; if (!m || typeof m !== 'object' || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return;
      try { if (JSON.stringify(m).length > MSG_MAX) return; } catch { return; }
      const { id, method } = m, p = m.params && typeof m.params === 'object' ? m.params : {}, c = now.current;
      if (method === 'ui/notifications/sandbox-proxy-ready') { inited.current = false; post({ method: 'ui/notifications/sandbox-resource-ready', params: { html: c.res.html, csp: appCsp(c.res.csp) } }); return; }
      if (method === 'ui/notifications/initialized') { inited.current = true; post({ method: 'ui/notifications/tool-input', params: { arguments: c.app.args || {} } }); post({ method: 'ui/notifications/tool-result', params: c.app.result || { content: [] } }); return; }
      if (method === 'ui/notifications/size-changed') { if (Number.isFinite(p.height)) setH(Math.min(H_MAX, Math.max(H_MIN, Math.ceil(p.height)))); return; }
      if (id == null) return; // 그 밖 알림 (로그 등)
      if (method === 'ui/initialize') { reply(id, { protocolVersion: typeof p.protocolVersion === 'string' ? p.protocolVersion : PROTO, hostInfo: { name: 'Acora', version: '1' }, hostCapabilities: { openLinks: {}, serverTools: {}, logging: {}, message: { text: {} } }, hostContext: hostCtx() }); return; }
      if (method === 'ping') { reply(id, {}); return; }
      if (method === 'tools/call') { // 서버가 그 단계의 서버 · 앱용 도구 · 사용자 규칙 · 승인 카드를 봄. user = 사람이 앱을 눌러 부름(초점이 앱) → 승인 카드 없이 (12-14 주인)
        try { reply(id, (await api('POST', '/api/mcp-apps/call', { ...c.at, name: String(p.name || ''), arguments: p.arguments, user: document.activeElement === frame.current })).result); } catch (err) { fail(id, -32000, err.code || err.message); }
        return;
      }
      if (method === 'ui/open-link') { // 대화 속 링크와 같은 길 (바탕화면 앱 = 기본 브라우저)
        let u = null; try { u = new URL(String(p.url)); } catch { /* 주소 아님 */ }
        if (!u || !/^https?:$/.test(u.protocol)) { fail(id, -32000, 'BAD_URL'); return; }
        window.open(u.href, '_blank', 'noopener'); reply(id, {}); return;
      }
      if (method === 'ui/message') { // 주인 말로 대화에 ([정하기]와 같은 길). 사람이 앱을 누른 때만 (초점이 앱 iframe) — 앱이 혼자 말을 보내지 못하게
        const text = (Array.isArray(p.content) ? p.content : []).filter((x) => x?.type === 'text' && typeof x.text === 'string').map((x) => x.text).join('\n').trim();
        if (!text) { fail(id, -32602, 'NO_TEXT'); return; }
        if (document.activeElement !== frame.current) { fail(id, -32000, 'NEEDS_USER'); return; }
        const ev = new CustomEvent('acora-ui-action', { bubbles: true, detail: { text, handled: false } });
        wrap.current?.dispatchEvent(ev);
        if (ev.detail.handled) reply(id, {}); else fail(id, -32000, 'NO_CHAT');
        return;
      }
      if (method === 'ui/request-display-mode') { const mode = p.mode === 'fullscreen' ? 'fullscreen' : 'inline'; setFull(mode === 'fullscreen'); reply(id, { mode }); return; }
      fail(id, -32601, 'method not found');
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

  // 전체 화면·테마가 바뀌면 앱에 알림 (initialized 뒤에만, 규격)
  useEffect(() => { if (inited.current) post({ method: 'ui/notifications/host-context-changed', params: { displayMode: full ? 'fullscreen' : 'inline', theme } }); }, [full, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  const title = res?.tool?.title || app.tool;
  if (res?.error) return <Tip label={res.error}><p className="m-0 self-start text-[13.5px] text-err" data-mcp-app-broken={app.server} data-why={res.error}>{t('mcpApp.broken')}</p></Tip>;
  return (
    <div ref={wrap} className="min-w-0" data-mcp-app={app.server} data-mcp-tool={app.tool}>
      <Block title={title} onFull={res ? () => setFull(true) : undefined}>
        {res ? <Slot host={host} on={!full} style={{ height: full ? 0 : h }} />
          : <div className="h-[120px] animate-pulse rounded-xl bg-tint motion-reduce:animate-none" role="status" aria-label={t('mcpApp.loading')} data-mcp-app-loading />}
      </Block>
      <Full open={full} onClose={() => setFull(false)} title={title}><Slot host={host} on={full} style={{ height: FULL_H }} /></Full>
      {res && createPortal(<iframe ref={frame} data-mcp-app-frame title={title} sandbox={APP_SANDBOX} src="/mcp-app/proxy" className="block size-full border-0 bg-transparent" />, host)}
    </div>
  );
}
