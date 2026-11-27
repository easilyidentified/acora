// 실측 기록 모으기: node workflows/measure-report.mjs <기록 폴더> → 표(마크다운) + measured.json (workflow별 시간 범위·단계별 중앙값 초)
// 시간 = 시작~끝 벽시계(확인 지점 대기 뺌). 단계 시간 = 단계 답 글 시각 차이 (첫 단계는 시작 시각부터)
import fs from 'node:fs';
import path from 'node:path';

const DIR = process.argv[2];
const recs = fs.readdirSync(DIR).filter((f) => /\.r\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
const by = {};
for (const r of recs) (by[r.id] ||= []).push(r);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const out = {}, rows = [];
for (const [id, rs] of Object.entries(by).sort()) {
  const ok = rs.filter((r) => r.status === 'done').sort((a, b) => a.round - b.round);
  const secs = ok.map((r) => r.wallSec);
  // 단계별: 각 회차 md의 답 글 시각
  const per = {};
  for (const r of ok) {
    const md = fs.readFileSync(path.join(DIR, `${id}.r${r.round}.md`), 'utf8');
    const ats = [...md.matchAll(/^--- (\S+)$/gm)].map((m) => Date.parse(m[1]));
    let prev = Date.parse(r.startedAt);
    r.steps.forEach((s, i) => { if (ats[i]) { (per[s.node] ||= []).push(Math.round((ats[i] - prev) / 1000)); prev = ats[i]; } });
  }
  out[id] = { runs: secs, failed: rs.filter((r) => r.status !== 'done').map((r) => `r${r.round} ${r.status} ${r.err || ''}`.trim()), steps: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, med(v)])), ui: ok.map((r) => r.usedUi) };
  rows.push(`| ${id.replace('acora.', '')} | ${secs.join(' / ') || '-'} | ${secs.length ? `${Math.min(...secs)}~${Math.max(...secs)}초` : '-'} | ${ok.map((r) => r.usedUi).join(' / ')} | ${out[id].failed.join(', ') || '-'} |`);
}
fs.writeFileSync(path.join(DIR, 'measured.json'), JSON.stringify(out, null, 1));
console.log('| workflow | 회차별 초 | 범위 | ```ui 블록 수 | 실패 |\n|---|---|---|---|---|\n' + rows.join('\n'));
