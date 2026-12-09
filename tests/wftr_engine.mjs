// Community 번역 시험 (v17, docs/specs/next-build-v17.md): shared/wftr.mjs (판정·고르기·형식·나누기·번역) + tools/i18n-fill.mjs (가짜 Supabase · 가짜 모델)
//   진짜 claude 0회 · 진짜 Supabase 0회. 앱 서버 없음 (가짜 Supabase만 4300번대)
// 사용: node tests/wftr_engine.mjs
import { langOf, srcOf, pick, sameShape, chunks, translate, CHUNK_CHARS } from '../shared/wftr.mjs';
import { run } from '../tools/i18n-fill.mjs';
import { startFakeSupabase } from './fake-supabase.mjs';

const PORT = +(process.env.PORT || process.env.TEST_PORT || 4315) + 3;
const results = [];
const log = (k, ok, detail = '') => { results.push({ k, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };

// 가짜 모델: 글자를 언어 표시로 바꿈 (한→[en]…, 영→[ko]…) · 구조(코드·주소·제목·빈칸)는 그대로 둠. bad = 처음 n번 구조를 깸
function fakeModel({ bad = 0, long = false } = {}) {
  const calls = [];
  const conv = (s, to) => { let code = false; return s.split('\n').map((l) => { if (/^\s*```/.test(l)) { code = !code; return l; } return code || /^\s*$|^https?:/.test(l) ? l : l.replace(/^(#{1,6} )?(.*)$/, (m, h, rest) => `${h || ''}[${to}]${rest}`); }).join('\n'); }; // 코드 블록 안은 그대로
  const call = async ({ system, prompt, schema }) => {
    calls.push({ system, prompt, schema });
    const to = /into Korean/.test(prompt) ? 'ko' : 'en', keys = Object.keys(schema.properties);
    if (bad > 0) { bad--; return keys[0] === 'text' ? { text: '```\nbroken' } : Object.fromEntries(keys.map((k) => [k, ''])); }
    if (keys[0] === 'text') { const md = prompt.split('\n\n').slice(1).join('\n\n'); return { text: conv(md, to) }; }
    const src = JSON.parse(prompt.slice(prompt.indexOf('{')));
    return Object.fromEntries(keys.map((k) => [k, long ? 'x'.repeat(200) : `[${to}]${src[k]}`.slice(0, 40)]));
  };
  return { call, calls };
}

try {
  // E1 판정·지문
  log('E1 언어 판정·지문', langOf('주간 보고서') === 'ko' && langOf('SEO audit') === 'en' && langOf('Threads 자동화') === 'ko' && langOf('') === 'en'
    && srcOf({ title: 'a', summary: 'b', readme: 'c' }) === srcOf({ title: 'a', summary: 'b', readme: 'c' }) && srcOf({ title: 'a' }) !== srcOf({ title: 'b' }) && srcOf({}).length === 16);

  // E2 고르기: 번역 있으면 번역, 없으면 원문 · 칸별 · readme는 있을 때만 · 상한 넘는 번역은 원문
  const row = { title: 'SEO audit', summary: '사이트 점검', tr: { ko: { title: '[ko]SEO 점검' }, en: { summary: 'Site check' } } };
  const en = pick(row, 'en'), ko = pick(row, 'ko'), noTr = pick({ title: 't', summary: 's' }, 'en');
  const rd = pick({ title: 't', readme: '원문', tr_readme: { en: 'English' } }, 'en'), over = pick({ title: 't', tr: { en: { title: 'x'.repeat(81) } } }, 'en');
  log('E2 고르기', en.title === 'SEO audit' && en.summary === 'Site check' && ko.title === '[ko]SEO 점검' && ko.summary === '사이트 점검' && !('readme' in en)
    && noTr.title === 't' && rd.readme === 'English' && pick({ readme: '원문' }, 'en').readme === '원문' && over.title === 't', JSON.stringify({ en, ko }));

  // E3 형식 같음
  const md = '## 설치\n\n```\nnpx x\n```\n\n{{종목}} 보기 https://a.b/c community:u/1.png';
  log('E3 형식 검사', sameShape(md, md.replace('설치', 'Install').replace('보기', 'see')) && !sameShape(md, md.replace('```\nnpx x\n```', 'npx x'))
    && sameShape('자세한 건 https://x.com에서 보세요', 'See details at https://x.com.') && sameShape('설명\n\n\n```sh\nnpm i\n```', 'Desc\n\n```sh\nnpm i\n```')
    && sameShape('[링크](https://a.b/c)를 보세요', 'See [link](https://a.b/c)') && sameShape('## 설치\n```\n## 주석\n```', '## Install\n```\n## 주석\n```')
    && !sameShape(md, md.replace('npx x', 'npx y')) && !sameShape(md, md.replace('{{종목}}', '{{ticker}}')) && !sameShape(md, md.replace('https://a.b/c', '')) && !sameShape(md, md.replace('## 설치', '설치')));

  // E4 나누기: 늘 ## 단위로 묶고, 합치면 원문 · 상한 200KB 글 → 덩어리마다 CHUNK_CHARS 안 (코드 블록 안은 안 자름)
  const big = Array.from({ length: 40 }, (_, i) => `## 절 ${i}\n\n${'가나다라 '.repeat(800)}\n\n\`\`\`\n${'code line\n'.repeat(20)}\`\`\`\n\n`).join(''), cs = chunks(big);
  const fenceOk = cs.every((c) => ((c.match(/^\s*```/gm) || []).length % 2) === 0);
  const codeHash = '## 가\n\n```sh\n## 주석\n' + 'x\n'.repeat(CHUNK_CHARS / 2) + '```\n\n## 나\n' + '다 '.repeat(CHUNK_CHARS / 2) + '\n', ch = chunks(codeHash);
  const inner = ch.every((c) => ((c.match(/^[ \t]*```/gm) || []).length % 2) === 0) && ch.join('') === codeHash && !ch.some((c) => c.startsWith('## 주석'));
  log('E4 나누기', inner && cs.join('') === big && cs.length > 1 && cs.every((c) => c.length <= CHUNK_CHARS) && fenceOk && Buffer.byteLength(big) > 150 * 1024 && chunks('짧은 글').length === 1,
    `덩어리 ${cs.length} 최대 ${Math.max(...cs.map((c) => c.length))}자 · 원문 ${Math.round(Buffer.byteLength(big) / 1024)}KB`);

  // E5 번역: 칸마다 반대 언어 (제목 영어 → ko · 요약·소개 글 한국어 → en) · 같은 대상 언어끼리 한 번 · 지문 남김
  const m5 = fakeModel(), r5 = await translate({ title: 'SEO audit', summary: '사이트 점검 도구', readme: '## 이럴 때\n\n점검할 때\n\n```\nnpx seo\n```\n' }, m5.call);
  log('E5 칸별 양쪽 번역', r5.tr.ko?.title === '[ko]SEO audit' && r5.tr.en?.summary === '[en]사이트 점검 도구' && !r5.tr.en?.title && /^## \[en\]이럴 때/.test(r5.tr_readme.en || '') && r5.tr_readme.en.includes('```\nnpx seo\n```')
    && r5.failed.length === 0 && r5.tr.src === srcOf({ title: 'SEO audit', summary: '사이트 점검 도구', readme: '## 이럴 때\n\n점검할 때\n\n```\nnpx seo\n```\n' }) && m5.calls.length === 3, JSON.stringify(r5));

  // E6 형식 깨짐 → 한 번 다시 → 됨 · 두 번 깨짐 → 그 칸 빠짐 + 지문 안 남김 (다음 번에 다시) · 상한 넘음 = 깨짐
  const r6a = await translate({ title: '제목', readme: '본문' }, fakeModel({ bad: 1 }).call), r6b = await translate({ title: '제목', readme: '본문' }, fakeModel({ bad: 4 }).call);
  const r6c = await translate({ title: '제목' }, fakeModel({ long: true }).call);
  // 칸마다 따로: 요약만 넘치면 제목은 남김 · 폭 기준 (영어 80자 제목 = 한국어 40자 폭 → 통과)
  const r6d = await translate({ title: '제목', summary: '요약' }, async ({ schema }) => Object.fromEntries(Object.keys(schema.properties).map((k) => [k, k === 'title' ? 'T'.repeat(80) : 'S'.repeat(241)])));
  const okSplit = r6d.tr.en?.title?.length === 80 && !r6d.tr.en.summary && r6d.failed.join() === 'summary';
  log('E6 깨지면 원문', r6a.failed.length === 0 && r6a.tr.en?.title && r6b.failed.includes('title') && r6b.failed.includes('readme') && !r6b.tr.src && !r6b.tr.en && !r6b.tr_readme.en
    && r6c.failed.includes('title') && !r6c.tr.src && okSplit, JSON.stringify({ a: r6a.failed, b: r6b.failed, c: r6c.failed }));

  // E7 채우기 도구 (가짜 Supabase): 한 바퀴 → 두 표에 번역 · 다시 돌림 = 호출 0 · 좋아요만 바뀜 = 호출 0 · 원문 바뀜 = 그 줄만 · 공개 안 된 줄은 안 읽음
  const FK = await startFakeSupabase(PORT);
  try {
    FK.seed({ id: 'kim.weekly', version: '1.0.0', title: '주간 보고서', summary: '매주 정리', pack: { readme: '## 활용 목적\n\n보고서' } });
    FK.seed({ id: 'kim.wait', version: '1.0.0', title: '대기', status: 'pending', pack: { readme: '' } });
    FK.addSkill({ id: 'skill.seo', repo: 'a/seo', ref: 'a'.repeat(40), plugin: 'seo', title: 'SEO audit', summary: '사이트 점검', readme: '## 이럴 때 쓰세요\n\n- 점검' });
    const env = { url: FK.url, key: FK.key, tok: 'fake-push-token', log: () => {} };
    const m7 = fakeModel(), r7 = await run({ ...env, call: m7.call });
    const w = FK.workflows.get('kim.weekly'), s = FK.skills.get('skill.seo');
    const first = r7.done === 2 && r7.failed.length === 0 && w.tr.en?.title === '[en]주간 보고서' && /\[en\]활용 목적/.test(w.tr_readme.en || '') && s.tr.ko?.title === '[ko]SEO audit' && s.tr.en?.summary === '[en]사이트 점검'
      && /\[en\]이럴 때/.test(s.tr_readme.en || '') && Object.keys(FK.workflows.get('kim.wait').tr).length === 0;
    const n7 = m7.calls.length, r7b = await run({ ...env, call: m7.call }); s.likes = 5; s.tries = 9; const r7c = await run({ ...env, call: m7.call });
    const quiet = r7b.done === 0 && r7b.skipped === 2 && r7c.done === 0 && m7.calls.length === n7;
    s.summary = '사이트 점검 도구'; const r7d = await run({ ...env, call: m7.call });
    const again = r7d.done === 1 && r7d.skipped === 1 && s.tr.en?.summary === '[en]사이트 점검 도구';
    log('E7 채우기 도구', first && quiet && again, JSON.stringify({ r7: [r7.done, r7.failed], b: [r7b.done, r7b.skipped], c: r7c.done, calls: [n7, m7.calls.length], d: [r7d.done, r7d.skipped] }));

    // E8 --dry = 쓰기·호출 없음 · 틀린 토큰 = 실패로 남음(번역 칸 그대로) · --id = 그 줄만 · 사용자 insert의 번역 칸은 비움(006 guard 흉내)
    s.title = 'SEO auditor'; const m8 = fakeModel(), before = JSON.stringify(s.tr);
    const r8a = await run({ ...env, call: m8.call, dry: true }), r8b = await run({ ...env, tok: 'wrong', call: m8.call }), r8c = await run({ ...env, call: m8.call, id: 'kim.weekly' });
    log('E8 dry·토큰·id', r8a.todo === 1 && JSON.stringify(s.tr) === before && r8b.failed.length === 1 && /denied/.test(r8b.failed[0].why) && JSON.stringify(s.tr) === before
      && r8c.todo === 0 && r8c.skipped === 1, JSON.stringify({ a: r8a.todo, b: r8b.failed, c: [r8c.todo, r8c.skipped] }));
  } finally { await FK.close(); }
} catch (e) {
  log('ERROR', false, e.stack);
} finally {
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exitCode = pass === results.length ? 0 : 1; // exit() 대신: 닫히는 중인 연결이 있으면 Windows에서 libuv 단언 오류
}
