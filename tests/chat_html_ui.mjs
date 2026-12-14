// 채팅 HTML 아티팩트 화면 시험 (CDP, headless Edge): ```artifact 블록 = 격리 iframe (allow-same-origin 없음, CSP: Claude 아티팩트와 같은 접속 + /lib/, 그 밖 fetch 막힘) · 높이 자동 · 도구 줄([agent에 저장] | 크게 보기·기본 앱에서 보기, 코드 보기 없음 12-02 R6)
// · 'agent에 저장' → 저장됨 + 열기 = 대화 옆 창 · acora: 링크 = 아티팩트 카드 → 대화 옆 창 (v8 X6) · 블록 밖 HTML은 글자로만
// 실서버(4200)에 쓰지 말 것. 시험 서버(agent 가짜) + 시험 창을 먼저 띄운 뒤 실행 (dist 서빙: 쓰기 API가 같은 출처여야 함)
//   서버: PORT=4315 ACORA_DATA_DIR=<임시 폴더> DIST_DIR=<임시 dist> CLAUDE_BIN=<없는 경로> LLM_PREWARM=0 APP_AUTO_EXIT_MS=0 WORKFLOW_AGENT_MOCK=1 node server.mjs
//   창:   msedge --headless=new --remote-debugging-port=9338 --user-data-dir=<임시> --window-size=1500,950 about:blank
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/chat_html] node tests/chat_html_ui.mjs
// 필요한 시험 고리 (AgentWorkspace ConvPane): localStorage 'acora.test' === '1' 일 때만
//   window 'acora:test-msg' {convId, msg} → 그 대화 목록 끝에 msg를 붙임 (진짜 claude 없이 AI 글을 넣음)
//   window 'acora:test-live' {convId, working?, steps?, partial?} → 진행 중 한 줄·흘려보내는 부분 답 (SSE CONV_UPDATED·CONV_DELTA 흉내)
// + 9 흘려보내기·과정 표시(진행 중 = 단계 목록 펼침 + 지금 하는 일 한 줄 → 끝나면 "N단계 마침" 접힌 줄, 12-13 T4b 시안) · 10 왼쪽 패널 순서 agent → 최근 대화 (Pinned는 11-28 제거)
import fs from 'node:fs';
import { reduceMotionOn } from './reduce-motion.mjs';
const BASE = process.env.BASE || `http://localhost:${process.env.TEST_PORT || 4315}`, SHOTS = process.env.SHOTS;
if (/:4200\b/.test(BASE)) throw new Error('실서버(4200)에는 실행하지 않음');
const pages = await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || process.env.TEST_CDP || 9338}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let n = 0; const wait = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } });
const call = (method, params = {}) => new Promise((r) => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (js) => { const r = await call('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('JS 오류', r.result.exceptionDetails.exception?.description); return r.result.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (js, ms = 8000) => { for (let t = 0; t < ms; t += 200) { const v = await ev(js); if (v) return v; await sleep(200); } return ev(js); };
const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${SHOTS}/${name}`, Buffer.from(r.result.data, 'base64')); };
const api = async (method, url, body) => { const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const click = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const go = async (url) => { await call('Page.enable'); await call('Page.navigate', { url }); await sleep(2500); };
const r = {};
process.on('unhandledRejection', (e) => { console.log('중단', e?.stack || e); console.log(r); process.exit(1); });
await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 950, deviceScaleFactor: 1, mobile: false });
await reduceMotionOn(call); // OS '움직임 줄이기' (8절: 사용자와 같은 길, tests/reduce-motion.mjs)

// 준비: agent · 그 agent 대화 · 저장한 아티팩트 하나 (acora:artifact 링크용)
const ME = '@나', meQ = encodeURIComponent(ME);
const AG = (await api('POST', '/api/agents', { as: ME, name: '채팅HTML' + Date.now().toString(36).slice(-4), role: '', visibility: 'public' })).agent;
const conv = (await api('POST', '/api/convs', { as: ME, projectId: AG.id })).conv;
const DB = (await api('POST', `/api/projects/${AG.id}/dashboards`, { as: ME, kind: 'html', title: '매출 표', html: '<p>매출</p>' })).dashboard;

// 아티팩트: /lib/chart.umd.js 로 그래프 + 격리 확인(부모 접근·바깥 인터넷·앱 API) 결과를 부모에게 알림 + 높이 420px
const TITLE = '월별 매출 시험';
const ART = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>t</title><script src="/lib/chart.umd.js"></script></head>
<body style="margin:0"><div style="height:420px"><canvas id="c"></canvas></div>
<script>
const out = { chart: typeof Chart };
try { new Chart(document.getElementById('c'), { type: 'bar', data: { labels: ['1월', '2월'], datasets: [{ label: '매출', data: [3, 5] }] } }); out.drawn = true; } catch (e) { out.drawn = String(e); }
try { void parent.document.title; out.parent = 'open'; } catch (e) { out.parent = 'blocked'; }
const t = (u) => fetch(u).then(() => 'open', () => 'blocked');
Promise.all([t('https://example.com/'), t('${BASE}/api/projects?as=${meQ}')]).then(([ext, app]) => { out.ext = ext; out.app = app; parent.postMessage({ acoraTestProbe: out }, '*'); });
</script></body></html>`;
const TEXT = ['결과예요. <b id="rawb">굵게</b> <img id="rawimg" src="x">', '', '```artifact title="' + TITLE + '"', ART, '```', '',
  `[매출 표](acora:artifact/${AG.id}/${DB.id}) · [옛 Automation](acora:wf/WF-old) · [옛 보드](acora:board/CV-old) · [나쁜 링크](javascript:alert(1)) · [바깥](https://example.com/)`].join('\n');

await go(`${BASE}/?mode=agent`);
await ev(`localStorage.removeItem('acora.tabs.v2'); localStorage.setItem('acora.test', '1'); true`);
await go(`${BASE}/?mode=agent`);
await ev(`window.__probe = null; window.addEventListener('message', (e) => { if (e.data && e.data.acoraTestProbe) window.__probe = e.data.acoraTestProbe; }); true`);
await ev(`window.dispatchEvent(new CustomEvent('mmp:open-conv', { detail: { id: ${JSON.stringify(conv.id)} } })); true`);
const pane = `[data-pane="conv:${conv.id}"]`;
r.대화탭 = !!(await until(`document.querySelector('${pane}')?.style.display === 'flex'`));
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MT1', authorType: 'agent', author: 'AI', text: ${JSON.stringify(TEXT)}, steps: [] } } })); true`);
const msg = `${pane} [data-msg="MT1"]`;
r.글표시 = !!(await until(`!!document.querySelector('${msg}')`));

// 1. 아티팩트 = 격리 iframe (sandbox allow-scripts만, srcdoc에 CSP)
r.iframe = await until(`(() => { const f = document.querySelector('${msg} [data-k~=cm-art-frame]'); return !!f && f.getAttribute('sandbox') === 'allow-scripts'; })()`);
r.sameOrigin없음 = await ev(`!document.querySelector('${msg} [data-k~=cm-art-frame]').getAttribute('sandbox').includes('allow-same-origin')`);
r.CSP = await ev(`(() => { const s = document.querySelector('${msg} [data-k~=cm-art-frame]').getAttribute('srcdoc'); return s.includes('Content-Security-Policy') && s.includes("connect-src https://fonts.gstatic.com") && s.includes('https://cdnjs.cloudflare.com') && s.includes(location.origin + '/lib/'); })()`);
r.제목 = await ev(`document.querySelector('${msg} [data-k~=cm-art-title]')?.textContent === ${JSON.stringify(TITLE)}`);
// 2. 내장 라이브러리 읽힘 + 격리 (부모·바깥 인터넷·앱 API 모두 막힘)
const probe = await until(`window.__probe`, 10000);
r.라이브러리 = probe?.chart === 'function' && probe?.drawn === true;
r.부모막힘 = probe?.parent === 'blocked';
r.인터넷막힘 = probe?.ext === 'blocked';
r.앱API막힘 = probe?.app === 'blocked';
// 3. 높이 자동 (내용 420px → 칸도 그만큼, 상한 640)
r.높이 = !!(await until(`(() => { const h = document.querySelector('${msg} [data-k~=cm-art-frame]').getBoundingClientRect().height; return h >= 410 && h <= 640; })()`));
await shot('1_artifact.png');
// 4. 도구 줄 (12-02 R6): [agent에 저장](글만) | 크게 보기 · 기본 앱에서 보기 (아이콘만) · 코드 보기·blob 새 창 없음 · 크게 보기 = 앱 안 팝업 (Esc 닫힘)
r.도구줄 = await ev(`(() => { const b = document.querySelector('${msg} [data-k~=cm-art-bar]'), s = b.querySelector('[data-art-save]'); return s.textContent === '에이전트에 저장' && !s.querySelector('svg') && !b.querySelector('[data-art-code]') && !b.querySelector('[data-art-popout]')
  && !!b.querySelector('[data-art-big] svg') && !!b.querySelector('[data-art-more] svg') /* 기본 앱에서 보기·내려받기 = ⋯ 안 (T6, 12-13 주인) */ && !b.querySelector('[data-memo-toggle]') && !b.querySelector('[data-art-big]').textContent.trim(); })()`);
await click(`${msg} [data-art-big]`);
r.크게보기 = !!(await until(`!!document.querySelector('[data-k~=aw-artpanel][data-art-full]')?.querySelector('iframe')`)); // v10 C: 대화 안 블록 크게 = 옆 창을 크게
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
r.크게닫기 = !!(await until(`!document.querySelector('[data-k~=aw-artpanel][data-art-full]')`));
await click('[data-k~=aw-artpanel] [data-art-back]');
// 5. 블록 밖 HTML은 글자로만
r.HTML글자 = await ev(`!document.querySelector('#rawb') && !document.querySelector('#rawimg') && document.querySelector('${msg} [data-k~=cm-md]').textContent.includes('<b id="rawb">')`);
r.위험링크없음 = await ev(`![...document.querySelectorAll('${msg} a')].some((a) => /^javascript:/i.test(a.getAttribute('href') || ''))`);
r.바깥링크새창 = await ev(`[...document.querySelectorAll('${msg} a')].some((a) => a.getAttribute('href') === 'https://example.com/' && a.target === '_blank')`);
// 6. acora: 링크 = 아티팩트만 카드(차트 아이콘, 큰 아티팩트 카드와 같은 부품) → 대화 옆 창 (탭 안 바뀜, v8 X6). 옛 acora:wf·board 링크(11-28 제거)는 글자만 (카드·링크 없음)
r.카드 = await ev(`!!document.querySelector('${msg} [data-art-card][data-acora="artifact:${DB.id}"]') && document.querySelectorAll('${msg} [data-acora]').length === 1
  && /옛 Automation.*옛 보드/.test([...document.querySelectorAll('${msg} [data-k~=cm-md]')].map((e) => e.textContent).join(' ')) && ![...document.querySelectorAll('${msg} a')].some((a) => /^acora:/i.test(a.getAttribute('href') || ''))`);
await click(`${msg} [data-acora="artifact:${DB.id}"]`);
if (!r.카드) console.log('카드', DB?.id, await ev(`[...document.querySelectorAll('${msg} [data-k~=cm-md]')].map((e) => e.innerHTML).join(' | ').slice(-900)`));
r.아티팩트링크옆창 = !!(await until(`!!document.querySelector('${pane} [data-dash-win="${DB.id}"] iframe[data-k~=cm-art-frame]') && document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${conv.id}' && document.querySelector('${msg} [data-acora]').matches('[data-k~=on]')`));
await click(`${pane} [data-dash-win] [data-art-back]`);
await click(`[data-k~=aw-tab][data-tab="conv:${conv.id}"]`); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
// 7. agent에 저장 → 저장됨 표시 + 서버 목록에 생김 + 열기 → 대화 옆 창 (v8 X6)
await click(`${msg} [data-art-save]`);
r.저장됨 = !!(await until(`!!document.querySelector('${msg} [data-art-saved]')`));
const list = await (await fetch(`${BASE}/api/projects/${AG.id}/dashboards?as=${meQ}`)).json(); // 배열 응답 (api()는 객체로 펼쳐 버림)
const saved = (Array.isArray(list) ? list : list.dashboards || []).find((x) => x.title === TITLE);
r.서버저장 = !!saved;
await shot('2_saved.png');
await click(`${msg} [data-art-opensaved]`);
r.저장본열기 = !!saved && !!(await until(`!!document.querySelector('${pane} [data-dash-win="${saved.id}"] iframe') && document.querySelector('[data-k~=aw-tab][data-k~=on]')?.dataset.tab === 'conv:${conv.id}'`));
await click(`${pane} [data-dash-win] [data-art-back]`);
// 8. 저장본 원본(/raw)도 /lib/ 를 읽을 수 있음 (같은 앱 주소)
r.lib제공 = (await fetch(`${BASE}/lib/chart.umd.js`)).headers.get('content-type')?.includes('javascript') || false;

// 9. 흘려보내기·과정 표시: 진행 중엔 한 줄만 바뀜 + 부분 답 → 최종 글이 오면 부분 답 사라짐 + 답 위 "단계 N개" 접힘 → 펼침
await click(`[data-k~=aw-tab][data-tab="conv:${conv.id}"]`); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
const live = (d) => ev(`window.dispatchEvent(new CustomEvent('acora:test-live', { detail: { convId: ${JSON.stringify(conv.id)}, ...${JSON.stringify(d)} } })); true`);
await live({ working: true, steps: ['Read · 매출.csv'], partial: '' });
r.진행한줄 = !!(await until(`document.querySelectorAll('${pane} [data-live]').length === 1 && document.querySelector('${pane} [data-live-step]').textContent.includes('매출.csv')`));
await live({ steps: ['Read · 매출.csv', 'WebSearch · 환율'], partial: '정리 중인 부분' });
r.한줄바뀜 = !!(await until(`document.querySelectorAll('${pane} [data-live]').length === 1 && document.querySelector('${pane} [data-live-step]').textContent.includes('환율') && !document.querySelector('${pane} [data-live-step]').textContent.includes('매출.csv')`));
r.부분답 = !!(await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('정리 중인 부분')`));
await live({ partial: '정리 중인 부분 더 길게' });
r.부분답누적 = !!(await until(`(document.querySelector('${pane} [data-partial]')?.textContent || '').includes('더 길게')`));
await shot('3_live.png');
await live({ working: false });
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MT2', authorType: 'agent', author: 'AI', text: '최종 답이에요', steps: ['Read · 매출.csv', 'WebSearch · 환율'] } } })); true`);
const m2 = `${pane} [data-msg="MT2"]`;
r.최종대체 = !!(await until(`!!document.querySelector('${m2}') && !document.querySelector('${pane} [data-partial]') && !document.querySelector('${pane} [data-live]')`));
r.단계접힘 = await ev(`(() => { const b = document.querySelector('${m2} [data-steps-toggle]'); return !!b && b.textContent.trim() === '2단계 마침' && b.getAttribute('aria-expanded') === 'false' && !document.querySelector('${m2} [data-steps-list]'); })()`);
r.단계0개줄없음 = await ev(`!document.querySelector('${msg} [data-steps-toggle]')`);
await click(`${m2} [data-steps-toggle]`);
r.단계펼침 = !!(await until(`document.querySelectorAll('${m2} [data-steps-list] li').length === 2 && document.querySelector('${m2} [data-steps-toggle]').getAttribute('aria-expanded') === 'true'`));
await shot('4_steps.png');
await click(`${m2} [data-steps-toggle]`);
r.단계다시접힘 = !!(await until(`!document.querySelector('${m2} [data-steps-list]')`));
// 9a. (v10 E) 단계 펼치기: 중간 말(흐린 글) · 단계 줄 누르면 보낸 내용 / 결과 (코드 상자 복사) · 실패 표시 · 보낼 것 없는 줄은 단추 아님
const ST = [{ t: 'text', text: '먼저 파일을 볼게요' }, { t: 'tool', id: 'a', name: 'Read', summary: '매출.csv', input: '{"file_path": "매출.csv"}', result: '월,매출\n1월,30' }, { t: 'tool', id: 'b', name: 'Bash', summary: '정리', input: '{"command": "rm x"}', result: '없는 파일', err: true }, { t: 'tool', id: 'c', name: 'WebSearch', summary: '환율' }];
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MT3', authorType: 'agent', author: 'AI', text: '정리했어요', steps: ${JSON.stringify(ST)} } } })); true`);
const m3 = `${pane} [data-msg="MT3"]`;
r.E_머리요약 = !!(await until(`document.querySelector('${m3} [data-steps-toggle]')?.textContent.trim() === '3단계 마침'`));
await click(`${m3} [data-steps-toggle]`);
r.E_차례 = !!(await until(`(() => { const l = document.querySelector('${m3} [data-steps-list]'); return !!l && l.children.length === 4 && l.children[0].matches('[data-step-say]') && l.children[0].textContent === '먼저 파일을 볼게요' && !l.children[3].querySelector('[data-step-toggle]'); })()`));
r.E_실패표시 = await ev(`document.querySelectorAll('${m3} [data-step-err]').length === 1 && !!document.querySelectorAll('${m3} [data-step]')[1].querySelector('[data-step-err]')`);
await click(`${m3} [data-step-toggle]`);
r.E_보낸내용결과 = !!(await until(`(() => { const io = document.querySelector('${m3} [data-step-io]'); if (!io) return false; const p = [...io.querySelectorAll('pre')].map((x) => x.textContent); return p.length === 2 && p[0].includes('매출.csv') && p[1] === '월,매출\\n1월,30' && io.querySelectorAll('[data-code-copy]').length === 2; })()`));
await ev(`document.querySelector('${m3}').scrollIntoView({ block: 'center' }); true`); await sleep(300);
await shot('4b_steps_io.png');
// 9b. [마] 진행 한 줄 쉬운 말 · 대기 중인 말(흐린 말풍선 + 취소) · 입력칸 옆 멈춤
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MQ1', authorType: 'human', author: '나', text: '대기 중인 말' } } })); true`);
await live({ working: true, steps: ['WebSearch · 환율'], doing: '웹 검색 중 · 환율', queue: ['MQ1'] });
r.쉬운말한줄 = !!(await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '웹 검색 중 · 환율'`));
// 12-13 T4b (시안 Steps): 답하는 중엔 이 턴의 단계가 펼친 채로 (끝난 단계 = 체크 + 쉬운 말, 지금 하는 일 = 도는 표시 + doing)
await live({ steps: ['WebSearch · 환율', 'Bash · 폴더 정리 — rm -rf tmp'], doing: '명령 실행 중 · 폴더 정리' });
await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '명령 실행 중 · 폴더 정리'`);
const lv = await until(`(() => { const l = [...document.querySelectorAll('${pane} [data-live-list] li')].map((x) => x.textContent); return l.length === 2 && l.join('|'); })()`);
r.진행줄_펼침 = lv === '웹 검색 · 환율|명령 실행 중 · 폴더 정리' && !!(await ev(`!!document.querySelector('${pane} [data-live-list] li:first-child svg') && !!document.querySelector('${pane} [data-live-list] li:last-child .animate-spin')`));
if (!r.진행줄_펼침) console.log({ lv });
await live({ steps: ['WebSearch · 환율'], doing: '웹 검색 중 · 환율' });
r.대기말풍선 = !!(await until(`(() => { const q = document.querySelector('${pane} [data-queued="MQ1"]'); return !!q && !!q.querySelector('[data-queue-cancel]') && !document.querySelector('${pane} [data-msg="MQ1"]') && +getComputedStyle(q.querySelector('[data-k~=aw-bubble]')).opacity < 1; })()`));
r.입력칸옆멈춤 = await ev(`!!document.querySelector('${pane} [data-k~=aw-composer] [data-stop]') && !document.querySelector('${pane} [data-live] button')`);
await until(`!document.querySelector('[data-k~=aw-toast]')`, 5000); // 앞 단계 알림이 사라진 뒤
await click(`${pane} [data-k~=aw-composer] [data-stop]`); await sleep(600); // 멈춤 = 대화 안 '멈춤' 한 줄만 (B M13), '멈췄어요' 알림 없음 (주인 12-14 겹치는 정보)
const toast14 = await ev(`document.querySelector('[data-k~=aw-toast]')?.textContent || ''`);
r.멈춤_알림없음 = !toast14;
if (!r.멈춤_알림없음) console.log({ toast14 });
await shot('4b_queue.png');
await live({ doing: '', steps: [] });
r.생각중 = !!(await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '생각 중'`));
await live({ working: false, queue: [] });
r.대기끝 = !!(await until(`!document.querySelector('${pane} [data-queued]') && !document.querySelector('${pane} [data-stop]') && !!document.querySelector('${pane} [data-msg="MQ1"]')`));
// 11. (11-25) 큰 아티팩트(5000자 넘음) = 대화 안 카드 + 오른쪽 패널 저절로 열림 · 닫기 · 카드 누르면 다시 열림
const bigHtml = '<!DOCTYPE html><html><body><h1>큰 리포트</h1>' + '<p>줄</p>'.repeat(900) + '</body></html>';
const bigText = ['리포트입니다', '', '```artifact title="큰 리포트"', bigHtml, '```'].join('\n');
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MBIG', authorType: 'agent', author: 'AI', text: bigText } })} })); true`);
const big1 = await until(`(() => { const c = document.querySelector('${pane} [data-msg="MBIG"] [data-art-card]'), p = document.querySelector('${pane} [data-k~=aw-artpanel] [data-art-panel]');
  return c && p && { inlineFrame: !!document.querySelector('${pane} [data-msg="MBIG"] iframe'), on: c.matches('[data-k~=on]'), title: p.querySelector('[data-k~=cm-art-title]')?.textContent, frame: !!p.querySelector('iframe'), w: Math.round(p.getBoundingClientRect().width) }; })()`);
await shot('5_art_panel.png');
await click(`${pane} [data-k~=aw-artpanel] [data-art-back]`);
const big2 = await until(`!document.querySelector('${pane} [data-k~=aw-artpanel]')`);
await click(`${pane} [data-msg="MBIG"] [data-art-card]`);
const big3 = await until(`!!document.querySelector('${pane} [data-k~=aw-artpanel] [data-art-panel] iframe')`);
await click(`${pane} [data-k~=aw-artpanel] [data-art-back]`);
r.큰아티팩트_패널 = !!big1 && !big1.inlineFrame && big1.on && big1.title === '큰 리포트' && big1.frame && big1.w >= 380 && !!big2 && !!big3;
if (!r.큰아티팩트_패널) console.log({ big1, big2, big3 });
// 12. (v4 R4 · 12-13) 메시지 아래 줄: 복사·시간 (내 말 · AI 답 모두) · 시간 짧게 + 툴팁 날짜·시각 · 마지막 AI 답만 늘 보임 · 소리 내어 읽기·좋아요 없음 (주인 결정)
const yday = new Date(Date.now() - 86400000); yday.setHours(12, 0, 0, 0);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MH1', authorType: 'human', author: ME, text: '어제 보낸 말', createdAt: yday.toISOString() } })} })); true`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MA1', authorType: 'agent', author: 'AI', text: '첫 답이에요', createdAt: new Date(Date.now() - 5 * 60000).toISOString() } })} })); true`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MA2', authorType: 'agent', author: 'AI', text: '**마지막** 답이에요', createdAt: new Date().toISOString() } })} })); true`);
const A = (id) => `${pane} [data-msg="${id}"] > [data-msg-acts]`;
const kinds = (s) => `[...document.querySelector('${s}').children].map((e) => e.dataset.msgCopy !== undefined ? 'copy' : e.dataset.msgTime !== undefined ? 'time' : '?').join(',')`;
const a12 = await until(`(() => { const q = (s) => document.querySelector(s), op = (s) => +getComputedStyle(q(s)).opacity;
  if (!q('${A('MA2')}') || !q('${A('MH1')}')) return null; const ais = document.querySelectorAll('${pane} [data-k~=aw-msgs] > [data-k~=cm-ai]');
  return { ai: ${kinds(A('MA2'))}, me: ${kinds(A('MH1'))}, say: !!q('${pane} [data-msg-say]'),
    t2: q('${A('MA2')} [data-msg-time]').textContent, t1: q('${A('MA1')} [data-msg-time]').textContent, th: q('${A('MH1')} [data-msg-time]').textContent,
    tip: q('${A('MH1')} [data-msg-time]').getAttribute('aria-label'), copyTip: q('${A('MA2')} [data-msg-copy]').getAttribute('aria-label'),
    lastOp: +getComputedStyle([...ais].pop().querySelector(':scope > [data-msg-acts]')).opacity, prevOp: Math.max(...[...ais].slice(0, -1).map((m) => +getComputedStyle(m.querySelector(':scope > [data-msg-acts]')).opacity)), meOp: op('${A('MH1')}') }; })()`);
