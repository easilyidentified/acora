import React, { useRef, useState } from 'react';
import { api, when, q } from './awUtil.js';
import { IconPlus, IconFile, IconDownload, IconTrash } from './icons.jsx';

/**
 * agent 파일 칸 (agent 화면 2×2 오른쪽 아래, 12-01 G4). 옛 agent 프로필 '자료' 탭을 옮겨 옴 (자료 화면은 여기 하나)
 * 원본 = agent 자료 (server/agents/projects.mjs): GET /api/projects/:id 의 files · POST/DELETE /api/projects/:id/files
 *   최대 50개 · 파일당 10MB · 이 agent의 모든 대화가 읽음 (workspace.mjs --add-dir)
 * 넣기 = 머리 [+] · 칸에 끌어다 놓기. 줄 = 종류 · 이름 · 크기 · 내려받기 · 지우기(한 번 더 확인)
 * 줄 하나 = 요소 하나 (data-file = 파일 이름)
 */
const MAX_N = 50, MAX_B = 10 * 1024 * 1024;
const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.ceil(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);
const ext = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1, i + 5).toUpperCase() : 'FILE'; };

export default function AgentFiles({ id, as, files, reload }) {
  const inp = useRef();
  const [busy, setBusy] = useState('');     // 올리는 중인 파일 이름
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);     // 지우기 확인 중인 파일 이름
  const [over, setOver] = useState(false);
  const add = async (list) => {
    setErr('');
    const bad = [];
    for (const f of list) {
      if (f.size > MAX_B) { bad.push(`${f.name}: 10MB 넘음`); continue; }
      setBusy(f.name);
      const base64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.onerror = () => r(''); fr.readAsDataURL(f); });
      await api('POST', `/api/projects/${encodeURIComponent(id)}/files`, { as, name: f.name, base64 })
        .catch((e) => bad.push(`${f.name}: ${e.message === 'TOO_MANY_FILES' ? '50개 넘음' : e.message}`));
    }
    setBusy(''); if (bad.length) setErr(bad.join(' · '));
    reload();
  };
  const del = (n) => api('DELETE', `/api/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(n)}?${q(as)}`)
    .then(() => { setAsk(null); reload(); }).catch((e) => { setAsk(null); setErr(`${n}: ${e.message}`); });
  const list = files || [];
  return (
    <section className={`ag-box ag-files ${over ? 'over' : ''}`} data-box="files"
      onDragOver={(e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); const l = [...(e.dataTransfer?.files || [])]; if (l.length) add(l); }}>
      <div className="ag-cap"><IconFile size={14} />파일
        <span className="ag-cnt" data-files-count title="최대 50개 · 파일당 10MB">{list.length} / {MAX_N}</span>
        <button className="ag-act" data-files-add disabled={!!busy} title={busy ? `올리는 중 · ${busy}` : '파일 추가 (끌어다 놓아도 됨) · 이 agent의 모든 대화가 읽음'} aria-label="파일 추가" onClick={() => inp.current.click()}><IconPlus size={14} /></button>
        <input ref={inp} type="file" multiple hidden onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
      </div>
      {err && <div className="ag-err ag-files-err" title={err}>{err}</div>}
      <div className="ag-list">
        {list.map((f) => (
          <div key={f.name} className={`ag-frow ${ask === f.name ? 'ask' : ''}`} data-file={f.name}>
            <span className="ag-ftype">{ext(f.name)}</span>
            <span className="aw-ellipsis" title={f.name}>{f.name}</span>
            {ask === f.name ? <>
              <button className="aw-btn ag-danger" autoFocus onClick={() => del(f.name)}>지우기</button>
              <button className="aw-btn" onClick={() => setAsk(null)}>취소</button>
            </> : <>
              <span className="aw-muted" title={f.at ? when(f.at) : ''}>{kb(f.size)}</span>
              <a className="ag-act" href={`/api/projects/${encodeURIComponent(id)}/files/${encodeURIComponent(f.name)}?${q(as)}`} download={f.name} title="내려받기" aria-label={`${f.name} 내려받기`}><IconDownload size={13} /></a>
              <button className="ag-act" title="지우기" aria-label={`${f.name} 지우기`} onClick={() => setAsk(f.name)}><IconTrash size={13} /></button>
            </>}
          </div>
        ))}
      </div>
    </section>
  );
}
