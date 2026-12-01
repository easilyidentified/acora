// 엔진 줄 모듈들이 같이 쓰는 작은 도구 (desktop/engines/*.cjs)
const { execFile } = require('child_process');
const fs = require('fs');

const isCmd = (f) => /\.(cmd|bat)$/i.test(f);
const exists = (f) => { try { return !!f && fs.statSync(f).isFile(); } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

// .cmd는 cmd.exe로 실행 (Node는 .cmd를 바로 spawn 못 함). input = stdin으로 넣을 글 (명령줄에 남기지 않을 값)
function run(bin, args, { timeout = 15000, env = process.env, input } = {}) {
  return new Promise((resolve) => {
    const [file, argv] = isCmd(bin) ? ['cmd.exe', ['/d', '/s', '/c', `""${bin}" ${args.join(' ')}"`]] : [bin, args];
    const c = execFile(file, argv, { timeout, env, windowsHide: true, windowsVerbatimArguments: isCmd(bin) }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out: String(stdout || ''), err: String(stderr || '') }));
    if (input !== undefined) { c.stdin?.on('error', () => {}); c.stdin?.end(input); }
  });
}
// 시험 전용 가짜 설치 스크립트를 띄우는 방법 (ACORA_TEST_INSTALL_CMD·ACORA_TEST_CODEX_INSTALL_CMD): 진짜 설치와 같은 갈래
//   win32 = cmd.exe (.cmd) · 그 밖 = /bin/sh (.sh), 프로세스 묶음(detached) → 시간 초과 때 killTree가 묶음째 끝냄
const testScript = (f, platform = process.platform) => (platform === 'win32' ? ['cmd.exe', ['/d', '/c', f], { windowsHide: true }] : ['/bin/sh', [f], { detached: true }]);
module.exports = { isCmd, exists, sleep, run, testScript };
