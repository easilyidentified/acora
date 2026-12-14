// Acora Agent 독립 앱 서버: 대화·프로젝트(=agent)·대시보드(아티팩트)·workflow. 협업툴 server.mjs에서 채팅·문서·장부·총괄 AI·채널 agent를 뺀 정리판
import { reportError } from './server/telemetry.mjs'; // 익명 사용 통계 (main이 넘긴 ACORA_TELEMETRY_CFG만, 읽고 지움)
import './server/uisecret.mjs'; // 맨 먼저: 화면 비밀값(ACORA_UI_SECRET)을 읽고 process.env에서 지움 (자식 프로세스가 상속하지 못하게)
import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry } from './server/agents/registry.mjs';
import { createWorkspace, pruneApprovals } from './server/agents/workspace.mjs';
import { createAppTools } from './server/agents/apptools.mjs';
import { createAutomations } from './server/automations.mjs';
import { createProjects } from './server/agents/projects.mjs';
import { watchHome } from './server/artwatch.mjs';
import { createWorkFolder, workRoot } from './server/agents/workfolder.mjs';
import { createDrafts } from './server/agents/drafts.mjs';
import { createWfHelper } from './server/wfhelper.mjs';
import { createPlanSimplify } from './server/plansimple.mjs';
import { createWfCommunity } from './server/wfcommunity.mjs';
import { createHooks } from './server/hooks.mjs';
import { createAvatars, AVATAR_BODY_MAX } from './server/agents/avatars.mjs';
import { createSettings } from './server/settings.mjs';
import { createBackup } from './server/backup.mjs';
import { createMedia } from './server/media.mjs';
import { createApps } from './server/apps.mjs';
import { createPlugins, fetchSource } from './server/plugins.mjs';
import { parseGithub } from './server/appinstall.mjs';
import { createCapabilities } from './server/capabilities.mjs';
import { setupEngines, enginesRoute, engines, onUsage, setReady } from './server/engines/index.mjs';
import { setDefaultAiSource } from './server/ai/llm.mjs';
import { APP_HEADER, apiAllowed } from './server/uisecret.mjs';
import { DATA_DIR, HOME, HOME_RECORD, backupDir } from './server/store/paths.mjs';
import { createRepo } from './server/store/repo.mjs';
import { proxyRoute } from './server/mcpapps.mjs';

