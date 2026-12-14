// 빈칸 입력 부품 하나 (노드 v2 N3): 형식(shared/genuiForm.mjs FORM_TYPES)마다 알맞은 입력. 값은 늘 글 (AI가 칸 이름과 함께 받음)
// 쓰는 곳 = workflow 시작 카드 빈칸(WfStart.jsx) · 질문 카드 양식의 날짜·링크·파일·이미지 칸(src/genui/catalog.jsx FormField)
// - choice = 보기 하나 · multi = 보기 여럿 (', '로 이음) · check = 켜면 '예' · date = YYYY-MM-DD · link = 주소 · file·image = 이 PC 경로 ([찾기] = 바탕화면 앱만, 끌어 놓기도)
// selector: [data-blank-field=<형식>] · 보기 [data-blank-opt=<보기>][aria-pressed] · [data-blank-pick]
import React from 'react';
import { File, Image } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/Tip';
import { t } from '../../shared/i18n/index.mjs';

// 글 칸 하나의 모양 (글·숫자·날짜·링크·경로 공통)
const IN = 'box-border w-full min-h-[34px] rounded-md border border-dashed border-faint bg-box px-2.5 py-[7px] text-[13px] text-ink outline-none snap focus:border-solid focus:border-ring dark:scheme-dark';
const AREA = cn(IN, 'max-h-60 resize-y leading-[1.45] [field-sizing:content]');

export const MULTI_SEP = ', ';
export default function BlankField({ format = 'text', options = [], value = '', onChange, disabled = false, placeholder, label, ...rest }) {
  const set = (v) => onChange?.(v), a = { 'aria-label': label, disabled, ...rest };
  if (format === 'choice' || format === 'multi') {
    const on = format === 'multi' ? new Set(String(value).split(MULTI_SEP).filter(Boolean)) : new Set(value ? [value] : []);
    const pick = (o) => { if (format === 'choice') return set(on.has(o) ? '' : o); const x = new Set(on); if (x.has(o)) x.delete(o); else x.add(o); set(options.filter((y) => x.has(y)).join(MULTI_SEP)); };
    return <div className="flex flex-wrap gap-1.5" data-blank-field={format} role={format === 'choice' ? 'radiogroup' : 'group'} aria-label={label} {...rest}>{options.map((o) => (
      <button key={o} type="button" data-k={`${on.has(o) ? 'on' : ''}`} className={cn('h-7 rounded-md border border-edge px-2.5 text-xs text-ink-2 snap hover:bg-hover disabled:opacity-50', on.has(o) && 'border-ink-2 bg-sel text-ink')} data-blank-opt={o} aria-pressed={on.has(o)} disabled={disabled} onClick={() => pick(o)}>{o}</button>))}</div>;
  }
  if (format === 'check') return <input type="checkbox" className="size-4 accent-[var(--a-accent)]" data-blank-field="check" checked={!!value} onChange={(e) => set(e.target.checked ? t('blankField.yes') : '')} {...a} />;
  if (format === 'long') return <textarea className={AREA} data-blank-field="long" rows={3} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} {...a} />;
  if (format === 'file' || format === 'image') {
    const d = typeof window !== 'undefined' ? window.acoraDesktop : null, image = format === 'image';
    const drop = (e) => { const f = e.dataTransfer?.files?.[0], p = f && d?.pathOfDropped?.(f); if (p) { e.preventDefault(); set(p); } };
    return <span className="flex items-center gap-1.5" data-blank-field={format} onDrop={drop} onDragOver={(e) => e.preventDefault()}>
      <input className={IN} type="text" value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} {...a} />
      {d?.pickFile && <Tip label={t('blankField.pick')}><Button type="button" variant="ghost" size="icon-sm" data-k="ib" data-blank-pick disabled={disabled} aria-label={t('blankField.pick')} onClick={() => d.pickFile(image).then((p) => { if (p) set(p); })}>{image ? <Image /> : <File />}</Button></Tip>}
    </span>;
  }
  const type = { number: 'number', date: 'date', link: 'url' }[format];
  if (type) return <input className={IN} type={type} data-blank-field={format} value={value} placeholder={format === 'link' ? 'https://' : placeholder} onChange={(e) => set(e.target.value)} {...a} />;
  return <textarea className={AREA} data-blank-field="text" rows={1} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} {...a} />;
}
