// 가짜 Supabase (시험 전용): Acora가 쓰는 만큼만 흉내 — 익명·이메일 코드 로그인, workflows·likes 표와 행 보안 규칙(supabase/schema.sql)
// 메일 코드는 항상 123456. 관리자 승인 = approve(id). 사용: const fk = await startFakeSupabase(port); … fk.close()
import http from 'node:http';
import crypto from 'node:crypto';

export async function startFakeSupabase(port, { key = 'fake-anon-key' } = {}) {
  const users = new Map(), tokens = new Map(), refresh = new Map(), workflows = new Map(), likes = new Set();
  const issue = (u) => { const at = 't' + crypto.randomBytes(8).toString('hex'), rt = 'r' + crypto.randomBytes(8).toString('hex'); tokens.set(at, u.id); refresh.set(rt, u.id);
    return { access_token: at, refresh_token: rt, expires_in: 3600, user: { id: u.id, email: u.email || '', is_anonymous: !u.email } }; };
  const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const pick = (row, sel) => (sel === '*' ? row : Object.fromEntries(sel.split(',').map((k) => [k, row[k]])));
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), M = req.method;
    let raw = ''; for await (const ch of req) raw += ch; const body = raw ? JSON.parse(raw) : {};
    if (req.headers.apikey !== key) return send(res, 401, { message: 'no apikey' });
    const bearer = String(req.headers.authorization || '').replace(/^Bearer /, ''), uid = tokens.get(bearer) || null, me = uid && users.get(uid);
    const q = (k) => { const v = u.searchParams.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
    // 로그인
    if (u.pathname === '/auth/v1/signup' && M === 'POST') { const x = { id: crypto.randomUUID() }; users.set(x.id, x); return send(res, 200, issue(x)); }
    if (u.pathname === '/auth/v1/otp' && M === 'POST') return send(res, 200, {});
    if (u.pathname === '/auth/v1/verify' && M === 'POST') {
      if (body.token !== '123456') return send(res, 403, { msg: 'Token has expired or is invalid' });
      let x = [...users.values()].find((y) => y.email === body.email); if (!x) { x = { id: crypto.randomUUID(), email: body.email }; users.set(x.id, x); }
      return send(res, 200, issue(x));
    }
    if (u.pathname === '/auth/v1/token' && M === 'POST') { const id = refresh.get(body.refresh_token); if (!id) return send(res, 400, { msg: 'Invalid Refresh Token' }); refresh.delete(body.refresh_token); return send(res, 200, issue(users.get(id))); }
    if (u.pathname === '/auth/v1/logout' && M === 'POST') { tokens.delete(bearer); return send(res, 204); }
    // workflows 표
    if (u.pathname === '/rest/v1/workflows') {
      if (M === 'GET') {
        const sel = u.searchParams.get('select') || '*';
        let rows = [...workflows.values()].filter((w) => w.status === 'approved' || (me && w.author_id === uid)); // 행 보안 규칙
        for (const k of ['id', 'status', 'author_id']) { const v = q(k); if (v) rows = rows.filter((w) => w[k] === v); }
        rows.sort((a, b) => b.likes - a.likes || b.created_at.localeCompare(a.created_at));
        return send(res, 200, rows.map((w) => pick(w, sel)));
      }
      if (M === 'POST') {
        if (!me || !me.email) return send(res, 403, { message: 'new row violates row-level security policy', code: '42501' });
        if (workflows.has(body.id)) return send(res, 409, { message: 'duplicate key', code: '23505' });
        workflows.set(body.id, { reviewed: false, review_note: '', ...body, author_id: uid, status: 'pending', likes: 0, created_at: new Date().toISOString() });
        return send(res, 201);
      }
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
    url: `http://127.0.0.1:${port}`, key, workflows, likes, users,
    approve: (id, reviewed = true) => { const w = workflows.get(id); if (w) { w.status = 'approved'; w.reviewed = reviewed; } return !!w; },
    seed: (row, authorId = crypto.randomUUID()) => workflows.set(row.id, { summary: '', industries: [], unit: '', setup: [], author_name: '', reviewed: false, review_note: '', likes: 0, status: 'approved', created_at: new Date().toISOString(), author_id: authorId, ...row }),
    close: () => new Promise((r) => srv.close(r)),
  };
}
