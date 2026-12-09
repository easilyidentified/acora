// 공개 저장소용 깨끗한 복사본 만들기: node build/export-public.mjs <대상 폴더>
// 넣는 것 = 아래 KEEP (git이 추적하는 파일 중에서만). 내부 기록·개인 도구·작업 스크린샷은 빠짐 (공개 전 점검 2026-11-27 M1)
// 대상 폴더는 비어 있어야 함. git 기록은 새로 시작 (작성자 = GitHub noreply 주소는 git init 때 따로)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.resolve(process.argv[2] || '');
if (!process.argv[2]) throw new Error('사용: node build/export-public.mjs <대상 폴더>');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).length) throw new Error('대상 폴더가 비어 있지 않음: ' + OUT);
const KEEP = [/^\.github\/workflows\//, /^src\//, /^server\//, /^shared\//, /^desktop\//, /^public\//, /^blocks\//, /^apps\//, /^workflows\//, /^supabase\//, /^build\//, /^tests\//, /^docs\/specs\//, /^docs\/apps\//, /^docs\/readme\//,
  /^(server\.mjs|index\.html|vite\.config\.mjs|package\.json|package-lock\.json|\.gitignore|LICENSE|SECURITY\.md|TRADEMARKS\.md|THIRD-PARTY-NOTICES\.md)$/];
const DROP = [/^docs\/specs\/telemetry-/, /^docs\/specs\/batch-/, /^docs\/specs\/wf-measure-/, /^docs\/specs\/remote-runner-/, /(^|\/)\.claude\//, /(^|\/)\.impeccable\//, /\.cmd$/];
const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean)
  .concat(['LICENSE', 'SECURITY.md', 'TRADEMARKS.md', 'THIRD-PARTY-NOTICES.md'].filter((f) => fs.existsSync(path.join(ROOT, f))));
const picked = [...new Set(files)].filter((f) => KEEP.some((r) => r.test(f)) && !DROP.some((r) => r.test(f)) && fs.existsSync(path.join(ROOT, f)));
for (const f of picked) { const to = path.join(OUT, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), to); }
const readme = path.join(ROOT, 'docs', 'readme-draft', 'README.draft.md'); // 공개용 README (나중에 다듬음)
if (fs.existsSync(readme)) fs.copyFileSync(readme, path.join(OUT, 'README.md'));
const skipped = files.filter((f) => !picked.includes(f));
console.log(`복사 ${picked.length}개 → ${OUT}\n뺀 것 ${skipped.length}개 (상위 폴더별): ${[...new Set(skipped.map((f) => f.split('/').slice(0, 2).join('/')))].join(', ')}`);
