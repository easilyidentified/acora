// 시험 선택자 점검 (docs/specs/build-v3-tailwind-viz-plan.md D6). 서버 없음
// UI 시험은 화면의 class(모양용 이름)로 요소를 찾지 않음 → data-* · aria-* · role만. 남의 class(react-flow · CodeMirror)는 허용
// S1 이름에 - 가 든 class 선택자 없음 · S2 속성 괄호 뒤·:not( 안·태그 뒤의 한 낱말 class 선택자 없음
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const css = new Set();
for (const f of walk(path.join(ROOT, 'src')).filter((f) => f.endsWith('.css'))) {
  for (const m of fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([a-zA-Z][\w-]*)(?=[\s,{:.>+~[)])/g)) css.add(m[1]);
}
const VENDOR = /^(react-flow|cm-(content|line|editor|scroller|cursor|placeholder|focused|selectionBackground|gutters|activeLine|tooltip)|a2ui-|eng-)/;
// 주석은 건너뛰고 글(따옴표·백틱) 안만 봄
const STR = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
const HY = /(?<![$\-/])\.([a-z][a-z0-9]*(?:-[a-z0-9_]+)+)(?![\w-])/g;
const ONE = /\[(?:data-|aria-|role|type|name|title)[^[\]]*\]\.([a-z]\w*)(?![\w(-])|:not\(\.([a-z]\w*)\)|(?:^|[\s'"`>+~,(])(?:button|span|div|input|textarea|svg|li|ul|ol|section|img|table|td|th|label|select|details|summary|pre|code|h[1-6]|nav|header|aside|main|form|iframe)\.([a-z]\w*)(?![\w(-])/g;

const hy = [], one = [];
for (const f of fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('_ui.mjs'))) {
  for (const s of fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8').match(STR) || []) {
    if (s.startsWith('/')) continue;
    for (const m of s.matchAll(HY)) { const c = m[1]; if (css.has(c) && !VENDOR.test(c)) hy.push(`${f}: .${c}`); }
    for (const m of s.matchAll(ONE)) { const c = m[1] || m[2] || m[3]; if (css.has(c)) one.push(`${f}: .${c}`); }
  }
}
const r = { S1: !hy.length, S2: !one.length };
console.log(`${r.S1 ? 'PASS' : 'FAIL'} S1 - 든 class 선택자 없음${hy.length ? ' — ' + [...new Set(hy)].slice(0, 20).join(', ') : ''}`);
console.log(`${r.S2 ? 'PASS' : 'FAIL'} S2 한 낱말 class 선택자 없음${one.length ? ' — ' + [...new Set(one)].slice(0, 20).join(', ') : ''}`);
const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
