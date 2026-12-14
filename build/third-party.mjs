// THIRD-PARTY-NOTICES.md 만들기: node build/third-party.mjs
// 앱에 들어가는 라이브러리 = 화면 번들(dist)에 묶이는 패키지와 그 하위 의존성 + CSS만 묶이는 것 + 저장소에 들어 있는 코드(public/lib Chart.js·아이콘, 글꼴)
// Electron·Chromium 라이선스는 설치본에 LICENSE.electron.txt · LICENSES.chromium.html로 따로 들어감
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'), NM = path.join(ROOT, 'node_modules');
const BUNDLED = ['react', 'react-dom', 'react-markdown', 'remark-gfm', 'zod', '@xyflow/react', '@a2ui/react', '@a2ui/web_core', 'recharts', 'radix-ui', 'lucide-react', 'class-variance-authority', 'cn', 'read-excel-file',
  '@codemirror/commands', '@codemirror/lang-markdown', '@codemirror/language', '@codemirror/state', '@codemirror/view']; // 화면 번들 (src가 불러 쓰는 것)
const VENDORED = ['pretendard', 'tailwindcss', 'tw-animate-css', 'shadcn']; // 하위 의존성 없이: 글꼴 · 화면 CSS에 들어가는 것 (src/app.css @import)
const SHIPPED = ['electron-updater']; // 설치본 node_modules에 그대로 들어가는 것 (package.json dependencies, v19 B3)
const seen = new Map();
const pkgOf = (name, from) => {
  for (let d = from; ; d = path.dirname(d)) {
    const p = path.join(d, 'node_modules', name, 'package.json');
    if (fs.existsSync(p)) return p;
    if (d === ROOT || d === path.dirname(d)) break;
  }
  const p = path.join(NM, name, 'package.json'); return fs.existsSync(p) ? p : null;
};
const licText = (dir) => {
  const f = fs.readdirSync(dir).find((x) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(x) && !/\.(js|ts|map)$/.test(x));
  const notice = fs.readdirSync(dir).find((x) => /^notice(\.|$)/i.test(x));
  return [f && fs.readFileSync(path.join(dir, f), 'utf8'), notice && notice !== f && fs.readFileSync(path.join(dir, notice), 'utf8')].filter(Boolean).join('\n\n');
};
function walk(name, from, deep) {
  const pj = pkgOf(name, from); if (!pj) return;
  const dir = path.dirname(pj), j = JSON.parse(fs.readFileSync(pj, 'utf8')), key = `${j.name}@${j.version}`;
  if (seen.has(key)) return;
  const lic = typeof j.license === 'string' ? j.license : j.license?.type || (Array.isArray(j.licenses) ? j.licenses.map((l) => l.type || l).join(' OR ') : 'UNKNOWN');
  seen.set(key, { name: j.name, version: j.version, license: lic, text: licText(dir) });
  if (deep) for (const d of Object.keys(j.dependencies || {})) walk(d, dir, true);
}
for (const n of [...BUNDLED, ...SHIPPED]) walk(n, ROOT, true);
for (const n of VENDORED) walk(n, ROOT, false);
const extra = [
  { name: '@kurkle/color (Chart.js 안에 포함)', version: '-', license: 'MIT', text: 'The MIT License (MIT)\n\nCopyright (c) 2018-2021 Jukka Kurkela\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.' },
  { name: 'chart.js (public/lib/chart.umd.js, 옛 아티팩트용)', version: '4.6.1', license: 'MIT', text: fs.readFileSync(path.join(ROOT, 'public', 'lib', 'chart.LICENSE.md'), 'utf8') },
  { name: 'Lucide icons (public/lib/acora-icons.js)', version: '-', license: 'ISC (+ Feather MIT)', text: fs.readFileSync(path.join(ROOT, 'public', 'lib', 'icons.LICENSE.txt'), 'utf8') },
];
const all = [...seen.values(), ...extra].sort((a, b) => a.name.localeCompare(b.name));
const out = ['# Third-Party Notices', '', 'Acora는 AGPL-3.0으로 공개됩니다. Acora에 포함되어 함께 배포되는 아래 라이브러리·글꼴은 각자의 라이선스를 따릅니다.',
  'Electron·Chromium 라이선스는 설치본의 LICENSE.electron.txt · LICENSES.chromium.html에 있습니다.', '',
  '| 이름 | 버전 | 라이선스 |', '|---|---|---|', ...all.map((x) => `| ${x.name} | ${x.version} | ${x.license} |`), '', '---', '',
  ...all.flatMap((x) => [`## ${x.name} ${x.version !== '-' ? x.version : ''}`.trim(), '', `License: ${x.license}`, '', '```', (x.text || '(라이선스 파일 없음: package.json의 license 표기를 따름)').trim(), '```', ''])];
fs.writeFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), out.join('\n'));
console.log(`THIRD-PARTY-NOTICES.md: ${all.length}개 (라이선스 종류: ${[...new Set(all.map((x) => x.license))].join(', ')})`);
