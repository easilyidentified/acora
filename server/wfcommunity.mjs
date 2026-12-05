// Workflows (v7 W0, docs/specs/next-build-v7.md · 서버 docs/specs/community-server-v0.md): 목록 하나 = 서버(Supabase)에 올린 workflow. 받기·설치 없음
// 흐름: 목록(카드) → 패널(소개 readme = 꾸러미 전체) → [바로 써보기] → 신뢰 확인 → wf-start가 서버에서 꾸러미를 읽어 대화에 실음 (tries +1, workspace.mjs)
//       Saved = 사람별 고정 id 목록 · 신뢰 = 사람별 '이 workflow에 대해 다시 묻지 않음' id 목록 (도메인 저장소 d.wfSaved·d.wfTrust, 같은 자리·같은 API 모양)
//       올리기 = 대화에서 보낸 내 workflow 고르기 → 칸·소개 md (임시 저장 = <데이터 폴더>/wf_drafts/<planId>/) → 이메일 코드 로그인 → 검수 대기 → 관리자 승인 → 공개
//       좋아요 = 익명 기기 신원(Supabase 익명 로그인)으로, 기기마다 하나 (이메일 로그인과 무관)
// 서버 주소·공개 키: shared/community-config.mjs (환경변수 ACORA_SUPABASE_URL · ACORA_SUPABASE_ANON_KEY 우선). 표·권한 규칙 = supabase/schema.sql · 002_security.sql · 003_readme.sql
// 로그인 토큰은 PC에만: <데이터 폴더>/community_auth.json (사람마다 {anon, email} 세션)
// 그림·첨부 주소 = shared/wfpack.mjs 주소 종류 표 (draft: 초안 파일 · community: Storage wf-media). 이 PC의 옛 받은 꾸러미 폴더(<데이터 폴더>/workflows/)는 읽지 않음 (지우지도 않음)
// API (쓰기는 JSON + 같은 출처, server.mjs) — 약속 전체: docs/specs/next-build-v7.md 5절
//   GET    /api/wf-community?as=[&fresh=1] → {ok, on, items:[카드], saved:[id], trusted:[id], me:{email, nickname}|null, mine:[{id, title, status, note}], error?}
//     items = workflow + skill 한 목록 (v13, kind 'workflow'|'skill', 좋아요 → 최신). workflow 줄 skills:['owner/repo'] (꾸러미에서 꺼냄) · skill 줄 repo·stars·installed·update (이 PC에 넣었는지 = server/plugins.mjs installedFrom)
//   GET    /api/wf-community/skill?as=&id= → {ok, skill} (소개 readme 포함)
//   skill 설치 = Plugins의 목록 출처 길 그대로: POST /api/plugins/action {action:'catalog-add', key:'cat:community:<skill id>'} (등록한 커밋 고정 · 끝나면 설치 횟수 +1 = skillSource().added)
//   GET    /api/wf-community/skill-search?as=&q= → {ok, github:[{repo, description, stars}], error?} (올리기 창 '쓰는 skill'의 GitHub에서 찾기, 10분 기억)
//   POST   /api/wf-community/skill-check {as, repo} → {ok, skills:n} (고른 저장소에 스킬이 있는지, 없으면 422 SKILL_REPO_EMPTY · 사람 전용)
//   POST   /api/wf-community/nickname {as, nickname} → {ok, me} (v9 B1: profiles 내 행, 오류 INVALID_NICK·NICK_RESERVED·NICK_TAKEN)
//   작성자 이름 = profiles(nickname) 한 원본 (v9 B2): 목록·패널·받기 모두 workflows.author_id로 profiles를 한 번 더 읽음 (복사·FK 연결 없음. 없으면 빈칸)
//   GET    /api/wf-community/pack?as=&id= → {ok, pack} (꾸러미 전체, readme 포함)
//   PUT    /api/wf-saved {as, id, saved} · PUT /api/wf-trust {as, id, trusted} → {ok, saved, trusted} · SSE WF_CATALOG_UPDATED {as, saved, trusted} (그 사람 창에만)
//   POST   /api/wf-community/like {as, id, liked} → {ok, liked, likes}
//   POST   /api/wf-community/login {as, email} → {ok} (메일로 6자리 코드) · /verify {as, email, code} → {ok, me} · /logout {as}
//   GET    /api/wf-community/drafts?as= → {ok, drafts:[{convId, convTitle, projectId, planId, at, steps:[이름], plan:{nodes, edges}}]} (v9 F1: 내 대화 속 workflow 전부 = 보낸 판 + AI가 보여 준 판, 올라갈 모양이 같으면 한 줄 = 가장 먼저 만든 판, 최신순)
//   GET    /api/wf-community/draft?as=&planId= → {ok, draft:{fields, readme, files:[이름], rev}|null} · PUT {as, planId, fields, readme, base} → {ok, rev} (base ≠ 지금 rev = 409 DRAFT_CHANGED, v9 G1)
//   POST   /api/wf-community/draft/file {as, planId, name, data(base64)} → {ok, addr:'draft:<planId>/<이름>', name, image}
//   POST   /api/wf-community/upload {as, convId, planId, title, summary, types, time, readme} → {ok, id, status:'pending'} (닉네임 없음 = 409 NICKNAME_REQUIRED)
//   GET    /api/wf-file/draft/<planId>/<이름> · /api/wf-file/community/<key> → 파일 (그림 inline · 첨부 attachment)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkPack, checkSkill, cleanSkills, packMap, cleanTypes, timeOf, nickOf, PACK_ID, PACK_VERSION, PACK_MAX, README_MAX, SKILL_REPO, WF_FILES, WF_IMAGES, WF_FILE_MAX, PLAN_ID, DRAFT_NAME, ADDR_IN_TEXT, addrOf } from '../shared/wfpack.mjs';
import { COMMUNITY } from '../shared/community-config.mjs';
import { sniffFile } from './media.mjs';
import { safeGet } from './netguard.mjs';
import { humanOnly } from './uisecret.mjs';