let registry = null; // 사람·프로젝트(agent) 등록, 프로세스 상한
let workspace = null; // Agent 작업공간 (대화)
let automations = null; // Automation = 시작점에 '언제'가 걸린 workflow (server/automations.mjs, 11-28 C3)
let projects = null; // 프로젝트 페이지·대시보드·공유
let drafts = null; // 입력 임시 저장 (server/agents/drafts.mjs, v19 A7)
let artWatch = null; // 사용자 자산 폴더 감시 하나: 아티팩트·Automation 폴더를 밖에서 바꿔도 반영 (server/artwatch.mjs, v19 B2)
let workFolder = null; // agent 작업 폴더 API (server/agents/workfolder.mjs, 12-02)
let avatars = null; // agent 프로필 사진 (server/agents/avatars.mjs)
let usageSse = null; // 엔진 '마지막 사용량' → SSE 구독 (한 번만)
let wfHelper = null; // Workflow 도우미 (server/wfhelper.mjs)
let planSimplify = null; // 간단히 보기 노드 요약 (server/plansimple.mjs)
const APP_VERSION = JSON.parse(fsSync.readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8')).version; // 설정 화면 버전 (새 버전 확인은 바탕화면 앱 desktop/updater.cjs 하나)
let hooks = null; // 훅 신호 연결 (노션 → Supabase → Automation, server/hooks.mjs)
let wfCommunity = null; // Workflows 목록 하나 = 서버(Supabase) · Saved·신뢰 · 올리기 (server/wfcommunity.mjs)
let settings = null; // 앱 설정: AI 권한 모드 (server/settings.mjs)
let apps = null; // 설치 앱 실행: 앱 파일·앱 통로 /api/app-rpc (server/apps.mjs)
let plugins = null; // 플러그인 화면: 받은 플러그인에서 MCP·스킬만 꺼내 capabilities에 (server/plugins.mjs)
let caps = null; // 규칙·MCP·스킬·훅 원본 DATA\capabilities → 대화 세션마다 넣음 (server/capabilities.mjs, P2)
let media = null; // 생성형 UI 사진 (데이터 폴더 media/, server/media.mjs)

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 4310);
// 시험 전용 가짜 GitHub (ACORA_TEST_GH_DIR = 폴더): <owner>/<repo>/ = 저장소 내용 · search.json {찾는 말: [{repo, description, stars}] | "limit"} = 찾기 답
//   모듈(plugins·wfcommunity)은 그대로 두고 받는 함수만 여기서 바꿔 넣음 (진짜 설치 길을 그대로 지남)
const TEST_GH = process.env.ACORA_TEST_GH_DIR ? {
  fetch: async (input) => { const { owner, repo, ref } = parseGithub(input); return { files: (await fetchSource(path.join(process.env.ACORA_TEST_GH_DIR, owner, repo))).files, source: `github:${owner}/${repo}@${String(ref || 'test').slice(0, 12)}` }; },
  search: async (q) => { const hit = JSON.parse(fsSync.readFileSync(path.join(process.env.ACORA_TEST_GH_DIR, 'search.json'), 'utf8'))[q]; if (hit === 'limit') throw Object.assign(new Error('GITHUB_LIMIT'), { statusCode: 429 }); return hit || []; },
} : null;
// 저장: 앱 내부 상태 DATA_DIR(%APPDATA%\Acora\data, ACORA_DATA_DIR) + 사용자 자산 HOME(문서\Acora, ACORA_HOME). 시험은 둘 다 임시 폴더
// 파일 구조·읽기·쓰기는 server/store/repo.mjs 한 곳 (docs/specs/storage-engine-v0.md 2절)
//   옛 폴더 이름(workflows)을 옮기기 직전 Acora 데이터 사본 한 벌 (v19 B2 · 12-14 작업 폴더 뺌, server/backup.mjs). 사본이 안 되면 옮기지 않고 다음 시작 때 다시
const repo = createRepo({ dataDir: DATA_DIR, home: HOME, recordHome: HOME_RECORD, beforeMove: () => createBackup({ dataDir: DATA_DIR, home: HOME, dir: backupDir() }).run() });
const DIST_DIR = process.env.DIST_DIR || path.join(__dirname, 'dist'); // 시험: 모듈별 빌드 폴더를 따로 쓸 수 있게
const MAX_BODY_BYTES = 64 * 1024; // 64KB strict limit

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon'
};

// Connected SSE clients
const sseClients = new Map(); // res → { originId, as } (창·사람 지정 전송용)

// 바탕화면 앱 실행용: 창이 모두 닫히면(SSE 연결 0) 일정 시간 뒤 서버·AI 종료. 미설정이면 꺼짐
const AUTO_EXIT_MS = +(process.env.APP_AUTO_EXIT_MS || 0);
let autoExitTimer = null;
// AI가 일하는 중인지: 대화가 보내는 SSE 이벤트(CONV_UPDATED)의 working으로 기억
const aiWorking = new Set();
function noteAiWorking(ev) {
  const key = ev?.type === 'CONV_UPDATED' ? 'conv:' + ev.convId : null;
  if (key && typeof ev.working === 'boolean') { if (ev.working) aiWorking.add(key); else aiWorking.delete(key); }
}
function armAutoExit(ms = AUTO_EXIT_MS) {
  if (!AUTO_EXIT_MS || sseClients.size) return;
  clearTimeout(autoExitTimer);
  autoExitTimer = setTimeout(() => {
    if (sseClients.size) return;
    if (aiWorking.size) { armAutoExit(30000); return; } // AI 작업 중이면 끄지 않고 30초 뒤 다시 확인
    console.log('[Acora Agent] 열린 창 없음 → 종료');
    workspace?.quit();
    setTimeout(() => process.exit(0), 1500); // taskkill이 끝날 시간
  }, ms);
}

