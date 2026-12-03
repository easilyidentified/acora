// Community (11-27 J, docs/specs/community-server-v0.md): 서버(Supabase)에는 올린 workflow와 좋아요만. 나머지는 모두 PC
// 흐름: Community 목록 → [다운로드] → <데이터 폴더>/workflows/<id>/<version>/workflow.json → Workflows 목록(그 업종 탭) → [Save] = 고정
//       내 workflow(대화에서 보낸 것) → [올리기] (이메일 코드 로그인) → 검수 대기 → 관리자 승인 → 공개
//       좋아요 = 익명 기기 신원(Supabase 익명 로그인)으로, 기기마다 하나 (이메일 로그인과 무관)
// 서버 주소·공개 키: shared/community-config.mjs (환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 우선). 표·권한 규칙 = supabase/schema.sql
// 로그인 토큰은 PC에만: <데이터 폴더>/community_auth.json (사람마다 {anon, email} 세션)
// 받는 꾸러미 = workflow.json 하나 (프로그램 든 꾸러미는 받지 않음). 받을 때 checkPack 다시 검사 (서버 검수와 별개)
// API (쓰기는 JSON + 같은 출처, server.mjs)
//   GET    /api/wf-community?as=[&fresh=1] → {ok, on, items:[{…꾸러미(checkPack), author, reviewed, likes, liked, have}], me:{email}|null, mine:[{id, title, status, note}], error?}
//   POST   /api/wf-community/download {as, id} → {ok, pack}
//   DELETE /api/wf-community/<id>?as= → {ok} (받은 것만)
//   POST   /api/wf-community/like {as, id, liked} → {ok, liked, likes}
//   POST   /api/wf-community/login {as, email} → {ok} (메일로 6자리 코드) · /verify {as, email, code} → {ok, me} · /logout {as}
//   GET    /api/wf-community/drafts?as= → {ok, drafts:[{convId, convTitle, planId, at, steps:[이름]}]} (내가 대화에서 보낸 workflow, 최근 30)
//   POST   /api/wf-community/upload {as, convId, planId, title, summary, industries, time:{min,max}, author} → {ok, id, status:'pending'}
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkPack, PACK_ID, PACK_VERSION, IND_KEYS } from '../shared/wfpack.mjs';
import { COMMUNITY } from '../shared/community-config.mjs';

const TTL = 60 * 1000, BODY_MAX = 1024 * 1024;
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const LIST_COLS = 'id,version,title,summary,industries,author_name,time_min,time_max,unit,setup,reviewed,likes,step_names'; // 11-27: 목록은 카드 정보만 (꾸러미 전체는 고를 때·받을 때)

