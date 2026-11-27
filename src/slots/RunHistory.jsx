import React, { useEffect, useMemo, useState } from 'react';
import * as Icons from './icons.jsx';
import { IconRefresh, IconCopy, IconInto, IconOutOf, IconCheck, IconX, IconPlay } from './icons.jsx';
import { uiOf, summaryText } from './nodeCatalog.js';
import { plainError } from '../../shared/workflow.mjs';
import { ICONS as PICK_ICONS } from './NodePicker.jsx';
import ChatMessage from './ChatMessage.jsx';
import './runHistory.css';
import './workflowExtra.css';

/**
 * 실행 기록 화면 (n8n 실행 목록·로그 화면의 배치만 참고, 코드·문구는 안 씀)
 * 왼쪽 = 실행 목록, 오른쪽 = 머리(시각·결과·다시 실행·편집기에서 고치기) + 캔버스(선택) + 단계 목록 + 고른 단계의 받은 것/내놓은 것
 * props
 *   runs            [{ id, at, trigger, status:'running'|'waiting'|'ok'|'error', steps:[{ node, type, status, in, out, error, ms, at, port?, log? }], ms, error? }]
 *                   log = agent 단계가 한 일 [{kind, name?, summary}] → 내놓은 것 칸 '자세히'
 *                   GET /api/workflows/:id/runs 의 runs 그대로 (최신이 앞)
 *   flow            { nodes, edges } 지금 연결도 (단계 이름·요약에 씀. 지운 노드는 종류 이름으로)
 *   selectedRunId?  고른 실행 id (없으면 안에서 기억, 처음엔 맨 위)
 *   onSelectRun(id) 실행을 고를 때
 *   onRerun(runId)  다시 실행 버튼
 *   onDebugInEditor(run) 편집기에서 고치기 버튼
 *   renderCanvas?(run) => ReactNode  읽기 전용 연결도 등 (없으면 칸 없음)
 *   loading?        목록 불러오는 중
 */