// 메모리 속 도메인 하나 + 쓰기 차례 줄 (경쟁 방지). 처음 읽을 때 파일에서 모음 (첫 실행 = 사람 1명 @나, 옛 store.json이 있으면 <DATA>.old로 옮겨 두고 새로)
let domainCache = null, loading = null;
let writeQueue = Promise.resolve();

async function loadDomainStore() {
  return domainCache || (loading ||= repo.load().then((d) => (domainCache = d), (e) => { loading = null; throw e; })); // 실패는 기억 안 함 (파일 잠김 등 → 다음 요청이 다시 읽음)
}

// 바꾸기: 초안에 고치고 → 바뀐 묶음 파일만 씀 (repo.save) → 성공하면 메모리 교체
// 쓰다 실패하면 저장소가 디스크를 다시 읽은 도메인(e.domain)으로 메모리를 맞춤 (반쯤 쓴 것과 메모리가 어긋나지 않게)
function mutateDomain(mutatorFn) {
  const nextOp = writeQueue.then(async () => {
    const current = await loadDomainStore();
    const draft = structuredClone(current);
    const result = await mutatorFn(draft);
    draft.version = (current.version || 1) + 1;
    try { await repo.save(draft); } catch (e) { if (e.domain) domainCache = { ...e.domain, version: draft.version }; throw e; }
    domainCache = draft;
    return { domain: draft, result };
  });
  // Keep queue alive even if one operation rejects
  writeQueue = nextOp.catch(() => {});
  return nextOp;
}

