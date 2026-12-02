// 운영체제 차이 원본 한 곳 (M, 12-01): 데이터 폴더 · 실행 파일을 찾을 시스템 폴더 · 로그인 셸 PATH · 프로세스 트리 끝내기
// 서버(server/store/paths.mjs · server/engines/*/bin.mjs)와 바탕화면 앱(desktop/main.cjs · desktop/engines/*.cjs)이 같이 씀
// 시험: platform·env·home을 넣어 부름 (tests/desktop_platform.mjs). 기본값 = 지금 프로세스
const { execFile, execFileSync } = require('child_process');
const path = require('path');
const os = require('os');

const pathOf = (platform) => (platform === 'win32' ? path.win32 : path.posix); // 경로 모양 = 그 운영체제 것 (시험이 Windows에서 darwin을 넣어도 같은 글)

// 데이터 폴더 (Electron userData와 같은 자리 + Acora\data). ACORA_DATA_DIR가 있으면 그것
//   win32 = %APPDATA%\Acora\data (전과 같음) · darwin = ~/Library/Application Support/Acora/data · 그 밖 = $XDG_CONFIG_HOME(~/.config)/Acora/data
function dataDir({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (env.ACORA_DATA_DIR) return env.ACORA_DATA_DIR;
  const P = pathOf(platform);
  const base = platform === 'win32' ? (env.APPDATA || P.join(home, '.config'))
    : platform === 'darwin' ? P.join(home, 'Library', 'Application Support')
      : (env.XDG_CONFIG_HOME || P.join(home, '.config'));
  return P.join(base, 'Acora', 'data');
}
// 앱 데이터 백업 자리 (G7) = 데이터 폴더 옆 backups (서버 server/backup.mjs와 바탕화면 앱 [백업 폴더 열기]가 같이 씀). ACORA_BACKUP_DIR가 있으면 그것 (시험용 덮어쓰기)
function backupDir({ dataDir: d = dataDir(), env = process.env } = {}) {
  return env.ACORA_BACKUP_DIR || path.join(path.dirname(path.resolve(d)), 'backups');
}

// PATH 밖에서도 볼 시스템 폴더 (POSIX만, Windows = 없음): ~/.local/bin(공식 설치기) · Homebrew(Apple 칩 /opt/homebrew, Intel·npm 기본 /usr/local)
// 근거: [O]stablyai/orca@823051c src/shared/shell/command-resolution/system-cli-install-dirs.ts:13-21
function binDirs({ platform = process.platform, home = os.homedir() } = {}) {
  if (platform === 'win32') return [];
  return [pathOf(platform).join(home, '.local', 'bin'), ...(platform === 'darwin' ? ['/opt/homebrew/bin'] : []), '/usr/local/bin'];
}
// PATH 폴더들 (구분자 = 그 운영체제 것)
const pathDirs = ({ platform = process.platform, env = process.env } = {}) => String(env.PATH || '').split(platform === 'win32' ? ';' : ':').filter(Boolean);

// macOS·Linux 앱(Dock·Finder에서 연 것)은 로그인 셸의 PATH를 못 받음 → 로그인 셸에 PATH를 물어 한 번 들여옴 (Windows = 아무것도 안 함)
// 근거: [O]src/main/startup/shell-environment/shell-path-probe.ts:32-35 ($SHELL -ilc, 앞뒤 표시 글) · hydrate-shell-path.ts:14(10초)·64-65(기본 셸)·71-95(표시 사이만, 중복 제거)
const MARK = '__ACORA_SHELL_PATH__';
function parseShellPath(out) {
  const s = String(out || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''), a = s.indexOf(MARK), b = a < 0 ? -1 : s.indexOf(MARK, a + MARK.length);
  return b < 0 ? [] : [...new Set(s.slice(a + MARK.length, b).split(':').map((x) => x.trim()).filter(Boolean))];
}
// 셸이 준 PATH 앞, 지금 PATH 뒤 (중복 제거). 셸이 아무것도 안 주면 그대로
const mergePath = (shellDirs, cur) => [...new Set([...shellDirs, ...String(cur || '').split(':').filter(Boolean)])].join(':');
function hydratePath({ platform = process.platform, env = process.env, timeout = 10000 } = {}) {
  if (platform === 'win32') return Promise.resolve(false);
  const shell = env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  return new Promise((resolve) => {
    execFile(shell, ['-ilc', `printf '%s' '${MARK}'; printf '%s' "$PATH"; printf '%s' '${MARK}'`], { timeout, env: { ...env, ACORA_SHELL_PATH_PROBE: '1' }, detached: true }, (_err, out) => {
      const dirs = parseShellPath(out);
      if (dirs.length) env.PATH = mergePath(dirs, env.PATH);
      resolve(dirs.length > 0);
    });
  });
}

// 이 앱이 띄운 프로세스(와 그 자식)만 끝냄. win32 = taskkill /T /F · 그 밖 = 프로세스 묶음(detached로 띄운 것) → 안 되면 그 프로세스만
// wait: taskkill이 끝날 때까지 기다림 (시험이 같은 포트에 다음 서버를 바로 띄울 때). 그 밖 운영체제는 SIGKILL이 원래 바로라 같음
function killTree(child, { platform = process.platform, wait = false } = {}) {
  if (!child?.pid) return;
  if (platform === 'win32' && wait) { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { try { child.kill(); } catch { /* 이미 끝남 */ } } return; } // taskkill 실패 = 그 프로세스만 (안 기다리는 쪽과 같음)
  if (platform === 'win32') { execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => { try { child.kill(); } catch { /* 이미 끝남 */ } }); return; }
  try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }
}

