// agent 프로필 사진 (Notion 페이지 아이콘처럼): png · jpeg · gif · webp, 5MB까지. 파일 = <데이터 폴더>\avatars\<agent id>.<확장자>
// API: POST /api/agents/:id/avatar {as, dataUrl} (주인만) · GET /api/agents/:id/avatar[?v=] · DELETE /api/agents/:id/avatar?as= (주인만)
// 버전: agent 기록의 avatarV (올린 시각 ms). 화면은 /api/agents/:id/avatar?v=<avatarV>로 부름 (v가 맞으면 오래 캐시)
// 커버 사진 (Notion 페이지 커버처럼, 11-24): 같은 규칙, 경로만 /cover · 파일 <id>.cover.<확장자> · 버전 coverV
import fs from 'node:fs';
import path from 'node:path';

export const AVATAR_MAX = 5 * 1024 * 1024; // 풀어 낸 바이트
export const AVATAR_BODY_MAX = Math.ceil(AVATAR_MAX / 3) * 4 + 64 * 1024; // base64 + JSON 여유 (server.mjs 본문 상한)
const TYPES = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
// 내용으로 종류 판정 (dataUrl에 적힌 종류는 믿지 않음). svg·html 등은 null
const sniff = (b) => {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return 'gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
};

const KINDS = { avatar: { key: 'avatarV', suf: '', code: 'AVATAR' }, cover: { key: 'coverV', suf: '.cover', code: 'COVER' } };

export function createAvatars({ loadDomainStore, mutateDomain, broadcastSse, dataDir }) {
  const dir = path.join(dataDir, 'avatars');
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
  const fileOf = (id, k = KINDS.avatar) => { for (const ext of Object.keys(TYPES)) { const f = path.join(dir, `${id}${k.suf}.${ext}`); if (fs.existsSync(f)) return { f, ext }; } return null; };
  const removeAll = (id, keep, k = KINDS.avatar) => { for (const ext of Object.keys(TYPES)) if (ext !== keep) fs.rmSync(path.join(dir, `${id}${k.suf}.${ext}`), { force: true }); };
  const ownerCheck = (d, id, as) => {
    if (!(d.people || []).some((x) => x.handle === as)) throw err(400, 'INVALID_AS');
    const a = (d.agents || []).find((x) => x.id === id); if (!a) throw err(404, 'AGENT_NOT_FOUND');
    if (a.owner !== as) throw err(403, 'NOT_OWNER'); return a;
  };
  const setV = async (id, as, v, k = KINDS.avatar) => {
    const { domain, result } = await mutateDomain((dd) => {
      const a = ownerCheck(dd, id, as);
      if (v === null) delete a[k.key]; else a[k.key] = Math.max(v, (a[k.key] || 0) + 1); // 같은 ms에 두 번 올려도 버전이 바뀜
      return a;
    });
    broadcastSse({ type: 'DOMAIN_MUTATED', version: domain.version, originId: 'avatars', mutation: 'AGENTS_UPDATED', entity: { id, [k.key]: result[k.key] ?? null } });
    return result[k.key] ?? null;
  };

  async function route(req, res, url, { readJsonBody, sendJson }) {
    const m = url.pathname.match(/^\/api\/agents\/([^/]+)\/(avatar|cover)$/);
    if (!m) return false;
    const id = m[1], M = req.method, k = KINDS[m[2]];
    if (!/^[\w-]{1,80}$/.test(id)) throw err(400, 'INVALID_ID'); // 파일 이름에 씀
    const self = req.headers['x-agent-id']; // agent 도구가 보낸 요청이면 자기 것만 (다른 쓰기 API와 같음)

    if (M === 'GET') {
      const d = await loadDomainStore(), a = (d.agents || []).find((x) => x.id === id), x = a?.[k.key] ? fileOf(id, k) : null;
      if (!x) { sendJson(res, 404, { ok: false, error: `${k.code}_NOT_FOUND` }); return true; }
      const fresh = url.searchParams.get('v') === String(a[k.key]);
      res.writeHead(200, { 'Content-Type': TYPES[x.ext], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'",
        'Cache-Control': fresh ? 'private, max-age=31536000, immutable' : 'no-cache', ETag: `"${a[k.key]}"` });
      res.end(fs.readFileSync(x.f)); return true;
    }
    if (M === 'POST') {
      if (self && self !== id) throw err(403, 'NOT_SELF');
      const b = await readJsonBody(req);
      ownerCheck(await loadDomainStore(), id, b.as);
      const mm = /^data:[\w/+.-]*;base64,([A-Za-z0-9+/]*={0,2})$/.exec(typeof b.dataUrl === 'string' ? b.dataUrl : '');
      if (!mm) throw err(400, 'INVALID_IMAGE');
      const b64 = mm[1];
      if (b64.length > Math.ceil(AVATAR_MAX / 3) * 4) throw err(413, `${k.code}_TOO_LARGE`);
      const buf = Buffer.from(b64, 'base64');
      if (buf.length > AVATAR_MAX) throw err(413, `${k.code}_TOO_LARGE`);
      const ext = sniff(buf); if (!ext) throw err(400, 'INVALID_IMAGE'); // png·jpeg·gif·webp만 (svg·html 거절)
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, `${id}${k.suf}.${ext}`), tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f);
      removeAll(id, ext, k); // 종류가 바뀌었으면 옛 파일 지움
      let v;
      try { v = await setV(id, b.as, Date.now(), k); } catch (e) { if (!(await loadDomainStore()).agents?.some((a) => a.id === id)) removeAll(id, null, k); throw e; } // 그사이 agent가 지워졌으면 파일도 정리
      sendJson(res, 200, { ok: true, [k.key]: v, type: TYPES[ext], size: buf.length, url: `/api/agents/${id}/${m[2]}?v=${v}` }); return true;
    }
    if (M === 'DELETE') {
      if (self && self !== id) throw err(403, 'NOT_SELF');
      const as = url.searchParams.get('as') || '';
      ownerCheck(await loadDomainStore(), id, as);
      removeAll(id, null, k);
      await setV(id, as, null, k);
      sendJson(res, 200, { ok: true, [k.key]: null }); return true;
    }
    return false;
  }

  // agent를 지운 뒤 (registry onDelete): 파일만 정리 (agent 기록은 이미 없음)
  const drop = (id) => { if (/^[\w-]{1,80}$/.test(id)) for (const k of Object.values(KINDS)) removeAll(id, null, k); };
  return { route, drop };
}
