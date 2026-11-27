import React, { useCallback, useEffect, useState } from 'react';
import { api, q, uiHeaders, when } from '../slots/awUtil.js';
import { IconPlus, IconBack, IconTrash, IconX, IconShield, IconRefresh } from '../slots/icons.jsx';
import { PERM_LABEL, SENSITIVE_PERMS } from '../../shared/appRules.mjs';
import { HIDDEN_APPS } from './AppSwitcher.jsx';
import './appManage.css';

/**
 * App 관리 화면 (앱 규격 v0 L4·L5, 5·7·8절): 설치한 앱 목록(켜기·끄기) → 상세(권한·agent 고르기·활동 기록·삭제) · 믿은 게시자 · [추가] 설치(zip·GitHub·내 폴더)
 * 바꾸는 요청은 모두 사람 전용 API (화면 비밀값 머리). 설치 순서: 검사 → [처음 게시자] 신뢰 창 → 권한 동의 창(+agent 고르기) → 설치
 * selector: [data-app-manage-list] [data-app-row=<id>] [data-app-toggle=<id>] [data-app-add] [data-publisher=<이름>] [data-publisher-remove]
 *   상세 [data-app-detail=<id>] [data-app-back] [data-perm=<권한>] [data-perm-toggle=<권한>] [data-agent=<id|*>] [data-activity=<type>] [data-app-uninstall] [data-app-uninstall-yes] [data-app-update]
 *   설치 [data-install] [data-install-tab=zip|github|local] [data-install-file] [data-install-gh] [data-install-path] [data-install-check] [data-trust] [data-trust-ok]
 *        [data-consent] [data-consent-perm=<권한>] [data-consent-ok] [data-install-msg]
 */
const SOURCE = { official: 'Acora 공식', github: 'GitHub, 검증 안 됨', zip: 'zip, 검증 안 됨', local: '내 폴더, 개발 중' };
const ERR = {
  PUBLISHER_UNTRUSTED: '게시자를 믿을지 먼저 정해 주세요', APP_EXISTS: '이미 설치된 버전이에요', OFFICIAL_ID: '공식 앱과 같은 id예요', STAGE_EXPIRED: '시간이 지났어요. 다시 검사해 주세요',
  GITHUB_NOT_FOUND: '저장소를 찾지 못했어요 (공개 저장소만)', GITHUB_PATH_NOT_FOUND: '저장소에 그 폴더가 없어요', INVALID_GITHUB_URL: 'owner/repo 형식이어야 해요',
  INVALID_ZIP: 'zip 파일을 읽지 못했어요', PACKAGE_TOO_LARGE: '20MB를 넘어요', TOO_MANY_FILES: '파일이 너무 많아요', DESKTOP_ONLY: '바탕화면 앱에서만 할 수 있어요',
};
const msgOf = (e) => e.reason || ERR[e.message] || e.message;
const enc = encodeURIComponent;
const human = async (method, url, body) => api(method, url, body, await uiHeaders()); // 사람 전용 API
const canLocal = () => { try { return !!window.acoraDesktop || localStorage.getItem('acora.test') === '1'; } catch { return false; } };
const ACT = { install: '설치', update: '업데이트', uninstall: '삭제', enable: '켬', disable: '끔', grant: '권한 변경', agents: 'agent 변경', trust: '게시자 믿음', untrust: '게시자 믿음 지움', consent: '허락', use: '사용', limit: '하루 한도 넘음' };
const DECISION = { once: '이번만', always: '항상 허락', deny: '거절' };
const actText = (x) => [ACT[x.type] || x.type, x.version, x.permission && PERM_LABEL[x.permission], x.decision && DECISION[x.decision], x.method,
  x.added?.length ? '+' + x.added.map((n) => PERM_LABEL[n] || n).join(', ') : '', x.removed?.length ? '-' + x.removed.map((n) => PERM_LABEL[n] || n).join(', ') : '',
  x.publisher].filter(Boolean).join(' · ');

