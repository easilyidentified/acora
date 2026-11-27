// 주식 예시 보드 만들기 (블록규격 11절 예시): GitHub 차트 앱 가져오기 → 인터넷 허용(unpkg 1곳) → 어댑터 → 내 HTML 블록 "내 관심종목" → 보드 + 연결도
// 사용: BASE=http://localhost:4315 node blocks/sample/stock_example/setup.mjs   (화면 시험 tests/blocks_import_ui.mjs 도 이 함수를 씀)
// 차트 앱: https://github.com/safaritrader/lightweight-chart-plugin (MIT, example 폴더). 차트 라이브러리를 unpkg에서 불러와 그 주소만 허용. 시세는 예시 데이터
import fs from 'node:fs';
import path from 'node:path';

const HERE = import.meta.dirname;
export const BOARD_NAME = '주식 예시 보드 (GitHub 차트 + 내 관심종목)';
export const read = (f) => fs.readFileSync(path.join(HERE, f), 'utf8');
// 어댑터: AI 초안(sonnet 1회, chart-adapter.ai.json, 입력 'quote')을 기본으로. 직접 쓴 비교본(chart-adapter.js, 입력 'setData')은 MANUAL=1
export const MANUAL_ADAPTER = { inputs: [{ name: 'setData', title: '시세 넣기', schema: { type: 'object', properties: { code: { type: 'string' }, name: { type: 'string' }, note: { type: 'string' }, bars: { type: 'array' } }, required: ['bars'] } }], outputs: [], script: read('chart-adapter.js') };
export const AI_ADAPTER = (() => { const j = JSON.parse(read('chart-adapter.ai.json')); return { inputs: j.inputs, outputs: j.outputs, script: j.script }; })();

// api(method, url, body) → { status, ...json }
export async function buildExample(api, { adapter = process.env.MANUAL === '1' ? MANUAL_ADAPTER : AI_ADAPTER } = {}) {
  const must = (r, what) => { if (r.status >= 300) throw new Error(`${what} 실패: ${r.status} ${JSON.stringify(r).slice(0, 300)}`); return r; };
  const gh = must(await api('POST', '/api/blocks/import', { kind: 'github', url: 'https://github.com/safaritrader/lightweight-chart-plugin', path: 'example', name: '캔들 차트 (GitHub)' }), 'GitHub 가져오기');
  const chart = gh.block;
  must(await api('PUT', `/api/blocks/${chart.id}/${chart.version}/network`, { allow: ['https://unpkg.com'] }), '인터넷 허용');
  must(await api('PUT', `/api/blocks/${chart.id}/${chart.version}/adapter`, adapter), '어댑터 저장');
  const wl = must(await api('POST', '/api/blocks/import', { kind: 'html', name: '내 관심종목', html: read('watchlist.html') }), '내 관심종목').block;
  const board = must(await api('POST', '/api/canvases', { mode: 'grid', name: BOARD_NAME }), '보드').canvas;
  must(await api('POST', `/api/canvases/${board.id}/ops`, { ops: [
    { op: 'add', node: { id: 'T-watch', kind: 'block', x: 0, y: 0, w: 4, h: 5, data: { block: wl.ref, settings: {} } } },
    { op: 'add', node: { id: 'T-chart', kind: 'block', x: 4, y: 0, w: 8, h: 5, data: { block: chart.ref, settings: {} } } },
  ] }), '칸 추가');
  const flow = { nodes: [{ id: 'watch', type: 'block', tile: 'T-watch' }, { id: 'chart', type: 'block', tile: 'T-chart' }],
    edges: [{ from: ['watch', 'symbolSelected'], to: ['chart', adapter.inputs[0].name] }] };
  must(await api('PUT', `/api/canvases/${board.id}/flow`, { flow }), '연결도');
  return { board, chart, watchlist: wl, gh };
}

// 복제한 보드에 내 블록(종목 메모) 하나 더 + 연결 (화면 시험은 복제·가져오기를 화면으로 하고 연결만 이 함수로)
export async function connectMemo(api, boardId, memoRef, tileId = 'T-memo') {
  const cv = (await api('GET', '/api/canvases')).canvases.find((c) => c.id === boardId);
  if (!cv.nodes.some((n) => n.id === tileId)) await api('POST', `/api/canvases/${boardId}/ops`, { ops: [{ op: 'add', node: { id: tileId, kind: 'block', x: 0, y: 5, w: 4, h: 3, data: { block: memoRef, settings: {} } } }] });
  const flow = { nodes: [...cv.flow.nodes, { id: 'memo', type: 'block', tile: tileId }], edges: [...cv.flow.edges, { from: ['watch', 'symbolSelected'], to: ['memo', 'setSymbol'], map: { code: '$.code', name: '$.name' } }] };
  return api('PUT', `/api/canvases/${boardId}/flow`, { flow });
}

if (path.resolve(process.argv[1] || '') === path.resolve(import.meta.filename)) {
  const BASE = process.env.BASE; if (!BASE) throw new Error('BASE=http://localhost:<포트> 필요');
  if (/:4200\b/.test(BASE) && process.env.ALLOW_LIVE !== '1') throw new Error('실서버(4200)는 ALLOW_LIVE=1 일 때만');
  const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
  const r = await buildExample(api);
  console.log('보드:', r.board.id, r.board.name, '\n차트 블록:', r.chart.ref, r.chart.license, '\n관심종목 블록:', r.watchlist.ref, '\n경고:', r.gh.warnings);
}
