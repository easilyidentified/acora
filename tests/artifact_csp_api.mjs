// 아티팩트 CSP = Claude 아티팩트와 같은 접속 (v9 A1, 서버·claude 안 씀): CSP 문자열 모양 · 허용 호스트가 모두 지침 원문(pages.md "What a page may load")에 있음 · 지침 주제 4개
// 사용: node tests/artifact_csp_api.mjs
import fs from 'node:fs';
import path from 'node:path';
import { artifactCsp, ARTIFACT_HOSTS } from '../shared/blockcsp.mjs';
import { artifactGuide, GUIDE_TOPICS } from '../server/agents/apptools.mjs';

let pass = 0, total = 0;
const ok = (c, n, x = '') => { total++; if (c) pass++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const O = 'http://127.0.0.1:4315';
const csp = artifactCsp(O), box = artifactCsp(O, { sandbox: true });
const dir = (n) => (csp.split('; ').find((d) => d.startsWith(n + ' ')) || '');

ok(dir('default-src') === "default-src 'none'" && dir('form-action') === "form-action 'none'" && box.startsWith('sandbox allow-scripts; ') && !csp.includes('sandbox'), 'C1 기본 막힘 · sandbox는 /raw만', csp);
ok(dir('script-src').includes("'unsafe-inline'") && dir('script-src').includes(`${O}/lib/`) && dir('script-src').includes('https://cdnjs.cloudflare.com') && dir('script-src').includes('https://cdn.jsdelivr.net/npm/'), 'C2 script = 인라인 + /lib + CDN', dir('script-src'));
ok(dir('style-src').includes('https://fonts.googleapis.com') && dir('font-src').includes('https://fonts.gstatic.com') && dir('connect-src') === 'connect-src https://fonts.gstatic.com', 'C3 글꼴 · connect = fonts.gstatic만 (12-04 실측)', csp);
ok(!/img-src[^;]*https:/.test(csp) && !/media-src[^;]*https:/.test(csp), 'C4 바깥 사진·미디어 막힘', dir('img-src'));

const pages = fs.readFileSync(path.join(import.meta.dirname, '../server/agents/artifact-guide/pages.md'), 'utf8');
const load = pages.split('## What a page may load')[1]?.split('\n## ')[0] || '';
const hosts = Object.values(ARTIFACT_HOSTS).flat().map((h) => h.replace(/^https:\/\//, ''));
const miss = hosts.filter((h) => !load.includes(h));
ok(load.length > 100 && !miss.length, 'C5 허용 호스트 ⊂ 지침 원문', miss.join(','));

const heads = GUIDE_TOPICS.map((t) => artifactGuide(t));
ok(GUIDE_TOPICS.join() === 'pages,design,editorial,diagrams,mcp' && artifactGuide('mcp').includes('watchTool(server, tool, input, handler, opts?)') && artifactGuide('mcp').includes('artifact_declare') && artifactGuide().includes('mcp (') && heads.every((h) => h.startsWith('# ') && !h.includes('가져온 날')) && artifactGuide().startsWith('Topics:') && artifactGuide('x').includes("'x' is not a topic"), 'C6 지침 주제 5개 (mcp = Claude describe_capabilities 원문 + Acora 줄, v15) · 날짜 줄 뺌 · 목록', heads.map((h) => h.slice(0, 12)).join('|'));

console.log(`\n${pass}/${total} 통과`);
process.exit(pass === total ? 0 : 1);
