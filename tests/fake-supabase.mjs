// 가짜 Supabase (시험 전용): Acora가 쓰는 만큼만 흉내 — 익명·이메일 코드 로그인, workflows·likes·profiles 표와 행 보안 규칙(supabase/schema.sql · 002 · 003 · 004),
//   skills·skill_likes 표 · rpc/skill_tried (005: 읽기 = 공개된 것 · 쓰기 = 관리자만 → 시험은 addSkill) · select의 '별칭:pack->칸' (꾸러미 속 값 꺼내 읽기)
//   profiles(id, nickname) = 읽기 공개 · 쓰기 자기 행 · 같은 이름(대소문자 무시) 23505 · 이름 규칙 위반 23514 (007) · workflows 넣기 = 내 profiles 행이 있어야 (004 insert guard)
//   workflows 고치기·지우기 (008 · schema): 자기 행만 · 고치면 검수 대기로 (좋아요·써 본 수·작성자 그대로) · 검수 대기 개수 제한 없음 · Storage 지우기 = 내 폴더 것만
//   써 본 횟수 함수 rpc/wf_tried · Storage 버킷 wf-media (올리기 = 이메일 로그인한 사람의 자기 폴더만 · 10MB · 허용 형식 · 공개 읽기)
// 목록 읽기 (v16 3단계): workflows·skills GET은 order=id.asc · id=gt.<id> · limit 받음, 한 번 최대 1,000줄 (진짜 기본값). 요청마다 기록 log = [{method, path, query, start, end}] (start·end = 순번: 요청이 닿은 차례 · 답이 끝난 차례, 시간 아님)
//   ctl.delay(ms) = 답하기 전 기다림 (동시에 묻는지 볼 때)
// 번역 (006): 두 표의 tr·tr_readme 칸 · rpc/push_tr(tok, kind, rows) = 토큰 sha256이 pushTok과 같을 때만 번역 두 칸을 씀 · 사용자 insert는 번역 칸을 비움 (insert guard)
// 메일 코드는 123456 (메일이 code8@…이면 8자리 12345678: 자릿수는 Supabase 설정, v19 A1) · 429 (너무 자주) = 메일 rate@…의 verify · ratesend@…의 otp. 관리자 승인 = approve(id). 사용: const fk = await startFakeSupabase(port); … fk.close()
import http from 'node:http';
import crypto from 'node:crypto';
import { badName } from '../shared/names.mjs'; // 닉네임 규칙 (supabase/007_names.sql nickname_ok가 이것의 사본)

const TYPES = ['research', 'marketing', 'sales', 'ops', 'dev', 'design', 'video'];
const MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];

