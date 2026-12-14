// 엔진 줄 (첫 실행 창·설정 'AI 엔진'): 엔진마다 '찾기·설치·로그인·상태' 약속 하나. 메인 프로세스(main.cjs)는 이 목록만 봄
// 약속 (desktop/engines/<id>.cjs의 setup(ctx)): { id, label, mark, docsUrl, find(), status() → {installed, version, loggedIn, account, apiKey, error},
//   installer({ready, onChange}) → {start, state}, login() → bool, apiKey?: {save(key), clear()}, serverEnv(), sig(), stop?() }
// 등록 순서 = 화면에 보이는 순서 (서버 엔진 등록 순서와 같음: Claude → Codex)
const SETUPS = [require('./claude.cjs').setup, require('./codex.cjs').setup];
const { t } = require('../i18n.cjs');

// ctx = { safeStorage, dataDir, onInstall(id, 설치 상태), onReady?(준비됨 {id: bool}) }
function createEngines(ctx) {
  const list = SETUPS.map((f) => f(ctx));
  const by = (id) => { const e = list.find((x) => x.id === id); if (!e) throw new Error('UNKNOWN_ENGINE'); return e; };
  // 설치는 엔진마다 메인 프로세스에 1개만 (두 번 눌러도·화면을 새로 고쳐도 같은 설치)
  const jobs = new Map(list.map((e) => [e.id, e.installer({ ready: async () => !!(await e.status()).installed, onChange: (st) => ctx.onInstall(e.id, st) })]));
  // 화면에 주는 상태 (위치·키는 주지 않음). ready = 설치됨 + (로그인됨 또는 API 키). 한 엔진의 확인이 실패해도 다른 엔진·앱 시작을 막지 않음
  async function statusOf(e) {
    let s; try { s = await e.status(); } catch (err) { s = { installed: false, error: String(err?.message || err).slice(0, 120) }; }
    return { id: e.id, label: e.label, mark: e.mark, installed: !!s.installed, version: s.version || null, loggedIn: !!s.loggedIn, account: s.account || null, apiKey: !!s.apiKey, canKey: !!e.apiKey,
      ready: !!s.installed && (!!s.loggedIn || !!s.apiKey), error: s.error || null, install: jobs.get(e.id).state() };
  }
  // 준비됨 (v19 B1) = 서버가 엔진을 고를 때 보는 값의 원본 (server/engines/engine.mjs pickEngine). 확인할 때마다 마지막 결과를 적고, 바뀌면 알림 (main이 서버에 넘김)
  let ready = null;
  async function status() {
    const sts = await Promise.all(list.map(statusOf)), next = Object.fromEntries(sts.map((s) => [s.id, s.ready]));
    const changed = JSON.stringify(next) !== JSON.stringify(ready);
    ready = next;
    if (changed) ctx.onReady?.(ready);
    return sts;
  }
  return {
    status,
    install: (id) => jobs.get(by(id).id).start(),
    login: (id) => by(id).login(),
    saveKey: async (id, key) => { const e = by(id); return e.apiKey ? e.apiKey.save(key) : { ok: false, error: t('desktopEngines.err.noApiKey') }; },
    clearKey: async (id) => { const e = by(id); return e.apiKey ? e.apiKey.clear() : { ok: true }; },
    docsUrl: (id) => by(id).docsUrl,
    serverEnv: () => Object.assign({}, ...list.map((e) => e.serverEnv()), ready ? { ACORA_ENGINE_READY: JSON.stringify(ready) } : {}), // 서버(자식)에 넘길 환경 (마지막 status 기준). 준비됨은 sig에 없음 = 바뀌어도 서버를 다시 띄우지 않음 (onReady로 넘김)
    sig: () => list.map((e) => e.sig()).join('||'), // 바뀌면 서버를 새 환경으로 다시 띄움
    stop: () => { for (const e of list) e.stop?.(); },
  };
}
const anyReady = (statuses) => statuses.some((s) => s.ready);

module.exports = { createEngines, anyReady };
