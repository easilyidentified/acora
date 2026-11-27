// Acora 앱 폴더 검사: node apps/tools/check-app.mjs <앱 폴더>
// app.json은 서버와 같은 검사(server/apps.mjs checkManifest)를 그대로 씀 + 패키지 검사(크기·외부 주소·경고). 서버·화면 없이 실행
// 종료 코드: 오류 있으면 1, 없으면 0 (경고는 0)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkManifest } from '../../server/apps.mjs';

const PKG_MAX = 20 * 1024 * 1024, FILE_MAX = 5 * 1024 * 1024, FILES_MAX = 2000;
const TEXT_EXT = /\.(html?|js|mjs|css|svg|json)$/i;
const CALLS = [ // SDK 함수 → 필요한 권한
  [/Acora\.agent\.list\b/, 'agent.list'], [/Acora\.conv\.\w+/, 'agent.talk'], [/Acora\.notify\b/, 'notify'],
];

function walk(dir, base = dir, out = []) {
  for (const n of fs.readdirSync(dir)) {
    const f = path.join(dir, n), st = fs.lstatSync(f), rel = path.relative(base, f).split(path.sep).join('/');
    if (st.isSymbolicLink()) out.push({ rel, link: true, size: 0, f });
    else if (st.isDirectory()) walk(f, base, out);
    else out.push({ rel, size: st.size, f });
  }
  return out;
}

