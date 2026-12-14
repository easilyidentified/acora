// 대화 답 글 → 조각 나누기 원본 하나 (12-02 R6): 화면(src/slots/ChatMessage.jsx 그림·패널 key `${글 id}:${i}`)과 서버(메시지 속 아티팩트 raw 길 …/art/:i/raw)가 같은 i를 씀
// 글 → [{ md }, { art: { title, html, display?, id? } }, { wg: JSON 글 }, { ui: 글 }] · id = 블록 정체 (v10 C5, Claude 아티팩트 identifier와 같은 방식: 같은 id = 같은 아티팩트의 새 판) (다른 코드 펜스 안의 ```artifact·```widget 은 건드리지 않음)
export function splitArtifacts(text) {
  const out = [], lines = String(text || '').split(/\r?\n/); // CRLF 글도 같은 줄로 (v19 A8-1: 여는 줄·닫는 줄 끝의 \r 때문에 블록이 안 열리거나 안 닫히던 것)
  let md = [], fence = null, art = null;
  const flush = () => { if (md.length) { out.push({ md: md.join('\n') }); md = []; } };
  const close = (a) => (a.ui ? { ui: a.body.join('\n') } : a.widget ? { wg: a.body.join('\n') } : { art: { title: a.title, html: a.body.join('\n'), ...(a.display ? { display: a.display } : {}), ...(a.id ? { id: a.id } : {}) } });
  for (const line of lines) {
    if (art) {
      if (new RegExp(`^ {0,3}${art.mark[0] === '`' ? '`' : '~'}{${art.mark.length},}\\s*$`).test(line)) { out.push(close(art)); art = null; }
      else art.body.push(line);
      continue;
    }
    const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) { md.push(line); if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null; continue; }
    if (m && /^widget$/i.test(m[2].trim())) { flush(); art = { mark: m[1], widget: true, body: [] }; continue; }
    if (m && /^ui$/i.test(m[2].trim())) { flush(); art = { mark: m[1], ui: true, body: [] }; continue; } // 생성형 UI (docs/specs/generative-ui-v0.md)
    if (m && /^artifact\b/i.test(m[2].trim())) {
      flush();
      const t = m[2].match(/title\s*=\s*(?:"([^"]*)"|'([^']*)')/);
      const dp = m[2].match(/display\s*=\s*["']?(panel|inline)/i); // 자리 표시 (규격 5절): panel = 오른쪽 패널, inline = 대화 안
      const id = m[2].match(/(?:^|\s)id\s*=\s*["']([A-Za-z0-9_.-]{1,64})["']/); // 정체 (v10 C5): 글자·숫자·_.- 64자까지, 아니면 없음
      art = { mark: m[1], title: (t?.[1] ?? t?.[2] ?? '').trim() || '아티팩트', body: [], ...(dp ? { display: dp[1].toLowerCase() } : {}), ...(id ? { id: id[1] } : {}) };
      continue;
    }
    if (m) fence = m[1];
    md.push(line);
  }
  if (art) out.push(close(art)); // 닫히지 않은 블록도 그림
  flush();
  return out;
}

// 아티팩트 하나 → 같은 artifact 블록 글 (인용 조각에 실어 AI에게 보냄, R5). 본문 속 ``` 줄보다 긴 펜스로 감쌈 (splitArtifacts가 그대로 다시 읽음)
export function artifactBlock({ title, html, id }) {
  const run = Math.max(2, ...[...String(html || '').matchAll(/^ {0,3}(`{3,})/gm)].map((m) => m[1].length));
  const f = '`'.repeat(run + 1);
  return `${f}artifact${id ? ` id="${id}"` : ''} title="${String(title || '아티팩트').replace(/"/g, "'")}"\n${html}\n${f}`;
}
