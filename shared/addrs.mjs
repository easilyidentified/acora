// 글 속 주소 찾기 (노드 v2 N3): 인터넷 주소 · 이 PC 파일·폴더 경로 · skill 호출(/이름). 칩 표시(src/slots/MdEditor.jsx chips)의 판정 원본 하나
// 글은 그대로 저장 (AI는 원래 주소를 받음). 칩 = 보이는 모양만: 종류 아이콘 + 짧은 이름 (주소에서 뽑음, AI가 짓지 않음)
// - url = http(s)://… · https 없는 도메인(naver.com · www.d-office.com/pricing, 알려진 끝 TLD만) · 끝의 문장 부호 . , ; : ! ? ) ] } 는 뺌
// - 경로 = C:\… · C:/… · ~/… · /로 시작하고 두 마디 이상 (/Users/a/b). 다른 컴퓨터 경로(\\host\…)는 아님
//   빈칸 있는 경로: "따옴표로 감싸면" 칩 하나 (Claude Code 방식, 붙여 넣을 때 화면이 감쌈) · Windows 경로가 확장자로 끝나면 따옴표 없이도 한 덩이
//   그 밖엔 빈칸에서 끊김 (폴더 이름이 어디까지인지 알 수 없어서). 마지막 마디에 확장자(.xlsx 등)가 있으면 file, 아니면 folder
// - skill = 앞이 빈칸·줄 처음인 /이름 한 마디 (/견적서-작성). 1/2 · and/or 같은 글은 아님
// → [{from, to, kind: 'url'|'file'|'folder'|'skill', text, label}] (앞에서부터 차례로). 따옴표로 감싼 것은 text = 따옴표 뺀 경로, from·to = 따옴표 포함
const TLD = 'com|net|org|io|ai|co|kr|dev|app|me|so|xyz|gg|tv|info|biz|site|page|tech|jp|us|uk';
const RX = new RegExp([
  `(https?:\\/\\/[^\\s<>"'\`]+|(?<![A-Za-z0-9@./_-])(?:www\\.)?[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.(?:${TLD})(?![A-Za-z0-9-])(?:\\/[^\\s<>"'\`]*)?)`, // 1 url
  `([A-Za-z]:[\\\\/](?:[^\\\\/\\n<>"|?*:,;~]+[\\\\/])*[^\\\\/\\n<>"|?*:,;~]*?\\.[A-Za-z0-9]{1,8}(?=$|[\\s,;:!?)\\]]|\\.(?:\\s|$)))`, // 2 빈칸 있어도 확장자까지 = 파일 (쉼표·~에서는 끊김: 다음 주소가 이어 붙은 글)
  `((?:[A-Za-z]:[\\\\/]|~\\/|\\/(?=[^\\s/]+\\/[^\\s/]))[^\\s<>"'\`|]*)`, // 3 경로 (빈칸에서 끊김)
  `(?<![^\\s(])(\\/[\\p{L}\\p{N}][\\p{L}\\p{N}_-]{0,63})(?=[.,;:!?)\\]]*(?:\\s|$))`, // 4 skill
].join('|'), 'gu');
const QUOTED = /"((?:[A-Za-z]:[\\/]|~\/|\/(?=[^"\s/]+\/))[^"\n]+)"/g;
const TAIL = /[.,;:!?)\]}'"]+$/;
const segs = (p) => p.split(/[\\/]+/).filter(Boolean);
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
// 붙여 넣는 글이 빈칸 있는 경로 한 줄이면 따옴표로 감싼 글, 아니면 null (칸마다 붙여넣기에서 씀 = 칩 하나로 보임)
export const quotePath = (text) => { const t = String(text || '').trim(); return t && !t.includes('\n') && t.includes(' ') && !/^"/.test(t) && /^(?:[A-Za-z]:[\\/]|~\/|\/[^\s/]+\/)/.test(t) ? `"${t}"` : null; };
const isFile = (last) => /\.[\w]{1,8}$/.test(last);
export function findAddrs(text) {
  const out = [];
  let s = String(text || '');
  for (const m of s.matchAll(QUOTED)) {
    const last = segs(m[1]).at(-1) || m[1];
    out.push({ from: m.index, to: m.index + m[0].length, kind: isFile(last) && !/[\\/]$/.test(m[1]) ? 'file' : 'folder', text: m[1], label: last });
  }
  s = s.replace(QUOTED, (q) => ' '.repeat(q.length)); // 감싼 곳은 아래에서 다시 안 봄
  for (const m of s.matchAll(RX)) {
    let raw = m[0];
    if (!m[4]) raw = raw.replace(TAIL, '');
    if (!raw || (m[3] && segs(raw).length < (raw[0] === '/' ? 2 : 1))) continue;
    const from = m.index, to = from + raw.length;
    if (m[1]) {
      let u; try { u = new URL(/^https?:/.test(raw) ? raw : `https://${raw}`); } catch { continue; }
      const last = dec(segs(u.pathname).at(-1) || '');
      out.push({ from, to, kind: 'url', text: raw, label: [u.hostname.replace(/^www\./, ''), last].filter(Boolean).join(' › ') });
    } else if (m[2] || m[3]) {
      const last = segs(raw).at(-1) || raw, folder = /[\\/]$/.test(raw) || !isFile(last);
      out.push({ from, to, kind: folder ? 'folder' : 'file', text: raw, label: last });
    } else out.push({ from, to, kind: 'skill', text: raw, label: raw.slice(1) });
  }
  return out.sort((x, y) => x.from - y.from);
}