function broadcastSse(eventPayload) {
  noteAiWorking(eventPayload);
  const frame = `data: ${JSON.stringify(eventPayload)}\n\n`;
  for (const res of sseClients.keys()) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

// 조건에 맞는 창에만 보냄. 보낸 창 수를 돌려줌
function sendSseTo(match, eventPayload) {
  noteAiWorking(eventPayload);
  const frame = `data: ${JSON.stringify(eventPayload)}

`;
  let n = 0;
  for (const [res, info] of sseClients) {
    if (!match(info)) continue;
    try { res.write(frame); n++; } catch { sseClients.delete(res); }
  }
  return n;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

// 한 요청의 본문은 한 번만 읽고 기억 (여러 route가 같은 본문을 읽어도 되게)
function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return (req.acoraBody ||= readJsonBodyOnce(req, maxBytes));
}

function readJsonBodyOnce(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        const err = new Error('PAYLOAD_TOO_LARGE');
        err.statusCode = 413;
        reject(err);
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const err = new Error('INVALID_JSON');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function isSafeSubPath(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}


// ---------- agent 지우기 (B3b, docs/specs/next-build-v3.md 1절) ----------
// 딸린 것 = 이 표 하나: 확인 창 개수(GET /api/agents/:id/cascade)와 지우기가 같은 것을 셈. 지우기는 종류마다 하나뿐인 함수를 부름
//   Automation = automations.remove (E1: 전용 대화도) · 대화 = workspace.deleteConv (B3a) · 아티팩트 = projects.removeDash · agent 폴더 = 저장소가 HOME\.deleted로 옮김 (파일·지침·메모리)
function agentParts(d, id) {
  const automations = (d.automations || []).filter((a) => a.agentId === id), own = new Set(automations.map((a) => a.convId));
  return { automations, convs: (d.convs || []).filter((c) => c.projectId === id && !own.has(c.id)), artifacts: (d.dashboards || []).filter((x) => x.projectId === id) };
}
// 같이 지워지는 파일 = 기본 작업 폴더(agent 폴더 안 files) 맨 위 항목 수. 지정 폴더(내 PC 폴더)는 지우지 않으니 0
const agentFiles = (a) => { try { const r = workRoot(repo, a); return r.custom ? 0 : fsSync.readdirSync(r.abs).filter((n) => !n.startsWith('.')).length; } catch { return 0; } };
// 지우기 직전 (주인 확인은 registry): Automation → 대화
async function beforeAgentDelete(id) {
  const parts = agentParts(await loadDomainStore(), id);
  for (const a of parts.automations) await automations.remove(a.id, a.owner);
  for (const c of parts.convs) await workspace.deleteConv(c.id, c.owner, { owned: true });
}
// 지운 뒤: agent 폴더는 저장소가 .deleted로 옮김 (아티팩트 폴더도 그 안) → 아티팩트 기록 · 프로필 사진
async function afterAgentDelete(id) {
  avatars.drop(id);
  for (const x of agentParts(await loadDomainStore(), id).artifacts) await projects.removeDash(x);
}

export function createAppServer() {
  avatars ||= createAvatars({ loadDomainStore, mutateDomain, broadcastSse, dataDir: DATA_DIR });
  registry ||= createRegistry({ loadDomainStore, mutateDomain, broadcastSse, store: repo, beforeDelete: beforeAgentDelete, onDelete: afterAgentDelete });
  caps ||= createCapabilities({ dataDir: DATA_DIR, home: HOME });
  setupEngines({ dataDir: DATA_DIR, port: () => PORT, caps, engineOpts: async (id) => (await loadDomainStore()).engineOpts?.[id] || {} }); // 엔진 연결층 (server/engines/): 번역기에 훅 끝점 주소·출입증·모델 목록 캐시 위치 · 켜기 칸 값(12-02 R9, 세션 밖 엔진 프로세스도 같은 인자)
  usageSse ||= onUsage((engine, usage) => broadcastSse({ type: 'ENGINE_USAGE', engine, usage })); // 엔진별 '마지막 사용량'이 바뀜 → 입력칸 사용량 창이 그 자리 갱신 (12-02 R2)
  setDefaultAiSource(async () => (await loadDomainStore()).aiOrder); // 공통 AI = 앱 기본 엔진을 따름 (state.json ai, PUT /api/settings/ai)
  settings ||= createSettings({ dataDir: DATA_DIR, caps, loadDomainStore, broadcastSse, onChange: (m) => workspace?.permChanged(m), onUiChange: () => workspace?.uiChanged(), onLangChange: (lang) => { try { process.send?.({ type: 'acora:lang', lang }); } catch {} } }); // 언어를 바꾸면 바탕화면 앱(desktop/main.cjs)이 메뉴를 다시 만듦 // 권한 모드·생성형 UI 설정을 바꾸면 쉬는 대화 세션을 끝냄 (다음 말부터 새 모드·지시)
  media ||= createMedia({ dataDir: DATA_DIR });
  drafts ||= createDrafts({ dataDir: DATA_DIR, loadDomainStore, mutateDomain });
  workspace ||= createWorkspace({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir: DATA_DIR, store: repo, registry, caps, drafts, permMode: () => settings.permissionMode(), uiPrefs: () => settings.ui(), media, onDropConvs: (ids) => media.dropConvs(ids) });
  automations ||= createAutomations({ loadDomainStore, mutateDomain, broadcastSse, workspace, store: repo }); // 정해진 때 전용 대화에 workflow를 보냄 (채팅과 같은 실행기)
  workFolder ||= createWorkFolder({ loadDomainStore, store: repo });
  projects ||= createProjects({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, store: repo, workspace });
  // 폴더를 직접 바꿔도 기록·화면 알림 (v9 S6 파일 고침 · v19 B2 폴더 생김·지움·Automation 파일). 걸 때마다 전체를 한 번 다시 읽음 (꺼져 있던 동안·끊긴 동안 바뀐 것)
  artWatch ||= watchHome({ root: repo.home, groupAt: repo.groupAt,
    onArts: (groups) => projects.foldersChanged(groups),
    onFile: (agent, name) => { const id = repo.artifactAt(agent, name); return id ? projects.fileChanged(id) : false; },
    onAutos: (groups) => automations.filesChanged(groups),
    onAttach: async () => { await loadDomainStore(); const groups = repo.groups(); await projects.foldersChanged(groups); await automations.filesChanged(groups); } });
  wfCommunity ||= createWfCommunity({ dataDir: DATA_DIR, loadDomainStore, mutateDomain, sendSseTo, plugins: () => plugins, ...(TEST_GH ? { searchGh: TEST_GH.search } : {}) }); workspace.setWfPacks(wfCommunity);
  hooks ||= createHooks({ loadDomainStore, mutateDomain, automations, remote: wfCommunity.remote }); // Workflows 목록 하나 (v7 W0) · 바로 써보기 = 서버에서 꾸러미를 읽어 대화에 실음
  wfHelper ||= createWfHelper({ dataDir: DATA_DIR, loadDomainStore, packs: wfCommunity.items }); // Workflow 도우미 (11-27 I, v7 목록 하나)
  planSimplify ||= createPlanSimplify({ dataDir: DATA_DIR, loadDomainStore }); // 간단히 보기 (12-01 G6): 노드마다 몇 단어, 판마다 한 번
  apps ||= createApps({ loadDomainStore, dataDir: DATA_DIR, workspace });
  plugins ||= createPlugins({ dataDir: DATA_DIR, caps, engines, engineOpts: async () => (await loadDomainStore()).engineOpts || {}, setOption: (id, key, on) => workspace.setEngineOpts({ [id]: { [key]: on } }), onChange: () => workspace.capsChanged(), sources: () => [wfCommunity.skillSource()], ...(TEST_GH ? { fetchGh: TEST_GH.fetch } : {}) }); // Community skill 목록 = 목록 출처 하나 (v13)
  if (!registry.toolsSet) { workspace.setTools(createAppTools({ capsHelp: () => plugins.help(), loadDomainStore, port: () => PORT, projects: projects.tools, media, ui: () => settings.ui(), home: HOME, workAbs: (a) => workRoot(repo, a).abs, propose: (x) => workspace.propose(x), show: (x) => workspace.showParts(x), wfDraft: (x) => wfCommunity.aiDraft(x), automations, resume: (convId, as) => workspace.resumePlan(convId, as), cont: (convId, as) => workspace.continuePlan(convId, as), stop: (convId) => workspace.stopPlan(convId, true), status: (convId, as) => workspace.planStatus(convId, as), start: (convId, as, plan, title) => workspace.startPlan(convId, as, plan, { title }), ask: (x) => workspace.askUser(x), todos: (x) => workspace.setTodos(x) })); registry.toolsSet = true; }
  return http.createServer(async (req, res) => {
    try { // 처리 전체를 감쌈: 문 검사(주소·출입증)에서 난 오류도 여기로 (밖으로 새면 서버 프로세스가 꺼짐)
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // CORS 헤더 없음: 화면은 같은 주소에서 열림. 다른 사이트가 이 서버를 부르지 못하게
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // DNS 리바인딩 막기: Host가 이 PC 주소가 아니면 거절 (GET·SSE 포함)
    if (req.headers.host !== `127.0.0.1:${PORT}` && req.headers.host !== `localhost:${PORT}`) { sendJson(res, 403, { ok: false, error: 'BAD_HOST' }); return; }

    // API 출입증 (공개 전 점검 G): 바탕화면 앱이면 /api 전체에 실행마다 새로 만든 출입증 필요 (Acora 화면·서버 안 도구만 가짐)
    if (url.pathname.startsWith('/api/') && !apiAllowed(req, url)) { sendJson(res, 401, { ok: false, error: 'NO_TOKEN' }); return; }

    // 쓰기 요청 위조 막기: 다른 사이트·샌드박스 iframe(Origin: null)의 글 보내기 차단. 앱 화면·내부 도구는 모두 같은 주소 + JSON
    if (url.pathname.startsWith('/api/') && req.method !== 'GET' && req.method !== 'HEAD') {
      const o = req.headers.origin;
      let oh = null; try { oh = new URL(o).host; } catch {}
      if (o !== undefined && oh !== req.headers.host) { sendJson(res, 403, { ok: false, error: 'BAD_ORIGIN' }); return; }
      if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) { sendJson(res, 415, { ok: false, error: 'UNSUPPORTED_MEDIA_TYPE' }); return; }
    }

    // 앱 요청 경계 (앱 규격 4절): 호스트가 앱 대신 보낸 요청(X-Acora-App)은 앱 통로 /api/app-rpc 말고는 모두 거절 (승인·권한 모드·설정·설치·블록 가져오기 등 사람 전용 API 포함, 화면 SSE·파일도)
    if (req.headers[APP_HEADER] !== undefined && !url.pathname.startsWith('/api/app-rpc/')) { sendJson(res, 403, { ok: false, error: 'APP_FORBIDDEN' }); return; }

      // 1. Single Authoritative SSE Stream
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive'
        });
        const domain = await loadDomainStore();
        res.write(`data: ${JSON.stringify({ type: 'CONNECTED', version: domain.version })}\n\n`);
        sseClients.set(res, { originId: url.searchParams.get('originId') || '', as: url.searchParams.get('as') || '@나' });
        clearTimeout(autoExitTimer);
        req.on('close', () => { sseClients.delete(res); armAutoExit(); });
        return;
      }

      if (await enginesRoute(req, res, url, { readJsonBody, sendJson })) return; // 엔진 연결층: GET /api/engines · 번역기 전용 (Claude http 훅 /hook/claude = hooks.json 판정·출입증 머리, /api 밖 · 입력칸 정보 /api/engines/<id>/info)
      if (req.method === 'POST' && url.pathname === '/api/telemetry/error') { const b = await readJsonBody(req, 2048); reportError('renderer', { name: b?.name, code: b?.code, fn: b?.fn ?? '' }); sendJson(res, 200, { ok: true }); return; } // 화면 오류 (통계: name·code·fn만, 같은 검사)
      if (req.method === 'GET' && url.pathname === '/api/app/info') { sendJson(res, 200, { ok: true, dataDir: DATA_DIR, home: HOME, version: APP_VERSION }); return; } // 설정 화면: 데이터 폴더·버전 표시 (home = 사용자 자산 폴더)

      if (await apps.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 1024 * 1024), sendJson })) return; // 앱 목록·파일·통로 (저장 1회 1MB, 전체 5MB) · 앱 설치 zip만 30MB
      if (await avatars.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, AVATAR_BODY_MAX), sendJson })) return; // 사진 5MB (base64)
      if (await wfHelper.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 8 * 1024), sendJson })) return;
      if (await planSimplify.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 512 * 1024), sendJson })) return;
      if (await wfCommunity.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 16 * 1024), sendJson })) return; // 소개 글 1MB · 초안 파일 10MB(base64)
      if (await plugins.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 16 * 1024), sendJson })) return; // 플러그인 화면 (바꾸기는 사람·바탕화면 앱만)
      if (await settings.route(req, res, url, { readJsonBody, sendJson })) return; // 권한 모드·생성형 UI 설정 (사람만)
      if (await media.route(req, res, url, { sendJson })) return; // 생성형 UI 사진 GET /api/media/<id>
      if (await hooks.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 4096), sendJson })) return; // 훅 받는 주소 (노션 연결)
      if (await automations.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 512 * 1024), sendJson })) return; // Automation 목록·켜기·언제·지금 실행·지우기 (바꾸기는 사람만)
      if (await drafts.route(req, res, url, { readJsonBody, sendJson })) return; // 입력 임시 저장 (글·조각·경로 없는 파일, 사람만)
      if (await workspace.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 2 * 1024 * 1024), sendJson })) return; // 대화 승인·대화 읽기 권한
      if (await projects.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 15 * 1024 * 1024), sendJson })) return; // 아티팩트 HTML 2MB·데이터 칸 5MB (JSON 글로 늘어남)
      if (await workFolder.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 512 * 1024), sendJson })) return; // 작업 폴더 목록·파일·ops·resolve (12-02 F3, 바이트는 올리지 않음: 내 PC 파일은 경로로 복사)
      const acm = req.method === 'GET' && url.pathname.match(/^\/api\/agents\/([^/]+)\/cascade$/); // agent 지우기 확인 창 개수 (주인만): {convs, automations, artifacts, files}
      if (acm) {
        const d = await loadDomainStore(), a = (d.agents || []).find((x) => x.id === acm[1]);
        if (!a || a.owner !== url.searchParams.get('as')) { sendJson(res, 404, { ok: false, error: 'AGENT_NOT_FOUND' }); return; }
        const x = agentParts(d, a.id);
        sendJson(res, 200, { ok: true, convs: x.convs.length, automations: x.automations.length, artifacts: x.artifacts.length, files: agentFiles(a) }); return;
      }
      if (await registry.route(req, res, url, { readJsonBody, sendJson })) return;

      if (proxyRoute(req, res, url, PORT)) return; // MCP 앱 2겹 iframe의 바깥 중계 페이지 (/api 밖 고정 HTML, 응답 CSP = 상한, docs/specs/mcp-apps-v0.md 3절)
      // 없는 API는 404 (화면 index.html로 넘기지 않음)
      if (url.pathname.startsWith('/api/')) { sendJson(res, 404, { ok: false, error: 'NOT_FOUND' }); return; }

      // 정적 파일: Vite dist/
      const staticRoot = DIST_DIR;
      const relReqPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
      const resolvedPath = path.resolve(staticRoot, relReqPath);

      if (!isSafeSubPath(staticRoot, resolvedPath)) {
        sendJson(res, 403, { ok: false, error: 'FORBIDDEN_PATH' });
        return;
      }

      let targetFile = resolvedPath;
      if (!fsSync.existsSync(targetFile) || fsSync.statSync(targetFile).isDirectory()) {
        targetFile = path.join(staticRoot, 'index.html');
      }

      const ext = path.extname(targetFile).toLowerCase();
      const content = await fs.readFile(targetFile);
      const lib = targetFile === resolvedPath && relReqPath.startsWith('lib/'); // 앱 내장 라이브러리: 샌드박스 iframe(출처 null)의 글꼴 요청이 막히지 않게 /lib/만 CORS 허용
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        ...(lib ? { 'Access-Control-Allow-Origin': '*' } : {})
      });
      res.end(content);
    } catch (err) {
      if (res.headersSent) { res.destroy(); return; } // 머리를 이미 보냄(SSE 등) = 답 못 바꿈, 연결만 끊음
      const status = err.statusCode || (err.message?.startsWith('INVALID_') ? 400 : 500);
      sendJson(res, status, { ok: false, error: err.message || 'INTERNAL_ERROR', ...(err.reason ? { reason: String(err.reason) } : {}) });
    }
  });
}

