// agent 페이지 · 대시보드 · 공유 (agent 레코드, 내부 이름은 project). 계약: docs/CONTRACT_project_dashboard_1121.md
// 권한은 여기서만 판단: 신원은 whoIs 한 곳(나중에 로그인 토큰으로 교체), 역할은 role 한 곳
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { withData } from '../../shared/artifactData.mjs';
import { writeAtomic } from '../store/repo.mjs';
import { termName } from '../../shared/terms.mjs';
import { humanOnly } from '../uisecret.mjs';

const HTML_MAX = 2 * 1024 * 1024, INSTR_MAX = 8000, DATA_MAX = 5 * 1024 * 1024;
const MCP_STATUS = { server_not_connected: 409, tool_error: 502, timeout: 504, not_granted: 403 }; // 커넥터 부르기 오류 → HTTP 상태
const VIEW_GAP = 10 * 60 * 1000;
// 아티팩트 판 (12-07): 지금 파일 내용의 해시 앞 12자. 덮어쓰기는 이 판(base)을 받아 저장 순간 파일과 비교 (Claude publish_version의 base_version과 같은 방식)
//   기록의 x.hash는 쓰지 않음: 파일 감시(fileChanged)가 늦게 갱신할 수 있음 → 원본 = 파일 그 자체
// 아티팩트의 주인 (v19 B2, 한 곳): agent 것 = 그 agent의 주인 · agent 없는 것 = 적힌 owner (손으로 넣은 폴더 = 적힌 것 없음 → 이 PC의 첫 사람). 없는 agent = undefined
export const artOwner = (d, x) => (x.projectId ? (d.agents || []).find((a) => a.id === x.projectId)?.owner : x.owner || d.people?.[0]?.handle);
export const artRev = (html) => crypto.createHash('sha1').update(String(html)).digest('hex').slice(0, 12);

// 내 PC·사내망·특수 주소 판정은 server/netguard.mjs 한 곳 (IPv4 대응 IPv6·CGNAT·fec0 등 포함). 기존 import 경로 유지용 재수출
import { privateHost } from '../netguard.mjs';
import { surfaceOf } from './surface.mjs'; // 대화 목록 규칙 하나
export { privateHost };
// 메모리는 agent.folder와 무관하게 항상 agent 폴더 안 (store.agentPaths: memory\, server/store/repo.mjs). 작업 폴더는 세션 cwd (workfolder.mjs workRoot)
// v18: 메모리를 맥락에 넣고 쓰는 일 = 엔진 (Claude Code auto memory, 폴더 = autoMemoryDirectory). Acora는 폴더 위치만 넘기고 화면에서 파일을 보여 줌
// 아티팩트(대화 속 artifact 블록·저장)·자동화(Workflow만) 규칙은 apptools.mjs APP_TOOLS_PERSONA에 (기본 비서와 같이 씀)
export const PROJECT_PERSONA = `이 agent는 지침·${termName('workfolder')}·아티팩트를 갖고, Automation(자동화)도 이 agent에 속한다.
대화에서 부탁받은 표·차트·화면은 대화 답 안에 artifact 블록으로 보여 준다. 아티팩트 저장은 주인이 저장해 달라고 분명히 말할 때만 한다. 기존 아티팩트를 고칠 때는 같은 id로 덮어써 저장한다. 자기 지침은 이 agent 안에서만 고친다.`;

