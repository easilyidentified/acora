// 운영체제 차이 원본 시험 (M, 12-01, Electron·진짜 claude·codex 없음): platform·env·home을 넣어 Mac·Linux 분기를 Windows에서 확인
// M1 데이터 폴더 (shared/os.cjs dataDir): Windows = 전과 같은 자리 · Mac ~/Library/Application Support · Linux XDG · ACORA_DATA_DIR 우선 · 서버 paths.mjs도 같은 값
// M2 Claude 후보 (shared/claude-bin.cjs): Mac = ~/.local/bin → Homebrew → PATH · Windows = 전과 같은 두 자리
// M3 Codex 후보 (shared/codex-bin.cjs): Mac = 공식 install.sh 자리 → npm 네이티브(darwin 꾸러미) → PATH · Windows = 전과 같은 목록
// M4 설치 명령: Mac = bash -lc 공식 curl 한 줄 (Codex는 npm이 있으면 npm 자리 하나 더) · Windows = PowerShell 그대로
// M5 찾기 (desktop/engines): Mac 분기는 where.exe·셔임 없이 후보만
// M6 로그인 셸 PATH 읽기·합치기 · Windows = 아무것도 안 함 · M7 프로세스 트리 끝내기 · M8 단축키 글자 (src/slots/keys.js)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const osx = require(path.join(ROOT, 'shared', 'os.cjs'));
const claudeBin = require(path.join(ROOT, 'shared', 'claude-bin.cjs'));
const codexBin = require(path.join(ROOT, 'shared', 'codex-bin.cjs'));
const claude = require(path.join(ROOT, 'desktop', 'engines', 'claude.cjs'));
const codex = require(path.join(ROOT, 'desktop', 'engines', 'codex.cjs'));

const r = [];
const ok = (cond, name, extra = '') => { r.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const touch = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };
// Mac 분기는 PATH를 ':'로 나눔 → 시험 폴더는 'C:' 없는 상대 경로로 (Windows 파일 시스템은 / 섞인 경로도 읽음)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-plat-'));
const rel = (p) => path.relative(process.cwd(), p).split(path.sep).join('/');
const MAC_HOME = '/Users/me';

