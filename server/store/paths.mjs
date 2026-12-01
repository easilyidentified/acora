// 저장 위치 두 곳 (docs/specs/storage-engine-v0.md 2절). 서버·Claude 거부 규칙이 같이 씀 (원본 하나)
// - DATA_DIR = 앱 내부 상태 (숨은 폴더). 기본 %APPDATA%\Acora\data (Mac ~/Library/Application Support/Acora/data), ACORA_DATA_DIR로 바꿈
// - HOME     = 사용자 자산 (보이는 폴더). 한 번 정하면 DATA\state.json의 home에 적고 다음부터 모든 실행이 그것을 씀
//              (바탕화면 앱·개발 서버·설치본이 문서 폴더를 서로 다르게 알아도 같은 곳)
//              순서: ACORA_HOME(시험·개발용 덮어쓰기) → 적힌 home → ACORA_HOME_DEFAULT(바탕화면 앱이 넘기는 실제 문서 폴더\Acora) → <홈>\Documents\Acora
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import osx from '../../shared/os.cjs';

export const DATA_DIR = path.resolve(osx.dataDir()); // 운영체제별 기본 자리 = shared/os.cjs dataDir (바탕화면 앱 main.cjs와 같은 원본)
// 플러그인·지침·도구 = Acora가 주인 (docs/specs/storage-engine-v0.md 3절, P2): DATA\capabilities (mcp.json · rules.json · hooks.json · plugins.json · skills\ · plugins\)
//   run = 엔진에 넘길 때 만드는 것 (긴 --settings 파일, 켜진 스킬 묶음). 지워도 다시 만듦
export const capsDir = (dataDir = DATA_DIR) => path.join(dataDir, 'capabilities');
export const runDir = (dataDir = DATA_DIR) => path.join(dataDir, 'run');
// 앱 데이터 백업 자리 (G7) = 데이터 폴더 옆 backups (shared/os.cjs backupDir, ACORA_BACKUP_DIR가 있으면 그것)
export const backupDir = (dataDir = DATA_DIR) => path.resolve(osx.backupDir({ dataDir }));

// → { home: 이번 실행의 HOME, record: state.json에 적을 값 (덮어쓰기 실행이면 이미 적힌 값만 유지, 없으면 적지 않음) }
export function resolveHome({ env = process.env, dataDir = DATA_DIR, homedir = os.homedir() } = {}) {
  let recorded = null; try { recorded = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')).home || null; } catch {}
  if (env.ACORA_HOME) return { home: path.resolve(env.ACORA_HOME), record: recorded };
  const home = recorded ? path.resolve(recorded) : path.resolve(env.ACORA_HOME_DEFAULT || path.join(homedir, 'Documents', 'Acora'));
  return { home, record: home };
}
const RESOLVED = resolveHome();
export const HOME = RESOLVED.home, HOME_RECORD = RESOLVED.record;

// 폴더·파일 이름 (Windows): 금지 문자 → _, 앞 점(숨은 폴더로 보여 다시 읽을 때 빠짐)·끝 점·공백 제거, 예약 이름(CON·NUL·COM1 …) 앞에 _ , 길이 60자. 비면 fallback
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
export function safeName(name, fallback = '이름없음') {
  let s = String(name ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().replace(/^[.\s]+/, '').slice(0, 60).replace(/[. ]+$/, '');
  if (!s) s = fallback;
  if (RESERVED.test(s)) s = '_' + s;
  return s;
}
// 같은 이름이 있으면 ' (2)', ' (3)' … (taken(이름) = 이미 쓰는지, 대소문자 무시는 부르는 쪽이 판단)
export function uniqueName(base, taken, ext = '') {
  let n = base + ext;
  for (let i = 2; taken(n); i++) n = `${base} (${i})${ext}`;
  return n;
}
