// Codex 실행 파일 후보 (원본 하나): 서버 번역기(server/engines/codex/bin.mjs)와 바탕화면 앱 엔진 줄(desktop/engines/codex.cjs)이 같이 씀
// win32 순서: 공식 설치기(install.ps1) → npm -g 꾸러미 안 네이티브 codex.exe → PATH의 codex.exe. 셔임(codex.cmd)은 후보가 아님 (서버가 못 씀)
// 그 밖(macOS·Linux) 순서: 공식 설치기(install.sh, ~/.local/bin/codex) → npm -g 꾸러미 안 네이티브 codex → Homebrew·PATH의 codex
//   근거: openai/codex scripts/install/install.sh:16-17 (BIN_DIR="${CODEX_INSTALL_DIR:-$HOME/.local/bin}") ·
//   codex-cli/bin/codex.js:17-24(꾸러미 이름 @openai/codex-darwin-arm64 …)·28-69(arch → 대상 triple)·80-94(vendor/<triple>/bin/codex)
//   npm 전역 = <prefix>/bin + <prefix>/lib/node_modules (POSIX) → Homebrew·PATH 폴더마다 ../lib/node_modules를 봄
const os = require('os');
const { pathOf, binDirs, pathDirs } = require('./os.cjs');

const VENDOR = ['vendor', 'x86_64-pc-windows-msvc', 'bin', 'codex.exe'];
// [꾸러미 이름, 대상 triple] (codex.js와 같은 표, 쓰는 것만)
const TARGET = { 'darwin-arm64': ['codex-darwin-arm64', 'aarch64-apple-darwin'], 'darwin-x64': ['codex-darwin-x64', 'x86_64-apple-darwin'],
  'linux-arm64': ['codex-linux-arm64', 'aarch64-unknown-linux-musl'], 'linux-x64': ['codex-linux-x64', 'x86_64-unknown-linux-musl'] };

function candidates(env = process.env, home = os.homedir(), { platform = process.platform, arch = process.arch } = {}) {
  const P = pathOf(platform);
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || P.join(home, 'AppData', 'Local'), npm = P.join(env.APPDATA || P.join(home, 'AppData', 'Roaming'), 'npm', 'node_modules', '@openai');
    return [P.join(local, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'), // 공식 설치기 (install.ps1)
      P.join(npm, 'codex', 'node_modules', '@openai', 'codex-win32-x64', ...VENDOR), P.join(npm, 'codex-win32-x64', ...VENDOR), // npm -g (@openai/codex의 플랫폼 꾸러미)
      ...pathDirs({ platform, env }).map((d) => P.join(d, 'codex.exe'))];
  }
  const dirs = [...new Set([...binDirs({ platform, home }), ...pathDirs({ platform, env })])];
  const t = TARGET[`${platform}-${arch}`], vendor = t ? ['vendor', t[1], 'bin', 'codex'] : null;
  const npm = vendor ? dirs.flatMap((d) => { const nm = P.join(d, '..', 'lib', 'node_modules', '@openai');
    return [P.join(nm, 'codex', 'node_modules', '@openai', t[0], ...vendor), P.join(nm, t[0], ...vendor)]; }) : [];
  return [...new Set([P.join(env.CODEX_INSTALL_DIR || P.join(home, '.local', 'bin'), 'codex'), // 공식 설치기 (install.sh)
    ...npm, ...dirs.map((d) => P.join(d, 'codex'))])];
}
module.exports = { candidates };
