import { useEffect, useRef } from 'react';

/**
 * 입력 중인 글 저장 (v9 J): 페이지를 떠났다 와도 글이 남음. 이 PC localStorage 'acora.drafts' {열쇠: 글} 한 곳
 * - 열쇠 = 입력칸 정체 (Composer가 정함: 대화 id · 시작 입력칸 attachKey · 곁 입력칸은 앞에 'btw:')
 * - 열쇠가 정해질 때 저장된 글을 넣음 (칸이 비어 있을 때만) · 글이 바뀔 때마다 저장 · 빈 글 = 지움 (보내면 부르는 쪽이 글을 비움 → 지워짐)
 */
const KEY = 'acora.drafts';
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const writeOne = (k, v) => { try { const all = readAll(); if (v) all[k] = v; else delete all[k]; localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* 저장 칸이 가득 = 안 남김 */ } };

export function useComposerDraft(key, text, setText) {
  const cur = useRef(text); cur.current = text;
  useEffect(() => { if (!key) return; const v = readAll()[key]; if (v && !cur.current) setText(v); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (key) writeOne(key, text); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
}
