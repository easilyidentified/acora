// 사람·프로젝트(agent) 등록과 AI 프로세스 상한. 협업툴 hub.mjs에서 채널 agent·총괄 AI를 빼고 남긴 부분
// API: GET /api/org, POST /api/agents, PATCH|DELETE /api/agents/:id (PATCH {as, name?, role?, folder?, instructions?, schedule?, visibility?, cover?, coverY?})
// agent 지우기 (B3b): 딸린 Automation·대화·아티팩트를 함께 지움 (server.mjs beforeAgentDelete·afterAgentDelete, 종류마다 하나뿐인 지우기 함수). agent 폴더는 저장소가 HOME\.deleted로
import { humanOnly } from '../uisecret.mjs';
import { checkFolder } from './workfolder.mjs';
import crypto from 'node:crypto';
import { t } from '../../shared/i18n/index.mjs';
import { badName, NAME_MAX } from '../../shared/names.mjs';

const MAX_PROCS = +(process.env.AGENT_MAX_PROCS || 4); // 대화 세션 합계
const makeId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });

// agent 이름 규칙 = shared/names.mjs badName 하나 (Community 닉네임과 같은 규칙, v19 A3). 사람·agent 이름과 겹치면 안 됨
const NAME_BAD = () => t('registry.err.nameBad'), NAME_TAKEN = () => t('registry.err.nameTaken'); // 읽을 때 지금 언어
export const agentNameTaken = (d, n) => (d.agents || []).some((a) => a?.name === n) || (d.people || []).some((x) => x?.name === n);
// 빈 이름 찾기: base(규칙에 안 맞으면 fallback)에서 시작해 겹치면 base2, base3 … (20자 안에 들도록 앞을 자름). 새agent·기본agent·대화에서 만든 agent가 같이 씀
export function freeAgentName(d, base, fallback = 'agent') {
  const b = badName(base) ? fallback : base;
  let name = b; for (let i = 2; badName(name) || agentNameTaken(d, name); i++) name = b.slice(0, NAME_MAX - String(i).length) + i;
  return name;
}
// 저장소 초안 d에 agent 하나 추가 (mutateDomain 안에서 부름). 이름은 미리 검사한 것
export function addAgent(d, { name, owner, role = '', folder = '', visibility = 'public', ...extra }) {
  if (agentNameTaken(d, name)) throw err(409, 'AGENT_NAME_TAKEN', NAME_TAKEN());
  const a = { id: makeId('AG'), name, owner, role: String(role || '').slice(0, 200), folder: String(folder || '').trim(),
    visibility: visibility === 'private' ? 'private' : 'public', createdAt: new Date().toISOString(), ...extra };
  (d.agents ||= []).push(a); return a;
}