// Start server if invoked directly
if (path.resolve(process.argv[1] || '') === __filename) {
  const srv = createAppServer();
  srv.listen(PORT, '127.0.0.1', () => { // 이 PC에서만 접속
    console.log(`[Acora Agent] Listening on http://localhost:${PORT} (data: ${DATA_DIR}, home: ${HOME})`);
    drafts.sweep().catch((e) => console.error('[drafts]', e?.message || e)); // 입력 임시 저장: 어느 기록도 안 가리키는 파일 지움 (v19 A7)
    // 시작 때 살아 있는 AI 프로세스는 없음 → 남은 승인 대기(pending)는 처리 불가라 만료로 정리 + 오래된 기록 줄임 (pruneApprovals: 처리된 것 7일 안 200개, detail 없앰). 바꿀 것이 있을 때만 디스크 쓰기 1회
    loadDomainStore().then((d) => { const list = d.approvals || [];
      const dirty = list.some((a) => a.status === 'pending' || 'detail' in a) || pruneApprovals(list).length !== list.length;
      return dirty && mutateDomain((draft) => {
        const now = new Date().toISOString();
        for (const a of draft.approvals || []) if (a.status === 'pending') { a.status = 'expired'; a.resolvedAt = now; }
        draft.approvals = pruneApprovals(draft.approvals);
      }); }).catch((e) => console.error('[approvals]', e?.message || e));
    armAutoExit(); // 창이 끝내 안 열려도 서버가 남지 않게
  });
  // 바탕화면 앱(Electron)이 IPC로 'quit'을 보내면 AI 프로세스를 정리하고 끝냄
  const quitApp = () => { workspace?.quit(); setTimeout(() => process.exit(0), 1000); };
  process.on('message', (m) => { if (m === 'quit') quitApp(); else if (m?.type === 'acora:engine-ready') setReady(m.ready); }); // engine-ready = 바탕화면 앱이 엔진을 확인할 때마다 넘기는 '준비됨' (v19 B1, engine.mjs setReady)
  process.on('disconnect', quitApp); // Electron이 죽어 IPC가 끊기면 서버·AI 프로세스도 정리 (고아 방지)
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { workspace?.quit(); process.exit(0); });
}
