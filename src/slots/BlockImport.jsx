import React, { useEffect, useState } from 'react';
import { api, q } from './awUtil.js';
import { IconX } from './icons.jsx';

/**
 * 블록 가져오기·고치기 창 (블록규격 11절). 플랫폼은 환경만: 가져온 블록에 내용 규칙을 두지 않고, 입력·출력 선언은 선택
 * - ImportDialog: HTML 붙여넣기·파일(html·zip) / GitHub 주소 / agent 아티팩트 → user.<이름>@1.0.0 블록
 * - NetworkDialog: 블록마다 인터넷 허용 주소 (기본 없음)
 * - AdapterDialog: '연결 가능하게 만들기' — 입력·출력 선언 + 어댑터 JS (직접 쓰기 또는 AI 초안 → 확인 후 저장). 앱 파일은 그대로
 */
const ERR = {
  NEEDS_BUILD: '빌드가 필요한 저장소예요 (HTML 파일이 없음). 이번 단계는 빌드 없이 도는 정적 파일만 가져와요 — 빌드된 dist 폴더가 있는 저장소·폴더를 지정하세요',
  NO_ENTRY: '시작 HTML(index.html)을 찾지 못했어요. 하위 폴더를 지정해 보세요', GITHUB_NOT_FOUND: '저장소를 찾지 못했어요 (공개 저장소만)', GITHUB_PATH_NOT_FOUND: '저장소에 그 폴더가 없어요',
  PACKAGE_TOO_LARGE: '20MB를 넘어요', INVALID_GITHUB_URL: 'https://github.com/주인/저장소 형식이어야 해요', INVALID_ZIP: 'zip 파일을 읽지 못했어요', HTML_TOO_LARGE: 'HTML이 5MB를 넘어요',
};
const msgOf = (e) => ERR[e.message] || e.reason || e.message;

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="bi-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bi ${wide ? 'bi-wide' : ''}`} role="dialog">
        <div className="bi-head"><b>{title}</b><button className="bi-x" onClick={onClose} title="닫기"><IconX size={13} /></button></div>
        {children}
      </div>
    </div>
  );
}

const readFile = (f, how) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); how === 'text' ? r.readAsText(f) : r.readAsDataURL(f); });

