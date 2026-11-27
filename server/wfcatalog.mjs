// Workflows 목록 (11-27 E단계, docs/specs/build-plan-v1.md E). 꾸러미 규격 shared/wfpack.mjs
// 흐름: Community → [다운로드] → 내 PC 목록(이 목록) → [Save] = 고정 → Saved 탭. 다운로드한 것은 그 업종 탭에 공식과 섞여 보임
// 위치: 공식 = <저장소>/workflows/built/<id>/<version>/ · 다운로드 = <데이터 폴더>/workflows/<id>/<version>/ (같은 id면 공식이 이김, 버전은 가장 새것)
// API
//   GET /api/wf-catalog?as= → {ok, items:[꾸러미], saved:[id], tabs:[업종 키], industries:[[키, 이름]]}
//   PUT /api/wf-saved {as, id, saved} → {ok, saved} · 없는 id 고정 404 WF_PACK_NOT_FOUND (풀기는 검사 안 함)
//   PUT /api/wf-tabs {as, tabs:[업종 키]} → {ok, tabs} (순서 = 사람이 고른 순서)
//   SSE WF_CATALOG_UPDATED {as, saved, tabs} (그 사람 창에만)
// 저장: 도메인 저장소 d.wfSaved[handle] · d.wfTabs[handle] (mutateDomain, 원자적)
import fs from 'node:fs';
import path from 'node:path';
import { checkPack, PACK_ID, PACK_VERSION, IND_KEYS, INDUSTRIES, DEFAULT_TABS } from '../shared/wfpack.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OFFICIAL_DIR = path.join(ROOT, 'workflows', 'built');
const semver = (v) => v.split('.').map(Number);
const newer = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

export function createWfCatalog({ loadDomainStore, mutateDomain, sendSseTo, dataDir, log = console.error }) {
  const err = (code, msg) => Object.assign(new Error(msg || code), { statusCode: code });
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  const DL_DIR = path.join(dataDir, 'workflows');

  // 폴더 하나(공식·다운로드)의 꾸러미: id마다 가장 새 버전. 깨진 것은 건너뜀 (로그만)
  const scan = (dir, official) => {
    const out = new Map();
    let ids = []; try { ids = fs.readdirSync(dir); } catch { return out; }
    for (const id of ids) {
      if (!PACK_ID.test(id)) continue;
      let vers = []; try { vers = fs.readdirSync(path.join(dir, id)).filter((v) => PACK_VERSION.test(v)); } catch { continue; }
      for (const v of vers.sort((a, b) => (newer(a, b) ? -1 : 1))) {
        let raw; try { raw = JSON.parse(fs.readFileSync(path.join(dir, id, v, 'workflow.json'), 'utf8')); } catch { continue; }
        const c = checkPack(raw, { official, id, version: v });
        if (c.error) { log(`[wf-catalog] ${id}@${v} 건너뜀: ${c.error}`); continue; }
        out.set(id, c); break;
      }
    }
    return out;
  };
  // 매 요청 디스크에서 읽음 (파일이 작고, 다운로드·시험이 바로 반영)
  const all = () => { const m = scan(DL_DIR, false); for (const [id, p] of scan(OFFICIAL_DIR, true)) m.set(id, p); return [...m.values()].sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, 'ko')); }; // 순서 = rank → 제목
  const find = (id) => all().find((p) => p.id === id) || null;
  const savedOf = (d, as, items) => { const raw = Array.isArray(d.wfSaved?.[as]) ? d.wfSaved[as] : []; return items ? raw.filter((id) => items.some((p) => p.id === id)) : raw; };
  const tabsOf = (d, as) => (Array.isArray(d.wfTabs?.[as]) ? d.wfTabs[as].filter((k) => IND_KEYS.includes(k)) : DEFAULT_TABS);
  const bag = (dd, k) => { if (!dd[k] || typeof dd[k] !== 'object' || Array.isArray(dd[k])) dd[k] = {}; return dd[k]; };

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const p = url.pathname, M = req.method;
    if (p === '/api/wf-catalog' && M === 'GET') {
      const d = await loadDomainStore(), as = person(d, url.searchParams.get('as')), items = all();
      sendJson(res, 200, { ok: true, items, saved: savedOf(d, as, items), tabs: tabsOf(d, as), industries: INDUSTRIES }); return true;
    }
    if ((p === '/api/wf-saved' || p === '/api/wf-tabs') && M === 'PUT') {
      const b = await readJsonBody(req);
      let change;
      if (p === '/api/wf-saved') {
        if (typeof b.id !== 'string' || !PACK_ID.test(b.id)) throw err(400, 'INVALID_ID');
        if (typeof b.saved !== 'boolean') throw err(400, 'INVALID_SAVED');
        if (b.saved && !find(b.id)) throw err(404, 'WF_PACK_NOT_FOUND');
        change = (dd, as) => { const l = savedOf(dd, as).filter((x) => x !== b.id); bag(dd, 'wfSaved')[as] = b.saved ? [...l, b.id].slice(-200) : l; };
      } else {
        if (!Array.isArray(b.tabs) || b.tabs.length > IND_KEYS.length || b.tabs.some((k) => !IND_KEYS.includes(k))) throw err(400, 'INVALID_TABS');
        change = (dd, as) => { bag(dd, 'wfTabs')[as] = [...new Set(b.tabs)]; };
      }
      const { result } = await mutateDomain((dd) => { const as = person(dd, b.as); change(dd, as); return { as, saved: savedOf(dd, as), tabs: tabsOf(dd, as) }; });
      sendSseTo((cl) => cl.as === result.as, { type: 'WF_CATALOG_UPDATED', ...result });
      sendJson(res, 200, { ok: true, saved: result.saved, tabs: result.tabs }); return true;
    }
    return false;
  }
  return { route, find, all };
}
