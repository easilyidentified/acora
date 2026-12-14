// Claude 번역기: 엔진 정보 (모델 목록·생각 깊이·명령(/)·사용량·요금제) — Claude Code가 주는 값을 그대로. P3에서 server/claudeinfo.mjs를 옮김
// 얻는 법: claude를 대화 없이 잠깐 띄워 control_request initialize · get_settings · get_usage 를 묻고 끝냄 (모델 호출 없음, 사용량 안 듦)
// info(fresh) = GET /api/engines/claude/info[?fresh=1] (server/engines/index.mjs) → {ok, models:[{value,name,desc,efforts}], commands:[{name,desc}], usage:{session,weekly,limits?}|null, plan, defaults:{mode, model, effort}}  (입력칸 아래 줄, 11-27. limits = 엔진 한도 목록, C2)
//   defaults = 내 Claude Code 설정의 값 (Mode·모델·생각 깊이를 Acora에서 따로 고르지 않았을 때 실제로 쓰이는 것)
//   캐시: 모델·명령 10분. 사용량 = 엔진별 '마지막 사용량' 하나 (engine.mjs lastUsage, 대화 중 rate_limit_event도 같은 값에 씀, 12-02 R2)
//     → 있는 값을 바로 주고, 60초가 지났거나 fresh면 뒤에서 새로 물음 (기다리지 않음. 오면 noteUsage → SSE ENGINE_USAGE). 모델·명령이 없을 때(처음)만 기다림. 실패하면 {ok:false, error}
// models() (공통 약속): initialize 응답 models[] (p0 6절). 받은 목록은 DATA\engines\claude\models.json에 남겨, 다음에 claude를 못 띄우면 그 목록 (없으면 [])
import fs from 'node:fs';
import path from 'node:path';
import { spawnClaude, onLines } from './bin.mjs';
import { noteUsage, lastUsage } from '../engine.mjs';

const TTL_STATIC = 10 * 60 * 1000, TTL_USAGE = 60 * 1000;

function probe(subtypes, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const c = spawnClaude(['-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const got = {}; let done = false;
    const end = (e) => { if (done) return; done = true; clearTimeout(t); try { c.stdin.end(); } catch {} setTimeout(() => { try { c.kill(); } catch {} }, 1500); e ? reject(e) : resolve(got); };
    const t = setTimeout(() => end(Object.keys(got).length ? null : new Error('CLAUDE_TIMEOUT')), timeoutMs);
    c.on('error', () => end(new Error('CLAUDE_NOT_FOUND')));
    c.stdin.on('error', () => {});
    onLines(c.stdout, (m) => {
      if (m.type === 'control_response' && m.response?.request_id?.startsWith('info_')) {
        got[m.response.request_id.slice(5)] = m.response.response || {};
        if (subtypes.every((s) => got[s])) end();
      }
    });
    for (const s of subtypes) c.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'info_' + s, request: { subtype: s } }) + '\n');
  });
}

const cleanModels = (ms) => (Array.isArray(ms) ? ms : []).slice(0, 20).map((m) => ({ value: String(m.value || ''), name: String(m.displayName || m.value || ''), desc: String(m.description || '').slice(0, 120),
  efforts: m.supportsEffort && Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels.map(String) : [] })).filter((m) => m.value);
const cleanCommands = (cs) => (Array.isArray(cs) ? cs : []).slice(0, 300).map((x) => ({ name: String(x.name || ''), desc: String(x.description || '').split('\n')[0].slice(0, 140) })).filter((x) => x.name);
const lim = (x) => (x && typeof x.utilization === 'number' ? { percent: x.utilization, resetsAt: x.resets_at || null } : null);
// 한도 목록 (C2, P0 실측): rate_limits.limits[] {kind(session·weekly_all·weekly_scoped …), percent, resets_at, scope.model.display_name} → 엔진이 준 순서 그대로 {kind, model, percent, resetsAt}
const when = (t) => (typeof t === 'number' ? new Date(t * 1000).toISOString() : typeof t === 'string' ? t : null);
const cleanLimits = (ls) => (Array.isArray(ls) ? ls : []).filter((x) => x && typeof x.percent === 'number').slice(0, 20)
  .map((x) => ({ kind: String(x.kind || '').slice(0, 40), model: String(x.scope?.model?.display_name || '').slice(0, 60), percent: x.percent, resetsAt: when(x.resets_at) }));
const cleanUsage = (u) => (u?.rate_limits_available && u.rate_limits ? { session: lim(u.rate_limits.five_hour), weekly: lim(u.rate_limits.seven_day), limits: cleanLimits(u.rate_limits.limits) } : null);

// dataDir = 받은 모델 목록을 남길 곳 (없으면 남기지 않음)
export function createClaudeInfo({ dataDir = () => null } = {}) {
  let stat = null, statAt = 0, usageAt = 0, busy = null;
  const cacheFile = () => (dataDir() ? path.join(dataDir(), 'engines', 'claude', 'models.json') : null);
  const saveModels = (models) => { const f = cacheFile(); if (!f || !models.length) return; try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), models })); } catch { /* 남기기 실패는 무시 */ } };
  const cachedModels = () => { const f = cacheFile(); try { return f ? JSON.parse(fs.readFileSync(f, 'utf8')).models.filter((m) => m && typeof m.value === 'string' && m.value && Array.isArray(m.efforts)) : []; } catch { return []; } };
  async function get(fresh) {
    const now = Date.now(), needStatic = !stat || now - statAt > TTL_STATIC, needUsage = fresh || !usageAt || now - usageAt > TTL_USAGE;
    const out = () => ({ ...(stat || { models: [], commands: [], plan: '', defaults: {} }), usage: lastUsage('claude') });
    if (!needStatic && !needUsage) return out();
    const job = busy || (busy = (async () => {
      usageAt = Date.now(); // 실패해도 60초 안에는 다시 묻지 않음
      try {
        const r = await probe([...(needStatic ? ['initialize', 'get_settings'] : []), 'get_usage']);
        if (r.initialize) {
          const mode = String(r.initialize.current_permission_mode || ''), ap = r.get_settings?.applied || {};
          stat = { models: cleanModels(r.initialize.models), commands: cleanCommands(r.initialize.commands), plan: String(r.initialize.account?.subscriptionType || ''),
            defaults: { mode: mode === 'default' ? 'manual' : mode, model: String(ap.model || ''), effort: String(ap.effort || r.get_settings?.effective?.effortLevel || '') } };
          statAt = Date.now(); saveModels(stat.models);
        }
        if (r.get_usage) { const u = cleanUsage(r.get_usage); if (u) noteUsage('claude', u); }
      } finally { busy = null; }
    })());
    if (stat && !needStatic) { job.catch(() => {}); return out(); } // 사용량만 = 뒤에서
    await job;
    return out();
  }
  // 공통 약속 models(): [{id, label, desc, efforts}] · 못 받으면 마지막으로 받은 목록
  async function models() {
    let ms = []; try { ms = (await get(false)).models; } catch { /* 아래 */ }
    if (!ms.length) ms = cachedModels();
    return ms.map((m) => ({ id: m.value, label: m.name, desc: m.desc, efforts: m.efforts }));
  }
  async function status() {
    try { const r = await get(false); return { plan: r.plan || '' }; } catch (e) { return { error: e.message || 'CLAUDE_INFO_FAILED' }; }
  }
  return { get, models, status };
}
