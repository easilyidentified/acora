import React, { useEffect, useRef, useState } from 'react';
import { IconPlus, IconX, IconMore, IconCheck, IconFolder, IconFile } from './icons.jsx';
import ValueField, { PathField } from './ValueField.jsx';
import { fieldLabels, josa } from './nodeCatalog.js';
import { parse as parseRefs, refLabel, pathChips } from './valueRefs.js';
import { evalExpr, getPath, parsePath } from '../../shared/flow.mjs';
import SAMPLE from '../../blocks/sample/founder_sample.json'; // 예시 데이터 (가져오기 '경로' 칩 고르기용, 서버 fetch sample과 같은 파일)
import './workflowExtra.css';

/**
 * 노드 설정 = 빈칸 채우기 문장 (왼쪽 → 오른쪽으로 읽는 한국어 한 줄씩). 빈칸 = 고르기·작은 입력·값 칸(ValueField 칩)
 * 드물게 쓰는 칸은 '자세히'(… 아이콘) 안. 고급 편집(</>)은 FlowEditor 노드 창 머리
 *   node, cfg, set(cfg), ctx: { projects, dashboardsOf(projectId) → Promise<[{id,title}]> }
 *   sources: 값 칸이 넣을 수 있는 값 { '$': 받은 것, 앞 노드 id: 그 출력 } (FlowEditor sourcesFor, sample = 마지막 실행 값)
 *   setBlock(이유|''): 저장·닫기를 막을 이유 (칸 정리의 빈·겹친 이름). FlowEditor가 한 번 막고 한 줄로 알림
 *   own: 이 노드의 마지막 출력 (가져오기 '만 남기기' 칸 고르기용, 인터넷 주소일 때)
 *   ctx.approvalOf(node) → { state:'ok'|'need', at? } · ctx.approve(nodeId) → Promise  (명령 실행 승인. 없으면 승인 칸 없음: 보드·읽기 전용)
 * 조사는 앞 빈칸 말의 받침으로 고름 (josa). 앞 빈칸이 비면 '이(가)' 꼴
 * 저장되는 config 형식은 그대로 (shared/workflow.mjs · flow.mjs 검사 기준). 시험이 찾는 칸은 data-field
 */
export const SAMPLE_PATHS = ['$.customers', '$.failedPayments', '$.byCustomer'];
const SAMPLE_WORD = fieldLabels.fetch.path.options; // 고객 목록 · 결제 실패 · 고객별 묶음
const FORMATS = fieldLabels['save.file'].format.options; // csv 엑셀 표 · json 데이터 파일 · md 문서 · txt 글
const FORMAT_TIP = { csv: '.csv', json: '.json', md: '.md', txt: '.txt' };
// 조건 '어떻게': 기준 뒤에 오는 말. 조사는 기준 말에 맞춤
export const OPS = { eq: '같으면', ne: '다르면', gt: '보다 크면', gte: '이상이면', lt: '보다 작으면', lte: '이하이면', contains: '포함하면', exists: '값이 있으면' };
const opLabel = (op, word) => (op === 'eq' || op === 'ne' ? `${josa(word, '과/와')} ${OPS[op]}` : op === 'contains' ? `${josa(word, '을/를')} ${OPS[op]}` : OPS[op]);

// 조건 기준 값 → 저장 값: 따옴표 = 글, 보통 십진수(앞자리 0 없음: 0 · 12 · -3.5) = 숫자, 나머지(007 · 1e3 · 0x10 · Infinity · true) = 글
const DEC = /^-?(0|[1-9]\d*)(\.\d+)?$/;
const parseRight = (s) => { const t = s.trim(); if (/^".*"$/.test(t)) return t.slice(1, -1); return DEC.test(t) ? +t : s; };
// 저장 값 → 칸에 보일 글: 숫자로 읽힐 글이면 따옴표
const showRight = (v) => (v === undefined ? '' : typeof v === 'string' ? (DEC.test(v.trim()) ? `"${v}"` : v) : typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v));
const tipOf = (type, key) => fieldLabels[type]?.[key]?.tip;
// 값 칸의 마지막 말 (조사 고르기용): 마지막이 칩이면 칩 이름, 글이면 그 글
const lastWord = (v, sources, expr) => { const g = parseRefs(String(v ?? ''), { expr }).at(-1); return !g ? '' : g.kind === 'ref' ? refLabel(g, { sources }) : g.text.trim(); };