// 아티팩트 보기 화면 '메모': /raw?pick=1 일 때 문서 끝에 넣는 고르기 스크립트 (격리 iframe 안에서 돎. 부모 창과는 postMessage로만)
//   부모 → {acoraPick: true|false} 고르기 켜기·끄기, {acoraPickClear: true} 고른 표시 지우기 (부모 창(parent)이 보낸 것만 받음)
//   → 부모 {acoraPickReady} 읽힘, {acoraPicked: {text, path}} 고름(글 80자, 글 없으면 태그·클래스 · 요소 경로), {acoraPickEsc} Esc
//   글뿐 아니라 상자·카드·그림·표 칸 등 어떤 요소든 마우스를 올리면 테두리, 누르면 고름
const PICK_JS = `<script>(() => {
  let on = false, sel = null;
  const box = (solid) => { const b = document.createElement('div'); b.setAttribute('data-acora-pick', ''); b.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border-radius:6px;display:none;box-sizing:border-box;border:2px ' + (solid ? 'solid #3b82f6;background:rgba(59,130,246,.12)' : 'dashed #3b82f6'); return b; };
  const hov = box(false), pin = box(true);
  // 고르는 동안: 마우스는 보통 화살표(글자 커서 아님) · 글 선택 안 됨
  const st = document.createElement('style'); st.setAttribute('data-acora-pick', ''); st.textContent = '*,*::before,*::after{cursor:default!important;user-select:none!important;-webkit-user-select:none!important}';
  const put = (b, e) => { if (!e) { b.style.display = 'none'; return; } const r = e.getBoundingClientRect(); Object.assign(b.style, { display: 'block', left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px' }); };
  const ok = (e) => e && e.nodeType === 1 && e !== document.documentElement && e !== document.body && !e.hasAttribute('data-acora-pick');
  const one = (e) => { const t = e.tagName.toLowerCase(), c = typeof e.className === 'string' ? e.className.trim().split(/\\s+/)[0] : ''; return t + (e.id ? '#' + e.id : c ? '.' + c : ''); };
  const path = (e) => { const a = []; for (let x = e; x && x !== document.body && x.nodeType === 1 && a.length < 4; x = x.parentElement) a.unshift(one(x)); return a.join(' > '); };
  const text = (e) => String(e.innerText || e.textContent || e.getAttribute('alt') || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
  const send = (m) => parent.postMessage(m, '*');
  const mount = () => { if (!hov.isConnected) document.documentElement.append(hov, pin); if (on) { if (!st.isConnected) document.documentElement.append(st); } else st.remove(); };
  document.addEventListener('mousemove', (ev) => { if (on) put(hov, ok(ev.target) ? ev.target : null); }, true);
  for (const k of ['mousedown', 'pointerdown', 'mouseup', 'pointerup']) document.addEventListener(k, (ev) => { if (on) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
  document.addEventListener('click', (ev) => { if (!on) return; ev.preventDefault(); ev.stopImmediatePropagation(); if (!ok(ev.target)) return; sel = ev.target; put(pin, sel); send({ acoraPicked: { text: text(sel) || one(sel), path: path(sel) } }); /* 글 없는 요소(상자·그림·빈 칸)는 태그·클래스 */ }, true);
  document.addEventListener('keydown', (ev) => { if (on && ev.key === 'Escape') send({ acoraPickEsc: true }); }, true);
  addEventListener('scroll', () => { if (sel) put(pin, sel); put(hov, null); }, true);
  addEventListener('resize', () => { if (sel) put(pin, sel); });
  addEventListener('message', (ev) => {
    if (ev.source !== parent || !ev.data || typeof ev.data !== 'object') return;
    if (typeof ev.data.acoraPick === 'boolean') { on = ev.data.acoraPick; mount(); put(hov, null); if (!on) { sel = null; put(pin, null); } }
    if (ev.data.acoraPickClear) { sel = null; put(pin, null); }
  });
  send({ acoraPickReady: true });
})();</script>`;
const withPicker = (html) => { const i = html.toLowerCase().lastIndexOf('</html>'); return i < 0 ? html + PICK_JS : html.slice(0, i) + PICK_JS + html.slice(i); };
// 화면 테마(밝음·어두움)를 아티팩트에 전달: shared/artifactTheme.mjs themeHtml (agent E). 아직 없으면 그대로
let themeMod = null;
const themed = async (html, t) => { themeMod ||= import('../../shared/artifactTheme.mjs').catch(() => null); const m = await themeMod; return typeof m?.themeHtml === 'function' ? m.themeHtml(html, t) : html; };
// 아티팩트 raw 응답 하나 (12-02 R6): 저장본 /api/dashboards/:id/raw 와 대화 메시지 속 아티팩트 /api/convs/:id/messages/:mid/art/:i/raw (workspace.mjs)가 같이 씀
//   ?theme=light|dark 앱 테마 · ?pick=1 메모 고르기 스크립트 (앱이 넣음, 원본은 그대로) · data = withData 설정 (null = 저장 안 된 대화 속 블록: 읽기 []·쓰기 오류)
//   기본 앱(브라우저)에서 열 때 열쇠 k = shared/rawpath.cjs 주소 모양 (server/uisecret.mjs)
export async function sendRaw(req, res, url, html, data) {
  const th = url.searchParams.get('theme');
  if (th === 'light' || th === 'dark') html = await themed(html, th);
  if (url.searchParams.get('pick') === '1') html = withPicker(html);
  html = withData(html, data);
  const host = String(req.headers.host || ''); // 서버가 이미 127.0.0.1/localhost:포트만 받지만 CSP에 넣기 전에 한 번 더 형식 확인
  if (!/^(127\.0\.0\.1|localhost):\d{1,5}$/.test(host)) throw Object.assign(new Error('BAD_HOST'), { statusCode: 400 });
  // 아티팩트 격리: Claude 아티팩트와 같은 접속 + 앱 내장 라이브러리(/lib/) (shared/blockcsp.mjs artifactCsp, 채팅 속 iframe과 같은 규칙)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': artifactCsp('http://' + host, { sandbox: true }), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.end(html); return true;
}