export function checkApp(folder) {
  const errors = [], warnings = [], infos = [];
  const dir = path.resolve(folder);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return { errors: [`폴더가 없음: ${folder}`], warnings, infos };
  const mf = path.join(dir, 'app.json');
  if (!fs.existsSync(mf)) return { errors: ['app.json 없음 (폴더 맨 위에 있어야 함)'], warnings, infos };
  let raw; try { raw = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch (e) { return { errors: [`app.json이 올바른 JSON이 아님: ${e.message}`], warnings, infos }; }

  // 1) 서버와 같은 app.json 검사 (폴더 이름은 개발 모드에서 상관없어 id·version 대조 생략)
  const m = checkManifest(raw, { official: false });
  if (m.error) errors.push(`app.json: ${m.error}`);

  // 2) 패키지 검사
  const files = walk(dir);
  let total = 0;
  if (files.length > FILES_MAX) errors.push(`파일 ${files.length}개 (상한 ${FILES_MAX}개)`);
  for (const x of files) {
    if (x.link) { errors.push(`바로가기(심볼릭 링크) 불가: ${x.rel}`); continue; }
    total += x.size;
    if (x.size > FILE_MAX) errors.push(`파일 5MB 초과: ${x.rel} (${(x.size / 1048576).toFixed(1)}MB)`);
    if (x.rel.split('/').some((s) => s.startsWith('.'))) warnings.push(`점(.)으로 시작하는 파일은 앱 폴더에서 제공되지 않음: ${x.rel}`);
    if (/[\:*?"<>|#%]/.test(x.rel)) warnings.push(`파일 이름에 쓸 수 없는 글자(# % : 등): ${x.rel}`);
  }
  if (total > PKG_MAX) errors.push(`패키지 20MB 초과 (${(total / 1048576).toFixed(1)}MB)`);
  infos.push(`파일 ${files.length}개, ${(total / 1024).toFixed(0)}KB`);

  if (!m.error) {
    const entry = path.join(dir, ...m.entry.split('/'));
    if (!fs.existsSync(entry)) errors.push(`entry 파일 없음: ${m.entry}`);
    if (m.icon && !fs.existsSync(path.join(dir, ...m.icon.split('/')))) errors.push(`icon 파일 없음: ${m.icon}`);
    const names = m.permissions.map((p) => p.name);
    if (names.includes('net') && !m.allow.length) warnings.push('net 권한이 있는데 network.allow가 비어 있음');
    if (!names.includes('net') && m.allow.length) warnings.push('network.allow가 있어도 net 권한이 없으면 접속이 열리지 않음');
    if (names.some((n) => ['data.read', 'file.pick', 'workflow.run'].includes(n))) warnings.push('data.read·file.pick·workflow.run 권한은 아직 쓸 수 있는 SDK 함수가 없음');

    // 3) 코드 검사 (텍스트 파일만)
    const origins = new Set(m.allow.map((o) => new URL(o).origin));
    const used = new Set();
    for (const x of files.filter((y) => !y.link && TEXT_EXT.test(y.rel) && y.size <= FILE_MAX)) {
      const t = fs.readFileSync(x.f, 'utf8'), isCode = /\.(html?|js|mjs)$/i.test(x.rel);
      // 외부 주소 (네임스페이스 선언 xmlns·주석 속 주소는 무시하기 어려워 xmlns만 제외)
      const urls = [...t.replace(/xmlns(:\w+)?\s*=\s*["'][^"']*["']/g, '').matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'<>)]*/gi)].map((u) => u[0]);
      const loaded = new Set([...t.matchAll(/<(?:script|link|img|iframe|source|video|audio)\b[^>]*?(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map((a) => a[1]));
      for (const u of urls) {
        let o; try { o = new URL(u.startsWith('//') ? 'https:' + u : u).origin; } catch { continue; }
        if (origins.has(o)) continue;
        const inTag = loaded.has(u) || /@import|url\(/.test(t.slice(Math.max(0, t.indexOf(u) - 20), t.indexOf(u)));
        (inTag ? errors : warnings).push(`${x.rel}: 외부 주소 ${o}${inTag ? ' (CDN 등 외부 파일 불러오기는 차단됨. 파일을 패키지 안에 넣기)' : ' (network.allow + net 권한 없이는 접속 불가)'}`);
      }
      if (!isCode) continue;
      if (/\bwindow\.open\s*\(|(^|[^\w.])open\s*\(\s*['"`]https?:/.test(t)) warnings.push(`${x.rel}: window.open 사용 (새 창은 막혀 있음)`);
      if (/\b(top|parent)\.location\b|\bwindow\.(top|parent)\b/.test(t)) warnings.push(`${x.rel}: top/parent 조작 (격리 iframe에선 막혀 있음)`);
      if (/\b(localStorage|sessionStorage)\b/.test(t)) warnings.push(`${x.rel}: localStorage 사용 (격리 iframe에선 안 됨. Acora.storage 사용)`);
      if (/fetch\s*\(\s*['"`]\/api\b|XMLHttpRequest/.test(t)) warnings.push(`${x.rel}: 서버 API 직접 호출 (CSP로 차단됨. SDK 사용)`);
      if (/<form\b/i.test(t)) warnings.push(`${x.rel}: <form> 사용 (제출 불가. 버튼 클릭·Enter 키로 처리)`);
      if (/\b(alert|confirm|prompt)\s*\(/.test(t)) warnings.push(`${x.rel}: alert/confirm/prompt 사용 (격리 iframe에선 안 뜸. Acora.ui.toast 사용)`);
      if (/\bdownload\s*=|\.download\s*=/.test(t)) warnings.push(`${x.rel}: 다운로드 (막혀 있음)`);
      if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t)) warnings.push(`${x.rel}: 이모지 포함 (디자인 규칙: 이모지 금지)`);
      for (const [re, need] of CALLS) if (re.test(t)) used.add(need);
      if (/Acora\.(pick|workflow)\b/.test(t)) warnings.push(`${x.rel}: Acora.pick·Acora.workflow는 아직 없는 함수`);
    }
    for (const need of used) if (!names.includes(need)) errors.push(`코드가 ${need} 권한이 필요한 함수를 쓰는데 app.json permissions에 없음`);
    for (const n of names) if (['agent.list', 'agent.talk', 'notify'].includes(n) && !used.has(n)) warnings.push(`권한 ${n}을 선언했지만 코드에서 쓰는 곳을 못 찾음 (필요 없으면 지우기)`);
    if (!errors.length) infos.unshift(`${m.id} ${m.version} "${m.name}"`);
  }
  return { errors, warnings, infos };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const folder = process.argv[2];
  if (!folder) { console.error('사용법: node apps/tools/check-app.mjs <앱 폴더>'); process.exit(2); }
  const r = checkApp(folder);
  for (const i of r.infos) console.log(`정보  ${i}`);
  for (const w of r.warnings) console.log(`경고  ${w}`);
  for (const e of r.errors) console.log(`오류  ${e}`);
  console.log(r.errors.length ? `\n실패: 오류 ${r.errors.length}개, 경고 ${r.warnings.length}개` : `\n통과: 오류 0개, 경고 ${r.warnings.length}개`);
  process.exit(r.errors.length ? 1 : 0);
}