function Badge({ source }) { return <span className={`am-badge am-src-${source}`} data-source={source}>{SOURCE[source] || source}</span>; }
function AppIcon({ a }) {
  const [bad, setBad] = useState(false);
  return a.icon && !bad ? <img className="am-ico" src={a.icon} alt="" onError={() => setBad(true)} /> : <span className="am-ico am-ico-t">{(a.name || a.id).slice(0, 1)}</span>;
}
function Switch({ on, onChange, title, ...rest }) {
  return <button type="button" role="switch" aria-checked={!!on} className={`am-sw ${on ? 'on' : ''}`} title={title} aria-label={title}
    onClick={(e) => { e.stopPropagation(); onChange(!on); }} {...rest}><span /></button>;
}
function Modal({ title, onClose, children, ...rest }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bi" role="dialog" {...rest}>
        <div className="bi-head"><b>{title}</b><button className="bi-x" onClick={onClose} title="닫기"><IconX size={13} /></button></div>
        {children}
      </div>
    </div>
  );
}
// agent.talk 허락 대상: '*' = 전체 · [id] = 고른 agent만
function AgentPick({ agents, value, onChange }) {
  const all = value === '*', list = Array.isArray(value) ? value : [];
  return (
    <div className="am-agents" data-agent-pick>
      <label className="am-chk"><input type="checkbox" data-agent="*" checked={all} onChange={(e) => onChange(e.target.checked ? '*' : [])} />전체</label>
      {agents.map((g) => (
        <label key={g.id} className="am-chk"><input type="checkbox" data-agent={g.id} disabled={all} checked={all || list.includes(g.id)}
          onChange={(e) => onChange(e.target.checked ? [...list, g.id] : list.filter((x) => x !== g.id))} />{g.name}</label>
      ))}
    </div>
  );
}
const useAgents = (ME) => {
  const [agents, setAgents] = useState([]);
  useEffect(() => { api('GET', `/api/projects?${q(ME)}`).then((d) => setAgents((d.mine || []).map((x) => ({ id: x.id, name: x.name })))).catch(() => setAgents([])); }, [ME]);
  return agents;
};

// 권한 동의 창 (설치·업데이트 공용): 선언한 권한 + why, 기본 모두 허락. agent.talk면 agent 고르기 (외부 앱 기본 없음)
function ConsentDialog({ ME, app, source, permissions, added = [], warnings = [], okLabel, busy, msg, onCancel, onOk }) {
  const agents = useAgents(ME);
  const [on, setOn] = useState(() => permissions.map((p) => p.name));
  const [pick, setPick] = useState(source === 'official' ? '*' : []);
  return (
    <Modal title={`${app.name} ${app.version}`} onClose={onCancel} data-consent={app.id}>
      <div className="bi-body">
        <div className="am-line"><Badge source={source} /><span className="am-id">{app.id}</span></div>
        {warnings.map((w, i) => <div key={i} className="am-warn">{w}</div>)}
        {permissions.length === 0 ? <div className="am-muted">권한 없음</div> : permissions.map((p) => (
          <div key={p.name} className="am-perm">
            <label className="am-chk"><input type="checkbox" data-consent-perm={p.name} checked={on.includes(p.name)} onChange={(e) => setOn(e.target.checked ? [...on, p.name] : on.filter((x) => x !== p.name))} />
              <b>{PERM_LABEL[p.name] || p.name}</b>{SENSITIVE_PERMS.includes(p.name) && <span className="am-sens" title="민감 권한"><IconShield size={13} /></span>}
              {added.includes(p.name) && <span className="am-new">새 권한</span>}</label>
            <div className="am-why">{p.why}</div>
            {p.name === 'agent.talk' && on.includes('agent.talk') && <AgentPick agents={agents} value={pick} onChange={setPick} />}
          </div>
        ))}
        {msg && <div className="am-err" data-install-msg>{msg}</div>}
        <div className="bi-row am-end"><button className="aw-btn" onClick={onCancel}>취소</button>
          <button className="aw-btn pri" data-consent-ok disabled={busy} onClick={() => onOk({ permissions: on, agents: on.includes('agent.talk') ? pick : [] })}>{okLabel}</button></div>
      </div>
    </Modal>
  );
}