const TTL = 60 * 1000, BODY_MAX = 2 * 1024 * 1024, BUCKET = 'wf-media';
const FILE_BODY = Math.ceil(WF_FILE_MAX / 3) * 4 + 64 * 1024; // base64 + JSON 여유
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const LIST_COLS = 'id,version,title,summary,types,author_id,time_min,time_max,reviewed,likes,tries,map,created_at,skills:pack->skills'; // skills = 꾸러미 속 값을 꺼내 읽음 (칸 따로 없음, v13 D3)
const SKILL_COLS = 'id,repo,ref,plugin,title,summary,types,stars,likes,tries,created_at';
export const SKILL_SOURCE = 'community'; // Plugins 목록 출처 id (넣은 기록 catalog.engine · 주소 cat:community:<skill id>)
// GitHub에서 skill 저장소 찾기 (주소 고정, 로그인 없이 분당 10회). 한도 = 429
const GH_SEARCH_TTL = 10 * 60 * 1000;
async function searchGithub(q) {
  const r = await safeGet(`https://api.github.com/search/repositories?q=${encodeURIComponent(`${q} skill in:name,description,topics`)}&per_page=8`, { timeoutMs: 10000, maxBytes: 512 * 1024, httpsOnly: true, headers: { accept: 'application/vnd.github+json' } });
  if (r.status === 403 || r.status === 429) throw Object.assign(new Error('GITHUB_LIMIT'), { statusCode: 429 });
  if (r.status !== 200) throw new Error(`UPSTREAM_${r.status}`);
  return (JSON.parse(r.body.toString('utf8')).items || []).map((x) => ({ repo: x.full_name, description: x.description || '', stars: x.stargazers_count || 0 }));
}
const UUID = /^[0-9a-f-]{36}$/; // 카드 정보만 (꾸러미 전체는 패널을 열 때·시작할 때)
const PREFS = { '/api/wf-saved': ['wfSaved', 'saved'], '/api/wf-trust': ['wfTrust', 'trusted'] }; // 사람별 workflow 설정 자리 (id 목록 하나씩)
export const prefOf = (d, k, as) => (Array.isArray(d[k]?.[as]) ? d[k][as].filter((x) => typeof x === 'string') : []);

