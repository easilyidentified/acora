// 입력칸 아래 줄 정보 (11-27, C단계): 모델 목록·생각 깊이 단계·명령(/)·사용량 — Claude Code가 주는 값을 그대로
// 얻는 법: claude를 대화 없이 잠깐 띄워 control_request initialize · get_usage 를 묻고 끝냄 (모델 호출 없음, 사용량 안 듦)
// GET /api/claude/info[?fresh=1] → {ok, models:[{value,name,desc,efforts}], commands:[{name,desc}], usage:{session,weekly}|null, plan, defaults:{mode, model, effort}}
//   defaults = 내 Claude Code 설정의 값 (Mode·모델·생각 깊이를 Acora에서 따로 고르지 않았을 때 실제로 쓰이는 것)
//   캐시: 모델·명령 10분, 사용량 60초 (fresh=1이면 사용량만 새로). 실패하면 {ok:false, error}
import { spawn } from 'node:child_process';
import { CLAUDE_BIN, TEST_ARGS, claudeEnv } from './agents/claude.mjs';

const TTL_STATIC = 10 * 60 * 1000, TTL_USAGE = 60 * 1000;

function probe(subtypes, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const c = spawn(CLAUDE_BIN, [...TEST_ARGS, '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose'], { env: claudeEnv(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const got = {}; let buf = '', done = false;
    const end = (e) => { if (done) return; done = true; clearTimeout(t); try { c.stdin.end(); } catch {} setTimeout(() => { try { c.kill(); } catch {} }, 1500); e ? reject(e) : resolve(got); };
    const t = setTimeout(() => end(Object.keys(got).length ? null : new Error('CLAUDE_TIMEOUT')), timeoutMs);
    c.on('error', () => end(new Error('CLAUDE_NOT_FOUND')));
    c.stdin.on('error', () => {});
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type === 'control_response' && m.response?.request_id?.startsWith('info_')) {
          got[m.response.request_id.slice(5)] = m.response.response || {};
          if (subtypes.every((s) => got[s])) end();
        }
      }
    });
    for (const s of subtypes) c.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'info_' + s, request: { subtype: s } }) + '\n');
  });
}

const cleanModels = (ms) => (Array.isArray(ms) ? ms : []).slice(0, 20).map((m) => ({ value: String(m.value || ''), name: String(m.displayName || m.value || ''), desc: String(m.description || '').slice(0, 120),
  efforts: m.supportsEffort && Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels.map(String) : [] })).filter((m) => m.value);
const cleanCommands = (cs) => (Array.isArray(cs) ? cs : []).slice(0, 300).map((x) => ({ name: String(x.name || ''), desc: String(x.description || '').split('\n')[0].slice(0, 140) })).filter((x) => x.name);
const lim = (x) => (x && typeof x.utilization === 'number' ? { percent: x.utilization, resetsAt: x.resets_at || null } : null);
const cleanUsage = (u) => (u?.rate_limits_available && u.rate_limits ? { session: lim(u.rate_limits.five_hour), weekly: lim(u.rate_limits.seven_day) } : null);

export function createClaudeInfo() {
  let stat = null, statAt = 0, usage = null, usageAt = 0, busy = null;
  async function get(fresh) {
    const now = Date.now(), needStatic = !stat || now - statAt > TTL_STATIC, needUsage = fresh || !usageAt || now - usageAt > TTL_USAGE;
    if (!needStatic && !needUsage) return { ...stat, usage };
    busy ||= (async () => {
      try {
        const r = await probe([...(needStatic ? ['initialize', 'get_settings'] : []), 'get_usage']);
        if (r.initialize) {
          const mode = String(r.initialize.current_permission_mode || ''), ap = r.get_settings?.applied || {};
          stat = { models: cleanModels(r.initialize.models), commands: cleanCommands(r.initialize.commands), plan: String(r.initialize.account?.subscriptionType || ''),
            defaults: { mode: mode === 'default' ? 'manual' : mode, model: String(ap.model || ''), effort: String(ap.effort || r.get_settings?.effective?.effortLevel || '') } };
          statAt = Date.now();
        }
        if (r.get_usage) { usage = cleanUsage(r.get_usage); usageAt = Date.now(); }
      } finally { busy = null; }
    })();
    await busy;
    return { ...(stat || { models: [], commands: [], plan: '', defaults: {} }), usage };
  }
  async function route(req, res, url, { sendJson }) {
    if (url.pathname !== '/api/claude/info' || req.method !== 'GET') return false;
    try { sendJson(res, 200, { ok: true, ...(await get(url.searchParams.get('fresh') === '1')) }); }
    catch (e) { sendJson(res, 200, { ok: false, error: e.message || 'CLAUDE_INFO_FAILED' }); }
    return true;
  }
  return { route, get };
}
