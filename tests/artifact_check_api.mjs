// artifact_check 서버 쪽 시험 (Electron·서버·claude 안 씀): 일반 서버 모드 안내 · IPC 요청 모양(앱 테마·CSP) · image+text 응답 · 동시 1개 · 오류 전달
// 사용: node tests/artifact_check_api.mjs
import { EventEmitter } from 'node:events';
import { createArtifactCheck, CHECK_UNAVAILABLE } from '../server/artifactcheck.mjs';
import { createAppTools } from '../server/agents/apptools.mjs';

let pass = 0, total = 0;
const ok = (c, n, x = '') => { total++; if (c) pass++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const ag = { id: 'PJ-x', name: 'x', owner: '@나' };

// 가짜 메인: 요청을 받으면 reply(요청) 결과를 돌려줌
const fakeIpc = (reply) => {
  const e = new EventEmitter(); e.connected = true; e.seen = []; e.active = 0; e.maxActive = 0;
  e.off = e.removeListener;
  e.send = (m) => { e.seen.push(m); e.active++; e.maxActive = Math.max(e.maxActive, e.active); setTimeout(() => { e.active--; e.emit('message', { type: 'acora:check-result', id: m.id, ...reply(m) }); }, 30); };
  return e;
};
const good = () => ({ ok: true, errors: [], warnings: ['w1'], size: { w: 1280, h: 900 }, png: 'AAAA' });
const readBy = [];
const proj = { dashRead: async (id, d) => { readBy.push(id); return { id: d, title: 't', html: '<p>saved</p>' }; } };
const mk = (ipc) => createArtifactCheck({ port: () => 4315, projects: proj, ipc });

// 1) 일반 서버 모드 (IPC 없음 · ACORA_DESKTOP 없음)
delete process.env.ACORA_DESKTOP;
const a0 = await mk(fakeIpc(good))(ag, { html: '<p>x</p>' });
ok(a0 === CHECK_UNAVAILABLE, 'ACORA_DESKTOP 없으면 IPC가 있어도 검사할 수 없음');
process.env.ACORA_DESKTOP = '1';
const a1 = await mk({})(ag, { html: '<p>x</p>' });
ok(a1 === CHECK_UNAVAILABLE && a1.includes('이 모드에서는 검사할 수 없음'), '일반 서버 모드: 검사할 수 없음 안내');
const tools = createAppTools({ loadDomainStore: async () => ({}), port: () => 4315, projects: proj });
const rpc = async (name, args, o) => (await tools(ag, o)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const r1 = await rpc('artifact_check', { html: '<p>x</p>' });
ok(!r1.isError && r1.content.length === 1 && r1.content[0].type === 'text' && r1.content[0].text.includes('검사할 수 없음'), '도구 호출(일반 서버 모드): 텍스트 안내(하위 호환 경로)', JSON.stringify(r1));
const names = (await tools(ag, { readOnly: true })({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((t) => t.name);
ok(names.includes('artifact_check'), '읽기 전용 대화에도 artifact_check 있음');

// 2) IPC 요청 모양 + image+text 응답
const ipc = fakeIpc(good);
const r2 = await mk(ipc)(ag, { html: '<!DOCTYPE html><html><body>hi</body></html>' });
const m = ipc.seen[0];
ok(m.type === 'acora:check' && m.html.includes('data-theme="dark"') && m.csp.includes('sandbox allow-scripts') && m.csp.includes('http://127.0.0.1:4315/lib/') && m.csp.includes("connect-src https://fonts.gstatic.com"), 'IPC 요청: 앱 테마 + 아티팩트 CSP(sandbox·/lib만)', JSON.stringify(m).slice(0, 200));
ok(r2.content[0].type === 'image' && r2.content[0].mimeType === 'image/png' && r2.content[0].data === 'AAAA' && r2.content[1].type === 'text' && JSON.parse(r2.content[1].text).warnings[0] === 'w1', '응답: image(png base64) + text(JSON)');

// 3) id 로 저장본 검사 · 기본 비서 = agent 없는 아티팩트 묶음(null)에서 읽음 (v19 B2) · 빈 입력
const ipc3 = fakeIpc(good);
await mk(ipc3)(ag, { id: 'D1' });
ok(ipc3.seen[0].html.includes('saved'), 'id: 저장된 아티팩트를 읽어 검사');
const ipc3b = fakeIpc(good); await mk(ipc3b)({ id: 'assistant' }, { id: 'D1' });
let e4 = ''; try { await mk(fakeIpc(good))(ag, {}); } catch (e) { e4 = e.message; }
ok(readBy.join() === `${ag.id},` && readBy[1] === null && ipc3b.seen[0].html.includes('saved') && e4.includes('html 또는 id'), '기본 비서 id = agent 없는 묶음에서 읽음 · 빈 입력 거절', JSON.stringify(readBy) + '|' + e4);

// 4) 동시 1개
const ipc5 = fakeIpc(good), c5 = mk(ipc5);
await Promise.all([c5(ag, { html: '<p>1</p>' }), c5(ag, { html: '<p>2</p>' }), c5(ag, { html: '<p>3</p>' })]);
ok(ipc5.seen.length === 3 && ipc5.maxActive === 1, '동시 1개: 3건 순서대로', `max ${ipc5.maxActive}`);

// 5) 메인 오류 전달 · 콘솔 오류 목록 · 큰 HTML 거절
let e6 = ''; try { await mk(fakeIpc(() => ({ ok: false, error: '잘못된 검사 요청' })))(ag, { html: '<p>x</p>' }); } catch (e) { e6 = e.message; }
const r7 = await mk(fakeIpc(() => ({ ...good(), errors: ['Uncaught ReferenceError: nope'] })))(ag, { html: '<p>x</p>' });
ok(e6 === '잘못된 검사 요청' && JSON.parse(r7.content[1].text.split('\n')[0]).errors[0].includes('nope'), '메인 오류 전달 · 콘솔 오류 목록 전달');
let e8 = ''; try { await mk(fakeIpc(good))(ag, { html: 'x'.repeat(2 * 1024 * 1024 + 1) }); } catch (e) { e8 = e.message; }
ok(e8.includes('너무 큼'), '2MB 넘는 HTML 거절');

console.log(`${pass}/${total} 통과`);
process.exit(pass === total ? 0 : 1);
