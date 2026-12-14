// 올리기 목록·임시 저장·AI 양식 도구 시험 (v9 F1·G1·G2, Claude 안 씀, Supabase 안 씀)
// D1 목록 규칙 하나: AI가 보여 준 판(글 조각 workflow)도 보임 · 빈칸만 채워 시작한 판 = 원본 줄로 합침 · 단계를 고친 판 = 따로 · AI 할 일 계획·남의 대화 = 안 보임 · 최신순
// D2 임시 저장 rev: base = 지금 rev면 저장(rev +1) · 다르면 409 DRAFT_CHANGED (덮지 않음)
// D3 AI 도구 workflow_upload_draft: 임시 저장에 씀(rev +1, author 없음) · planId 없음 = 이 대화의 가장 최근 판 · 남의 대화 판 거절 · 대화에 [올리기 창 열기] 카드(msg.wfUpload)
// 사용: node tests/wf_drafts_api.mjs   (포트 PORT=4315 기본, 임시 폴더)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import osx from '../shared/os.cjs';
import { seedStore, readStore } from './seed.mjs';
import { createWfCommunity } from '../server/wfcommunity.mjs';
import { createAppTools, AUTO_TOOLS } from '../server/agents/apptools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const DIR = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-wfdrafts-test');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });

// 판 하나: 빈칸 1 + 단계 글. fill = 빈칸에 값 · name = 단계 이름
const P = ({ fill = '', name = '모으기' } = {}) => ({ nodes: [{ id: 's', kind: 'start', items: [], pos: { x: 0, y: 0 } },
  { id: 'a', kind: 'step', name, items: [{ type: 'blank', label: '폴더', text: fill }, { type: 'query', text: '파일을 모은다' }], pos: { x: 300, y: 0 } }], edges: [{ from: ['s', 'out'], to: ['a', 'in'] }] });
