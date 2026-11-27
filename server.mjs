// Acora Agent 독립 앱 서버: 대화·프로젝트(=agent)·대시보드·보드(블록)·Workflow. 협업툴 server.mjs에서 채팅·문서·장부·총괄 AI·채널 agent를 뺀 정리판
import './server/uisecret.mjs'; // 맨 먼저: 화면 비밀값(ACORA_UI_SECRET)을 읽고 process.env에서 지움 (자식 프로세스가 상속하지 못하게)
import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRegistry } from './server/agents/registry.mjs';
import { createWorkspace, pruneApprovals } from './server/agents/workspace.mjs';
import { createAppTools } from './server/agents/apptools.mjs';
import { createProjects } from './server/agents/projects.mjs';
import { createBlocks } from './server/blocks.mjs';
import { createWorkflows } from './server/workflows.mjs';
import { createWfChat } from './server/wfchat.mjs';
import { createWfHelper } from './server/wfhelper.mjs';
import { createWfCommunity } from './server/wfcommunity.mjs';
import { createUpdate } from './server/update.mjs';
import { createAvatars, AVATAR_BODY_MAX } from './server/agents/avatars.mjs';
import { createPins } from './server/pins.mjs';
import { createWfCatalog } from './server/wfcatalog.mjs';
import { createSettings } from './server/settings.mjs';
import { createMedia } from './server/media.mjs';
import { createApps } from './server/apps.mjs';
import { createPlugins } from './server/plugins.mjs';
import { createClaudeInfo } from './server/claudeinfo.mjs';
import { APP_HEADER, apiAllowed } from './server/uisecret.mjs';

let registry = null; // 사람·프로젝트(agent) 등록, 프로세스 상한
const claudeInfo = createClaudeInfo();
let workspace = null; // Agent 작업공간 (보드·대화)
let projects = null; // 프로젝트 페이지·대시보드·공유
let blocks = null; // 연결 블록
let workflows = null; // Workflow (n8n식 자동화, server/workflows.mjs)
let wfchat = null; // Workflow별 대화 기록 (server/wfchat.mjs)
let avatars = null; // agent 프로필 사진 (server/agents/avatars.mjs)
let pins = null; // 고정한 Workflow·보드 (server/pins.mjs)
let wfCatalog = null; // Workflows 목록 (server/wfcatalog.mjs)
let wfHelper = null; // Workflow 도우미 (server/wfhelper.mjs)
const appUpdate = createUpdate(); // 새 버전 알림 (server/update.mjs)
let wfCommunity = null; // Community 목록·내려받기 (server/wfcommunity.mjs)
let settings = null; // 앱 설정: AI 권한 모드 (server/settings.mjs)
let apps = null; // 설치 앱 실행: 앱 파일·앱 통로 /api/app-rpc (server/apps.mjs)
let plugins = null; // Claude Code 플러그인·마켓·MCP 서버 (CLI 호출, server/plugins.mjs)
let media = null; // 생성형 UI 사진 (데이터 폴더 media/, server/media.mjs)

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 4310);
// 데이터: 기본 %APPDATA%Acoradata, ACORA_DATA_DIR로 바꿈 (시험은 임시 폴더)
const DATA_DIR = process.env.ACORA_DATA_DIR || path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'Acora', 'data');
const DOMAIN_FILE = path.join(DATA_DIR, 'store.json');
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
    workspace?.quit(); workflows?.quit();
    setTimeout(() => process.exit(0), 1500); // taskkill이 끝날 시간
  }, ms);
}

// Single in-memory domain cache + serialized write mutex to prevent race conditions
let domainCache = null;
let writeQueue = Promise.resolve();

// 첫 실행: 빈 저장소 + 사람 1명(@나, 이름은 나중에 설정에서). 프로젝트 예시 없음
const EMPTY_STORE = () => ({ version: 1, people: [{ handle: '@나', name: '나' }] });

async function loadDomainStore() {
  if (domainCache) return domainCache;
  if (!fsSync.existsSync(DOMAIN_FILE)) {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DOMAIN_FILE, JSON.stringify(EMPTY_STORE(), null, 2), 'utf-8');
  }
  const raw = await fs.readFile(DOMAIN_FILE, 'utf-8');
  domainCache = JSON.parse(raw);
  if (typeof domainCache.version !== 'number') {
    domainCache.version = 1;
  }
  domainCache.people ||= EMPTY_STORE().people; // 로그인 없음
  return domainCache;
}

/**
 * Serializes all domain mutations through an async mutex and performs atomic temp-file replacement.
 */
