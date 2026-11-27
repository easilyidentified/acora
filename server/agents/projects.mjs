// agent 페이지 · 대시보드 · 공유 (agent 레코드, 내부 이름은 project). 계약: docs/CONTRACT_project_dashboard_1121.md
// 권한은 여기서만 판단: 신원은 whoIs 한 곳(나중에 로그인 토큰으로 교체), 역할은 role 한 곳
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { artifactCsp } from '../../shared/blockcsp.mjs';
import { withData } from '../../shared/artifactData.mjs';

const MEM_MAX = 50 * 1024, FILE_MAX = 10 * 1024 * 1024, FILE_COUNT = 50, HTML_MAX = 2 * 1024 * 1024, INSTR_MAX = 8000, DATA_MAX = 5 * 1024 * 1024;
const VIEW_GAP = 10 * 60 * 1000;
// 자료 내려받기 Content-Type (없으면 application/octet-stream)
const FILE_TYPES = { '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.zip': 'application/zip', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };

// 내 PC·사내망·특수 주소 판정은 server/netguard.mjs 한 곳 (IPv4 대응 IPv6·CGNAT·fec0 등 포함). 기존 import 경로 유지용 재수출
import { privateHost } from '../netguard.mjs';
export { privateHost };
// 메모리·자료는 agent.folder와 무관하게 항상 이 경로
// 아티팩트 데이터 칸 읽기 (보드 블록 서빙도 씀): 없으면 빈 목록, 깨졌으면 오류 DATA_BROKEN (빈 것으로 보고 덮어쓰지 않게)
export const readDataFile = (dataDir, id) => {
  let t; try { t = fs.readFileSync(path.join(dataDir, 'dashboards', id, 'data.json'), 'utf8'); } catch { return { rows: [], updatedAt: null }; }
  let j; try { j = JSON.parse(t); } catch { j = null; }
  if (!j || typeof j !== 'object' || !Array.isArray(j.rows)) throw Object.assign(new Error('DATA_BROKEN'), { statusCode: 500 });
  return { rows: j.rows, updatedAt: j.updatedAt || null };
};
// 읽기 전용 사본용: 깨졌으면 빈 목록
export const readDataRows = (dataDir, id) => { try { return readDataFile(dataDir, id).rows; } catch { return []; } };
export const projPaths = (dataDir, id) => {
  const dir = path.join(dataDir, 'agent_work', id);
  return { dir, mem: path.join(dir, 'MEMORY.md'), ctx: path.join(dir, 'context') };
};
// 실행 프롬프트에 붙일 메모리 앞 2000자 + 자료 폴더 안내
export const projNote = (dataDir, id) => {
  const { mem, ctx } = projPaths(dataDir, id);
  let m = ''; try { m = fs.readFileSync(mem, 'utf8').trim().slice(0, 2000); } catch {}
  return (m ? `\nagent 메모리(앞 2000자, 전체는 memory_read):\n${m}` : '') + (fs.existsSync(ctx) ? `\nagent 자료 폴더(읽을 수 있음): ${ctx}` : '');
};
// 대시보드 = 보드에 블록으로도 넣을 수 있음 (블록규격 11절). 블록 도우미·선언은 선택 — 강요하지 않는 말투로
export const DASHBOARD_BLOCK_HINT = '저장한 아티팩트는 보드에 블록으로도 넣을 수 있다. 그때 앱이 Acora 블록 도우미를 문서 맨 앞에 넣어 준다(평소 화면에선 없음). 다른 칸과 값을 주고받는 게 의미 있으면(원하면) 받는 값은 `window.Acora && Acora.on("이름", fn)`, 내보내는 값은 `window.Acora && Acora.emit("이름", 값)`으로 쓰고, 문서 안에 `<script type="application/acora+json">{"inputs":[{"name":"setCustomer","title":"고객 선택","schema":{"type":"object","properties":{"id":{"type":"string"}}}}],"outputs":[]}</script>` 처럼 선언해 둔다. 의미 없으면 넣지 않아도 된다.';
// 아티팩트(대화 속 artifact 블록·저장)·자동화(Workflow만) 규칙은 apptools.mjs APP_TOOLS_PERSONA에 (기본 비서와 같이 씀)
export const PROJECT_PERSONA = `이 agent는 지침·메모리·자료·아티팩트를 갖고, Automation(자동화)와 보드도 이 agent에 속한다.
대화에서 부탁받은 표·차트·화면은 대화 답 안에 artifact 블록으로 보여 준다. 아티팩트 저장은 주인이 저장해 달라고 분명히 말할 때만 한다. 기존 아티팩트를 고칠 때는 같은 id로 덮어써 저장한다. 자기 지침·메모리는 이 agent 안에서만 고친다.
${DASHBOARD_BLOCK_HINT}`;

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

