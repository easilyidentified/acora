import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, q, onSse } from './awUtil.js';
import { Plug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 저장한 html 아티팩트의 중계 하나 (v16 2단계, 사례 97): 아티팩트 탭(DashboardTab) · 대화 옆 창(ArtWindow DashWindow)이 같이 씀
 * - 켜는 조건 = 두 화면 모두 "html이면 켬" (on). 주인인지·live·mcp는 서버 /raw가 정함 (주인이 아니면 읽기 사본 → 문서가 묻지 않음)
 * - 데이터 칸 Acora.data: /raw?data=live → 문서 속 도우미가 postMessage {acoraData:1, req, op} → 여기서 /api/dashboards/:id/data로 중계 → {acoraData:1, res, value|error}
 *   SSE DASHBOARD_DATA → 행 목록을 다시 읽어 {acoraData:1, change:true, rows} (그 iframe이 보낸 것만 받고 그 iframe에만 보냄)
 * - 커넥터 부르기 claude.use('mcp') (v15 3단계, 같은 통로 op 'mcp'): POST /api/dashboards/:id/mcp로 중계 → {payload, storedAt} 또는 {error, code, retryable}
 *   허용 전 첫 호출(서버 답 needsGrant) → 띠(GrantBand) = 선언 전체 (서버마다 아이콘 · 서버 · 도구들) · [허용] [거절]. 허용 = PATCH {grantMcp: 띠가 본 선언의 판 mcpSig} 뒤 다시 부름 · 거절 = 이번 보기 동안 not_granted
 *   허용하는 사이 선언이 바뀜(409 MCP_CHANGED) → reload()로 새 선언을 읽어 띠를 다시 그려 다시 물음 (12-07). 금지 규칙·훅에 걸린 not_granted는 needsGrant가 없음 → 띠 없이 그대로 오류
 *   watchTool 캐시 = 이 화면 메모리 (도구+입력 열쇠, 보기를 닫으면 사라짐)
 * useArtRelay({ id, ME, frame(iframe ref), on, dash(선언 mcp·mcpSig를 가진 아티팩트 정보), reload() → Promise(정보 다시 읽기), flash }) → { ask, answer(yes) }
 */
const DATA_ERR = { DATA_TOO_LARGE: t('dashboardTab.err.tooLarge'), ROW_NOT_FOUND: t('dashboardTab.err.rowNotFound'), INVALID_ROW: t('dashboardTab.err.rowObject'), INVALID_ROWS: t('dashboardTab.err.rowObject') };

export function useArtRelay({ id, ME, frame, on, dash, reload, flash }) {
  const [ask, setAsk] = useState(false); // 커넥터 허용 띠
  const mcp = useRef({ wait: [], denied: false, cache: new Map() }); // wait = 허용을 기다리는 호출들 · denied = 이번 보기에서 거절함 · cache = watchTool 캐시

  // 데이터 칸이 바뀜 → 행 목록을 문서에 알림 (onChange)
  const pushData = useCallback(() => api('GET', `/api/dashboards/${id}/data?${q(ME)}`).then((x) => {
    try { frame.current?.contentWindow?.postMessage({ acoraData: 1, change: true, rows: x.rows }, '*'); } catch { /* 닫힘 */ }
  }).catch(() => {}), [id, ME]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (on ? onSse((m) => { if (m.type === 'DASHBOARD_DATA' && m.dashboardId === id) pushData(); }) : undefined), [id, on, pushData]);

  // 중계: 그 iframe이 보낸 요청만, 답은 보낸 창에만
  useEffect(() => {
    if (!on) return undefined;
    const onMsg = async (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const d = e.data; if (!d || typeof d !== 'object' || d.acoraData !== 1 || !d.req) return;
      const src = e.source, reply = (m) => { try { src.postMessage({ acoraData: 1, res: d.req, ...m }, '*'); } catch { /* 닫힘 */ } };
      const url = `/api/dashboards/${id}/data`;
      const callMcp = async () => {
        const m = mcp.current, key = JSON.stringify([d.server, d.tool, d.input ?? null]);
        if (d.watch === 'cache' && m.cache.has(key)) return m.cache.get(key);
        for (;;) {
          try {
            const v = { payload: (await api('POST', `/api/dashboards/${id}/mcp`, { as: ME, server: d.server, tool: d.tool, input: d.input })).payload, storedAt: Date.now() };
            if (d.watch) m.cache.set(key, v);
            return v;
          } catch (x) {
            if (!x.data?.needsGrant || m.denied) throw x;
            if (!(await new Promise((ok) => { m.wait.push(ok); setAsk(true); }))) throw x; // 띠에서 답할 때까지 기다림
          }
        }
      };
      try {
        let value;
        if (d.op === 'mcp') value = await callMcp();
        else if (d.op === 'get') value = (await api('GET', `${url}?${q(ME)}`)).rows;
        else if (d.op === 'add') value = (await api('POST', url, { as: ME, op: 'add', row: d.row })).row;
        else if (d.op === 'update') value = (await api('POST', url, { as: ME, op: 'update', id: d.id, row: d.row })).row;
        else if (d.op === 'remove') { await api('POST', url, { as: ME, op: 'remove', id: d.id }); value = true; }
        else throw new Error('INVALID_OP');
        reply({ value });
      } catch (x) { reply(d.op === 'mcp' ? { error: String(x.reason || x.message || x), code: String(x.code || x.message || 'tool_error'), retryable: x.message === 'timeout' } : { error: DATA_ERR[x.code] || String(x.message || x) }); }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [id, ME, on]); // eslint-disable-line react-hooks/exhaustive-deps

  // 허용 띠의 답: 허용 = 서버에 적고(사람만) 기다리던 호출을 다시 부름 · 거절 = 이번 보기 동안 not_granted
  const answer = async (yes) => {
    const m = mcp.current, w = m.wait;
    if (!yes) m.denied = true;
    else try { await api('PATCH', `/api/dashboards/${id}`, { as: ME, grantMcp: dash.mcpSig }); } catch (e) {
      if (e.code === 'MCP_CHANGED') { await reload(); m.wait = []; w.forEach((f) => f(true)); return; } // 본 선언이 아님 → 새 선언을 읽고, 기다리던 호출을 다시 부름 (서버가 다시 needsGrant → 띠가 새 선언으로 물음)
      flash(t('dashboardTab.allowFail', { message: e.message })); yes = false;
    }
    m.wait = [];
    setAsk(false); w.forEach((f) => f(yes));
  };
  return { ask, answer };
}

// 허용 띠: 선언 전체 (서버마다 아이콘 · 서버 · 도구들) · [허용] [거절]. 선택자 [data-av-grant] · [data-av-grant-server]
export function GrantBand({ dash, ask, answer }) {
  if (!ask || !dash?.mcp) return null;
  return (
    <Tip label={t('dashboardTab.grantTip')}>
      <div className="flex shrink-0 items-center gap-2 bg-tint px-5 py-2 text-[13px] text-ink" data-av-grant aria-label={t('dashboardTab.grantTip')}>
        <ul className="m-0 flex max-h-[132px] min-w-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0">{dash.mcp.servers.map((s) => <li key={s.server} className="flex items-start gap-2" data-av-grant-server={s.server}><Plug className="mt-0.5 size-[15px] shrink-0 text-sub" strokeWidth={1.8} /><b className="shrink-0 font-semibold">{s.server}</b><span className="min-w-0 [overflow-wrap:anywhere] text-sub">{s.tools.join(', ')}</span></li>)}</ul>
        <Button size="sm" className="h-7 shrink-0 rounded-lg" onClick={() => answer(true)}>{t('dashboardTab.allow')}</Button>
        <Button size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg" onClick={() => answer(false)}>{t('common.deny')}</Button>
      </div>
    </Tip>
  );
}
