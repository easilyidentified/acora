// 시험 데이터 깔기·읽기 (11-30 새 저장 구조): 서버와 같은 저장소 모듈(server/store/repo.mjs)로 씀 → 시험이 파일 구조를 몰라도 됨
// 사용자 자산 폴더는 데이터 폴더 안 'home' (서버 env ACORA_HOME: path.join(DIR, 'home'))
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRepo } from '../server/store/repo.mjs';

export const homeOf = (dir) => path.join(dir, 'home');
// 시험 서버에 넣을 가짜 엔진 환경: 기본 = 가짜 claude만 설치된 상태 · ENGINES=codex = 가짜 codex만 · ENGINES=claude,codex = 둘 다 설치된 상태 (node tests/run.mjs api를 엔진을 바꿔 가며 돌림)
//   엔진이 받은 것은 tests/engine-view.mjs로 읽음 (엔진마다 그 엔진의 번역으로)
//   안 쓰는 엔진은 없는 경로로 (이 PC에 진짜 codex·claude가 깔려 있어도 부르지 않게)
const noBin = (n) => path.join(os.tmpdir(), `acora-no-${n}.exe`);
export const fakeEngineEnv = (ROOT) => {
  const on = (process.env.ENGINES || 'claude').split(',').map((s) => s.trim()), fake = (n) => JSON.stringify([path.join(ROOT, 'tests', `fake-${n}.mjs`)]);
  return { ...(on.includes('claude') ? { CLAUDE_BIN: process.execPath, ACORA_TEST_CLAUDE_ARGS: fake('claude') } : { CLAUDE_BIN: noBin('claude'), ACORA_TEST_CLAUDE_ARGS: '' }),
    ...(on.includes('codex') ? { CODEX_BIN: process.execPath, ACORA_TEST_CODEX_ARGS: fake('codex') } : { CODEX_BIN: noBin('codex'), ACORA_TEST_CODEX_ARGS: '' }),
    ACORA_ENGINE_READY: JSON.stringify({ claude: on.includes('claude'), codex: on.includes('codex') }) }; // 준비됨 = 바탕화면 앱이 넘기는 값 그대로 (v19 B1: 서버는 받기만 → 새 대화 = 순서에서 준비된 첫 엔진)
};
// 도메인 일부를 깔기 (people·agents·convs·messages … 옛 store.json과 같은 모양)
export async function seedStore(dir, domain) {
  const repo = createRepo({ dataDir: dir, home: homeOf(dir) }), d = await repo.load();
  for (const [k, v] of Object.entries(domain)) if (k !== 'version') d[k] = v;
  await repo.save(d);
  seedLang(dir);
}
// 시험 데이터의 화면 언어 = 한국어 (실제 사용자와 같은 길: 데이터 폴더 settings.json lang. 영어 시험은 설정 API로 바꿈, v15 4-0)
export function seedLang(dir, lang = 'ko') {
  const f = path.join(dir, 'settings.json'); let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch {}
  if (!s.lang) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...s, lang })); }
}
// 지금 디스크의 도메인 읽기 (서버가 쓴 것 확인용)
export const readStore = (dir) => createRepo({ dataDir: dir, home: homeOf(dir) }).load({ write: false });
// 아티팩트 폴더 찾기 (HOME\agents\<agent>\artifacts\<제목>\meta.json의 id)
export function artifactDirOf(dir, id) {
  const root = path.join(homeOf(dir), 'agents');
  for (const a of ls(root)) for (const x of ls(path.join(root, a, 'artifacts'))) {
    const d = path.join(root, a, 'artifacts', x);
    try { if (JSON.parse(fs.readFileSync(path.join(d, 'meta.json'), 'utf8')).id === id) return d; } catch {}
  }
  return null;
}
// agent 폴더 찾기 (agent.json의 id)
export function agentDirOf(dir, id) {
  const root = path.join(homeOf(dir), 'agents');
  for (const a of ls(root)) try { if (JSON.parse(fs.readFileSync(path.join(root, a, 'agent.json'), 'utf8')).id === id) return path.join(root, a); } catch {}
  return null;
}
const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
