import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import '../../desktop/engine-rows.css';
import '../../desktop/engine-rows.js'; // 엔진 줄 부품 (첫 실행 창과 원본 하나, window.AcoraEngineRows)
import { api } from './awUtil.js';
import { ICB, BTN, BTN_PRI } from './pageStyle.js';
import AiPick from './AiPick.jsx';
import { useEngines, setAiLocal, LIMIT_OPTS } from './engines.js';
import { useUiPrefs, setUiPrefsLocal } from '../genui/prefs.js';
import { ACCENTS, RANGES, accentColor, accentOk, loadThemePrefs, saveThemePrefs, loadTheme, saveTheme, renderedTheme } from '../themePrefs.js';
import { MODE_ITEMS } from './Composer.jsx';
import { setPermMode } from './ApprovalCard.jsx';
import { notifyOn, setNotifyOn, askNotifyPermission } from '../status.jsx';
import { CommunityLogin } from '../apps/WfUpload.jsx';
import { badName } from '../../shared/names.mjs';
import { RELEASES } from '../../shared/community-config.mjs';
import { useAppUpdate, checkUpdate, installUpdate, RELEASE_URL } from '../update.js';
import { IconX, IconUser, IconContrast, IconSpark, IconFlow, IconBell, IconFolder, IconInfo, IconOpen, IconPipette, IconLock } from './icons.jsx';
import { Pencil } from 'lucide-react';
import { cn } from 'cn';
import { Tip } from '@/components/Tip';
import { t, getLang } from '../../shared/i18n/index.mjs';

/**
 * 설정 창 (v3 S1, docs/specs/next-build-v3.md 9절): 앱 위에 뜨는 창 · 왼쪽 범주 · 오른쪽 줄마다 '이름 | 값' · 설명은 툴팁만
 *   원본 하나 = 아래 ROWS 표 (범주·묶음·이름·툴팁·값 부품). 범주 목록과 줄은 모두 이 표에서 그림. 저장하는 곳은 부품마다 그대로
 * 선택자: [data-settings] [data-settings-close] [data-set-cat=<범주>] [data-set-row=<줄>] · 값 부품의 옛 선택자 그대로
 *   (data-theme-pick · data-accent · data-accent-custom · data-theme-slider=<size|density|radius|motion> · data-viz-pick · data-viz-photos
 *    data-perm-pick · data-limit-pick · data-ai-settings="default" · data-engine-settings · data-loop-max · data-notify-toggle · data-datadir · data-app-version · data-update-check)
 */
// 앱 기본 Mode (11-26): 입력칸과 같은 4개(MODE_ITEMS) + 'claude'(엔진 기본 설정 따름. 값 이름은 저장 형식이라 그대로, 글자만 엔진 중립)
export const MODE_OPTS = [['claude', t('settings.mode.engineDefault'), t('settings.mode.engineDefaultTip')], ...MODE_ITEMS];
const REPO = `https://github.com/${RELEASES.repo}`;
const ROW = 'flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2.5'; // 줄 = '이름 | 값' (시안 Line)
const KEY = 'min-w-0 flex-1 cursor-default text-[14.5px] font-medium text-ink';
const VAL = 'flex flex-wrap items-center justify-end gap-2.5 text-[13.5px]';
const ERR = 'text-[12.5px] text-err basis-full text-right';
const EXT = 'text-[13.5px] text-sub tabular-nums';
const ERR_LINE = (e) => t('settings.err.changeFailed', { v: e.reason || e.message });