r.아래줄_구성 = a12?.ai === 'copy,time' && a12.me === 'copy,time' && a12.copyTip === '복사' && !a12.say;
r.아래줄_시간 = a12?.t2 === '방금' && a12.t1 === '5분 전' && a12.th === '어제' && /\d{4}년 \d+월 \d+일/.test(a12.tip) && /(오전|오후) 12:00/.test(a12.tip);
r.아래줄_마지막답만_늘보임 = a12?.lastOp === 1 && a12.prevOp === 0 && a12.meOp === 0;
if (!r.아래줄_구성 || !r.아래줄_시간 || !r.아래줄_마지막답만_늘보임) console.log({ a12 });
// 마우스를 올리면 보임
const ma1 = await ev(`(() => { const e = document.querySelector('${pane} [data-msg="MA1"]'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; })()`);
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ma1.x, y: ma1.y, button: 'none' });
r.아래줄_올리면_보임 = !!(await until(`+getComputedStyle(document.querySelector('${A('MA1')}')).opacity === 1`, 2000));
await shot('6_acts.png');
await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
// 복사 = 글 원문 (앱 공용 복사 길) · 잠깐 체크
await call('Browser.grantPermissions', { origin: new URL(BASE).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await call('Page.bringToFront');
await click(`${A('MA2')} [data-msg-copy]`);
const cp = await until(`document.querySelector('${A('MA2')} [data-msg-copy]').getAttribute('aria-label') === '복사함' && navigator.clipboard.readText().catch((e) => 'ERR ' + e.message)`, 3000);
r.아래줄_복사 = cp === '**마지막** 답이에요';
if (!r.아래줄_복사) console.log({ cp });
// 12-13 T4b 글 속 주소 칩 (시안 Rich): 내 말·AI 말 모두 (원문은 그대로, 보이는 모양만) · AI 마크다운 링크는 링크 그대로
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MC1', authorType: 'human', author: ME, text: 'C:\\자료\\보고서.xlsx 보고 /요약 해 줘' } })} })); true`);
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MC2', authorType: 'agent', author: 'AI', text: '참고: naver.com\n\n- 파일 C:\\자료\\보고서.xlsx\n\n[예시](https://example.com)' } })} })); true`);
const chips = await until(`(() => { const k = (id) => [...document.querySelectorAll('${pane} [data-msg="' + id + '"] [data-addr-chip]')].map((e) => e.dataset.addrChip).join(','); const a = k('MC1'), b = k('MC2'); return a && b && { a, b, link: !!document.querySelector('${pane} [data-msg="MC2"] a[href="https://example.com"]') }; })()`);
r.글속_주소칩 = chips?.a === 'file,skill' && chips.b === 'url,file' && chips.link;
if (!r.글속_주소칩) console.log({ chips });
// ⋯ 메뉴(다른 대화로) 없음 · 다시 답하기 없음 (엔진에 없음)
r.아래줄_더보기_다시답하기_없음 = await ev(`!document.querySelector('${pane} [data-msg-more], [data-msg-forward]') && ![...document.querySelectorAll('${pane} button')].some((b) => /다시 답|다시 생성|재생성/.test(b.title + b.textContent))`);

// 10. 왼쪽 패널 순서: agent 목록 → 최근 대화 (Pinned 없음)
r.왼쪽순서 = !!(await until(`(() => { const caps = [...document.querySelectorAll('[data-k~=aw-side] [data-k~=aw-nav] > section [data-k~=aw-cap]')].map((e) => e.textContent.trim());
  return caps.join() === '에이전트,최근 대화' && !document.querySelector('[data-k~=aw-side] .aw-pinned'); })()`));

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
process.exit(bad.length ? 1 : 0);
