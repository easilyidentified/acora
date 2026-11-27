// 시드 블록 묶기: blocks/src/<폴더>/{block.json,index.html} → blocks/built/<id>/<version>/ (라이브러리·SDK·CSS를 HTML 안에 넣음, 오프라인 동작)
// 주석 표시: <!--@inline sdk-->  <!--@inline js:경로-->  <!--@inline css:경로-->  (경로 = 이 프로젝트 폴더 기준 또는 blocks/ 기준)
// 사용: node blocks/build.mjs   (서버는 시작 때 blocks/built/ 를 <dataDir>/blocks/ 로 복사, 없을 때만)
import fs from 'node:fs';
import path from 'node:path';

const HERE = import.meta.dirname, ROOT = path.resolve(HERE, '..');
const SRC = path.join(HERE, 'src'), OUT = path.join(HERE, 'built');
const read = (p) => { for (const base of [HERE, ROOT]) { const f = path.join(base, p); if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8'); } throw new Error('없는 파일: ' + p); };
// <script> 안에 넣을 때 '</script'·'<!--' 가 본문을 끊지 않게
const safeJs = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const safeCss = (s) => s.replace(/<\/(style)/gi, '<\\/$1').replace(/\/\*# sourceMappingURL=[^*]*\*\//g, '');

fs.rmSync(OUT, { recursive: true, force: true });
for (const dir of fs.readdirSync(SRC)) {
  const m = JSON.parse(fs.readFileSync(path.join(SRC, dir, 'block.json'), 'utf8'));
  if (!/^[a-z0-9][\w.-]*$/i.test(m.id) || !/^\d+\.\d+\.\d+$/.test(m.version)) throw new Error(`${dir}: id·version 형식`);
  if (!Array.isArray(m.sources)) throw new Error(`${dir}: sources 필수 (없으면 [])`);
  const html = fs.readFileSync(path.join(SRC, dir, 'index.html'), 'utf8').replace(/<!--@inline (sdk|js:[^\s>]+|css:[^\s>]+)-->/g, (_, k) => {
    if (k === 'sdk') return `<script>${safeJs(read('sdk/acora-sdk.js'))}</script>`;
    if (k.startsWith('js:')) return `<script>${safeJs(read(k.slice(3)).replace(/\/\/# sourceMappingURL=\S+\s*$/, ''))}</script>`;
    return `<style>${safeCss(read(k.slice(4)))}</style>`;
  });
  if (/<script[^>]+src=|<link[^>]+href=|@import|url\(\s*['"]?https?:/i.test(html)) throw new Error(`${dir}: 외부 파일 참조가 남음`);
  const dst = path.join(OUT, m.id, m.version);
  fs.mkdirSync(dst, { recursive: true });
  fs.writeFileSync(path.join(dst, 'block.json'), JSON.stringify(m, null, 2));
  fs.writeFileSync(path.join(dst, 'index.html'), html);
  console.log(`${m.id}@${m.version}  ${(Buffer.byteLength(html) / 1024).toFixed(0)}KB`);
}
