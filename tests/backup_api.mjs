// 데이터 모양 바꾸기 직전 사본 시험 (12-14: 매일 전체 백업 없앰, server/backup.mjs). 임시 폴더만 (실제 %APPDATA%·문서 폴더 안 건드림)
// K0 자리 = 데이터 폴더 옆 backups (ACORA_BACKUP_DIR가 있으면 그것)
// K1 사본 = data(맨 위 electron/·run/·안의 백업 폴더·안의 HOME 제외) + home(작업 폴더 files\·agents\*\files\·.deleted\ 제외) · 표시 파일 · 이름 YYYY-MM-DD_HHMM
// K2 링크(정션)는 따라가지 않음: 데이터·홈 안 정션의 대상 파일은 안 복사, 대상 그대로
// K3 앞서 있던 사본 지우지 않음 (옛 매일 백업 7개 넘어도 그대로) · 같은 분 두 번째 = -2
// K4 임시 이름 → 다 쓰면 이름 바꿈: 중간 실패(디스크 가득 흉내) = 반쪽 폴더 없음 · 잠긴 파일(EBUSY) = 건너뛰고 셈
// K6 서버: 시작 때 백업 안 함 · /api/backup 없음 (404)
// 사용: node tests/backup_api.mjs   (PORT=4315 기본, TEST_DIR로 임시 폴더 지정)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createBackup, rmSafe, MARK } from '../server/backup.mjs';
import osx from '../shared/os.cjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315), BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4200 || !(PORT >= 4300 && PORT < 4400)) throw new Error('시험 포트는 4300번대만');
const T = process.env.TEST_DIR || path.join(os.tmpdir(), 'acora-backup-test');
await rmSafe(T); fs.mkdirSync(T, { recursive: true }); // 정션이 남아 있어도 안으로 안 들어가는 지우기
const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${ok ? '' : detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const put = (p, s = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const has = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const ls = (d) => { try { return fs.readdirSync(d).sort(); } catch { return []; } };

// 깔기: 데이터 · 홈 · 바깥(정션 대상)
const DATA = path.join(T, 'data'), HOME = path.join(T, 'home'), OUT = path.join(T, 'outside'), BK = path.join(T, 'backups');
put(path.join(DATA, 'state.json'), '{}'); put(path.join(DATA, 'convs', 'c1.json'), '{"id":"c1"}');
put(path.join(DATA, 'electron', 'Cache', 'big.bin')); put(path.join(DATA, 'run', 'skills', 's.md'));
put(path.join(DATA, 'deep', 'run', 'keep.txt')); // 맨 위가 아닌 run/은 그대로
put(path.join(HOME, 'agents', 'a1', 'agent.json'), '{"id":"a1"}'); put(path.join(HOME, '.deleted', 'old', 'x.txt')); // .deleted = 지운 것 사본 → 백업 안 함 (점검 G6)
put(path.join(HOME, 'agents', 'a1', 'automations', 'w.json'), '{}'); put(path.join(HOME, 'agents', 'a1', 'files', 'big.mp4')); put(path.join(HOME, 'files', 'mine.docx')); // 작업 폴더 = 사용자 파일 → 안 넣음
put(path.join(OUT, 'secret.txt'), 'outside');
fs.symlinkSync(OUT, path.join(DATA, 'link'), 'junction'); fs.symlinkSync(OUT, path.join(HOME, 'agents', 'link'), 'junction');
const NESTED = path.join(DATA, 'backups-in'), NHOME = path.join(DATA, 'home-in'); // 데이터 안에 든 백업 폴더·HOME (시험 서버 모양)
put(path.join(NHOME, 'h.txt'));

let clock = new Date(2026, 11, 1, 9, 5).getTime();
const now = () => clock;
try {
  const ROOT_DIR = path.parse(process.cwd()).root; // 이 PC의 절대 경로 (Windows C:\ · Mac /)
  const A = path.join(ROOT_DIR, 'x', 'Acora', 'data');
  log('K0 자리 = 데이터 폴더 옆 backups · ACORA_BACKUP_DIR', osx.backupDir({ dataDir: A, env: {} }) === path.join(ROOT_DIR, 'x', 'Acora', 'backups') && osx.backupDir({ dataDir: A, env: { ACORA_BACKUP_DIR: 'Z' } }) === 'Z');
  // K1·K2
  const b = createBackup({ dataDir: DATA, home: HOME, dir: BK, now });
  const r1 = await b.run(), d1 = path.join(BK, '2026-12-01_0905');
  const linkInfo = fs.lstatSync(path.join(DATA, 'link')).isSymbolicLink();
  log('K1 data + home(작업 폴더 뺌) · electron/·run/ 제외 · 표시 파일 · 이름', r1.name === '2026-12-01_0905' && has(path.join(d1, MARK)) && has(path.join(d1, 'data', 'state.json')) && has(path.join(d1, 'data', 'convs', 'c1.json'))
    && !has(path.join(d1, 'data', 'electron')) && !has(path.join(d1, 'data', 'run')) && has(path.join(d1, 'data', 'deep', 'run', 'keep.txt')) && has(path.join(d1, 'home', 'agents', 'a1', 'agent.json')) && !has(path.join(d1, 'home', '.deleted'))
    && has(path.join(d1, 'home', 'agents', 'a1', 'automations', 'w.json')) && !has(path.join(d1, 'home', 'agents', 'a1', 'files')) && !has(path.join(d1, 'home', 'files'))
    && ls(BK).join() === '2026-12-01_0905', JSON.stringify({ r1, bk: ls(BK), data: ls(path.join(d1, 'data')) }));
  log('K2 정션은 따라가지 않음 (대상 파일 안 복사 · 대상 그대로)', linkInfo && r1.links === 2 && !has(path.join(d1, 'data', 'link')) && !has(path.join(d1, 'home', 'agents', 'link'))
    && fs.readFileSync(path.join(OUT, 'secret.txt'), 'utf8') === 'outside' && ls(OUT).join() === 'secret.txt', JSON.stringify({ linkInfo, r1, data: ls(path.join(d1, 'data')) }));
  const bn = createBackup({ dataDir: DATA, home: NHOME, dir: NESTED, now }), rn = await bn.run(), dn = path.join(NESTED, rn.name);
  log('K1b 데이터 안에 든 백업 폴더·HOME = data에서 빠지고 home으로만', !has(path.join(dn, 'data', 'backups-in')) && !has(path.join(dn, 'data', 'home-in')) && has(path.join(dn, 'home', 'h.txt')) && has(path.join(dn, 'data', 'convs', 'c1.json')), JSON.stringify(ls(path.join(dn, 'data'))));
  await rmSafe(NESTED); await rmSafe(NHOME);

  // K3 지우지 않음: 옛 매일 백업(표시 있음) 8개 + 표시 없는 폴더 + 사본 두 번 (같은 분 = -2) → 모두 그대로
  for (let i = 1; i <= 8; i++) put(path.join(BK, `2026-11-0${i}_0300`, MARK), '{}');
  put(path.join(BK, '2000-01-01_0000', 'mine.txt')); put(path.join(BK, 'other', 'x.txt'));
  const r3a = await b.run(), r3b = await b.run(), all3 = ls(BK);
  log('K3 앞서 있던 사본 지우지 않음 · 같은 분 두 번째 = -2', r3a.name === '2026-12-01_0905-2' && r3b.name === '2026-12-01_0905-3' && all3.filter((x) => /^2026-11-/.test(x)).length === 8 && has(d1)
    && has(path.join(BK, '2000-01-01_0000', 'mine.txt')) && has(path.join(BK, 'other', 'x.txt')), JSON.stringify(all3));

  // K4 실패 · 잠긴 파일
  const before = ls(BK).join();
  const failFs = { ...fsp, copyFile: async (s, d) => { if (s.endsWith('c1.json')) throw Object.assign(new Error('no space'), { code: 'ENOSPC' }); return fsp.copyFile(s, d); } };
  clock += 60e3;
  let err = null; try { await createBackup({ dataDir: DATA, home: HOME, dir: BK, now, fs: failFs }).run(); } catch (e) { err = e.code; }
  log('K4 중간 실패 = 반쪽 폴더 없음', err === 'ENOSPC' && ls(BK).join() === before && !ls(BK).some((x) => x.startsWith('.tmp-')), JSON.stringify({ err, bk: ls(BK) }));
  put(path.join(BK, '.tmp-2026-01-01_0000', MARK)); // 앞서 끊긴 임시 폴더
  const busyFs = { ...fsp, copyFile: async (s, d) => { if (s.endsWith('state.json')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fsp.copyFile(s, d); } };
  const r4 = await createBackup({ dataDir: DATA, home: HOME, dir: BK, now, fs: busyFs }).run();
  log('K4b 잠긴 파일 = 건너뛰고 셈 · 나머지 백업 · 끊긴 임시 폴더 정리', r4.skipped === 1 && has(path.join(BK, r4.name, 'data', 'convs', 'c1.json')) && !has(path.join(BK, r4.name, 'data', 'state.json')) && !ls(BK).some((x) => x.startsWith('.tmp-')), JSON.stringify({ r4, bk: ls(BK) }));

  // K6 서버
  const SD = path.join(T, 'srv'), SB = path.join(T, 'srv-backups');
  put(path.join(SD, 'state.json'), '{}');
  const env = { ...process.env, PORT: String(PORT), ACORA_DATA_DIR: SD, ACORA_HOME: path.join(SD, 'home'), ACORA_BACKUP_DIR: SB, LLM_PREWARM: '0', APP_AUTO_EXIT_MS: '0', CLAUDE_BIN: path.join(T, 'no-claude.exe'), CODEX_BIN: path.join(T, 'no-codex.exe') };
  delete env.ACORA_UI_SECRET;
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env });
  let srvLog = ''; srv.stderr.on('data', (d) => { srvLog += d; });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/app/info')).ok) break; } catch {} await sleep(250); }
    const g = await fetch(BASE + '/api/backup'), p = await fetch(BASE + '/api/backup', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: '{}' });
    await sleep(1000); // 옛 자동 백업이 있었다면 시작 직후 돌았을 시간
    log('K6 서버: 시작 때 백업 안 함 · /api/backup 없음', g.status === 404 && p.status === 404 && !ls(SB).some((x) => /^\d{4}-/.test(x)), JSON.stringify({ g: g.status, p: p.status, sb: ls(SB), srvLog: srvLog.slice(-500) }));
  } finally { srv.kill(); await sleep(300); }
} finally {
  await rmSafe(T).catch(() => {});
}
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`);
process.exit(results.every(Boolean) ? 0 : 1);
