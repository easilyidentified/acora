// 연결 블록 v0 서버: 설치 블록 목록·본문(격리 헤더) · 연결도 저장 검사 · fetch 노드 대행 · 실행 기록 · '말로 연결하기'(AI 초안)
// 규격: ../블록규격_v0_2026-11-21.md. 검사·엔진 로직은 shared/flow.mjs (화면과 공용)
// 보드 소속 (docs/specs/batch-e-u-html.md): 보드(canvas)마다 agentId + owner. 보드엔 원래 주인이 없었음 → owner = 그 agent의 주인 (항상 같게 유지)
//   신원 as를 안 주면 기본 사용자 '@나' (없으면 첫 사람). agent 검사·기본 agent 규칙은 server/workflows.mjs와 같음 (400 INVALID_AGENT · 404 AGENT_NOT_FOUND · 403 NOT_AGENT_OWNER)
//   GET /api/canvases?agent=ID&as=H (둘 다 선택) · POST /api/canvases {name?, nodes?, mode?, as?, agentId?} (agentId 없으면 주인의 기본agent) · PUT /api/canvases/:id {as?, agentId} 옮기기 (403 NOT_OWNER)
//   createBlocks()가 돌려주는 것 (앱 도구 board_create·board_list와 HTTP가 같이 씀):
//     createCanvas({ name?, agentId?, owner?, nodes?, originId? }) → Promise<canvas>   owner = as (비우면 기본 사용자). 오류는 statusCode 붙은 Error
//     listCanvases({ owner?, agentId? } = {}) → Promise<canvas[]>   격자 보드만, 주인·agent로 거름
//     migrateCanvases() → Promise<{ moved, created, dropped, fixed }>   시작 때 + 보드 API마다 (여러 번 해도 같음, 고칠 것 없으면 안 씀)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateFlow, getPath, parsePath, NODE_TYPES, COND_OPS } from '../shared/flow.mjs';
import dns from 'node:dns';
import { safeGet, privateHost } from './netguard.mjs';
import { callModel } from './ai/llm.mjs';
import { blockCsp, allowOf, originOk, NET_MAX } from '../shared/blockcsp.mjs';
import { ownAgent, defaultAgent } from './workflows.mjs'; // Workflow와 보드가 같은 소속 규칙·같은 기본agent
import { readDataRows } from './agents/projects.mjs'; // 아티팩트에서 가져온 블록: 데이터 칸 읽기 전용 사본
import { withData } from '../shared/artifactData.mjs';
import { cleanNodes } from './agents/workspace.mjs'; // 보드 칸 정리 규칙 (12칸, 12열 격자, dash·block·widget만)
import { readZip, pickFiles, findEntry, classifyLicense, embeddedManifest, externalOrigins, htmlWarnings, cleanPorts, cleanRel, writePackage, extOf, MIME, PKG_MAX } from './blockimport.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SEED_DIR = path.join(ROOT, 'blocks', 'built');
const SAMPLE_FILE = path.join(ROOT, 'blocks', 'sample', 'founder_sample.json');
const SDK_FILE = path.join(ROOT, 'blocks', 'sdk', 'acora-sdk.js');
const REF = /^([a-z0-9][\w.-]{0,80})@(\d+\.\d+\.\d+)$/i;
const GH_SUB_MAX = 100 * 1024 * 1024, HTML_MAX = 5 * 1024 * 1024, ADAPTER_MAX = 64 * 1024, DRAFT_CODE_MAX = 40000;
const safeJs = (x) => String(x).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
// 격리 iframe(출처 없음)에서 localStorage를 만지면 오류 → 가져온 앱이 죽지 않게 메모리 대체 (창을 닫으면 사라짐)
const STORAGE_SHIM = `(function(){function m(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){var ks=Object.keys(d);return i<ks.length?ks[i]:null},get length(){return Object.keys(d).length}}}
['localStorage','sessionStorage'].forEach(function(n){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(x){}}})})();`;
// 시작 HTML에 블록 도우미(SDK) + 어댑터를 앱 코드보다 먼저 끼움 (파일은 그대로, 보낼 때만). 이미 SDK가 든 블록(시드)은 SDK를 다시 넣지 않음
export function injectHead(html, sdk, adapter) {
  let head = '';
  if (!html.includes('Acora 블록 SDK')) head += `<script>${STORAGE_SHIM}
${safeJs(sdk)}</script>`;
  if (adapter) head += `<script>/* acora-adapter.js */
${safeJs(adapter)}
</script>`;
  if (!head) return html;
  const m = html.match(/<head(\s[^>]*)?>/i) || html.match(/<html(\s[^>]*)?>/i) || html.match(/^\s*<!doctype[^>]*>/i);
  return m ? html.slice(0, m.index + m[0].length) + head + html.slice(m.index + m[0].length) : head + html;
}
const FETCH_MAX = 1024 * 1024, FETCH_MS = 8000, LOG_MAX = 50;

// AI 초안 검사: 연결도 검사 + 이번 단계는 예시 데이터(sample) fetch만 (블록 설명 등에 섞인 글이 외부로 값을 보내는 http 노드를 짜게 만들 수 없게)
export function checkDraft(j, mOf) {
  const v = j ? validateFlow(j, mOf) : { ok: false, reason: 'JSON이 아님' };
  if (v.ok && v.flow.nodes.some((n) => n.type === 'fetch' && n.config.mode !== 'sample')) return { ok: false, reason: 'AI 초안에는 http fetch 노드를 쓸 수 없음 (sample만)' };
  return v;
}

