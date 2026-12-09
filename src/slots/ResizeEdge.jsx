import React, { useEffect, useRef } from 'react';
import { t } from '../../shared/i18n/index.mjs';

/**
 * 패널 폭 끌기 (v10 B) — 좌우 패널이 모두 쓰는 부품 하나: 왼쪽 메뉴 · 채팅 옆 패널 · 아티팩트 패널 · 아티팩트/Automation 탭 AI 패널
 * - 패널(부모) 가장자리 손잡이. 끌면 cssVar 값을 바꿈 (host가 있으면 그 조상에: 왼쪽 메뉴 --side-w = .app-agent, 맨 위 줄도 같은 값)
 * - 최소 = 지금 기본 폭(처음 잰 폭과 min 중 큰 값) · 최대 = 옆 칸(grow)이 GROW_MIN 아래로 줄지 않는 데까지 · 창이 줄면 다시 맞춤(저장값은 그대로)
 * - 폭 원본 = 이 PC localStorage 'acora.panelW' {이름: px} 하나. 저장값이 없으면 CSS 기본 · 두 번 누르기·Home = 기본으로 · ←→ = 16px
 * 선택자: [data-resize=<이름>]
 */
const KEY = 'acora.panelW', GROW_MIN = 480, STEP = 16;
const readAll = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const writeOne = (name, v) => { try { const a = readAll(); if (v == null) delete a[name]; else a[name] = Math.round(v); localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* 저장 못 하면 이번 화면만 */ } };

export default function ResizeEdge({ name, cssVar, min, edge = 'left', grow, host, label = t('resizeEdge.label') }) {
  const ref = useRef(null), base = useRef(min);
  const parts = () => {
    const panel = ref.current?.parentElement;
    if (!panel) return {};
    return { panel, target: (host && panel.closest(host)) || panel, growEl: panel.parentElement?.querySelector(grow) || null /* 옆 칸 = 같은 부모 안 첫 grow (왼쪽 메뉴의 .aw-main은 한 겹 안) */ };
  };
  const widthOf = (el) => (el ? el.getBoundingClientRect().width : 0);
  const maxOf = ({ panel, growEl }) => widthOf(panel) + Math.max(0, widthOf(growEl) - GROW_MIN);
  const set = (px) => { const { target } = parts(); if (!target) return; if (px == null) target.style.removeProperty(cssVar); else target.style.setProperty(cssVar, `${Math.round(px)}px`); };
  const clamp = (w, p) => Math.max(base.current, Math.min(w, Math.max(base.current, maxOf(p))));

  useEffect(() => {
    const p = parts();
    const w0 = widthOf(p.panel);
    if (w0 > base.current) base.current = w0; // 숨은 패널(폭 0)은 min 그대로
    const saved = readAll()[name];
    if (typeof saved === 'number' && saved > base.current) set(saved);
    const fit = () => { const q = parts(); if (!q.growEl || widthOf(q.growEl) >= GROW_MIN) return; const w = widthOf(q.panel); if (w > base.current) set(Math.max(base.current, w - (GROW_MIN - widthOf(q.growEl)))); };
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = parts(), x0 = e.clientX, w0 = widthOf(p.panel), el = e.currentTarget;
    let last = w0;
    el.setPointerCapture(e.pointerId);
    document.documentElement.classList.add('rz-drag');
    const move = (ev) => { const dx = ev.clientX - x0; last = clamp(edge === 'left' ? w0 - dx : w0 + dx, p); set(last); };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      document.documentElement.classList.remove('rz-drag');
      writeOne(name, last <= base.current + 0.5 ? null : last);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const reset = () => { set(null); writeOne(name, null); };
  const key = (e) => {
    if (e.key === 'Home') { e.preventDefault(); reset(); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const p = parts(), grow1 = (e.key === 'ArrowLeft') === (edge === 'left') ? STEP : -STEP, w = clamp(widthOf(p.panel) + grow1, p);
    set(w); writeOne(name, w <= base.current + 0.5 ? null : w);
  };
  return <div ref={ref} className={`rz ${edge}`} data-resize={name} role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0} title={t('resizeEdge.title', { label })}
    onPointerDown={down} onDoubleClick={reset} onKeyDown={key} />;
}
