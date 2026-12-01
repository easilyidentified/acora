// 채팅 HTML 아티팩트 화면 시험 (CDP, headless Edge): ```artifact 블록 = 격리 iframe (allow-same-origin 없음, CSP: 인터넷 끊김 + /lib/만) · 높이 자동 · 코드 보기
// · '아티팩트로 저장' → 저장됨 + 열기 탭 · acora: 링크 = 열기 카드 → 탭 · 블록 밖 HTML은 글자로만
// 실서버(4200)에 쓰지 말 것. 시험 서버(agent 가짜) + 시험 창을 먼저 띄운 뒤 실행 (dist 서빙: 쓰기 API가 같은 출처여야 함)
//   서버: PORT=4315 ACORA_DATA_DIR=<임시 폴더> DIST_DIR=<임시 dist> CLAUDE_BIN=<없는 경로> LLM_PREWARM=0 APP_AUTO_EXIT_MS=0 WORKFLOW_AGENT_MOCK=1 node server.mjs
//   창:   msedge --headless=new --remote-debugging-port=9338 --user-data-dir=<임시> --window-size=1500,950 about:blank
//   실행: BASE=http://localhost:4315 CDP_PORT=9338 [SHOTS=docs/shots/chat_html] node tests/chat_html_ui.mjs
// 필요한 시험 고리 (AgentWorkspace ConvPane): localStorage 'acora.test' === '1' 일 때만
//   window 'acora:test-msg' {convId, msg} → 그 대화 목록 끝에 msg를 붙임 (진짜 claude 없이 AI 글을 넣음)
//   window 'acora:test-live' {convId, working?, steps?, partial?} → 진행 중 한 줄·흘려보내는 부분 답 (SSE CONV_UPDATED·CONV_DELTA 흉내)
// + 9 흘려보내기·과정 표시(진행 중 한 줄 → 끝나면 "단계 N개" 접힌 줄) · 10 왼쪽 패널 순서 agent → 최근 대화 (Pinned는 11-28 제거)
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
const cclick = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true })); return true; })()`); // Ctrl+클릭 = 새 탭 (11-27: 기본은 지금 탭)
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
r.iframe = await until(`(() => { const f = document.querySelector('${msg} .cm-art-frame'); return !!f && f.getAttribute('sandbox') === 'allow-scripts'; })()`);
r.sameOrigin없음 = await ev(`!document.querySelector('${msg} .cm-art-frame').getAttribute('sandbox').includes('allow-same-origin')`);
r.CSP = await ev(`(() => { const s = document.querySelector('${msg} .cm-art-frame').getAttribute('srcdoc'); return s.includes('Content-Security-Policy') && s.includes("connect-src 'none'") && s.includes(location.origin + '/lib/'); })()`);
r.제목 = await ev(`document.querySelector('${msg} .cm-art-title')?.textContent === ${JSON.stringify(TITLE)}`);
// 2. 내장 라이브러리 읽힘 + 격리 (부모·바깥 인터넷·앱 API 모두 막힘)
const probe = await until(`window.__probe`, 10000);
r.라이브러리 = probe?.chart === 'function' && probe?.drawn === true;
r.부모막힘 = probe?.parent === 'blocked';
r.인터넷막힘 = probe?.ext === 'blocked';
r.앱API막힘 = probe?.app === 'blocked';
// 3. 높이 자동 (내용 420px → 칸도 그만큼, 상한 640)
r.높이 = !!(await until(`(() => { const h = document.querySelector('${msg} .cm-art-frame').getBoundingClientRect().height; return h >= 410 && h <= 640; })()`));
await shot('1_artifact.png');
// 4. 코드 보기 토글
await click(`${msg} [data-art-code]`);
r.코드보기 = !!(await until(`(document.querySelector('${msg} .cm-art-code')?.textContent || '').includes('chart.umd.js') && !document.querySelector('${msg} .cm-art-frame')`));
await click(`${msg} [data-art-code]`);
r.코드닫기 = !!(await until(`!!document.querySelector('${msg} .cm-art-frame')`));
// 5. 블록 밖 HTML은 글자로만
r.HTML글자 = await ev(`!document.querySelector('#rawb') && !document.querySelector('#rawimg') && document.querySelector('${msg} .cm-md').textContent.includes('<b id="rawb">')`);
r.위험링크없음 = await ev(`![...document.querySelectorAll('${msg} a')].some((a) => /^javascript:/i.test(a.getAttribute('href') || ''))`);
r.바깥링크새창 = await ev(`[...document.querySelectorAll('${msg} a')].some((a) => a.getAttribute('href') === 'https://example.com/' && a.target === '_blank')`);
// 6. acora: 링크 = 아티팩트만 열기 카드 → 탭. 옛 acora:wf·board 링크(11-28 제거)는 글자만 (카드·링크 없음)
r.카드 = await ev(`!!document.querySelector('${msg} .cm-link[data-acora="artifact:${DB.id}"]') && document.querySelectorAll('${msg} .cm-link').length === 1
  && /옛 Automation.*옛 보드/.test([...document.querySelectorAll('${msg} .cm-md')].map((e) => e.textContent).join(' ')) && ![...document.querySelectorAll('${msg} a')].some((a) => /^acora:/i.test(a.getAttribute('href') || ''))`);
await cclick(`${msg} .cm-link[data-acora="artifact:${DB.id}"]`);
if (!r.카드) console.log('카드', DB?.id, await ev(`[...document.querySelectorAll('${msg} .cm-md')].map((e) => e.innerHTML).join(' | ').slice(-900)`));
r.아티팩트링크탭 = !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'dash:${DB.id}'`));
await click(`.aw-tab[data-tab="conv:${conv.id}"]`); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
// 7. 아티팩트로 저장 → 저장됨 표시 + 서버 목록에 생김 + 열기 → 아티팩트 탭
await click(`${msg} [data-art-save]`);
r.저장됨 = !!(await until(`!!document.querySelector('${msg} [data-art-saved]')`));
const list = await (await fetch(`${BASE}/api/projects/${AG.id}/dashboards?as=${meQ}`)).json(); // 배열 응답 (api()는 객체로 펼쳐 버림)
const saved = (Array.isArray(list) ? list : list.dashboards || []).find((x) => x.title === TITLE);
r.서버저장 = !!saved;
await shot('2_saved.png');
await cclick(`${msg} [data-art-opensaved]`);
r.저장본열기 = !!saved && !!(await until(`document.querySelector('.aw-tab.on')?.dataset.tab === 'dash:${saved.id}'`));
// 8. 저장본 원본(/raw)도 /lib/ 를 읽을 수 있음 (같은 앱 주소)
r.lib제공 = (await fetch(`${BASE}/lib/chart.umd.js`)).headers.get('content-type')?.includes('javascript') || false;