export function createProjects({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, store, workspace }) {
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
  const makeId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const projPaths = (id) => store.agentPaths(id);
  // 아티팩트 폴더 = agent 폴더\artifacts\<제목>\ · agent 없는 것(기본 비서가 저장, projectId 없음 + owner) = HOME\artifacts\<제목>\ (meta.json은 저장소가 씀, server/store/repo.mjs). index.html · data.json은 여기서
  const dashDir = (id) => { const d = store.artifactDir(id); if (!d) throw err(404, 'DASHBOARD_NOT_FOUND'); return d; };
  // 아티팩트 = HTML 파일 하나(index.html), 저장마다 덮어씀 (버전 기록 없음, 11-22). 기록의 versions(늘 1개, v=1)는 화면 호환
  const htmlFile = (id) => path.join(dashDir(id), 'index.html');
  // 저장 표시 하나 (v9 S6): 판 기록·고친 때·내용 해시. artifact_save(saveHtml)와 파일 직접 고침(fileChanged)이 같이 씀. 해시 = 감시가 자기 쓰기를 알아보는 값 (옛 기록은 없음 = 첫 감시 때 채움)
  const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
  const stamp = (x, hash, by, note = '') => { const at = now(); x.versions = [{ v: 1, at, note: String(note || '').slice(0, 200), by }]; x.updatedAt = at; x.hash = hash; };
  const now = () => new Date().toISOString();

  // ---------- 신원·역할 ----------
  const whoIs = (req, url, body) => body?.as ?? url.searchParams.get('as') ?? '';
  const person = (d, as) => { if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const role = (d, a, as) => !a ? null : a.owner === as ? 'owner' : (a.shared?.members || []).includes(as) ? 'member' : null;
  const getProject = (d, id) => { const a = (d.agents || []).find((x) => x.id === id); if (!a) throw err(404, 'PROJECT_NOT_FOUND'); return a; };
  const need = (r, ok) => { if (!ok.includes(r)) throw err(403, ok.length === 1 ? 'NOT_OWNER' : 'NO_ACCESS'); return r; };
  const getDash = (d, id) => {
    const x = (d.dashboards || []).find((y) => y.id === id); if (!x) throw err(404, 'DASHBOARD_NOT_FOUND');
    return { x, a: holder(d, x) };
  };
  // 아티팩트의 주인 자리 (v19 B2): agent 것 = 그 agent · agent 없는 것 = 주인만 있는 자리 (artOwner). 권한·알림이 같은 길을 지남
  const holder = (d, x) => (x.projectId ? getProject(d, x.projectId) : { id: null, name: '', owner: artOwner(d, x) });
  const inGroup = (x, pid) => (x.projectId || null) === (pid || null);

  // ---------- 요약 ----------
  const latest = (x) => (x.versions?.length ? 1 : null); // 호환: 저장본이 있으면 1
  const dashSum = (x) => ({ id: x.id, title: x.title, kind: x.kind, url: x.url || null, convId: x.convId || null, source: x.source || null, latest: latest(x), versionCount: x.versions?.length ? 1 : 0, savedAt: x.versions?.[0]?.at || null,
    updatedAt: x.updatedAt, views: x.views || 0, lastViewedAt: x.lastViewedAt || null });
  const byRecent = (p, q) => String(q.updatedAt || '').localeCompare(String(p.updatedAt || ''));
  //   id = agent id | null (agent 없는 것, as = 그 주인만. as 없으면 전부)
  const dashesOf = (d, id, as = null) => (d.dashboards || []).filter((x) => inGroup(x, id) && (id || !as || holder(d, x).owner === as)).sort(byRecent);
  const projUpdated = (d, a) => [a.updatedAt || a.createdAt || '', ...(d.convs || []).filter((c) => c.projectId === a.id).map((c) => c.updatedAt),
    ...dashesOf(d, a.id).map((x) => x.updatedAt)].sort().at(-1) || null;
  const cov = (a) => ({ coverV: a.coverV || null, cover: a.cover || null, coverY: a.coverY ?? 50 }); // 커버 (사진 버전 · 색 키 · 세로 위치)
  const projSum = (d, a, as) => ({ id: a.id, name: a.name, role: role(d, a, as), owner: a.owner, avatarV: a.avatarV || null, shared: a.shared || null, dashboardCount: dashesOf(d, a.id).length, updatedAt: projUpdated(d, a) });

  // ---------- 메모리 ----------
  // v18: 메모리 폴더 = 목차 MEMORY.md + 주제 파일 (Claude Code 방식, 엔진이 씀). 화면 = 목록·한 파일 보기·고치기. 크기 상한 없음 (Claude와 같음)
  //   파일 이름 = 폴더 바로 안 .md만 (하위 폴더·다른 확장자·'.'으로 시작 거절)
  const memName = (n) => { const s = String(n || ''); if (!/^[^\\/:*?"<>|\0]+\.md$/i.test(s) || s.startsWith('.')) throw err(400, 'INVALID_NAME'); return s; };
  const memList = (id) => {
    const { memDir } = projPaths(id); let files = [];
    try { files = fs.readdirSync(memDir, { withFileTypes: true }).filter((e) => e.isFile() && /\.md$/i.test(e.name)).map((e) => { const s = fs.statSync(path.join(memDir, e.name)); return { name: e.name, size: s.size, updatedAt: s.mtime.toISOString() }; }); } catch { /* 폴더 없음 = 빈 목록 */ }
    files.sort((x, y) => (y.name === 'MEMORY.md') - (x.name === 'MEMORY.md') || x.name.localeCompare(y.name));
    return { dir: memDir, files };
  };
  const memRead = (id, name) => {
    const f = path.join(projPaths(id).memDir, memName(name));
    try { return { name, text: fs.readFileSync(f, 'utf8'), updatedAt: fs.statSync(f).mtime.toISOString() }; } catch { throw err(404, 'NOT_FOUND'); }
  };
  const memWrite = async (id, name, text) => {
    const n = memName(name), { memDir } = projPaths(id); fs.mkdirSync(memDir, { recursive: true });
    await writeAtomic(path.join(memDir, n), String(text ?? '')); return memRead(id, n);
  };
  const dec = (s) => { try { return decodeURIComponent(s); } catch { throw err(400, 'INVALID_NAME'); } };

  // ---------- 대시보드 ----------
  // saved = 내용 저장(화면이 iframe을 다시 읽음). 제목 바꾸기 등은 false
  const notify = (d, a, x, saved = false) => {
    const m = a.shared?.members || [];
    sendSseTo((cl) => cl.as === a.owner || m.includes(cl.as), { type: 'DASHBOARD_UPDATED', projectId: a.id, dashboardId: x.id, saved: !!saved, v: saved ? 1 : null });
  };
  const cleanTitle = (t) => String(t || '').trim().slice(0, 80) || '대시보드';
  // 요소 출처 검사 (사람이 보낸 값): 없음 = null · 모양이 다르면 400 (칸 셋만, id 글자 80자까지, 번호 0~9999)
  const cleanSource = (s) => {
    if (s === undefined || s === null) return null;
    const id = (v) => typeof v === 'string' && v.length > 0 && v.length <= 80;
    if (typeof s !== 'object' || Array.isArray(s) || Object.keys(s).length !== 3 || !id(s.convId) || !id(s.msgId) || !Number.isInteger(s.index) || s.index < 0 || s.index > 9999) throw err(400, 'INVALID_SOURCE');
    return { convId: s.convId, msgId: s.msgId, index: s.index };
  };
  const checkUrl = (u, host) => { // host: 요청의 Host 헤더 (이 서버 자신의 주소도 거부)
    let x; try { x = new URL(String(u || '')); } catch { throw err(400, 'INVALID_URL'); }
    let self = null; try { self = host ? new URL(`http://${host}`).hostname : null; } catch {}
    if (!/^https?:$/.test(x.protocol) || privateHost(x.hostname) || (self && x.hostname === self)) throw err(400, 'INVALID_URL');
    return x.href;
  };
  // html 저장: dashId 없으면 새 아티팩트, 있으면 그 아티팩트를 덮어씀
  // convId = 만든 대화 (12-01 E, AI 도구 artifact_save·artifact_add_url가 자기 세션의 대화를 넘김. 새로 만들 때 한 번만 적음, 덮어써도 그대로) → 채팅 옆 패널 '이 대화' 목록. 옛 아티팩트·사람이 저장한 것 = 없음
  // 덮어쓰기 = base(읽은 판) 필수, 저장 순간 파일의 판과 다르면 409 ARTIFACT_CHANGED (reason = 지금 판). 사람·AI 같은 규칙 (12-07)
  //   projectId 없음 = agent 없는 아티팩트 (owner = 저장한 사람, 새로 만들 때 적음)
  // source = 대화 속 요소에서 저장함 (T5 V6) {convId, msgId, index}: 새로 만들 때 한 번만 적음 → 대화 상자의 '저장됨' (원본 = 아티팩트 목록의 이 칸 하나)
  async function saveHtml(projectId, { title, html, dashId, note, by, convId, base, owner, source }) {
    html = String(html || ''); if (!html.trim()) throw err(400, 'INVALID_HTML');
    if (Buffer.byteLength(html) > HTML_MAX) throw err(400, 'HTML_TOO_LARGE');
    if (dashId) return dataLock(dashId, async () => { // 판 비교와 쓰기를 한 줄로 (그사이 다른 저장이 끼지 않게)
      const x0 = ((await loadDomainStore()).dashboards || []).find((y) => y.id === dashId && inGroup(y, projectId));
      if (!x0) throw err(404, 'DASHBOARD_NOT_FOUND'); if (x0.kind !== 'html') throw err(400, 'NOT_HTML');
      if (typeof base !== 'string' || !base) throw err(400, 'BASE_REQUIRED');
      let cur = ''; try { cur = fs.readFileSync(htmlFile(dashId), 'utf8'); } catch { /* 파일 없음 = 빈 판 */ }
      const rev = artRev(cur); if (base !== rev) throw Object.assign(err(409, 'ARTIFACT_CHANGED'), { reason: rev });
      return write(() => writeAtomic(htmlFile(dashId), html));
    });
    return write((id) => dataLock(id, () => writeAtomic(htmlFile(id), html))); // 새 아티팩트: 폴더는 저장소가 기록을 쓸 때 만듦 (그 뒤에야 자리가 정해짐). 지우기·데이터 쓰기와 같은 줄
    async function write(put) {
      const { domain, result } = await mutateDomain((d) => {
        if (projectId) getProject(d, projectId);
        let x;
        if (dashId) { x = (d.dashboards || []).find((y) => y.id === dashId && inGroup(y, projectId)); if (!x) throw err(404, 'DASHBOARD_NOT_FOUND'); if (x.kind !== 'html') throw err(400, 'NOT_HTML'); }
        else { x = { id: makeId('DB'), ...place(projectId, owner), title: cleanTitle(title), kind: 'html', ...(convId ? { convId } : {}), ...(source ? { source } : {}), versions: [], views: 0, lastViewedAt: null, createdAt: now(), updatedAt: now() }; (d.dashboards ||= []).push(x); }
        stamp(x, sha(html), ['agent', 'workflow'].includes(by) ? by : 'human', note);
        if (dashId && title) x.title = cleanTitle(title);
        return x;
      });
      await put(result.id);
      after(domain, result, true);
      return result;
    }
  }
  // 같은 주소(정규화한 href) = 같은 항목 (v8 X1): 새로 만들지 않고 그 항목을 돌려줌 (updatedAt만). 제목은 덮어쓰지 않음 = Acora 이름은 사람이 바꾼 것이 주인
  async function addUrl(projectId, { title, url }, host, convId = null, owner = null) {
    const href = checkUrl(url, host);
    const { domain, result } = await mutateDomain((d) => {
      if (projectId) getProject(d, projectId);
      const old = (d.dashboards || []).find((y) => inGroup(y, projectId) && y.kind === 'url' && y.url === href);
      if (old) { old.updatedAt = now(); return old; }
      const x = { id: makeId('DB'), ...place(projectId, owner), title: cleanTitle(title), kind: 'url', url: href, ...(convId ? { convId } : {}), versions: [], views: 0, lastViewedAt: null, createdAt: now(), updatedAt: now() };
      (d.dashboards ||= []).push(x); return x;
    });
    after(domain, result, false);
    return result;
  }
  // 파일을 밖에서 고침 (server/artwatch.mjs): 내용이 기록한 해시와 다를 때만 기록(by 'file') + 화면 알림. 같으면(Acora 자신의 저장·폴더 옮김) 조용히
  async function fileChanged(id) {
    let html; try { html = fs.readFileSync(htmlFile(id), 'utf8'); } catch { return false; }
    if (!html.trim()) return false;
    const h = sha(html), x0 = ((await loadDomainStore()).dashboards || []).find((y) => y.id === id);
    if (!x0 || x0.kind !== 'html' || x0.hash === h) return false;
    const { domain, result } = await mutateDomain((d) => { const x = (d.dashboards || []).find((y) => y.id === id); if (!x || x.hash === h) return null; stamp(x, h, 'file'); return x; });
    if (result) after(domain, result, true);
    return !!result;
  }
  const after = (d, x, saved) => {
    broadcastSse({ type: 'DOMAIN_MUTATED', version: d.version, originId: 'projects', mutation: 'DASHBOARDS_UPDATED', entity: { id: x.id } });
    let a = null; try { a = holder(d, x); } catch { /* agent가 이미 없음 */ }
    if (a) notify(d, a, x, saved);
  };
  const place = (projectId, owner) => (projectId ? { projectId } : { projectId: null, owner }); // 새 기록의 자리: agent 것 | agent 없는 것 + 주인
  // 폴더를 밖에서 바꿈 (v19 B2, server/artwatch.mjs): 그 묶음(agent id | null)의 아티팩트 폴더를 다시 읽어 맞춤 (저장소 rescanArts: 손으로 넣은 폴더 = 새 아티팩트 · 지운 폴더 = 빠짐 · 옮긴 폴더 = 같은 id)
  //   디스크와 기록이 같으면(Acora 자신의 쓰기) 아무것도 안 함. 바뀌면 지우기·저장 때와 같은 알림 + ARTIFACTS_UPDATED
  const newArt = (name) => ({ id: makeId('DB'), title: cleanTitle(name), kind: 'html', versions: [], views: 0, lastViewedAt: null, createdAt: now(), updatedAt: now() });
  async function foldersChanged(groups) {
    await loadDomainStore();
    if (!store.artsDiffer(groups)) return false;
    const { domain, result } = await mutateDomain((d) => {
      const r = store.rescanArts(d, groups, newArt);
      for (const x of r.removed) for (const c of d.convs || []) if (c.dashboardId === x.id) delete c.dashboardId; // 지우기(removeDash)와 같음
      return r;
    });
    if (!result.added.length && !result.removed.length) return false;
    for (const x of result.removed) { locks.delete(x.id); after(domain, x, false); }
    for (const x of result.added) { after(domain, x, false); if (x.kind === 'html') await fileChanged(x.id); } // 내용 표시(판 기록·해시)는 파일 고침과 같은 길
    broadcastSse({ type: 'ARTIFACTS_UPDATED' });
    return true;
  }
  // ---------- 커넥터 부르기 (v15 3단계, Claude 아티팩트 mcp와 같은 모양) ----------
  // 선언 원본 = 저장본 x.mcp {servers:[{server(커넥터 표시 이름), tools:[이름…]}]} 한 곳 (html 판과 따로, Claude capabilities.mcp와 같음). 이름은 대조하지 않음: 없는 서버·도구는 부를 때 엔진 오류 그대로
  // 허용 원본 = x.mcpGrant {sig, at} · sig = 선언의 해시 → 선언이 바뀌면 달라져 다시 물음
  const cleanMcp = (m) => {
    const sv = m?.servers;
    if (!Array.isArray(sv) || !sv.every((s) => s && typeof s.server === 'string' && s.server.trim() && Array.isArray(s.tools) && s.tools.every((t) => typeof t === 'string' && t))) throw err(400, 'INVALID_MCP');
    return { servers: sv.map((s) => ({ server: s.server.trim(), tools: [...new Set(s.tools)] })) };
  };
  const mcpSig = (m) => sha(JSON.stringify(m));
  const mcpGranted = (x) => !!x.mcp && x.mcpGrant?.sig === mcpSig(x.mcp);
  // 선언 쓰기 (AI 도구 artifact_declare). mcp = 선언 전체 (서버가 없으면 선언을 지움)
  async function declare(projectId, dashId, mcp) {
    const m = cleanMcp(mcp);
    const { domain, result } = await mutateDomain((d) => {
      const x = (d.dashboards || []).find((y) => y.id === dashId && inGroup(y, projectId)); if (!x) throw err(404, 'DASHBOARD_NOT_FOUND'); if (x.kind !== 'html') throw err(400, 'NOT_HTML');
      if (m.servers.length) x.mcp = m; else delete x.mcp;
      x.updatedAt = now(); return x;
    });
    after(domain, result, false);
    return result;
  }
  const seen = new Map(); // `${dashId}:${as}` → 마지막 조회 시각 (10분 안 반복은 1회)
  async function view(id, as) {
    const k = `${id}:${as}`, t = Date.now();
    if (t - (seen.get(k) || 0) < VIEW_GAP) return;
    seen.set(k, t);
    await mutateDomain((d) => { const x = (d.dashboards || []).find((y) => y.id === id); if (x) { x.views = (x.views || 0) + 1; x.lastViewedAt = new Date(t).toISOString(); } });
  }
  // 지금 HTML (옛 화면이 붙이는 ?v= 는 무시)
  const readHtml = (x) => {
    if (x.kind !== 'html') throw err(400, 'NOT_HTML');
    try { return fs.readFileSync(htmlFile(x.id), 'utf8'); } catch { throw err(404, 'HTML_NOT_FOUND'); }
  };

  // ---------- 데이터 칸 (아티팩트 폴더\data.json, 첫 쓰기 때 생김) ----------
  // 모양 {rows:[{_id, ...}], updatedAt} · 5MB까지 · 아티팩트를 지우면 폴더째 사라짐. 쓰기는 아티팩트마다 한 줄로 (lock)
  const dataFile = (id) => path.join(dashDir(id), 'data.json');
  // 읽기: 없으면 빈 목록, 깨졌으면 오류 DATA_BROKEN (빈 것으로 보고 덮어쓰지 않게)
  const dataRead = (id) => {
    let t; try { t = fs.readFileSync(dataFile(id), 'utf8'); } catch { return { rows: [], updatedAt: null }; }
    let j; try { j = JSON.parse(t); } catch { j = null; }
    if (!j || typeof j !== 'object' || !Array.isArray(j.rows)) throw err(500, 'DATA_BROKEN');
    return { rows: j.rows, updatedAt: j.updatedAt || null };
  };
  const locks = new Map();
  const dataLock = (id, fn) => { const p = (locks.get(id) || Promise.resolve()).then(() => fn()); locks.set(id, p.catch(() => {})); return p; };
  const plain = (r) => !!r && typeof r === 'object' && !Array.isArray(r);
  const rowId = () => 'r' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
  const keepId = (r, ids) => (typeof r._id === 'string' && r._id && r._id.length <= 80 && !ids.has(r._id) ? r._id : rowId());
  // op: add(row 또는 rows, key = 같은 값이 있으면 건너뛸 칸) · update(id, row = 바꿀 칸) · remove(id) · replace(rows)
  // → {updatedAt, count, row?, added?, skipped?}. 바뀌면 SSE DASHBOARD_DATA (주인 창에만)
  function dataWrite(dashId, { op, row, rows, id, key } = {}) {
    return dataLock(dashId, async () => {
      const d = await loadDomainStore(), x = (d.dashboards || []).find((y) => y.id === dashId); // 기다리는 사이 지워졌을 수 있음
      if (!x) throw err(404, 'DASHBOARD_NOT_FOUND');
      if (x.kind !== 'html') throw err(400, 'NOT_HTML');
      const cur = dataRead(dashId).rows; let next, out = {};
      if (op === 'add') {
        const list = rows !== undefined ? rows : [row];
        if (!Array.isArray(list) || !list.every(plain)) throw err(400, 'INVALID_ROW');
        const k = typeof key === 'string' && key ? key : null;
        const kv = (r) => (r[k] === undefined || r[k] === null ? null : String(r[k])); // 기준 칸 값은 글자로 비교 (1 = '1')
        const seen = new Set(k ? cur.map(kv).filter((v) => v !== null) : []), ids = new Set(cur.map((r) => r._id)), add = [];
        let skipped = 0;
        for (const r of list) {
          if (k) { const v = kv(r); if (v === null || seen.has(v)) { skipped++; continue; } seen.add(v); } // 기준 칸이 없는 행도 건너뜀
          const _id = keepId(r, ids); ids.add(_id); add.push({ ...r, _id });
        }
        out = { row: add[0] || null, added: add.length, skipped };
        if (!add.length) return { updatedAt: dataRead(dashId).updatedAt, count: cur.length, ...out }; // 더할 것 없음: 파일 그대로
        next = [...cur, ...add];
      } else if (op === 'update') {
        const i = cur.findIndex((r) => r._id === id); if (i < 0) throw err(404, 'ROW_NOT_FOUND');
        if (!plain(row)) throw err(400, 'INVALID_ROW');
        next = cur.slice(); next[i] = { ...cur[i], ...row, _id: cur[i]._id }; out = { row: next[i] };
      } else if (op === 'remove') {
        if (!cur.some((r) => r._id === id)) throw err(404, 'ROW_NOT_FOUND');
        next = cur.filter((r) => r._id !== id);
      } else if (op === 'replace') {
        if (!Array.isArray(rows) || !rows.every(plain)) throw err(400, 'INVALID_ROWS');
        const ids = new Set(); next = rows.map((r) => { const _id = keepId(r, ids); ids.add(_id); return { ...r, _id }; });
      } else throw err(400, 'INVALID_OP');
      const updatedAt = now(), text = JSON.stringify({ rows: next, updatedAt });
      if (Buffer.byteLength(text) > DATA_MAX) throw err(400, 'DATA_TOO_LARGE');
      fs.mkdirSync(dashDir(dashId), { recursive: true }); // 지워졌으면 dashDir가 404
      const f = dataFile(dashId);
      if (op === 'replace' && fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); // 전체 교체 전 직전 것 1벌
      await writeAtomic(f, text); // 잠겨 있으면 다시 시도 (store/repo.mjs)
      let a = null; try { a = holder(d, x); } catch { /* agent가 이미 없음 */ }
      if (a) sendSseTo((cl) => cl.as === a.owner, { type: 'DASHBOARD_DATA', dashboardId: dashId });
      return { updatedAt, count: next.length, ...out };
    });
  }

  // ---------- HTTP ----------
  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (!p.startsWith('/api/projects') && !p.startsWith('/api/dashboards')) return false;
    const body = ['POST', 'PUT', 'PATCH'].includes(M) ? await readJsonBody(req) : null;
    const d = await loadDomainStore();
    const as = person(d, whoIs(req, url, body));
    const ok = (x, s = 200) => { sendJson(res, s, { ok: true, ...x }); return true; };

    if (p === '/api/projects' && M === 'GET') {
      const ags = d.agents || [];
      return ok({ mine: ags.filter((a) => a.owner === as).map((a) => projSum(d, a, as)), shared: ags.filter((a) => role(d, a, as) === 'member').map((a) => projSum(d, a, as)) });
    }

    const pm = p.match(/^\/api\/projects\/([^/]+)(?:\/(instructions|memory|share|dashboards)(?:\/([^/]+))?)?$/);
    if (pm && pm[1] !== 'status') {
      const a = getProject(d, dec(pm[1])), r = role(d, a, as), sub = pm[2], id = a.id;
      const self = req.headers?.['x-agent-id']; // agent 도구가 보낸 요청: 자기 agent만 (읽기도: 다른 agent의 지침·메모리를 못 봄. 대시보드 목록만 예외)
      if (self && self !== id && !(sub === 'dashboards' && M === 'GET')) throw err(403, 'NOT_SELF');
      if (!sub && M === 'GET') {
        need(r, ['owner', 'member']);
        const dashboards = dashesOf(d, id).map(dashSum);
        if (r === 'member') return ok({ project: { id, name: a.name, role: a.role || '', owner: a.owner, avatarV: a.avatarV || null, ...cov(a) }, dashboards, role: r });
        const convs = (d.convs || []).filter((c) => c.projectId === id && c.owner === as && !c.workflowId && surfaceOf(c) === 'agent') /* 같은 화면 것만: Bots 대화(11-27)·Automation 전용 대화(12-01)는 agent 페이지에 안 보임 */.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
          .map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, working: !!workspace?.convWorking?.(c.id) }));
        return ok({ project: { id, name: a.name, avatarV: a.avatarV || null, ...cov(a), role: a.role || '', instructions: a.instructions || '', schedule: a.schedule || null, shared: a.shared || null, folder: a.folder || '', permMode: a.permMode || null, ai: a.ai || null },
          convs, memory: memList(id), dashboards, role: r });
      }
      if (sub === 'dashboards' && !pm[3] && M === 'GET') { need(r, ['owner', 'member']); sendJson(res, 200, dashesOf(d, id).map(dashSum)); return true; }
      need(r, ['owner']);
      if (sub === 'instructions' && M === 'PUT') {
        const text = String(body.text ?? ''); if (text.length > INSTR_MAX) throw err(400, 'INVALID_TEXT');
        const { domain, result } = await mutateDomain((dd) => { const x = getProject(dd, id); x.instructions = text; x.updatedAt = now(); return x; });
        broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'projects', mutation: 'AGENTS_UPDATED', entity: { id } });
        return ok({ instructions: result.instructions });
      }
      if (sub === 'memory' && !pm[3] && M === 'GET') return ok(memList(id));
      if (sub === 'memory' && pm[3] && M === 'GET') return ok(memRead(id, dec(pm[3])));
      if (sub === 'memory' && pm[3] && M === 'PUT') return ok(await memWrite(id, dec(pm[3]), body.text));
      if (sub === 'share' && M === 'PUT') {
        const ms = [...new Set(Array.isArray(body.members) ? body.members : [])];
        if (ms.some((h) => typeof h !== 'string' || h === a.owner || !(d.people || []).some((x) => x.handle === h))) throw err(400, 'INVALID_MEMBER');
        const { domain, result } = await mutateDomain((dd) => { const x = getProject(dd, id); if (ms.length) x.shared = { members: ms }; else delete x.shared; x.updatedAt = now(); return x; });
        broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'projects', mutation: 'AGENTS_UPDATED', entity: { id } });
        return ok({ shared: result.shared || null });
      }
      if (sub === 'dashboards' && !pm[3] && M === 'POST') {
        // html + id = 그 아티팩트를 덮어써 저장 (같은 agent 것만, saveHtml이 확인)
        const x = body.kind === 'url' ? await addUrl(id, body, req.headers?.host) : body.kind === 'html' ? await saveHtml(id, { title: body.title, html: body.html, dashId: typeof body.id === 'string' && body.id ? body.id : undefined, base: body.base, by: 'human', source: cleanSource(body.source) }) : null;
        if (!x) throw err(400, 'INVALID_KIND');
        return ok({ dashboard: dashSum(x) }, 201);
      }
      return false;
    }

    // 아티팩트 전체 (v19 B2, Artifacts 화면): 내가 볼 수 있는 것 전부 (모든 agent + agent 없는 것). projectId = agent id | null
    if (p === '/api/dashboards' && M === 'GET') {
      const roleOf = (x) => { try { return role(d, holder(d, x), as); } catch { return null; } };
      return ok({ dashboards: (d.dashboards || []).map((x) => [x, roleOf(x)]).filter(([, r]) => r).sort(([p], [q]) => byRecent(p, q)).map(([x, r]) => ({ ...dashSum(x), projectId: x.projectId || null, role: r })) });
    }
    // agent 없는 아티팩트 저장 (기본 비서 대화의 저장 버튼). 덮어쓰기 규칙은 agent 것과 같음 (saveHtml)
    if (p === '/api/dashboards' && M === 'POST') {
      const x = body.kind === 'url' ? await addUrl(null, body, req.headers?.host, null, as) : body.kind === 'html' ? await saveHtml(null, { title: body.title, html: body.html, dashId: typeof body.id === 'string' && body.id ? body.id : undefined, base: body.base, by: 'human', owner: as, source: cleanSource(body.source) }) : null;
      if (!x) throw err(400, 'INVALID_KIND');
      return ok({ dashboard: dashSum(x) }, 201);
    }
    const dm = p.match(/^\/api\/dashboards\/([^/]+)(\/raw|\/data|\/mcp)?$/);
    if (dm) {
      const { x, a } = getDash(d, dec(dm[1])), r = role(d, a, as);
      if (M === 'GET' && dm[2] === '/raw') {
        need(r, ['owner', 'member']);
        // 데이터 칸 도우미 Acora.data: 아티팩트 보기 화면(data=live, 주인)은 부모 창이 중계, 그 밖(기본 앱에서 보기·보드 칸)은 읽기 전용 사본 (깨진 data.json = 읽기·AI 도구와 같은 DATA_BROKEN). 데이터는 주인만
        // 커넥터 도우미 claude.use('mcp'): 보기 화면이고 그 agent의 엔진이 callTool을 가질 때만 mcp:true (없으면 use()가 null. 없는 엔진의 직접 요청은 아래 ENGINE_NO_MCP)
        const data = r !== 'owner' ? { rows: [] } : url.searchParams.get('data') === 'live' ? { live: true, ...(workspace?.toolEngine?.(d, a.id) ? { mcp: true } : {}) } : { rows: dataRead(x.id).rows };
        await view(x.id, as);
        return sendRaw(req, res, url, readHtml(x), data);
      }
      // 데이터 칸 (주인만, 같은 출처 JSON은 서버 공통 검사)
      if (dm[2] === '/data') {
        need(r, ['owner']);
        if (x.kind !== 'html') throw err(400, 'NOT_HTML');
        if (M === 'GET') return ok(dataRead(x.id));
        if (M === 'POST') return ok(await dataWrite(x.id, { op: body.op, row: body.row, rows: body.rows, id: body.id, key: body.key }));
        return false;
      }
      // 커넥터 부르기 (v15 3단계): 보기 화면이 페이지 대신 부름 (주인·사람만). 주인 · html · 선언 안 · 허용됨 → 엔진 callTool → {payload}
      //   오류 = not_declared · not_granted · server_not_connected · tool_error · timeout (reason = 엔진 오류 글) · ENGINE_NO_MCP (그 agent의 엔진에 callTool 없음)
      //   not_granted 둘 (12-07): 아직 허용 안 함 = 답에 needsGrant:true (화면이 이 값으로 허용 띠를 띄움) · 사용자의 금지 규칙·훅에 걸림 = needsGrant 없음 (workspace callTool denied)
      if (dm[2] === '/mcp') {
        if (M !== 'POST') return false;
        need(r, ['owner']); humanOnly(req);
        if (x.kind !== 'html') throw err(400, 'NOT_HTML');
        if (!workspace?.toolEngine?.(d, a.id)) throw err(400, 'ENGINE_NO_MCP');
        if (!(x.mcp?.servers || []).some((s) => s.server === body.server && s.tools.includes(body.tool))) throw err(403, 'not_declared');
        if (!mcpGranted(x)) { sendJson(res, 403, { ok: false, error: 'not_granted', needsGrant: true }); return true; }
        const out = await workspace.callTool(d, a.id ? a : null, { server: body.server, tool: body.tool, input: body.input });
        if (out.isError) throw Object.assign(err(MCP_STATUS[out.code] || 502, out.code), { reason: out.payload });
        return ok({ payload: out.payload });
      }
      if (dm[2]) return false;
      if (M === 'GET') {
        need(r, ['owner', 'member']);
        return ok({ dashboard: { ...x, ...dashSum(x), role: r, ...(x.mcp ? { mcpGranted: mcpGranted(x), mcpSig: mcpSig(x.mcp) } : {}) }, ...(x.kind === 'html' && url.searchParams.get('meta') !== '1' ? { html: readHtml(x) } : {}) });
      }
      need(r, ['owner']);
      if (M === 'PATCH') {
        // grantMcp:<띠가 본 선언의 판 mcpSig> = 그 선언을 허용 (사람만: AI가 스스로 허용하지 못하게). 그사이 선언이 바뀌었으면 409 MCP_CHANGED → 띠가 새 선언으로 다시 물음 (12-07)
        if (body.grantMcp !== undefined) { humanOnly(req); if (!x.mcp) throw err(403, 'not_declared'); }
        const { domain, result } = await mutateDomain((dd) => { const y = getDash(dd, x.id).x; if (typeof body.title === 'string') y.title = cleanTitle(body.title); if (body.grantMcp !== undefined) { if (!y.mcp || mcpSig(y.mcp) !== body.grantMcp) throw err(409, 'MCP_CHANGED'); y.mcpGrant = { sig: body.grantMcp, at: now() }; } y.updatedAt = now(); return y; });
        after(domain, result, false); // 제목만: 화면은 iframe을 다시 읽지 않음
        return ok({ dashboard: dashSum(result) });
      }
      if (M === 'DELETE') { await removeDash(x); return ok({}); }
    }
    return false;
  }

  // 아티팩트 지우기 (하나뿐인 함수: DELETE /api/dashboards/:id · agent 지우기 B3b가 같이 씀)
  // 패널 대화는 agent의 일반 대화라 남김 (아티팩트 표시만 떼어 냄). 사용자 대화 기록을 아티팩트와 함께 지우지 않음
  // 데이터 쓰기 중이면 끝난 뒤 지움. 폴더(data.json 포함)는 저장소가 기록이 없어진 것을 보고 폴더째 지움 (agent를 먼저 지웠으면 폴더는 agent 폴더와 함께 .deleted에)
  async function removeDash(x) {
    const { domain } = await dataLock(x.id, () => mutateDomain((dd) => {
      dd.dashboards = (dd.dashboards || []).filter((y) => y.id !== x.id);
      for (const c of dd.convs || []) if (c.dashboardId === x.id) delete c.dashboardId;
    }));
    locks.delete(x.id);
    after(domain, x, false);
  }

  // agent 도구용 (apptools.mjs): 자기 agent id로만 부름. id 없음(null) = 기본 비서 = agent 없는 아티팩트 (as = 그 대화의 주인)
  const tools = {
    dashList: async (id, as) => dashesOf(await loadDomainStore(), id, as).map(dashSum),
    dashSave: (id, a, { convId = null, as = null } = {}) => saveHtml(id, { title: a.title, html: a.html, dashId: a.id, base: a.base, note: a.note, by: a.by === 'workflow' ? 'workflow' : 'agent', convId, owner: as }), // by 'workflow' = Workflow 노드가 저장
    dashAddUrl: (id, a, { convId = null, as = null } = {}) => addUrl(id, a, undefined, convId, as),
    // 지금 아티팩트 읽기 (이 agent 것만): 앱 안 다른 기능(Workflow AI 단계 등)이 같은 원본을 이어 쓰게 — 복사본 파일을 따로 두지 않음
    dashRead: async (id, dashId, as) => {
      const x = (dashesOf(await loadDomainStore(), id, as)).find((y) => y.id === dashId);
      if (!x) throw new Error('이 agent의 아티팩트가 아님: ' + dashId);
      const html = readHtml(x);
      return { id: x.id, title: x.title, html, rev: artRev(html), file: htmlFile(x.id) };
    },
    // 데이터 칸 (이 agent 아티팩트만): AI 도구 artifact_data_* · Workflow 저장 단계 data-add
    dataRead: async (id, dashId, as) => { await mineDash(id, dashId, as); return dataRead(dashId); },
    dataWrite: async (id, dashId, a, as) => { await mineDash(id, dashId, as); return dataWrite(dashId, a); },
    dashDeclare: (id, dashId, mcp) => declare(id, dashId, mcp), // 커넥터 선언 (AI 도구 artifact_declare, 이 agent 아티팩트만)
  };
  async function mineDash(id, dashId, as) {
    const x = dashesOf(await loadDomainStore(), id, as).find((y) => y.id === dashId);
    if (!x) throw new Error('이 agent의 아티팩트가 아님: ' + dashId);
    if (x.kind !== 'html') throw new Error('웹 주소 아티팩트에는 데이터 칸이 없음');
    return x;
  }
  return { route, tools, removeDash, fileChanged, foldersChanged }; // removeDash = agent 지우기 (server.mjs B3b)
}
