// 데이터 모양을 바꾸기 직전 Acora 데이터 사본 한 벌 (12-14 주인 결정: 매일 전체 백업 없앰)
// 부르는 곳 = 저장소가 옛 폴더를 옮기기 직전 (server/store/repo.mjs beforeMove, 앱 업데이트 뒤 첫 시작)
// 대상 = Acora 데이터만 (대화 · agent · Automation · 아티팩트) → <백업 폴더>\<YYYY-MM-DD_HHMM>\{data,home}
//   data = 데이터 폴더 (맨 위 electron/·run/ 제외, 안에 든 백업 폴더·HOME 제외)
//   home = HOME에서 작업 폴더(files\ · agents\<이름>\files\)와 .deleted\ 뺀 것 (사용자 파일 백업은 사용자 몫, Claude Code 방식)
//   백업 폴더 = 데이터 폴더 옆 backups (shared/os.cjs backupDir)
//   앞서 있던 사본(옛 매일 백업 포함)은 지우지 않음
// 링크(심볼릭·정션)는 따라가지 않고 건너뜀 (lstat) · 임시 이름 .tmp-<이름>에 다 쓴 뒤 이름 바꿈 (반쪽 백업 없음) · 원본은 읽기만
//   읽는 중 바뀌거나 잠긴 파일 = 건너뛰고 셈 (skipped) · 디스크 가득 등 그 밖의 실패 = 임시 폴더 지우고 실패
import fsp from 'node:fs/promises';
import path from 'node:path';

export const MARK = '.acora-backup';
const NAME = /^\d{4}-\d{2}-\d{2}_\d{4}(-\d+)?$/;
const SKIP_TOP = ['electron', 'run']; // 데이터 폴더 맨 위: Chromium 프로필(캐시) · 엔진에 넘길 때 다시 만드는 것 (server/store/paths.mjs runDir)
const SOFT = new Set(['ENOENT', 'EBUSY', 'EPERM', 'EACCES']); // 사라짐·잠김·권한 = 그 파일만 건너뜀
const pad = (n) => String(n).padStart(2, '0');
export const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`; };
const samePath = (a, b) => path.relative(path.resolve(a), path.resolve(b)) === ''; // Windows는 대소문자 무시

// 지우기: 링크는 링크만 (안으로 안 들어감), 폴더는 안부터
export async function rmSafe(p) {
  const st = await fsp.lstat(p).catch(() => null); if (!st) return;
  if (st.isSymbolicLink()) { await fsp.unlink(p).catch(() => fsp.rmdir(p)); return; }
  if (st.isDirectory()) { for (const e of await fsp.readdir(p)) await rmSafe(path.join(p, e)); await fsp.rmdir(p); return; }
  await fsp.unlink(p);
}

// dataDir · home · dir(백업 폴더) · now(시계, 시험이 넣음) · fs(시험이 실패를 넣음)
export function createBackup({ dataDir, home, dir, now = () => Date.now(), fs = fsp }) {
  const isMine = async (name) => { try { return (await fsp.lstat(path.join(dir, name, MARK))).isFile(); } catch { return false; } };

  async function copyTree(src, dst, skip, n, top = false) {
    await fs.mkdir(dst, { recursive: true });
    let items; try { items = await fs.readdir(src); } catch (e) { if (SOFT.has(e.code)) { n.skipped++; return; } throw e; }
    for (const name of items) {
      const s = path.join(src, name);
      if ((top && SKIP_TOP.includes(name)) || skip.some((x) => samePath(x, s))) continue;
      let st; try { st = await fs.lstat(s); } catch (e) { if (SOFT.has(e.code)) { n.skipped++; continue; } throw e; }
      if (st.isSymbolicLink()) { n.links++; continue; } // 링크(정션 포함)는 따라가지 않음
      if (st.isDirectory()) await copyTree(s, path.join(dst, name), skip, n);
      else if (st.isFile()) { try { await fs.copyFile(s, path.join(dst, name)); n.files++; } catch (e) { if (SOFT.has(e.code)) n.skipped++; else throw e; } }
    }
  }

  async function doRun() {
    const at = now();
    await fsp.mkdir(dir, { recursive: true });
    for (const x of await fsp.readdir(dir)) if (x.startsWith('.tmp-') && NAME.test(x.slice(5)) && await isMine(x)) await rmSafe(path.join(dir, x)); // 앞서 끊긴 임시 폴더
    let name = stamp(at);
    for (let i = 2; await fsp.lstat(path.join(dir, name)).then(() => true, () => false); i++) name = `${stamp(at)}-${i}`;
    const tmp = path.join(dir, '.tmp-' + name), n = { files: 0, skipped: 0, links: 0 };
    try {
      await fsp.mkdir(tmp);
      await fsp.writeFile(path.join(tmp, MARK), JSON.stringify({ at }));
      await copyTree(dataDir, path.join(tmp, 'data'), [dir, home], n, true);
      const agents = path.join(home, 'agents'), work = [path.join(home, 'files'), ...(await fsp.readdir(agents).catch(() => [])).map((a) => path.join(agents, a, 'files'))];
      await copyTree(home, path.join(tmp, 'home'), [dir, dataDir, path.join(home, '.deleted'), ...work], n);
      await fsp.rename(tmp, path.join(dir, name));
    } catch (e) { await rmSafe(tmp).catch(() => {}); throw e; }
    return { at, name, ...n };
  }
  let busy = null;
  const run = () => (busy ||= doRun().finally(() => { busy = null; })); // 한 번에 하나
  return { run };
}
