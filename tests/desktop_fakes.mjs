// 바탕화면 앱 시험용 가짜 엔진 CLI (desktop_engines · desktop_smoke가 같이 씀). 진짜 claude·codex는 부르지 않음
// 상태 파일(글 하나)로 로그인 여부를 흉내: claude = in | out · codex = in | key | out. 실행은 .cmd → node 스크립트 (ACORA_TEST_ALLOW_CMD=1일 때만 앱이 받아 줌)
import fs from 'node:fs';
import path from 'node:path';

const CLAUDE_JS = `import fs from 'node:fs';
const a = process.argv.slice(2), st = fs.readFileSync(process.env.FAKE_CLAUDE_STATE, 'utf8').trim(), inn = st === 'in' || st === 'old';
if (a[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (a[0] === 'auth' && a[1] === 'status') { if (st === 'old') { console.error('unknown command'); process.exit(1); } console.log(JSON.stringify({ loggedIn: inn, authMethod: inn ? 'claude.ai' : 'none', ...(inn ? { subscriptionType: 'max' } : {}) })); process.exit(inn ? 0 : 1); }
console.error('fake claude: not supported'); process.exit(3);
`;
// login status: 글은 stderr로만 (진짜 codex와 같음, cli/src/login.rs). FAKE_CODEX_WORDS=1 = 글이 바뀐 새 버전 흉내 (종료 코드는 그대로)
const CODEX_JS = `import fs from 'node:fs';
const a = process.argv.slice(2), F = process.env.FAKE_CODEX_STATE, st = fs.readFileSync(F, 'utf8').trim(), log = (s) => { if (process.env.FAKE_CODEX_LOG) fs.appendFileSync(process.env.FAKE_CODEX_LOG, s + '\\n'); };
const words = process.env.FAKE_CODEX_WORDS === '1';
if (a[0] === '--version') { console.log('codex-cli 9.9.9'); process.exit(0); }
if (a[0] === 'login' && a[1] === 'status') {
  if (st === 'in') { console.error(words ? 'Signed in' : 'Logged in using ChatGPT'); process.exit(0); }
  if (st === 'key') { console.error('API key configured - sk-***'); process.exit(0); }
  console.error('Not logged in'); process.exit(1);
}
if (a[0] === 'login' && a[1] === '--with-api-key') {
  let s = ''; process.stdin.setEncoding('utf8'); for await (const d of process.stdin) s += d;
  log('key ' + s.trim().length + ' argv ' + a.length);
  if (!s.trim()) process.exit(1);
  fs.writeFileSync(F, 'key'); process.exit(0);
}
if (a[0] === 'login') { log('login'); fs.writeFileSync(F, 'in'); process.exit(0); } // 브라우저 로그인을 바로 마친 것으로
if (a[0] === 'logout') { log('logout'); fs.writeFileSync(F, 'out'); process.exit(0); }
console.error('fake codex: not supported'); process.exit(3);
`;

// dir 아래에 가짜 claude.cmd·codex.cmd와 상태 파일을 만듦. env = 앱·모듈에 넘길 환경 변수
export function makeFakes(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const f = (n) => path.join(dir, n);
  fs.writeFileSync(f('fake-claude.mjs'), CLAUDE_JS); fs.writeFileSync(f('fake-codex.mjs'), CODEX_JS);
  fs.writeFileSync(f('claude.cmd'), `@"${process.execPath}" "${f('fake-claude.mjs')}" %*\r\n`);
  fs.writeFileSync(f('codex.cmd'), `@"${process.execPath}" "${f('fake-codex.mjs')}" %*\r\n`);
  fs.writeFileSync(f('claude-state.txt'), 'out'); fs.writeFileSync(f('codex-state.txt'), 'out'); fs.writeFileSync(f('codex-log.txt'), '');
  return { claude: f('claude.cmd'), codex: f('codex.cmd'), claudeState: f('claude-state.txt'), codexState: f('codex-state.txt'), codexLog: f('codex-log.txt'),
    setClaude: (s) => fs.writeFileSync(f('claude-state.txt'), s), setCodex: (s) => fs.writeFileSync(f('codex-state.txt'), s),
    env: { FAKE_CLAUDE_STATE: f('claude-state.txt'), FAKE_CODEX_STATE: f('codex-state.txt'), FAKE_CODEX_LOG: f('codex-log.txt'), ACORA_TEST_ALLOW_CMD: '1' } };
}