function mutateDomain(mutatorFn) {
  const nextOp = writeQueue.then(async () => {
    const current = await loadDomainStore();
    const draft = structuredClone(current);
    const result = await mutatorFn(draft);
    draft.version = (current.version || 1) + 1;

    const tmpFile = `${DOMAIN_FILE}.tmp.${process.pid}.${Date.now()}`;
    await fs.writeFile(tmpFile, JSON.stringify(draft, null, 2), 'utf-8');
    await fs.rename(tmpFile, DOMAIN_FILE);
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

// 한 요청의 본문은 한 번만 읽고 기억 (보드 PUT: blocks.canvasRoute가 agentId를 처리한 뒤 workspace.route가 같은 본문으로 이름·칸을 처리)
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


// agent를 지운 뒤: 그 agent의 대화(+글·승인 기록·세션)와 아티팩트(기록+폴더)를 함께 지움
async function dropAgentData(id) {
  let convIds = [], dashIds = [];
  await mutateDomain((d) => {
    convIds = (d.convs || []).filter((c) => c.projectId === id).map((c) => c.id);
    dashIds = (d.dashboards || []).filter((x) => x.projectId === id).map((x) => x.id);
    d.convs = (d.convs || []).filter((c) => c.projectId !== id);
    d.messages = (d.messages || []).filter((m) => !convIds.some((c) => m.channelId === 'conv:' + c));
    d.approvals = (d.approvals || []).filter((a) => !convIds.includes(a.convId));
    d.dashboards = (d.dashboards || []).filter((x) => x.projectId !== id);
  });
  workspace?.dropConvs(convIds);
  for (const x of dashIds) fsSync.rmSync(path.join(DATA_DIR, 'dashboards', x), { recursive: true, force: true });
}

export function createAppServer() {
  avatars ||= createAvatars({ loadDomainStore, mutateDomain, broadcastSse, dataDir: DATA_DIR });
  registry ||= createRegistry({ loadDomainStore, mutateDomain, broadcastSse, onDelete: (id) => { avatars.drop(id); return dropAgentData(id); } });
  settings ||= createSettings({ dataDir: DATA_DIR, loadDomainStore, broadcastSse, onChange: (m) => workspace?.permChanged(m), onUiChange: () => workspace?.uiChanged() }); // 권한 모드·생성형 UI 설정을 바꾸면 쉬는 대화 세션을 끝냄 (다음 말부터 새 모드·지시)
  media ||= createMedia({ dataDir: DATA_DIR });
  workspace ||= createWorkspace({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir: DATA_DIR, registry, permMode: () => settings.permissionMode(), uiPrefs: () => settings.ui(), onDropConvs: (ids) => media.dropConvs(ids) });
  projects ||= createProjects({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir: DATA_DIR, workspace });
  blocks ||= createBlocks({ loadDomainStore, mutateDomain, broadcastSse, dataDir: DATA_DIR }); // 연결 블록 (설치 블록·연결도)
  workflows ||= createWorkflows({ loadDomainStore, mutateDomain, broadcastSse, sendSseTo, dataDir: DATA_DIR, workspace, projects: projects.tools, blocks, onDelete: (id) => wfchat?.drop(id) });
  pins ||= createPins({ loadDomainStore, mutateDomain, sendSseTo, blocks });
  wfCatalog ||= createWfCatalog({ loadDomainStore, mutateDomain, sendSseTo, dataDir: DATA_DIR }); workspace.setWfPacks(wfCatalog.find); // Workflows 목록·바로 써보기 (11-27)
  wfHelper ||= createWfHelper({ dataDir: DATA_DIR, loadDomainStore, packs: wfCatalog.all }); // Workflow 도우미 (11-27 I)
  wfCommunity ||= createWfCommunity({ dataDir: DATA_DIR, loadDomainStore }); // Community (11-27 J, 읽기 전용 목록 + 내려받기)
  wfchat ||= createWfChat({ dataDir: DATA_DIR, loadDomainStore, blocks });
  apps ||= createApps({ loadDomainStore, dataDir: DATA_DIR, workspace });
  plugins ||= createPlugins({ dataDir: DATA_DIR });
  if (!registry.toolsSet) { workspace.setTools(createAppTools({ loadDomainStore, port: () => PORT, projects: projects.tools, media, ui: () => settings.ui(), dataDir: DATA_DIR, propose: (x) => workspace.propose(x) })); registry.toolsSet = true; }
  return http.createServer(async (req, res) => {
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

    try {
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

      if (await appUpdate.route(req, res, url, { sendJson })) return; // 새 버전 알림 (11-27, 자동 설치 없음)
      if (req.method === 'GET' && url.pathname === '/api/app/info') { sendJson(res, 200, { ok: true, dataDir: DATA_DIR }); return; } // 설정 화면: 데이터 폴더 표시

      if (await apps.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 1024 * 1024), sendJson })) return; // 앱 목록·파일·통로 (저장 1회 1MB, 전체 5MB) · 앱 설치 zip만 30MB
      if (await avatars.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, AVATAR_BODY_MAX), sendJson })) return; // 사진 5MB (base64)
      if (await blocks.canvasRoute(req, res, url, { readJsonBody, sendJson })) return; // 보드 목록·만들기·옮기기(agent 소속). workspace.route보다 먼저 (PUT은 agentId만 처리하고 넘김)
      if (await pins.route(req, res, url, { readJsonBody, sendJson })) return;
      if (await wfCatalog.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 16 * 1024), sendJson })) return;
      if (await wfHelper.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 8 * 1024), sendJson })) return;
      if (await wfCommunity.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 8 * 1024), sendJson })) return;
      if (await plugins.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 16 * 1024), sendJson })) return; // 플러그인 화면 (바꾸기는 사람·바탕화면 앱만)
      if (await settings.route(req, res, url, { readJsonBody, sendJson })) return; // 권한 모드·생성형 UI 설정 (사람만)
      if (await media.route(req, res, url, { sendJson })) return; // 생성형 UI 사진 GET /api/media/<id>
      if (await claudeInfo.route(req, res, url, { sendJson })) return; // 입력칸 아래 줄: 모델·생각 깊이·명령·사용량 (11-27)
      if (await workspace.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 2 * 1024 * 1024), sendJson })) return; // 대화 승인·대화 읽기 권한
      if (await blocks.route(req, res, url, { readJsonBody: (r, max) => readJsonBody(r, max || 256 * 1024), sendJson })) return; // 블록 가져오기(zip·HTML)만 30MB
      if (await wfchat.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 64 * 1024), sendJson })) return; // workflows.route보다 먼저 (본문을 먼저 읽음)
      if (await workflows.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 512 * 1024), sendJson })) return;
      if (await projects.route(req, res, url, { readJsonBody: (r) => readJsonBody(r, 15 * 1024 * 1024), sendJson })) return; // 자료 파일(base64, 10MB) 때문에 본문 상한 15MB
      if (await registry.route(req, res, url, { readJsonBody, sendJson })) return;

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
      const status = err.statusCode || (err.message?.startsWith('INVALID_') ? 400 : 500);
      sendJson(res, status, { ok: false, error: err.message || 'INTERNAL_ERROR', ...(err.reason ? { reason: String(err.reason) } : {}) });
    }
  });
}

