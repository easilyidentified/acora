// 아티팩트 파일 감시 (v9 S6): 아티팩트 원본 = agent 폴더\artifacts\<이름>\index.html. AI(엔진 읽기·고치기 도구)·사람(편집기)이 파일을 직접 고쳐도
//   Acora가 알게 함 → 0.5초 모아서 onChange(id) (projects.mjs fileChanged: 내용 해시가 기록과 다를 때만 기록·화면 알림. Acora 자신의 저장은 해시가 같아 조용함)
// 감시를 못 하면(운영체제가 recursive 감시를 지원하지 않음 등) 로그 한 줄, 기능은 artifact_save 길만
import fs from 'node:fs';

export function watchArtifacts({ root, idAt, onChange, log = console.error, wait = 500 }) {
  const pend = new Set();
  let timer = null, w = null;
  const flush = () => { const ids = [...pend]; pend.clear(); for (const id of ids) Promise.resolve().then(() => onChange(id)).catch(log); };
  const hit = (_ev, f) => {
    const p = String(f || '').split(/[\\/]/); // <agent>/artifacts/<이름>/index.html
    if (p.length !== 4 || p[1] !== 'artifacts' || p[3] !== 'index.html') return;
    const id = idAt(p[0], p[2]); if (!id) return;
    pend.add(id); clearTimeout(timer); timer = setTimeout(flush, wait);
  };
  try { fs.mkdirSync(root, { recursive: true }); w = fs.watch(root, { recursive: true }, hit); w.on('error', (e) => log('[artwatch] 감시 멈춤: ' + e.message)); }
  catch (e) { log('[artwatch] 파일 감시를 못 함 (artifact_save 저장만 알림): ' + e.message); }
  return { close: () => { clearTimeout(timer); try { w?.close(); } catch {} } };
}
