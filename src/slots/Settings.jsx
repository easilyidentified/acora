import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import '../../desktop/engine-rows.css';
import '../../desktop/engine-rows.js'; // 엔진 줄 부품 (첫 실행 창과 원본 하나, window.AcoraEngineRows)
import { api } from './awUtil.js';
import AiPick from './AiPick.jsx';
import { useEngines, setAiLocal, LIMIT_OPTS } from './engines.js';
import { useUiPrefs, setUiPrefsLocal } from '../genui/prefs.js';
import { ACCENTS, RANGES, accentColor, accentOk, loadThemePrefs, saveThemePrefs, loadTheme, saveTheme, renderedTheme } from '../themePrefs.js';
import { MODE_ITEMS } from './Composer.jsx';
import { setPermMode } from './ApprovalCard.jsx';
import { notifyOn, setNotifyOn, askNotifyPermission } from '../status.jsx';
import { CommunityLogin } from '../apps/WfUpload.jsx';
import { RELEASES } from '../../shared/community-config.mjs';
import { IconX, IconUser, IconContrast, IconSpark, IconFlow, IconBell, IconFolder, IconInfo, IconOpen, IconPipette, IconLock } from './icons.jsx';
import { t, getLang } from '../../shared/i18n/index.mjs';

/**
 * 설정 창 (v3 S1, docs/specs/next-build-v3.md 9절): 앱 위에 뜨는 창 · 왼쪽 범주 · 오른쪽 줄마다 '이름 | 값' · 설명은 툴팁만
 *   원본 하나 = 아래 ROWS 표 (범주·묶음·이름·툴팁·값 부품). 범주 목록과 줄은 모두 이 표에서 그림. 저장하는 곳은 부품마다 그대로
 * 선택자: [data-settings] [data-settings-close] [data-set-cat=<범주>] [data-set-row=<줄>] · 값 부품의 옛 선택자 그대로
 *   (data-theme-pick · data-accent · data-accent-custom · data-theme-slider=<size|density|radius|motion> · data-viz-pick · data-viz-photos
 *    data-perm-pick · data-limit-pick · data-ai-settings="default" · data-engine-settings · data-loop-max · data-notify-toggle · data-datadir · data-backup-* · data-app-version · data-update-check)
 */
// 앱 기본 Mode (11-26): 입력칸과 같은 4개(MODE_ITEMS) + 'claude'(엔진 기본 설정 따름. 값 이름은 저장 형식이라 그대로, 글자만 엔진 중립)
export const MODE_OPTS = [['claude', t('settings.mode.engineDefault'), t('settings.mode.engineDefaultTip')], ...MODE_ITEMS];
const REPO = `https://github.com/${RELEASES.repo}`;
const ERR_LINE = (e) => t('settings.err.changeFailed', { v: e.reason || e.message });

// ---------- 공통 부품 ----------
// 고르기: 홈 안에서 손잡이가 미끄러짐 (설정의 모든 고르기 공통, 테마만 그림 카드). opts = [[값, 글, 툴팁?]] · hook = data-<hook>=<값>
function Seg({ value, opts, onPick, label, hook }) {
  const box = useRef(null), [th, setTh] = useState(null);
  const place = useCallback(() => { const b = box.current?.querySelector('button.on'); setTh(b ? { left: b.offsetLeft, width: b.offsetWidth } : null); }, []);
  useLayoutEffect(place, [value, place]);
  useEffect(() => { const ro = new ResizeObserver(place); ro.observe(box.current); return () => ro.disconnect(); }, [place]);
  return (
    <div className="st-seg" role="radiogroup" aria-label={label} ref={box}>
      {th && <span className="st-thumb" style={th} />}
      {opts.map(([k, l, tip]) => <button key={k} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} title={tip} {...{ [`data-${hook}`]: k }} onClick={() => value !== k && onPick(k)}>{l}</button>)}
    </div>
  );
}
// 켜기·끄기 (속은 checkbox: 누르기·checked 그대로)
const Switch = ({ on, onChange, disabled, hook }) => (
  <label className="st-sw"><input type="checkbox" role="switch" checked={on} disabled={disabled} {...{ [`data-${hook}`]: '' }} onChange={(e) => onChange(e.target.checked)} /><span /></label>
);
// 연속 값: 얇은 막대(채운 만큼 강조색) + 둥근 손잡이 + 값 글
function Slider({ value, min, max, step, fmt, onChange, data, label }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="st-slider">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--p': `${p}%` }} {...data} onChange={(e) => onChange(+e.target.value)} />
      <span className="st-val">{fmt(value)}</span>
    </div>
  );
}

