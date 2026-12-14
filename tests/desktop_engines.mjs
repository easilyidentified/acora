// 바탕화면 앱 엔진 줄 약속 시험 (S2·C2, Electron·서버·진짜 claude·codex 없음: 가짜 CLI tests/desktop_fakes.mjs + 임시 집)
// D1 Codex 로그인 판정 = 종료 코드만 (글은 stderr, 바뀌어도 판정 같음)
// D2 Codex 찾기: 공식 설치 위치 > npm 네이티브 > PATH · 셔임(.cmd)만 = 쓸 수 없음 · 서버 번역기와 같은 후보(원본 하나)
// D3 Codex 상태·API 키(stdin으로만)·지우기 · 설치(공식 → npm 자리 · 둘 다 실패 · 시간 초과 · 끝났지만 못 찾음)
// D4 Claude는 전과 같음: 상태(auth status JSON·옛 버전은 로그인 파일)·API 키 형식·서버 환경·바뀜 표시
// D5 엔진 목록: 4상태(Claude만·Codex만·둘 다·없음) → 준비됨 판정 · 한 엔진 확인이 죽어도 다른 엔진은 그대로 · D5i 준비됨을 서버에 넘김 (v19 B1)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { makeFakes } from './desktop_fakes.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-deng-'));
const HOME = path.join(tmp, 'home'), APPDATA = path.join(HOME, 'AppData', 'Roaming'), LOCAL = path.join(HOME, 'AppData', 'Local'), BIN = path.join(tmp, 'pathbin');
for (const d of [APPDATA, LOCAL, BIN]) fs.mkdirSync(d, { recursive: true });
const fk = makeFakes(path.join(tmp, 'fakes'));
// 임시 집: 진짜 claude·codex·로그인 파일을 못 찾게 (진짜 ~/.claude · ~/.codex는 건드리지 않음)
// Windows만의 경우(셔임 codex.cmd·확장자 없는 npm 스크립트 무시·.cmd claude)는 Windows에서만, Mac은 같은 약속을 그 운영체제 자리로 (가짜 CLI = sh 껍데기)
const WIN = process.platform === 'win32';
const SYS = WIN ? `${process.env.SystemRoot}\\System32;${process.env.SystemRoot};${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0` : '/usr/bin:/bin';
for (const k of ['CLAUDE_BIN', 'CODEX_BIN', 'ANTHROPIC_API_KEY', 'ACORA_TEST_CODEX_INSTALL_CMD', 'ACORA_TEST_INSTALL_TIMEOUT_MS', 'FAKE_CODEX_WORDS']) delete process.env[k];
Object.assign(process.env, fk.env, { USERPROFILE: HOME, HOME, APPDATA, LOCALAPPDATA: LOCAL, PATH: SYS + path.delimiter + BIN });

const codex = require(path.join(ROOT, 'desktop', 'engines', 'codex.cjs'));
const claude = require(path.join(ROOT, 'desktop', 'engines', 'claude.cjs'));
const { createEngines, anyReady } = require(path.join(ROOT, 'desktop', 'engines', 'index.cjs'));
const { codexBin } = await import('../server/engines/codex/bin.mjs');
const codexPaths = require(path.join(ROOT, 'shared', 'codex-bin.cjs'));

