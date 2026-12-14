// 노션 webhook 받는 곳 (노드 v2 N5, docs/specs/hook-start-v0.md). 배포: supabase functions deploy notion-hook --no-verify-jwt (노션은 Supabase 토큰을 안 보냄)
// POST /functions/v1/notion-hook?k=<hook_links.token>
//   1) {verification_token} = 노션 구독 확인: 그 열쇠의 notion_secret이 비었을 때만 적음 (주소가 새도 키를 바꿔치지 못하게. 다시 만들 때 = PC에서 새 주소)
//   2) 이벤트 = X-Notion-Signature(sha256=HMAC-SHA256(notion_secret, 받은 글 그대로)) 확인 → 신호 한 행 (같은 이벤트 id = 한 번)
//   신호 = {id, source:'notion', type, at, db?, page?:{id, url}} (노션은 id만 보냄: 제목·내용은 단계에서 AI가 노션 연결로 읽음)
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const ok = (s = 200) => new Response(null, { status: s });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function hmac(key: string, raw: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return 'sha256=' + [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(raw)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return ok(405);
  const k = new URL(req.url).searchParams.get('k') || '';
  if (!UUID.test(k)) return ok(404);
  const raw = await req.text();
  if (raw.length > 64 * 1024) return ok(413);
  let body: any; try { body = JSON.parse(raw); } catch { return ok(400); }
  const { data: link } = await db.from('hook_links').select('token,user_id,notion_secret').eq('token', k).maybeSingle();
  if (!link) return ok(404);
  if (typeof body?.verification_token === 'string') {
    if (!link.notion_secret) await db.from('hook_links').update({ notion_secret: body.verification_token }).eq('token', k).is('notion_secret', null);
    return ok();
  }
  if (!link.notion_secret || !same(req.headers.get('x-notion-signature') || '', await hmac(link.notion_secret, raw))) return ok(401);
  const ent = body.entity || {}, data = body.data || {}, parent = data.parent || {};
  const page = ent.type === 'page' ? ent.id : typeof data.page_id === 'string' ? data.page_id : null;
  const signal = { id: String(body.id || '').slice(0, 80), source: 'notion', type: String(body.type || '').slice(0, 60), at: String(body.timestamp || '').slice(0, 40),
    ...(parent.type === 'database' || parent.type === 'data_source' ? { db: String(parent.id).slice(0, 80) } : {}),
    ...(page ? { page: { id: String(page).slice(0, 80), url: `https://www.notion.so/${String(page).replace(/-/g, '')}` } } : {}) };
  if (!signal.id || !signal.type) return ok(400);
  const { error } = await db.from('hook_signals').upsert({ link: k, user_id: link.user_id, event_id: signal.id, signal }, { onConflict: 'link,event_id', ignoreDuplicates: true });
  return ok(error ? 500 : 200); // 500 = 노션이 다시 보냄 (최대 8번)
});
