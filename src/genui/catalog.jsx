// Acora 생성형 UI 카탈로그 (A2UI v1.0): 기본 조각 일부 + Acora 조각 (표·격자·숫자·링크) + 묶음 전용 요소(elements.jsx). 허용 목록은 expand.js UI_COMPONENTS와 같음
// G0 발견: 자식은 ChildList·ComponentId 속성만 자식으로 등록됨 → 표 칸은 한 줄로 편 ChildList(cells) + columns
import React from 'react';
import { z } from 'zod';
import { Catalog } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { A2uiText, A2uiImage, A2uiRow, A2uiColumn, A2uiList, A2uiCard, A2uiDivider, TextFieldApi, A2uiChoicePicker, A2uiCheckBox, A2uiButton, BASIC_FUNCTIONS } from '@a2ui/web_core/catalogs/basic/v1';
import { createComponentImplementation } from '@a2ui/react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import ChartView from './ChartView.jsx';
import { Broken } from './Box.jsx';
import { checkWidget } from '../widgets/parse.js';
import WorkflowCard from '../slots/WorkflowCard.jsx';
import MdField from './MdField.jsx';
import { SortTable, PickNumber, Checklist, Draft, EditList, Choose, KeyValue, Badges, TabsEl, AccordionEl, Kanban, Calendar } from './elements.jsx';
import BlankField from '../slots/BlankField.jsx';
import { t } from '../../shared/i18n/index.mjs';

const Table = createComponentImplementation({
  name: 'Table',
  schema: z.object({ header: z.array(z.string()).optional(), columns: z.number().int().min(1).max(8), cells: CommonSchemas.ChildList, weight: z.number().optional() }),
}, ({ props, buildChild }) => {
  const ids = Array.isArray(props.cells) ? props.cells : [], n = props.columns, rows = [];
  for (let i = 0; i < ids.length; i += n) rows.push(ids.slice(i, i + n));
  return (
    <div className="gu-tablewrap"><table data-k="gu-table" className="gu-table">
      {props.header?.length ? <thead><tr>{props.header.map((h, i) => <th key={i}>{h}</th>)}</tr></thead> : null}
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((id) => <td key={id}>{buildChild(id)}</td>)}</tr>)}</tbody>
    </table></div>
  );
});

const Grid = createComponentImplementation({
  name: 'Grid',
  schema: z.object({ columns: z.number().int().min(1).max(4).optional(), children: CommonSchemas.ChildList, weight: z.number().optional() }),
}, ({ props, buildChild }) => (
  <div data-k="gu-grid" className="gu-grid" style={{ '--cols': props.columns || 3 }}>{(Array.isArray(props.children) ? props.children : []).map((id) => <div key={id} data-k="gu-cell" className="gu-cell">{buildChild(id)}</div>)}</div>
));