const T = (m) => new Date(Date.UTC(2026, 11, 4, 0, m)).toISOString();
await seedStore(DIR, {
  people: [{ handle: '@나', name: '나' }, { handle: '@동료', name: '동료' }],
  convs: [
    { id: 'CV-1', owner: '@나', title: '하나', createdAt: T(0), updatedAt: T(9),
      plans: [{ id: 'PLAN-filled', nodes: P({ fill: 'C:/내 폴더' }).nodes, edges: P().edges, createdAt: T(2) }, // 빈칸만 채워 시작 → AI 판 줄로 합침
        { id: 'PLAN-edited', nodes: P({ name: '고친 단계' }).nodes, edges: P().edges, createdAt: T(3) }, // 단계를 고침 → 따로
        { id: 'PLAN-todo', by: 'claude', nodes: P({ name: '할 일' }).nodes, edges: [], createdAt: T(4) }] }, // AI 할 일 계획 → 안 보임
    { id: 'CV-2', owner: '@나', title: '둘', createdAt: T(0), updatedAt: T(0), plans: [] },
    { id: 'CV-3', owner: '@동료', title: '남', createdAt: T(0), updatedAt: T(0), plans: [{ id: 'PLAN-other', nodes: P({ name: '남의 것' }).nodes, edges: P().edges, createdAt: T(5) }] },
  ],
  messages: [{ id: 'MSG-ai', channelId: 'conv:CV-1', author: 'AI', authorType: 'agent', text: '', createdAt: T(1), parts: [{ type: 'workflow', title: '모으기', plan: P() }] },
    { id: 'MSG-human', channelId: 'conv:CV-1', author: '나', authorType: 'human', text: '', createdAt: T(1), parts: [{ type: 'workflow', title: '사람 글', plan: P({ name: '사람 글 조각' }) }] }],
});

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'),
  LLM_PREWARM: '0', CLAUDE_BIN: path.join(DIR, 'no-claude.exe'), APP_AUTO_EXIT_MS: '0', WORKFLOW_AGENT_MOCK: '1', ACORA_SUPABASE_URL: '', ACORA_SUPABASE_ANON_KEY: '' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const draftOf = async (planId) => (await api('GET', `/api/wf-community/draft?as=%40나&planId=${planId}`)).body.draft;

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }

  // D1 목록 규칙 하나
  const dr = (await api('GET', '/api/wf-community/drafts?as=%40나')).body.drafts || [], ids = dr.map((x) => x.planId);
  log('D1 목록 = AI 판 보임 · 빈칸 판 합침 · 고친 판 따로', ids.join() === 'PLAN-edited,MSG-ai-w0' && dr[1].convId === 'CV-1' && dr[1].steps.join() === '모으기' && dr[1].plan.nodes.length === 2, ids.join());

  // D2 rev
  const s1 = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: 'MSG-ai-w0', fields: { title: '처음' }, readme: '', base: 0 });
  const s2 = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: 'MSG-ai-w0', fields: { title: '덮어쓰기' }, readme: '', base: 0 });
  const g2 = await draftOf('MSG-ai-w0');
  const s3 = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: 'MSG-ai-w0', fields: { title: '이어 씀', time: { min: 25, max: 40 } }, readme: '', base: g2?.rev });
  const g3 = await draftOf('MSG-ai-w0');
  log('D2 임시 저장 rev · 다르면 409', s1.body.rev === 1 && s2.status === 409 && s2.body.error === 'DRAFT_CHANGED' && g2?.fields.title === '처음' && s3.body.rev === 2 && g3?.fields.title === '이어 씀' && JSON.stringify(g3.fields.time) === '{"min":25,"max":40}',
    `${s1.status}/${s1.body.rev} ${s2.status} ${g2?.fields.title} ${s3.status} ${JSON.stringify(g3?.fields)}`);

  // D3 AI 도구 (서버 밖 같은 데이터 폴더: 임시 저장 = 파일 · 목록 = 도메인 저장소)
  const wf = createWfCommunity({ dataDir: DIR, loadDomainStore: () => readStore(DIR), mutateDomain: async () => ({}), sendSseTo: () => {}, url: '', key: '' });
  const shown = [];
  const tools = createAppTools({ loadDomainStore: () => readStore(DIR), port: () => PORT, projects: {}, show: async (x) => { shown.push(x); return 'MSG-card'; }, wfDraft: (x) => wf.aiDraft(x) });
  const ag = { id: 'AG-x', name: '시험', owner: '@나' };
  const call = async (convId, args) => (await tools(ag, { convId })({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'workflow_upload_draft', arguments: args } })).result;
  const t1 = await call('CV-1', { title: 'AI가 채움', summary: '한 줄', types: ['ops'], time: { max: 40 }, readme: '## 활용 목적\nAI' });
  const g4 = await draftOf('PLAN-edited'); // planId 없음 = 이 대화의 가장 최근 판
  const t2 = await call('CV-1', { planId: 'PLAN-other', title: '남의 것' }), t3 = await call('CV-2', { title: '판 없음' });
  const stale = await api('PUT', '/api/wf-community/draft', { as: '@나', planId: 'PLAN-edited', fields: { title: '창' }, readme: '', base: 0 }); // 창이 읽은 뒤 AI가 씀 → 409
  log('D3 AI 도구 → 임시 저장 · 카드 · 거절', !t1.isError && g4?.fields.title === 'AI가 채움' && g4.rev === 1 && JSON.stringify(g4.fields.time) === '{"max":40}' && !('author' in g4.fields) && g4.readme === '## 활용 목적\nAI'
    && shown.length === 1 && shown[0].convId === 'CV-1' && shown[0].wfUpload?.planId === 'PLAN-edited' && t2.isError && t3.isError && stale.status === 409 && AUTO_TOOLS.includes('workflow_upload_draft'),
    `${t1.content?.[0]?.text} ${JSON.stringify(g4)} ${shown.length} ${t2.isError}/${t3.isError} ${stale.status}`);
} catch (e) { log('예외', false, e.stack); }
finally { osx.killTree(srv, { wait: true }); } // 기다림: 안 기다리는 taskkill이 도는 중에 process.exit하면 Windows에서 libuv 단언 실패(async.c)로 끝남 코드가 깨짐

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
if (pass !== results.length && srvLog) console.log(srvLog.slice(-1500));
process.exit(pass === results.length ? 0 : 1);