const readB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(f); });

// [추가]: 출처 고르기 → 검사 → 게시자 신뢰 → 권한 동의 → 설치
function InstallDialog({ ME, onClose, onDone }) {
  const [tab, setTab] = useState('zip');
  const [zip, setZip] = useState(null);
  const [gh, setGh] = useState('');
  const [dir, setDir] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [chk, setChk] = useState(null); // 검사 결과
  const [step, setStep] = useState('src'); // src → trust → consent
  const [trust, setTrust] = useState(false);

  const check = async () => {
    setBusy(true); setMsg(tab === 'github' ? 'GitHub에서 받는 중…' : '검사 중…');
    try {
      const body = tab === 'zip' ? { kind: 'zip', fileName: zip.name, data: zip.data } : tab === 'github' ? { kind: 'github', url: gh.trim() } : { kind: 'local', path: dir.trim() };
      const r = await human('POST', '/api/apps/_/install/check', body);
      setChk(r); setMsg(''); setStep(r.trusted ? 'consent' : 'trust');
    } catch (e) { setMsg(msgOf(e)); } finally { setBusy(false); }
  };
  const install = async ({ permissions, agents }) => {
    setBusy(true); setMsg('');
    try { const r = await human('POST', '/api/apps/_/install', { token: chk.token, trust, permissions, agents }); onDone(r.app); }
    catch (e) { setMsg(msgOf(e)); } finally { setBusy(false); }
  };

  if (step === 'trust') return (
    <Modal title="게시자 확인" onClose={onClose} data-trust={chk.publisher}>
      <div className="bi-body am-trust">
        <IconShield size={28} />
        <div className="am-pubname">{chk.publisher}</div>
        <Badge source={chk.source} />
        <div>이 게시자를 믿습니까?</div>
        <div className="bi-row am-end"><button className="aw-btn" onClick={onClose}>취소</button>
          <button className="aw-btn pri" data-trust-ok onClick={() => { setTrust(true); setStep('consent'); }}>믿음</button></div>
      </div>
    </Modal>
  );
  if (step === 'consent') return (
    <ConsentDialog ME={ME} app={chk.app} source={chk.source} permissions={chk.app.permissions} added={chk.existing ? chk.added : []} warnings={chk.warnings}
      okLabel={chk.existing ? '업데이트' : '설치'} busy={busy} msg={msg} onCancel={onClose} onOk={install} />
  );
  const tabs = [['zip', 'zip 파일'], ['github', 'GitHub'], ...(canLocal() ? [['local', '내 폴더']] : [])];
  const ready = tab === 'zip' ? !!zip : tab === 'github' ? !!gh.trim() : !!dir.trim();
  return (
    <Modal title="앱 추가" onClose={onClose} data-install>
      <div className="bi-tabs">{tabs.map(([k, t]) => <button key={k} className={tab === k ? 'on' : ''} data-install-tab={k} onClick={() => { setTab(k); setMsg(''); }}>{t}</button>)}</div>
      <div className="bi-body">
        {tab === 'zip' && <input type="file" accept=".zip" data-install-file onChange={async (e) => { const f = e.target.files[0]; setZip(f ? { name: f.name, data: await readB64(f) } : null); }} />}
        {tab === 'github' && <input className="bi-in" data-install-gh placeholder="owner/repo[/폴더][@브랜치]" title="https://github.com/… 주소도 됨. 설치 때 커밋에 고정" value={gh} onChange={(e) => setGh(e.target.value)} />}
        {tab === 'local' && <input className="bi-in" data-install-path placeholder="C:\…\my-app" title="이 폴더에서 바로 실행 (개발 모드)" value={dir} onChange={(e) => setDir(e.target.value)} />}
        {msg && <div className="am-err" data-install-msg>{msg}</div>}
        <div className="bi-row am-end"><button className="aw-btn pri" data-install-check disabled={busy || !ready} onClick={check}>검사</button></div>
      </div>
    </Modal>
  );
}

