// 공식 workflow 실측 (H단계, 진짜 Claude — 주인 승인 후에만): node workflows/measure.mjs <입력 폴더> <기록 폴더> [id,id…] [회차]
// 방식: 시험 서버 1개(포트 4316, 임시 데이터 폴더)를 진짜 claude로 띄우고, 사람이 하는 그대로 API를 부름
//   agent 만들기 → 새 대화 → 바로 써보기(wf-start) → 빈칸 채우기 → [이대로 시작](plan + fromMsg) → 확인 지점은 바로 [계속] → 끝날 때까지 기다림
// 잰 것: 시작~끝 벽시계 시간(확인 지점에서 기다린 시간 뺌) · 단계별 시간(단계 답 글 시각) · 끝 상태 · 결과 글(품질 점검용)
// 권한: 승인 카드에 막히지 않게 AGENT_PERMISSION_MODE=bypassPermissions (입력은 임시 폴더 복사본만 씀). 모델·생각 깊이 = 주인 Claude Code 기본값
// 안전: 남은 메모리 900MB 미만이면 멈춤
import { spawn } from 'node:child_process';
import { seedStore } from '../tests/seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const [IN, OUT, ONLY, ROUND = '1'] = process.argv.slice(2);
if (!IN || !OUT) throw new Error('사용: node workflows/measure.mjs <입력 폴더> <기록 폴더> [id,…] [회차]');
const PORT = 4316, BASE = `http://127.0.0.1:${PORT}`, ME = '@나';
const DATA = path.join(os.tmpdir(), `acora-measure-${ROUND}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
await seedStore(DATA, { people: [{ handle: ME, name: '나' }] });

// 회차마다 입력 복사본 (폴더를 만드는 workflow가 다음 회차에 영향 없게)
const WORK = path.join(OUT, `inputs-r${ROUND}`);
fs.rmSync(WORK, { recursive: true, force: true }); fs.cpSync(IN, WORK, { recursive: true });
const P = (...x) => path.join(WORK, ...x);
const BLANKS = {
  'acora.meeting-todo': { 회의록: P('회의록_0710.txt') },
  'acora.doc-summary': { 문서: P('유지보수_계약서.pdf') },
  'acora.folder-plan': { 폴더: P('업무폴더'), '업무 종류': '1인 소프트웨어 회사 운영 (계약·재무·고객·마케팅)' },
  'acora.duplicate-report': { 폴더: P('중복시험') },
  'acora.receipt-expense': { '영수증 폴더': P('영수증'), 기간: '2026년 7월' },
  'acora.morning-brief': { '보유 종목': '삼성전자, SK하이닉스, 현대차, NVIDIA, Apple' },
  'acora.company-memo': { 회사명: 'LG이노텍' },
  'acora.market-blog': { 주제: '미국 금리', '지난 글 (선택)': '' },
};
const ids = ONLY ? ONLY.split(',') : Object.keys(BLANKS);

const freeMb = () => Math.round(os.freemem() / 1048576);
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DATA, ACORA_HOME: path.join(DATA, 'home'),
  LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', AGENT_PERMISSION_MODE: 'bypassPermissions', WORKFLOW_AGENT_MOCK: '' } });
let srvLog = ''; srv.stderr.on('data', (d) => { srvLog = (srvLog + d).slice(-20000); }); srv.stdout.on('data', (d) => { srvLog = (srvLog + d).slice(-20000); });
const api = async (method, p, body) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${p} ${r.status} ${JSON.stringify(j).slice(0, 300)}`); return j;
};

async function runOne(id) {
  const agent = (await api('POST', '/api/agents', { as: ME, name: `측정${id.split('.')[1].replace(/-/g, '')}` })).agent;
  const conv = (await api('POST', '/api/convs', { as: ME, projectId: agent.id })).conv;
  const msg = (await api('POST', `/api/convs/${conv.id}/wf-start`, { as: ME, id })).message;
  const fill = BLANKS[id];
  const plan = { ...msg.wfStart.plan, nodes: msg.wfStart.plan.nodes.map((n) => ({ ...n, items: n.items.map((it) => (it.type === 'blank' && fill[it.label] !== undefined ? { ...it, text: fill[it.label] } : it)) })) };
  const t0 = Date.now(); let paused = 0, conts = 0, status = 'running', last = null, err = '';
  await api('POST', `/api/convs/${conv.id}/plan`, { as: ME, plan, fromMsg: msg.id });
  while (Date.now() - t0 < 30 * 60000) {
    if (freeMb() < 900) { err = `메모리 부족 ${freeMb()}MB`; await api('POST', `/api/convs/${conv.id}/plan/stop`, { as: ME }).catch(() => {}); break; }
    await sleep(3000);
    last = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`);
    status = last.conv.run?.status;
    if (status === 'paused') { const tp = Date.now(); await api('POST', `/api/convs/${conv.id}/plan/continue`, { as: ME }); paused += Date.now() - tp; conts++; continue; }
    if (status !== 'running') break;
  }
  const wall = Date.now() - t0 - paused;
  last = await api('GET', `/api/convs/${conv.id}/messages?as=${encodeURIComponent(ME)}`);
  const agentMsgs = last.messages.filter((m) => m.authorType === 'agent' && !m.wfStart);
  const steps = (last.conv.run?.done || []).map((d) => ({ node: d.nodeId, at: last.messages.find((m) => m.id === d.msgId)?.createdAt }));
  const final = agentMsgs.at(-1)?.text || '';
  const rec = { id, round: +ROUND, status: status || last.conv.run?.status, wallSec: Math.round(wall / 1000), conts, err, startedAt: new Date(t0).toISOString(), steps,
    usedUi: (final.match(/```ui/g) || []).length, finalLen: final.length, approvals: (last.approvals || []).length };
  fs.writeFileSync(path.join(OUT, `${id}.r${ROUND}.json`), JSON.stringify(rec, null, 1));
  fs.writeFileSync(path.join(OUT, `${id}.r${ROUND}.md`), agentMsgs.map((m) => `--- ${m.createdAt}\n${m.text}`).join('\n\n'));
  console.log(`${id} r${ROUND}: ${rec.status} ${rec.wallSec}s ui=${rec.usedUi} ${err}`);
  await api('DELETE', `/api/agents/${agent.id}?as=${encodeURIComponent(ME)}`).catch(() => {}); // 세션 프로세스 끝냄 (메모리)
  for (let i = 0; i < 20 && freeMb() < 1500; i++) await sleep(1000);
  return rec;
}

try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  for (const id of ids) {
    if (freeMb() < 1500) { console.log(`남은 메모리 ${freeMb()}MB — 시작 안 함 (${id})`); continue; }
    try { await runOne(id); } catch (e) { console.log(`${id} r${ROUND}: 오류 ${e.message}`); fs.writeFileSync(path.join(OUT, `${id}.r${ROUND}.json`), JSON.stringify({ id, round: +ROUND, status: 'error', err: e.message })); }
  }
} finally {
  srv.kill();
  fs.writeFileSync(path.join(OUT, `server.r${ROUND}.log`), srvLog);
}
