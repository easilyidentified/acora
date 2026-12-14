// 사용자 자산 폴더(HOME) 감시 하나 (v9 S6 아티팩트 파일 감시 → v19 B2에서 HOME 전체로 넓힘). 사람(탐색기·편집기)·AI(엔진 파일 도구)가 폴더를 직접 바꿔도 Acora가 알게 함
// 보는 것 (묶음 = agent 폴더 하나 | HOME 바로 아래 = agent 없음. 폴더 → 묶음은 저장소 groupAt, Automation 폴더 이름도 거기서)
//   agents\<agent>\artifacts\<이름> · artifacts\<이름>            폴더 생김·지움 (+ 그 안 meta.json · index.html) → onArts([묶음…])
//   …\artifacts\<이름>\index.html                                  내용 바뀜 → onFile(agent 폴더 이름 | null, 아티팩트 폴더 이름)
//   agents\<agent>\automations\*.json · automations\*.json         생김·바뀜·지움 → onAutos([묶음…])
// 모아서 한 번 (wait ms 조용해진 뒤): 묶음 다시 읽기(onArts) → 파일 내용(onFile) → Automation(onAutos). 받는 쪽이 디스크와 기록을 견줘 다를 때만 반영·알림 (Acora 자신의 쓰기 = 같음 → 조용함)
// 감시가 죽으면(폴더가 통째로 지워짐 등) 다시 걺: 1초 뒤부터 간격을 늘려 (최대 30초). 걸 때마다 onAttach() = 놓친 것이 없게 전체를 한 번 다시 읽음 (처음 걸 때도: 앱이 꺼져 있던 동안 바뀐 것)
//   운영체제가 하위 폴더 감시를 지원하지 않으면 로그 한 줄 (다시 걸지 않음. 앱 안 저장·시작 때 읽기는 그대로)
import fs from 'node:fs';

export function watchHome({ root, groupAt, onArts, onFile, onAutos, onAttach, log = console.error, wait = 300, retry = 1000, watch = fs.watch }) {
  const arts = new Set(), autos = new Set(), files = new Map();
  let timer = null, again = null, w = null, closed = false, gap = retry, busy = Promise.resolve();
  const run = (fn) => { busy = busy.then(fn).catch(log); };
  const flush = () => {
    const a = [...arts], f = [...files.values()], u = [...autos]; arts.clear(); files.clear(); autos.clear();
    run(async () => {
      if (a.length) await onArts(a);
      for (const [agent, name] of f) await onFile(agent, name);
      if (u.length) await onAutos(u);
    });
  };
  const hit = (_ev, f) => {
    const p = String(f || '').split(/[\\/]/).filter(Boolean);
    const inAgent = p[0] === 'agents', agent = inAgent ? p[1] : null, rest = inAgent ? p.slice(2) : p;
    if ((inAgent && !agent) || !rest.length) return;
    const g = groupAt(agent); if (!g) return;
    if (rest[0] === 'artifacts' && (rest.length <= 2 || (rest.length === 3 && (rest[2] === 'meta.json' || rest[2] === 'index.html')))) {
      arts.add(g.id);
      if (rest[2] === 'index.html') files.set(`${agent}/${rest[1]}`, [agent, rest[1]]);
    } else if (rest[0] === g.wf && (rest.length === 1 || (rest.length === 2 && rest[1].endsWith('.json')))) autos.add(g.id);
    else return;
    clearTimeout(timer); timer = setTimeout(flush, wait);
  };
  const lost = (e) => {
    if (closed) return;
    try { w?.close(); } catch {} w = null;
    if (e?.code === 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') { log('[artwatch] 폴더 감시를 못 함 (앱 안 저장만 알림): ' + e.message); return; }
    log('[artwatch] 감시 끊김, 다시 걺: ' + (e?.message || e));
    clearTimeout(again); again = setTimeout(attach, gap); again.unref?.(); gap = Math.min(gap * 2, 30000);
  };
  function attach() {
    if (closed) return;
    try { fs.mkdirSync(root, { recursive: true }); w = watch(root, { recursive: true }, hit); w.on('error', lost); }
    catch (e) { lost(e); return; }
    gap = retry;
    if (onAttach) run(onAttach);
  }
  attach();
  return { close: () => { closed = true; clearTimeout(timer); clearTimeout(again); try { w?.close(); } catch {} }, idle: () => busy };
}