function AppDetail({ id, ME, onBack, onChanged }) {
  const agents = useAgents(ME);
  const [a, setA] = useState(null);
  const [acts, setActs] = useState([]);
  const [msg, setMsg] = useState('');
  const [del, setDel] = useState(false);
  const [upd, setUpd] = useState(false);
  const load = useCallback(async () => {
    try {
      const [d, l] = await Promise.all([api('GET', `/api/apps/${enc(id)}`), api('GET', `/api/apps/_/activity?app=${enc(id)}`)]);
      setA(d.app); setActs(l.items || []);
    } catch (e) { setMsg(msgOf(e)); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const put = async (body) => {
    setMsg('');
    try { const r = await human('PUT', `/api/apps/${enc(id)}/grants`, body); setA(r.app); onChanged(); load(); } catch (e) { setMsg(msgOf(e)); }
  };
  const remove = async () => {
    try { await human('DELETE', `/api/apps/${enc(id)}`); onChanged(); onBack(); } catch (e) { setDel(false); setMsg(msgOf(e)); }
  };
  const update = async ({ permissions, agents: ag }) => {
    try { const r = await human('POST', `/api/apps/${enc(id)}/update`, { version: a.update.version, permissions, agents: ag }); setA(r.app); setUpd(false); onChanged(); load(); }
    catch (e) { setUpd(false); setMsg(msgOf(e)); }
  };
  if (!a) return <div className="app-manage">{msg ? <div className="am-err">{msg}</div> : null}</div>;
  return (
    <div className="app-manage" data-app-detail={a.id}>
      <div className="am-head">
        <button className="bi-x am-back" data-app-back title="목록" onClick={onBack}><IconBack size={16} /></button>
        <AppIcon a={a} /><h1>{a.name}</h1><span className="am-ver">{a.version}</span><Badge source={a.source} />
        <span className="am-fill" /><Switch on={a.enabled} title={a.enabled ? '끄기' : '켜기'} data-app-toggle={a.id} onChange={(v) => put({ enabled: v })} />
      </div>
      {a.description && <div className="am-desc">{a.description}</div>}
      {msg && <div className="am-err">{msg}</div>}
      {a.update && <div className="am-upd"><IconRefresh size={14} /><span>{a.update.version}</span>
        {a.update.added.map((n) => <span key={n} className="am-new">{PERM_LABEL[n] || n}</span>)}
        <span className="am-fill" /><button className="aw-btn" data-app-update onClick={() => setUpd(true)}>업데이트</button></div>}
      <section className="am-sec"><h2>권한</h2>
        {a.declared.length === 0 && <div className="am-muted">권한 없음</div>}
        {a.declared.map((p) => (
          <div key={p.name} className="am-perm" data-perm={p.name}>
            <div className="am-line"><b>{PERM_LABEL[p.name] || p.name}</b>{SENSITIVE_PERMS.includes(p.name) && <span className="am-sens" title="민감 권한"><IconShield size={13} /></span>}
              <span className="am-fill" /><Switch on={a.permissions.includes(p.name)} title={a.permissions.includes(p.name) ? '허락 끄기' : '허락'} data-perm-toggle={p.name}
                onChange={(v) => put({ permissions: v ? [...a.permissions, p.name] : a.permissions.filter((x) => x !== p.name) })} /></div>
            <div className="am-why">{p.why}</div>
            {p.name === 'net' && a.network?.length > 0 && <div className="am-net">{a.network.map((o) => <code key={o}>{o}</code>)}</div>}
            {p.name === 'agent.talk' && a.permissions.includes('agent.talk') && <AgentPick agents={agents} value={a.agents} onChange={(v) => put({ agents: v })} />}
          </div>
        ))}
      </section>
      <section className="am-sec"><h2>활동</h2>
        {acts.length === 0 ? <div className="am-muted">기록 없음</div> : <div className="am-acts">{acts.slice(0, 100).map((x, i) => (
          <div key={i} className="am-act" data-activity={x.type}><span className="am-when">{when(x.at)}</span><span>{actText(x)}</span></div>
        ))}</div>}
      </section>
      {a.source !== 'official' && <div className="am-foot"><button className="aw-btn am-del" data-app-uninstall title="앱 삭제" onClick={() => setDel(true)}><IconTrash size={14} />삭제</button></div>}
      {del && <Modal title={`${a.name} 삭제`} onClose={() => setDel(false)}>
        <div className="bi-body"><div>앱 파일과 앱 저장 공간을 지울까요?</div>
          <div className="bi-row am-end"><button className="aw-btn" onClick={() => setDel(false)}>취소</button><button className="aw-btn pri" data-app-uninstall-yes onClick={remove}>삭제</button></div></div>
      </Modal>}
      {upd && <ConsentDialog ME={ME} app={{ ...a, version: a.update.version }} source={a.source} permissions={a.update.declared} added={a.update.added} okLabel="업데이트"
        onCancel={() => setUpd(false)} onOk={update} />}
    </div>
  );
}

export default function AppManage({ ME, onChanged }) {
  const [apps, setApps] = useState(null);
  const [pubs, setPubs] = useState([]);
  const [sel, setSel] = useState(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try {
      const [a, p] = await Promise.all([api('GET', '/api/apps'), api('GET', '/api/apps/_/publishers')]);
      setApps((a.apps || []).filter((x) => !HIDDEN_APPS.includes(x.id))); setPubs(p.publishers || []);
    } catch (e) { setApps([]); setMsg(msgOf(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onChanged?.(); };
  const toggle = async (a, v) => { setMsg(''); try { await human('PUT', `/api/apps/${enc(a.id)}/grants`, { enabled: v }); changed(); } catch (e) { setMsg(msgOf(e)); } };
  const untrust = async (name) => { setMsg(''); try { const r = await human('DELETE', `/api/apps/_/publishers/${enc(name)}`); setPubs(r.publishers || []); } catch (e) { setMsg(msgOf(e)); } };

  if (sel) return <AppDetail id={sel} ME={ME} onBack={() => { setSel(null); load(); }} onChanged={changed} />;
  return (
    <div className="app-manage" data-app-manage-list>
      <div className="am-head"><h1>App</h1><span className="am-fill" />
        <button className="aw-btn pri" data-app-add title="앱 추가" onClick={() => setAdding(true)}><IconPlus size={14} />추가</button></div>
      {msg && <div className="am-err">{msg}</div>}
      <div className="am-list">
        {(apps || []).map((a) => (
          <div key={a.id} className={`am-row ${a.enabled ? '' : 'off'}`} data-app-row={a.id} role="button" tabIndex={0} title={a.id}
            onClick={() => setSel(a.id)} onKeyDown={(e) => { if (e.key === 'Enter') setSel(a.id); }}>
            <AppIcon a={a} /><span className="am-name">{a.name}</span><span className="am-ver">{a.version}</span><Badge source={a.source} />
            <span className="am-fill" /><Switch on={a.enabled} title={a.enabled ? '끄기' : '켜기'} data-app-toggle={a.id} onChange={(v) => toggle(a, v)} />
          </div>
        ))}
      </div>
      {pubs.length > 0 && <section className="am-sec" data-publishers><h2>믿은 게시자</h2>
        {pubs.map((p) => (
          <div key={p} className="am-pub" data-publisher={p}><span>{p}</span>
            <button className="bi-x" title="믿음 지우기" data-publisher-remove={p} onClick={() => untrust(p)}><IconX size={13} /></button></div>
        ))}
      </section>}
      {adding && <InstallDialog ME={ME} onClose={() => setAdding(false)} onDone={() => { setAdding(false); changed(); }} />}
    </div>
  );
}