export function createBlocks({ loadDomainStore, mutateDomain, broadcastSse, dataDir }) {
  const dir = path.join(dataDir, 'blocks');
  const logFile = path.join(dataDir, 'block_runlog.json');
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });

  // 시드 블록 설치: 없는 버전은 복사. 시드로 설치한 것(.seed 표시)은 내용이 바뀌었으면 다시 복사 (같은 버전 수정 반영). 사람이 넣은 블록은 건드리지 않음
  const hash = (d) => crypto.createHash('sha256').update(fs.readFileSync(path.join(d, 'block.json'))).update(fs.readFileSync(path.join(d, 'index.html'))).digest('hex');
  try {
    for (const id of fs.existsSync(SEED_DIR) ? fs.readdirSync(SEED_DIR) : []) for (const v of fs.readdirSync(path.join(SEED_DIR, id))) {
      const src = path.join(SEED_DIR, id, v), dst = path.join(dir, id, v), mark = path.join(dst, '.seed');
      const fresh = !fs.existsSync(path.join(dst, 'index.html')), h = hash(src);
      if (fresh || (fs.existsSync(mark) && hash(dst) !== h)) {
        fs.mkdirSync(dst, { recursive: true });
        for (const f of ['block.json', 'index.html']) fs.copyFileSync(path.join(src, f), path.join(dst, f));
        fs.writeFileSync(mark, h);
      }
    }
  } catch (e) { console.error('[blocks] seed', e.message); }

  const manifest = (ref) => {
    const m = String(ref || '').match(REF); if (!m) return null;
    try { return JSON.parse(fs.readFileSync(path.join(dir, m[1], m[2], 'block.json'), 'utf8')); } catch { return null; }
  };
  const list = () => {
    const out = [];
    for (const id of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const d = path.join(dir, id); if (!fs.statSync(d).isDirectory()) continue;
      for (const v of fs.readdirSync(d)) { const m = manifest(`${id}@${v}`); if (m) out.push({ ref: `${id}@${v}`, ...m, editable: editable(m, `${id}@${v}`) }); }
    }
    return out.sort((a, b) => a.ref.localeCompare(b.ref));
  };
  const pkgDir = (ref) => { const m = String(ref || '').match(REF); return m ? path.join(dir, m[1], m[2]) : null; };
  // 가져온 블록만 사용자가 고침 (인터넷 허용·어댑터). 시드(.seed)와 손으로 넣은 블록은 그대로
  const editable = (m, ref) => !!m?.imported && !fs.existsSync(path.join(pkgDir(ref), '.seed'));
  const needEditable = (ref) => { const m = manifest(ref); if (!m) throw err(404, 'BLOCK_NOT_FOUND'); if (!editable(m, ref)) throw err(403, 'NOT_EDITABLE'); return m; };
  const saveManifest = (ref, m) => { const f = path.join(pkgDir(ref), 'block.json'), tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(m, null, 2)); fs.renameSync(tmp, f); };
  let sdkText = null;
  const sdk = () => (sdkText ??= fs.readFileSync(SDK_FILE, 'utf8'));

  // ---------- 블록 파일 보내기 (여러 파일 패키지) ----------
  // 시작 파일(entry, 기본 index.html)엔 SDK·어댑터를 끼워 보냄. CSP = 자기 폴더 파일 + 사용자가 허용한 https 주소만 (shared/blockcsp.mjs)
  async function serveFile(req, res, ref, rel) {
    const m = manifest(ref); if (!m) throw err(404, 'BLOCK_NOT_FOUND');
    const root = pkgDir(ref), entry = m.entry || 'index.html';
    if (rel === 'raw') rel = entry; // 옛 주소 (단일 파일 블록)
    if (!cleanRel(rel)) throw err(400, 'INVALID_PATH');
    const f = path.join(root, ...rel.split('/'));
    let real; try { real = fs.realpathSync(f); } catch { throw err(404, 'FILE_NOT_FOUND'); }
    if (!real.startsWith(fs.realpathSync(root) + path.sep) || !fs.statSync(real).isFile()) throw err(404, 'FILE_NOT_FOUND'); // 바로가기로 밖을 가리켜도 거부
    const [rid, rver] = ref.split('@'), host = req.headers.host || 'localhost', base = `http://${host}/api/blocks/${rid}/${rver}/`; // 주소의 id·버전 그대로 (block.json 값과 달라도 iframe csp 속성과 맞게)
    const headers = { 'Content-Type': MIME[extOf(rel)] || 'application/octet-stream', 'Content-Security-Policy': blockCsp({ base, allow: allowOf(m), sandbox: true }),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache', 'Referrer-Policy': 'same-origin', Vary: 'Origin, Referer' };
    // 격리 iframe은 출처가 'null' → 모듈 스크립트·fetch로 자기 파일을 읽으려면 CORS 허락 필요. 같은 블록 폴더에서 온 요청(Referer)만 허락 (다른 사이트·다른 블록은 못 읽음)
    if (req.headers.origin === 'null' && String(req.headers.referer || '').startsWith(base)) headers['Access-Control-Allow-Origin'] = 'null';
    let body = fs.readFileSync(real);
    if (rel === entry && /\.html?$/i.test(rel)) {
      let adapter = ''; if (m.adapter) { try { adapter = fs.readFileSync(path.join(root, 'acora-adapter.js'), 'utf8'); } catch { /* 없음 */ } }
      let h = body.toString('utf8');
      // 아티팩트에서 가져온 블록: Acora.data 읽기 전용 사본 (그 아티팩트가 남아 있을 때). 주소에 as가 있고 주인이 아니면 빈 목록
      // 먼저 끼우고 SDK를 그 앞에 넣음 → SDK가 만든 Acora에 data만 더해짐 (반대 순서면 SDK가 Acora를 새로 만들어 data가 사라짐)
      if (m.imported?.kind === 'dashboard' && m.imported.from) {
        const d = await loadDomainStore(), x = (d.dashboards || []).find((y) => y.id === m.imported.from), a = x && (d.agents || []).find((y) => y.id === x.projectId);
        const as = new URL(req.url, 'http://x').searchParams.get('as');
        h = withData(h, { rows: x && a && (!as || as === a.owner) ? readDataRows(dataDir, x.id) : [] });
      }
      body = Buffer.from(injectHead(h, sdk(), adapter));
    }
    res.writeHead(200, headers); res.end(body);
  }

  // ---------- 가져오기 ----------
  const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const newId = (name) => { const b = `user.${slug(name) || 'b' + Date.now().toString(36)}`; let id = b; for (let i = 2; fs.existsSync(path.join(dir, id)); i++) id = `${b}-${i}`; return id; };
  const ghFail = (e) => { throw e.message === 'FETCH_TOO_LARGE' ? err(413, 'PACKAGE_TOO_LARGE') : e; };
  async function fetchGithub(b) {
    let u; try { u = new URL(String(b.url || '').trim()); } catch { throw err(400, 'INVALID_GITHUB_URL'); }
    if (u.protocol !== 'https:' || !/^(www\.)?github\.com$/i.test(u.hostname)) throw err(400, 'INVALID_GITHUB_URL');
    const segs = u.pathname.split('/').filter(Boolean);
    const owner = segs[0], repo = String(segs[1] || '').replace(/\.git$/, '');
    let ref = b.ref || (segs[2] === 'tree' ? segs[3] : '') || '', sub = b.path ?? (segs[2] === 'tree' ? segs.slice(4).join('/') : '');
    sub = String(sub || '').replace(/^\/+|\/+$/g, '');
    if (!/^[\w.-]{1,100}$/.test(owner || '') || !/^[\w.-]{1,100}$/.test(repo) || (ref && (!/^[\w./-]{1,100}$/.test(ref) || ref.includes('..'))) || (sub && !cleanRel(sub))) throw err(400, 'INVALID_GITHUB_URL');
    const zipUrl = `https://codeload.github.com/${owner}/${repo}/zip/${ref || 'HEAD'}`;
    // 하위 폴더만 가져올 때는 저장소 전체 zip이 클 수 있음 → 내려받기 100MB까지(넘으면 받는 중 끊음), 풀어서 쓰는 하위 폴더는 20MB 상한 그대로
    const r = await safeGet(zipUrl, { timeoutMs: 90000, maxBytes: sub ? GH_SUB_MAX : PKG_MAX }).catch(ghFail);
    if (r.status === 404) throw err(404, 'GITHUB_NOT_FOUND');
    if (r.status !== 200) throw err(502, `UPSTREAM_${r.status}`);
    const entries = readZip(r.body, sub ? { totalMax: 4 * 1024 * 1024 * 1024 } : {});
    const root = (entries[0]?.name.split('/')[0] || '') + '/';
    const pick = pickFiles(entries, { root, sub });
    if (sub && !pick.files.some((f) => f.rel !== 'LICENSE.txt')) throw err(404, 'GITHUB_PATH_NOT_FOUND');
    const lic = pick.license ? classifyLicense(pick.license.text) : null;
    return { pick, lic, from: `https://github.com/${owner}/${repo}${ref || sub ? `/tree/${ref || 'HEAD'}${sub ? '/' + sub : ''}` : ''}`, name: b.name || (sub ? sub.split('/').pop() : repo),
      source: { name: `${owner}/${repo}`, url: `https://github.com/${owner}/${repo}`, license: lic?.spdx || '확인 안 됨', ...(pick.license ? { file: pick.license.file } : {}), ...(ref ? { ref } : {}), ...(sub ? { path: sub } : {}) } };
  }
  const canSee = (d, projectId, as) => { const a = (d.agents || []).find((x) => x.id === projectId); return a && (a.owner === as || (a.shared?.members || []).includes(as)) ? a : null; };

  async function importBlock(b) {
    const kind = b.kind, warnings = [];
    let files, name = String(b.name || '').trim(), sources = [], license = '', imported = { kind, at: new Date().toISOString() }, author = 'user', skippedN = 0;
    if (kind === 'html') {
      const html = String(b.html || ''); if (!html.trim()) throw err(400, 'INVALID_HTML');
      if (Buffer.byteLength(html) > HTML_MAX) throw err(413, 'HTML_TOO_LARGE');
      files = [{ rel: 'index.html', data: Buffer.from(html) }];
    } else if (kind === 'zip') {
      const buf = Buffer.from(String(b.data || ''), 'base64'); if (!buf.length) throw err(400, 'INVALID_ZIP');
      if (buf.length > PKG_MAX) throw err(413, 'PACKAGE_TOO_LARGE');
      const entries = readZip(buf), tops = new Set(entries.map((e) => e.name.split('/')[0]));
      const root = tops.size === 1 && entries.every((e) => e.name.includes('/')) ? [...tops][0] + '/' : ''; // 폴더째 압축했으면 그 폴더를 뗌
      const pick = pickFiles(entries, { root });
      files = pick.files; skippedN = pick.skipped.length;
      if (pick.license) { const l = classifyLicense(pick.license.text); license = l.spdx; if (l.kind === 'copyleft') warnings.push(`카피레프트 라이선스(${l.spdx})예요. 공유·배포하면 같은 라이선스로 소스를 공개해야 할 수 있어요`); }
      imported.from = String(b.fileName || '').slice(0, 120) || undefined;
    } else if (kind === 'github') {
      const g = await fetchGithub(b);
      files = g.pick.files; skippedN = g.pick.skipped.length; name = name || g.name; sources = [g.source]; license = g.lic?.spdx || ''; imported.from = g.from; author = g.source.name;
      if (!g.lic) warnings.push('라이선스 파일을 찾지 못했어요. 저작권자 허락 없이 공유·배포하면 안 될 수 있어요 (가져오기는 했어요)');
      else if (g.lic.kind === 'copyleft') warnings.push(`카피레프트 라이선스(${g.lic.spdx})예요. 블록을 공유·배포하면 같은 라이선스로 소스를 공개해야 할 수 있어요`);
      else if (g.lic.kind === 'unknown') warnings.push('라이선스 종류를 알아보지 못했어요. LICENSE 파일을 직접 확인하세요');
    } else if (kind === 'dashboard') {
      const d = await loadDomainStore(), x = (d.dashboards || []).find((y) => y.id === b.dashboardId);
      if (!x) throw err(404, 'DASHBOARD_NOT_FOUND');
      const a = canSee(d, x.projectId, String(b.as || '')); if (!a) throw err(403, 'NO_ACCESS');
      if (x.kind !== 'html') throw err(400, 'NOT_HTML');
      const v = b.v ? +b.v : x.versions.at(-1)?.v;
      let html; try { html = fs.readFileSync(path.join(dataDir, 'dashboards', x.id, `v${v}.html`)); } catch { throw err(404, 'VERSION_NOT_FOUND'); }
      files = [{ rel: 'index.html', data: html }]; name = name || x.title; author = a.name; imported = { ...imported, from: x.id, v, project: a.id };
    } else throw err(400, 'INVALID_KIND');

    const entry = findEntry(files);
    if (!entry) {
      const needsBuild = kind !== 'html' && kind !== 'dashboard';
      throw err(422, needsBuild && !files.some((f) => /\.html?$/i.test(f.rel)) ? 'NEEDS_BUILD' : 'NO_ENTRY');
    }
    const html = files.find((f) => f.rel === entry).data.toString('utf8');
    const em = embeddedManifest(html) || {};
    warnings.push(...htmlWarnings(html));
    if (skippedN) warnings.push(`정적 파일이 아닌 ${skippedN}개(서버 코드·설정 등)는 뺐어요`);
    const ext = externalOrigins(html);
    const m = { id: newId(name || em.name || kind), name: String(name || em.name || '가져온 블록').slice(0, 60), version: '1.0.0', description: String(em.description || '').slice(0, 300), author, license, sources,
      ...(entry !== 'index.html' ? { entry } : {}), inputs: cleanPorts(em.inputs, 'inputs'), outputs: cleanPorts(em.outputs, 'outputs'),
      ...(em.size && +em.size.w && +em.size.h ? { size: { w: Math.min(12, Math.max(2, +em.size.w | 0)), h: Math.min(12, Math.max(2, +em.size.h | 0)) } } : {}),
      network: { allow: [] }, imported };
    writePackage(dir, m, files);
    return { block: { ref: `${m.id}@${m.version}`, ...m, editable: true }, warnings, externalOrigins: ext, files: files.length };
  }

  // ---------- 인터넷 허용 (블록마다, 사용자 선택) ----------
  const lookupAll = (h) => new Promise((ok) => dns.lookup(h, { all: true }, (e, l) => ok(e ? null : l)));
  async function checkAllow(list) {
    if (!Array.isArray(list) || list.length > NET_MAX) throw Object.assign(err(400, 'INVALID_ALLOW'), { reason: `주소는 ${NET_MAX}개까지` });
    const out = [];
    for (const raw of list) {
      const o = String(raw || '').trim().replace(/\/+$/, '').toLowerCase();
      if (!originOk(o)) throw Object.assign(err(400, 'INVALID_ALLOW'), { reason: `https://주소 형식만 (경로 없이): ${String(raw).slice(0, 80)}` });
      let h; try { h = new URL(o).hostname; } catch { throw Object.assign(err(400, 'INVALID_ALLOW'), { reason: `주소 형식 오류 (포트 범위 등): ${o.slice(0, 80)}` }); }
      if (privateHost(h)) throw Object.assign(err(400, 'PRIVATE_HOST'), { reason: `내 PC·사내망 주소는 허용할 수 없어요: ${h}` });
      const addrs = await lookupAll(h);
      if (!addrs?.length) throw Object.assign(err(400, 'DNS_FAILED'), { reason: `주소를 찾지 못했어요 (확인할 수 없는 이름은 허용 안 함): ${h}` });
      if (addrs.some((a) => privateHost(a.address))) throw Object.assign(err(400, 'PRIVATE_HOST'), { reason: `사내망 주소로 풀리는 이름이에요: ${h}` });
      if (!out.includes(o)) out.push(o);
    }
    return out;
  }

  // ---------- 어댑터 (가져온 앱 파일은 그대로, acora-adapter.js + 선언만) ----------
  function saveAdapter(ref, b) {
    const m = needEditable(ref), script = String(b.script ?? '');
    if (Buffer.byteLength(script) > ADAPTER_MAX) throw err(413, 'ADAPTER_TOO_LARGE');
    const inputs = cleanPorts(b.inputs, 'inputs'), outputs = cleanPorts(b.outputs, 'outputs'), f = path.join(pkgDir(ref), 'acora-adapter.js');
    if (script.trim()) { fs.writeFileSync(f, script); m.adapter = 'acora-adapter.js'; } else { fs.rmSync(f, { force: true }); delete m.adapter; }
    Object.assign(m, { inputs, outputs, adapterAt: new Date().toISOString() }); saveManifest(ref, m); // adapterAt: 화면이 칸을 다시 읽는 표시
    return { ref, ...m, editable: true };
  }
  const ADAPTER_SYS = `너는 협업툴 Acora 보드의 '어댑터'를 쓰는 도우미다. 가져온 웹앱의 코드는 고치지 않고, 앱 앞에 끼워 넣을 작은 JS(어댑터)와 입력·출력 선언을 쓴다.
실행 순서: 앱 HTML <head> 맨 앞에서 Acora 도우미 → 어댑터 → 앱 코드. 어댑터가 실행될 때는 앱의 변수·DOM이 아직 없다 → 앱 것은 입력 핸들러 안에서 찾거나 window 'load' 뒤에 찾는다. 입력은 항상 load 뒤에 온다.
- Acora.on('입력이름', function (값) { ... })  보드에서 값이 들어옴
- Acora.emit('출력이름', 값)  다른 칸으로 값 보내기 (선언한 출력만 전달됨)
- 앱의 일반 <script> 맨 위 const·let·function 이름은 다른 스크립트에서 이름으로 바로 쓸 수 있다 (window.이름은 아닐 수 있음). type="module" 안의 것은 못 쓴다 → DOM 조작·이벤트로 연결
- 인터넷 요청·eval·앱 파일 수정 금지. 블록 칸 크기에 맞게 보이도록 필요하면 크기를 맞춘다
출력: JSON 하나만 {"inputs":[{"name","title","schema"}],"outputs":[{"name","title","schema"}],"script":"<어댑터 JS>"}. 설명·마크다운 금지. schema는 JSON Schema 부분집합(type, properties, required, items, enum). 이름은 영문으로 시작, 영문·숫자·_·-`;
  function appCode(ref) {
    const m = manifest(ref), root = pkgDir(ref), entry = m.entry || 'index.html';
    const html = fs.readFileSync(path.join(root, ...entry.split('/')), 'utf8');
    let out = `--- ${entry} ---\n${html.slice(0, 20000)}`;
    const base = path.posix.dirname(entry);
    for (const s of html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) {
      if (out.length >= DRAFT_CODE_MAX) break;
      if (/^(https?:)?\/\//i.test(s[1])) { out += `\n--- (인터넷에서 불러옴: ${s[1]}) ---`; continue; }
      const rel = cleanRel(path.posix.normalize(path.posix.join(base === '.' ? '' : base, s[1].split(/[?#]/)[0])));
      if (!rel) continue;
      try { out += `\n--- ${rel} ---\n${fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8').slice(0, DRAFT_CODE_MAX - out.length)}`; } catch { /* 없음 */ }
    }
    return out.slice(0, DRAFT_CODE_MAX);
  }
  async function draftAdapter(ref, sentence) {
    needEditable(ref);
    let prompt = `사용자 문장: ${sentence}\n\n앱 코드 (앞부분, 상한 ${DRAFT_CODE_MAX}자):\n${appCode(ref)}\n\nJSON만 출력.`, reason = '', calls = 0, raw = '';
    for (let i = 0; i < 2; i++) {
      calls++;
      const r = await callModel({ model: 'sonnet', system: ADAPTER_SYS, prompt, timeoutMs: 240000 });
      if (!r.ok) { reason = `AI 호출 실패: ${String(r.error || '').slice(0, 200)}`; continue; }
      raw = String(r.output || '').slice(0, 6000);
      const j = parseJson(r.output);
      try {
        if (!j || typeof j.script !== 'string' || !j.script.trim()) throw Object.assign(new Error('script 없음'), { reason: 'script(JS 글) 칸이 비었음' });
        if (Buffer.byteLength(j.script) > ADAPTER_MAX) throw Object.assign(new Error('big'), { reason: 'script가 64KB를 넘음' });
        return { ok: true, inputs: cleanPorts(j.inputs, 'inputs'), outputs: cleanPorts(j.outputs, 'outputs'), script: j.script, calls };
      } catch (e) { reason = e.reason || e.message; }
      prompt += `\n\n직전 답이 검사에서 떨어짐: ${reason}\n고쳐서 JSON만 다시 출력.`;
    }
    return { ok: false, reason, calls, raw };
  }

  let sample = null;
  const getSample = () => (sample ||= JSON.parse(fs.readFileSync(SAMPLE_FILE, 'utf8')));

  // 보드의 칸 id → block.json
  const manifestOfCanvas = (c) => { const tiles = new Map((c.nodes || []).filter((n) => n.kind === 'block').map((n) => [n.id, n.data.block])); const cache = {}; return (tile) => (tiles.has(tile) ? (cache[tile] ??= manifest(tiles.get(tile))) : null); };
  const gridCanvas = (d, id) => { const c = (d.canvases || []).find((x) => x.id === id); if (!c) throw err(404, 'CANVAS_NOT_FOUND'); if (c.mode !== 'grid') throw err(400, 'NOT_GRID'); return c; };

  // fetch 노드 대행: sample = 예시 JSON에서 경로로 고름, http = 공개 주소 GET (내 PC·사내망 거부, 넘겨주기마다 확인, 시간·크기 상한)
  async function doFetch(b) {
    let v;
    if (b.mode === 'sample') {
      if (!parsePath(b.path)) throw err(400, 'INVALID_PATH');
      v = getPath(getSample(), b.path);
      if (v === undefined) throw err(404, 'PATH_NOT_FOUND');
    } else if (b.mode === 'http') { // 내 PC·사내망 거부: 실제 접속 주소까지 확인, 넘겨주기마다 다시 (server/netguard.mjs)
      const r = await safeGet(b.url, { timeoutMs: FETCH_MS, maxBytes: FETCH_MAX, headers: { accept: 'application/json, text/plain;q=0.8, */*;q=0.5' } });
      if (r.status < 200 || r.status >= 300) throw err(502, `UPSTREAM_${r.status}`);
      const text = r.body.toString('utf8');
      try { v = JSON.parse(text); } catch { v = text; }
    } else throw err(400, 'INVALID_MODE');
    if (b.pick !== undefined) { if (!parsePath(b.pick)) throw err(400, 'INVALID_PICK'); v = getPath(v, b.pick); }
    if (Buffer.byteLength(JSON.stringify(v ?? null)) > FETCH_MAX) throw err(413, 'FETCH_TOO_LARGE');
    return v ?? null;
  }

  // 실행 기록: 보드마다 최근 50건 (파일 하나)
  const readLogs = () => { try { return JSON.parse(fs.readFileSync(logFile, 'utf8')); } catch { return {}; } };
  const appendLog = (cid, entries, live) => {
    const all = readLogs(), clean = entries.slice(0, LOG_MAX).map((e) => ({ at: String(e.at || new Date().toISOString()).slice(0, 30), level: ['info', 'warn', 'error'].includes(e.level) ? e.level : 'info',
      node: String(e.node || '').slice(0, 60), msg: String(e.msg || '').slice(0, 300) }));
    all[cid] = [...(all[cid] || []), ...clean].slice(-LOG_MAX);
    for (const k of Object.keys(all)) if (!live.has(k)) delete all[k]; // 지운 보드의 기록은 정리
    const tmp = `${logFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all)); fs.renameSync(tmp, logFile); // 쓰다 끊겨도 파일이 깨지지 않게
    return all[cid];
  };

  // ---------- '말로 연결하기' ----------
  // 예시 데이터 모양: 배열은 앞 2개, id 같은 키가 많은 객체는 첫 키만 (나머지 키 목록은 따로 적음)
  const trim = (v) => {
    if (Array.isArray(v)) return v.slice(0, 2).map(trim);
    if (v && typeof v === 'object') {
      const ks = Object.keys(v);
      if (ks.length > 3 && ks.every((k) => /^[A-Z]+\d+$/.test(k))) return { [ks[0]]: trim(v[ks[0]]), [`(나머지 키 ${ks.length - 1}개: ${ks.slice(1).join(', ')})`]: '…같은 모양' };
      return Object.fromEntries(ks.map((k) => [k, trim(v[k])]));
    }
    return v;
  };
  const DRAFT_SYS = `너는 협업툴 Acora 보드의 '연결도(flow)'를 짜는 도우미다. 사용자 문장과 보드의 블록 목록을 보고 연결도 JSON 하나만 출력한다. 설명·마크다운 금지.
형식: {"nodes":[...],"edges":[...]}
노드 종류 (type):
- block: {"id","type":"block","tile":"<칸 id>"} 입력·출력 칸은 블록 목록 그대로
- map: {"id","type":"map","config":{"map":{"<칸>":"<식>",...}}} 입력 "in", 출력 "out"
- fetch: {"id","type":"fetch","config":{"mode":"sample","path":"<경로>"}} 입력 "run", 출력 "result". sample = 예시 데이터에서 경로로 값을 고름. path 안에 {{...}} 틀을 쓸 수 있음. (mode "http" 는 사람만 편집 화면에서 넣음. 너는 절대 쓰지 않는다)
  들어오는 화살표가 없는 fetch 노드는 보드를 열 때 1회 실행됨 (첫 데이터 채우기용)
- condition: {"id","type":"condition","config":{"left":"<식>","op":"${COND_OPS.join('|')}","right":<식>}} 입력 "in", 출력 "true"/"false"
화살표: {"from":["<노드id>","<출력>"],"to":["<노드id>","<입력>"],"map":{...선택}}  map이 있으면 받는 쪽에 그 객체를 보냄
경로 문법: $ 다음에 .이름 · [숫자] · ['이름'] 만 (와일드카드·필터·함수 없음). 예: "$.list[0].name", "$.users.{{$.id}}" (틀로 키를 끼움)
식 문법 (임의 코드 금지): "$" = 지금 신호 전체, "$.a.b[0]" = 지금 신호 안 경로, "{{노드id.칸}}" = 그 노드의 마지막 출력 값, "{{$.a}}" = 지금 신호 값, 글자에 섞으면 글자 틀, 그 밖의 값은 상수
규칙: 받는 블록 입력의 스키마(required 칸·형식)를 반드시 채운다. 순환 연결 금지. 노드 id는 영문·숫자·_·- 만.`;
  function draftPrompt(c, sentence, mOf) {
    const tiles = (c.nodes || []).filter((n) => n.kind === 'block').map((n) => { const m = mOf(n.id); return m && { tile: n.id, block: n.data.block, name: m.name, description: m.description,
      inputs: (m.inputs || []).map((p) => ({ name: p.name, title: p.title, schema: p.schema })), outputs: (m.outputs || []).map((p) => ({ name: p.name, title: p.title, schema: p.schema })) }; }).filter(Boolean);
    return `사용자 문장: ${sentence}

보드의 블록 (tile = 칸 id):
${JSON.stringify(tiles, null, 1)}

예시 데이터 (fetch sample 모드로 읽음, 모양만 일부):
${JSON.stringify(trim(getSample()), null, 1)}

노드 종류: ${NODE_TYPES.join(', ')}. 고객 목록 같은 블록이 처음에 행이 필요하면 들어오는 화살표 없는 fetch 노드로 채운다.
연결도 JSON만 출력.`;
  }
  const parseJson = (s) => { const t = String(s || ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; } };
  async function draft(c, sentence) {
    const mOf = manifestOfCanvas(c);
    let prompt = draftPrompt(c, sentence, mOf), reason = '', calls = 0, raw = '';
    for (let i = 0; i < 2; i++) { // 형식·검사 실패면 이유를 붙여 1번 더
      calls++;
      const r = await callModel({ model: 'sonnet', system: DRAFT_SYS, prompt, timeoutMs: 180000 });
      if (!r.ok) { reason = `AI 호출 실패: ${String(r.error || '').slice(0, 200)}`; continue; }
      raw = String(r.output || '').slice(0, 3000);
      let j = parseJson(r.output); if (j?.flow) j = j.flow;
      const v = checkDraft(j, mOf);
      if (v.ok) return { ok: true, flow: v.flow, calls };
      reason = v.reason;
      prompt += `\n\n직전 답이 검사에서 떨어짐: ${reason}\n고쳐서 연결도 JSON만 다시 출력.`;
    }
    return { ok: false, reason, calls, raw };
  }

  // ---------- 보드 소속 (agent) ----------
  const BOARD_BODY_MAX = 2 * 1024 * 1024; // 보드 PUT 본문 상한 = workspace.mjs와 같게 (server.mjs가 한 번 읽어 둔 본문을 workspace가 이어서 씀)
  const isGrid = (c) => !!c && typeof c === 'object' && c.mode === 'grid'; // 옛 자유 캔버스(mode 없음)는 건드리지 않음 (workspace.mjs visible)
  const isPerson = (d, h) => typeof h === 'string' && (d.people || []).some((x) => x?.handle === h);
  const primary = (d) => (isPerson(d, '@나') ? '@나' : (d.people || []).find((x) => typeof x?.handle === 'string')?.handle) || null; // 1인 사용: 기본 사용자
  const who = (d, as) => { if (as == null || as === '') { const p = primary(d); if (!p) throw err(400, 'INVALID_AS'); return p; } if (!isPerson(d, as)) throw err(400, 'INVALID_AS'); return as; };
  const agentOf = (d, id) => (d.agents || []).find((a) => a && a.id === id);
  // 이전: 소속 없는(또는 agent가 사라진·남의 agent인) 격자 보드 → 주인의 기본agent. 주인 = 보드의 owner, 없으면 agentId가 가리키는 agent의 주인, 그것도 없으면 기본 사용자(@나)
  // 깨진 항목: 객체가 아닌 것·id 없는 격자 보드는 뺌(로그), 칸 목록이 배열이 아니면 빈 목록. 옛 자유 캔버스는 그대로 둠 (데이터 보존)
  const badCanvas = (c) => !c || typeof c !== 'object' || Array.isArray(c) || (c.mode === 'grid' && typeof c.id !== 'string');
  const needsFix = (d, c) => isGrid(c) && (!Array.isArray(c.nodes) || (!!primary(d) && (!isPerson(d, c.owner) || agentOf(d, c.agentId)?.owner !== c.owner)));
  const NONE = () => ({ moved: [], created: [], dropped: [], fixed: [] });
  let canvasFix = null;
  const migrateCanvases = () => (canvasFix ||= fixCanvases().catch((e) => { console.error('[blocks] 보드 이전 실패 (다음에 다시 시도)', e?.message || e); return NONE(); }).finally(() => { canvasFix = null; }));
  async function fixCanvases() {
    const d = await loadDomainStore(), list0 = d.canvases;
    if (list0 === undefined || (Array.isArray(list0) && !list0.some((c) => badCanvas(c) || needsFix(d, c)))) return NONE();
    const { domain, result } = await mutateDomain((dd) => {
      const r = NONE();
      if (!Array.isArray(dd.canvases)) { r.dropped.push(String(JSON.stringify(dd.canvases)).slice(0, 120)); dd.canvases = []; }
      dd.canvases = dd.canvases.filter((c) => { if (badCanvas(c)) { r.dropped.push(String(JSON.stringify(c)).slice(0, 120)); return false; } return true; });
      for (const c of dd.canvases) {
        if (!needsFix(dd, c)) continue;
        if (!Array.isArray(c.nodes)) { c.nodes = []; r.fixed.push(c.id); }
        if (!primary(dd)) continue;
        if (!isPerson(dd, c.owner)) { const a = agentOf(dd, c.agentId); c.owner = a && isPerson(dd, a.owner) ? a.owner : primary(dd); }
        if (agentOf(dd, c.agentId)?.owner === c.owner) continue;
        const g = defaultAgent(dd, c.owner); if (g.created) r.created.push({ id: g.agent.id, name: g.agent.name, owner: c.owner });
        r.moved.push({ id: c.id, name: c.name, owner: c.owner, from: c.agentId || null, agentId: g.agent.id, agentName: g.agent.name });
        c.agentId = g.agent.id;
      }
      return r;
    });
    for (const x of result.dropped) console.log(`[blocks] 보드 이전: 깨진 보드 항목 뺌 ${x}`);
    for (const id of result.fixed) console.log(`[blocks] 보드 이전: 보드 ${id} 칸 목록 정리`);
    for (const a of result.created) console.log(`[blocks] 보드 이전: 기본 agent 만듦 ${a.name} (${a.id}, 주인 ${a.owner})`);
    for (const m of result.moved) console.log(`[blocks] 보드 이전: 보드 ${m.name} (${m.id}) → agent ${m.agentName} (${m.agentId})${m.from ? `, 전 소속 ${m.from}` : ''}`);
    if (result.created.length) broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'blocks', mutation: 'AGENTS_UPDATED', entity: { ids: result.created.map((a) => a.id) } });
    broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'blocks', mutation: 'CANVAS_UPDATED', entity: { ids: result.moved.map((m) => m.id) } });
    return result;
  }

  async function listCanvases({ owner = null, agentId = null } = {}) {
    await migrateCanvases();
    const d = await loadDomainStore();
    return (Array.isArray(d.canvases) ? d.canvases : []).filter((c) => isGrid(c) && (!owner || c.owner === owner) && (!agentId || c.agentId === agentId));
  }
  async function createCanvas({ name, agentId = null, owner = null, nodes, originId } = {}) {
    await migrateCanvases();
    let made = null;
    const { domain, result } = await mutateDomain((dd) => {
      const as = who(dd, owner);
      let aid;
      if (agentId != null) aid = ownAgent(dd, agentId, as).id;
      else { const g = defaultAgent(dd, as); aid = g.agent.id; if (g.created) made = g.agent; }
      const c = { id: `CV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, name: String(name || '새 보드').slice(0, 60), mode: 'grid', nodes: cleanNodes(nodes), owner: as, agentId: aid };
      if (!Array.isArray(dd.canvases)) dd.canvases = [];
      dd.canvases.push(c); return c;
    });
    if (made) broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'blocks', mutation: 'AGENTS_UPDATED', entity: made });
    broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: originId || 'blocks', mutation: 'CANVAS_UPDATED', entity: { id: result.id } });
    return result;
  }
  // 옮기기: 보드 주인만, 새 agent도 주인의 것. 알림·응답은 같은 PUT을 이어 받는 workspace.mjs가 보냄
  async function moveCanvas({ id, agentId, owner = null }) {
    await migrateCanvases();
    await mutateDomain((dd) => {
      const as = who(dd, owner);
      const c = (dd.canvases || []).find((x) => isGrid(x) && x.id === id); if (!c) throw err(404, 'CANVAS_NOT_FOUND');
      if (c.owner !== as) throw err(403, 'NOT_OWNER');
      c.agentId = ownAgent(dd, agentId, as).id; return c;
    });
  }

  // 보드 목록·만들기·옮기기. server.mjs가 workspace.route보다 먼저 부름. PUT은 agentId만 처리하고 false → workspace가 같은 본문으로 이름·칸을 처리하고 응답
  async function canvasRoute(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (p === '/api/canvases' && M === 'GET') {
      const owner = url.searchParams.get('as') || null; if (owner) who(await loadDomainStore(), owner);
      sendJson(res, 200, { ok: true, canvases: await listCanvases({ owner, agentId: url.searchParams.get('agent') || null }) }); return true;
    }
    if (p === '/api/canvases' && M === 'POST') {
      const b = await readJsonBody(req, BOARD_BODY_MAX);
      if (b.mode !== undefined && b.mode !== 'grid') throw err(400, 'INVALID_MODE'); // 새로 만드는 것은 모두 격자 보드
      sendJson(res, 201, { ok: true, canvas: await createCanvas({ name: b.name, agentId: b.agentId, owner: b.as, nodes: b.nodes, originId: b.originId }) }); return true;
    }
    const cm = p.match(/^\/api\/canvases\/([^/]+)$/);
    if (cm && M === 'PUT') {
      const b = await readJsonBody(req, BOARD_BODY_MAX);
      if (b.agentId !== undefined) await moveCanvas({ id: cm[1], agentId: b.agentId, owner: b.as });
    }
    return false;
  }

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (p === '/api/blocks' && M === 'GET') { sendJson(res, 200, { ok: true, blocks: list() }); return true; }
    if (p === '/api/blocks/import' && M === 'POST') { const b = await readJsonBody(req, 30 * 1024 * 1024); sendJson(res, 201, { ok: true, ...(await importBlock(b)) }); return true; }
    const am = p.match(/^\/api\/blocks\/([^/]+)\/([^/]+)\/(network|adapter|adapter\/draft)$/);
    if (am && (M === 'PUT' || M === 'POST')) {
      const ref = `${am[1]}@${am[2]}`; if (!REF.test(ref)) throw err(400, 'INVALID_REF');
      const b = await readJsonBody(req);
      if (am[3] === 'network' && M === 'PUT') { const m = needEditable(ref); m.network = { allow: await checkAllow(b.allow) }; saveManifest(ref, m); sendJson(res, 200, { ok: true, block: { ref, ...m, editable: true } }); return true; }
      if (am[3] === 'adapter' && M === 'PUT') { sendJson(res, 200, { ok: true, block: saveAdapter(ref, b) }); return true; }
      if (am[3] === 'adapter/draft' && M === 'POST') {
        const sentence = String(b.sentence || '').trim().slice(0, 500); if (!sentence) throw err(400, 'INVALID_SENTENCE');
        const r = await draftAdapter(ref, sentence);
        sendJson(res, r.ok ? 200 : 422, r.ok ? { ok: true, ...r } : { ok: false, error: 'DRAFT_FAILED', reason: r.reason, calls: r.calls, raw: r.raw }); return true;
      }
    }
    if (am && M === 'GET' && am[3] === 'adapter') { const ref = `${am[1]}@${am[2]}`; const m = manifest(ref); if (!m) throw err(404, 'BLOCK_NOT_FOUND');
      let script = ''; try { script = fs.readFileSync(path.join(pkgDir(ref), 'acora-adapter.js'), 'utf8'); } catch { /* 없음 */ }
      sendJson(res, 200, { ok: true, inputs: m.inputs || [], outputs: m.outputs || [], script }); return true; }
    const rm = p.match(/^\/api\/blocks\/([^/]+)\/([^/]+)\/(.+)$/);
    if (rm && (M === 'GET' || M === 'HEAD')) {
      const ref = `${rm[1]}@${rm[2]}`; if (!REF.test(ref)) throw err(400, 'INVALID_REF');
      let rel; try { rel = rm[3].split('/').map(decodeURIComponent).join('/'); } catch { throw err(400, 'INVALID_PATH'); }
      await serveFile(req, res, ref, rel); return true;
    }
    if (p === '/api/flow/fetch' && M === 'POST') { const b = await readJsonBody(req); sendJson(res, 200, { ok: true, value: await doFetch(b) }); return true; }

    const fm = p.match(/^\/api\/canvases\/([^/]+)\/(flow|flow\/draft|runlog|duplicate)$/);
    if (!fm) return false;
    if (fm[2] === 'flow' && M === 'PUT') {
      const b = await readJsonBody(req);
      let bad = null; // 검사는 저장과 같은 잠금 안에서 (그 사이 칸이 지워져도 깨진 연결도가 저장되지 않게)
      const { domain, result } = await mutateDomain((d) => { const c = gridCanvas(d, fm[1]), v = validateFlow(b.flow, manifestOfCanvas(c)); if (!v.ok) { bad = v.reason; return c; } c.flow = v.flow; return c; });
      if (bad) { sendJson(res, 400, { ok: false, error: 'INVALID_FLOW', reason: bad }); return true; }
      broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: b.originId || 'blocks', mutation: 'CANVAS_UPDATED', entity: { id: result.id } });
      sendJson(res, 200, { ok: true, canvas: result }); return true;
    }
    if (fm[2] === 'flow/draft' && M === 'POST') {
      const b = await readJsonBody(req), sentence = String(b.sentence || '').trim().slice(0, 500);
      if (!sentence) throw err(400, 'INVALID_SENTENCE');
      const c = gridCanvas(await loadDomainStore(), fm[1]);
      if (!(c.nodes || []).some((n) => n.kind === 'block')) throw err(400, 'NO_BLOCKS');
      const r = await draft(c, sentence);
      sendJson(res, r.ok ? 200 : 422, r.ok ? { ok: true, flow: r.flow, calls: r.calls } : { ok: false, error: 'DRAFT_FAILED', reason: r.reason, calls: r.calls, raw: r.raw }); return true;
    }
    if (fm[2] === 'duplicate' && M === 'POST') { // 보드 복제: 칸·연결도 통째로 (블록은 같은 버전을 그대로 가리킴 = 공유). 이름 "<원본> (내 사본)"
      const b = await readJsonBody(req);
      const { domain, result } = await mutateDomain((d) => {
        const c = gridCanvas(d, fm[1]), copy = JSON.parse(JSON.stringify({ nodes: c.nodes || [], flow: c.flow || null }));
        const x = { id: `CV-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, name: String(b.name || `${c.name} (내 사본)`).trim().slice(0, 60), mode: 'grid', nodes: copy.nodes, ...(copy.flow ? { flow: copy.flow } : {}), ...(c.agentId ? { owner: c.owner, agentId: c.agentId } : {}) }; // 사본도 같은 agent 소속
        d.canvases.push(x); return x;
      });
      broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: b.originId || 'blocks', mutation: 'CANVAS_UPDATED', entity: { id: result.id } });
      sendJson(res, 201, { ok: true, canvas: result }); return true;
    }
    if (fm[2] === 'runlog' && M === 'GET') { gridCanvas(await loadDomainStore(), fm[1]); sendJson(res, 200, { ok: true, entries: readLogs()[fm[1]] || [] }); return true; }
    if (fm[2] === 'runlog' && M === 'POST') {
      const b = await readJsonBody(req), d = await loadDomainStore(); gridCanvas(d, fm[1]);
      sendJson(res, 200, { ok: true, entries: appendLog(fm[1], Array.isArray(b.entries) ? b.entries : [], new Set((d.canvases || []).map((c) => c.id))) }); return true;
    }
    return false;
  }
  return { route, canvasRoute, createCanvas, listCanvases, migrateCanvases, list, manifest, doFetch, sampleShape: () => trim(getSample()) }; // doFetch·sampleShape: Workflow(server/workflows.mjs)가 같은 fetch 대행·예시 데이터 모양을 씀
}
