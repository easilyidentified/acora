// 고정(pin): 사람마다 왼쪽 'Pinned'에 둘 Workflow·보드. 계약: docs/specs/batch-e-u-html.md
// API: GET /api/pins?as= → {ok, pins:[{kind:'wf'|'board', id}]} · PUT /api/pins {as, kind, id, pinned} → {ok, pins} · SSE PINS_UPDATED {as, pins} (그 사람 창에만)
// 저장: 도메인 저장소 d.pins[handle] (mutateDomain = 임시 파일 → 교체, 원자적). 순서 = 고정한 순서
// 고정할 때 검사: 대상이 있어야(404 WORKFLOW_NOT_FOUND · CANVAS_NOT_FOUND) 하고 내 것(403 NOT_OWNER). 풀 때는 검사 안 함 (지운 대상도 풀 수 있게)
// 지워졌거나 내 것이 아니게 된 대상은 읽을 때 걸러 냄 (저장소 정리는 그 사람의 다음 PUT 때)
const KINDS = ['wf', 'board'];

export function createPins({ loadDomainStore, mutateDomain, sendSseTo, blocks }) {
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS'); return as; };
  // 보드는 격자 보드만 (옛 자유 캔버스는 숨김). 보드 주인 = canvas.owner (server/blocks.mjs 이전이 붙임)
  const target = (d, kind, id) => (kind === 'wf' ? (d.workflows || []).find((w) => w && w.id === id) : (d.canvases || []).find((c) => c && c.mode === 'grid' && c.id === id));
  const pinsOf = (d, as) => {
    const raw = d.pins && typeof d.pins === 'object' && Array.isArray(d.pins[as]) ? d.pins[as] : [];
    return raw.filter((x) => x && KINDS.includes(x.kind) && typeof x.id === 'string' && target(d, x.kind, x.id)?.owner === as).map((x) => ({ kind: x.kind, id: x.id }));
  };

  async function route(req, res, url, { readJsonBody, sendJson }) {
    if (url.pathname !== '/api/pins') return false;
    const M = req.method;
    if (M !== 'GET' && M !== 'PUT') return false;
    await blocks.migrateCanvases(); // 보드에 주인이 붙은 뒤에 판단
    if (M === 'GET') {
      const d = await loadDomainStore();
      sendJson(res, 200, { ok: true, pins: pinsOf(d, person(d, url.searchParams.get('as'))) }); return true;
    }
    const b = await readJsonBody(req);
    if (!KINDS.includes(b.kind)) throw err(400, 'INVALID_KIND');
    if (typeof b.id !== 'string' || !b.id || b.id.length > 200) throw err(400, 'INVALID_ID');
    if (typeof b.pinned !== 'boolean') throw err(400, 'INVALID_PINNED');
    const { result } = await mutateDomain((dd) => {
      const as = person(dd, b.as), same = (x) => x.kind === b.kind && x.id === b.id;
      let list = pinsOf(dd, as);
      if (b.pinned) {
        const t = target(dd, b.kind, b.id);
        if (!t) throw err(404, b.kind === 'wf' ? 'WORKFLOW_NOT_FOUND' : 'CANVAS_NOT_FOUND');
        if (t.owner !== as) throw err(403, 'NOT_OWNER');
        if (!list.some(same)) list.push({ kind: b.kind, id: b.id });
      } else list = list.filter((x) => !same(x));
      if (!dd.pins || typeof dd.pins !== 'object' || Array.isArray(dd.pins)) dd.pins = {};
      dd.pins[as] = list;
      return { as, pins: list };
    });
    sendSseTo((cl) => cl.as === result.as, { type: 'PINS_UPDATED', as: result.as, pins: result.pins });
    sendJson(res, 200, { ok: true, pins: result.pins }); return true;
  }
  return { route };
}