// Start server if invoked directly
if (path.resolve(process.argv[1] || '') === __filename) {
  const srv = createAppServer();
  srv.listen(PORT, '127.0.0.1', () => { // 이 PC에서만 접속
    console.log(`[Acora Agent] Listening on http://localhost:${PORT} (data: ${DATA_DIR})`);
    // 시작 때 살아 있는 AI 프로세스는 없음 → 남은 승인 대기(pending)는 처리 불가라 만료로 정리 + 오래된 기록 줄임 (pruneApprovals: 처리된 것 7일 안 200개, detail 없앰). 바꿀 것이 있을 때만 디스크 쓰기 1회
    loadDomainStore().then((d) => { const list = d.approvals || [];
      const dirty = list.some((a) => a.status === 'pending' || 'detail' in a) || pruneApprovals(list).length !== list.length;
      return dirty && mutateDomain((draft) => {
        const now = new Date().toISOString();
        for (const a of draft.approvals || []) if (a.status === 'pending') { a.status = 'expired'; a.resolvedAt = now; }
        draft.approvals = pruneApprovals(draft.approvals);
      }); }).catch((e) => console.error('[approvals]', e?.message || e));
    workflows.migrate().then((r) => r.moved.length && console.log(`[workflows] 이전 끝: Automation ${r.moved.length}개에 소속 agent를 붙임`)); // agentId 없는 옛 Workflow → 주인의 agent (이 데이터 폴더만)
    blocks.migrateCanvases().then((r) => r.moved.length && console.log(`[blocks] 보드 이전 끝: 보드 ${r.moved.length}개에 소속 agent를 붙임`)); // agentId 없는 보드 → 주인의 기본agent (Workflow 이전과 같은 규칙)
    armAutoExit(); // 창이 끝내 안 열려도 서버가 남지 않게
  });
  // 바탕화면 앱(Electron)이 IPC로 'quit'을 보내면 AI 프로세스를 정리하고 끝냄
  const quitApp = () => { workspace?.quit(); workflows?.quit(); setTimeout(() => process.exit(0), 1000); };
  process.on('message', (m) => { if (m === 'quit') quitApp(); });
  process.on('disconnect', quitApp); // Electron이 죽어 IPC가 끊기면 서버·AI 프로세스도 정리 (고아 방지)
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { workspace?.quit(); workflows?.quit(); process.exit(0); });
}
