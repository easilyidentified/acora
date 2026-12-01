// Claude Code 실행 파일 후보 (원본 하나): 서버 번역기(server/engines/claude/bin.mjs)와 바탕화면 앱 엔진 줄(desktop/engines/claude.cjs)이 같이 씀
// 근거: https://code.claude.com/docs/en/setup (2026-12-01 확인) — 공식 설치기 위치 = ~/.local/bin/claude (Windows는 claude.exe),
//   Homebrew cask claude-code · npm 전역(@anthropic-ai/claude-code, 같은 네이티브 파일을 <prefix>/bin에 이음)
// win32: 공식 설치 위치 → npm 전역 claude.exe (where.exe·.cmd·WinGet은 바탕화면 엔진 줄이 더함, 전과 같음)
// 그 밖: 공식 설치 위치(~/.local/bin) → Homebrew(/opt/homebrew/bin · /usr/local/bin) → PATH (= which, 로그인 셸 PATH를 들여온 뒤)
const os = require('os');
const { pathOf, binDirs, pathDirs } = require('./os.cjs');

function candidates({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const P = pathOf(platform);
  if (platform === 'win32') return [P.join(env.USERPROFILE || home, '.local', 'bin', 'claude.exe'), // 공식 설치 프로그램
    P.join(env.APPDATA || P.join(home, 'AppData', 'Roaming'), 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')]; // npm 전역
  return [...new Set([...binDirs({ platform, home }), ...pathDirs({ platform, env })].map((d) => P.join(d, 'claude')))];
}
module.exports = { candidates };
