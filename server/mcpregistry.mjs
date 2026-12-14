// 공식 MCP 레지스트리 목록 (Plugins '둘러보기', Q2). 서버가 받아 DATA\plugins_registry.json에 남기고, 하루가 지났거나 fresh면 뒤에서 새로 받음 (화면은 마지막으로 받은 것)
//   주소 = 앱이 정한 한 곳 (ACORA_MCP_REGISTRY_URL로 바꿈 · 빈 값이면 받지 않음. 시험은 가짜 서버). 사람이 적는 주소가 아니라 netguard를 거치지 않음
//   받은 글은 믿지 않음: 이름·설명·주소만 읽고, 주소만으로 쓰는 것만 남김 = https 주소가 있고 머리값(키)·변수({…})가 필요 없는 서버 (명령으로 도는 패키지는 빠짐)
//   알려 주기만 함 (12-01 단순화): Acora에 넣지 않음. 화면은 저장소·홈페이지로 나가는 버튼만, 추가는 엔진에서
// list({fresh}) → { items:[{ id(레지스트리 이름), title, description, url, version, link }], at, refreshing, error(마지막 받기 실패 이유, 없으면 '') }
import fs from 'node:fs';
import path from 'node:path';

export const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers';
const TTL = 24 * 3600_000, RETRY = 60_000, PAGES = 5, TIMEOUT = 8000;

// 레지스트리 답 한 쪽 → 항목들 (모양: {servers:[{server:{…}, _meta} | {…}], metadata:{nextCursor}})
export function readRegistry(json) {
  return (Array.isArray(json?.servers) ? json.servers : []).flatMap((x) => {
    const s = x?.server || x, meta = x?._meta?.['io.modelcontextprotocol.registry/official'];
    if (!s || typeof s.name !== 'string' || meta?.isLatest === false || (meta?.status && meta.status !== 'active')) return [];
    const rm = (Array.isArray(s.remotes) ? s.remotes : []).find((r) => typeof r?.url === 'string' && /^https:\/\/[^\s{}]+$/.test(r.url) && r.url.length <= 300 && !(Array.isArray(r.headers) && r.headers.some((h) => h?.isRequired)));
    if (!rm) return [];
    const link = typeof s.repository?.url === 'string' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+/.test(s.repository.url) ? s.repository.url : '';
    return [{ id: s.name.slice(0, 200), title: String(s.title || s.name.split('/').pop()).slice(0, 80), description: String(s.description || '').slice(0, 300), url: rm.url, version: String(s.version || '').slice(0, 40), link }];
  });
}

export function createRegistry({ dataDir, url = process.env.ACORA_MCP_REGISTRY_URL ?? REGISTRY_URL }) {
  const file = path.join(dataDir, 'plugins_registry.json');
  let cache = undefined, running = null, error = '', tried = 0; // error = 마지막 받기가 실패한 이유 (v19 U5: 빈 목록으로 숨기지 않음) · tried = 그때 (바로 되풀이하지 않게)
  const load = () => { if (cache !== undefined) return cache; cache = null; try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(j.items) && typeof j.at === 'string') cache = j; } catch {} return cache; };
  async function fetchAll() {
    const byId = new Map(); let cursor = '';
    for (let i = 0; i < PAGES; i++) {
      const u = new URL(url); u.searchParams.set('limit', '100'); if (cursor) u.searchParams.set('cursor', cursor);
      const r = await fetch(u, { signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'application/json', 'user-agent': 'acora-fetch/0' }, redirect: 'error' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      for (const it of readRegistry(j)) byId.set(it.id, it);
      cursor = j?.metadata?.nextCursor || j?.metadata?.next_cursor || ''; if (!cursor) break;
    }
    return [...byId.values()];
  }
  function list({ fresh = false } = {}) {
    const c = load();
    if (url && !running && (fresh || ((!c || Date.now() - Date.parse(c.at) > TTL) && Date.now() - tried > RETRY))) {
      tried = Date.now();
      running = fetchAll().then((items) => { error = ''; cache = { at: new Date().toISOString(), items }; try { fs.writeFileSync(file, JSON.stringify(cache)); } catch {} })
        .catch((e) => { console.error('[plugins] MCP 레지스트리', e.message); error = String(e.message || e).slice(0, 200); }) // 실패 = 마지막으로 받은 목록 그대로 + 오류 한 줄 (1분 안에는 되풀이하지 않음, fresh는 바로)
        .finally(() => { running = null; });
    }
    return { items: cache?.items || [], at: cache?.at || null, refreshing: !!running, error };
  }
  return { list };
}
