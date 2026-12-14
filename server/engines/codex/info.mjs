// Codex 번역기: 엔진 정보 (모델 목록·생각 깊이·사용량·요금제·기본값) — Codex가 주는 값을 그대로. 로그인 상태 = `codex login status` 종료 코드
// 얻는 법: app-server를 대화 없이 잠깐 띄워 model/list · account/read · account/rateLimits/read · config/read 를 묻고 끝냄 (모델 호출 없음)
//   짧은 확인용 인자 = Orca와 같음 (main/codex-cli/codex-read-only-app-server-args.ts:12-17): 승인 없음 + 플러그인 끔 (마켓 받기가 프로세스 뒤에 남지 않게)
// 근거 (refs/codex @7caec30): model/list v2/model.rs:77-90,163-226 · account/read v2/account.rs:23-60 · 한도 account.rs:371-385,828-941 · login status = 종료 코드, 글은 stderr (cli/src/login.rs:522-562)
// 캐시: 모델·기본값 10분, 사용량 60초 (fresh면 사용량만 새로). 받은 모델 목록은 DATA\engines\codex\models.json에 (다음에 못 띄우면 그 목록)
import fs from 'node:fs';
import path from 'node:path';
import { spawnCodex, killTree, connect, handshake } from './bin.mjs';
import { limitsOf, limitListOf } from './session.mjs';
import { noteUsage, lastUsage } from '../engine.mjs';

const TTL_STATIC = 10 * 60 * 1000, TTL_USAGE = 60 * 1000;
export const FAST_FALLBACK = 'gpt-5.5'; // 목록을 못 받았을 때 공통 AI 기본 모델 (refs/codex models-manager/models.json에 있는 이름)

// 짧은 app-server 하나로 fn(rpc)을 돌리고 끝냄
async function probe(fn, timeoutMs = 20000) {
  const c = spawnCodex(['-c', 'approval_policy=never', '-c', 'features.plugins=false', 'app-server'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let timer;
  const dead = new Promise((_, rej) => { c.on('error', () => rej(new Error('CODEX_NOT_FOUND'))); c.on('exit', () => rej(new Error('CODEX_EXITED'))); timer = setTimeout(() => rej(new Error('CODEX_TIMEOUT')), timeoutMs); });
  dead.catch(() => {});
  try { const rpc = connect(c, {}); return await Promise.race([(async () => { await handshake(rpc); return fn(rpc); })(), dead]); }
  finally { clearTimeout(timer); try { c.stdin.end(); } catch { /* 닫힘 */ } setTimeout(() => killTree(c), 1500).unref?.(); }
}
const soft = (p) => p.catch(() => null);
async function allModels(rpc) { // 100개씩, 5쪽까지. 숨긴 모델은 뺌
  const out = []; let cursor = null;
  for (let i = 0; i < 5; i++) { const r = await rpc.request('model/list', { limit: 100, ...(cursor ? { cursor } : {}) }); out.push(...(r.data || [])); cursor = r.nextCursor; if (!cursor) break; }
  return out.filter((m) => m && !m.hidden);
}
const cleanModels = (ms) => ms.slice(0, 40).map((m) => ({ value: String(m.model || m.id || ''), name: String(m.displayName || m.model || m.id || ''), desc: String(m.description || '').slice(0, 120),
  efforts: (Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts : []).map((e) => String(e?.reasoningEffort || '')).filter(Boolean) })).filter((m) => m.value);

export function createCodexInfo({ dataDir = () => null } = {}) {
  let stat = null, statAt = 0, usageAt = 0, busy = null; // 사용량 = 엔진별 '마지막 사용량' 하나 (engine.mjs lastUsage, 12-02 R2: 있으면 바로 주고 뒤에서 새로)
  const cacheFile = () => (dataDir() ? path.join(dataDir(), 'engines', 'codex', 'models.json') : null);
  const saveModels = (models) => { const f = cacheFile(); if (!f || !models.length) return; try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString(), models })); } catch { /* 남기기 실패는 무시 */ } };
  const cachedModels = () => { const f = cacheFile(); try { return f ? JSON.parse(fs.readFileSync(f, 'utf8')).models.filter((m) => m && typeof m.value === 'string' && m.value && Array.isArray(m.efforts)) : []; } catch { return []; } };
  async function get(fresh) {
    const t = Date.now(), needStatic = !stat || t - statAt > TTL_STATIC, needUsage = fresh || !usageAt || t - usageAt > TTL_USAGE;
    const out = () => ({ ...(stat || { models: [], commands: [], plan: '', defaults: {} }), usage: lastUsage('codex') });
    if (!needStatic && !needUsage) return out();
    const job = busy || (busy = (async () => {
      usageAt = Date.now(); // 실패해도 60초 안에는 다시 묻지 않음
      try {
        await probe(async (rpc) => {
          if (needStatic) {
            const [raw, acc, conf] = await Promise.all([allModels(rpc), soft(rpc.request('account/read', { refreshToken: false })), soft(rpc.request('config/read', {}))]);
            const def = raw.find((m) => m.isDefault), cfg = conf?.config || {};
            stat = { models: cleanModels(raw), commands: [], plan: String(acc?.account?.planType || (acc?.account?.type === 'apiKey' ? 'API key' : '')),
              defaults: { mode: '', model: String(cfg.model || def?.model || ''), effort: String(cfg.model_reasoning_effort || def?.defaultReasoningEffort || '') } }; // mode '' = 엔진 설정을 Acora 모드 이름으로 옮기지 않음 (승인 정책 × 격리의 조합이라 짝이 없음)
            statAt = Date.now(); saveModels(stat.models);
          }
          const rl = await soft(rpc.request('account/rateLimits/read', {})); // API 키 로그인이면 한도 없음 → null
          const u = limitsOf(rl?.rateLimits), ls = limitListOf(rl); if (u || ls.length) noteUsage('codex', { ...u, limits: ls });
        });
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
  // 공통 AI 기본 모델: 받은 목록의 작은 모델(이름에 mini·nano) → 없으면 엔진 기본 모델 → FAST_FALLBACK
  const fastModel = () => { const ms = stat?.models?.length ? stat.models : cachedModels(); return ms.find((m) => /mini|nano/i.test(m.value))?.value || stat?.defaults?.model || ms[0]?.value || FAST_FALLBACK; };
  // 로그인 = 종료 코드만 (0 = 로그인됨. 문구는 버전마다 바뀌고 stderr로 나옴)
  const signedIn = () => new Promise((res) => {
    const c = spawnCodex(['login', 'status'], { stdio: 'ignore' }), t = setTimeout(() => { killTree(c); res(false); }, 8000);
    c.on('error', () => { clearTimeout(t); res(false); }); c.on('exit', (code) => { clearTimeout(t); res(code === 0); });
  });
  async function status() {
    if (!(await signedIn())) return { signedIn: false };
    try { const r = await get(false); return { signedIn: true, plan: r.plan || '' }; } catch (e) { return { signedIn: true, error: e.message || 'CODEX_INFO_FAILED' }; }
  }
  return { get, models, status, fastModel, signedIn };
}