// 이 파일 전용 아이콘 (icons.jsx와 같은 모양: 24 격자, currentColor 선 1.6)
const I = ({ size = 14, children }) => (
  <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IconHistory = (p) => <I {...p}><path d="M4 12a8 8 0 1 0 2.3-5.7" /><polyline points="4 4 4 9 9 9" /><polyline points="12 8 12 12 15 14" /></I>;
const IconWrench = (p) => <I {...p}><path d="M14.5 5.5a4 4 0 0 0 4.9 4.9L20 11l-9 9a2.1 2.1 0 0 1-3-3l9-9 .6.6" /><path d="M14.5 5.5L17 3l1 3 3 1-2.5 2.5" /></I>;

const pad = (x) => String(x).padStart(2, '0');
const fmtAt = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtMs = (ms) => {
  if (typeof ms !== 'number') return '';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}초`;
  return `${Math.floor(ms / 60000)}분 ${Math.round((ms % 60000) / 1000)}초`;
};
const STATUS_WORD = { ok: '성공', error: '실패', running: '실행 중', waiting: '승인 대기', cancelled: '취소' }; // waiting = 실행 중 도구 승인 대기 (WorkflowTab이 맨 위에 붙임)
const live = (r) => r.status === 'running' || r.status === 'waiting';

// 단계 → 아이콘·이름·요약 (지운 노드여도 종류로 표시)
function stepUi(step, flow) {
  const node = flow?.nodes?.find((n) => n.id === step.node);
  const ui = uiOf(step.type || node?.type);
  return { Ic: Icons[`Icon${ui.icon}`] || PICK_ICONS[ui.icon] || Icons.IconBox, label: ui.label, tip: [summaryText(node), step.node].filter(Boolean).join(' · ') };
}

// 실행 기록 값(잘린 JSON 글) → 표
const parse = (s) => { if (s === undefined || s === null) return null; try { return { v: JSON.parse(s) }; } catch { return { raw: String(s) }; } };
const short = (x) => { const s = typeof x === 'string' ? x : JSON.stringify(x); return s.length > 120 ? s.slice(0, 120) + '…' : s; };
const full = (x) => (x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
function kvRows(v, depth = 0, out = []) {
  for (const [k, x] of Array.isArray(v) ? v.map((y, i) => [String(i + 1), y]) : Object.entries(v)) {
    if (out.length >= 300) break;
    const nest = x !== null && typeof x === 'object';
    out.push({ k, depth, v: nest ? (Array.isArray(x) ? `${x.length}개` : '') : x, nest });
    if (nest && depth < 6) kvRows(x, depth + 1, out);
  }
  return out;
}
function DataTable({ v }) {
  if (v === null || typeof v !== 'object') return <div className="rh-kv"><div className="rh-kv-r one"><span className="rh-kv-v">{v === null ? 'null' : short(v)}</span></div></div>;
  const flat = Array.isArray(v) && v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x));
  if (flat) {
    const cols = [...new Set(v.flatMap((r) => Object.keys(r)))].slice(0, 12);
    return (
      <div className="rh-table"><table>
        <thead><tr><th className="rh-num">#</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{v.slice(0, 100).map((r, i) => <tr key={i}><td className="rh-num">{i + 1}</td>{cols.map((c) => <td key={c} title={full(r[c])}>{r[c] === undefined ? '' : short(r[c])}</td>)}</tr>)}</tbody>
      </table>{v.length > 100 && <div className="rh-more-rows">+{v.length - 100}</div>}</div>
    );
  }
  return <div className="rh-kv">{kvRows(v).map((r, i) => (
    <div key={i} className={`rh-kv-r ${r.nest ? 'nest' : ''}`} style={{ paddingLeft: 10 + r.depth * 16 }}>
      <span className="rh-kv-k">{r.k}</span><span className="rh-kv-v" title={r.nest ? '' : full(r.v)}>{r.nest ? r.v : r.v === null ? 'null' : short(r.v)}</span>
    </div>))}</div>;
}

// 명령 실행 단계의 결과 { exitCode, stdout, stderr } → 코드 칩 + 출력 글 + 오류 글(경고 색). 모양이 다르면 null (부르는 쪽이 보통 표로)
export const isCommandOut = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && 'exitCode' in v && ('stdout' in v || 'stderr' in v);
export function CommandOut({ v }) {
  if (!isCommandOut(v)) return null;
  const ok = v.exitCode === 0, out = String(v.stdout ?? ''), err = String(v.stderr ?? '');
  const cut = (t) => (t.length > 20000 ? t.slice(0, 20000) + '\n…' : t);
  return (
    <div className="cmd-out" data-cmd-out>
      <span className={`cmd-exit ${ok ? 'ok' : 'bad'}`} data-exit={String(v.exitCode)} title={ok ? '정상 종료' : '오류로 끝남'}>코드 {String(v.exitCode ?? '-')}</span>
      {out && <pre className="cmd-pre" data-stdout>{cut(out)}</pre>}
      {err && <pre className="cmd-pre cmd-err" data-stderr title="오류 출력">{cut(err)}</pre>}
      {!out && !err && <div className="cmd-none" title="출력 없음">–</div>}
    </div>
  );
}

// 받은 것 / 내놓은 것 칸
function IoPane({ kind, step }) {
  const Ic = kind === 'in' ? IconInto : IconOutOf;
  const val = kind === 'in' ? step.in : step.out;
  const p = val === 'null' && kind === 'in' ? null : parse(val);
  const err = kind === 'out' && step.status === 'error';
  const text = p ? p.raw ?? JSON.stringify(p.v, null, 2) : '';
  const count = p && 'v' in p && Array.isArray(p.v) ? `${p.v.length}개` : '';
  return (
    <section className="rh-io" data-io={kind}>
      <div className="rh-io-h">
        <Ic size={14} /><span>{kind === 'in' ? '받은 것' : '내놓은 것'}</span>
        {count && <span className="rh-count">{count}</span>}
        {p && <button className="rh-ib rh-io-copy" title="복사" aria-label="복사" onClick={() => navigator.clipboard?.writeText(text).catch(() => {})}><IconCopy size={13} /></button>}
      </div>
      <div className="rh-io-b">
        {err && <>
          <div className="rh-err" data-err-line>{plainError(step.error)}</div>
          <details className="rh-details"><summary>자세히</summary><pre className="rh-pre">{step.error}</pre></details>
        </>}
        {kind === 'out' && step.log?.length > 0 && ( /* agent 단계가 한 일 요약 [{kind, name?, summary}] (출력 밖, 서버 run.steps[].log) */
          <details className="rh-details" data-agent-log><summary>자세히</summary>
            <pre className="rh-pre">{step.log.map((x) => (x.name ? `${x.name} · ${x.summary || ''}` : x.summary || '')).join('\n')}</pre></details>
        )}
        {p ? ('v' in p ? (isCommandOut(p.v) ? <CommandOut v={p.v} /> : <DataTable v={p.v} />)
          : kind === 'out' && step.type === 'agent' && /```ui|!\[[^\]]*\]\(media:/.test(text) ? <div className="rh-md" data-rh-ui><ChatMessage msg={{ id: `rh-${step.node}`, authorType: 'agent', text: text.slice(0, 40000) }} /></div> /* H1: 생성형 UI가 든 agent 답 */
          : <pre className="rh-pre">{text.length > 20000 ? text.slice(0, 20000) + '\n…' : text}</pre>)
          : !err && <div className="rh-io-empty" title={kind === 'in' ? '시작 단계' : '값 없음'}><Ic size={24} /></div>}
      </div>
    </section>
  );
}