// plugins() = 플러그인 모듈 (server.mjs가 뒤에 묶음: 넣은 skill 표시 · 저장소 스킬 확인) · searchGh(q) = GitHub 찾기 (시험은 가짜)
export function createWfCommunity({ loadDomainStore, mutateDomain, sendSseTo, dataDir, plugins = () => null, searchGh = searchGithub, url = process.env.ACORA_SUPABASE_URL ?? COMMUNITY.url, key = process.env.ACORA_SUPABASE_ANON_KEY ?? COMMUNITY.anonKey }) {
  const err = (code, msg, reason) => Object.assign(new Error(msg), { statusCode: code, ...(reason ? { reason } : {}) });
  const AUTH = path.join(dataDir, 'community_auth.json'), DRAFTS = path.join(dataDir, 'wf_drafts');
  const base = String(url || '').replace(/\/+$/, '');
  const on = !!(base && key && /^https?:\/\//.test(base));

  // Supabase 호출 하나 (주소는 설정값만, 사용자 입력 아님). 실패 = 502 COMMUNITY_FETCH_FAILED (서버 말은 reason에 짧게) · bin = 파일 올리기 {type, buf}
  async function sb(p, { method = 'GET', body, token, prefer, bin } = {}) {
    let r;
    try {
    // 새 키(sb_publishable_…)는 JWT가 아니라 Authorization에 넣지 않음: 로그인 전 = apikey만, 로그인 뒤 = 사용자 토큰
      r = await fetch(base + p, { method, signal: AbortSignal.timeout(bin ? 60000 : 10000),
        headers: { apikey: key, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(bin ? { 'content-type': bin.type, 'x-upsert': 'false' } : body !== undefined ? { 'content-type': 'application/json' } : {}), ...(prefer ? { prefer } : {}) },
        body: bin ? bin.buf : body !== undefined ? JSON.stringify(body) : undefined });
    } catch { throw err(502, 'COMMUNITY_FETCH_FAILED', '서버에 연결하지 못했어요.'); }
    const t = await r.text(); if (t.length > BODY_MAX) throw err(502, 'COMMUNITY_FETCH_FAILED', '서버 답이 너무 커요.');
    let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* 빈 답 */ }
    if (!r.ok) { const m = str(j?.msg || j?.message || j?.error_description || j?.error, 120); throw Object.assign(err(r.status === 401 || r.status === 403 ? r.status : 502, 'COMMUNITY_FETCH_FAILED', m || `서버가 ${r.status}로 답했어요.`), { upstream: r.status, code: j?.code || j?.error_code }); }
    return j;
  }
  // Storage 공개 파일 읽기 (community: 주소). 10MB 넘으면 거절
  async function sbFile(k) {
    let r; try { r = await fetch(`${base}/storage/v1/object/public/${BUCKET}/${k}`, { headers: { apikey: key }, signal: AbortSignal.timeout(30000) }); } catch { throw err(502, 'COMMUNITY_FETCH_FAILED'); }
    if (r.status === 404 || r.status === 400) throw err(404, 'WF_FILE_NOT_FOUND');
    if (!r.ok || +(r.headers.get('content-length') || 0) > WF_FILE_MAX) throw err(502, 'COMMUNITY_FETCH_FAILED');
    const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > WF_FILE_MAX) throw err(502, 'COMMUNITY_FETCH_FAILED');
    return buf;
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

  // 작성자 이름 (v9 B2): author_id들 → profiles 한 번 읽기 → Map(id → nickname). 실패·없음 = 빈 이름 (목록은 그대로)
  async function names(ids) {
    const want = [...new Set(ids.filter((x) => typeof x === 'string' && UUID.test(x)))];
    if (!want.length) return new Map();
    const rows = await sb(`/rest/v1/profiles?select=id,nickname&id=in.(${want.join(',')})`).catch(() => []);
    return new Map((Array.isArray(rows) ? rows : []).map((r) => [r.id, str(r.nickname, 20)]));
  }
  // 목록 = 카드 정보 (글이 늘어도 응답이 작게). 지도 = map 칸 (packMap으로 다시 거름). 순서 = ♥ → 최신
  let cache = null, cacheAt = 0;
  async function list(fresh) {
    if (!fresh && cache && Date.now() - cacheAt < TTL) return cache;
    // skill 표는 따로 읽어 한 목록으로 (v13). skill 표를 못 읽으면(005 실행 전 등) workflow만
    const [rows, srows] = await Promise.all([sb(`/rest/v1/workflows?select=${LIST_COLS}&status=eq.approved&order=likes.desc,created_at.desc&limit=200`),
      sb(`/rest/v1/skills?select=${SKILL_COLS}&status=eq.approved&order=likes.desc,created_at.desc&limit=200`).catch(() => [])]);
    const ok = (Array.isArray(rows) ? rows : []), who = await names(ok.map((x) => x.author_id)), num = (v) => Math.max(0, +v || 0);
    const wfs = ok.filter((x) => typeof x?.id === 'string' && PACK_ID.test(x.id) && !/^acora\./.test(x.id) && PACK_VERSION.test(x.version || '') && str(x.title, 41))
      .map((x) => ({ kind: 'workflow', id: x.id, version: x.version, title: str(x.title, 40), summary: str(x.summary, 120), types: cleanTypes(x.types), time: timeOf({ min: x.time_min, max: x.time_max }) || null, author: who.get(x.author_id) || '',
        reviewed: x.reviewed === true, likes: num(x.likes), tries: num(x.tries), map: packMap(x.map), skills: cleanSkills(x.skills), at: String(x.created_at || '') }));
    const sks = (Array.isArray(srows) ? srows : []).map((x) => ({ c: checkSkill(x), x })).filter(({ c }) => !c.error)
      .map(({ c, x }) => ({ kind: 'skill', id: c.id, title: c.title, summary: c.summary, types: c.types, repo: c.repo, ref: c.ref, plugin: c.plugin, author: c.repo.split('/')[0], stars: num(x.stars), likes: num(x.likes), tries: num(x.tries), at: String(x.created_at || '') }));
    cache = [...wfs, ...sks].sort((a, b) => b.likes - a.likes || b.at.localeCompare(a.at)).map(({ at, ...x }) => x);
    cacheAt = Date.now(); return cache;
  }
  const LIKES = { workflow: ['likes', 'workflow_id', 'workflows'], skill: ['skill_likes', 'skill_id', 'skills'] }; // 종류 → [좋아요 표, 그 칸, 본 표]
  // skill 하나 전체 (패널): 소개 readme 포함
  async function fullSkill(id) {
    if (typeof id !== 'string' || !PACK_ID.test(id)) throw err(400, 'INVALID_ID');
    needOn();
    const rows = await sb(`/rest/v1/skills?select=${SKILL_COLS},readme&id=eq.${id}&status=eq.approved`);
    const x = Array.isArray(rows) && rows[0]; if (!x) throw err(404, 'SKILL_NOT_FOUND', '목록에 없는 skill이에요.');
    const c = checkSkill(x); if (c.error) throw err(422, 'SKILL_INVALID', `규격에 맞지 않는 skill이에요: ${c.error}`);
    return { ...c, author: c.repo.split('/')[0], stars: Math.max(0, +x.stars || 0) };
  }
  // Plugins 목록 출처 (v13): 등록된 skill = 받아 넣을 수 있는 목록. 출처 = 등록한 커밋 고정 · 넣으면 설치 횟수 +1 (한 곳)
  const skillSource = () => ({ id: SKILL_SOURCE, label: 'Community',
    catalog: async () => ({ items: (on ? await list(false).catch(() => []) : []).filter((x) => x.kind === 'skill')
      .map((s) => ({ id: s.id, name: s.plugin, description: s.summary, market: 'Community', official: false, installs: s.tries, version: '', link: `https://github.com/${s.repo}`, source: `${s.repo}@${s.ref}`, rev: s.ref })), at: null, refreshing: false }),
    added: (id) => { sb('/rest/v1/rpc/skill_tried', { method: 'POST', body: { sk_id: id } }).then(() => bump(id, 'tries', (n) => n + 1)).catch(() => {}); } });
  const ghFound = new Map(); // 찾은 말 → {at, github}
  const bump = (id, k, v) => { if (cache) cache = cache.map((x) => (x.id === id ? { ...x, [k]: v(x[k]) } : x)); };
  const person = (d, as) => { if (typeof as !== 'string' || !(d.people || []).some((x) => x?.handle === as)) throw err(400, 'INVALID_AS', '사용자를 확인할 수 없어요.'); return as; };
  const needOn = () => { if (!on) throw err(503, 'COMMUNITY_OFF', '서버가 아직 연결되지 않았어요.'); };
  const prefs = (d, as) => ({ saved: prefOf(d, 'wfSaved', as), trusted: prefOf(d, 'wfTrust', as) });
  // 남이 만든 꾸러미: 규격 검사 + 작성자 = 서버에 적힌 이름
  async function fullPack(id) {
    if (typeof id !== 'string' || !PACK_ID.test(id)) throw err(400, 'INVALID_ID');
    needOn();
    const rows = await sb(`/rest/v1/workflows?select=id,version,author_id,pack&id=eq.${id}&status=eq.approved`);
    const x = Array.isArray(rows) && rows[0]; if (!x) throw err(404, 'WF_PACK_NOT_FOUND', '목록에 없는 workflow예요.');
    const c = checkPack(x.pack && typeof x.pack === 'object' ? x.pack : {}, { id: x.id, version: x.version });
    if (c.error) throw err(422, 'WF_PACK_INVALID', `규격에 맞지 않는 workflow예요: ${c.error}`);
    return { ...c, author: (await names([x.author_id])).get(x.author_id) || '' };
  }
  // 바로 써보기 (wf-start, workspace.mjs): 신뢰 = 이번에 [신뢰하고 써보기](trust) 또는 '다시 묻지 않음' 목록. 앱 설치의 게시자 신뢰와 같은 모양 (server/apps.mjs PUBLISHER_UNTRUSTED)
  async function startPack(d, as, id, trust) {
    if (!trust && !prefOf(d, 'wfTrust', as).includes(id)) throw err(409, 'WF_UNTRUSTED', '이 workflow를 신뢰할지 먼저 정해 주세요.');
    return fullPack(id);
  }
  // 써 본 횟수 +1 (한 곳 = wf-start). 실패해도 시작은 그대로
  const tried = (id) => sb('/rest/v1/rpc/wf_tried', { method: 'POST', body: { wf_id: id } }).then(() => bump(id, 'tries', (n) => n + 1)).catch(() => {});

  // 올라갈 모양 하나 (v9 F1): 빈칸에 채운 값(내 파일 경로 등)은 비움. 올리기와 목록 묶기가 같이 씀
  const uploadPlan = (p) => ({ nodes: p.nodes.map((n) => ({ id: n.id, kind: n.kind, ...(n.name ? { name: n.name } : {}), ...(n.pause ? { pause: true } : {}), ...(n.answer ? { answer: n.answer } : {}), pos: n.pos,
    items: (n.items || []).map((i) => ({ type: i.type, ...(i.label ? { label: i.label } : {}), ...(i.optional != null ? { optional: !!i.optional } : {}), text: i.type === 'blank' ? '' : i.text })) })), edges: p.edges || [] }); // optional = 빈칸(필수·선택, v6 U7g)
  // 올릴 수 있는 workflow (v9 F1 규칙 하나): 내 대화의 판 전부 = 보낸 판(conv.plans, AI 할 일 계획 by 'claude' 제외) + AI가 보여 준 판(agent 글 조각 workflow, id = <글 id>-w<번호>)
  //   올라갈 모양이 같으면 한 줄 = 가장 먼저 만든 판 (빈칸만 채워 시작한 판은 원본 줄로 합쳐짐, 단계를 고친 판은 따로) · 최신순
  const drafts = (d, as) => {
    const convs = new Map((d.convs || []).filter((c) => c.owner === as).map((c) => [c.id, c])), all = [];
    for (const c of convs.values()) for (const p of c.plans || []) if (p.by !== 'claude' && p.nodes?.length) all.push({ c, p });
    for (const m of d.messages || []) {
      const c = m.authorType === 'agent' && convs.get(String(m.channelId || '').replace(/^conv:/, '')); if (!c) continue;
      (m.parts || []).forEach((x, i) => { if (x?.type === 'workflow' && x.plan?.nodes?.length) all.push({ c, p: { id: `${m.id}-w${i}`, nodes: x.plan.nodes, edges: x.plan.edges || [], createdAt: m.createdAt } }); });
    }
    const seen = new Set();
    return all.sort((a, b) => String(a.p.createdAt).localeCompare(String(b.p.createdAt)))
      .filter((x) => { const k = JSON.stringify(uploadPlan(x.p)); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => String(b.p.createdAt).localeCompare(String(a.p.createdAt)));
  };
  const myPlan = (d, as, planId) => { if (typeof planId !== 'string' || !PLAN_ID.test(planId)) throw err(400, 'INVALID_PLAN_ID'); const hit = drafts(d, as).find((x) => x.p.id === planId); if (!hit) throw err(404, 'DRAFT_NOT_FOUND', '올릴 workflow를 찾지 못했어요.'); return hit; };
  // 임시 저장 (W14): <데이터 폴더>/wf_drafts/<planId>/draft.json {fields, readme} + 같은 폴더의 그림·첨부. 올리면 폴더째 지움
  const draftDir = (planId) => path.join(DRAFTS, planId);
  const readDraft = (planId) => {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(draftDir(planId), 'draft.json'), 'utf8')); } catch { return null; }
    let files = []; try { files = fs.readdirSync(draftDir(planId)).filter((f) => DRAFT_NAME.test(f)); } catch { /* 없음 */ }
    return { fields: j.fields && typeof j.fields === 'object' ? j.fields : {}, readme: typeof j.readme === 'string' ? j.readme : '', files, rev: Number.isInteger(j.rev) ? j.rev : 0 };
  };
  // 임시 저장 쓰기 하나 (v9 G1): 올리기 창 자동 저장(base = 읽은 rev, 다르면 409) · AI 도구 workflow_upload_draft(base 없음 = 지금 것 위에 씀 → 열린 창은 다음 저장 때 409로 최신을 다시 읽음)
  const writeDraft = (planId, { fields, readme }, base) => {
    const j = { fields: cleanFields(fields), readme: checkReadme(readme) }, cur = readDraft(planId)?.rev || 0;
    if (base !== undefined && base !== cur) throw err(409, 'DRAFT_CHANGED', '다른 곳에서 고친 내용이 있어 다시 읽었어요.');
    j.rev = cur + 1;
    fs.mkdirSync(draftDir(planId), { recursive: true });
    const f = path.join(draftDir(planId), 'draft.json'), tmp = `${f}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(j)); fs.renameSync(tmp, f);
    return j.rev;
  };
  // 닉네임 (v9 B1·B4): 이메일 로그인 계정의 profiles 행. 없음 = ''
  const nickFor = async (s) => (s ? str((await sb(`/rest/v1/profiles?select=nickname&id=eq.${s.user.id}`, { token: s.access_token }).catch(() => []))?.[0]?.nickname, 20) : '');
  const meOf = async (s) => (s ? { email: s.user.email, nickname: await nickFor(s) } : null);
  const cleanFields = (f) => ({ title: str(f?.title, 40), summary: str(f?.summary, 120), types: cleanTypes(f?.types), time: timeOf(f?.time) || null, skills: cleanSkills(f?.skills) });
  const checkReadme = (v) => { const r = v == null ? '' : v; if (typeof r !== 'string' || Buffer.byteLength(r) > README_MAX) throw err(400, 'INVALID_README', `소개 글은 ${README_MAX / 1024}KB까지예요.`); return r; };
  // 파일 보내기 (그림 = 화면에 · 첨부 = 내려받기). 앞 바이트가 확장자와 다르면 415
  const sendFile = (res, buf, ext, name) => {
    if (sniffFile(buf, ext) !== ext) { res.writeHead(415, { 'content-type': 'application/json' }); res.end('{"ok":false,"error":"WF_FILE_TYPE"}'); return; }
    res.writeHead(200, { 'Content-Type': WF_FILES[ext], 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'", 'Cache-Control': 'private, max-age=86400',
      'Content-Disposition': WF_IMAGES.includes(ext) ? 'inline' : `attachment; filename="${name}"` });
    res.end(buf);
  };

  async function route(req, res, u, { readJsonBody, sendJson }) {
    const p = u.pathname, M = req.method;
    // 파일 길 (주소 종류 표의 draft:·community:). 읽기만, <img>가 부르므로 as 없음 (media:와 같음)
    const fm = p.match(/^\/api\/wf-file\/(draft|community)\/(.+)$/);
    if (fm && M === 'GET') {
      const a = addrOf(`${fm[1]}:${decodeURIComponent(fm[2])}`); if (!a) throw err(404, 'WF_FILE_NOT_FOUND');
      if (a.kind === 'draft') {
        let buf; try { buf = fs.readFileSync(path.join(DRAFTS, ...a.value.split('/'))); } catch { throw err(404, 'WF_FILE_NOT_FOUND'); }
        sendFile(res, buf, a.ext, a.value.split('/').pop());
      } else { needOn(); sendFile(res, await sbFile(a.value), a.ext, a.value.split('/').pop()); }
      return true;
    }
    if (PREFS[p] && M === 'PUT') {
      const b = await readJsonBody(req), [k, f] = PREFS[p];
      if (typeof b.id !== 'string' || !PACK_ID.test(b.id)) throw err(400, 'INVALID_ID');
      if (typeof b[f] !== 'boolean') throw err(400, 'INVALID_VALUE');
      const bag = (dd) => { if (!dd[k] || typeof dd[k] !== 'object' || Array.isArray(dd[k])) dd[k] = {}; return dd[k]; };
      const { result } = await mutateDomain((dd) => { const as = person(dd, b.as), l = prefOf(dd, k, as).filter((x) => x !== b.id); bag(dd)[as] = b[f] ? [...l, b.id].slice(-500) : l; return { as, ...prefs(dd, as) }; });
      sendSseTo((cl) => cl.as === result.as, { type: 'WF_CATALOG_UPDATED', ...result });
      sendJson(res, 200, { ok: true, saved: result.saved, trusted: result.trusted }); return true;
    }
    if (!p.startsWith('/api/wf-community')) return false;
    if (p === '/api/wf-community' && M === 'GET') {
      const d = await loadDomainStore(), as = person(d, u.searchParams.get('as'));
      if (!on) { sendJson(res, 200, { ok: true, on: false, items: [], ...prefs(d, as), me: null, mine: [] }); return true; }
      const email = await sess(as, 'email').catch(() => null);
      try {
        const items = await list(u.searchParams.get('fresh') === '1');
        const ls = await likeSess(as, false).catch(() => null);
        const liked = new Set(ls ? (await Promise.all(Object.values(LIKES).map(([t, c]) => sb(`/rest/v1/${t}?select=${c}`, { token: ls.access_token }).then((r) => (r || []).map((x) => x[c])).catch(() => [])))).flat() : []);
        const inst = (await plugins()?.installedFrom(SKILL_SOURCE).catch(() => null)) || new Map(); // 이 PC에 넣은 skill (기억한 목록에 섞지 않고 답할 때마다 읽음)
        const mine = email ? ((await sb(`/rest/v1/workflows?select=id,title,status,review_note&author_id=eq.${email.user.id}&order=created_at.desc`, { token: email.access_token }).catch(() => [])) || [])
          .map((x) => ({ id: x.id, title: x.title, status: x.status, note: x.review_note || '' })) : [];
        sendJson(res, 200, { ok: true, on: true, items: items.map((x) => ({ ...x, liked: liked.has(x.id), ...(x.kind === 'skill' ? { installed: inst.has(x.id), update: !!inst.get(x.id)?.update } : {}) })), ...prefs(d, as), me: await meOf(email), mine });
      } catch (e) { sendJson(res, 200, { ok: true, on: true, items: [], ...prefs(d, as), me: await meOf(email).catch(() => null), mine: [], error: e.reason || '목록을 읽지 못했어요.' }); }
      return true;
    }
    if (p === '/api/wf-community/pack' && M === 'GET') {
      person(await loadDomainStore(), u.searchParams.get('as'));
      sendJson(res, 200, { ok: true, pack: await fullPack(u.searchParams.get('id')) }); return true;
    }
    if (p === '/api/wf-community/skill' && M === 'GET') {
      person(await loadDomainStore(), u.searchParams.get('as'));
      sendJson(res, 200, { ok: true, skill: await fullSkill(u.searchParams.get('id')) }); return true;
    }
    if (p === '/api/wf-community/skill-search' && M === 'GET') {
      person(await loadDomainStore(), u.searchParams.get('as'));
      const q = str(u.searchParams.get('q'), 60).toLowerCase(); if (q.length < 2) { sendJson(res, 200, { ok: true, github: [] }); return true; }
      const hit = ghFound.get(q);
      if (hit && Date.now() - hit.at < GH_SEARCH_TTL) { sendJson(res, 200, { ok: true, github: hit.github }); return true; }
      try {
        const github = (await searchGh(q)).filter((x) => typeof x?.repo === 'string' && SKILL_REPO.test(x.repo)).slice(0, 8).map((x) => ({ repo: x.repo.toLowerCase(), description: str(x.description, 200), stars: Math.max(0, +x.stars || 0) }));
        if (ghFound.size >= 50) ghFound.delete(ghFound.keys().next().value);
        ghFound.set(q, { at: Date.now(), github });
        sendJson(res, 200, { ok: true, github });
      } catch (e) { sendJson(res, 200, { ok: true, github: [], error: e.statusCode === 429 ? 'GitHub 찾기를 잠시 쉬어요. 1분 뒤 다시 해 주세요.' : 'GitHub에서 찾지 못했어요.' }); }
      return true;
    }
    if (p === '/api/wf-community/drafts' && M === 'GET') {
      const d = await loadDomainStore(), as = person(d, u.searchParams.get('as'));
      sendJson(res, 200, { ok: true, drafts: drafts(d, as).map(({ c, p: pl }) => ({ convId: c.id, convTitle: c.title, projectId: c.projectId || null, planId: pl.id, at: pl.createdAt,
        steps: pl.nodes.filter((n) => n.kind === 'step' || !n.kind).map((n) => n.name || n.items?.find((i) => i.text?.trim())?.text?.slice(0, 30) || '단계'), plan: { nodes: pl.nodes, edges: pl.edges || [] } })) });
      return true;
    }
    if (p === '/api/wf-community/draft' && M === 'GET') {
      const d = await loadDomainStore(), as = person(d, u.searchParams.get('as')), { p: pl } = myPlan(d, as, u.searchParams.get('planId'));
      sendJson(res, 200, { ok: true, draft: readDraft(pl.id) }); return true;
    }
    if (p === '/api/wf-community/draft' && M === 'PUT') {
      const b = await readJsonBody(req, 1024 * 1024), d = await loadDomainStore(), { p: pl } = myPlan(d, person(d, b.as), b.planId);
      sendJson(res, 200, { ok: true, rev: writeDraft(pl.id, b, Number.isInteger(b.base) ? b.base : 0) }); return true;
    }
    if (M !== 'POST') return false;
    const b = await readJsonBody(req, p === '/api/wf-community/draft/file' ? FILE_BODY : p === '/api/wf-community/upload' ? 1024 * 1024 : undefined), d = await loadDomainStore(), as = person(d, b.as);
    // 초안 파일 (W13): 그림 = 앞 바이트로 판정(확장자는 판정한 것으로) · 첨부 = 허용 형식만 · 10MB · 이름은 서버가 지음
    if (p === '/api/wf-community/draft/file') {
      const { p: pl } = myPlan(d, as, b.planId);
      const buf = Buffer.from(typeof b.data === 'string' ? b.data : '', 'base64'); if (!buf.length) throw err(400, 'EMPTY_FILE');
      if (buf.length > WF_FILE_MAX) throw err(413, 'WF_FILE_TOO_LARGE', `파일은 ${WF_FILE_MAX / 1024 / 1024}MB까지예요.`);
      const given = String(b.name || '').toLowerCase().split('.').pop().replace(/^jpeg$/, 'jpg'), ext = sniffFile(buf, given);
      if (!ext) throw err(415, 'WF_FILE_TYPE', '그림·pdf·xlsx·csv·docx·pptx만 넣을 수 있어요.');
      const name = `${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}.${ext}`;
      fs.mkdirSync(draftDir(pl.id), { recursive: true }); fs.writeFileSync(path.join(draftDir(pl.id), name), buf);
      sendJson(res, 200, { ok: true, addr: `draft:${pl.id}/${name}`, name, image: WF_IMAGES.includes(ext) }); return true;
    }
    // 올리기 창 '쓰는 skill': 고른 GitHub 저장소에 스킬이 있는지 (받아서 세기만, 넣지 않음 · 실행 없음). 받기 = 사람·바탕화면 앱 화면만 (Plugins 미리 보기와 같음)
    if (p === '/api/wf-community/skill-check') {
      humanOnly(req, { desktop: true });
      if (typeof b.repo !== 'string' || !SKILL_REPO.test(b.repo)) throw err(400, 'INVALID_REPO', 'GitHub 저장소를 확인해 주세요.');
      const n = (await plugins().peek(b.repo.toLowerCase())).skills;
      if (!n) throw err(422, 'SKILL_REPO_EMPTY', 'SKILL.md가 있는 저장소만 넣을 수 있어요.');
      sendJson(res, 200, { ok: true, skills: n }); return true;
    }
    needOn();
    if (p === '/api/wf-community/like') {
      if (typeof b.id !== 'string' || !PACK_ID.test(b.id) || typeof b.liked !== 'boolean') throw err(400, 'INVALID_LIKE');
      const s = await likeSess(as, true);
      const [tbl, col, main] = LIKES[(await list(false).catch(() => [])).find((x) => x.id === b.id)?.kind || 'workflow']; // 어느 표인지는 목록의 종류로 (화면이 보내지 않음)
      try {
        if (b.liked) await sb(`/rest/v1/${tbl}`, { method: 'POST', body: { [col]: b.id }, token: s.access_token, prefer: 'return=minimal' });
        else await sb(`/rest/v1/${tbl}?${col}=eq.${b.id}`, { method: 'DELETE', token: s.access_token, prefer: 'return=minimal' });
      } catch (e) { if (!(b.liked && e.code === '23505')) throw e; } // 이미 누름 = 그대로
      const rows = await sb(`/rest/v1/${main}?select=likes&id=eq.${b.id}`).catch(() => null);
      const likes = Math.max(0, +rows?.[0]?.likes || 0); bump(b.id, 'likes', () => likes);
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
      setSess(as, 'email', s); sendJson(res, 200, { ok: true, me: { email: s.user?.email || email, nickname: await nickFor(keep(s)) } }); return true;
    }
    if (p === '/api/wf-community/nickname') { // 닉네임 정하기·바꾸기 (v9 B1): 내 profiles 행 넣기 또는 고치기. 같은 이름·금지 이름은 Supabase 규칙이 막고 여기서는 코드만 바꿔 줌
      const s = await sess(as, 'email'); if (!s) throw err(401, 'LOGIN_REQUIRED', '이메일로 로그인해 주세요.');
      const n = nickOf(b.nickname); if (n.error) throw err(400, n.error, n.error === 'NICK_RESERVED' ? '쓸 수 없는 닉네임이에요.' : '닉네임은 2~20자예요.');
      try { await sb('/rest/v1/profiles?on_conflict=id', { method: 'POST', token: s.access_token, prefer: 'resolution=merge-duplicates,return=minimal', body: { id: s.user.id, nickname: n.nick } }); }
      catch (e) { if (e.code === '23505') throw err(409, 'NICK_TAKEN', '이미 쓰는 닉네임이에요.'); if (e.code === '23514') throw err(400, 'NICK_RESERVED', '쓸 수 없는 닉네임이에요.'); throw e; }
      cache = null; // 목록 이름이 바로 바뀌게
      sendJson(res, 200, { ok: true, me: { email: s.user.email, nickname: n.nick } }); return true;
    }
    if (p === '/api/wf-community/logout') {
      const s = readAuth()[as]?.email; setSess(as, 'email', null);
      if (s) sb('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {});
      sendJson(res, 200, { ok: true }); return true;
    }
    // 올리기 (W15): 소개 속 draft: 파일 → Storage wf-media/<사용자>/<꾸러미>/<n>.<확장자> (내 토큰) → community:로 바꿈 → 행 (pack·map·types)
    if (p === '/api/wf-community/upload') {
      const s = await sess(as, 'email'); if (!s) throw err(401, 'LOGIN_REQUIRED', '올리려면 이메일로 로그인해 주세요.');
      const hit = drafts(d, as).find((x) => x.c.id === b.convId && x.p.id === b.planId); if (!hit) throw err(404, 'DRAFT_NOT_FOUND', '올릴 workflow를 찾지 못했어요.');
      if (!(await nickFor(s))) throw err(409, 'NICKNAME_REQUIRED', '닉네임을 먼저 정해 주세요.'); // B3 (Supabase insert guard와 같은 조건, 한 줄 오류를 먼저)
      const title = str(b.title, 41), time = timeOf(b.time);
      if (!title || title.length > 40) throw err(400, 'INVALID_TITLE', '제목은 1~40자예요.');
      if (time === false) throw err(400, 'INVALID_TIME', '평균 소요 시간(분)을 확인해 주세요. 1~600분, 앞 칸 ≤ 뒤 칸');
      const readme = checkReadme(b.readme);
      const id = `u${s.user.id.replace(/-/g, '').slice(0, 8)}.w${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
      // 소개 속 초안 파일: 같은 주소는 한 번만 올림. 없는 파일 = 400 (깨진 그림을 올리지 않게)
      const files = new Map();
      for (const raw of new Set(readme.match(ADDR_IN_TEXT) || [])) {
        const a = addrOf(raw); if (a?.kind !== 'draft') continue;
        let buf; try { buf = fs.readFileSync(path.join(DRAFTS, ...a.value.split('/'))); } catch { throw err(400, 'DRAFT_FILE_NOT_FOUND', `소개 글의 파일을 찾지 못했어요: ${a.value.split('/').pop()}`); }
        files.set(raw, { buf, ext: a.ext, key: `${s.user.id}/${id}/${files.size + 1}.${a.ext}` });
      }
      // 빈칸에 채웠던 값(내 파일 경로 등)은 비우고 보냄 (uploadPlan). 그 밖의 단계 글은 사람이 올리기 화면에서 보고 고침
      const plan = uploadPlan(hit.p);
      const raw = { id, version: '1.0.0', title, summary: str(b.summary, 120), types: cleanTypes(b.types), time, plan, skills: cleanSkills(b.skills),
        readme: readme.replace(ADDR_IN_TEXT, (a) => (files.has(a) ? `community:${files.get(a).key}` : a)) };
      const c = checkPack(raw, { id, version: '1.0.0' }); if (c.error) throw err(400, 'WF_PACK_INVALID', `올릴 수 없는 workflow예요: ${c.error}`);
      if (Buffer.byteLength(JSON.stringify(raw)) > PACK_MAX) throw err(400, 'WF_PACK_TOO_LARGE', '단계 글이 너무 길어요.');
      for (const f of files.values()) await sb(`/storage/v1/object/${BUCKET}/${f.key}`, { method: 'POST', token: s.access_token, bin: { type: WF_FILES[f.ext], buf: f.buf } });
      await sb('/rest/v1/workflows', { method: 'POST', token: s.access_token, prefer: 'return=minimal',
        body: { id, version: '1.0.0', title, summary: raw.summary, types: c.types, time_min: time?.min ?? null, time_max: time?.max ?? null, pack: raw, map: packMap(c.plan) } }); // author_name·industries·step_names 칸은 옛 앱용으로 남음 (안 씀, 이름 = profiles)
      fs.rmSync(draftDir(hit.p.id), { recursive: true, force: true });
      sendJson(res, 200, { ok: true, id, status: 'pending' }); return true;
    }
    return false;
  }
  // items = Workflow 도우미가 고르는 목록 (카드 정보) · startPack·tried = 바로 써보기 (workspace.mjs wf-start)
  // AI 도구 workflow_upload_draft (v9 G1): 이 대화의 workflow(F1 목록)에 올리기 양식을 채워 둠 → 열린 올리기 창은 rev로 최신을 다시 읽음. 올리기는 사람이 누름
  async function aiDraft({ as, convId, planId, fields, readme }) {
    const d = await loadDomainStore(); person(d, as);
    const hit = planId ? myPlan(d, as, planId) : drafts(d, as).find((x) => x.c.id === convId); // planId 없음 = 이 대화의 가장 최근 workflow
    if (!hit || (convId && hit.c.id !== convId)) throw err(404, 'DRAFT_NOT_FOUND', '이 대화에 올릴 workflow가 없음 (workflow_draft로 먼저 보여 주거나 주인이 보낸 workflow가 있어야 함)');
    return { planId: hit.p.id, rev: writeDraft(hit.p.id, { fields, readme }) };
  }
  return { route, items: async () => (on ? list(false) : []), startPack, tried, aiDraft, skillSource };
}
