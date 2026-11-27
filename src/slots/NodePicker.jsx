import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { categoriesFor, searchItems, copyPreset, STAGE_TITLE } from './nodeCatalog.js';
import { IconPlay, IconClock, IconDownload, IconShuffle, IconBranch, IconSpark, IconChart, IconFile, IconBell, IconBox, IconGlobe, IconSearch, IconTable, IconTerminal } from './icons.jsx';
import './nodePicker.css';

// Workflow 단계 고르기(피커). 규격: docs/specs/wf-step3-picker.md. 데이터: nodeCatalog.js
// 화면: 질문 제목 + 찾기 칸 + 한 화면 목록(범주 = 머리글, 항목 = 아이콘 + 1~3 단어). 설명은 title(마우스 올림)만
// 범주 눌러 들어가기 없음 (항목 11개). 한 범주가 20개를 넘으면 그때 다시 판단 (규격 1절)
//
// props
//   stage    'start' | 'next'  — 질문. 'start'인데 allowed로 시작 항목이 하나도 없으면 'next'로 보임 (보드)
//   allowed  string[] (선택)   — 넣을 수 있는 엔진 종류 (FlowEditor palette 키). 항목이 다 빠진 범주는 숨김
//   anchor   { x, y }          — 화면(창) 기준 px. 왼쪽 위가 이 점. 창 밖으로 안 나가게 좌우 조정, 아래 공간이 좁으면 위로 펼침
//   fromPlus boolean (선택)     — 노드 출력 '+'로 연 경우 true → 'next'에서 시작 항목('시작 방법 더 넣기'·검색 결과) 숨김
//   onPick(item)               — 고른 항목 { key, type, label, icon, tooltip, preset }. preset은 깊은 복사본 (그대로 config로)
//                                닫기는 부모가 함 (고른 뒤 setPicker(null))
//   onClose()                  — Esc(검색어 없을 때), 바깥 누름
//
// 키: 글자 = 찾기, ↑↓ = 항목 이동(머리글 건너뜀), Enter = 고름,
//     Esc = 검색어 지움 → ('시작 방법 더 넣기'로 바꾼 경우) 다음 질문으로 → 닫기. 한글 조합 중 Enter 무시

export const ICONS = { Play: IconPlay, Clock: IconClock, Download: IconDownload, Globe: IconGlobe, Shuffle: IconShuffle, Branch: IconBranch, Spark: IconSpark, Chart: IconChart, File: IconFile, Bell: IconBell, Box: IconBox, Table: IconTable, Terminal: IconTerminal };
const iconOf = (name) => ICONS[name] || IconBox;
const M = 8; // 창 가장자리 여백
const W = 280;
const MAX_H = 440;
const keep = (e) => e.preventDefault(); // 누를 때 찾기 칸 초점 유지

