// 보드의 블록 호스트 (블록규격 v0 2·4절): 블록 iframe - 앱 신호(acora:1) + 연결도 실행 엔진(shared/flow.mjs) + 실행 기록
// 보낸 블록은 event.source 로 확인 (격리 iframe은 출처가 'null'). ready 전 입력은 모아 두었다가 전달, 다시 읽히면 마지막 입력을 다시 보냄
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkSchema, createEngine, repairFlow } from '../../shared/flow.mjs';
import { api } from './awUtil.js';

const LOG_MAX = 50;

export function useBlockHost({ canvas, tiles, manifests }) {
  const frames = useRef(new Map()); // tileId → { el, ready, inputs: Map(name → payload) }
  const [logs, setLogs] = useState([]);
  const [detached, setDetached] = useState({}); // tile → true (스스로 이동해 끊긴 블록)
  const outbox = useRef([]), timer = useRef();
  const manifestOf = useCallback((tile) => { const t = tiles.find((x) => x.id === tile); return (t && manifests[t.data.block]) || null; }, [tiles, manifests]);
  const tilesRef = useRef(tiles); tilesRef.current = tiles;
  const mRef = useRef(manifestOf); mRef.current = manifestOf;

  // 실행 기록: 화면에 바로 + 0.5초 모아 서버에 (보드마다 최근 50건)
  const addLog = useCallback((e) => {
    setLogs((ls) => [...ls, e].slice(-LOG_MAX));
    outbox.current.push(e); clearTimeout(timer.current);
    timer.current = setTimeout(() => { const es = outbox.current.splice(0); api('POST', `/api/canvases/${canvas.id}/runlog`, { entries: es }).catch(() => {}); }, 500);
  }, [canvas.id]);
  const addLogRef = useRef(addLog); addLogRef.current = addLog;
  useEffect(() => { api('GET', `/api/canvases/${canvas.id}/runlog`).then((d) => setLogs(d.entries || [])).catch(() => {}); }, [canvas.id]);

  const post = (f, msg) => { try { f.el.contentWindow?.postMessage({ acora: 1, ...msg }, '*'); } catch { /* 창이 없어짐 */ } };
  const deliver = useCallback((tile, name, payload) => {
    let f = frames.current.get(tile);
    if (!f) { f = { el: null, ready: false, inputs: new Map() }; frames.current.set(tile, f); }
    f.inputs.delete(name); f.inputs.set(name, payload);
    if (f.ready && !f.detached) post(f, { type: 'input', name, payload });
  }, []);

  // 엔진: 연결도·블록 목록이 바뀌면 새로 (들어오는 화살표 없는 fetch 노드를 1회 실행)
  // 블록 선언이 바뀌면(어댑터 저장) 새 엔진 — 칸마다 입력·출력 이름까지 열쇠에 넣음
  const flowKey = JSON.stringify(canvas.flow || null) + '|' + tiles.map((t) => { const m = manifests[t.data.block]; return t.id + t.data.block + (m ? JSON.stringify([m.inputs, m.outputs, m.adapterAt]) : ''); }).join() + '|' + Object.keys(manifests).length;
  const engine = useMemo(() => {
    if (!canvas.flow || !Object.keys(manifests).length) return null;
    const v = repairFlow(canvas.flow, manifestOf); // 저장 뒤 칸이 빠졌거나 블록이 바뀌었을 수 있음 → 그 부분만 빼고 실행
    for (const why of v.dropped) addLog({ at: new Date().toISOString(), level: 'warn', node: '-', msg: `연결 일부 건너뜀: ${why}` });
    if (!v.ok) { addLog({ at: new Date().toISOString(), level: 'error', node: '-', msg: `연결도를 실행하지 못함: ${v.reason}` }); return null; }
    return createEngine({ flow: v.flow, manifestOf, deliver, log: addLog,
      fetcher: (c) => api('POST', '/api/flow/fetch', c).then((d) => d.value, (e) => { throw new Error(`fetch ${c.mode} 실패: ${e.message}`); }) });
  }, [flowKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { engine?.start(); return () => engine?.stop(); }, [engine]); // 옛 엔진의 늦은 결과가 섞이지 않게
  const engRef = useRef(engine); engRef.current = engine;

  // 블록 → 앱
  useEffect(() => {
    const rate = new Map(); // tile → 최근 로그 시각 (블록 로그 홍수 막기)
    const onMsg = (ev) => {
      const d = ev.data; if (!d || d.acora !== 1) return;
      let tile = null, f = null;
      for (const [k, x] of frames.current) if (x.el && ev.source === x.el.contentWindow) { tile = k; f = x; break; }
      if (!f || f.detached) return; // 이 보드의 블록이 아님 · 끊긴 블록
      const m = mRef.current(tile), at = new Date().toISOString();
      if (d.type === 'ready') { f.ready = true; for (const [name, payload] of f.inputs) post(f, { type: 'input', name, payload }); return; }
      if (d.type === 'log') {
        const t = Date.now(), r = (rate.get(tile) || []).filter((x) => t - x < 1000); if (r.length >= 10) return; r.push(t); rate.set(tile, r);
        addLog({ at, level: ['info', 'warn', 'error'].includes(d.level) ? d.level : 'info', node: tile, msg: `[블록] ${String(d.msg || '').slice(0, 200)}` }); return;
      }
      if (d.type === 'output') {
        const out = m?.outputs?.find((p) => p.name === d.name);
        if (!out) { addLog({ at, level: 'warn', node: tile, msg: `선언 안 된 출력 '${String(d.name).slice(0, 40)}' 버림` }); return; }
        const er = checkSchema(out.schema, d.payload);
        if (er) { addLog({ at, level: 'warn', node: tile, msg: `출력 '${d.name}' 스키마 불일치로 버림: ${er}` }); return; }
        engRef.current?.emit(tile, d.name, d.payload);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [addLog]);

  // 블록 iframe 등록: 읽힐 때마다 init (ready 다시 기다림)
  const register = useCallback((tile, el) => {
    let f = frames.current.get(tile);
    if (!el) { if (f) { f.el = null; f.ready = false; } return; }
    if (!f) { f = { el: null, ready: false, inputs: new Map() }; frames.current.set(tile, f); }
    if (f.el === el) return;
    f.el = el; f.ready = false; f.detached = false;
    const t = tilesRef.current.find((x) => x.id === tile);
    let loads = 0;
    el.onload = () => {
      // 같은 iframe의 두 번째 읽힘 = 블록이 스스로 다른 페이지로 이동함 → 연결을 끊고 빈 화면으로 (그 페이지는 init·입력을 못 받음)
      if (++loads > 1) {
        f.detached = true; f.ready = false; el.onload = null;
        try { el.src = 'about:blank'; } catch { /* 이미 없어짐 */ }
        addLogRef.current({ at: new Date().toISOString(), level: 'error', node: tile, msg: '블록이 다른 페이지로 이동하려 해 연결을 끊음 (새로고침으로 다시 열기)' });
        setDetached((d) => ({ ...d, [tile]: true }));
        return;
      }
      post(f, { type: 'init', instanceId: tile, settings: t?.data.settings || {}, theme: 'light' });
    };
  }, []);
  const reattach = useCallback((tile) => setDetached((d) => { const x = { ...d }; delete x[tile]; return x; }), []);
  // 설정 바뀜 → settings 신호
  const settingsKey = tiles.map((t) => t.id + JSON.stringify(t.data.settings || {})).join();
  useEffect(() => { for (const t of tiles) { const f = frames.current.get(t.id); if (f?.ready) post(f, { type: 'settings', settings: t.data.settings || {} }); } }, [settingsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { register, logs, manifestOf, detached, reattach };
}
