// 개발자 키트 시험 (서버·화면 없음): apps/tools/check-app.mjs 가 템플릿은 통과시키고 망가뜨린 복사본은 기대한 말로 거절하는지
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkApp } from '../apps/tools/check-app.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const TEMPLATE = path.join(ROOT, 'apps', 'template');
const results = [];
const t = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); };
const has = (list, s) => list.some((x) => x.includes(s));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-appkit-'));
const copy = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d); for (const n of fs.readdirSync(TEMPLATE)) fs.copyFileSync(path.join(TEMPLATE, n), path.join(d, n)); return d; };
const edit = (d, file, fn) => { const f = path.join(d, file); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };

try {
  // 1) 템플릿 통과
  const ok = checkApp(TEMPLATE);
  t('템플릿: 오류·경고 없이 통과', !ok.errors.length && !ok.warnings.length, JSON.stringify(ok));

  // 2) app.json 오류 (서버 checkManifest와 같은 말)
  let d = copy('badid'); edit(d, 'app.json', (s) => s.replace('"me.myapp"', '"MyApp"'));
  t('id 형식 오류', has(checkApp(d).errors, 'id 형식'));
  d = copy('acora'); edit(d, 'app.json', (s) => s.replace('"me.myapp"', '"acora.mine"'));
  t('acora.* 거절', has(checkApp(d).errors, 'acora.* 는 공식 앱만'));
  d = copy('perm'); edit(d, 'app.json', (s) => s.replace('"agent.list"', '"root.all"'));
  t('모르는 권한 거절', has(checkApp(d).errors, '모르는 권한 root.all'));
  d = copy('why'); edit(d, 'app.json', (s) => s.replace('말을 걸 agent 고르기', ''));
  t('why 빈 값 거절', has(checkApp(d).errors, 'why 1~60자'));
  d = copy('net'); edit(d, 'app.json', (s) => s.replace('"allow": []', '"allow": ["http://localhost:3000"]'));
  t('network.allow 사설·http 거절', has(checkApp(d).errors, 'network.allow 주소'));
  d = copy('json'); fs.writeFileSync(path.join(d, 'app.json'), '{ nope');
  t('app.json 깨짐', has(checkApp(d).errors, '올바른 JSON이 아님'));
  d = copy('noentry'); fs.rmSync(path.join(d, 'index.html'));
  t('entry 파일 없음', has(checkApp(d).errors, 'entry 파일 없음'));

  // 3) 코드 검사
  d = copy('code');
  edit(d, 'index.html', (s) => s.replace('<script>', '<script src="https://cdn.example.com/lib.js"></script>\n<script>\nwindow.open("https://a.com"); top.location = "x"; localStorage.setItem("a", 1); Acora.notify("a", "b");'));
  const r = checkApp(d);
  t('CDN 스크립트 오류', has(r.errors, 'cdn.example.com'));
  t('권한 없이 notify 사용 오류', has(r.errors, 'notify 권한'));
  t('window.open 경고', has(r.warnings, 'window.open'));
  t('top.location 경고', has(r.warnings, 'top/parent'));
  t('localStorage 경고', has(r.warnings, 'localStorage'));

  // 4) 크기
  d = copy('big'); fs.writeFileSync(path.join(d, 'big.bin'), Buffer.alloc(5 * 1024 * 1024 + 1));
  t('파일 5MB 초과 오류', has(checkApp(d).errors, '5MB 초과'));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