export function createProjects({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir, workspace }) {
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
  const makeId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const dashDir = (id) => path.join(dataDir, 'dashboards', id);
  // 아티팩트 = HTML 파일 하나, 저장마다 덮어씀 (버전 기록 없음, 11-22). 파일 이름 v1.html·기록의 versions(늘 1개, v=1)은 옛 이름 호환 (blocks.mjs 가져오기·GridBoard가 읽음)
  const htmlFile = (id) => path.join(dashDir(id), 'v1.html');
  const now = () => new Date().toISOString();

  // ---------- 신원·역할 ----------
  const whoIs = (req, url, body) => body?.as ?? url.searchParams.get('as') ?? '';
  const person = (d, as) => { if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const role = (d, a, as) => !a ? null : a.owner === as ? 'owner' : (a.shared?.members || []).includes(as) ? 'member' : null;
  const getProject = (d, id) => { const a = (d.agents || []).find((x) => x.id === id); if (!a) throw err(404, 'PROJECT_NOT_FOUND'); return a; };
  const need = (r, ok) => { if (!ok.includes(r)) throw err(403, ok.length === 1 ? 'NOT_OWNER' : 'NO_ACCESS'); return r; };
  const getDash = (d, id) => {
    const x = (d.dashboards || []).find((y) => y.id === id); if (!x) throw err(404, 'DASHBOARD_NOT_FOUND');
    return { x, a: getProject(d, x.projectId) };
  };

  // ---------- 요약 ----------
  const latest = (x) => (x.versions?.length ? 1 : null); // 호환: 저장본이 있으면 1
  const dashSum = (x) => ({ id: x.id, title: x.title, kind: x.kind, url: x.url || null, latest: latest(x), versionCount: x.versions?.length ? 1 : 0, savedAt: x.versions?.[0]?.at || null,
    updatedAt: x.updatedAt, views: x.views || 0, lastViewedAt: x.lastViewedAt || null });
  const dashesOf = (d, id) => (d.dashboards || []).filter((x) => x.projectId === id).sort((p, q) => q.updatedAt.localeCompare(p.updatedAt));
  const projUpdated = (d, a) => [a.updatedAt || a.createdAt || '', ...(d.convs || []).filter((c) => c.projectId === a.id).map((c) => c.updatedAt),
    ...dashesOf(d, a.id).map((x) => x.updatedAt)].sort().at(-1) || null;
  const cov = (a) => ({ coverV: a.coverV || null, cover: a.cover || null, coverY: a.coverY ?? 50 }); // 커버 (사진 버전 · 색 키 · 세로 위치)
  const projSum = (d, a, as) => ({ id: a.id, name: a.name, role: role(d, a, as), owner: a.owner, avatarV: a.avatarV || null, shared: a.shared || null, dashboardCount: dashesOf(d, a.id).length, updatedAt: projUpdated(d, a) });

  // ---------- 메모리·자료 ----------
  const memRead = (id) => {
    const { mem } = projPaths(dataDir, id);
    try { return { text: fs.readFileSync(mem, 'utf8'), updatedAt: fs.statSync(mem).mtime.toISOString() }; } catch { return { text: '', updatedAt: null }; }
  };
  const memWrite = (id, text, mode = 'replace') => {
    const t = mode === 'append' ? (memRead(id).text.replace(/\n*$/, '\n') + String(text)).replace(/^\n/, '') : String(text ?? '');
    if (Buffer.byteLength(t) > MEM_MAX) throw err(400, 'MEMORY_TOO_LARGE');
    const { dir, mem } = projPaths(dataDir, id); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(mem, t);
    return memRead(id);
  };
  const files = (id) => {
    const { ctx } = projPaths(dataDir, id);
    try { return fs.readdirSync(ctx).map((name) => { const s = fs.statSync(path.join(ctx, name)); return s.isFile() ? { name, size: s.size, at: s.mtime.toISOString() } : null; }).filter(Boolean); } catch { return []; }
  };
  const safeName = (n) => { const s = path.basename(String(n || '').replace(/\\/g, '/')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 120).replace(/[. ]+$/, ''); // 윈도우: 끝 점·공백은 사라지고 예약 이름은 장치
    if (!s || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) throw err(400, 'INVALID_NAME'); return s; };
  const dec = (s) => { try { return decodeURIComponent(s); } catch { throw err(400, 'INVALID_NAME'); } };

  // ---------- 대시보드 ----------
  // saved = 내용 저장(화면이 iframe을 다시 읽음). 제목 바꾸기 등은 false
  const notify = (d, a, x, saved = false) => {
    const m = a.shared?.members || [];
    sendSseTo((cl) => cl.as === a.owner || m.includes(cl.as), { type: 'DASHBOARD_UPDATED', projectId: a.id, dashboardId: x.id, saved: !!saved, v: saved ? 1 : null });
  };
  const cleanTitle = (t) => String(t || '').trim().slice(0, 80) || '대시보드';
  const checkUrl = (u, host) => { // host: 요청의 Host 헤더 (이 서버 자신의 주소도 거부)
    let x; try { x = new URL(String(u || '')); } catch { throw err(400, 'INVALID_URL'); }
    let self = null; try { self = host ? new URL(`http://${host}`).hostname : null; } catch {}
    if (!/^https?:$/.test(x.protocol) || privateHost(x.hostname) || (self && x.hostname === self)) throw err(400, 'INVALID_URL');
    return x.href;
  };
  // html 저장: dashId 없으면 새 아티팩트, 있으면 그 아티팩트를 덮어씀
  async function saveHtml(projectId, { title, html, dashId, note, by }) {
    html = String(html || ''); if (!html.trim()) throw err(400, 'INVALID_HTML');
    if (Buffer.byteLength(html) > HTML_MAX) throw err(400, 'HTML_TOO_LARGE');
    await ready;
    const { domain, result } = await mutateDomain((d) => {
      getProject(d, projectId);
      let x;
      if (dashId) { x = (d.dashboards || []).find((y) => y.id === dashId && y.projectId === projectId); if (!x) throw err(404, 'DASHBOARD_NOT_FOUND'); if (x.kind !== 'html') throw err(400, 'NOT_HTML'); }
      else { x = { id: makeId('DB'), projectId, title: cleanTitle(title), kind: 'html', versions: [], views: 0, lastViewedAt: null, createdAt: now(), updatedAt: now() }; (d.dashboards ||= []).push(x); }
      const at = now();
      fs.mkdirSync(dashDir(x.id), { recursive: true }); fs.writeFileSync(htmlFile(x.id), html);
      x.versions = [{ v: 1, at, note: String(note || '').slice(0, 200), by: ['agent', 'workflow'].includes(by) ? by : 'human' }];
      if (dashId && title) x.title = cleanTitle(title);
      x.updatedAt = at;
      return x;
    });
    after(domain, result, true);
    return result;
  }
  async function addUrl(projectId, { title, url }, host) {
    const href = checkUrl(url, host);
    const { domain, result } = await mutateDomain((d) => {
      getProject(d, projectId);
      const x = { id: makeId('DB'), projectId, title: cleanTitle(title), kind: 'url', url: href, versions: [], views: 0, lastViewedAt: null, createdAt: now(), updatedAt: now() };
      (d.dashboards ||= []).push(x); return x;
    });
    after(domain, result, false);
    return result;
  }
  const after = (d, x, saved) => {
    broadcastSse({ type: 'DOMAIN_MUTATED', version: d.version, originId: 'projects', mutation: 'DASHBOARDS_UPDATED', entity: { id: x.id } });
    const a = (d.agents || []).find((y) => y.id === x.projectId); if (a) notify(d, a, x, saved);
  };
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

  // ---------- 데이터 칸 (dashboards/<id>/data.json, 첫 쓰기 때 생김) ----------
  // 모양 {rows:[{_id, ...}], updatedAt} · 5MB까지 · 아티팩트를 지우면 폴더째 사라짐. 쓰기는 아티팩트마다 한 줄로 (lock)
  const dataFile = (id) => path.join(dashDir(id), 'data.json');
  const dataRead = (id) => readDataFile(dataDir, id);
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
      fs.mkdirSync(dashDir(dashId), { recursive: true });
      const f = dataFile(dashId);
      if (op === 'replace' && fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); // 전체 교체 전 직전 것 1벌
      fs.writeFileSync(f + '.tmp', text); fs.renameSync(f + '.tmp', f);
      const a = (d.agents || []).find((y) => y.id === x.projectId);
      if (a) sendSseTo((cl) => cl.as === a.owner, { type: 'DASHBOARD_DATA', dashboardId: dashId });
      return { updatedAt, count: next.length, ...out };
    });
  }

  // ---------- 한 번만: 옛 버전 기록 정리 (서버 시작 때) ----------
  // 여러 버전이 있던 html 아티팩트 → 마지막 버전 내용만 v1.html로 남기고 나머지 v<n>.html 삭제, 기록은 versions 1개(v=1)로
  // 다시 돌아도 같은 결과 (이미 정리된 것은 건너뜀). 파일이 없으면 남은 것 중 번호가 가장 큰 것, 하나도 없으면 versions = []
  async function migrateVersions() {
    const d0 = await loadDomainStore();
    const todo = (d0.dashboards || []).filter((x) => x.kind === 'html' && (!Array.isArray(x.versions) || x.versions.length > 1 || (x.versions.length === 1 && x.versions[0].v !== 1))); // [] = 정리 끝(파일 없음)
    if (!todo.length) return;
    const keep = new Map(); // id → 남긴 버전 기록(없으면 null)
    for (const x of todo) {
      const dir = dashDir(x.id);
      let nums = []; try { nums = fs.readdirSync(dir).map((f) => f.match(/^v(\d+)\.html$/)).filter(Boolean).map((m) => +m[1]).sort((a, b) => a - b); } catch { /* 폴더 없음 */ }
      const want = (x.versions || []).at(-1)?.v, n = nums.includes(want) ? want : nums.at(-1);
      if (n === undefined) { keep.set(x.id, null); console.error('[projects] 아티팩트 정리:', x.id, '파일 없음'); continue; }
      if (n !== 1) fs.writeFileSync(path.join(dir, 'v1.html'), fs.readFileSync(path.join(dir, `v${n}.html`))); // 먼저 v1.html을 쓰고 나서 지움 (중간에 멈춰도 다음에 이어 감)
      const removed = nums.filter((k) => k !== 1);
      for (const k of removed) fs.rmSync(path.join(dir, `v${k}.html`), { force: true });
      const last = (x.versions || []).find((y) => y.v === n) || (x.versions || []).at(-1) || {};
      keep.set(x.id, { v: 1, at: last.at || x.updatedAt || now(), note: String(last.note || '').slice(0, 200), by: last.by || 'human' });
      console.error('[projects] 아티팩트 정리:', x.id, `v${n} 남김`, removed.length ? `지움 ${removed.map((k) => 'v' + k).join(',')}` : '');
    }
    await mutateDomain((d) => { for (const x of d.dashboards || []) if (keep.has(x.id)) x.versions = keep.get(x.id) ? [keep.get(x.id)] : []; });
  }
  const ready = migrateVersions().catch((e) => console.error('[projects] 아티팩트 정리 실패', e?.message || e));

  // ---------- HTTP ----------
  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (!p.startsWith('/api/projects') && !p.startsWith('/api/dashboards')) return false;
    await ready;
    const body = ['POST', 'PUT', 'PATCH'].includes(M) ? await readJsonBody(req) : null;
    const d = await loadDomainStore();
    const as = person(d, whoIs(req, url, body));
    const ok = (x, s = 200) => { sendJson(res, s, { ok: true, ...x }); return true; };

    if (p === '/api/projects' && M === 'GET') {
      const ags = d.agents || [];
      return ok({ mine: ags.filter((a) => a.owner === as).map((a) => projSum(d, a, as)), shared: ags.filter((a) => role(d, a, as) === 'member').map((a) => projSum(d, a, as)) });
    }

    const pm = p.match(/^\/api\/projects\/([^/]+)(?:\/(instructions|memory|files|share|dashboards)(?:\/([^/]+))?)?$/);
    if (pm && pm[1] !== 'status') {
      const a = getProject(d, dec(pm[1])), r = role(d, a, as), sub = pm[2], id = a.id;
      const self = req.headers?.['x-agent-id']; // agent 도구가 보낸 요청: 자기 agent만 (읽기도: 다른 agent의 지침·메모리·자료를 못 봄. 대시보드 목록만 예외)
      if (self && self !== id && !(sub === 'dashboards' && M === 'GET')) throw err(403, 'NOT_SELF');
      if (!sub && M === 'GET') {
        need(r, ['owner', 'member']);
        const dashboards = dashesOf(d, id).map(dashSum);
        if (r === 'member') return ok({ project: { id, name: a.name, role: a.role || '', owner: a.owner, avatarV: a.avatarV || null, ...cov(a) }, dashboards, role: r });
        const convs = (d.convs || []).filter((c) => c.projectId === id && c.owner === as && !c.workflowId && c.surface !== 'bots') /* Bots 대화는 agent 페이지에 안 보임 (11-27) */.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
          .map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt, working: !!workspace?.convWorking?.(c.id) }));
        return ok({ project: { id, name: a.name, avatarV: a.avatarV || null, ...cov(a), role: a.role || '', instructions: a.instructions || '', schedule: a.schedule || null, shared: a.shared || null, folder: a.folder || '', permMode: a.permMode || null },
          convs, files: files(id), memory: memRead(id), dashboards, role: r });
      }
      if (sub === 'dashboards' && !pm[3] && M === 'GET') { need(r, ['owner', 'member']); sendJson(res, 200, dashesOf(d, id).map(dashSum)); return true; }
      need(r, ['owner']);
      if (sub === 'instructions' && M === 'PUT') {
        const text = String(body.text ?? ''); if (text.length > INSTR_MAX) throw err(400, 'INVALID_TEXT');
        const { domain, result } = await mutateDomain((dd) => { const x = getProject(dd, id); x.instructions = text; x.updatedAt = now(); return x; });
        broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'projects', mutation: 'AGENTS_UPDATED', entity: { id } });
        return ok({ instructions: result.instructions });
      }
      if (sub === 'memory' && M === 'GET') return ok(memRead(id));
      if (sub === 'memory' && M === 'PUT') return ok(memWrite(id, body.text));
      if (sub === 'files' && !pm[3] && M === 'GET') { sendJson(res, 200, files(id)); return true; }
      if (sub === 'files' && !pm[3] && M === 'POST') {
        const name = safeName(body.name), buf = Buffer.from(String(body.base64 || ''), 'base64');
        if (buf.length > FILE_MAX) throw err(400, 'FILE_TOO_LARGE');
        const { ctx } = projPaths(dataDir, id), list = files(id);
        if (list.length >= FILE_COUNT && !list.some((f) => f.name === name)) throw err(409, 'TOO_MANY_FILES');
        fs.mkdirSync(ctx, { recursive: true }); fs.writeFileSync(path.join(ctx, name), buf);
        return ok({ file: files(id).find((f) => f.name === name) }, 201);
      }
      if (sub === 'files' && pm[3] && M === 'DELETE') {
        const name = safeName(dec(pm[3])), f = path.join(projPaths(dataDir, id).ctx, name);
        if (!fs.existsSync(f)) throw err(404, 'FILE_NOT_FOUND');
        fs.rmSync(f); return ok({});
      }
      if (sub === 'files' && pm[3] && M === 'GET') { // 자료 내려받기 (주인만). 이름 검사 + 자료 폴더 밖 경로 거부
        const name = safeName(dec(pm[3])), ctx = path.resolve(projPaths(dataDir, id).ctx), f = path.resolve(ctx, name);
        if (!f.startsWith(ctx + path.sep)) throw err(400, 'INVALID_NAME');
        let st; try { st = fs.statSync(f); } catch { st = null; }
        if (!st?.isFile()) throw err(404, 'FILE_NOT_FOUND');
        const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
        res.writeHead(200, { 'Content-Type': FILE_TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size,
          'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`,
          'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
        fs.createReadStream(f).on('error', () => res.destroy()).pipe(res); return true;
      }
      if (sub === 'share' && M === 'PUT') {
        const ms = [...new Set(Array.isArray(body.members) ? body.members : [])];
        if (ms.some((h) => typeof h !== 'string' || h === a.owner || !(d.people || []).some((x) => x.handle === h))) throw err(400, 'INVALID_MEMBER');
        const { domain, result } = await mutateDomain((dd) => { const x = getProject(dd, id); if (ms.length) x.shared = { members: ms }; else delete x.shared; x.updatedAt = now(); return x; });
        broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'projects', mutation: 'AGENTS_UPDATED', entity: { id } });
        return ok({ shared: result.shared || null });
      }
      if (sub === 'dashboards' && !pm[3] && M === 'POST') {
        // html + id = 그 아티팩트를 덮어써 저장 (같은 agent 것만, saveHtml이 확인)
        const x = body.kind === 'url' ? await addUrl(id, body, req.headers?.host) : body.kind === 'html' ? await saveHtml(id, { title: body.title, html: body.html, dashId: typeof body.id === 'string' && body.id ? body.id : undefined, by: 'human' }) : null;
        if (!x) throw err(400, 'INVALID_KIND');
        return ok({ dashboard: dashSum(x) }, 201);
      }
      return false;
    }

    const dm = p.match(/^\/api\/dashboards\/([^/]+)(\/raw|\/conv|\/data)?$/);
    if (dm) {
      const { x, a } = getDash(d, dec(dm[1])), r = role(d, a, as);
      // 아티팩트 보기 화면의 AI 패널 = 이 아티팩트 전용 대화 (주인만, 없으면 만듦). 대화 목록에서는 숨김
      if (dm[2] === '/conv' && M === 'POST') {
        if (req.headers?.['x-agent-id']) throw err(403, 'NOT_SELF');
        need(r, ['owner']);
        if (x.kind !== 'html') throw err(400, 'NOT_HTML');
        if (!workspace?.dashConv) throw err(503, 'NO_WORKSPACE');
        return ok({ conv: await workspace.dashConv(as, a.id, x.id) });
      }
      if (M === 'GET' && dm[2] === '/raw') {
        need(r, ['owner', 'member']);
        let html = readHtml(x);
        const th = url.searchParams.get('theme');
        if (th === 'light' || th === 'dark') html = await themed(html, th);
        if (url.searchParams.get('pick') === '1') html = withPicker(html); // 메모 고르기 (앱이 넣음, 저장된 원본은 그대로)
        // 데이터 칸 도우미 Acora.data: 아티팩트 보기 화면(data=live, 주인)은 부모 창이 중계, 그 밖(기본 앱에서 보기·보드 칸)은 읽기 전용 사본. 데이터는 주인만
        html = withData(html, r !== 'owner' ? { rows: [] } : url.searchParams.get('data') === 'live' ? { live: true } : { rows: readDataRows(dataDir, x.id) });
        await view(x.id, as);
        const host = String(req.headers.host || ''); // 서버가 이미 127.0.0.1/localhost:포트만 받지만 CSP에 넣기 전에 한 번 더 형식 확인
        if (!/^(127\.0\.0\.1|localhost):\d{1,5}$/.test(host)) throw err(400, 'BAD_HOST');
        // 아티팩트 격리: 인터넷 끊김 + 앱 내장 라이브러리(/lib/)만 (shared/blockcsp.mjs artifactCsp, 채팅 속 iframe과 같은 규칙)
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': artifactCsp('http://' + host, { sandbox: true }), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
        res.end(html); return true;
      }
      // 데이터 칸 (주인만, 같은 출처 JSON은 서버 공통 검사)
      if (dm[2] === '/data') {
        need(r, ['owner']);
        if (x.kind !== 'html') throw err(400, 'NOT_HTML');
        if (M === 'GET') return ok(dataRead(x.id));
        if (M === 'POST') return ok(await dataWrite(x.id, { op: body.op, row: body.row, rows: body.rows, id: body.id, key: body.key }));
        return false;
      }
      if (dm[2]) return false;
      if (M === 'GET') {
        need(r, ['owner', 'member']);
        return ok({ dashboard: { ...x, ...dashSum(x) }, ...(x.kind === 'html' && url.searchParams.get('meta') !== '1' ? { html: readHtml(x) } : {}) });
      }
      need(r, ['owner']);
      if (M === 'PATCH') {
        const { domain, result } = await mutateDomain((dd) => { const y = getDash(dd, x.id).x; if (typeof body.title === 'string') y.title = cleanTitle(body.title); y.updatedAt = now(); return y; });
        after(domain, result, false); // 제목만: 화면은 iframe을 다시 읽지 않음
        return ok({ dashboard: dashSum(result) });
      }
      if (M === 'DELETE') {
        // 패널 대화는 agent의 일반 대화라 남김 (아티팩트 표시만 떼어 냄). 사용자 대화 기록을 아티팩트와 함께 지우지 않음
        const { domain } = await mutateDomain((dd) => {
          dd.dashboards = (dd.dashboards || []).filter((y) => y.id !== x.id);
          for (const c of dd.convs || []) if (c.dashboardId === x.id) delete c.dashboardId;
        });
        await dataLock(x.id, () => fs.rmSync(dashDir(x.id), { recursive: true, force: true })); // 데이터 쓰기 중이면 끝난 뒤 (data.json 포함 폴더째)
        locks.delete(x.id);
        after(domain, x, false);
        return ok({});
      }
    }
    return false;
  }

  // agent 도구용 (apptools.mjs): 자기 agent id로만 부름
  const tools = {
    memRead: (id) => memRead(id).text,
    memWrite: (id, text, mode) => memWrite(id, text, mode),
    dashList: async (id) => dashesOf(await loadDomainStore(), id).map(dashSum),
    dashSave: (id, a) => saveHtml(id, { title: a.title, html: a.html, dashId: a.id, note: a.note, by: a.by === 'workflow' ? 'workflow' : 'agent' }), // by 'workflow' = Workflow 노드가 저장
    dashAddUrl: (id, a) => addUrl(id, a),
    // 지금 아티팩트 읽기 (이 agent 것만): 앱 안 다른 기능(Workflow AI 단계 등)이 같은 원본을 이어 쓰게 — 복사본 파일을 따로 두지 않음
    dashRead: async (id, dashId) => {
      const x = (dashesOf(await loadDomainStore(), id)).find((y) => y.id === dashId);
      if (!x) throw new Error('이 agent의 아티팩트가 아님: ' + dashId);
      return { id: x.id, title: x.title, html: readHtml(x) };
    },
    // 데이터 칸 (이 agent 아티팩트만): AI 도구 artifact_data_* · Workflow 저장 단계 data-add
    dataRead: async (id, dashId) => { await mineDash(id, dashId); return dataRead(dashId); },
    dataWrite: async (id, dashId, a) => { await mineDash(id, dashId); return dataWrite(dashId, a); },
  };
  async function mineDash(id, dashId) {
    const x = dashesOf(await loadDomainStore(), id).find((y) => y.id === dashId);
    if (!x) throw new Error('이 agent의 아티팩트가 아님: ' + dashId);
    if (x.kind !== 'html') throw new Error('웹 주소 아티팩트에는 데이터 칸이 없음');
    return x;
  }
  return { route, tools, ready }; // ready = 시작 때 옛 버전 정리가 끝나면 풀림 (시험용)
}