// 9. 흘려보내기·과정 표시: 진행 중엔 한 줄만 바뀜 + 부분 답 → 최종 글이 오면 부분 답 사라짐 + 답 위 "단계 N개" 접힘 → 펼침
await click(`.aw-tab[data-tab="conv:${conv.id}"]`); await until(`document.querySelector('${pane}')?.style.display === 'flex'`);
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
r.단계접힘 = await ev(`(() => { const b = document.querySelector('${m2} [data-steps-toggle]'); return !!b && b.textContent.trim() === '단계 2개' && b.getAttribute('aria-expanded') === 'false' && !document.querySelector('${m2} [data-steps-list]'); })()`);
r.단계0개줄없음 = await ev(`!document.querySelector('${msg} [data-steps-toggle]')`);
await click(`${m2} [data-steps-toggle]`);
r.단계펼침 = !!(await until(`document.querySelectorAll('${m2} [data-steps-list] li').length === 2 && document.querySelector('${m2} [data-steps-toggle]').getAttribute('aria-expanded') === 'true'`));
await shot('4_steps.png');
await click(`${m2} [data-steps-toggle]`);
r.단계다시접힘 = !!(await until(`!document.querySelector('${m2} [data-steps-list]')`));
// 9b. [마] 진행 한 줄 쉬운 말 · 대기 중인 말(흐린 말풍선 + 취소) · 입력칸 옆 멈춤
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: { convId: ${JSON.stringify(conv.id)}, msg: { id: 'MQ1', authorType: 'human', author: '나', text: '대기 중인 말' } } })); true`);
await live({ working: true, steps: ['WebSearch · 환율'], doing: '웹 검색 중 · 환율', queue: ['MQ1'] });
r.쉬운말한줄 = !!(await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '웹 검색 중 · 환율'`));
// 11-25: 진행 줄 누르면 이 턴의 단계 전부 (도구 이름은 쉬운 말) · 다시 누르면 접힘
await live({ steps: ['WebSearch · 환율', 'Bash · 폴더 정리 — rm -rf tmp'], doing: '명령 실행 중 · 폴더 정리' });
await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '명령 실행 중 · 폴더 정리'`);
await click(`${pane} [data-live]`);
const lv = await until(`(() => { const l = [...document.querySelectorAll('${pane} [data-live-list] li')].map((x) => x.textContent); return l.length === 2 && l.join('|'); })()`);
await click(`${pane} [data-live]`);
r.진행줄_펼침 = lv === '웹 검색 · 환율|명령 실행 · 폴더 정리 — rm -rf tmp' && !!(await until(`!document.querySelector('${pane} [data-live-list]')`));
if (!r.진행줄_펼침) console.log({ lv });
await live({ steps: ['WebSearch · 환율'], doing: '웹 검색 중 · 환율' });
r.대기말풍선 = !!(await until(`(() => { const q = document.querySelector('${pane} [data-queued="MQ1"]'); return !!q && !!q.querySelector('[data-queue-cancel]') && !document.querySelector('${pane} [data-msg="MQ1"]') && +getComputedStyle(q.querySelector('.aw-bubble')).opacity < 1; })()`));
r.입력칸옆멈춤 = await ev(`!!document.querySelector('${pane} .aw-composer [data-stop]') && !document.querySelector('${pane} [data-live] button')`);
await shot('4b_queue.png');
await live({ doing: '', steps: [] });
r.생각중 = !!(await until(`document.querySelector('${pane} [data-live-step]')?.textContent === '생각 중'`));
await live({ working: false, queue: [] });
r.대기끝 = !!(await until(`!document.querySelector('${pane} [data-queued]') && !document.querySelector('${pane} [data-stop]') && !!document.querySelector('${pane} [data-msg="MQ1"]')`));
// 11. (11-25) 큰 아티팩트(5000자 넘음) = 대화 안 카드 + 오른쪽 패널 저절로 열림 · 닫기 · 카드 누르면 다시 열림
const bigHtml = '<!DOCTYPE html><html><body><h1>큰 리포트</h1>' + '<p>줄</p>'.repeat(900) + '</body></html>';
const bigText = ['리포트입니다', '', '```artifact title="큰 리포트"', bigHtml, '```'].join('\n');
await ev(`window.dispatchEvent(new CustomEvent('acora:test-msg', { detail: ${JSON.stringify({ convId: conv.id, msg: { id: 'MBIG', authorType: 'agent', author: 'AI', text: bigText } })} })); true`);
const big1 = await until(`(() => { const c = document.querySelector('${pane} [data-msg="MBIG"] [data-art-card]'), p = document.querySelector('${pane} .aw-artpanel [data-art-panel]');
  return c && p && { inlineFrame: !!document.querySelector('${pane} [data-msg="MBIG"] iframe'), on: c.classList.contains('on'), title: p.querySelector('.cm-art-title')?.textContent, frame: !!p.querySelector('iframe'), w: Math.round(p.getBoundingClientRect().width) }; })()`);
await shot('5_art_panel.png');
await click(`${pane} .aw-artpanel [data-art-close]`);
const big2 = await until(`!document.querySelector('${pane} .aw-artpanel')`);
await click(`${pane} [data-msg="MBIG"] [data-art-card]`);
const big3 = await until(`!!document.querySelector('${pane} .aw-artpanel [data-art-panel] iframe')`);
await click(`${pane} .aw-artpanel [data-art-close]`);
r.큰아티팩트_패널 = !!big1 && !big1.inlineFrame && big1.on && big1.title === '큰 리포트' && big1.frame && big1.w >= 420 && !!big2 && !!big3;
if (!r.큰아티팩트_패널) console.log({ big1, big2, big3 });
// 10. 왼쪽 패널 순서: agent 목록 → 최근 대화 (Pinned 없음)
r.왼쪽순서 = !!(await until(`(() => { const caps = [...document.querySelectorAll('.aw-side .aw-nav > section .aw-cap')].map((e) => e.textContent.trim());
  return caps.join() === 'agent,최근 대화' && !document.querySelector('.aw-side .aw-pinned'); })()`));

console.log(r);
const bad = Object.entries(r).filter(([, v]) => v !== true);
console.log(bad.length ? `실패 ${bad.length}: ${bad.map(([k]) => k).join(', ')}` : '모두 통과');
console.log(`${Object.keys(r).length - bad.length}/${Object.keys(r).length} ${bad.length ? 'FAIL' : 'PASS'}`); // run.mjs가 세는 줄
ws.close();
process.exit(bad.length ? 1 : 0);