export default function NodePicker({ stage = 'next', allowed, exclude, anchor, fromPlus = false, onPick, onClose }) {
  const [q, setQ] = useState('');
  const [toStart, setToStart] = useState(false); // '시작 방법 더 넣기'로 시작 질문으로 바꿈
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // exclude: 종류는 되지만 이 편집기에서 안 쓰는 모양 (보드의 '인터넷에서' 등) → 항목 key로 뺌
  const ok = (i) => !exclude?.includes(i.key);
  const cats = (st) => categoriesFor(st, allowed).map((c) => ({ ...c, items: c.items.filter(ok) })).filter((c) => c.items.length);
  const startCats = useMemo(() => cats('start'), [allowed, exclude]); // eslint-disable-line react-hooks/exhaustive-deps
  const eff = (stage === 'start' || toStart) && startCats.length ? 'start' : 'next';
  const startMore = eff === 'next' && !fromPlus && startCats.length > 0;

  const rows = useMemo(() => {
    const it = (i) => ({ kind: 'item', key: 'i:' + i.key, item: i });
    const out = [];
    if (q.trim()) { // 검색: 머리글 없이 결과만. 다음 질문이면 시작 항목도 (머리글 '시작')
      out.push(...searchItems(q, { stage: eff, allowed }).filter(ok).map(it));
      const extra = startMore ? searchItems(q, { stage: 'start', allowed }).filter(ok) : [];
      if (extra.length) out.push({ kind: 'head', key: 'h:start', label: '시작' }, ...extra.map(it));
    } else {
      const cs = cats(eff);
      for (const c of cs) {
        if (cs.length > 1) out.push({ kind: 'head', key: 'h:' + c.key, label: c.label });
        out.push(...c.items.map(it));
      }
      if (startMore) {
        if (out.length) out.push({ kind: 'sep', key: 'sep' });
        out.push({ kind: 'start', key: 'more-start', label: '시작 방법 더 넣기', icon: startCats[0].icon });
      }
    }
    return out.length ? out : [{ kind: 'empty', key: 'empty' }];
  }, [q, eff, allowed, exclude, startMore, startCats]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = rows.filter((r) => r.kind === 'item' || r.kind === 'start');
  const act = Math.max(0, Math.min(active, sel.length - 1));
  const activeKey = sel[act]?.key;

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { // 바깥 누름 → 닫기. 더블클릭으로 연 뒤 이어진 세 번째 누름(detail ≥ 3)은 무시
    const h = (e) => { if (e.detail >= 3) return; if (rootRef.current && !rootRef.current.contains(e.target)) closeRef.current?.(); };
    document.addEventListener('mousedown', h, true);
    return () => document.removeEventListener('mousedown', h, true);
  }, []);
  useEffect(() => { // 강조 항목이 보이게
    listRef.current?.querySelector('[data-active="1"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeKey]);

  const choose = (r) => {
    if (!r) return;
    if (r.kind === 'start') { setToStart(true); setQ(''); setActive(0); inputRef.current?.focus(); return; }
    const { keywords, category, categoryLabel, ...rest } = r.item;
    onPick?.({ ...rest, preset: copyPreset(r.item) });
  };

  const onKey = (e) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const n = sel.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) setActive((act + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) setActive((act - 1 + n) % n); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel[act]); }
    else if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (q) { setQ(''); setActive(0); } else if (toStart && stage !== 'start') { setToStart(false); setActive(0); } else closeRef.current?.();
    }
    else if (e.key === 'Tab') e.preventDefault(); // 초점을 피커 안에 둠
  };

  // 자리: 좌우는 창 안으로, 아래 공간이 좁으면 위로 펼침(아래 끝을 anchor에 붙여 높이가 바뀌어도 붙어 있게)
  const vw = window.innerWidth, vh = window.innerHeight;
  const ax = anchor?.x ?? vw / 2, ay = anchor?.y ?? vh / 3;
  const below = vh - ay - M, above = ay - M;
  const down = below >= Math.min(MAX_H, 300) || below >= above;
  const style = {
    left: Math.max(M, Math.min(ax, vw - W - M)),
    maxHeight: Math.max(120, Math.min(MAX_H, down ? below : above)),
    ...(down ? { top: Math.max(M, ay) } : { bottom: vh - ay }),
  };

  let si = -1;
  const body = (
    <div className="np" ref={rootRef} style={style} data-picker role="dialog" aria-label={STAGE_TITLE[eff]}>
      <div className="np-q">{STAGE_TITLE[eff]}</div>
      <label className="np-search">
        <IconSearch size={14} />
        <input
          ref={inputRef} autoFocus value={q} placeholder="찾기" spellCheck={false}
          role="combobox" aria-expanded="true" aria-controls="np-list" aria-activedescendant={activeKey ? 'np-' + activeKey : undefined}
          onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
        />
      </label>
      <div className="np-list" id="np-list" role="listbox" ref={listRef}>
        {rows.map((r) => {
          if (r.kind === 'head') return <div key={r.key} className="np-head">{r.label}</div>;
          if (r.kind === 'sep') return <div key={r.key} className="np-sep" />;
          if (r.kind === 'empty') return <div key={r.key} className="np-empty">없음</div>;
          const i = ++si, on = i === act;
          const isItem = r.kind === 'item';
          const Ic = iconOf(isItem ? r.item.icon : r.icon);
          return (
            <button
              key={r.key} id={'np-' + r.key} type="button" role="option" aria-selected={on}
              className={'np-row' + (on ? ' on' : '')} data-active={on ? '1' : undefined}
              title={isItem ? r.item.tooltip : undefined} data-pick={isItem ? r.item.key : r.key}
              onMouseDown={keep} onMouseMove={() => i !== act && setActive(i)} onClick={() => choose(r)}
            >
              <Ic size={16} />
              <span className="np-label">{isItem ? r.item.label : r.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
  return createPortal(body, document.body);
}
