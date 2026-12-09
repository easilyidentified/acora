// 앱 설정. AI 권한 모드(앱 기본값)는 P2부터 capabilities\rules.json mode가 원본 (server/capabilities.mjs, 옛 settings.json permissionMode는 처음 한 번 옮겨 감)
//   'claude'(기본 11-25, 내 Claude Code 설정을 따름) | 'manual'(도구마다 승인) | 'auto'(Claude Code auto 모드) … · 생성형 UI 설정은 settings.json
// GET /api/settings/permission → {ok, mode} · PUT {as, mode} → {ok, mode} (사람만: AI가 스스로 auto로 못 바꾸게, server/uisecret.mjs humanOnly. auto는 바탕화면 앱만)
// 바뀌면 SSE SETTINGS_UPDATED {permissionMode} + onChange(mode) (쉬는 대화 세션을 끝내 다음 말부터 새 모드)
import fs from 'node:fs';
import path from 'node:path';
import { humanOnly } from './uisecret.mjs';
import { LANGS, langOf, setLang, getLang } from '../shared/i18n/index.mjs';

export const PERM_MODES = ['claude', 'auto', 'manual', 'acceptEdits', 'plan']; // 11-26: 앱 기본값. 대화·agent Mode는 workspace (conv.permMode · agent.permMode)
export const TIGHT_MODES = ['manual', 'plan']; // 조이기 = 사람이면 됨. 넓히기 = 바탕화면 앱 화면만 (일반 서버 모드 403 DESKTOP_ONLY)
// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 시각화 정도 viz 'off'|'normal'(기본)|'more' · 사진 포함 photos (기본 켜기)
// GET /api/settings/ui → {ok, viz, photos} · PUT {as, viz?, photos?} (사람만) → SSE SETTINGS_UPDATED {ui} + onUiChange(ui) (쉬는 대화 세션을 끝내 다음 말부터 새 지시)
export const VIZ_LEVELS = ['off', 'normal', 'more'];
// 화면 언어 (v15 4단계): settings.json lang 'ko'|'en' 하나가 원본 (없으면 OS 언어, shared/i18n/index.mjs langOf). 서버·화면·desktop이 같은 값
// GET /api/settings/lang → {ok, lang} · PUT {as, lang} (사람만) → SSE SETTINGS_UPDATED {lang} (화면이 다시 그림 · desktop이 메뉴를 다시 만듦). AI 지침은 바꾸지 않음

// caps = server/capabilities.mjs (rules.json mode 읽기·쓰기)
export function createSettings({ dataDir, caps, loadDomainStore, broadcastSse, onChange = null, onUiChange = null, onLangChange = null }) {
  const file = path.join(dataDir, 'settings.json');
  let s = {}; try { s = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* 없음 = 기본값 */ }
  setLang(langOf(s.lang));
  const permissionMode = () => caps.rules().mode; // 세션을 띄울 때마다 파일에서 (손으로 고쳐도 다음 대화부터)
  const err = (code, msg) => Object.assign(new Error(msg), { statusCode: code });
  const ui = () => ({ viz: VIZ_LEVELS.includes(s.ui?.viz) ? s.ui.viz : 'normal', photos: s.ui?.photos !== false });
  const save = () => { fs.mkdirSync(dataDir, { recursive: true }); const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s, null, 1)); fs.renameSync(tmp, file); };

  async function route(req, res, url, { readJsonBody, sendJson }) {
    if (url.pathname === '/api/settings/ui') {
      if (req.method === 'GET') { sendJson(res, 200, { ok: true, ...ui() }); return true; }
      if (req.method !== 'PUT') return false;
      const b = await readJsonBody(req), d = await loadDomainStore();
      humanOnly(req, { desktop: false }); // AI가 스스로 바꾸지 못하게 (사람 화면만)
      if (!(d.people || []).some((x) => x.handle === b.as)) throw err(400, 'INVALID_AS');
      if (b.viz !== undefined && !VIZ_LEVELS.includes(b.viz)) throw err(400, 'INVALID_VIZ');
      if (b.photos !== undefined && typeof b.photos !== 'boolean') throw err(400, 'INVALID_PHOTOS');
      const next = { ...ui(), ...(b.viz !== undefined ? { viz: b.viz } : {}), ...(b.photos !== undefined ? { photos: b.photos } : {}) };
      if (JSON.stringify(next) !== JSON.stringify(ui())) { s = { ...s, ui: next }; save(); broadcastSse({ type: 'SETTINGS_UPDATED', ui: next }); onUiChange?.(next); }
      sendJson(res, 200, { ok: true, ...ui() }); return true;
    }
    if (url.pathname === '/api/settings/lang') {
      if (req.method === 'GET') { sendJson(res, 200, { ok: true, lang: getLang() }); return true; }
      if (req.method !== 'PUT') return false;
      const b = await readJsonBody(req), d = await loadDomainStore();
      humanOnly(req, { desktop: false });
      if (!(d.people || []).some((x) => x.handle === b.as)) throw err(400, 'INVALID_AS');
      if (!LANGS.includes(b.lang)) throw err(400, 'INVALID_LANG');
      if (b.lang !== getLang() || s.lang !== b.lang) { s = { ...s, lang: b.lang }; save(); setLang(b.lang); broadcastSse({ type: 'SETTINGS_UPDATED', lang: b.lang }); onLangChange?.(b.lang); }
      sendJson(res, 200, { ok: true, lang: getLang() }); return true;
    }
    if (url.pathname !== '/api/settings/permission') return false;
    if (req.method === 'GET') { sendJson(res, 200, { ok: true, mode: permissionMode() }); return true; }
    if (req.method !== 'PUT') return false;
    const b = await readJsonBody(req), d = await loadDomainStore();
    humanOnly(req, { desktop: !TIGHT_MODES.includes(b.mode) }); // 넓히기(auto·acceptEdits·claude)는 바탕화면 앱 화면만, 조이기(manual·plan)는 사람이면 됨
    if (!(d.people || []).some((x) => x.handle === b.as)) throw err(400, 'INVALID_AS');
    if (!PERM_MODES.includes(b.mode)) throw err(400, 'INVALID_MODE');
    if (b.mode !== permissionMode()) {
      caps.setMode(b.mode);
      broadcastSse({ type: 'SETTINGS_UPDATED', permissionMode: b.mode });
      onChange?.(b.mode);
    }
    sendJson(res, 200, { ok: true, mode: permissionMode() }); return true;
  }
  return { permissionMode, ui, route };
}
