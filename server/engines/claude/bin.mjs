// Claude Code 실행 파일·환경 (번역기 안에서만 씀). P3에서 server/agents/claude.mjs에서 옮김
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { childEnv } from '../../uisecret.mjs';
import claudePaths from '../../../shared/claude-bin.cjs'; // 후보 목록 원본 하나 (바탕화면 앱 엔진 줄 desktop/engines/claude.cjs와 같이 씀, 운영체제별)

// CLAUDE_BIN(바탕화면 앱이 찾은 위치·시험) → 후보 중 있는 첫 파일 → 없으면 첫 후보 (= 설치 안 됨)
const firstFile = (list) => list.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
export const CLAUDE_BIN = process.env.CLAUDE_BIN || (() => { const c = claudePaths.candidates(); return firstFile(c) || c[0]; })();
export const installed = () => fs.existsSync(CLAUDE_BIN);

// 바탕화면 앱이 넘긴 '내 API 키'(ACORA_ANTHROPIC_API_KEY): 서버 환경에서 지우고 claude 프로세스에만 ANTHROPIC_API_KEY로 줌
const API_KEY = process.env.ACORA_ANTHROPIC_API_KEY || '';
delete process.env.ACORA_ANTHROPIC_API_KEY;
export const claudeEnv = () => childEnv(API_KEY ? { ANTHROPIC_API_KEY: API_KEY } : {}); // 화면 비밀값(ACORA_UI_SECRET)은 절대 안 넘김 (server/uisecret.mjs)

// 개인 설정과 분리용 설정 (11-24): 공통 AI 호출(complete.mjs)에만 씀. agent 대화는 사용자 결정(11-24)으로 개인 설정(CLAUDE.md·플러그인·커넥터)을 그대로 씀
//   - --setting-sources로는 개인 CLAUDE.md가 안 빠짐(진짜 claude 2.1.331로 확인) → claudeMdExcludes
const USER_MD = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'CLAUDE.md').split(path.sep).join('/');
export const ISOLATE_SETTINGS = JSON.stringify({ claudeMdExcludes: [USER_MD] });

// 시험 전용: CLAUDE_BIN 앞에 붙일 인자 (JSON 배열, 예 CLAUDE_BIN=node.exe + ["가짜 claude.mjs"]). 실제 사용자는 안 씀
// CLAUDE_BIN이 node(.exe)일 때만 읽음 (진짜 claude 경로에는 영향 없음)
export const TEST_ARGS = /^node(\.exe)?$/i.test(path.basename(CLAUDE_BIN)) ? (() => { try { const a = JSON.parse(process.env.ACORA_TEST_CLAUDE_ARGS || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } })() : [];

// Claude Code 자체 메모리(auto memory)는 끔. 켜는 곳은 agent 대화 세션 하나 (memory: true + --settings autoMemoryDirectory = 그 agent 메모리 폴더, args.mjs). 기본 비서·제목 요약·커넥터 부르기·정보 조회 = 꺼짐 (v18)
export const spawnClaude = (args, { memory = false, ...opts } = {}) => spawn(CLAUDE_BIN, [...TEST_ARGS, ...args], { windowsHide: true, detached: process.platform !== 'win32', ...opts, // detached = 프로세스 묶음 (끌 때 하위 셸까지, shared/os.cjs killTree)
  env: { ...claudeEnv(), ...(memory ? {} : { CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }), ...(opts.env || {}) } });

// stream-json 줄 읽기: 한 줄 = JSON 하나 (깨진 줄은 건너뜀)
export function onLines(stream, fn) {
  let buf = '';
  stream.setEncoding('utf8');
  stream.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      fn(m);
    }
  });
}