try {
  // ---------- M1 데이터 폴더 ----------
  ok(osx.dataDir({ platform: 'win32', env: { APPDATA: 'C:\\Users\\me\\AppData\\Roaming' }, home: 'C:\\Users\\me' }) === 'C:\\Users\\me\\AppData\\Roaming\\Acora\\data', 'M1a Windows = %APPDATA%\\Acora\\data');
  ok(osx.dataDir({ platform: 'win32', env: {}, home: 'C:\\Users\\me' }) === 'C:\\Users\\me\\.config\\Acora\\data', 'M1b Windows APPDATA 없음 = 전과 같은 대체 자리');
  ok(osx.dataDir({ platform: 'darwin', env: { APPDATA: 'x' }, home: MAC_HOME }) === '/Users/me/Library/Application Support/Acora/data', 'M1c Mac = ~/Library/Application Support/Acora/data (APPDATA 무시)');
  ok(osx.dataDir({ platform: 'linux', env: {}, home: '/home/me' }) === '/home/me/.config/Acora/data' && osx.dataDir({ platform: 'linux', env: { XDG_CONFIG_HOME: '/x' }, home: '/home/me' }) === '/x/Acora/data', 'M1d Linux = $XDG_CONFIG_HOME 또는 ~/.config');
  ok(['win32', 'darwin', 'linux'].every((p) => osx.dataDir({ platform: p, env: { ACORA_DATA_DIR: '/d', APPDATA: 'a' }, home: '/h' }) === '/d'), 'M1e ACORA_DATA_DIR가 늘 우선');
  const OLD = path.resolve(path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'Acora', 'data')); // 바뀌기 전 식 그대로
  const env = { ...process.env }; delete env.ACORA_DATA_DIR; delete env.ACORA_HOME; env.ACORA_HOME = path.join(tmp, 'home'); // HOME은 임시 (state.json을 읽기만, 쓰지 않음)
  const srv = execFileSync(process.execPath, ['--input-type=module', '-e', `import { DATA_DIR } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'store', 'paths.mjs')).href)}; process.stdout.write(DATA_DIR);`], { env, encoding: 'utf8' });
  const here = path.resolve(osx.dataDir({ env })); // 이 PC 기본 자리 (Mac 시험 기계 = ~/Library/Application Support)
  ok(srv === here && (process.platform !== 'win32' || here === OLD), 'M1f 서버 DATA_DIR = 바탕화면 앱과 같은 자리 · Windows는 바뀌기 전과 같은 자리 (옮김 없음)', srv + ' vs ' + here + ' · 옛 ' + OLD);

  // ---------- M2 Claude 후보 ----------
  const macEnv = { PATH: '/Users/me/.nvm/versions/node/v22/bin:/usr/local/bin:/usr/bin' };
  const cm = claudeBin.candidates({ platform: 'darwin', env: macEnv, home: MAC_HOME });
  ok(same(cm, ['/Users/me/.local/bin/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude', '/Users/me/.nvm/versions/node/v22/bin/claude', '/usr/bin/claude']), 'M2a Mac: 공식 ~/.local/bin → Homebrew(/opt/homebrew·/usr/local) → PATH (같은 폴더 한 번)', JSON.stringify(cm));
  const cl = claudeBin.candidates({ platform: 'linux', env: { PATH: '/usr/bin' }, home: '/home/me' });
  ok(cl[0] === '/home/me/.local/bin/claude' && !cl.some((f) => f.startsWith('/opt/homebrew')) && !cl.some((f) => f.endsWith('.exe')), 'M2b Linux: Homebrew Apple 칩 자리 없음 · .exe 없음', JSON.stringify(cl));
  const cw = claudeBin.candidates({ platform: 'win32', env: { USERPROFILE: 'C:\\Users\\me', APPDATA: 'C:\\Users\\me\\AppData\\Roaming', PATH: 'C:\\bin' }, home: 'C:\\Users\\me' });
  ok(same(cw, ['C:\\Users\\me\\.local\\bin\\claude.exe', 'C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe']), 'M2c Windows: 전과 같은 두 자리 (PATH·.cmd·WinGet은 엔진 줄이 더함)', JSON.stringify(cw));

  // ---------- M3 Codex 후보 ----------
  const xm = codexBin.candidates({ PATH: '/opt/homebrew/bin:/usr/bin' }, MAC_HOME, { platform: 'darwin', arch: 'arm64' });
  const NPM_ARM = '/opt/homebrew/lib/node_modules/@openai/codex/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex';
  ok(xm[0] === '/Users/me/.local/bin/codex' && xm.includes(NPM_ARM) && xm.indexOf(NPM_ARM) < xm.indexOf('/opt/homebrew/bin/codex') && xm.includes('/usr/bin/codex'), 'M3a Mac arm64: 공식 ~/.local/bin/codex → npm 네이티브(codex-darwin-arm64) → Homebrew·PATH', JSON.stringify(xm));
  const xx = codexBin.candidates({ PATH: '' }, MAC_HOME, { platform: 'darwin', arch: 'x64' });
  ok(xx.includes('/usr/local/lib/node_modules/@openai/codex/node_modules/@openai/codex-darwin-x64/vendor/x86_64-apple-darwin/bin/codex') && !xx.some((f) => f.includes('aarch64')), 'M3b Mac Intel: codex-darwin-x64 · x86_64-apple-darwin');
  ok(codexBin.candidates({ CODEX_INSTALL_DIR: '/opt/cx' }, MAC_HOME, { platform: 'darwin', arch: 'arm64' })[0] === '/opt/cx/codex', 'M3c 공식 설치기 자리 바꿈(CODEX_INSTALL_DIR) 따름');
  const W = { LOCALAPPDATA: 'C:\\L', APPDATA: 'C:\\R', PATH: 'C:\\b1;C:\\b2' }, V = ['vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe'];
  const OLD_W = [path.win32.join('C:\\L', 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'), path.win32.join('C:\\R', 'npm', 'node_modules', '@openai', 'codex', 'node_modules', '@openai', 'codex-win32-x64', ...V), path.win32.join('C:\\R', 'npm', 'node_modules', '@openai', 'codex-win32-x64', ...V), 'C:\\b1\\codex.exe', 'C:\\b2\\codex.exe'];
  ok(same(codexBin.candidates(W, 'C:\\H', { platform: 'win32' }), OLD_W) && same(codexBin.candidates(W, 'C:\\H'), codexBin.candidates(W, 'C:\\H', { platform: process.platform })), 'M3d Windows: 전과 같은 목록 · 기본값 = 이 PC 운영체제');

  // ---------- M4 설치 명령 ----------
  ok(same(claude.installCommand('darwin'), ['/bin/bash', ['-lc', 'curl -fsSL https://claude.ai/install.sh | bash'], { detached: true }, 'curl -fsSL https://claude.ai/install.sh | bash']), 'M4a Claude Mac = bash -lc 공식 install.sh (묶음째 끝낼 수 있게 detached)');
  ok(same(claude.installCommand('win32'), ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'], { windowsHide: true }, 'irm https://claude.ai/install.ps1 | iex']), 'M4b Claude Windows = PowerShell 그대로');
  const npmDir = path.join(tmp, 'npmbin'); touch(path.join(npmDir, 'npm'));
  const s1 = await codex.installSteps({ platform: 'darwin', env: { PATH: rel(npmDir) } }), s0 = await codex.installSteps({ platform: 'darwin', env: { PATH: '' } });
  ok(s1.length === 2 && s1[0][0] === 'curl -fsSL https://chatgpt.com/codex/install.sh | sh' && same(s1[0].slice(1), ['/bin/bash', ['-lc', 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'], { detached: true }]) && same(s1[1].slice(1, 3), ['/bin/bash', ['-lc', 'npm install -g @openai/codex']]) && s0.length === 1, 'M4c Codex Mac = 공식 install.sh → npm이 PATH에 있을 때만 npm', JSON.stringify([s1, s0]));
  const sw = await codex.installSteps({ platform: 'win32' });
  ok(sw[0][1] === 'powershell.exe' && sw[0][2].at(-1) === 'irm https://chatgpt.com/codex/install.ps1 | iex' && sw.slice(1).every((x) => x[1] === 'cmd.exe'), 'M4d Codex Windows = PowerShell (+ npm은 cmd) 그대로', JSON.stringify(sw));

  // ---------- M5 찾기 (Mac 분기) ----------
  const home = rel(path.join(tmp, 'mac'));
  ok((await claude.findClaude({ platform: 'darwin', env: { PATH: '' }, home })) === null, 'M5a Mac 아무것도 없음 = null');
  const off = touch(`${home}/.local/bin/claude`);
  ok((await claude.findClaude({ platform: 'darwin', env: { PATH: '' }, home })) === off, 'M5b Mac Claude 공식 설치 위치(~/.local/bin/claude)', off);
  const pathBin = rel(path.join(tmp, 'pbin')); const onPath = touch(`${pathBin}/claude`);
  fs.rmSync(off);
  ok((await claude.findClaude({ platform: 'darwin', env: { PATH: pathBin }, home })) === onPath, 'M5c Mac Claude PATH의 claude (확장자 없는 파일)');
  ok((await claude.findClaude({ platform: 'darwin', env: { PATH: pathBin, CLAUDE_BIN: off + '.x' }, home })) === onPath && (await claude.findClaude({ platform: 'darwin', env: { CLAUDE_BIN: onPath }, home })) === onPath, 'M5d CLAUDE_BIN이 있으면 먼저');
  const prefix = rel(path.join(tmp, 'prefix')), T = process.arch === 'arm64' ? ['codex-darwin-arm64', 'aarch64-apple-darwin'] : ['codex-darwin-x64', 'x86_64-apple-darwin'];
  const nat = touch(`${prefix}/lib/node_modules/@openai/codex/node_modules/@openai/${T[0]}/vendor/${T[1]}/bin/codex`); touch(`${prefix}/bin/codex`); // npm 셔임(node 스크립트)도 있음
  ok((await codex.findCodex({ platform: 'darwin', env: { PATH: `${prefix}/bin` }, home })) === nat, 'M5e Mac Codex npm 전역 = 꾸러미 안 네이티브 codex (셔임보다 먼저)');
  const offc = touch(`${home}/.local/bin/codex`);
  ok((await codex.findCodex({ platform: 'darwin', env: { PATH: `${prefix}/bin` }, home })) === offc, 'M5f Mac Codex 공식 설치 위치가 맨 앞');
  ok((await codex.findCodex({ platform: 'darwin', env: { PATH: '', APPDATA: rel(tmp) }, home: rel(path.join(tmp, 'none')) })) === null, 'M5g Mac은 셔임(codex.cmd) 후보 없음');

  // ---------- M6 로그인 셸 PATH ----------
  const M = '__ACORA_SHELL_PATH__';
  ok(same(osx.parseShellPath(`Last login: x\n\x1b[32mhi\x1b[0m${M}/opt/homebrew/bin:/usr/bin:/opt/homebrew/bin:${M}\n`), ['/opt/homebrew/bin', '/usr/bin']), 'M6a 셸 출력에서 표시 사이 PATH만 (안내 글·색 글자 무시, 중복 제거)');
  ok(same(osx.parseShellPath('no marks'), []) && same(osx.parseShellPath(`${M}/a`), []), 'M6b 표시가 없으면 빈 목록 (지금 PATH 그대로)');
  ok(osx.mergePath(['/opt/homebrew/bin', '/usr/bin'], '/usr/bin:/bin') === '/opt/homebrew/bin:/usr/bin:/bin', 'M6c 셸 PATH 앞 + 지금 PATH 뒤 (중복 제거)');
  const wenv = { PATH: 'C:\\x' };
  ok((await osx.hydratePath({ platform: 'win32', env: wenv })) === false && wenv.PATH === 'C:\\x', 'M6d Windows = 아무것도 안 함');
  ok(same(osx.binDirs({ platform: 'win32', home: 'C:\\H' }), []) && same(osx.binDirs({ platform: 'darwin', home: MAC_HOME }), ['/Users/me/.local/bin', '/opt/homebrew/bin', '/usr/local/bin']), 'M6e 시스템 폴더: Windows 없음 · Mac ~/.local/bin·Homebrew');

  // ---------- M7 프로세스 트리 끝내기 ----------
  for (const platform of ['win32', 'darwin']) {
    const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    const gone = new Promise((res) => c.once('exit', () => res(true)));
    await new Promise((res) => setTimeout(res, 200));
    osx.killTree(c, { platform });
    ok(await Promise.race([gone, new Promise((res) => setTimeout(() => res(false), 8000))]), `M7 killTree(${platform} 분기) → 띄운 프로세스가 끝남`);
  }
  // M7b wait: 돌아올 때 이미 끝남 (시험이 같은 포트에 다음 서버를 바로 띄움 · Mac 시험이 taskkill 없어 앞 서버가 남던 일, 12-01 M3)
  for (const platform of ['win32', 'darwin']) {
    const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    const gone = new Promise((res) => c.once('exit', () => res(true)));
    await new Promise((res) => setTimeout(res, 200));
    osx.killTree(c, { platform, wait: true });
    ok(await Promise.race([gone, new Promise((res) => setTimeout(() => res(false), 1500))]), `M7b killTree(${platform}, wait) → 바로 끝남`);
  }

  // ---------- M8 단축키 글자 ----------
  const keysUrl = pathToFileURL(path.join(ROOT, 'src', 'slots', 'keys.js')).href;
  // 브라우저 navigator.platform 흉내 (Node 21+ navigator는 이 PC 값이라 Mac 시험 기계에서는 Mac)
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const keysAs = async (platform) => { Object.defineProperty(globalThis, 'navigator', { value: { platform }, configurable: true }); try { return await import(keysUrl + '?' + platform); } finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; } };
  const win = await keysAs('Win32');
  ok(!win.isMac && win.kbd('Ctrl+Shift+Z') === 'Ctrl+Shift+Z' && win.modLabel === 'Ctrl' && win.modKey({ ctrlKey: true }) && win.modKey({ metaKey: true }) && !win.modKey({ shiftKey: true }), 'M8a Windows: 글자 그대로 · Ctrl·Cmd 둘 다 조합 키 (전과 같음)');
  const mac = await keysAs('MacIntel');
  ok(mac.isMac && mac.kbd('Ctrl+Shift+Z') === '⌘⇧Z' && mac.kbd('Ctrl+→') === '⌘→' && mac.kbd('저장 (Ctrl+S)') === '저장 (⌘S)' && mac.modLabel === '⌘' && mac.modKey({ metaKey: true }), 'M8b Mac: ⌘ · ⇧ 글자, Cmd = 조합 키');

  // ---------- M9 탐색기·Finder에서 복사한 파일 경로 (F6 clipboardFiles): 파일 목록 형식만 읽는 명령 · 출력 → 그 운영체제 절대 경로만 ----------
  {
    const cw = osx.clipboardFilesCmd({ platform: 'win32' }), cm = osx.clipboardFilesCmd({ platform: 'darwin' });
    ok(cw[0] === 'powershell' && cw[1].includes('-STA') && /GetFileDropList/.test(cw[1].at(-1)) && !/GetText|GetImage|Get-Clipboard/.test(cw[1].at(-1))
      && cm[0] === 'osascript' && /NSPasteboardURLReadingFileURLsOnlyKey/.test(cm[1].at(-1)) && !/NSPasteboardTypeString|NSImage/.test(cm[1].at(-1))
      && osx.clipboardFilesCmd({ platform: 'linux' }) === null, 'M9a 클립보드 명령: Windows = 파일 목록(CF_HDROP)만 · Mac = 파일 URL만 · 그 밖 = 없음 (글·그림 안 읽음)');
    const W = 'C:\\a\\b.txt', U = '\\\\srv\\share\\c';
    ok(same(osx.parseClipboardFiles(JSON.stringify([W, 'rel', W, U]), { platform: 'win32' }), [W, U]) && same(osx.parseClipboardFiles(JSON.stringify(W), { platform: 'win32' }), [W])
      && same(osx.parseClipboardFiles('["/Users/me/a b.txt","x"]', { platform: 'darwin' }), ['/Users/me/a b.txt']) && same(osx.parseClipboardFiles('oops'), []) && same(osx.parseClipboardFiles(''), []),
      'M9b 출력 읽기: 절대 경로만 · 중복 제거 · 하나짜리(글) 출력도 배열 · 깨진 출력 = []');
    ok(same(await osx.clipboardFiles({ platform: 'linux' }), []), 'M9c 명령 없는 운영체제 = []');
  }
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 쓰는 중이면 둠 */ }
}
console.log(`\n${r.filter(Boolean).length}/${r.length} 통과`);
process.exit(r.every(Boolean) ? 0 : 1);