export function createRegistry({ loadDomainStore, mutateDomain, broadcastSse, store, beforeDelete = null, onDelete = null }) { // store = 저장소 (작업 폴더 검사 checkFolder: 데이터 폴더 안 거절) // beforeDelete(id): 주인 확인 뒤·지우기 전 (백업·딸린 것) · onDelete(id): agent를 지운 뒤 (예: 프로필 사진 avatars.drop)
  let ext = { count: () => 0, evictIdle: () => false, killAgent: async () => {}, agentBusy: () => false }; // 세션을 가진 모듈(Agent 작업공간)이 share()로 넣어 줌
  // 상한에 닿으면 놀고 있는 세션부터 끝내 자리를 만듦. 그래도 없으면 false
  const room = () => {
    while (ext.count() >= MAX_PROCS) if (!ext.evictIdle()) return false;
    return true;
  };

  const mutate = async (mutation, fn) => {
    const { domain, result } = await mutateDomain(fn);
    broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'agent-registry', mutation, entity: result });
    return result;
  };
  const who = (d, as) => { if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS'); return as; }; // 로그인 없음: 등록된 사람만
  const orgView = (d, as) => {
    const vis = (d.agents || []).filter((a) => a.owner === as || a.visibility !== 'private');
    const privateCount = {};
    for (const a of d.agents || []) if (a.owner !== as && a.visibility === 'private') privateCount[a.owner] = (privateCount[a.owner] || 0) + 1;
    return { people: (d.people || []).map((p) => ({ ...p, privateCount: privateCount[p.handle] || 0 })), agents: vis };
  };

  // 처리했으면 true
  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname;
    if (req.method === 'GET' && p === '/api/org') {
      sendJson(res, 200, { ok: true, ...orgView(await loadDomainStore(), url.searchParams.get('as') || '') }); return true;
    }
    if (req.method === 'POST' && p === '/api/agents') {
      const b = await readJsonBody(req);
      const given = String(b.name || '').trim(); // 비우면 기본 이름 '새에이전트'(겹치면 새에이전트2, 3 …) → agent 페이지에서 이름 바꿈
      if (given && badName(given)) throw err(400, 'INVALID_AGENT_NAME', NAME_BAD());
      const folder = checkFolder(store, b.folder); // 작업 폴더 (''= 기본). 쓸 때와 같은 검사 (workfolder.mjs)
      const agent = await mutate('AGENTS_UPDATED', (d) => {
        const name = given || freeAgentName(d, '새에이전트');
        return addAgent(d, { name, owner: who(d, b.as), role: b.role, folder, visibility: b.visibility });
      });
      sendJson(res, 201, { ok: true, agent }); return true;
    }
    const am = p.match(/^\/api\/agents\/([^/]+)$/);
    if (am && (req.method === 'PATCH' || req.method === 'DELETE')) {
      const b = await readJsonBody(req); // DELETE도 {as} 본문 가능 (없으면 ?as=)
      const rename = typeof b.name === 'string' ? b.name.trim() : null; // 이름 바꾸기 (화면 agent 페이지). 대화·세션·Workflow는 id로 이어져 따로 고칠 것 없음
      if (rename !== null && badName(rename)) throw err(400, 'INVALID_AGENT_NAME', NAME_BAD());
      const folder = req.method === 'PATCH' && typeof b.folder === 'string' ? checkFolder(store, b.folder) : null; // 작업 폴더 바꾸기 (''= 기본 폴더로): 쓸 때와 같은 검사 (workfolder.mjs folderProblem)
      if (req.method === 'DELETE') humanOnly(req); // agent 지우기는 딸린 대화·Automation·아티팩트까지 지움 → 사람(Acora 화면)만 (대화 지우기와 같은 규칙)
      const self = req.headers['x-agent-id']; // agent 도구가 보낸 요청: 자기 것만 (역할·일정·지침 모두 페르소나·매일 실행에 들어감. 기본 비서 'assistant'는 어떤 프로젝트도 못 고침)
      if (self && self !== am[1]) throw err(403, 'NOT_SELF');
      // agent 폴더 이름이 바뀌거나 지워지면(.deleted로 옮김) 그 폴더를 작업 폴더로 쓰는 세션을 먼저 끝냄 (Windows는 쓰는 중인 폴더 이름을 못 바꿈). 일하는 중이면 이름 바꾸기는 거절
      const before = (await loadDomainStore()).agents?.find((a) => a.id === am[1] && a.owner === (b.as || url.searchParams.get('as')));
      const moving = folder !== null && folder !== (before?.folder || ''); // 작업 폴더가 바뀜 = 세션 cwd가 바뀜 → 이름 바꾸기와 같은 규칙 (사람만 · 일하는 중 거절 · 세션 끝냄)
      if (moving) humanOnly(req);
      if (before && (req.method === 'DELETE' || (rename !== null && rename !== before.name) || moving)) {
        if (req.method === 'PATCH' && ext.agentBusy?.(am[1])) throw err(409, 'AGENT_BUSY', moving ? t('registry.err.busyMoveFolder') : t('registry.err.busyRename'));
        if (req.method === 'DELETE') await beforeDelete?.(am[1]); // 실패(백업 등)면 지우지 않음
        await ext.killAgent?.(am[1]);
      }
      const agent = await mutate('AGENTS_UPDATED', (d) => {
        const as = who(d, b.as || url.searchParams.get('as'));
        const i = (d.agents || []).findIndex((a) => a.id === am[1]);
        if (i < 0) throw err(404, 'AGENT_NOT_FOUND');
        if (d.agents[i].owner !== as) throw err(403, 'NOT_OWNER');
        if (req.method === 'DELETE') return d.agents.splice(i, 1)[0]; // 옛 연결도 Automation·보드(11-28 제거)는 막지 않음: 저장소에 남아도 화면이 없어 지울 수 없으니
        if (rename !== null && rename !== d.agents[i].name) { if (agentNameTaken(d, rename)) throw err(409, 'AGENT_NAME_TAKEN', NAME_TAKEN()); d.agents[i].name = rename; }
        if (typeof b.instructions === 'string' && b.instructions.length > 8000) throw err(400, 'INVALID_TEXT'); // 지침은 자르지 않고 거절 (PUT …/instructions와 같은 규칙, 조용히 잘리면 뒷부분 잃음)
        for (const k of ['role', 'instructions']) if (typeof b[k] === 'string') d.agents[i][k] = k === 'role' ? b[k].slice(0, 200) : b[k];
        if (folder !== null) d.agents[i].folder = folder;
        if (b.schedule === null) delete d.agents[i].schedule;
        else if (b.schedule && /^\d{2}:\d{2}$/.test(b.schedule.daily)) d.agents[i].schedule = { daily: b.schedule.daily, prompt: String(b.schedule.prompt || '').slice(0, 2000) };
        if (b.cover === '' || b.cover === null) delete d.agents[i].cover; // 커버 색 (화면 ProjectPage COVERS 키). 사진(coverV)이 있으면 사진이 먼저
        else if (typeof b.cover === 'string' && /^g[1-9]$/.test(b.cover)) d.agents[i].cover = b.cover;
        if (Number.isFinite(b.coverY)) d.agents[i].coverY = Math.round(Math.min(100, Math.max(0, b.coverY))); // 커버 사진 세로 위치 %
        if (b.visibility) d.agents[i].visibility = b.visibility === 'private' ? 'private' : 'public';
        return d.agents[i];
      });
      if (req.method === 'DELETE') ext.killAgent?.(agent.id); // 작업 폴더가 바뀌면 세션은 위에서 끝냄 (바꾸기 전)
      if (req.method === 'DELETE') try { await onDelete?.(agent.id); } catch (e) { console.error('[registry] onDelete', e.message); }
      sendJson(res, 200, { ok: true, agent }); return true;
    }
    return false;
  }

  return { route, room, share: (x) => { ext = x; } };
}