// ---------- 공통 부품 ----------
// 고르기: 홈 안에서 손잡이가 미끄러짐 (설정의 모든 고르기 공통, 테마만 그림 카드). opts = [[값, 글, 툴팁?]] · hook = data-<hook>=<값>
function Seg({ value, opts, onPick, label, hook }) {
  const box = useRef(null), [th, setTh] = useState(null);
  const place = useCallback(() => { const b = box.current?.querySelector('button[aria-checked="true"]'); setTh(b ? { left: b.offsetLeft, width: b.offsetWidth } : null); }, []);
  useLayoutEffect(place, [value, place]);
  useEffect(() => { const ro = new ResizeObserver(place); ro.observe(box.current); return () => ro.disconnect(); }, [place]);
  return (
    <div data-k="st-seg" className="relative inline-flex rounded-full bg-hover p-[3px]" role="radiogroup" aria-label={label} ref={box}>
      {th && <span data-k="st-thumb" className="absolute top-[3px] bottom-[3px] rounded-full bg-box shadow-soft transition-[left,width] snap" style={th} />}
      {opts.map(([k, l, tip]) => <Tip key={k} label={tip}><button type="button" role="radio" aria-checked={value === k} data-k={value === k ? 'on' : ''} className="relative z-[1] h-7 rounded-full px-3.5 text-[13px] whitespace-nowrap text-sub transition-colors snap outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring aria-checked:font-medium aria-checked:text-ink" {...{ [`data-${hook}`]: k }} onClick={() => value !== k && onPick(k)}>{l}</button></Tip>)}
    </div>
  );
}
// 켜기·끄기 (속은 checkbox: 누르기·checked 그대로)
const Switch = ({ on, onChange, disabled, hook }) => (
  <label className="relative inline-flex cursor-pointer has-disabled:cursor-default"><input type="checkbox" role="switch" className="peer absolute inset-0 z-[1] m-0 cursor-[inherit] opacity-0" checked={on} disabled={disabled} {...{ [`data-${hook}`]: '' }} onChange={(e) => onChange(e.target.checked)} />
    <span className="relative h-5 w-9 rounded-full bg-off transition-colors snap peer-checked:bg-primary peer-disabled:opacity-40 peer-focus-visible:ring-2 peer-focus-visible:ring-ring after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-box after:shadow-soft after:transition-[left] after:duration-(--d-snap) after:ease-(--ease-snap) peer-checked:after:left-[18px]" /></label>
);
// 연속 값: 얇은 막대(채운 만큼 강조색) + 둥근 손잡이 + 값 글
function Slider({ value, min, max, step, fmt, onChange, data, label }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-3">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ '--p': `${p}%` }} {...data} onChange={(e) => onChange(+e.target.value)}
        className="h-1 w-[200px] cursor-pointer appearance-none rounded-full bg-[linear-gradient(var(--a-text),var(--a-text))_0/var(--p,50%)_100%_no-repeat,var(--a-off)] outline-none [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-box [&::-webkit-slider-thumb]:shadow-[0_0_0_1.5px_var(--a-text),0_1px_3px_rgba(0,0,0,.25)] focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-ring" />
      <span className="w-12 text-right text-[12.5px] text-faint tabular-nums">{fmt(value)}</span>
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
// 테마 미리보기 색 = src/tokens.css 각 테마의 frame·box·faint·off
const PV = { dark: '[--pv-side:#171719] [--pv-bg:#212124] [--pv-l1:#67676e] [--pv-l2:#36363b]', cream: '[--pv-side:#f2efe9] [--pv-bg:#fffdf9] [--pv-l1:#b2aca1] [--pv-l2:#e2ddd3]', gray: '[--pv-side:#eef0f3] [--pv-bg:#ffffff] [--pv-l1:#a9adb5] [--pv-l2:#dfe2e7]', system: 'bg-[linear-gradient(135deg,#212124_50%,#fffdf9_50%)]' };
const THEMES = [['cream', t('settings.theme.cream')], ['gray', t('settings.theme.gray')], ['dark', t('settings.theme.dark')], ['system', t('settings.theme.system')]];
function ThemeRow({ c }) {
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('settings.theme.label')}>
      {THEMES.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={c.theme === k} data-k={`${c.theme === k ? 'on' : ''}`} className="flex flex-col items-center gap-2 rounded-2xl bg-tint p-2.5 text-[13px] font-medium text-sub transition-colors snap outline-none hover:bg-hover hover:text-ink focus-visible:ring-2 focus-visible:ring-ring aria-checked:text-ink aria-checked:shadow-[inset_0_0_0_1.5px_var(--a-text)]" data-theme-pick={k} onClick={() => c.setTheme(k)}>
          <span data-k={`${k}`} className={cn('flex h-12 w-full overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_var(--a-line)]', PV[k])}>{k !== 'system' && <><i className="w-1/4 bg-(--pv-side)" /><span className="flex flex-1 flex-col gap-1 bg-(--pv-bg) px-2 py-2"><b className="h-1 w-4/5 rounded-full bg-(--pv-l1)" /><b className="h-1 w-1/2 rounded-full bg-(--pv-l2)" /><b className="h-1 w-2/3 rounded-full bg-(--pv-l2)" /></span></>}</span>{l}
        </button>
      ))}
    </div>
  );
}
const DOT = 'size-5 cursor-pointer rounded-full bg-(--sw,var(--a-text)) outline-none focus-visible:ring-2 focus-visible:ring-ring aria-checked:shadow-[0_0_0_2px_var(--a-box),0_0_0_4px_var(--a-text)] disabled:cursor-not-allowed disabled:opacity-25';
function AccentRow({ c }) {
  const [pop, setPop] = useState(null); // 원하는 색 상자를 띄운 자리 (버튼 위치)
  const btn = useRef(null);
  const cur = accentColor(c.prefs.accent), ok = accentOk(cur, c.rtheme);
  const custom = /^#/.test(c.prefs.accent);
  return (<>
    <div className="flex gap-2" role="radiogroup" aria-label={t('settings.accent.label')}>
      {ACCENTS.map(([k, l, col]) => { const can = accentOk(col, c.rtheme); return (
        <Tip key={k} label={can ? l : t('settings.accent.lowContrastTitle', { l })}><span className="inline-flex"><button type="button" role="radio" aria-checked={c.prefs.accent === k} data-k={`${c.prefs.accent === k ? 'on' : ''}`} className={DOT} data-accent={k} disabled={!can} aria-label={l}
          style={col ? { '--sw': col } : undefined} onClick={() => c.setPref({ accent: k })} /></span></Tip>); })}
    </div>
    <div className="flex items-center gap-2 pl-2.5">
      <Tip label={t('settings.accent.custom')}><button type="button" ref={btn} data-k={`${custom ? 'on' : ''}`} aria-pressed={custom} className="relative size-6 cursor-pointer rounded-full bg-[conic-gradient(#f43f5e,#f59e0b,#84cc16,#22d3ee,#6366f1,#d946ef,#f43f5e)] outline-none after:absolute after:inset-1 after:rounded-full after:bg-(--sw,var(--a-text)) after:shadow-[0_0_0_2px_var(--a-box)] focus-visible:ring-2 focus-visible:ring-ring aria-pressed:shadow-[0_0_0_2px_var(--a-box),0_0_0_4px_var(--a-text)]" data-accent-custom aria-label={t('settings.accent.custom')} aria-haspopup="dialog" aria-expanded={!!pop} style={cur ? { '--sw': cur } : undefined}
        onClick={() => setPop(pop ? null : btn.current.getBoundingClientRect())} /></Tip>
      <span className="w-[62px] font-mono text-[12px] text-faint" data-accent-hex>{cur ? cur.toUpperCase() : ''}</span>
    </div>
    {pop && <ColorPop at={pop} start={cur || ACCENTS[0][2]} recent={c.prefs.recent} onPick={(hex) => c.setPref({ accent: hex })}
      onClose={(hex) => { setPop(null); if (hex) c.setPref({ recent: [hex, ...c.prefs.recent.filter((x) => x !== hex)].slice(0, 8) }); }} />}
    {!ok && <div className={ERR} data-accent-err>{t('settings.accent.rejected')}</div>}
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
    <div className="fixed z-[95] w-[252px] rounded-2xl bg-raise p-3 shadow-pop" ref={box} role="dialog" aria-label={t('settings.colorPicker.label')} data-color-pop style={{ left: Math.max(8, at.right - 252), top: at.bottom + 10, '--h': H, '--pick': col }}>
      <div className="relative h-[150px] cursor-crosshair touch-none rounded-xl bg-[linear-gradient(to_top,#000,transparent),linear-gradient(to_right,#fff,hsl(var(--h),100%,50%))]" data-cp-sv onPointerDown={drag((x, y) => put([H, x, 1 - y]))}><span className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.35),0_2px_8px_rgba(0,0,0,.45)] bg-(--pick)" style={{ left: `${S * 100}%`, top: `${(1 - V) * 100}%` }} /></div>
      <div className="relative mx-1.5 my-3.5 h-2.5 cursor-pointer touch-none rounded-full bg-[linear-gradient(to_right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)]" data-cp-hue onPointerDown={drag((x) => put([x * 360, S, V]))}><span className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.35),0_2px_8px_rgba(0,0,0,.45)] top-1/2 bg-[hsl(var(--h),100%,50%)]" style={{ left: `${(H / 360) * 100}%` }} /></div>
      <div className="flex items-center gap-2">
        <span className="size-[30px] shrink-0 rounded-lg bg-(--pick) shadow-[inset_0_0_0_1px_var(--a-line)]" />
        <input className="h-[30px] min-w-0 flex-1 rounded-lg bg-tint px-2.5 font-mono text-[12px] text-ink uppercase outline-none focus:shadow-[inset_0_0_0_1.5px_var(--pick)]" data-cp-hex maxLength={7} aria-label={t('settings.colorPicker.hex')} value={txt} onChange={(e) => { const t = e.target.value.trim(); setTxt(t); const v = t.startsWith('#') ? t : '#' + t; if (/^#[0-9a-f]{6}$/i.test(v)) put(hex2hsv(v.toLowerCase()), true); }} />
        {window.EyeDropper && <Tip label={t('settings.colorPicker.eyedropper')}><button type="button" data-k="ib" className={ICB} aria-label={t('settings.colorPicker.eyedropper')} onClick={eye}><IconPipette size={16} /></button></Tip>}
      </div>
      {recent.length > 0 && <div className="mt-2.5 flex gap-1.5 pt-2.5">{recent.map((x) => <Tip key={x} label={x.toUpperCase()}><button type="button" className="size-[18px] cursor-pointer rounded-full bg-(--sw) shadow-[inset_0_0_0_1px_var(--a-line)]" aria-label={x.toUpperCase()} style={{ '--sw': x }} data-cp-recent={x} onClick={() => put(hex2hsv(x))} /></Tip>)}</div>}
    </div>, document.body);
}
// 미리보기: 지금 토큰(글자 크기·간격·모서리·강조색)을 그대로 씀
const Preview = () => <div className="mt-1 bg-tint px-(--gu-gap,12px) py-[calc(var(--gu-gap,12px)*.85)] text-[calc(14px*var(--msg-scale,1))] leading-[1.6] text-sub [border-radius:var(--r-md)] [&_b]:font-medium [&_b]:text-(--a-accent)" data-theme-preview>{t('settings.preview.lead')}<b>{t('settings.preview.simultaneously')}</b>{t('settings.preview.tail')}</div>;

// 생성형 UI 설정 (docs/specs/generative-ui-v0.md 10절): 사람만 (화면 비밀값 머리). 다음 말부터 적용
function useUiSave(ME) {
  const [err, setErr] = useState('');
  const save = async (patch) => { setErr(''); try { setUiPrefsLocal(await api('PUT', '/api/settings/ui', { as: ME, ...patch })); } catch (e) { setErr(ERR_LINE(e)); } };
  return [save, err];
}
const VIZ = [['off', t('settings.viz.off'), t('settings.viz.offTip')], ['normal', t('settings.viz.normal'), t('settings.viz.normalTip')], ['more', t('settings.viz.more'), t('settings.viz.moreTip')]];
function VizRow({ c }) {
  const p = useUiPrefs(), [save, err] = useUiSave(c.ME);
  return <><Seg value={p.viz} opts={VIZ} label={t('settings.viz.pickLabel')} hook="viz-pick" onPick={(k) => save({ viz: k })} />{err && <div className={ERR} data-viz-err>{err}</div>}</>;
}
// 화면 언어 (v15 4-3): 원본 = 서버 settings.json lang. 바꾸면 서버가 SSE로 알리고 창을 다시 그림 (src/boot.js) · 언어 이름은 그 언어 글자 그대로
const LANGS = [['ko', '한국어'], ['en', 'English']];
function LangRow({ c }) {
  const [err, setErr] = useState('');
  const pick = (lang) => { setErr(''); api('PUT', '/api/settings/lang', { as: c.ME, lang }).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={getLang()} opts={LANGS} label={t('settings.lang.label')} hook="lang-pick" onPick={pick} />{err && <div className={ERR} data-lang-err>{err}</div>}</>;
}
function PhotosRow({ c }) {
  const p = useUiPrefs(), [save, err] = useUiSave(c.ME);
  return <><Switch on={p.photos} disabled={p.viz === 'off'} hook="viz-photos" onChange={(v) => save({ photos: v })} />{err && <div className={ERR}>{err}</div>}</>;
}

// ---------- AI 엔진 ----------
// 엔진 줄 = 첫 실행 창과 같은 부품 (desktop/engine-rows.js). 다리 = 바탕화면 앱 preload의 acoraDesktop.engines (없으면 = 브라우저, 줄 없음)
// v19 B1: 기본 엔진·모델 줄을 여기로 합침. 줄 순서 = 엔진 순서 (서버 aiOrder, 맨 위 = 기본) · 끌기 또는 줄 메뉴 [위로]·[아래로] → PUT /api/settings/ai {aiOrder}
//   설치된 줄마다 그 엔진의 기본 모델·생각 깊이 (AiPick, 줄이 준 칸에 그림). 공통 AI(제목·요약·Community 도우미)도 이 순서를 따름
function EngineRows({ c }) {
  const box = useRef(null), rows = useRef(null);
  const bridge = window.acoraDesktop?.engines;
  const { ai } = useEngines();
  const [slots, setSlots] = useState([]), [err, setErr] = useState('');
  const order = ai?.aiOrder || [], cur = useRef(order); cur.current = order;
  const put = (aiOrder) => { setErr(''); api('PUT', '/api/settings/ai', { as: c.ME, aiOrder }).then(setAiLocal).catch((e) => { setErr(ERR_LINE(e)); rows.current?.setOrder(cur.current.map((x) => x.engine)); }); }; // 저장 실패 = 줄 순서를 서버 순서로 되돌림 + 한 줄 오류
  useEffect(() => {
    if (!bridge) return undefined;
    const r = rows.current = window.AcoraEngineRows.mount(box.current, bridge, { t, sort: { onRows: setSlots, onOrder: (ids) => put(ids.map((id) => cur.current.find((x) => x.engine === id) || { engine: id })) } });
    return () => { rows.current = null; r.destroy(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = order.map((x) => x.engine).join();
  useEffect(() => { if (ids) rows.current?.setOrder(ids.split(',')); }, [ids]);
  if (!bridge) return null;
  return <>
    <div data-engine-settings ref={box} />
    {slots.map(({ id, el }) => createPortal(<AiPick engine={id} value={order.find((x) => x.engine === id) || null} onPick={(v) => put(order.map((x) => (x.engine === id ? v : x)))} label={t('settings.model.label')} />, el, id))}
    {err && <div className={ERR} data-ai-err>{err}</div>}
  </>;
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
      <div key={`${e.id}-${o.key}`} data-k="st-row" className={ROW} data-set-row={`opt-${e.id}-${o.key}`}>
        <div data-k="st-k" className={KEY} title={OPT_TIP[o.key] || e.label}>{o.label}</div>
        <div data-k="st-v" className={VAL}><Switch on={!!ai?.engineOpts?.[e.id]?.[o.key]} hook={`engine-opt-${e.id}-${o.key}`} onChange={(v) => save(e.id, o.key, v)} /></div>
      </div>
    ))}
    {err && <div className={ERR} data-engine-opt-err>{err}</div>}
  </>;
}
// 앱 기본 Mode. 사람만 바꿈 (서버 humanOnly). 도는 세션도 바로 바뀜 (서버 applyModes)
function ModeRow({ c }) {
  const [err, setErr] = useState('');
  const pick = (m) => { setErr(''); setPermMode(m, c.ME).then((d) => c.onPerm(d.mode)).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={c.perm} opts={MODE_OPTS} label={t('settings.mode.label')} hook="perm-pick" onPick={pick} />{err && <div className={ERR} data-perm-err>{err}</div>}</>;
}
// 한도 풀렸을 때 (v5 S3): 전체 기본 = state.json limitResume (PUT /api/settings/ai). 대화마다 ⋮에서 덮어씀 (대화 값이 우선)
function LimitRow({ c }) {
  const { ai } = useEngines();
  const [err, setErr] = useState('');
  const pick = (v) => { setErr(''); api('PUT', '/api/settings/ai', { as: c.ME, limitResume: v }).then(setAiLocal).catch((e) => setErr(ERR_LINE(e))); };
  return <><Seg value={ai?.limitResume || 'auto'} opts={LIMIT_OPTS} label={t('settings.limit.label')} hook="limit-pick" onPick={pick} />{err && <div className={ERR} data-limit-err>{err}</div>}</>;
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
  return <><input type="number" className="h-9 w-20 rounded-xl bg-tint px-3 text-right text-[13.5px] text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring" data-loop-max min={1} max={100} value={n} aria-label={t('settings.loop.label')} onChange={(e) => change(e.target.value)} />{err && <div className={ERR} data-plan-err>{err}</div>}</>;
}
// OS 알림 (P6): 나를 기다림·실패만. 이 PC에만 (기본 켬)
function NotifyRow() {
  const [on, setOn] = useState(notifyOn);
  return <Switch on={on} hook="notify-toggle" onChange={(v) => { setNotifyOn(v); setOn(v); if (v) askNotifyPermission(); }} />;
}

// ---------- 데이터 · 정보 ----------
// 데이터 폴더 [열기] (v9 R) = 바탕화면 앱 다리만 (브라우저는 단추 없음)
const DataDirRow = ({ c }) => { const open = window.acoraDesktop?.openData; return <><code className="font-mono text-[12px] break-all text-sub select-all" data-datadir>{c.info ? c.info.dataDir || t('settings.dataDir.unknown') : t('settings.checking')}</code>{open && <button data-k="aw-btn" className={BTN} data-datadir-open onClick={() => open()}>{t('common.open')}</button>}</>; };
// 버전 = /api/app/info · 새 버전 = 바탕화면 앱 상태 하나 (src/update.js). 확인 안 하는 실행(off: 개발·브라우저)은 버전만
//   받아 둠 = [다시 시작해 설치] · Mac = 릴리스에서 받기 · 그 밖 = [새 버전 확인] + 결과 (최신 · 내려받는 중 · 확인 못 함)
function VersionRow({ c }) {
  const u = useAppUpdate();
  const [busy, setBusy] = useState(false);
  const check = () => { setBusy(true); checkUpdate().finally(() => setBusy(false)); };
  return (<>
    <span className={EXT} data-app-version>{c.info?.version || ''}</span>
    {u.status === 'ready' ? <button data-k="aw-btn pri" className={BTN_PRI} data-update-install onClick={installUpdate}>{t('settings.version.restart', { latest: u.version })}</button>
      : u.status === 'available' ? <a data-k="aw-btn pri" className={BTN_PRI} data-update-get href={RELEASE_URL} target="_blank" rel="noreferrer">{t('settings.version.getNew', { latest: u.version })}</a>
        : u.status !== 'off' && <button data-k="aw-btn" className={BTN} data-update-check disabled={busy} onClick={check}>{t('settings.version.check')}</button>}
    {!busy && u.status === 'latest' && <span className={EXT} data-update-none>{t('settings.version.latest')}</span>}
    {!busy && u.status === 'downloading' && <span className={EXT} data-update-downloading>{t('settings.version.downloading', { latest: u.version })}</span>}
    {!busy && u.status === 'failed' && <div className={ERR} data-update-err>{t('settings.version.checkFailed')}</div>}
  </>);
}
const Ext = (href, text, hook) => function ExtLink() { return <a data-k="aw-btn" className={BTN} href={href} target="_blank" rel="noreferrer" {...{ [`data-${hook}`]: '' }}>{text}<IconOpen size={13} className="text-faint" /></a>; };

// ---------- 계정 ----------
// Community 계정 (workflow 올리기·받기, v9 B6 시안 보드 5): GET /api/wf-community → me {email, nickname}
//   닉네임 = 고정 글자 + 호버 연필 → 그 자리 입력 (시안 Account, D A4: Enter·바깥 = 저장 · Esc = 취소) · 이메일(자물쇠, 나만 보임) · 로그아웃. 로그인·닉네임 정하기 = 올리기 창과 같은 CommunityLogin (닉네임 없는 계정 = 닉네임 단계)
function CommunityRow({ c }) {
  const [st, setSt] = useState(null); // {on, me}
  const [login, setLogin] = useState(false); // 로그인 중
  const [nick, setNick] = useState(null); // 고치는 중인 닉네임 (null = 고정)
  const nickOff = useRef(false); // Esc로 닫는 중 · 저장 중 = 바깥(blur) 저장 안 함
  const [err, setErr] = useState('');
  const load = useCallback(() => api('GET', `/api/wf-community?as=${encodeURIComponent(c.ME)}`).then((d) => setSt({ on: d.on !== false, me: d.me || null })).catch(() => setSt({ on: false, me: null })), [c.ME]);
  useEffect(() => { load(); }, [load]);
  const logout = () => { setErr(''); api('POST', '/api/wf-community/logout', { as: c.ME }).then(load).catch((e) => setErr(e.reason || e.message)); };
  const saveNick = () => {
    const v = nick.trim();
    if (!v || v === st.me.nickname) { setNick(null); setErr(''); return; }
    if (badName(v)) { setErr(t('wfcommunity.err.nickBad')); return; }
    nickOff.current = true;
    api('POST', '/api/wf-community/nickname', { as: c.ME, nickname: v }).then(() => { setNick(null); setErr(''); load(); }).catch((e) => setErr(e.reason || e.message)).finally(() => { nickOff.current = false; });
  };
  if (!st) return <span className={EXT}>{t('settings.checking')}</span>;
  if (!st.on) return <span className={EXT} data-community-off>{t('settings.community.off')}</span>;
  return (<>
    {st.me ? <div className="flex min-w-[260px] flex-col items-end gap-2.5">
      {st.me.nickname && <div className="group flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-sel text-[12px] font-semibold text-ink" aria-hidden="true">{st.me.nickname.slice(0, 1).toUpperCase()}</span>
        {nick == null ? <><b className="text-[15px] font-semibold text-ink" data-community-nick>{st.me.nickname}</b><Tip label={t('settings.community.rename')}><button type="button" data-k="ib" className={cn(ICB, 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')} data-community-rename aria-label={t('settings.community.rename')} onClick={() => { setErr(''); nickOff.current = false; setNick(st.me.nickname); }}><Pencil className="size-3.5" strokeWidth={1.9} /></button></Tip></>
          : <input autoFocus value={nick} maxLength={20} aria-label={t('wfUpload.login.nickname')} data-community-nick-in className="h-10 w-[220px] rounded-xl bg-tint px-3 text-[14.5px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(e) => { setNick(e.target.value); setErr(''); }} onBlur={() => { if (!nickOff.current) saveNick(); }} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' && !nickOff.current) saveNick(); if (e.key === 'Escape') { e.stopPropagation(); nickOff.current = true; setNick(null); setErr(''); } }} />}</div>}
      {!st.me.nickname && <CommunityLogin ME={c.ME} me={st.me} onDone={() => { setLogin(false); load(); }} />}
      <div className="flex items-center gap-2 text-faint" title={t('settings.community.onlyYou')}><span className={EXT} data-community-me>{st.me.email}</span><IconLock size={13} /></div>
      <div className="flex items-center gap-2"><button data-k="aw-btn" className={BTN} data-community-logout onClick={logout}>{t('settings.community.logout')}</button></div>
    </div>
      : !login && <><span className={EXT}>{t('settings.community.loggedOut')}</span><button data-k="aw-btn" className={BTN} data-community-login onClick={() => setLogin(true)}>{t('settings.community.login')}</button></>}
    {!st.me && login && <div className="flex basis-full justify-end [&>*]:w-[280px] [&>*]:text-left"><CommunityLogin ME={c.ME} onDone={() => { setLogin(false); load(); }} /></div>}
    {err && <div className={ERR}>{err}</div>}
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
  { cat: 'ai', grp: t('settings.grp.defaults'), id: 'limit', label: t('settings.limit.label'), tip: t('settings.row.limitTip'), C: LimitRow },
  { cat: 'wf', id: 'loop', label: t('settings.loop.label'), tip: t('settings.row.loopTip'), C: LoopRow },
  { cat: 'bell', id: 'notify', label: t('settings.row.notify'), tip: t('settings.row.notifyTip'), C: NotifyRow },
  { cat: 'data', id: 'datadir', label: t('settings.row.dataDir'), tip: t('settings.row.dataDirTip'), C: DataDirRow },
  { cat: 'info', id: 'version', label: t('settings.row.version'), C: VersionRow },
  { cat: 'info', id: 'github', label: t('settings.row.repo'), C: Ext(REPO, 'GitHub', 'link-github') },
  { cat: 'info', id: 'license', label: t('settings.row.license'), C: () => <span className={EXT} data-license>AGPL-3.0</span> },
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
    <div className="fixed inset-x-0 top-(--tb,0px) bottom-0 z-[90] grid place-items-center bg-black/30 animate-in fade-in-0 snap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-[min(88vh,calc(100vh-var(--tb,0px)-40px))] w-[min(1120px,92vw)] overflow-hidden rounded-[22px] bg-box text-ink shadow-pop animate-in fade-in-0 zoom-in-[.98] snap" role="dialog" aria-modal="true" aria-label={t('settings.window.label')} data-settings>
        <nav className="flex w-[248px] shrink-0 flex-col gap-0.5 overflow-y-auto bg-tint p-3" aria-label={t('settings.nav.label')}>
          <b className="px-2.5 pt-1.5 pb-3 text-[15px] font-semibold text-ink">{t('settings.window.label')}</b>
          {CATS.map(([k, l, Ic]) => <React.Fragment key={k}>{k === 'info' && <div className="h-3" />}<button type="button" data-k={`${cat === k ? 'on' : ''}`} className={"flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] text-ink-2 transition-colors snap outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring aria-[current]:bg-sel aria-[current]:text-ink [&_svg]:text-sub"} aria-current={cat === k ? 'page' : undefined} data-set-cat={k} onClick={() => setCat(k)}><Ic size={16} />{l}</button></React.Fragment>)}
        </nav>
        <div className="relative min-w-0 flex-1 overflow-y-auto" data-set-pane={cat}>
          <Tip label={t('common.closeEsc')}><button type="button" data-k="ib bi-x" className={cn(ICB, 'absolute top-4 right-4 size-9')} data-settings-close aria-label={t('common.close')} onClick={onClose}><IconX size={18} /></button></Tip>
          <div key={cat} className="mx-auto max-w-[720px] px-10 pt-12 pb-12 animate-in fade-in-0 snap">
            <h2 className="m-0 mb-2 pb-4 text-[22px] font-bold tracking-[-.02em] text-ink shadow-[0_1px_0_var(--a-line)]">{title}</h2>
            {rows.map((r, i) => (
              <React.Fragment key={r.id}>
                {r.grp && r.grp !== rows[i - 1]?.grp && <h3 className="m-0 mt-5 mb-1 text-[13px] font-semibold text-faint">{r.grp}</h3>}
                {r.label
                  ? <div data-k="st-row" className={ROW} data-set-row={r.id}><div data-k="st-k" className={KEY} title={r.tip}>{r.label}</div><div data-k="st-v" className={VAL}><r.C c={c} row={r} /></div></div>
                  : <div className="py-2" data-set-row={r.id}><r.C c={c} row={r} /></div>}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