// 탐색기·Finder에서 복사한 파일·폴더 경로 (F6 clipboardFiles): OS 파일 목록 형식만 읽는 작은 명령 (글·그림 클립보드는 안 읽음). 출력 = 경로 JSON 배열
//   win32 = Windows Forms Clipboard.GetFileDropList (CF_HDROP, 여러 개 다) · darwin = NSPasteboard에서 파일 URL만 (JXA) · 그 밖 = 없음(null)
// (Electron 45 clipboard는 W3C 비동기 API만 남아 CF_HDROP·NSFilenamesPboardType을 직접 못 읽음)
const CLIP_WIN = "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $l = @(); if ([Windows.Forms.Clipboard]::ContainsFileDropList()) { $l = @([Windows.Forms.Clipboard]::GetFileDropList()) }; ConvertTo-Json -InputObject @($l) -Compress";
const CLIP_MAC = "ObjC.import('AppKit'); const u = $.NSPasteboard.generalPasteboard.readObjectsForClassesOptions($.NSArray.arrayWithObject($.NSURL), $.NSDictionary.dictionaryWithObjectForKey($.NSNumber.numberWithBool(true), $.NSPasteboardURLReadingFileURLsOnlyKey)); const o = []; if (u && !u.isNil()) for (let i = 0; i < u.count; i++) o.push(u.objectAtIndex(i).path.js); JSON.stringify(o)";
function clipboardFilesCmd({ platform = process.platform } = {}) {
  if (platform === 'win32') return ['powershell', ['-NoProfile', '-NonInteractive', '-STA', '-Command', CLIP_WIN]];
  if (platform === 'darwin') return ['osascript', ['-l', 'JavaScript', '-e', CLIP_MAC]];
  return null;
}
// 명령 출력 → 그 운영체제의 절대 경로만 (중복 제거, 최대 1000개). 읽을 수 없으면 []
function parseClipboardFiles(out, { platform = process.platform } = {}) {
  let a; try { a = JSON.parse(String(out || '').trim() || '[]'); } catch { return []; }
  if (typeof a === 'string') a = [a];
  if (!Array.isArray(a)) return [];
  const P = pathOf(platform);
  return [...new Set(a.filter((x) => typeof x === 'string' && x.length < 4096 && P.isAbsolute(x)))].slice(0, 1000);
}
function clipboardFiles({ platform = process.platform, timeout = 5000 } = {}) {
  const cmd = clipboardFilesCmd({ platform });
  if (!cmd) return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile(cmd[0], cmd[1], { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? [] : parseClipboardFiles(out, { platform })));
  });
}

module.exports = { pathOf, dataDir, backupDir, binDirs, pathDirs, parseShellPath, mergePath, hydratePath, killTree, clipboardFilesCmd, parseClipboardFiles, clipboardFiles };
