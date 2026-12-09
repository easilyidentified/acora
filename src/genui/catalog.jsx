// Acora 생성형 UI 카탈로그 (A2UI v1.0): 기본 조각 일부 + Acora 조각 (표·격자·숫자·링크). 허용 목록은 expand.js UI_COMPONENTS와 같음
// G0 발견: 자식은 ChildList·ComponentId 속성만 자식으로 등록됨 → 표 칸은 한 줄로 편 ChildList(cells) + columns
import React from 'react';
import { z } from 'zod';
import { Catalog } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { A2uiText, A2uiImage, A2uiRow, A2uiColumn, A2uiList, A2uiCard, A2uiDivider, TextFieldApi, A2uiChoicePicker, A2uiCheckBox, A2uiButton, BASIC_FUNCTIONS } from '@a2ui/web_core/catalogs/basic/v1';
import { createComponentImplementation } from '@a2ui/react';
import WidgetView from '../widgets/Widget.jsx';
import { checkWidget } from '../widgets/parse.js';
import WorkflowCard from '../slots/WorkflowCard.jsx';
import MdField from './MdField.jsx';
import { t } from '../../shared/i18n/index.mjs';

const Table = createComponentImplementation({
  name: 'Table',
  schema: z.object({ header: z.array(z.string()).optional(), columns: z.number().int().min(1).max(8), cells: CommonSchemas.ChildList, weight: z.number().optional() }),
}, ({ props, buildChild }) => {
  const ids = Array.isArray(props.cells) ? props.cells : [], n = props.columns, rows = [];
  for (let i = 0; i < ids.length; i += n) rows.push(ids.slice(i, i + n));
  return (
    <div className="gu-tablewrap"><table className="gu-table">
      {props.header?.length ? <thead><tr>{props.header.map((h, i) => <th key={i}>{h}</th>)}</tr></thead> : null}
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((id) => <td key={id}>{buildChild(id)}</td>)}</tr>)}</tbody>
    </table></div>
  );
});

const Grid = createComponentImplementation({
  name: 'Grid',
  schema: z.object({ columns: z.number().int().min(1).max(4).optional(), children: CommonSchemas.ChildList, weight: z.number().optional() }),
}, ({ props, buildChild }) => (
  <div className="gu-grid" style={{ '--cols': props.columns || 3 }}>{(Array.isArray(props.children) ? props.children : []).map((id) => <div key={id} className="gu-cell">{buildChild(id)}</div>)}</div>
));

const Metric = createComponentImplementation({
  name: 'Metric',
  schema: z.object({ label: z.string(), value: z.string(), delta: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => {
  const dir = /^[+▲]/.test(props.delta || '') ? 'up' : /^[-−▼]/.test(props.delta || '') ? 'down' : '';
  return <div className="gu-metric"><span className="gu-metric-l">{props.label}</span><b className="gu-metric-v">{props.value}</b>{props.delta ? <span className={`gu-metric-d ${dir}`}>{props.delta}</span> : null}</div>;
});

const Link = createComponentImplementation({
  name: 'Link',
  schema: z.object({ title: z.string(), url: z.string(), site: z.string().optional(), summary: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => ( // 주소는 expand.js가 http·https만 남김
  <a className="gu-link" href={props.url} target="_blank" rel="noreferrer noopener" title={props.url}>
    <b className="gu-link-t">{props.title}</b>{props.summary ? <span className="gu-link-s">{props.summary}</span> : null}<span className="gu-link-site">{props.site || (() => { try { return new URL(props.url).hostname; } catch { return ''; } })()}</span>
  </a>
));

// 강조 상자 (G7): 꼭 봐야 할 경고·결정 1개. tone warn(주의)·info(알림)·ok(결정)
const Callout = createComponentImplementation({
  name: 'Callout',
  schema: z.object({ tone: z.enum(['warn', 'info', 'ok']).optional(), title: z.string().optional(), text: z.string(), weight: z.number().optional() }),
}, ({ props }) => <div className={`gu-callout ${props.tone || 'info'}`} role="note">{props.title ? <b>{props.title}</b> : null}<span>{props.text}</span></div>);

// 차트 (G7): 옛 위젯 차트 그리기를 그대로 씀 (src/widgets). 형식 검사도 위젯 규칙
const Chart = createComponentImplementation({
  name: 'Chart',
  schema: z.object({ kind: z.enum(['line', 'bar', 'pie']), labels: z.array(z.string()), series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })), title: z.string().optional(), weight: z.number().optional() }),
}, ({ props }) => {
  const w = checkWidget({ type: 'chart', title: props.title || '', data: { kind: props.kind, labels: props.labels, series: props.series } });
  return w.error ? <div className="gu-callout warn"><span>{w.error}</span></div> : <div className="gu-chart">{props.title ? <b className="gu-chart-t">{props.title}</b> : null}<WidgetView widget={w.widget} /></div>;
});

// workflow 조각 (옛 글 호환): 그림·버튼은 src/slots/WorkflowCard.jsx 하나 (agent 글의 workflow 조각과 같은 부품)
const Workflow = createComponentImplementation({
  name: 'Workflow',
  schema: z.object({ title: z.string().optional(), plan: z.any(), weight: z.number().optional() }),
}, ({ props }) => (props.plan?.nodes ? <WorkflowCard title={props.title || t('catalog.untitledWorkflow')} plan={props.plan} /> : <div className="gu-callout warn"><span>{t('catalog.workflowInvalid')}</span></div>));

// 글 칸 (v6 9-1 #2): 양식이 그려지는 모든 곳(대화 속 양식 · 질문 카드)이 이 하나. 긴 글(longText) = md 글 칸 (MdField), 그 밖 = 한 줄·숫자 입력
const TextField = createComponentImplementation(TextFieldApi, ({ props }) => (
  <div className="gu-field" data-gu-field={props.variant || 'shortText'}>
    {props.label ? <label className="gu-field-l">{props.label}</label> : null}
    {props.variant === 'longText' ? <MdField value={props.value} onChange={(x) => props.setValue?.(x)} label={props.label} placeholder={props.placeholder} />
      : <input className="gu-field-in" type={props.variant === 'number' ? 'number' : 'text'} value={props.value ?? ''} placeholder={props.placeholder || undefined} aria-label={props.label} onChange={(e) => props.setValue?.(e.target.value)} />}
  </div>
));

export const ACORA_CATALOG_ID = 'acora:catalog/v0';
export const acoraCatalog = new Catalog(ACORA_CATALOG_ID, '1.0', [A2uiText, A2uiImage, A2uiRow, A2uiColumn, A2uiList, A2uiCard, A2uiDivider, TextField, A2uiChoicePicker, A2uiCheckBox, A2uiButton, Table, Grid, Metric, Link, Callout, Chart, Workflow], BASIC_FUNCTIONS);