export function createWfCommunity({ loadDomainStore, dataDir, url = process.env.ACORA_SUPABASE_URL || COMMUNITY.url, key = process.env.ACORA_SUPABASE_ANON_KEY || COMMUNITY.anonKey }) {
  const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
  const DL = path.join(dataDir, 'workflows'), AUTH = path.join(dataDir, 'community_auth.json');
  const base = String(url || '').replace(/\/+$/, '');
  const on = !!(base && key && /^https?:\/\//.test(base));

  // Supabase 호출 하나 (주소는 설정값만, 사용자 입력 아님). 실패 = 502 COMMUNITY_FETCH_FAILED (서버 말은 reason에 짧게)
  async function sb(p, { method = 'GET', body, token, prefer } = {}) {
    let r;
    try {
    // 새 키(sb_publishable_…)는 JWT가 아니라 Authorization에 넣지 않음: 로그인 전 = apikey만, 로그인 뒤 = 사용자 토큰
      r = await fetch(base + p, { method, signal: AbortSignal.timeout(10000),
        headers: { apikey: key, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(prefer ? { prefer } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch { throw err(502, 'COMMUNITY_FETCH_FAILED', 'Community 서버에 연결하지 못했어요.'); }
    const t = await r.text(); if (t.length > BODY_MAX) throw err(502, 'COMMUNITY_FETCH_FAILED', '서버 답이 너무 커요.');
    let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* 빈 답 */ }
    if (!r.ok) { const m = str(j?.msg || j?.message || j?.error_description || j?.error, 120); throw Object.assign(err(r.status === 401 || r.status === 403 ? r.status : 502, 'COMMUNITY_FETCH_FAILED', m || `Community 서버가 ${r.status}로 답했어요.`), { upstream: r.status, code: j?.code || j?.error_code }); }
    return j;
  }

  // 로그인 세션 (PC에만 저장, 파일 하나)
  const readAuth = () => { try { return JSON.parse(fs.readFileSync(AUTH, 'utf8')); } catch { return {}; } };
  const writeAuth = (a) => { const tmp = `${AUTH}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(a)); fs.renameSync(tmp, AUTH); };
  const keep = (s) => ({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: { id: s.user?.id, email: s.user?.email || '', is_anonymous: !!s.user?.is_anonymous } });
  const setSess = (as, kind, s) => { const a = readAuth(); a[as] = { ...(a[as] || {}) }; if (s) a[as][kind] = keep(s); else delete a[as][kind]; writeAuth(a); };
  async function sess(as, kind, { create = false } = {}) {
    let s = readAuth()[as]?.[kind];
    if (s && s.expires_at - 60 < Date.now() / 1000) {
      try { s = keep(await sb('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })); setSess(as, kind, s); }
      catch (e) { if (e.upstream >= 400 && e.upstream < 500) { setSess(as, kind, null); s = null; } else throw e; } // 토큰 만료·취소 → 다시 로그인
    }
    if (!s && create && kind === 'anon') { s = keep(await sb('/auth/v1/signup', { method: 'POST', body: { data: {} } })); setSess(as, 'anon', s); } // 익명 기기 신원 (좋아요용)
    return s || null;
  }
  const likeSess = (as, create) => sess(as, 'anon', { create }); // 좋아요는 늘 기기 신원 (이메일 로그인과 무관하게 같은 표시)

  let cache = null, cacheAt = 0;
  async function list(fresh) {
    if (!fresh && cache && Date.now() - cacheAt < TTL) return cache;
    const rows = await sb(`/rest/v1/workflows?select=${LIST_COLS}&status=eq.approved&order=likes.desc,created_at.desc&limit=200`);
    // 카드 정보만 (글이 늘어도 응답이 작게). 단계 이름(step_names)으로 카드의 작은 단계 그림. 전체 내용 = GET /api/wf-community/pack
    cache = (Array.isArray(rows) ? rows : []).filter((x) => typeof x?.id === 'string' && PACK_ID.test(x.id) && !/^acora\./.test(x.id) && PACK_VERSION.test(x.version || '') && str(x.title, 41))
      .map((x) => ({ id: x.id, version: x.version, title: str(x.title, 40), summary: str(x.summary, 120), author: str(x.author_name, 40),
        industries: (Array.isArray(x.industries) ? x.industries : []).filter((k) => IND_KEYS.includes(k)), time: { min: Math.max(1, +x.time_min || 1), max: Math.max(1, +x.time_max || 1) },
        unit: str(x.unit, 20), setup: (Array.isArray(x.setup) ? x.setup : []).map((v) => str(v, 30)).filter(Boolean).slice(0, 5), reviewed: x.reviewed === true, likes: Math.max(0, +x.likes || 0),
        steps: (Array.isArray(x.step_names) ? x.step_names : []).map((v) => str(v, 60)).slice(0, 40) }));
    cacheAt = Date.now(); return cache;
  }
  const have = (id) => { try { return fs.readdirSync(path.join(DL, id)).filter((v) => PACK_VERSION.test(v) && fs.existsSync(path.join(DL, id, v, 'workflow.json'))); } catch { return []; } };
  const newest = (vs) => vs.sort((a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; })[0] || null;
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS', '사용자를 확인할 수 없어요.'); return as; };
  const needOn = () => { if (!on) throw err(503, 'COMMUNITY_OFF', 'Community 서버가 아직 연결되지 않았어요.'); };
  // 내가 대화에서 보낸 workflow (AI가 만든 할 일 계획 제외)
  // 남이 만든 꾸러미: 규격 검사 + 이 앱에서만 정하는 칸은 덮어씀 (추천 탭·순서·공식 흉내 금지, 작성자 = 서버에 적힌 이름)
  async function fullPack(id) {
    if (typeof id !== 'string' || !PACK_ID.test(id)) throw err(400, 'INVALID_ID');
    const rows = await sb(`/rest/v1/workflows?select=id,version,author_name,pack&id=eq.${id}&status=eq.approved`);
    const x = Array.isArray(rows) && rows[0]; if (!x) throw err(404, 'WF_PACK_NOT_FOUND', 'Community 목록에 없는 workflow예요.');
    const raw = { ...(x.pack && typeof x.pack === 'object' ? x.pack : {}), rec: false, rank: 500, author: str(x.author_name, 40) };
    const c = checkPack(raw, { official: false, id: x.id, version: x.version });
    if (c.error) throw err(422, 'WF_PACK_INVALID', `받은 workflow가 규격에 맞지 않아요: ${c.error}`);
    return { raw, pack: c };
  }
  const drafts = (d, as) => (d.convs || []).filter((c) => c.owner === as).flatMap((c) => (c.plans || []).filter((p) => p.by !== 'claude' && p.nodes?.length).map((p) => ({ c, p })))
    .sort((a, b) => String(b.p.createdAt).localeCompare(String(a.p.createdAt))).slice(0, 30);

  async function route(req, res, u, { readJsonBody, sendJson }) {
    const p = u.pathname, M = req.method;
    if (!p.startsWith('/api/wf-community')) return false;
    if (p === '/api/wf-community' && M === 'GET') {
      const as = person(await loadDomainStore(), u.searchParams.get('as'));
      if (!on) { sendJson(res, 200, { ok: true, on: false, items: [], me: null, mine: [] }); return true; }
      const email = await sess(as, 'email').catch(() => null);
      try {
        const items = await list(u.searchParams.get('fresh') === '1');
        const ls = await likeSess(as, false).catch(() => null);
        const liked = new Set(ls ? ((await sb('/rest/v1/likes?select=workflow_id', { token: ls.access_token }).catch(() => [])) || []).map((x) => x.workflow_id) : []);
        const mine = email ? ((await sb(`/rest/v1/workflows?select=id,title,status,review_note&author_id=eq.${email.user.id}&order=created_at.desc`, { token: email.access_token }).catch(() => [])) || [])
          .map((x) => ({ id: x.id, title: x.title, status: x.status, note: x.review_note || '' })) : [];
        sendJson(res, 200, { ok: true, on: true, items: items.map((x) => ({ ...x, liked: liked.has(x.id), have: newest(have(x.id)) })), me: email ? { email: email.user.email } : null, mine });
      } catch (e) { sendJson(res, 200, { ok: true, on: true, items: [], me: email ? { email: email.user.email } : null, mine: [], error: e.reason || 'Community 목록을 읽지 못했어요.' }); }
      return true;
    }
    // 한 개의 전체 내용 (오른쪽 패널·신뢰 확인 창): GET /api/wf-community/pack?as=&id= → {ok, pack}
    if (p === '/api/wf-community/pack' && M === 'GET') {
      person(await loadDomainStore(), u.searchParams.get('as')); needOn();
      sendJson(res, 200, { ok: true, pack: (await fullPack(u.searchParams.get('id'))).pack }); return true;
    }
    if (p === '/api/wf-community/drafts' && M === 'GET') {
      const d = await loadDomainStore(), as = person(d, u.searchParams.get('as'));
      sendJson(res, 200, { ok: true, drafts: drafts(d, as).map(({ c, p: pl }) => ({ convId: c.id, convTitle: c.title, planId: pl.id, at: pl.createdAt, steps: pl.nodes.filter((n) => n.kind === 'step' || !n.kind).map((n) => n.name || n.items?.find((i) => i.text?.trim())?.text?.slice(0, 30) || '단계') })) });
      return true;
    }
    const dm = p.match(/^\/api\/wf-community\/([^/]+)$/);
    if (dm && M === 'DELETE') {
      person(await loadDomainStore(), u.searchParams.get('as'));
      const id = decodeURIComponent(dm[1]); if (!PACK_ID.test(id) || /^acora\./.test(id) || !have(id).length) throw err(404, 'WF_PACK_NOT_FOUND', '내려받은 workflow만 지울 수 있어요.');
      fs.rmSync(path.join(DL, id), { recursive: true, force: true });
      sendJson(res, 200, { ok: true }); return true;
    }
    if (M !== 'POST') return false;
    const b = await readJsonBody(req), d = await loadDomainStore(), as = person(d, b.as);
    needOn();
    if (p === '/api/wf-community/download') {
      if (b.trust !== true) throw err(400, 'TRUST_REQUIRED', '내용을 확인하고 신뢰한다고 골라야 받을 수 있어요.'); // 11-27: 받기 = 설치 = 신뢰 결정 (화면의 신뢰 확인 창)
      const { raw, pack: c } = await fullPack(b.id), x = { id: c.id, version: c.version, pack: raw };
      const to = path.join(DL, x.id, x.version); fs.mkdirSync(to, { recursive: true });
      const f = path.join(to, 'workflow.json'), tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(x.pack, null, 1)); fs.renameSync(tmp, f);
      for (const v of have(x.id)) if (v !== x.version) fs.rmSync(path.join(DL, x.id, v), { recursive: true, force: true }); // 옛 버전 정리
      sendJson(res, 200, { ok: true, pack: c }); return true;
    }
    if (p === '/api/wf-community/like') {
      if (typeof b.id !== 'string' || !PACK_ID.test(b.id) || typeof b.liked !== 'boolean') throw err(400, 'INVALID_LIKE');
      const s = await likeSess(as, true);
      try {
        if (b.liked) await sb('/rest/v1/likes', { method: 'POST', body: { workflow_id: b.id }, token: s.access_token, prefer: 'return=minimal' });
        else await sb(`/rest/v1/likes?workflow_id=eq.${b.id}`, { method: 'DELETE', token: s.access_token, prefer: 'return=minimal' });
      } catch (e) { if (!(b.liked && e.code === '23505')) throw e; } // 이미 누름 = 그대로
      const rows = await sb(`/rest/v1/workflows?select=likes&id=eq.${b.id}`).catch(() => null);
      const likes = Math.max(0, +rows?.[0]?.likes || 0); if (cache) cache = cache.map((x) => (x.id === b.id ? { ...x, likes } : x));
      sendJson(res, 200, { ok: true, liked: b.liked, likes }); return true;
    }
    if (p === '/api/wf-community/login') {
      const email = str(b.email, 254).toLowerCase(); if (!EMAIL.test(email)) throw err(400, 'INVALID_EMAIL', '이메일 주소를 확인해 주세요.');
      await sb('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } });
      sendJson(res, 200, { ok: true }); return true;
    }
    if (p === '/api/wf-community/verify') {
      const email = str(b.email, 254).toLowerCase(), code = str(b.code, 10);
      if (!EMAIL.test(email) || !/^\d{6,10}$/.test(code)) throw err(400, 'INVALID_CODE', '메일로 받은 숫자 코드를 넣어 주세요.');
      let s; try { s = await sb('/auth/v1/verify', { method: 'POST', body: { type: 'email', email, token: code } }); }
      catch (e) { if (e.upstream >= 400 && e.upstream < 500) throw err(400, 'INVALID_CODE', '코드가 맞지 않거나 시간이 지났어요.'); throw e; }
      setSess(as, 'email', s); sendJson(res, 200, { ok: true, me: { email: s.user?.email || email } }); return true;
    }
    if (p === '/api/wf-community/logout') {
      const s = readAuth()[as]?.email; setSess(as, 'email', null);
      if (s) sb('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {});
      sendJson(res, 200, { ok: true }); return true;
    }
    if (p === '/api/wf-community/upload') {
      const s = await sess(as, 'email'); if (!s) throw err(401, 'LOGIN_REQUIRED', '올리려면 이메일로 로그인해 주세요.');
      const hit = drafts(d, as).find((x) => x.c.id === b.convId && x.p.id === b.planId); if (!hit) throw err(404, 'DRAFT_NOT_FOUND', '올릴 workflow를 찾지 못했어요.');
      const title = str(b.title, 41), t = b.time || {}, min = Math.round(+t.min), max = Math.round(+t.max);
      if (!title || title.length > 40) throw err(400, 'INVALID_TITLE', '제목은 1~40자예요.');
      if (!(min >= 1 && max >= min && max <= 600)) throw err(400, 'INVALID_TIME', '걸리는 시간(분)을 확인해 주세요.');
      const industries = (Array.isArray(b.industries) ? b.industries : []).filter((k) => IND_KEYS.includes(k)).slice(0, 8);
      const id = `u${s.user.id.replace(/-/g, '').slice(0, 8)}.w${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
      // 빈칸에 채웠던 값(내 파일 경로 등)은 비우고 보냄. 그 밖의 단계 글은 사람이 올리기 화면에서 보고 고침
      const plan = { nodes: hit.p.nodes.map((n) => ({ id: n.id, kind: n.kind, ...(n.name ? { name: n.name } : {}), ...(n.pause ? { pause: true } : {}), ...(n.answer ? { answer: n.answer } : {}), pos: n.pos,
        items: (n.items || []).map((i) => ({ type: i.type, ...(i.label ? { label: i.label } : {}), ...(i.optional != null ? { optional: !!i.optional } : {}), text: i.type === 'blank' ? '' : i.text })) })), edges: hit.p.edges }; // optional = 빈칸(필수·선택, v6 U7g)
      const raw = { id, version: '1.0.0', title, summary: str(b.summary, 120), industries, time: { min, max }, setup: [], does: [], plan, author: str(b.author, 40) };
      const c = checkPack(raw, { official: false, id, version: '1.0.0' }); if (c.error) throw err(400, 'WF_PACK_INVALID', `올릴 수 없는 workflow예요: ${c.error}`);
      await sb('/rest/v1/workflows', { method: 'POST', token: s.access_token, prefer: 'return=minimal',
        body: { id, version: '1.0.0', title, summary: raw.summary, industries, time_min: min, time_max: max, unit: '', setup: [], pack: raw, author_name: raw.author, step_names: c.plan.nodes.filter((n) => n.kind === 'step').map((n) => n.name || '단계').slice(0, 40) } });
      sendJson(res, 200, { ok: true, id, status: 'pending' }); return true;
    }
    return false;
  }
  // Community 목록 (카드 정보) = Workflow 도우미가 Community 화면에서 고르는 목록 (server/wfhelper.mjs scope 'comm')
  return { route, items: async () => (on ? list(false) : []) };
}