// 문장 한 줄 / 글 조각 / 빈칸
const Line = ({ children, className = '', ...p }) => <div className={`nf-s ${className}`} {...p}>{children}</div>;
const W = ({ children }) => <span className="nf-w">{children}</span>;
const Keep = ({ children }) => <span className="nf-keep">{children}</span>; // 줄이 바뀌어도 함께 넘어가는 묶음
const Sel = ({ field, value, onChange, options, tip, disabled, label }) => (
  <select className="nf-b" data-field={field} aria-label={label} title={tip} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
    {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
  </select>
);
const Inp = ({ field, size = 8, tip, label, bad, ...p }) => <input className={`nf-b ${bad ? 'bad' : ''}`} data-field={field} aria-label={label} aria-invalid={bad ? true : undefined} title={bad || tip} style={{ width: `${size + 2}ch` }} {...p} />;
const Slot = ({ field, wide, children }) => <span className={`nf-slot ${wide ? 'wide' : ''}`} data-field={field}>{children}</span>;
// 자세히: … 아이콘을 누르면 아래 줄이 보임
function More({ children }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`nf-more ${open ? 'on' : ''}`} data-more aria-expanded={open} title="자세히" onClick={() => setOpen(!open)}><IconMore size={14} /></button>
    {open && <div className="nf-adv" data-adv>{children}</div>}
  </>;
}

