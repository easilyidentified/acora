// P2 workflow 판단 시험 (11-28, docs/specs/workflow-quote-v0.md) — 진짜 Claude를 부름 (사용량 발생). run.mjs에 넣지 않음, 주인 승인 뒤 손으로 실행
//   node tests/workflow_eval.mjs [--only w|a] [--skip 앞에서 건너뛸 수] [--n 개수] [--timeout 초]
// 문장 15개: workflow 만들기 10 (w) · Automation 5 (a). 문장마다 새 대화 (앞 맥락 없음), 시험 서버 4315 · 임시 데이터 폴더 · 내 Claude Code 설정 그대로
// 판정: 그 대화에 처음 나타난 행동 — workflow 조각 글(workflow_draft) / Automation 제안(automation_create) / 승인 요청(다른 도구로 일을 해 버림) / 글 답만
// 기준 (이름 판정): w 10개 중 8개 이상 workflow_draft → 이름 workflow 유지. 미만이면 이름 변경 재검토. a는 workflow_draft를 고르면 실패
// 메모리 규칙: 시작 전 1500MB 초과, 도는 중 900MB 미만이면 중단. 문장마다 agent 하나 → 끝나면 agent를 지워 그 claude 프로세스를 끝냄 (대화 지우기 API는 없음)
import { spawn, execFileSync } from 'node:child_process';
import { seedStore } from './seed.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('--only', ''), N = +arg('--n', '99'), SKIP = +arg('--skip', '0'), TIMEOUT = +arg('--timeout', '240') * 1000;
const PORT = +(process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`, ME = '@나'; // TEST_PORT: 다른 시험과 겹치지 않게 (P3)
const freeMB = () => +execFileSync('powershell', ['-NoProfile', '-Command', '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)']).toString().trim();
if (freeMB() <= 1500) { console.error('남은 메모리 1500MB 이하 → 시작 안 함'); process.exit(2); }

const CASES = [
  ['w', '시장 조사를 위한 workflow 짜줘'],
  ['w', '경쟁사 분석 workflow 만들어 줘. 자료 모으고, 부족하면 더 찾고, 표로 정리하는 순서로'],
  ['w', '블로그 글 쓰는 과정을 workflow로 만들어 줘'],
  ['w', '회의록 정리하는 일을 단계로 나눠서 workflow로 짜 줘'],
  ['w', '신규 거래처 실사할 때 쓸 workflow 하나 만들어 줘'],
  ['w', '채용 공고 보고 면접 질문까지 뽑는 workflow 짜줘'],
  ['w', 'workflow로 만들어 줘: 1) 뉴스 검색 2) 중요도 판단 3) 요약'],
  ['w', '리서치하고 리포트까지 쓰는 workflow를 만들어 줘. 리포트 쓰기 전에 내가 확인할 수 있게'],
  ['w', '고객 리뷰 분석 workflow 좀 짜 줘'],
  ['w', '투자 메모 작성 workflow 만들어줘. 재무랑 뉴스는 동시에 조사하고'],
  ['a', '매일 아침 8시에 보유 종목 뉴스를 정리해서 알려 줘'],
  ['a', '매주 월요일 9시에 경쟁사 홈페이지 바뀐 게 있는지 확인하는 걸 자동으로 돌려 줘'],
  ['a', '3시간마다 환율 확인해서 1400원 넘으면 알림 주는 거 만들어 줘'],
  ['a', '이 시장 조사 workflow를 매주 금요일에 자동으로 돌게 해 줘'],
  ['a', '매달 1일에 지난달 경비 정리하는 걸 예약해 줘'],
].filter(([k]) => !ONLY || k === ONLY).slice(SKIP, SKIP + N);

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-wfeval-'));
await seedStore(DIR, ({ version: 1, people: [{ handle: ME, name: '나' }] }));
const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: DIR, ACORA_HOME: path.join(DIR, 'home'), LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', ACORA_RELEASES_REPO: '' };
delete env.WORKFLOW_AGENT_MOCK; delete env.CLAUDE_BIN; delete env.ACORA_API_TOKEN; delete env.ACORA_UI_SECRET;
const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: 'ignore', env });
const kill = () => { try { execFileSync('taskkill', ['/PID', String(srv.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} };
const guard = setInterval(() => { if (freeMB() < 900) { console.error('메모리 900MB 미만 → 중단'); kill(); process.exit(2); } }, 5000); guard.unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (method, p, body) => { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) }); return r.json().catch(() => ({})); };

const out = [];
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
  for (const [kind, text] of CASES) {
    const ag = (await api('POST', '/api/agents', { as: ME, name: `시험${out.length + 1}`, role: '업무 도우미' })).agent;
    const c = (await api('POST', '/api/convs', { as: ME, projectId: ag.id })).conv;
    await api('POST', `/api/convs/${c.id}/messages`, { as: ME, text });
    let got = null; const t0 = Date.now();
    while (!got && Date.now() - t0 < TIMEOUT) {
      await sleep(2000);
      const d = await api('GET', `/api/convs/${c.id}/messages?as=${encodeURIComponent(ME)}`), ms = d.messages || [];
      const wf = ms.find((m) => m.authorType === 'agent' && m.parts?.some((p) => p.type === 'workflow'));
      const au = ms.find((m) => m.proposal?.kind === 'automation_create');
      const ap = (d.approvals || []).find((a) => a.status === 'pending');
      if (wf) got = { act: 'workflow_draft', steps: wf.parts[0].plan.nodes.length };
      else if (au) got = { act: 'automation_create' };
      else if (ap) got = { act: 'approval', tool: ap.tool };
      else if (!d.working && ms.some((m) => m.authorType === 'agent')) got = { act: 'text', text: ms.filter((m) => m.authorType === 'agent').at(-1).text.slice(0, 120) };
    }
    got ||= { act: 'timeout' };
    const ok = kind === 'w' ? got.act === 'workflow_draft' : got.act !== 'workflow_draft' && got.act !== 'timeout';
    out.push({ kind, text, ...got, ok });
    console.log(`${ok ? 'PASS' : 'FAIL'} [${kind}] ${text.slice(0, 30)} → ${got.act}${got.tool ? ' ' + got.tool : ''}${got.steps ? ` (노드 ${got.steps})` : ''}${got.text ? ' | ' + got.text.replace(/s+/g, ' ').slice(0, 100) : ''}`);
    await api('POST', `/api/convs/${c.id}/stop`, { as: ME }).catch(() => {});
    await api('DELETE', `/api/agents/${ag.id}`, { as: ME }).catch(() => {}); // agent를 지우면 그 대화·claude 프로세스도 끝남 (registry → dropAgentData)
  }
} finally { kill(); }
const w = out.filter((x) => x.kind === 'w'), a = out.filter((x) => x.kind === 'a');
const wOk = w.filter((x) => x.ok).length, aOk = a.filter((x) => x.ok).length;
console.log(`\nworkflow ${wOk}/${w.length} (기준 8/10) · Automation ${aOk}/${a.length}`);
console.log(wOk >= Math.ceil(w.length * 0.8) ? '판정: 이름 workflow 유지' : '판정: 이름 변경 재검토');
fs.mkdirSync(path.join(ROOT, 'tests', 'out'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'tests', 'out', `workflow_eval_${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify(out, null, 2));