// ---------- 화면 ----------
// 연속 값 4개: 범위는 themePrefs RANGES 한 곳. 글자 크기는 14px 기준 px로 보여 줌
const SLIDE = {
  size: { step: 0.01, fmt: (v) => `${(v * 14).toFixed(1)}px` },
  density: { step: 0.05, fmt: (v) => `${v.toFixed(2)}×` },
  radius: { step: 1, fmt: (v) => `${v}px` },
  motion: { step: 0.05, fmt: (v) => v.toFixed(2) },
};
const PrefSlider = (k) => function PrefSliderRow({ c, row }) {
  const [lo, hi] = RANGES[k];
  return <Slider value={c.prefs[k]} min={lo} max={hi} step={SLIDE[k].step} fmt={SLIDE[k].fmt} label={row.label} data={{ 'data-theme-slider': k }} onChange={(v) => c.setPref({ [k]: v })} />;
};
const THEMES = [['dark', t('settings.theme.dark')], ['light', t('settings.theme.light')], ['system', t('settings.theme.system')]];
function ThemeRow({ c }) {
  return (
    <div className="st-themes" role="radiogroup" aria-label={t('settings.theme.label')}>
      {THEMES.map(([k, l]) => (
        <button key={k} role="radio" aria-checked={c.theme === k} className={`st-th ${c.theme === k ? 'on' : ''}`} data-theme-pick={k} onClick={() => c.setTheme(k)}>
          <span className={`st-pv ${k}`}><i /><span><b /><b /><b /></span></span>{l}
        </button>
      ))}
    </div>
  );
}
function AccentRow({ c }) {
  const [pop, setPop] = useState(null); // 원하는 색 상자를 띄운 자리 (버튼 위치)
  const btn = useRef(null);
  const cur = accentColor(c.prefs.accent), ok = accentOk(cur, c.rtheme);
  const custom = /^#/.test(c.prefs.accent);
  return (<>
    <div className="st-dots" role="radiogroup" aria-label={t('settings.accent.label')}>
      {ACCENTS.map(([k, l, col]) => { const can = accentOk(col, c.rtheme); return (
        <button key={k} role="radio" aria-checked={c.prefs.accent === k} className={`st-dot ${c.prefs.accent === k ? 'on' : ''}`} data-accent={k} disabled={!can} title={can ? l : t('settings.accent.lowContrastTitle', { l })}
          style={col ? { '--sw': col } : undefined} onClick={() => c.setPref({ accent: k })} />); })}
    </div>
    <div className="st-colorpick">
      <button ref={btn} className={`st-cpb ${custom ? 'on' : ''}`} data-accent-custom title={t('settings.accent.custom')} aria-haspopup="dialog" aria-expanded={!!pop} style={cur ? { '--sw': cur } : undefined}
        onClick={() => setPop(pop ? null : btn.current.getBoundingClientRect())} />
      <span className="st-hex" data-accent-hex>{cur ? cur.toUpperCase() : ''}</span>
    </div>
    {pop && <ColorPop at={pop} start={cur || ACCENTS[0][2]} recent={c.prefs.recent} onPick={(hex) => c.setPref({ accent: hex })}
      onClose={(hex) => { setPop(null); if (hex) c.setPref({ recent: [hex, ...c.prefs.recent.filter((x) => x !== hex)].slice(0, 8) }); }} />}
    {!ok && <div className="aw-error st-err" data-accent-err>{t('settings.accent.rejected')}</div>}
  </>);
}
// 원하는 색 상자: 색판(채도·명도) · 색상 띠 · 코드 · 스포이트 · 최근 8. 닫을 때 고른 색을 최근에 넣음
const hsv2hex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
const hex2hsv = (hx) => { const n = parseInt(hx.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return [h, mx ? d / mx : 0, mx]; };
function ColorPop({ at, start, recent, onPick, onClose }) {
  const [hsv, setHsv] = useState(() => hex2hsv(start));
  const [txt, setTxt] = useState(start.toUpperCase());
  const box = useRef(null), last = useRef(null);
  const [H, S, V] = hsv, col = hsv2hex(H, S, V);
  const put = (v, fromText) => { setHsv(v); const h = hsv2hex(...v); last.current = h; if (!fromText) setTxt(h.toUpperCase()); onPick(h); };
  const close = useRef(); close.current = () => onClose(last.current);
  useEffect(() => {
    const down = (e) => { if (!box.current?.contains(e.target) && !e.target.closest?.('[data-accent-custom]')) close.current(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } }; // 설정 창보다 먼저 닫힘
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key, true); };
  }, []);
  const drag = (fn) => (e) => {
    const el = e.currentTarget; el.setPointerCapture?.(e.pointerId);
    const mv = (ev) => { const r = el.getBoundingClientRect(); fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); };
    mv(e); el.onpointermove = mv; el.onpointerup = () => { el.onpointermove = null; };
  };
  const eye = async () => { try { const r = await new window.EyeDropper().open(); put(hex2hsv(r.sRGBHex.toLowerCase())); } catch { /* 취소 */ } };
  return createPortal(
    <div className="st-cp" ref={box} role="dialog" aria-label={t('settings.colorPicker.label')} data-color-pop style={{ left: Math.max(8, at.right - 252), top: at.bottom + 10, '--h': H, '--pick': col }}>
      <div className="st-sv" data-cp-sv onPointerDown={drag((x, y) => put([H, x, 1 - y]))}><span className="st-knob" style={{ left: `${S * 100}%`, top: `${(1 - V) * 100}%` }} /></div>
      <div className="st-hue" data-cp-hue onPointerDown={drag((x) => put([x * 360, S, V]))}><span className="st-knob" style={{ left: `${(H / 360) * 100}%` }} /></div>
      <div className="st-cprow">
        <span className="st-big" />
        <input className="st-hexin" data-cp-hex maxLength={7} aria-label={t('settings.colorPicker.hex')} value={txt} onChange={(e) => { const t = e.target.value.trim(); setTxt(t); const v = t.startsWith('#') ? t : '#' + t; if (/^#[0-9a-f]{6}$/i.test(v)) put(hex2hsv(v.toLowerCase()), true); }} />
        {window.EyeDropper && <button className="ib bi-x" title={t('settings.colorPicker.eyedropper')} aria-label={t('settings.colorPicker.eyedropper')} onClick={eye}><IconPipette size={16} /></button>}
      </div>
      {recent.length > 0 && <div className="st-recent">{recent.map((x) => <button key={x} title={x.toUpperCase()} style={{ '--sw': x }} data-cp-recent={x} onClick={() => put(hex2hsv(x))} />)}</div>}
    </div>, document.body);
}
// 미리보기: 지금 토큰(글자 크기·간격·모서리·강조색)을 그대로 씀
const Preview = () => <div className="st-prev" data-theme-preview>{t('settings.preview.lead')}<b>{t('settings.preview.simultaneously')}</b>{t('settings.preview.tail')}</div>;

// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 사람만 (화면 비밀값 머리). 다음 말부터 적용
function useUiSave(ME) {
  const [err, setErr] = useState('');
  const save = async (patch) => { setErr(''); try { setUiPrefsLocal(await api('PUT', '/api/settings/ui', { as: ME, ...patch })); } catch (e) { setErr(ERR_LINE(e)); } };
  return [save, err];
}
const VIZ = [['off', t('settings.viz.off'), t('settings.viz.offTip')], ['normal', t('settings.viz.normal'), t('settings.viz.normalTip')], ['more', t('settings.viz.more'), t('settings.viz.moreTip')]];
function VizRow({ c }) {
  const p = useUiPrefs(), [save, err] = useUiSave(c.ME);
  return <><Seg value={p.viz} opts={VIZ} label={t('settings.viz.pickLabel')} hook="viz-pick" onPick={(k) => save({ viz: k })} />{err && <div className="aw-error st-err" data-viz-err>{err}</div>}</>;
}
// 화면 언어 (v15 4-3): 원본 = 서버 settings.json lang. 바꾸면 서버가 SSE로 알리고 창을 다시 그림 (src/boot.js) · 언어 이름은 그 언어 글자 그대로
const LANGS = [['ko', '한국어'], ['en', 'English']];
function LangRow({ c }) {
  const [err, setErr] = useState('');
  const pick = (lang) => { setErr(''); api('PUT', '/api/settings/lang', { as: c.ME, lang }).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={getLang()} opts={LANGS} label={t('settings.lang.label')} hook="lang-pick" onPick={pick} />{err && <div className="aw-error st-err" data-lang-err>{err}</div>}</>;
}
function PhotosRow({ c }) {
  const p = useUiPrefs(), [save, err] = useUiSave(c.ME);
  return <><Switch on={p.photos} disabled={p.viz === 'off'} hook="viz-photos" onChange={(v) => save({ photos: v })} />{err && <div className="aw-error st-err">{err}</div>}</>;
}

// ---------- AI 엔진 ----------
// 엔진 줄 = 첫 실행 창과 같은 부품 (desktop/engine-rows.js). 다리 = 바탕화면 앱 preload의 acoraDesktop.engines (없으면 = 브라우저, 줄 없음)
function EngineRows() {
  const box = useRef(null);
  const bridge = window.acoraDesktop?.engines;
  useEffect(() => { if (!bridge) return undefined; const rows = window.AcoraEngineRows.mount(box.current, bridge, { t }); return () => rows.destroy(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bridge) return null;
  return <div data-engine-settings ref={box} />;
}
// 엔진 켜기 칸 (12-02 R9): 설치된 엔진의 options마다 스위치 하나 (지금 = Claude 'Claude in Chrome'). 값 = 앱 AI 설정 engineOpts (PUT /api/settings/ai)
//   바꾸면 쉬는 대화 세션은 새로 뜸 (다음 말부터 엔진 인자, 서버 optsKey). 엔진에 없는 기능은 줄 없음
const OPT_TIP = { chrome: t('settings.tip.chrome') };
function EngineOptRows({ c }) {
  const { engines, ai } = useEngines();
  const [err, setErr] = useState('');
  const list = (engines || []).filter((e) => e.installed).flatMap((e) => (e.options || []).map((o) => ({ e, o })));
  if (!list.length) return null;
  const save = (id, key, v) => { setErr(''); api('PUT', '/api/settings/ai', { as: c.ME, engineOpts: { [id]: { [key]: v } } }).then(setAiLocal).catch((x) => setErr(ERR_LINE(x))); };
  return <>
    {list.map(({ e, o }) => (
      <div key={`${e.id}-${o.key}`} className="st-row" data-set-row={`opt-${e.id}-${o.key}`}>
        <div className="st-k" title={OPT_TIP[o.key] || e.label}>{o.label}</div>
        <div className="st-v"><Switch on={!!ai?.engineOpts?.[e.id]?.[o.key]} hook={`engine-opt-${e.id}-${o.key}`} onChange={(v) => save(e.id, o.key, v)} /></div>
      </div>
    ))}
    {err && <div className="aw-error st-err" data-engine-opt-err>{err}</div>}
  </>;
}
// 앱 기본 Mode. 사람만 바꿈 (서버 humanOnly). 도는 세션도 바로 바뀜 (서버 applyModes)
function ModeRow({ c }) {
  const [err, setErr] = useState('');
  const pick = (m) => { setErr(''); setPermMode(m, c.ME).then((d) => c.onPerm(d.mode)).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={c.perm} opts={MODE_OPTS} label={t('settings.mode.label')} hook="perm-pick" onPick={pick} />{err && <div className="aw-error st-err" data-perm-err>{err}</div>}</>;
}
// 기본 엔진·모델·깊이 (P4). 공통 AI(제목·요약·Community 도우미)도 이 엔진을 따름 (v3 S5)
function ModelRow({ c }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const save = async (v) => { setErr(''); try { setAiLocal(await api('PUT', '/api/settings/ai', { as: c.ME, ai: v })); } catch (e) { setErr(ERR_LINE(e)); } };
  return <div className="st-col" data-ai-settings="default"><AiPick value={ai?.ai || null} onPick={save} label={t('settings.model.label')} />{err && <div className="aw-error st-err" data-ai-err>{err}</div>}</div>;
}
// 한도 풀렸을 때 (v5 S3): 전체 기본 = state.json limitResume (PUT /api/settings/ai). 대화마다 ⋮에서 덮어씀 (대화 값이 우선)
function LimitRow({ c }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const pick = (v) => { setErr(''); api('PUT', '/api/settings/ai', { as: c.ME, limitResume: v }).then(setAiLocal).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={ai?.limitResume || 'auto'} opts={LIMIT_OPTS} label={t('settings.limit.label')} hook="limit-pick" onPick={pick} />{err && <div className="aw-error st-err" data-limit-err>{err}</div>}</>;
}

// ---------- workflow · 알림 ----------
// workflow 반복 상한 (12-01 F): GET/PUT /api/settings/plan {loopMax 1~100}. 사람만 (다음 반복부터)
function LoopRow({ c }) {
  const [n, setN] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api('GET', '/api/settings/plan').then((d) => setN(String(d.loopMax))).catch(() => {});
    const on = (e) => { const x = e.detail || {}; if (x.type === 'SETTINGS_UPDATED' && x.plan) setN(String(x.plan.loopMax)); };
    window.addEventListener('mmp:sse', on); return () => window.removeEventListener('mmp:sse', on);
  }, []);
  const change = (v) => {
    setN(v); setErr('');
    const k = Number(v); if (!(Number.isInteger(k) && k >= 1 && k <= 100)) return;
    api('PUT', '/api/settings/plan', { as: c.ME, loopMax: k }).catch((e) => setErr(ERR_LINE(e)));
  };
  return <><input type="number" className="aw-num" data-loop-max min={1} max={100} value={n} aria-label={t('settings.loop.label')} onChange={(e) => change(e.target.value)} />{err && <div className="aw-error st-err" data-plan-err>{err}</div>}</>;
}
// OS 알림 (P6): 나를 기다림·실패만. 이 PC에만 (기본 켬)
function NotifyRow() {
  const [on, setOn] = useState(notifyOn);
  return <Switch on={on} hook="notify-toggle" onChange={(v) => { setNotifyOn(v); setOn(v); if (v) askNotifyPermission(); }} />;
}

// ---------- 데이터 · 정보 ----------
// 데이터 폴더 [열기] (v9 R) = 바탕화면 앱 다리만 (백업 줄과 같은 규칙: 브라우저는 단추 없음)
const DataDirRow = ({ c }) => { const open = window.acoraDesktop?.openData; return <><code className="st-path" data-datadir>{c.info ? c.info.dataDir || t('settings.dataDir.unknown') : t('settings.checking')}</code>{open && <button className="aw-btn" data-datadir-open onClick={() => open()}>{t('common.open')}</button>}</>; };
// 앱 데이터 백업 (G7): GET /api/backup {last, count, dir} · POST (사람만) = 지금 백업. 폴더 열기 = 바탕화면 앱 다리만 (브라우저는 버튼 없음)
const fmtTime = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function BackupRow({ c }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const open = window.acoraDesktop?.openBackups;
  const load = () => api('GET', '/api/backup').then(setSt).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const now = () => { setBusy(true); setErr(''); api('POST', '/api/backup', { as: c.ME }).then(load).catch((e) => setErr(t('settings.backup.failed', { v: e.reason || e.message }))).finally(() => setBusy(false)); };
  return (<>
    <span className="st-ext" data-backup-last>{st ? (st.last ? fmtTime(st.last) : t('common.none')) : t('settings.checking')}</span>
    <button className="aw-btn" data-backup-now disabled={busy} onClick={now}>{busy ? t('settings.backup.busy') : t('settings.backup.now')}</button>
    {open && <button className="aw-btn" data-backup-open onClick={() => open()}>{t('settings.backup.openFolder')}</button>}
    {err && <div className="aw-error st-err" data-backup-err>{err}</div>}
  </>);
}
// 버전 = /api/app/info · [새 버전 확인] = GET /api/app/update (server/update.mjs, 새 버전이면 GitHub Releases 주소)
function VersionRow({ c }) {
  const [u, setU] = useState(null); // null | 'busy' | {latest, url}
  const check = () => { setU('busy'); api('GET', '/api/app/update').then(setU).catch(() => setU({})); };
  return (<>
    <span className="st-ext" data-app-version>{c.info?.version || ''}</span>
    {u?.latest ? <a className="aw-btn pri" data-update-get href={u.url} target="_blank" rel="noreferrer">{t('settings.version.getNew', { latest: u.latest })}</a>
      : <button className="aw-btn" data-update-check disabled={u === 'busy'} onClick={check}>{t('settings.version.check')}</button>}
    {u && u !== 'busy' && !u.latest && (u.url ? <span className="st-ext" data-update-none>{t('settings.version.latest')}</span> : <div className="aw-error st-err" data-update-err>{t('settings.version.checkFailed')}</div>)}
  </>);
}
const Ext = (href, text, hook) => function ExtLink() { return <a className="aw-btn" href={href} target="_blank" rel="noreferrer" {...{ [`data-${hook}`]: '' }}>{text}<IconOpen size={13} /></a>; };

// ---------- 계정 ----------
// Community 계정 (workflow 올리기·받기, v9 B6 시안 보드 5): GET /api/wf-community → me {email, nickname}
//   닉네임 [바꾸기] · 이메일(자물쇠, 나만 보임) · 로그아웃. 로그인·닉네임 정하기 = 올리기 창과 같은 CommunityLogin (닉네임 없는 계정 = 닉네임 단계)
function CommunityRow({ c }) {
  const [st, setSt] = useState(null); // {on, me}
  const [login, setLogin] = useState(false); // 로그인 또는 닉네임 바꾸기 중
  const [err, setErr] = useState('');
  const load = useCallback(() => api('GET', `/api/wf-community?as=${encodeURIComponent(c.ME)}`).then((d) => setSt({ on: d.on !== false, me: d.me || null })).catch(() => setSt({ on: false, me: null })), [c.ME]);
  useEffect(() => { load(); }, [load]);
  const logout = () => { setErr(''); api('POST', '/api/wf-community/logout', { as: c.ME }).then(load).catch((e) => setErr(e.reason || e.message)); };
  if (!st) return <span className="st-ext">{t('settings.checking')}</span>;
  if (!st.on) return <span className="st-ext" data-community-off>{t('settings.community.off')}</span>;
  return (<>
    {st.me ? <div className="st-acct">
      {st.me.nickname && !login && <div className="st-acct-r"><span className="aw-agav" aria-hidden="true">{st.me.nickname.slice(0, 1).toUpperCase()}</span><b data-community-nick>{st.me.nickname}</b><button className="aw-btn" data-community-rename onClick={() => setLogin(true)}>{t('common.change')}</button></div>}
      {(!st.me.nickname || login) && <CommunityLogin ME={c.ME} me={st.me} onDone={() => { setLogin(false); load(); }} />}
      <div className="st-acct-r" title={t('settings.community.onlyYou')}><span className="st-ext" data-community-me>{st.me.email}</span><IconLock size={13} /></div>
      <div className="st-acct-r"><button className="aw-btn" data-community-logout onClick={logout}>{t('settings.community.logout')}</button></div>
    </div>
      : !login && <><span className="st-ext">{t('settings.community.loggedOut')}</span><button className="aw-btn" data-community-login onClick={() => setLogin(true)}>{t('settings.community.login')}</button></>}
    {!st.me && login && <div className="st-full"><CommunityLogin ME={c.ME} onDone={() => { setLogin(false); load(); }} /></div>}
    {err && <div className="aw-error st-err">{err}</div>}
  </>);
}

// ---------- 설정 항목 표 (원본 하나) ----------
export const CATS = [['acct', t('settings.cat.account'), IconUser], ['look', t('settings.cat.look'), IconContrast], ['ai', t('settings.cat.ai'), IconSpark], ['wf', 'workflow', IconFlow], ['bell', t('settings.cat.notify'), IconBell], ['data', t('settings.cat.data'), IconFolder], ['info', t('settings.cat.info'), IconInfo]];
const ROWS = [
  { cat: 'acct', id: 'community', label: t('settings.row.communityAccount'), tip: t('settings.row.communityAccountTip'), C: CommunityRow },
  { cat: 'look', grp: t('settings.grp.color'), id: 'theme', label: t('settings.theme.label'), tip: t('settings.row.themeTip'), C: ThemeRow },
  { cat: 'look', grp: t('settings.grp.color'), id: 'accent', label: t('settings.accent.label'), tip: t('settings.row.accentTip'), C: AccentRow },
  { cat: 'look', grp: t('settings.grp.textShape'), id: 'size', label: t('settings.row.textSize'), tip: t('settings.row.textSizeTip'), C: PrefSlider('size') },
  { cat: 'look', grp: t('settings.grp.textShape'), id: 'density', label: t('settings.row.spacing'), tip: t('settings.row.spacingTip'), C: PrefSlider('density') },
  { cat: 'look', grp: t('settings.grp.textShape'), id: 'radius', label: t('settings.row.corners'), C: PrefSlider('radius') },
  { cat: 'look', grp: t('settings.grp.textShape'), id: 'preview', C: Preview },
  { cat: 'look', grp: t('settings.grp.motion'), id: 'motion', label: t('settings.row.motionLevel'), tip: t('settings.row.motionLevelTip'), C: PrefSlider('motion') },
  { cat: 'look', grp: t('settings.grp.replies'), id: 'viz', label: t('settings.row.viz'), tip: t('settings.row.vizTip'), C: VizRow },
  { cat: 'look', grp: t('settings.grp.replies'), id: 'photos', label: t('settings.row.photos'), tip: t('settings.row.photosTip'), C: PhotosRow },
  { cat: 'look', grp: t('settings.lang.label'), id: 'lang', label: t('settings.lang.label'), C: LangRow },
  { cat: 'ai', id: 'engines', C: EngineRows },
  { cat: 'ai', id: 'engine-opts', C: EngineOptRows },
  { cat: 'ai', grp: t('settings.grp.defaults'), id: 'mode', label: t('settings.mode.label'), tip: t('settings.row.modeTip'), C: ModeRow },
  { cat: 'ai', grp: t('settings.grp.defaults'), id: 'model', label: t('settings.row.model'), tip: t('settings.row.modelTip'), C: ModelRow },
  { cat: 'ai', grp: t('settings.grp.defaults'), id: 'limit', label: t('settings.limit.label'), tip: t('settings.row.limitTip'), C: LimitRow },
  { cat: 'wf', id: 'loop', label: t('settings.loop.label'), tip: t('settings.row.loopTip'), C: LoopRow },
  { cat: 'bell', id: 'notify', label: t('settings.row.notify'), tip: t('settings.row.notifyTip'), C: NotifyRow },
  { cat: 'data', id: 'datadir', label: t('settings.row.dataDir'), tip: t('settings.row.dataDirTip'), C: DataDirRow },
  { cat: 'data', grp: t('settings.grp.backup'), id: 'backup', label: t('settings.row.autoBackup'), tip: t('settings.row.autoBackupTip'), C: BackupRow },
  { cat: 'info', id: 'version', label: t('settings.row.version'), C: VersionRow },
  { cat: 'info', id: 'github', label: t('settings.row.repo'), C: Ext(REPO, 'GitHub', 'link-github') },
  { cat: 'info', id: 'issues', label: t('settings.row.issues'), tip: t('settings.row.issuesTip'), C: Ext(`${REPO}/issues`, t('settings.row.issues'), 'link-issues') },
  { cat: 'info', id: 'license', label: t('settings.row.license'), C: () => <span className="st-ext" data-license>AGPL-3.0</span> },
];
let lastCat = 'acct'; // 다시 열면 마지막으로 본 범주

export default function SettingsWindow({ ME, perm, onPerm, start, onClose }) {
  const [cat, setCatRaw] = useState(() => (start && CATS.some((x) => x[0] === start) ? (lastCat = start) : lastCat));
  const setCat = (k) => { lastCat = k; setCatRaw(k); };
  const [theme, setThemeRaw] = useState(loadTheme);
  const [rtheme, setRtheme] = useState(renderedTheme);
  const [prefs, setPrefs] = useState(loadThemePrefs);
  const [info, setInfo] = useState(null);
  useEffect(() => { api('GET', '/api/app/info').then(setInfo).catch(() => setInfo({})); }, []);
  useEffect(() => { const f = () => setRtheme(renderedTheme()); window.addEventListener('acora:theme', f); return () => window.removeEventListener('acora:theme', f); }, []); // 시스템 테마가 바뀌면 대비를 다시 봄
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const c = {
    ME, perm, onPerm, info, theme, rtheme, prefs,
    setTheme: (t) => { setThemeRaw(t); saveTheme(t); },
    setPref: (patch) => setPrefs((p) => saveThemePrefs({ ...p, ...patch })),
  };
  const rows = ROWS.filter((r) => r.cat === cat);
  const [, title] = CATS.find((x) => x[0] === cat);
  return (
    <div className="st-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="st-win" role="dialog" aria-modal="true" aria-label={t('settings.window.label')} data-settings>
        <div className="st-head"><b>{t('settings.window.label')}</b><button className="ib bi-x" data-settings-close title={t('common.closeEsc')} aria-label={t('common.close')} onClick={onClose}><IconX size={16} /></button></div>
        <div className="st-cols">
          <nav className="st-nav" aria-label={t('settings.nav.label')}>
            {CATS.map(([k, l, Ic]) => <React.Fragment key={k}>{k === 'info' && <div className="st-navsep" />}<button className={`st-ni ${cat === k ? 'on' : ''}`} aria-current={cat === k ? 'page' : undefined} data-set-cat={k} onClick={() => setCat(k)}><Ic size={16} />{l}</button></React.Fragment>)}
          </nav>
          <div className="st-pane" data-set-pane={cat}>
            <h2>{title}</h2>
            {rows.map((r, i) => (
              <React.Fragment key={r.id}>
                {r.grp && r.grp !== rows[i - 1]?.grp && <div className="st-grp">{r.grp}</div>}
                {r.label
                  ? <div className="st-row" data-set-row={r.id}><div className="st-k" title={r.tip}>{r.label}</div><div className="st-v"><r.C c={c} row={r} /></div></div>
                  : <div className="st-block" data-set-row={r.id}><r.C c={c} row={r} /></div>}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
