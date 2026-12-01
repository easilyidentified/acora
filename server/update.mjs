// 새 버전 알림 (11-27 공개 전 점검 E): 서명 전까지는 자동 설치 없이 '새 버전 있음 → GitHub Releases 페이지에서 직접 받기'만
// GET /api/app/update → {ok, current, latest|null, url|null} (GitHub 공개 API, 6시간마다 한 번, 실패하면 latest null)
// 저장소: shared/community-config.mjs RELEASES.repo ('주인/저장소'). 비우면 확인 안 함
import fs from 'node:fs';
import path from 'node:path';
import { safeGet } from './netguard.mjs';
import { RELEASES } from '../shared/community-config.mjs';

const TTL = 6 * 3600 * 1000;
const ver = (v) => String(v || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
export const newer = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

export function createUpdate({ repo = process.env.ACORA_RELEASES_REPO ?? RELEASES.repo, get = safeGet } = {}) {
  const current = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8')).version;
  let cache = null, at = 0;
  async function check() {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return { latest: null, url: null };
    if (cache && Date.now() - at < TTL) return cache;
    try {
      const r = await get(`https://api.github.com/repos/${repo}/releases/latest`, { timeoutMs: 8000, maxBytes: 512 * 1024, headers: { accept: 'application/vnd.github+json' } });
      const j = r.status === 200 && r.body ? JSON.parse(r.body.toString('utf8')) : null;
      const tag = typeof j?.tag_name === 'string' ? j.tag_name : null;
      cache = { latest: tag && newer(tag, current) ? tag.replace(/^v/, '') : null, url: `https://github.com/${repo}/releases/latest` };
    } catch { cache = { latest: null, url: null }; }
    at = Date.now(); return cache;
  }
  async function route(req, res, url, { sendJson }) {
    if (url.pathname !== '/api/app/update' || req.method !== 'GET') return false;
    sendJson(res, 200, { ok: true, current, ...(await check()) }); return true;
  }
  return { route, current };
}