export function ImportDialog({ ME, flash, onClose, onDone }) {
  const [tab, setTab] = useState('html');
  const [name, setName] = useState('');
  const [html, setHtml] = useState('');
  const [zip, setZip] = useState(null); // { fileName, data(base64) }
  const [gh, setGh] = useState({ url: '', ref: '', path: '' });
  const [dashes, setDashes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(null); // 가져오기 결과
  const [allow, setAllow] = useState({}); // 인터넷 허용 체크 (사용자 선택, 기본 꺼짐)

  useEffect(() => {
    if (tab !== 'dash' || dashes) return;
    api('GET', `/api/projects?${q(ME)}`).then(async (d) => {
      const ps = [...(d.mine || []), ...(d.shared || [])];
      const ls = await Promise.all(ps.map((p) => api('GET', `/api/projects/${p.id}/dashboards?${q(ME)}`).then((xs) => xs.filter((x) => x.kind === 'html').map((x) => ({ ...x, pname: p.name }))).catch(() => [])));
      setDashes(ls.flat());
    }).catch(() => setDashes([]));
  }, [tab, dashes, ME]);

  const run = async (body) => {
    setBusy(true); setMsg(body.kind === 'github' ? 'GitHub에서 받는 중…' : '가져오는 중…');
    try { const r = await api('POST', '/api/blocks/import', body); setDone(r); setMsg(''); }
    catch (e) { setMsg(`가져오지 못했어요: ${msgOf(e)}`); }
    finally { setBusy(false); }
  };
  const onFile = async (f) => {
    if (!f) return;
    if (/\.zip$/i.test(f.name)) { const u = await readFile(f, 'url'); setZip({ fileName: f.name, data: String(u).split(',')[1] }); setHtml(''); }
    else { setHtml(await readFile(f, 'text')); setZip(null); }
    if (!name) setName(f.name.replace(/\.(zip|html?)$/i, ''));
  };
  const finish = async () => {
    const list = Object.keys(allow).filter((k) => allow[k]);
    let b = done.block;
    if (list.length) { try { b = (await api('PUT', `/api/blocks/${b.id}/${b.version}/network`, { allow: list })).block; } catch (e) { return setMsg(`인터넷 허용을 저장하지 못했어요: ${msgOf(e)}`); } }
    onDone(b);
  };

  if (done) {
    const b = done.block;
    return (
      <Modal title="가져왔어요" onClose={() => onDone(null)}>
        <div className="bi-body" data-import-done={b.ref}>
          <div><b>{b.name}</b> <small className="aw-muted">{b.ref} · 파일 {done.files}개{b.entry ? ` · 시작 ${b.entry}` : ''}</small></div>
          <div className="aw-muted">라이선스: {b.license || (['github', 'zip'].includes(b.imported?.kind) ? '확인 안 됨' : '— (직접 만든 블록)')}{b.sources?.[0]?.url ? <> · <a href={b.sources[0].url} target="_blank" rel="noreferrer">출처</a></> : null}</div>
          <div className="aw-muted">입력 {b.inputs.length} · 출력 {b.outputs.length} {b.inputs.length + b.outputs.length === 0 && '— 선언이 없어 보여 주기만 해요. 칸 머리의 설정 메뉴 → "연결 가능하게 만들기"로 붙일 수 있어요'}</div>
          {done.warnings.length > 0 && <ul className="bi-warn">{done.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          {done.externalOrigins.length > 0 && (
            <div className="bi-net">
              <div>이 앱은 인터넷에서 파일을 불러와요. 블록 인터넷은 기본으로 끊겨 있어요 — 허용할 주소를 고르세요 (https만, 나중에 칸 머리의 설정 메뉴에서 바꿈)</div>
              {done.externalOrigins.map((o) => (
                <label key={o}><input type="checkbox" disabled={!o.startsWith('https://')} checked={!!allow[o]} onChange={(e) => setAllow({ ...allow, [o]: e.target.checked })} /> {o}{!o.startsWith('https://') && ' (https 아님 — 허용 불가)'}</label>
              ))}
            </div>
          )}
          {msg && <div className="bi-msg">{msg}</div>}
          <div className="bi-row"><button className="aw-btn pri bi-add" onClick={finish}>칸에 추가</button><button className="aw-btn" onClick={() => onDone(null)}>닫기</button></div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="블록 가져오기" onClose={onClose}>
      <div className="bi-tabs">
        {[['html', 'HTML·파일'], ['github', 'GitHub'], ['dash', 'agent 아티팩트']].map(([k, t]) => <button key={k} className={tab === k ? 'on' : ''} data-tab={k} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      <div className="bi-body">
        {tab === 'html' && <>
          <input className="bi-in bi-name" placeholder="블록 이름 (예: 내 관심종목)" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea className="bi-text bi-html" placeholder="HTML을 붙여 넣거나 아래에서 파일(.html · 정적 파일 묶음 .zip)을 고르세요" value={zip ? `(zip: ${zip.fileName})` : html} disabled={!!zip} onChange={(e) => setHtml(e.target.value)} />
          <div className="bi-row"><input type="file" accept=".html,.htm,.zip" onChange={(e) => onFile(e.target.files[0])} />{zip && <button className="aw-btn" onClick={() => setZip(null)}>zip 빼기</button>}</div>
          <small className="aw-muted">입력·출력을 선언하고 싶으면(선택) HTML 안에 {'<script type="application/acora+json">{"outputs":[...]}</script>'} 를 넣고 Acora.emit · Acora.on 을 쓰세요</small>
          <div className="bi-row"><button className="aw-btn pri bi-go" disabled={busy || (!zip && !html.trim())} onClick={() => run(zip ? { kind: 'zip', name, ...zip } : { kind: 'html', name, html })}>가져오기</button></div>
        </>}
        {tab === 'github' && <>
          <input className="bi-in bi-gh-url" placeholder="https://github.com/주인/저장소 (하위 폴더 주소도 됨: …/tree/main/example)" value={gh.url} onChange={(e) => setGh({ ...gh, url: e.target.value })} />
          <div className="bi-row">
            <input className="bi-in" placeholder="브랜치·태그 (선택)" value={gh.ref} onChange={(e) => setGh({ ...gh, ref: e.target.value })} />
            <input className="bi-in bi-gh-path" placeholder="하위 폴더 (선택)" value={gh.path} onChange={(e) => setGh({ ...gh, path: e.target.value })} />
          </div>
          <input className="bi-in" placeholder="블록 이름 (선택)" value={name} onChange={(e) => setName(e.target.value)} />
          <small className="aw-muted">공개 저장소 · 빌드 없이 도는 정적 파일(html·js·css·이미지·글꼴·wasm)만 · 20MB까지. 라이선스 파일을 찾아 출처에 적어요</small>
          <div className="bi-row"><button className="aw-btn pri bi-go" disabled={busy || !gh.url.trim()} onClick={() => run({ kind: 'github', url: gh.url.trim(), ...(gh.ref.trim() ? { ref: gh.ref.trim() } : {}), ...(gh.path.trim() ? { path: gh.path.trim() } : {}), ...(name.trim() ? { name: name.trim() } : {}) })}>가져오기</button></div>
        </>}
        {tab === 'dash' && (
          !dashes ? <div className="aw-muted">불러오는 중…</div> : !dashes.length ? <div className="aw-muted">볼 수 있는 HTML 아티팩트가 없어요</div>
            : <div className="bi-list">{dashes.map((x) => <button key={x.id} data-dash-import={x.id} disabled={busy} onClick={() => run({ kind: 'dashboard', dashboardId: x.id, as: ME })}><span className="aw-ellipsis">{x.pname} · {x.title}</span></button>)}</div>
        )}
        {msg && <div className="bi-msg">{msg}</div>}
      </div>
    </Modal>
  );
}

export function NetworkDialog({ block, onClose, onSaved }) {
  const [text, setText] = useState((block.network?.allow || []).join('\n'));
  const [msg, setMsg] = useState('');
  const save = async () => {
    try { const r = await api('PUT', `/api/blocks/${block.id}/${block.version}/network`, { allow: text.split(/\s+/).map((s) => s.trim()).filter(Boolean) }); onSaved(r.block); }
    catch (e) { setMsg(`저장 안 됨: ${msgOf(e)}`); }
  };
  return (
    <Modal title={`인터넷 허용 · ${block.name}`} onClose={onClose}>
      <div className="bi-body" data-net-dialog={block.ref}>
        <div className="aw-muted">블록은 기본으로 인터넷이 끊겨 있어요. 여기 적은 https 주소만 이 블록이 불러오거나 연결할 수 있어요 (한 줄에 하나, 경로 없이 · 내 PC·사내망 주소 불가 · 이 블록을 쓰는 모든 보드에 적용)</div>
        <textarea className="bi-text bi-allow" placeholder="https://unpkg.com" value={text} onChange={(e) => setText(e.target.value)} />
        {msg && <div className="bi-msg">{msg}</div>}
        <div className="bi-row"><button className="aw-btn pri bi-save" onClick={save}>저장</button><button className="aw-btn" onClick={onClose}>취소</button></div>
      </div>
    </Modal>
  );
}

const pretty = (v) => JSON.stringify(v, null, 1);
export function AdapterDialog({ block, onClose, onSaved }) {
  const [f, setF] = useState(null); // { inputs, outputs, script } 글
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { api('GET', `/api/blocks/${block.id}/${block.version}/adapter`).then((d) => setF({ inputs: pretty(d.inputs), outputs: pretty(d.outputs), script: d.script })).catch((e) => setMsg(msgOf(e))); }, [block]);
  const draft = async () => {
    setBusy(true); setMsg('AI가 앱 코드를 읽고 초안을 쓰는 중… (수십 초)');
    try { const d = await api('POST', `/api/blocks/${block.id}/${block.version}/adapter/draft`, { sentence: say }); setF({ inputs: pretty(d.inputs), outputs: pretty(d.outputs), script: d.script }); setMsg(`AI 초안 (호출 ${d.calls}회) — 확인하고 고친 뒤 저장하세요. 저장 전엔 반영 안 됨`); }
    catch (e) { setMsg(`AI 초안 실패: ${msgOf(e)}`); }
    finally { setBusy(false); }
  };
  const save = async () => {
    let inputs, outputs;
    try { inputs = JSON.parse(f.inputs || '[]'); outputs = JSON.parse(f.outputs || '[]'); } catch { return setMsg('입력·출력 칸이 JSON 배열이 아니에요'); }
    try { const r = await api('PUT', `/api/blocks/${block.id}/${block.version}/adapter`, { inputs, outputs, script: f.script }); onSaved(r.block); }
    catch (e) { setMsg(`저장 안 됨: ${msgOf(e)}`); }
  };
  return (
    <Modal title={`연결 가능하게 만들기 · ${block.name}`} onClose={onClose} wide>
      <div className="bi-body" data-adapter-dialog={block.ref}>
        <div className="aw-muted">가져온 앱 파일은 그대로 두고, 앱 앞에 끼울 작은 스크립트(acora-adapter.js)와 입력·출력 선언만 저장해요. 어댑터에서 Acora.on('입력', fn)으로 앱 기능을 부르고, 앱 일을 Acora.emit('출력', 값)으로 내보내요</div>
        <div className="bi-row"><input className="bi-in bi-say" placeholder="AI에게 말로: 예) 종목 시세(bars)를 받으면 차트를 그 데이터로 다시 그리게" value={say} onChange={(e) => setSay(e.target.value)} />
          <button className="aw-btn bi-draft" disabled={busy || !say.trim()} onClick={draft}>AI 초안</button></div>
        {!f ? <div className="aw-muted">불러오는 중…</div> : <>
          <div className="bi-cols">
            <label>입력 (JSON 배열)<textarea className="bi-text bi-inputs" value={f.inputs} onChange={(e) => setF({ ...f, inputs: e.target.value })} /></label>
            <label>출력 (JSON 배열)<textarea className="bi-text bi-outputs" value={f.outputs} onChange={(e) => setF({ ...f, outputs: e.target.value })} /></label>
          </div>
          <label>어댑터 스크립트 (JS)<textarea className="bi-text bi-script" spellCheck={false} value={f.script} onChange={(e) => setF({ ...f, script: e.target.value })} /></label>
        </>}
        {msg && <div className="bi-msg">{msg}</div>}
        <div className="bi-row"><button className="aw-btn pri bi-save" disabled={!f || busy} onClick={save}>저장</button><button className="aw-btn" onClick={onClose}>닫기</button></div>
      </div>
    </Modal>
  );
}