export default function RunHistory({ runs = [], flow, selectedRunId, onSelectRun, onRerun, onDebugInEditor, renderCanvas, loading }) {
  const [ownSel, setOwnSel] = useState(null);
  const selId = selectedRunId ?? ownSel;
  const run = runs.find((r) => r.id === selId) || runs[0] || null;
  const steps = run?.steps || [];

  // 단계 고르기: 실행이 바뀌면 실패한 단계(없으면 마지막 단계)를 먼저
  const [stepIdx, setStepIdx] = useState(-1);
  useEffect(() => {
    const e = steps.findIndex((s) => s.status === 'error');
    setStepIdx(e >= 0 ? e : steps.length - 1);
  }, [run?.id, steps.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = steps[stepIdx] || null;

  const pick = (id) => { setOwnSel(id); onSelectRun?.(id); };

  // 실패 줄에 보일 단계 이름
  const failLabel = useMemo(() => {
    const m = {};
    for (const r of runs) {
      if (r.status !== 'error') continue;
      const s = (r.steps || []).find((x) => x.status === 'error');
      m[r.id] = s ? stepUi(s, flow).label : plainError(r.error);
    }
    return m;
  }, [runs, flow]);

  if (!runs.length) {
    return <div className={`rh-empty ${loading ? 'rh-loading' : ''}`} title={loading ? '불러오는 중' : '실행 기록 없음'}><IconHistory size={40} /></div>;
  }

  return (
    <div className="rh">
      <ul className="rh-list" role="listbox" aria-label="실행 기록">
        {runs.map((r) => (
          <li key={r.id} role="option" aria-selected={r.id === run?.id} data-run={r.id}
            className={`rh-row ${r.status} ${r.id === run?.id ? 'on' : ''}`} title={STATUS_WORD[r.status] || r.status}
            tabIndex={0} onClick={() => pick(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(r.id); } }}>
            <span className="rh-bar" />
            <span className="rh-row-main">
              <span className="rh-row-top"><span className="rh-time">{fmtAt(r.at)}</span><span className="rh-dur">{live(r) ? '…' : fmtMs(r.ms)}</span></span>
              {r.status === 'error' && <span className="rh-row-fail">{failLabel[r.id]}</span>}
            </span>
          </li>
        ))}
      </ul>

      {run && (
        <div className="rh-detail">
          <div className="rh-head">
            <span className="rh-head-time">{fmtAt(run.at)}</span>
            <span className={`rh-status ${run.status}`}>{STATUS_WORD[run.status] || run.status}</span>
            {!live(run) && <span className="rh-head-dur">{fmtMs(run.ms)}</span>}
            <span className="rh-head-sp" />
            <button className="rh-ib rh-rerun" title="다시 실행" aria-label="다시 실행" disabled={live(run)} onClick={() => onRerun?.(run.id)}><IconRefresh size={15} /></button>
            <button className="rh-btn rh-debug" title="이 실행의 값으로 편집기 열기" onClick={() => onDebugInEditor?.(run)}><IconWrench size={14} />편집기에서 고치기</button>
          </div>

          {renderCanvas && <div className="rh-canvas">{renderCanvas(run)}</div>}

          <div className="rh-body">
            {run.error && !steps.length && <div className="rh-err rh-run-err" data-err-line>{plainError(run.error)}
              <details className="rh-details"><summary>자세히</summary><pre className="rh-pre">{run.error}</pre></details></div>}

            {steps.length > 0 && (
              <ol className="rh-steps" aria-label="단계">
                {steps.map((s, i) => {
                  const u = stepUi(s, flow);
                  return (
                    <li key={i} data-step={s.node} className={`rh-step ${s.status} ${i === stepIdx ? 'on' : ''}`} title={u.tip} tabIndex={0}
                      onClick={() => setStepIdx(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setStepIdx(i); } }}>
                      <span className="rh-step-ic"><u.Ic size={14} /></span>
                      <span className="rh-step-label">{u.label}</span>
                      <span className={`rh-mark ${s.status}`} title={STATUS_WORD[s.status] || s.status}>{s.status === 'error' ? <IconX size={12} /> : <IconCheck size={12} />}</span>
                      <span className="rh-step-ms">{fmtMs(s.ms)}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {step && (
              <div className="rh-ios" key={`${run.id}:${stepIdx}`}>
                <IoPane kind="in" step={step} />
                <IoPane kind="out" step={step} />
              </div>
            )}

            {live(run) && !steps.length && <div className="rh-io-empty" title={STATUS_WORD[run.status]}><IconPlay size={24} /></div>}
          </div>
        </div>
      )}
    </div>
  );
}