const Metric = createComponentImplementation({
  name: 'Metric',
  schema: z.object({ label: z.string(), value: z.string(), delta: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => { // 숫자 칸 (시안 Stats): 옅은 칸 · 이름 · 큰 숫자 · 변화 표시(위·아래 화살표, 색 없음 = 좋고 나쁨은 AI 글이 말함)
  const dir = /^[+▲]/.test(props.delta || '') ? 'up' : /^[-−▼]/.test(props.delta || '') ? 'down' : '';
  const Arrow = dir === 'up' ? ArrowUp : dir === 'down' ? ArrowDown : null;
  return (
    <div data-k="gu-metric" className="min-w-0 rounded-2xl bg-tint px-4 py-3">
      <div className="text-[12.5px] break-words text-sub">{props.label}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2">
        <b data-k="gu-metric-v" className="min-w-0 text-[21px] font-bold tracking-[-.02em] break-words text-ink tabular-nums">{props.value}</b>
        {props.delta ? <span data-k={`gu-metric-d ${dir}`} className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-sub tabular-nums">{Arrow && <Arrow className="size-3" strokeWidth={2.4} />}{props.delta}</span> : null}
      </div>
    </div>
  );
});

const Link = createComponentImplementation({
  name: 'Link',
  schema: z.object({ title: z.string(), url: z.string(), site: z.string().optional(), summary: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => ( // 주소는 expand.js가 http·https만 남김
  <a data-k="gu-link" className="gu-link" href={props.url} target="_blank" rel="noreferrer noopener" title={props.url}>
    <b className="gu-link-t">{props.title}</b>{props.summary ? <span className="gu-link-s">{props.summary}</span> : null}<span className="gu-link-site">{props.site || (() => { try { return new URL(props.url).hostname; } catch { return ''; } })()}</span>
  </a>
));

// 강조 상자 (G7): 꼭 봐야 할 경고·결정 1개. tone warn(주의)·info(알림)·ok(결정)
const Callout = createComponentImplementation({
  name: 'Callout',
  schema: z.object({ tone: z.enum(['warn', 'info', 'ok']).optional(), title: z.string().optional(), text: z.string(), weight: z.number().optional() }),
}, ({ props }) => <div data-k={`gu-callout ${props.tone || 'info'}`} className={`gu-callout ${props.tone || 'info'}`} role="note">{props.title ? <b>{props.title}</b> : null}<span>{props.text}</span></div>);

// 차트 (G7): 그리는 곳 = ChartView 하나 (옛 ```widget 차트와 같음, recharts). 형식 검사도 위젯 규칙. 맨 위 차트의 제목은 상자가 씀 (UiBlock)
const Chart = createComponentImplementation({
  name: 'Chart',
  schema: z.object({ kind: z.enum(['line', 'bar', 'share', 'pie', 'area', 'radar', 'combo', 'funnel', 'treemap', 'scatter', 'heatmap']), labels: z.array(z.string()), series: z.array(z.object({ name: z.string(), values: z.array(z.number().nullable()) })), title: z.string().optional(), highlight: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => {
  const w = checkWidget({ type: 'chart', title: props.title || '', data: { kind: props.kind, labels: props.labels, series: props.series } });
  const why = w.error || (!props.labels.length && t('parse.check.chartLabels')); // 빈 차트 = 한 줄 (빈 상자를 그리지 않음)
  return why ? <Broken why={why} /> : <div data-k="gu-chart" className="flex min-w-0 flex-col gap-2">{props.title ? <b className="text-[13.5px] font-semibold text-ink">{props.title}</b> : null}<ChartView data={{ ...w.widget.data, highlight: props.highlight }} /></div>;
});

// workflow 조각 (옛 글 호환): 그림·버튼은 src/slots/WorkflowCard.jsx 하나 (agent 글의 workflow 조각과 같은 부품)
const Workflow = createComponentImplementation({
  name: 'Workflow',
  schema: z.object({ title: z.string().optional(), plan: z.any(), weight: z.number().optional() }),
}, ({ props }) => (props.plan?.nodes ? <WorkflowCard title={props.title || t('catalog.untitledWorkflow')} plan={props.plan} /> : <div data-k="gu-callout warn" className="gu-callout warn"><span>{t('catalog.workflowInvalid')}</span></div>));

// 글 칸 (v6 9-1 #2): 양식이 그려지는 모든 곳(대화 속 양식 · 질문 카드)이 이 하나. 긴 글(longText) = md 글 칸 (MdField), 그 밖 = 한 줄·숫자 입력
const TextField = createComponentImplementation(TextFieldApi, ({ props }) => (
  <div className="gu-field" data-gu-field={props.variant || 'shortText'}>
    {props.label ? <label data-k="gu-field-l" className="gu-field-l">{props.label}</label> : null}
    {props.variant === 'longText' ? <MdField value={props.value} onChange={(x) => props.setValue?.(x)} label={props.label} placeholder={props.placeholder} />
      : <input className="gu-field-in" type={props.variant === 'number' ? 'number' : 'text'} value={props.value ?? ''} placeholder={props.placeholder || undefined} aria-label={props.label} onChange={(e) => props.setValue?.(e.target.value)} />}
  </div>
));

// 양식의 날짜·링크·파일·이미지 칸 (노드 v2 N3): workflow 빈칸과 같은 입력 부품 하나 (src/slots/BlankField.jsx). 값은 글
const FormField = createComponentImplementation({
  name: 'FormField',
  schema: z.object({ label: CommonSchemas.DynamicString.optional(), value: CommonSchemas.DynamicString, placeholder: CommonSchemas.DynamicString.optional(), format: z.enum(['date', 'link', 'file', 'image']), weight: z.number().optional() }),
}, ({ props }) => (
  <div className="gu-field" data-gu-field={props.format}>
    {props.label ? <label data-k="gu-field-l" className="gu-field-l">{props.label}</label> : null}
    <BlankField format={props.format} value={props.value ?? ''} label={props.label} placeholder={props.placeholder || undefined} onChange={(x) => props.setValue?.(x)} />
  </div>
));

export const ACORA_CATALOG_ID = 'acora:catalog/v0';
export const acoraCatalog = new Catalog(ACORA_CATALOG_ID, '1.0', [A2uiText, A2uiImage, A2uiRow, A2uiColumn, A2uiList, A2uiCard, A2uiDivider, TextField, FormField, A2uiChoicePicker, A2uiCheckBox, A2uiButton, Table, Grid, Metric, Link, Callout, Chart, Workflow, SortTable, PickNumber, Checklist, Draft, EditList, Choose, KeyValue, Badges, TabsEl, AccordionEl, Kanban, Calendar], BASIC_FUNCTIONS);
