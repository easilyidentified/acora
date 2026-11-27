// 아티팩트 띄워서 검증 (apptools artifact_check): 서버 → Electron 메인 IPC → 숨은 창에서 실제 화면처럼 렌더 → 오류·캡처 반환
// 서버는 HTML(앱 테마 입힘)과 CSP(shared/blockcsp.mjs artifactCsp, 실제 /raw와 같은 규칙)를 만들어 메인에 보냄. 렌더·창 관리는 desktop/main.cjs
// 바탕화면 앱(IPC 있음)에서만 동작. 일반 서버 모드(npm start)는 "검사할 수 없음" 안내
import crypto from 'node:crypto';
import { artifactCsp } from '../shared/blockcsp.mjs';
import { themeHtml } from '../shared/artifactTheme.mjs';
import { withData } from '../shared/artifactData.mjs';

export const CHECK_UNAVAILABLE = '이 모드에서는 검사할 수 없음 (바탕화면 앱에서만 가능). 검사 없이 내용을 직접 다시 확인한 뒤 내놓는다';
const HTML_MAX = 2 * 1024 * 1024, WAIT_MS = 15000; // 메인의 상한은 10초, 서버는 응답을 15초까지 기다림

// ipc: process 모양 {send, on, off, connected} (시험에서 가짜로 바꿈)
export function createArtifactCheck({ port, projects, ipc = process }) {
  let chain = Promise.resolve(); // 동시 1개
  const available = () => process.env.ACORA_DESKTOP === '1' && typeof ipc.send === 'function' && ipc.connected !== false; // 바탕화면 앱(메인이 환경변수를 줌)에서만
  const ask = (payload) => new Promise((resolve) => {
    const id = crypto.randomBytes(6).toString('hex');
    const done = (r) => { clearTimeout(t); ipc.off('message', on); resolve(r); };
    const on = (m) => { if (m && m.type === 'acora:check-result' && m.id === id) done(m); };
    const t = setTimeout(() => done({ ok: false, error: '검사 응답 없음 (시간 초과)' }), WAIT_MS);
    ipc.on('message', on);
    try { ipc.send({ type: 'acora:check', id, ...payload }); } catch (e) { done({ ok: false, error: '검사 요청 실패: ' + e.message }); }
  });

  // 반환: MCP content 배열 {content:[{type:'image',...},{type:'text',...}]} (mcpServer가 그대로 전달) 또는 안내 문자열
  return async function check(agent, a = {}) {
    if (!available()) return CHECK_UNAVAILABLE;
    let html = typeof a.html === 'string' ? a.html : '';
    if (!html && a.id) {
      if (agent.id === 'assistant') throw new Error('기본 비서에게는 저장된 아티팩트가 없음. html을 직접 넘긴다');
      const x = await projects.dashRead(agent.id, String(a.id));
      if (typeof x.html !== 'string') throw new Error('웹 주소 아티팩트는 검사할 수 없음');
      html = x.html;
    }
    if (!html.trim()) throw new Error('html 또는 id 필요');
    if (Buffer.byteLength(html) > HTML_MAX) throw new Error('HTML이 너무 큼 (2MB 이하)');
    const payload = { html: withData(themeHtml(html, 'dark'), { rows: [] }), csp: artifactCsp(`http://127.0.0.1:${port()}`, { sandbox: true }) };
    const run = chain.then(() => ask(payload), () => ask(payload));
    chain = run.catch(() => {});
    const r = await run;
    if (!r.ok) throw new Error(r.error || '검사 실패');
    const out = { errors: r.errors || [], warnings: r.warnings || [], size: r.size || null };
    const content = [];
    if (r.png) content.push({ type: 'image', data: r.png, mimeType: 'image/png' });
    content.push({ type: 'text', text: JSON.stringify(out) + (out.errors.length ? '\n오류가 있으면 고쳐서 다시 검사한다' : '') });
    return { content };
  };
}
