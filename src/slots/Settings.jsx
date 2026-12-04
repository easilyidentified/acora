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

/**
 * 설정 창 (v3 S1, docs/specs/next-build-v3.md 9절): 앱 위에 뜨는 창 · 왼쪽 범주 · 오른쪽 줄마다 '이름 | 값' · 설명은 툴팁만
 *   원본 하나 = 아래 ROWS 표 (범주·묶음·이름·툴팁·값 부품). 범주 목록과 줄은 모두 이 표에서 그림. 저장하는 곳은 부품마다 그대로
 * 선택자: [data-settings] [data-settings-close] [data-set-cat=<범주>] [data-set-row=<줄>] · 값 부품의 옛 선택자 그대로
 *   (data-theme-pick · data-accent · data-accent-custom · data-theme-slider=<size|density|radius|motion> · data-viz-pick · data-viz-photos
 *    data-perm-pick · data-limit-pick · data-ai-settings="default" · data-engine-settings · data-loop-max · data-notify-toggle · data-datadir · data-backup-* · data-app-version · data-update-check)
 */
// 앱 기본 Mode (11-26): 입력칸과 같은 4개(MODE_ITEMS) + 'claude'(엔진 기본 설정 따름. 값 이름은 저장 형식이라 그대로, 글자만 엔진 중립)
export const MODE_OPTS = [['claude', '엔진 기본 설정', '엔진의 기본 모드·허용 목록을 그대로'], ...MODE_ITEMS];
const REPO = `https://github.com/${RELEASES.repo}`;
const ERR_LINE = (e) => `바꾸지 못했어요 (${e.reason || e.message})`;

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
const THEMES = [['dark', '어두움'], ['light', '밝음'], ['system', '시스템']];
function ThemeRow({ c }) {
  return (
    <div className="st-themes" role="radiogroup" aria-label="테마">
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
    <div className="st-dots" role="radiogroup" aria-label="강조색">
      {ACCENTS.map(([k, l, col]) => { const can = accentOk(col, c.rtheme); return (
        <button key={k} role="radio" aria-checked={c.prefs.accent === k} className={`st-dot ${c.prefs.accent === k ? 'on' : ''}`} data-accent={k} disabled={!can} title={can ? l : `${l} · 이 바탕에서 잘 안 보여 고를 수 없음`}
          style={col ? { '--sw': col } : undefined} onClick={() => c.setPref({ accent: k })} />); })}
    </div>
    <div className="st-colorpick">
      <button ref={btn} className={`st-cpb ${custom ? 'on' : ''}`} data-accent-custom title="원하는 색" aria-haspopup="dialog" aria-expanded={!!pop} style={cur ? { '--sw': cur } : undefined}
        onClick={() => setPop(pop ? null : btn.current.getBoundingClientRect())} />
      <span className="st-hex" data-accent-hex>{cur ? cur.toUpperCase() : ''}</span>
    </div>
    {pop && <ColorPop at={pop} start={cur || ACCENTS[0][2]} recent={c.prefs.recent} onPick={(hex) => c.setPref({ accent: hex })}
      onClose={(hex) => { setPop(null); if (hex) c.setPref({ recent: [hex, ...c.prefs.recent.filter((x) => x !== hex)].slice(0, 8) }); }} />}
    {!ok && <div className="aw-error st-err" data-accent-err>이 바탕에서 잘 안 보여 적용하지 않았어요</div>}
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
    <div className="st-cp" ref={box} role="dialog" aria-label="색 고르기" data-color-pop style={{ left: Math.max(8, at.right - 252), top: at.bottom + 10, '--h': H, '--pick': col }}>
      <div className="st-sv" data-cp-sv onPointerDown={drag((x, y) => put([H, x, 1 - y]))}><span className="st-knob" style={{ left: `${S * 100}%`, top: `${(1 - V) * 100}%` }} /></div>
      <div className="st-hue" data-cp-hue onPointerDown={drag((x) => put([x * 360, S, V]))}><span className="st-knob" style={{ left: `${(H / 360) * 100}%` }} /></div>
      <div className="st-cprow">
        <span className="st-big" />
        <input className="st-hexin" data-cp-hex maxLength={7} aria-label="색 코드" value={txt} onChange={(e) => { const t = e.target.value.trim(); setTxt(t); const v = t.startsWith('#') ? t : '#' + t; if (/^#[0-9a-f]{6}$/i.test(v)) put(hex2hsv(v.toLowerCase()), true); }} />
        {window.EyeDropper && <button className="ib bi-x" title="화면에서 색 따오기" aria-label="화면에서 색 따오기" onClick={eye}><IconPipette size={16} /></button>}
      </div>
      {recent.length > 0 && <div className="st-recent">{recent.map((x) => <button key={x} title={x.toUpperCase()} style={{ '--sw': x }} data-cp-recent={x} onClick={() => put(hex2hsv(x))} />)}</div>}
    </div>, document.body);
}
// 미리보기: 지금 토큰(글자 크기·간격·모서리·강조색)을 그대로 씀
const Preview = () => <div className="st-prev" data-theme-preview>미리보기 · 세 회사를 <b>동시에</b> 조사하고 있어요. 끝나면 비교 표를 아티팩트로 정리할게요.</div>;

// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 사람만 (화면 비밀값 머리). 다음 말부터 적용
function useUiSave(ME) {
  const [err, setErr] = useState('');
  const save = async (patch) => { setErr(''); try { setUiPrefsLocal(await api('PUT', '/api/settings/ui', { as: ME, ...patch })); } catch (e) { setErr(ERR_LINE(e)); } };
  return [save, err];
}
const VIZ = [['off', '끔', '글과 표만'], ['normal', '보통', '글보다 그림이 빠를 때만 사진·카드·비교'], ['more', '많이', '비교·숫자·사진이 있으면 적극적으로 · 답이 길어져 사용량이 늘어남']];
function VizRow({ c }) {
  const p = useUiPrefs(), [save, err] = useUiSave(c.ME);
  return <><Seg value={p.viz} opts={VIZ} label="시각화 정도" hook="viz-pick" onPick={(k) => save({ viz: k })} />{err && <div className="aw-error st-err" data-viz-err>{err}</div>}</>;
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
  useEffect(() => { if (!bridge) return undefined; const rows = window.AcoraEngineRows.mount(box.current, bridge); return () => rows.destroy(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bridge) return null;
  return <div data-engine-settings ref={box} />;
}
// 엔진 켜기 칸 (12-02 R9): 설치된 엔진의 options마다 스위치 하나 (지금 = Claude 'Claude in Chrome'). 값 = 앱 AI 설정 engineOpts (PUT /api/settings/ai)
//   바꾸면 쉬는 대화 세션은 새로 뜸 (다음 말부터 엔진 인자, 서버 optsKey). 엔진에 없는 기능은 줄 없음
const OPT_TIP = { chrome: 'AI가 Chrome 확장 프로그램으로 브라우저를 다룸 · 다음 말부터' };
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
  return <><Seg value={c.perm} opts={MODE_OPTS} label="기본 Mode" hook="perm-pick" onPick={pick} />{err && <div className="aw-error st-err" data-perm-err>{err}</div>}</>;
}
// 기본 엔진·모델·깊이 (P4). 공통 AI(제목·요약·Workflows 도우미)도 이 엔진을 따름 (v3 S5)
function ModelRow({ c }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const save = async (v) => { setErr(''); try { setAiLocal(await api('PUT', '/api/settings/ai', { as: c.ME, ai: v })); } catch (e) { setErr(ERR_LINE(e)); } };
  return <div className="st-col" data-ai-settings="default"><AiPick value={ai?.ai || null} onPick={save} label="기본 엔진·모델" />{err && <div className="aw-error st-err" data-ai-err>{err}</div>}</div>;
}
// 한도 풀렸을 때 (v5 S3): 전체 기본 = state.json limitResume (PUT /api/settings/ai). 대화마다 ⋮에서 덮어씀 (대화 값이 우선)
function LimitRow({ c }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const pick = (v) => { setErr(''); api('PUT', '/api/settings/ai', { as: c.ME, limitResume: v }).then(setAiLocal).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={ai?.limitResume || 'auto'} opts={LIMIT_OPTS} label="한도 제한이 풀렸을 때" hook="limit-pick" onPick={pick} />{err && <div className="aw-error st-err" data-limit-err>{err}</div>}</>;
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
  return <><input type="number" className="aw-num" data-loop-max min={1} max={100} value={n} aria-label="반복 상한" onChange={(e) => change(e.target.value)} />{err && <div className="aw-error st-err" data-plan-err>{err}</div>}</>;
}
// OS 알림 (P6): 나를 기다림·실패만. 이 PC에만 (기본 켬)
function NotifyRow() {
  const [on, setOn] = useState(notifyOn);
  return <Switch on={on} hook="notify-toggle" onChange={(v) => { setNotifyOn(v); setOn(v); if (v) askNotifyPermission(); }} />;
}

// ---------- 데이터 · 정보 ----------
// 데이터 폴더 [열기] (v9 R) = 바탕화면 앱 다리만 (백업 줄과 같은 규칙: 브라우저는 단추 없음)
const DataDirRow = ({ c }) => { const open = window.acoraDesktop?.openData; return <><code className="st-path" data-datadir>{c.info ? c.info.dataDir || '알 수 없음' : '확인 중…'}</code>{open && <button className="aw-btn" data-datadir-open onClick={() => open()}>열기</button>}</>; };
// 앱 데이터 백업 (G7): GET /api/backup {last, count, dir} · POST (사람만) = 지금 백업. 폴더 열기 = 바탕화면 앱 다리만 (브라우저는 버튼 없음)
const fmtTime = (t) => { const d = new Date(t), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function BackupRow({ c }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const open = window.acoraDesktop?.openBackups;
  const load = () => api('GET', '/api/backup').then(setSt).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const now = () => { setBusy(true); setErr(''); api('POST', '/api/backup', { as: c.ME }).then(load).catch((e) => setErr(`백업하지 못했어요 (${e.reason || e.message})`)).finally(() => setBusy(false)); };
  return (<>
    <span className="st-ext" data-backup-last>{st ? (st.last ? fmtTime(st.last) : '없음') : '확인 중…'}</span>
    <button className="aw-btn" data-backup-now disabled={busy} onClick={now}>{busy ? '백업 중…' : '지금 백업'}</button>
    {open && <button className="aw-btn" data-backup-open onClick={() => open()}>폴더 열기</button>}
    {err && <div className="aw-error st-err" data-backup-err>{err}</div>}
  </>);
}
// 버전 = /api/app/info · [새 버전 확인] = GET /api/app/update (server/update.mjs, 새 버전이면 GitHub Releases 주소)
function VersionRow({ c }) {
  const [u, setU] = useState(null); // null | 'busy' | {latest, url}
  const check = () => { setU('busy'); api('GET', '/api/app/update').then(setU).catch(() => setU({})); };
  return (<>
    <span className="st-ext" data-app-version>{c.info?.version || ''}</span>
    {u?.latest ? <a className="aw-btn pri" data-update-get href={u.url} target="_blank" rel="noreferrer">새 버전 {u.latest} 받기</a>
      : <button className="aw-btn" data-update-check disabled={u === 'busy'} onClick={check}>새 버전 확인</button>}
    {u && u !== 'busy' && !u.latest && (u.url ? <span className="st-ext" data-update-none>최신 버전</span> : <div className="aw-error st-err" data-update-err>확인하지 못했어요</div>)}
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
  if (!st) return <span className="st-ext">확인 중…</span>;
  if (!st.on) return <span className="st-ext" data-community-off>열리지 않음</span>;
  return (<>
    {st.me ? <div className="st-acct">
      {st.me.nickname && !login && <div className="st-acct-r"><span className="aw-agav" aria-hidden="true">{st.me.nickname.slice(0, 1).toUpperCase()}</span><b data-community-nick>{st.me.nickname}</b><button className="aw-btn" data-community-rename onClick={() => setLogin(true)}>바꾸기</button></div>}
      {(!st.me.nickname || login) && <CommunityLogin ME={c.ME} me={st.me} onDone={() => { setLogin(false); load(); }} />}
      <div className="st-acct-r" title="나만 보임"><span className="st-ext" data-community-me>{st.me.email}</span><IconLock size={13} /></div>
      <div className="st-acct-r"><button className="aw-btn" data-community-logout onClick={logout}>로그아웃</button></div>
    </div>
      : !login && <><span className="st-ext">로그인 안 됨</span><button className="aw-btn" data-community-login onClick={() => setLogin(true)}>로그인</button></>}
    {!st.me && login && <div className="st-full"><CommunityLogin ME={c.ME} onDone={() => { setLogin(false); load(); }} /></div>}
    {err && <div className="aw-error st-err">{err}</div>}
  </>);
}

// ---------- 설정 항목 표 (원본 하나) ----------
export const CATS = [['acct', '계정', IconUser], ['look', '화면', IconContrast], ['ai', 'AI 엔진', IconSpark], ['wf', 'workflow', IconFlow], ['bell', '알림', IconBell], ['data', '데이터', IconFolder], ['info', '정보', IconInfo]];
const ROWS = [
  { cat: 'acct', id: 'community', label: 'Community 계정', tip: 'workflow를 올리고 받을 때만', C: CommunityRow },
  { cat: 'look', grp: '색', id: 'theme', label: '테마', tip: '시스템 = OS 설정을 따라 바뀜', C: ThemeRow },
  { cat: 'look', grp: '색', id: 'accent', label: '강조색', tip: '대표색 또는 원하는 색 · 바탕에서 잘 안 보이는 색은 적용 안 됨', C: AccentRow },
  { cat: 'look', grp: '글·모양', id: 'size', label: '글자 크기', tip: '대화 글·부품', C: PrefSlider('size') },
  { cat: 'look', grp: '글·모양', id: 'density', label: '간격', tip: '대화 글·부품 사이', C: PrefSlider('density') },
  { cat: 'look', grp: '글·모양', id: 'radius', label: '모서리', C: PrefSlider('radius') },
  { cat: 'look', grp: '글·모양', id: 'preview', C: Preview },
  { cat: 'look', grp: '움직임', id: 'motion', label: '움직임 정도', tip: '0 = 끔 · 1 = 기본 · OS 움직임 줄이기를 따름', C: PrefSlider('motion') },
  { cat: 'look', grp: '답', id: 'viz', label: '시각화', tip: 'AI 답에 표·카드·그림을 쓰는 정도 · 다음 말부터', C: VizRow },
  { cat: 'look', grp: '답', id: 'photos', label: '사진 받기', tip: '끄면 사진을 받거나 보여 주지 않음', C: PhotosRow },
  { cat: 'ai', id: 'engines', C: EngineRows },
  { cat: 'ai', id: 'engine-opts', C: EngineOptRows },
  { cat: 'ai', grp: '기본값', id: 'mode', label: '기본 Mode', tip: 'agent·대화에서 따로 고르지 않았을 때', C: ModeRow },
  { cat: 'ai', grp: '기본값', id: 'model', label: '기본 모델', tip: 'agent·대화에서 따로 고르지 않았을 때 · 제목·요약·Workflows 도우미도 이 엔진', C: ModelRow },
  { cat: 'ai', grp: '기본값', id: 'limit', label: '한도 제한이 풀렸을 때', tip: '사용량 한도에 걸려 멈춘 일을 한도가 풀리면 어떻게 할지 · 대화마다 ⋮에서 바꿀 수 있음', C: LimitRow },
  { cat: 'wf', id: 'loop', label: '반복 상한', tip: '같은 단계로 되돌아가는 반복이 이 횟수를 넘으면 멈춤', C: LoopRow },
  { cat: 'bell', id: 'notify', label: 'OS 알림', tip: '창을 안 보고 있을 때 확인이 필요하거나 실패하면 알림 · 끝난 대화는 초록 점만', C: NotifyRow },
  { cat: 'data', id: 'datadir', label: '데이터 폴더', tip: '대화·agent·Automation이 저장되는 곳 · 바꾸려면 환경변수 ACORA_DATA_DIR', C: DataDirRow },
  { cat: 'data', grp: '백업', id: 'backup', label: '자동 백업', tip: '하루 한 번 자동 · 최근 7개 · 복원 = 앱을 끄고 이 폴더의 data·home을 제자리에 복사', C: BackupRow },
  { cat: 'info', id: 'version', label: '버전', C: VersionRow },
  { cat: 'info', id: 'github', label: '공개 저장소', C: Ext(REPO, 'GitHub', 'link-github') },
  { cat: 'info', id: 'issues', label: '문제 보고', tip: 'GitHub Issues에 글 남기기', C: Ext(`${REPO}/issues`, '문제 보고', 'link-issues') },
  { cat: 'info', id: 'license', label: '라이선스', C: () => <span className="st-ext" data-license>AGPL-3.0</span> },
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
      <div className="st-win" role="dialog" aria-modal="true" aria-label="설정" data-settings>
        <div className="st-head"><b>설정</b><button className="ib bi-x" data-settings-close title="닫기 (Esc)" aria-label="닫기" onClick={onClose}><IconX size={16} /></button></div>
        <div className="st-cols">
          <nav className="st-nav" aria-label="설정 범주">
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