export async function startFakeSupabase(port, { key = 'fake-anon-key', pushTok = 'fake-push-token' } = {}) {
  const users = new Map(), tokens = new Map(), refresh = new Map(), workflows = new Map(), likes = new Set(), files = new Map(), profiles = new Map(), skills = new Map(), skillLikes = new Set();
  const issue = (u) => { const at = 't' + crypto.randomBytes(8).toString('hex'), rt = 'r' + crypto.randomBytes(8).toString('hex'); tokens.set(at, u.id); refresh.set(rt, u.id);
    return { access_token: at, refresh_token: rt, expires_in: 3600, user: { id: u.id, email: u.email || '', is_anonymous: !u.email } }; };
  const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const pick = (row, sel) => (sel === '*' ? row : Object.fromEntries(sel.split(',').map((k) => { const m = k.match(/^(\w+):(\w+)->(\w+)$/); return m ? [m[1], row[m[2]]?.[m[3]] ?? null] : [k, row[k]]; })));
  const log = [], ctl = { delay: 0 }; let tick = 0;
  // 쪽 읽기: id 순(order=id.asc) · 그 id 뒤(id=gt.) · limit (한 번 최대 1,000줄)
  const paged = (rows, u) => {
    const gt = (u.searchParams.get('id') || '').match(/^gt[.](.*)$/), lim = +u.searchParams.get('limit') || 1000;
    if (gt) rows = rows.filter((r) => r.id > gt[1]);
    if ((u.searchParams.get('order') || '').startsWith('id.asc')) rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return rows.slice(0, Math.min(lim, 1000));
  };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), M = req.method;
    const rec = { method: M, path: u.pathname, query: u.search, start: ++tick, end: 0 }; log.push(rec); res.on('finish', () => { rec.end = ++tick; });
    const chunks = []; for await (const ch of req) chunks.push(ch); const buf = Buffer.concat(chunks);
    const body = /json/.test(req.headers['content-type'] || '') && buf.length ? JSON.parse(buf.toString('utf8')) : {};
    if (ctl.delay) await new Promise((r) => setTimeout(r, ctl.delay));
    // Storage 공개 읽기 (공개 버킷은 키 없이도 됨)
    const pub = u.pathname.match(/^\/storage\/v1\/object\/public\/wf-media\/(.+)$/);
    if (pub && M === 'GET') { const f = files.get(decodeURIComponent(pub[1])); if (!f) return send(res, 400, { error: 'not_found', message: 'Object not found' }); res.writeHead(200, { 'content-type': f.type, 'content-length': f.buf.length }); return res.end(f.buf); }
    if (req.headers.apikey !== key) return send(res, 401, { message: 'no apikey' });
    const bearer = String(req.headers.authorization || '').replace(/^Bearer /, ''), uid = tokens.get(bearer) || null, me = uid && users.get(uid);
    const q = (k) => { const v = u.searchParams.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
    // 로그인
    if (u.pathname === '/auth/v1/signup' && M === 'POST') { const x = { id: crypto.randomUUID() }; users.set(x.id, x); return send(res, 200, issue(x)); }
    if (M === 'POST' && ((u.pathname === '/auth/v1/verify' && /^rate@/.test(body.email || '')) || (u.pathname === '/auth/v1/otp' && /^ratesend@/.test(body.email || '')))) return send(res, 429, { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' });
    if (u.pathname === '/auth/v1/otp' && M === 'POST') return send(res, 200, {});
    if (u.pathname === '/auth/v1/verify' && M === 'POST') {
      if (body.token !== (/^code8@/.test(body.email || '') ? '12345678' : '123456')) return send(res, 403, { msg: 'Token has expired or is invalid' });
      let x = [...users.values()].find((y) => y.email === body.email); if (!x) { x = { id: crypto.randomUUID(), email: body.email }; users.set(x.id, x); }
      return send(res, 200, issue(x));
    }
    if (u.pathname === '/auth/v1/token' && M === 'POST') { const id = refresh.get(body.refresh_token); if (!id) return send(res, 400, { msg: 'Invalid Refresh Token' }); refresh.delete(body.refresh_token); return send(res, 200, issue(users.get(id))); }
    if (u.pathname === '/auth/v1/logout' && M === 'POST') { tokens.delete(bearer); return send(res, 204); }
    // Storage 올리기 (003 규칙): 이메일 로그인 · 첫 폴더 = 내 id · 10MB · 허용 형식 · 덮어쓰기 없음
    const up = u.pathname.match(/^\/storage\/v1\/object\/wf-media\/(.+)$/);
    if (up && M === 'POST') {
      const k = decodeURIComponent(up[1]);
      if (!me || !me.email || k.split('/')[0] !== uid) return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      if (buf.length > 10485760) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
      const type = String(req.headers['content-type'] || '').split(';')[0];
      if (!MIMES.includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` });
      if (files.has(k)) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      files.set(k, { buf, type, owner: uid }); return send(res, 200, { Key: `wf-media/${k}` });
    }
    // Storage 지우기 (003 "wf-media 내 것 지우기"): DELETE /storage/v1/object/wf-media {prefixes:[열쇠…]} = 내 폴더 것만 지워짐 (남의 것·없는 것은 조용히 넘어감)
    if (u.pathname === '/storage/v1/object/wf-media' && M === 'DELETE') {
      if (!me) return send(res, 401, { message: 'JWT required' });
      const gone = []; for (const k of Array.isArray(body.prefixes) ? body.prefixes : []) if (String(k).split('/')[0] === uid && files.delete(k)) gone.push({ name: k });
      return send(res, 200, gone);
    }
    // 써 본 횟수 (003 wf_tried): 공개된 것만 +1, 로그인 없이
    if (u.pathname === '/rest/v1/rpc/wf_tried' && M === 'POST') { const w = workflows.get(body.wf_id); if (w && w.status === 'approved') w.tries++; return send(res, 204); }
    // skill (005): 읽기 = 공개된 것만 · 설치 횟수 함수 · 좋아요 = likes와 같은 모양
    if (u.pathname === '/rest/v1/rpc/push_tr' && M === 'POST') {
      if (crypto.createHash('sha256').update(String(body.tok ?? '')).digest('hex') !== crypto.createHash('sha256').update(pushTok).digest('hex')) return send(res, 400, { message: 'denied', code: 'P0001' });
      const tb = body.kind === 'workflow' ? workflows : body.kind === 'skill' ? skills : null; if (!tb) return send(res, 400, { message: 'kind must be workflow or skill', code: 'P0001' });
      let n = 0; for (const r of Array.isArray(body.rows) ? body.rows.slice(0, 60) : []) { const x = tb.get(r.id); if (x) { x.tr = r.tr || {}; x.tr_readme = r.tr_readme || {}; n++; } }
      return send(res, 200, n);
    }
    if (u.pathname === '/rest/v1/rpc/skill_tried' && M === 'POST') { const s = skills.get(body.sk_id); if (s && s.status === 'approved') s.tries++; return send(res, 204); }
    if (u.pathname === '/rest/v1/skills' && M === 'GET') {
      let rows = [...skills.values()].filter((s) => s.status === 'approved'); const id = q('id'); if (id) rows = rows.filter((s) => s.id === id);
      rows.sort((a, b) => b.likes - a.likes || b.created_at.localeCompare(a.created_at));
      return send(res, 200, paged(rows, u).map((s) => pick(s, u.searchParams.get('select') || '*')));
    }
    if (u.pathname === '/rest/v1/skill_likes') {
      if (!me) return send(res, 401, { message: 'JWT required' });
      if (M === 'GET') return send(res, 200, [...skillLikes].filter((k) => k.endsWith('|' + uid)).map((k) => ({ skill_id: k.split('|')[0] })));
      const id = M === 'POST' ? body.skill_id : q('skill_id'), s = skills.get(id), k = `${id}|${uid}`;
      if (M === 'POST') { if (!s || s.status !== 'approved') return send(res, 403, { message: 'row-level security', code: '42501' }); if (skillLikes.has(k)) return send(res, 409, { message: 'duplicate key', code: '23505' }); skillLikes.add(k); s.likes++; return send(res, 201); }
      if (M === 'DELETE') { if (skillLikes.delete(k) && s) s.likes = Math.max(0, s.likes - 1); return send(res, 204); }
    }
    // profiles 표 (004): 읽기 = id=eq. 또는 id=in.(…) · 쓰기 = upsert 자기 행 (on_conflict=id, merge-duplicates)
    if (u.pathname === '/rest/v1/profiles') {
      if (M === 'GET') {
        const eq = q('id'), inn = (u.searchParams.get('id') || '').match(/^in\.\((.*)\)$/), ids = eq ? [eq] : inn ? inn[1].split(',') : [...profiles.keys()];
        return send(res, 200, ids.filter((id) => profiles.has(id)).map((id) => pick({ id, nickname: profiles.get(id) }, u.searchParams.get('select') || '*')));
      }
      if (M === 'POST') {
        if (!me || !me.email || body.id !== uid) return send(res, 403, { message: 'new row violates row-level security policy', code: '42501' });
        const n = String(body.nickname || '');
        if (badName(n)) return send(res, 400, { message: 'new row violates check constraint "nickname_ok"', code: '23514' });
        if ([...profiles].some(([id, x]) => id !== uid && x.toLowerCase() === n.toLowerCase())) return send(res, 409, { message: 'duplicate key value violates unique constraint "profiles_nickname_lower"', code: '23505' });
        profiles.set(uid, n); return send(res, 201);
      }
    }
    // workflows 표
    if (u.pathname === '/rest/v1/workflows') {
      if (M === 'GET') {
        const sel = u.searchParams.get('select') || '*';
        let rows = [...workflows.values()].filter((w) => w.status === 'approved' || (me && w.author_id === uid)); // 행 보안 규칙
        for (const k of ['id', 'status', 'author_id']) { const v = q(k); if (v) rows = rows.filter((w) => w[k] === v); }
        rows.sort((a, b) => b.likes - a.likes || b.created_at.localeCompare(a.created_at));
        return send(res, 200, paged(rows, u).map((w) => pick(w, sel)));
      }
      if (M === 'POST') {
        if (!me || !me.email || !profiles.has(uid)) return send(res, 403, { message: 'new row violates row-level security policy', code: '42501' }); // 004 insert guard = 닉네임 있어야
        if (workflows.has(body.id)) return send(res, 409, { message: 'duplicate key', code: '23505' });
        const bad = !(Array.isArray(body.types) ? body.types : []).every((t) => TYPES.includes(t)) || Buffer.byteLength(JSON.stringify(body.pack || {})) > 1048576 || JSON.stringify(body.map || {}).length > 16384
          || [body.time_min, body.time_max].some((t) => t != null && !(t >= 1 && t <= 600)) || (body.time_min != null && body.time_max != null && body.time_min > body.time_max); // 003 types_known · pack_small · map_small · 시간
        if (bad) return send(res, 400, { message: 'new row violates check constraint', code: '23514' });
        workflows.set(body.id, { types: [], map: { nodes: [], edges: [] }, time_min: null, industries: [], time_max: null, step_names: [], ...body, tr: {}, tr_readme: {}, reviewed: false, review_note: '', author_id: uid, status: 'pending', likes: 0, tries: 0, created_at: new Date().toISOString() });
        return send(res, 201);
      }
    }
    // 고치기 (008): 이메일 로그인한 작성자의 자기 행만 (남의 것 = 0줄) · 서버가 정하는 칸은 옛 값 · 상태 = 검수 대기 · 번역 비움 (workflows_guard) · 표 조건(003)은 넣을 때와 같음
    //   지우기 (schema "내 것 지우기"): 자기 행만. 둘 다 Prefer return=representation이면 바뀐 줄을 돌려줌
    if (u.pathname === '/rest/v1/workflows' && (M === 'PATCH' || M === 'DELETE')) {
      if (!me) return send(res, 401, { message: 'JWT required' });
      const w = workflows.get(q('id')), mineRow = w && w.author_id === uid && (M === 'DELETE' || !!me.email), back = /return=representation/.test(req.headers.prefer || '');
      if (!mineRow) return back ? send(res, 200, []) : send(res, 204);
      if (M === 'DELETE') { workflows.delete(w.id); for (const k of [...likes]) if (k.startsWith(w.id + '|')) likes.delete(k); return back ? send(res, 200, [w]) : send(res, 204); }
      const n = { ...w, ...body };
      const bad = !(Array.isArray(n.types) ? n.types : []).every((t) => TYPES.includes(t)) || Buffer.byteLength(JSON.stringify(n.pack || {})) > 1048576 || JSON.stringify(n.map || {}).length > 16384
        || [n.time_min, n.time_max].some((t) => t != null && !(t >= 1 && t <= 600)) || (n.time_min != null && n.time_max != null && n.time_min > n.time_max);
      if (bad) return send(res, 400, { message: 'new row violates check constraint', code: '23514' });
      Object.assign(w, n, { id: w.id, author_id: w.author_id, created_at: w.created_at, likes: w.likes, tries: w.tries, status: 'pending', reviewed: false, review_note: '', tr: {}, tr_readme: {} });
      return back ? send(res, 200, [w]) : send(res, 204);
    }
    // likes 표
    if (u.pathname === '/rest/v1/likes') {
      if (!me) return send(res, 401, { message: 'JWT required' });
      if (M === 'GET') return send(res, 200, [...likes].filter((k) => k.endsWith('|' + uid)).map((k) => ({ workflow_id: k.split('|')[0] })));
      const id = M === 'POST' ? body.workflow_id : q('workflow_id'), w = workflows.get(id), k = `${id}|${uid}`;
      if (M === 'POST') { if (!w || w.status !== 'approved') return send(res, 403, { message: 'row-level security', code: '42501' }); if (likes.has(k)) return send(res, 409, { message: 'duplicate key', code: '23505' }); likes.add(k); w.likes++; return send(res, 201); }
      if (M === 'DELETE') { if (likes.delete(k) && w) w.likes = Math.max(0, w.likes - 1); return send(res, 204); }
    }
    send(res, 404, { message: 'not found' });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${port}`, key, log, ctl, workflows, likes, users, files, profiles, skills, skillLikes,
    addSkill: (row) => skills.set(row.id, { summary: '', types: [], readme: '', tr: {}, tr_readme: {}, stars: 0, stars_at: null, likes: 0, tries: 0, status: 'approved', created_at: new Date().toISOString(), ...row }), // 관리자 등록 (tools/skill-push)
    approve: (id, reviewed = true) => { const w = workflows.get(id); if (w) { w.status = 'approved'; w.reviewed = reviewed; } return !!w; },
    seed: (row, authorId = crypto.randomUUID()) => workflows.set(row.id, { summary: '', types: [], tr: {}, tr_readme: {}, map: { nodes: [], edges: [] }, time_min: null, time_max: null, author_name: '', reviewed: false, review_note: '', likes: 0, tries: 0, status: 'approved', created_at: new Date().toISOString(), author_id: authorId, ...row }),
    putFile: (k, buf, type) => files.set(k, { buf, type }), // 시험: 이미 올라간 파일
    close: () => new Promise((r) => srv.close(r)),
  };
}