const r = [];
const ok = (cond, name, extra = '') => { r.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await new Promise((x) => setTimeout(x, 50)); } return null; };
const touch = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };
const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`; // sh 따옴표
// 가짜 safeStorage (Electron 없음): 뒤집은 글 = '암호화'
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from([...s].reverse().join('')), decryptString: (b) => [...b.toString()].reverse().join('') };

try {
  // ---------- D1 로그인 판정 ----------
  const ls = codex.loginStatus;
  ok(same(ls({ code: 0, err: 'Logged in using ChatGPT\n' }), { loggedIn: true, apiKey: false, account: 'ChatGPT' }), 'D1a 종료 0 + stderr ChatGPT = 로그인됨');
  ok(same(ls({ code: 0, err: 'API key configured - sk-***\n' }), { loggedIn: false, apiKey: true, account: null }), 'D1b 종료 0 + stderr API key = API 키');
  ok(same(ls({ code: 1, err: 'Not logged in\n' }), { loggedIn: false, apiKey: false, account: null }), 'D1c 종료 1 = 로그인 안 됨');
  ok(ls({ code: 0, err: '' }).loggedIn && ls({ code: 0, err: 'Signed in (new wording)' }).loggedIn && ls({ code: 0, out: 'whatever', err: '' }).loggedIn, 'D1d 글이 없거나 바뀌어도 종료 0 = 로그인됨');
  ok(!ls({ code: 1, err: 'Logged in using ChatGPT' }).loggedIn && !ls({ code: 1, err: 'API key configured' }).apiKey, 'D1e 글이 로그인이라 해도 종료 1 = 안 됨 (글로 판정 안 함)');
  ok(!ls({ code: -1 }).loggedIn && !ls({ code: -1 }).apiKey, 'D1f 시간 초과·실행 실패(-1) = 안 됨');
  ok(ls({ code: 0, out: 'Logged in using ChatGPT', err: '' }).account === 'ChatGPT', 'D1g 글이 stdout으로 와도 읽음');

  // ---------- D2 찾기 ----------
  ok((await codex.findCodex()) === null, 'D2a 아무것도 없음 = null');
  let shim = null;
  if (WIN) {
    touch(path.join(BIN, 'codex')); // npm의 확장자 없는 셸 스크립트
    ok((await codex.findCodex()) === null, 'D2b 확장자 없는 codex는 무시');
    shim = touch(path.join(APPDATA, 'npm', 'codex.cmd'));
    ok((await codex.findCodex()) === shim, 'D2c 셔임(codex.cmd)만 있으면 그것을 찾음');
    process.env.ACORA_TEST_ALLOW_CMD = '';
    const cmdOnly = await codex.checkCodex(shim);
    process.env.ACORA_TEST_ALLOW_CMD = '1';
    ok(cmdOnly.version === null && /codex\.exe/.test(cmdOnly.error || ''), 'D2d 셔임만 = 쓸 수 없음 (한 줄 오류)', JSON.stringify(cmdOnly));
  } else console.log('SKIP D2b·D2c·D2d Windows만 (확장자 없는 npm 스크립트 무시·셔임 codex.cmd). Mac은 셔임 없음 · PATH의 codex가 후보 (desktop_platform M5)');
  // 서버 번역기(codexBin)는 한 번 찾은 것을 기억하므로 하나씩만 두고 견줌. 자리 = 그 운영체제의 공식 설치 위치 · npm 네이티브 · PATH
  const P_PATH = path.join(BIN, WIN ? 'codex.exe' : 'codex'), P_OFF = WIN ? path.join(LOCAL, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe') : path.join(HOME, '.local', 'bin', 'codex');
  const P_NPM = WIN ? path.join(APPDATA, 'npm', 'node_modules', '@openai', 'codex', 'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe')
    : codexPaths.candidates().find((c) => c.startsWith(path.join(tmp, 'lib', 'node_modules'))); // PATH 폴더(BIN) 옆 lib/node_modules 안 네이티브 (꾸러미 표 = desktop_platform M3)
  touch(P_PATH);
  ok((await codex.findCodex()) === P_PATH && codexBin() === P_PATH, 'D2e PATH의 codex.exe (셔임보다 먼저) · 서버도 같은 것');
  fs.rmSync(P_PATH); touch(P_NPM);
  ok((await codex.findCodex()) === P_NPM && codexBin() === P_NPM, 'D2f npm 네이티브 codex.exe · 서버도 같은 것');
  fs.rmSync(P_NPM); touch(P_OFF);
  ok((await codex.findCodex()) === P_OFF && codexBin() === P_OFF, 'D2g 공식 설치 위치 · 서버도 같은 것');
  touch(P_PATH); touch(P_NPM);
  const top = await codex.findCodex(); fs.rmSync(P_OFF);
  ok(top === P_OFF && (await codex.findCodex()) === P_NPM, 'D2g2 순서: 공식 설치 위치 > npm 네이티브 > PATH');
  for (const f of [P_NPM, P_PATH, shim].filter(Boolean)) fs.rmSync(f);
  process.env.CODEX_BIN = fk.codex;
  ok((await codex.findCodex()) === fk.codex && codexBin() === fk.codex, 'D2h CODEX_BIN 직접 지정 (서버와 같음)');

  // ---------- D3 Codex 상태·API 키·설치 ----------
  const cx = codex.setup();
  fk.setCodex('out');
  ok(same(await cx.status(), { installed: true, version: 'codex-cli 9.9.9', loggedIn: false, account: null, apiKey: false, error: null }), 'D3a 설치됨 + 로그인 안 됨', JSON.stringify(await cx.status()));
  fk.setCodex('in');
  ok(same(await cx.status(), { installed: true, version: 'codex-cli 9.9.9', loggedIn: true, account: 'ChatGPT', apiKey: false, error: null }), 'D3b 로그인됨 (ChatGPT)');
  process.env.FAKE_CODEX_WORDS = '1';
  const w = await cx.status();
  delete process.env.FAKE_CODEX_WORDS;
  ok(w.loggedIn && w.account === null, 'D3c 글이 바뀐 버전이어도 로그인됨 (계정 이름만 비어 있음)', JSON.stringify(w));
  fk.setCodex('out');
  ok(same(await cx.apiKey.save('not-a-key'), { ok: false, error: 'API 키 형식이 아님 (sk-로 시작)' }) && fs.readFileSync(fk.codexLog, 'utf8') === '', 'D3d 잘못된 키는 codex를 부르지 않고 거절');
  const KEY = 'sk-test-' + 'Q'.repeat(24);
  const sv = await cx.apiKey.save(KEY), afterKey = await cx.status(), keyLog = fs.readFileSync(fk.codexLog, 'utf8');
  ok(sv.ok && afterKey.apiKey && !afterKey.loggedIn && keyLog.includes(`key ${KEY.length} argv 2`) && !keyLog.includes(KEY), 'D3e API 키 = codex login --with-api-key에 stdin으로만 (명령줄에 키 없음) → 상태 = API 키', keyLog + JSON.stringify(afterKey));
  await cx.apiKey.clear();
  ok(!(await cx.status()).apiKey && fs.readFileSync(fk.codexLog, 'utf8').includes('logout'), 'D3f API 키 지우기 = codex logout');
  cx.login();
  ok(await until(async () => (await cx.status()).loggedIn), 'D3g 로그인 = codex login 실행 (창 없음) → 마치면 로그인됨');
  cx.stop();
  // 설치: 가짜 설치 스크립트 (';' 앞 = 공식 설치 자리, 뒤 = npm 자리). Windows .cmd · Mac .sh (앱이 띄우는 방법 = desktop/engines/util.cjs testScript)
  const INST = path.join(tmp, 'inst'); fs.mkdirSync(INST);
  const target = path.join(INST, path.basename(fk.codex));
  const mk = (name, win, sh) => { const f = path.join(INST, name + (WIN ? '.cmd' : '.sh')); fs.writeFileSync(f, WIN ? ['@echo off', ...win, ''].join('\r\n') : ['#!/bin/sh', ...sh, ''].join('\n')); return f; };
  const good = mk('good', ['echo installing codex', `copy /y "${fk.codex}" "${target}" >nul`, 'exit /b 0'], ['echo installing codex', `cp ${q(fk.codex)} ${q(target)}`, 'exit 0']);
  const bad = mk('bad', ['echo boom 1>&2', 'exit /b 7'], ['echo boom 1>&2', 'exit 7']), noop = mk('noop', ['echo done', 'exit /b 0'], ['echo done', 'exit 0']), hang = mk('hang', ['ping -n 30 127.0.0.1 >nul'], ['sleep 30']);
  process.env.CODEX_BIN = target;
  const runInstall = async (cmds, timeoutMs) => {
    process.env.ACORA_TEST_CODEX_INSTALL_CMD = cmds; if (timeoutMs) process.env.ACORA_TEST_INSTALL_TIMEOUT_MS = String(timeoutMs); else delete process.env.ACORA_TEST_INSTALL_TIMEOUT_MS;
    const seen = [], eng = codex.setup(), job = eng.installer({ ready: async () => !!(await eng.status()).installed, onChange: (st) => seen.push(st.phase) });
    const first = job.start(), again = job.start();
    const end = await until(() => (job.state().running ? null : job.state()), 30000);
    return { end, seen, attached: first.id === again.id };
  };
  let i = await runInstall(`${bad};${good}`);
  ok(i.end?.phase === 'done' && i.end.attempt === 2 && i.attached && i.seen.includes('install') && i.seen.includes('verify') && fs.existsSync(target), 'D3h 설치: 공식 설치 실패 → npm 자리로 성공 · 두 번 눌러도 같은 설치', JSON.stringify(i.end));
  fs.rmSync(target);
  i = await runInstall(`${bad};${bad}`);
  ok(i.end?.phase === 'failed' && i.end.cause === 'other' && i.end.lines.some((l) => l.includes('boom')), 'D3i 설치: 둘 다 실패 → 실패(other) + 출력이 기록에', JSON.stringify(i.end));
  i = await runInstall(noop);
  ok(i.end?.phase === 'failed' && i.end.cause === 'notfound', 'D3j 설치: 끝났지만 못 찾음 → 실패(notfound)', JSON.stringify(i.end));
  i = await runInstall(hang, 1500);
  ok(i.end?.phase === 'failed' && i.end.cause === 'timeout', 'D3k 설치: 제한 시간 초과 → 중단(timeout)', JSON.stringify(i.end));
  delete process.env.ACORA_TEST_CODEX_INSTALL_CMD; delete process.env.ACORA_TEST_INSTALL_TIMEOUT_MS;

  // ---------- D4 Claude는 전과 같음 ----------
  fk.setClaude('out');
  ok(same(await claude.checkClaude(fk.claude), { bin: fk.claude, version: '9.9.9 (Claude Code)', loggedIn: false, authMethod: 'none', plan: null, how: 'auth-status' }), 'D4a Claude 상태: 로그인 안 됨 (auth status, 종료 1)');
  fk.setClaude('in');
  ok(same(await claude.checkClaude(fk.claude), { bin: fk.claude, version: '9.9.9 (Claude Code)', loggedIn: true, authMethod: 'claude.ai', plan: 'max', how: 'auth-status' }), 'D4b Claude 상태: 로그인됨 (종료 0)');
  fk.setClaude('old');
  const o1 = await claude.checkClaude(fk.claude); touch(path.join(HOME, '.claude', '.credentials.json')); const o2 = await claude.checkClaude(fk.claude);
  fs.rmSync(path.join(HOME, '.claude'), { recursive: true });
  ok(o1.how === 'credentials-file' && !o1.loggedIn && o2.loggedIn, 'D4c Claude 옛 버전(auth status 없음) = 로그인 파일이 있는지만', JSON.stringify([o1, o2]));
  const DATA = path.join(tmp, 'data'); fs.mkdirSync(DATA);
  const cl = claude.setup({ safeStorage, dataDir: DATA });
  process.env.CLAUDE_BIN = fk.claude; fk.setClaude('in');
  ok(same(await cl.status(), { installed: true, version: '9.9.9 (Claude Code)', loggedIn: true, account: 'Claude Max', apiKey: false, error: null }), 'D4d Claude 엔진 줄 상태', JSON.stringify(await cl.status()));
  const sig0 = cl.sig();
  ok(same(cl.serverEnv(), { CLAUDE_BIN: fk.claude }) && sig0 === fk.claude + '|', 'D4e 서버 환경 = 찾은 위치 (키 없음)');
  ok(same(cl.apiKey.save('not-a-key'), { ok: false, error: 'API 키 형식이 아님 (sk-ant-로 시작)' }) && !fs.existsSync(path.join(DATA, 'anthropic_key.bin')), 'D4f 잘못된 키 거절');
  const AKEY = 'sk-ant-test-' + 'Q'.repeat(24);
  ok(cl.apiKey.save(AKEY).ok && !fs.readFileSync(path.join(DATA, 'anthropic_key.bin')).toString('latin1').includes('sk-ant-') && (await cl.status()).apiKey, 'D4g 키 저장 = 암호화한 파일 (평문 없음) → 상태 = API 키');
  ok(same(cl.serverEnv(), { CLAUDE_BIN: fk.claude, ACORA_ANTHROPIC_API_KEY: AKEY }) && cl.sig() !== sig0, 'D4h 키 저장 → 서버 환경에 키 + 바뀜 표시');
  cl.apiKey.clear();
  ok(!(await cl.status()).apiKey && cl.sig() === sig0, 'D4i 키 지우기 → 처음과 같음');
  if (WIN) {
    process.env.ACORA_TEST_ALLOW_CMD = '';
    const cmdClaude = await cl.status();
    process.env.ACORA_TEST_ALLOW_CMD = '1';
    ok(!cmdClaude.installed && (cmdClaude.error || '').includes('.exe'), 'D4j .cmd만 있으면 준비 안 됨 + 안내', JSON.stringify(cmdClaude));
  } else console.log('SKIP D4j Windows만 (.cmd claude)');

  // ---------- D5 엔진 목록 4상태 ----------
  const NONE = path.join(tmp, 'none', 'x.exe');
  const states = async (c, x) => {
    process.env.CLAUDE_BIN = c === 'none' ? NONE : fk.claude; process.env.CODEX_BIN = x === 'none' ? NONE : fk.codex;
    if (c !== 'none') fk.setClaude(c); if (x !== 'none') fk.setCodex(x);
    const e = createEngines({ safeStorage, dataDir: DATA, onInstall() {} }), st = await e.status();
    return { st, ready: anyReady(st), env: e.serverEnv(), row: st.map((s) => `${s.id}:${!s.installed ? 'missing' : s.ready ? 'ready' : 'login'}`).join(' ') };
  };
  let s = await states('in', 'none');
  ok(s.ready && s.row === 'claude:ready codex:missing' && s.env.CLAUDE_BIN === fk.claude, 'D5a Claude만 → 준비됨', s.row);
  s = await states('none', 'in');
  ok(s.ready && s.row === 'claude:missing codex:ready' && !('CLAUDE_BIN' in s.env), 'D5b Codex만 → 준비됨 (서버 환경에 Claude 위치 없음)', s.row);
  s = await states('in', 'in');
  ok(s.ready && s.row === 'claude:ready codex:ready', 'D5c 둘 다 → 준비됨', s.row);
  s = await states('none', 'none');
  ok(!s.ready && s.row === 'claude:missing codex:missing', 'D5d 없음 → 준비 안 됨', s.row);
  s = await states('out', 'out');
  ok(!s.ready && s.row === 'claude:login codex:login', 'D5e 둘 다 설치만(로그인 안 됨) → 준비 안 됨', s.row);
  s = await states('out', 'key');
  ok(s.ready && s.row === 'claude:login codex:ready' && s.st[1].apiKey && !s.st[1].loggedIn, 'D5f Codex API 키만 → 준비됨', s.row);
  ok(same(Object.keys(s.st[0]), ['id', 'label', 'mark', 'installed', 'version', 'loggedIn', 'account', 'apiKey', 'canKey', 'ready', 'error', 'install']) && !JSON.stringify(s.st).includes(fk.claude.replace(/\\/g, '\\\\')), 'D5g 화면에 주는 상태 칸 (위치·키 없음)', JSON.stringify(s.st[0]));
  // D5i (v19 B1) 준비됨을 서버에 넘김: 확인할 때마다 마지막 결과 → 서버 환경(ACORA_ENGINE_READY) · 바뀔 때만 onReady · 서버 고르기(pickEngine)는 받은 것만 봄
  {
    const { pickEngine, setReady } = await import('../server/engines/index.mjs');
    process.env.CLAUDE_BIN = fk.claude; process.env.CODEX_BIN = fk.codex; fk.setClaude('out'); fk.setCodex('in');
    const got = [], e = createEngines({ safeStorage, dataDir: DATA, onInstall() {}, onReady: (m) => got.push(JSON.stringify(m)) });
    const env0 = e.serverEnv(), sig0 = e.sig(); await e.status(); await e.status();
    const env1 = e.serverEnv().ACORA_ENGINE_READY; setReady(JSON.parse(env1)); const p1 = pickEngine(), p1a = pickEngine('claude', [{ engine: 'claude' }, { engine: 'codex' }]);
    const sig1 = e.sig(); fk.setClaude('in'); await e.status(); setReady(JSON.parse(got.at(-1))); const p2 = pickEngine();
    setReady(null); const p3 = pickEngine(undefined, [{ engine: 'codex' }, { engine: 'claude' }]);
    ok(!('ACORA_ENGINE_READY' in env0) && env1 === '{"claude":false,"codex":true}' && got.join(' ') === '{"claude":false,"codex":true} {"claude":true,"codex":true}' && e.sig() === sig1 && p1 === 'codex' && p1a === 'codex' && p2 === 'claude' && p3 === 'codex',
      'D5i Claude 로그아웃 + Codex 준비 → 서버에 넘김 → 새 대화 = codex · 로그인하면 다시 알림(서버 다시 띄우지 않음) → claude · 받은 적 없음 → 첫 줄', JSON.stringify({ env0: Object.keys(env0), env1, got, p1, p1a, p2, p3, sig: [sig0, sig1, e.sig()] }));
  }
  // 한 엔진의 확인이 죽어도 (상태 파일 없음 → 가짜 claude가 예외) 다른 엔진·목록은 그대로
  fs.rmSync(fk.claudeState);
  s = await states('none', 'in'); process.env.CLAUDE_BIN = fk.claude;
  const broken = await createEngines({ safeStorage, dataDir: DATA, onInstall() {} }).status();
  ok(broken.length === 2 && !broken[0].ready && broken[1].ready && anyReady(broken), 'D5h Claude 확인 실패 → 그 줄만 준비 안 됨, Codex는 준비됨', JSON.stringify(broken.map((b) => [b.id, b.ready, b.error])));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 쓰는 중이면 둠 */ }
}
console.log(`\n${r.filter(Boolean).length}/${r.length} 통과`);
process.exit(r.every(Boolean) ? 0 : 1);