function DashSelect({ ctx, projectId, value, onChange, none = '새 아티팩트' }) {
  const [list, setList] = useState([]);
  useEffect(() => { let on = true; setList([]); if (projectId && ctx.dashboardsOf) ctx.dashboardsOf(projectId).then((l) => on && setList(l)).catch(() => {}); return () => { on = false; }; }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const opts = { '': none, ...Object.fromEntries(list.map((d) => [d.id, d.title])), ...(value && !list.some((d) => d.id === value) ? { [value]: value } : {}) };
  return <Sel field="dashboardId" label="아티팩트" tip={tipOf('save.dashboard', 'dashboardId')} value={value || ''} disabled={!projectId} onChange={onChange} options={opts} />;
}
const projOpts = (ctx, none) => ({ '': none, ...Object.fromEntries((ctx.projects || []).map((p) => [p.id, p.name])) });

// 칸 정리 미리 보기: 객체·목록은 '이름: 값' 짧은 줄 (원래 글 그대로 안 보임)
const compact = (x, depth = 0) => {
  if (x === undefined) return '';
  if (x === null || typeof x !== 'object') return String(x);
  if (Array.isArray(x)) return depth ? `${x.length}개` : x.every((y) => y === null || typeof y !== 'object') ? x.slice(0, 5).join(', ') + (x.length > 5 ? ` 외 ${x.length - 5}개` : '') : `${x.length}개`;
  const e = Object.entries(x);
  return depth ? `${e.length}칸` : e.slice(0, 4).map(([k, v]) => `${k}: ${compact(v, 1)}`).join(' · ') + (e.length > 4 ? ` 외 ${e.length - 4}칸` : '');
};
// 글 + 값이 섞인 칸 ('결과: {{$}}'): 엔진은 객체를 JSON 글로 끼우지만 미리 보기는 조각마다 읽기 쉽게 (객체 = 이름: 값)
const mixedPreview = (v, evalOne) => {
  if (typeof v !== 'string') return null;
  const segs = parseRefs(v, { expr: true });
  if (segs.length < 2 || !segs.some((g) => g.kind === 'ref')) return null;
  return segs.map((g) => (g.kind === 'text' ? g.text : compact(evalOne(g.raw)))).join('');
};
// 칸 순서: config.map은 객체라 숫자 같은 이름("1" · "2024")이 앞으로 옮겨짐 → 화면이 마지막으로 본 순서를 노드별로 기억해 다시 열어도 같은 순서
const mapOrder = new Map(); // 노드 id → 이름 순서
let rowSeq = 0;
const newRow = (k, v) => ({ id: ++rowSeq, k, v });

// 칸 정리: 한 줄에 칸 하나 "[새 칸 이름] ← [값]" + 바로 아래 결과 미리 보기 (지금 받은 값으로 계산)
// 이름이 비거나 겹친 줄은 화면에 남겨 빨간 테두리 + 이유(풍선), 고칠 때까지 config에 안 넣고 저장·닫기를 막음 (setBlock)
function MapRows({ nodeId, map, onChange, sources, setBlock }) {
  const toRows = (m) => {
    const ents = Object.entries(m || {}), order = mapOrder.get(nodeId);
    if (order && order.length === ents.length && ents.every(([k]) => order.includes(k))) ents.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
    return ents.map(([k, v]) => newRow(k, v));
  };
  const [rows, setRows] = useState(() => toRows(map));
  const sent = useRef(JSON.stringify(map || {}));
  const mapKey = JSON.stringify(map || {});
  useEffect(() => { if (mapKey !== sent.current) { sent.current = mapKey; setRows(toRows(map)); } }, [mapKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = rows.map((r) => r.k.trim());
  const why = (i) => (!names[i] ? '이름이 비어 있음' : names.indexOf(names[i]) !== i || names.lastIndexOf(names[i]) !== i ? '같은 이름이 있음' : '');
  const err = names.some((k) => !k) ? '이름이 빈 칸이 있어요' : names.some((k, i) => names.indexOf(k) !== i) ? '같은 이름이 두 칸 있어요' : '';
  useEffect(() => { setBlock?.(err); }, [err]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setBlock?.(''), []); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (list) => {
    setRows(list);
    const ks = list.map((r) => r.k.trim());
    if (ks.some((k) => !k) || ks.some((k, i) => ks.indexOf(k) !== i)) return; // 고치는 중: 내보내지 않음
    mapOrder.set(nodeId, ks);
    const m = Object.fromEntries(list.map((r) => [r.k.trim(), r.v]));
    sent.current = JSON.stringify(m); onChange(m);
  };
  const edit = (id, patch) => put(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const free = () => { let n = rows.length + 1; while (names.includes(`칸${n}`)) n++; return `칸${n}`; };
  // 미리 보기: 엔진과 같은 식 계산 (받은 값 = sources.$.sample, 앞 노드 = 그 출력)
  const has = sources.$?.sample !== undefined;
  const nodes = Object.fromEntries(Object.entries(sources).filter(([k]) => k !== '$').map(([k, s]) => [k, s?.sample]));
  const val = (v) => { if (!has) return undefined; try { return evalExpr(v, { payload: sources.$.sample, nodes }); } catch { return undefined; } };
  const shown = (v) => mixedPreview(v, val) ?? compact(val(v));
  return (
    <div className="nf-map">
      {rows.map((r, i) => (
        <Line key={r.id} data-map-row={i}>
          <Inp field="map-name" size={8} label="새 칸 이름" bad={why(i)} value={r.k} onChange={(e) => edit(r.id, { k: e.target.value })} />
          <W>←</W>
          {typeof r.v === 'string' ? <Slot wide><ValueField value={r.v} expr sources={sources} placeholder="값" onChange={(x) => edit(r.id, { v: x })} /></Slot>
            : <input className="nf-b" value={JSON.stringify(r.v)} disabled title="고급 편집에서 고치기" />}
          <button type="button" className="nf-x" title="이 칸 빼기" onClick={() => put(rows.filter((x) => x.id !== r.id))}><IconX size={11} /></button>
        </Line>
      ))}
      {err && <div className="nf-err" data-map-err title="고칠 때까지 반영 안 됨">{err}</div>}
      <button type="button" className="nf-link nf-add" data-map-add onClick={() => put([...rows, newRow(free(), '$')])}><IconPlus size={11} />칸</button>
      {rows.length > 0 && (
        <div className="nf-preview" data-map-preview title={has ? '지금 받은 값으로 만든 결과' : '실행하면 결과가 보임'}>
          <table><thead><tr>{rows.map((r) => <th key={r.id}>{r.k}</th>)}</tr></thead>
            <tbody><tr>{rows.map((r) => { const x = shown(r.v); return <td key={r.id} title={x}>{has ? (x.length > 60 ? x.slice(0, 60) + '…' : x) : '–'}</td>; })}</tr></tbody></table>
        </div>
      )}
    </div>
  );
}

// 조건 기준 값: 치는 동안은 글자 그대로, 칸을 벗어날 때 정함. 고치지 않고 벗어나면 그대로 (값이 바뀌지 않음)
function RightValue({ value, onCommit, onWord }) {
  const [raw, setRaw] = useState(showRight(value));
  const shown = useRef(showRight(value));
  useEffect(() => { const s = showRight(value); if (s !== shown.current) { shown.current = s; setRaw(s); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onWord?.(raw.replace(/^"|"$/g, '')); }, [raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => { if (raw === shown.current) return; const v = parseRight(raw); shown.current = showRight(v); setRaw(shown.current); onCommit(v); };
  return <Inp field="right" size={6} label="기준" tip='숫자(0 · 12 · -3.5)는 숫자로 비교 · 글자로 비교하려면 "10"처럼 따옴표' value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />;
}

// 정해진 시간: 반복 방식을 바꿔도 다른 쪽 값(시각·간격)은 기억했다가 돌아오면 그대로. 빈 칸은 저장하지 않고 빨간 테두리
function Schedule({ c, set }) {
  const memo = useRef({ at: c.at || '09:00', hours: c.hours || 6, days: c.days || [1] });
  const [atRaw, setAtRaw] = useState(c.at || ''), [hRaw, setHRaw] = useState(c.hours ?? '');
  useEffect(() => { if (c.days?.length) memo.current.days = c.days; }, [c.days]);
  useEffect(() => { if (c.at) { memo.current.at = c.at; setAtRaw(c.at); } if (c.hours) { memo.current.hours = c.hours; setHRaw(c.hours); } }, [c.at, c.hours]);
  const mode = c.mode || 'daily';
  return (
    <Line>
      <Sel field="mode" label="반복" tip="앱이 켜져 있을 때만 돎. 머리의 켜짐/꺼짐으로 예약을 켬" value={mode} options={fieldLabels['trigger.schedule'].mode.options}
        onChange={(v) => set(v === 'daily' ? { mode: 'daily', at: memo.current.at } : v === 'weekly' ? { mode: 'weekly', days: memo.current.days, at: memo.current.at } : { mode: 'every', hours: memo.current.hours })} />
      {mode === 'weekly' && <span className="nf-days" data-field="days">{[...'일월화수목금토'].map((n, i) => { const on = (c.days || []).includes(i);
        return <button key={i} type="button" className={`nf-day ${on ? 'on' : ''}`} aria-pressed={on} data-day={i} title={n + '요일'}
          onClick={() => { const cur = c.days || []; const days = on ? cur.filter((x) => x !== i) : [...cur, i].sort(); if (days.length) set({ mode: 'weekly', days, at: c.at || memo.current.at }); }}>{n}</button>; })}</span>}
      {mode === 'every'
        ? <Keep><Inp field="hours" type="number" min="1" max="168" size={4} label="간격(시간)" tip={tipOf('trigger.schedule', 'hours')} bad={hRaw === '' ? '간격을 정하세요' : ''} value={hRaw}
            onChange={(e) => { const t = e.target.value; setHRaw(t); if (t !== '') { const h = Math.round(+t); memo.current.hours = h; set({ mode: 'every', hours: h }); } }} /><W>시간마다 시작</W></Keep>
        : <Keep><Inp field="at" type="time" size={7} label="시각" bad={atRaw === '' ? '시각을 정하세요' : ''} value={atRaw}
            onChange={(e) => { const t = e.target.value; setAtRaw(t); if (t) { memo.current.at = t; set(mode === 'weekly' ? { mode: 'weekly', days: c.days || memo.current.days, at: t } : { mode: 'daily', at: t }); } }} /><W>에 시작</W></Keep>}
    </Line>
  );
}

// 명령 승인: 승인 안 됐거나 바뀐 명령 = '승인 필요' + '승인' → 그 자리에서 정확한 명령을 보여 주고 확인 (window.confirm 없음)
const fmtAt = (iso) => { const d = new Date(iso), p = (x) => String(x).padStart(2, '0'); return isNaN(d) ? '' : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function Approval({ node, c, ctx }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ap = ctx.approvalOf?.(node);
  const cmdKey = `${c.cmd || ''}\n${c.cwd || ''}\n${c.timeoutSec || ''}`;
  useEffect(() => { setAsk(false); setErr(''); }, [cmdKey]);
  if (!ap || !ctx.approve || !String(c.cmd || '').trim()) return null;
  if (ap.state === 'ok') return <div className="nf-appr-row"><span className="nf-appr ok" data-approval="ok" title={ap.at ? `승인 ${fmtAt(ap.at)}` : '승인됨'}><IconCheck size={12} />승인됨</span></div>;
  const yes = async () => {
    setBusy(true); setErr('');
    try { await ctx.approve(node.id); setAsk(false); } catch (e) { setErr(e?.reason || '승인하지 못했어요.'); }
    setBusy(false);
  };
  return <>
    <div className="nf-appr-row">
      <span className="nf-appr need" data-approval="need" title="처음이거나 바뀐 명령은 승인해야 실행됨">승인 필요</span>
      {!ask && <button type="button" className="aw-btn pri" data-approve onClick={() => setAsk(true)}>승인</button>}
    </div>
    {ask && (
      <div className="nf-confirm" data-approve-box>
        <pre data-approve-cmd>{c.cmd}</pre>
        {c.cwd && <div className="nf-confirm-cwd" title="폴더"><IconFolder size={13} />{c.cwd}</div>}
        {ap.scripts?.map((f) => <div key={f} className="nf-confirm-cwd" data-approve-script title="스크립트 내용까지 승인 (내용이 바뀌면 다시 승인)"><IconFile size={13} />{f}</div>)}
        {ap.detached && <div className="nf-err nf-warn" data-approve-warn title="Start-Process·start·Start-Job 등으로 따로 띄운 프로그램은 부모 명령과 떨어져 돌아서, 시간 초과·중지 때 Acora가 끄지 못할 수 있어요.">따로 띄우는 프로그램은 시간 초과 때 같이 꺼지지 않을 수 있어요.</div>}
        {err && <div className="nf-err" data-approve-err>{err}</div>}
        <div className="nf-confirm-acts">
          <button type="button" className="aw-btn" data-approve-no disabled={busy} onClick={() => setAsk(false)}>취소</button>
          <button type="button" className="aw-btn pri" data-approve-yes disabled={busy} onClick={yes}><IconCheck size={13} />확인</button>
        </div>
      </div>
    )}
  </>;
}

export default function NodeForm({ node, cfg, set, ctx = {}, sources = {}, setBlock, own }) {
  const c = cfg || {};
  const up = (patch) => set({ ...c, ...patch });
  const drop = (k) => { const x = { ...c }; delete x[k]; return x; };
  const opt = (k, v) => (v === '' || v === undefined ? set(drop(k)) : up({ [k]: v })); // 비우면 칸을 뺌 (선택 칸)
  const fetchMemo = useRef({ http: c.mode === 'http' ? { url: c.url, pick: c.pick } : { url: 'https://' }, sample: c.mode !== 'http' ? { path: c.path, pick: c.pick } : { path: SAMPLE_PATHS[1] } }); // 가져오기: 방식별 값 기억
  const [rightWord, setRightWord] = useState(showRight(c.right));
  const T = node.type;
  const contentWord = lastWord(c.content, sources, true);
  const content = () => <Slot field="content"><ValueField value={typeof c.content === 'string' ? c.content : ''} expr sources={sources} placeholder="받은 내용" onChange={(v) => opt('content', v)} /></Slot>;
  switch (T) {
    case 'trigger.manual':
      return <div className="nf"><Line title="머리의 '지금 실행' 버튼"><W>실행 버튼을 누르면 시작</W></Line></div>;
    case 'trigger.schedule':
      return <div className="nf"><Schedule c={c} set={set} /></div>;
    case 'fetch': {
      // '만 남기기' 고르기 나무: 예시 데이터 = 고른 부분의 값, 인터넷 주소 = 마지막 출력 (이미 남긴 칸이 있으면 출력이 그 안이라 나무 없음)
      const samplePath = c.path && parsePath(c.path) ? c.path : null;
      const pickData = c.mode === 'http' ? (c.pick ? undefined : own) : samplePath ? getPath(SAMPLE, samplePath) : undefined;
      const switchMode = (v) => {
        const m = fetchMemo.current, was = c.mode === 'http' ? 'http' : 'sample';
        m[was] = was === 'http' ? { url: c.url, pick: c.pick } : { path: c.path, pick: c.pick };
        const keep = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== ''));
        set(v === 'sample' ? { mode: 'sample', path: SAMPLE_PATHS[1], ...keep(m.sample) } : { mode: 'http', url: 'https://', ...keep(m.http) });
      };
      return (
        <div className="nf">
          <Line>
            <Sel field="mode" label="어디서" value={c.mode || 'sample'} options={{ http: '인터넷 주소', sample: '예시 데이터' }} onChange={switchMode} />
            {c.mode === 'http'
              ? <Slot field="url" wide><ValueField value={c.url || ''} sources={sources} placeholder="https://" onChange={(url) => up({ url })} /></Slot>
              : <Sel field="path-pick" label="가져올 부분" tip={tipOf(T, 'path')} value={c.path || ''} onChange={(path) => up({ path })}
                  options={{ ...SAMPLE_WORD, ...(c.path && !SAMPLE_WORD[c.path] ? { [c.path]: pathChips(c.path)?.map((x) => x.word).join(' › ') || c.path } : {}) }} />}
            <W>에서 가져오기</W>
            <More>
              {c.mode !== 'http' && <Line title={tipOf(T, 'path')}>
                {pathChips(c.path || '') ? <Slot field="path"><PathField value={c.path || ''} data={SAMPLE} clear={false} label="가져올 부분" onChange={(path) => up({ path })} /></Slot>
                  : <Slot field="path" wide><ValueField value={c.path || ''} sources={sources} onChange={(path) => up({ path })} /></Slot>}
                <W>가져오기</W></Line>}
              <Line title={tipOf(T, 'pick')}>
                <Slot field="pick"><PathField value={c.pick || ''} data={pickData} label="일부만 남기기" onChange={(v) => opt('pick', v)} /></Slot>
                <W>만 남기기</W></Line>
            </More>
          </Line>
        </div>
      );
    }
    case 'map':
      return <div className="nf"><MapRows nodeId={node.id} map={c.map} onChange={(map) => up({ map })} sources={sources} setBlock={setBlock} /></div>;
    case 'condition': {
      const left = typeof c.left === 'string' ? c.left : c.left === undefined ? '$' : JSON.stringify(c.left);
      const lw = lastWord(left, sources, true), op = c.op || 'eq';
      const opts = Object.fromEntries(Object.keys(OPS).map((k) => [k, opLabel(k, rightWord)]));
      return (
        <div className="nf">
          <Line className="nf-cond">
            <Slot field="left"><ValueField value={left} expr sources={sources} onChange={(v) => up({ left: v })} /></Slot>
            <Keep>
              <W>{josa(lw, '이/가')}</W>
              {op !== 'exists' && <RightValue value={c.right} onWord={setRightWord} onCommit={(right) => up({ right })} />}
              <Sel field="op" label="어떻게" value={op} options={opts} onChange={(v) => (v === 'exists' ? set({ ...drop('right'), op: 'exists' }) : up({ op: v, right: c.right ?? 0 }))} />
            </Keep>
          </Line>
          <div className="nf-ports" title="맞으면 '맞음' 길, 아니면 '아님' 길로 이어짐 (캔버스의 출력 두 개)"><span className="nf-port">맞음 →</span><span className="nf-port">아님 →</span></div>
        </div>
      );
    }
    case 'agent':
      return (
        <div className="nf">
          <Line>
            <Sel field="projectId" label="맡길 agent" value={c.projectId || ''} options={projOpts(ctx, 'agent 고르기')} onChange={(projectId) => up({ projectId })} />
            <W>에게 맡기기</W>
            <More>
              <Line title={tipOf(T, 'timeoutSec')}><W>최대</W><Inp field="timeoutSec" type="number" min="10" max="3600" size={5} label="최대 기다림(초)" value={c.timeoutSec ?? ''}
                onChange={(e) => opt('timeoutSec', e.target.value === '' ? '' : Math.round(+e.target.value))} /><W>초 기다리기</W></Line>
            </More>
          </Line>
          <div className="nf-big" data-field="prompt" title={tipOf(T, 'prompt')}><ValueField value={c.prompt || ''} multiline sources={sources} placeholder="할 일" onChange={(prompt) => up({ prompt })} /></div>
        </div>
      );
    case 'save.dashboard': {
      const dataAdd = c.mode === 'data-add'; // 데이터에 추가: 고른 아티팩트의 데이터 칸에 행 추가 (기준 칸이 같은 행은 건너뜀)
      return (
        <div className="nf">
          <Line>
            {content()}<W>{josa(contentWord, '을/를')}</W>
            <Keep><Sel field="projectId" label="agent" value={c.projectId || ''} options={projOpts(ctx, 'agent 고르기')} onChange={(projectId) => set({ ...drop('dashboardId'), projectId })} /><W>의</W></Keep>
            <Keep><DashSelect ctx={ctx} projectId={c.projectId} value={c.dashboardId} none={dataAdd ? '아티팩트 고르기' : '새 아티팩트'} onChange={(v) => (v ? up({ dashboardId: v }) : set(drop('dashboardId')))} /><W>에</W></Keep>
            <Sel field="mode" label="저장 방식" value={dataAdd ? 'data-add' : 'html'} options={fieldLabels['save.dashboard'].mode.options}
              onChange={(m) => { if (m === 'data-add') up({ mode: m }); else { const x = drop('mode'); delete x.key; set(x); } }} />
          </Line>
          {dataAdd
            ? <Line title={tipOf(T, 'key')}><W>기준 칸</W><Inp field="key" size={12} label="기준 칸" tip={tipOf(T, 'key')} maxLength={60} value={c.key || ''} onChange={(e) => opt('key', e.target.value)} /></Line>
            : <Line><W>제목</W><Inp field="title" size={18} label="제목" maxLength={80} value={c.title || ''} onChange={(e) => up({ title: e.target.value })} /></Line>}
        </div>
      );
    }
    case 'save.file': {
      const fmt = c.format || 'csv';
      return (
        <div className="nf">
          <Line>
            {content()}<W>{josa(contentWord, '을/를')}</W>
            <Keep><Sel field="format" label="형식" tip={`파일 종류: ${FORMAT_TIP[fmt]}`} value={fmt} options={FORMATS} onChange={(format) => up({ format })} /><W>{josa(FORMATS[fmt], '으로/로')} 저장,</W></Keep>
            <Keep><W>이름</W><Inp field="name" size={12} label="파일 이름" tip={tipOf(T, 'name')} maxLength={60} value={c.name || ''} onChange={(e) => up({ name: e.target.value })} /></Keep>
          </Line>
        </div>
      );
    }
    case 'command':
      return (
        <div className="nf">
          <Line className="nf-cmd">
            <Slot field="cmd" wide><textarea className={`nf-code ${c.cmd && String(c.cmd).trim() ? '' : 'bad'}`} aria-label="명령" title={tipOf(T, 'cmd')} spellCheck={false}
              rows={Math.min(8, Math.max(1, String(c.cmd || '').split('\n').reduce((k, l) => k + Math.max(1, Math.ceil(l.length / 30)), 0)))} placeholder="명령" value={c.cmd || ''} onChange={(e) => up({ cmd: e.target.value })} /></Slot>
            <Keep><W>실행</W>
              <More>
                <Line title={tipOf(T, 'cwd')}><W>폴더</W><Inp field="cwd" size={26} label="폴더" placeholder="기본" value={c.cwd || ''} onChange={(e) => opt('cwd', e.target.value)} /></Line>
                <Line title={tipOf(T, 'timeoutSec')}><W>최대</W><Inp field="timeoutSec" type="number" min="1" max="3600" size={5} label="최대 시간(초)" placeholder="120" value={c.timeoutSec ?? ''}
                  onChange={(e) => opt('timeoutSec', e.target.value === '' ? '' : Math.round(+e.target.value))} /><W>초</W></Line>
              </More></Keep>
          </Line>
          <Approval node={node} c={c} ctx={ctx} />
        </div>
      );
    case 'notify':
      return (
        <div className="nf">
          <Line><W>알림:</W></Line>
          <div className="nf-big" data-field="message" title={tipOf(T, 'message')}><ValueField value={c.message || ''} multiline sources={sources} placeholder="받은 내용 그대로" onChange={(message) => set(message ? { ...c, message } : drop('message'))} /></div>
        </div>
      );
    default:
      return null;
  }
}
