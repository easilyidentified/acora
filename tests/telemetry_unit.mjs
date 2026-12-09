// 익명 사용 통계 단위 시험 (shared/telemetry.cjs, docs/specs/telemetry-v0.md). 서버·Electron 없음, 가짜 받는 서버 하나
// T1 켜짐 판단 (main 한 곳): 키 없음·DO_NOT_TRACK=1·ACORA_TELEMETRY=0·개발 실행 = 꺼짐 · 시험 주소 있으면 켜짐 · 설치본 켜짐 · 환경변수 키가 설정보다 우선
// T2 ID: 처음 만들고 다음에도 같음 · 깨진 파일 = 새 ID · 파일 = {id}만
// T3 보내기 모양: PostHog capture 주소·api_key·distinct_id·공통 속성 · 꺼진 cfg = 요청 0
// T4 받는 서버가 죽어 있거나 5초 늦어도 예외 없이 3초 시간 제한 안에서 끝남 (부르는 쪽은 바로 돌아옴)
// T5 오류: 메시지 글·스택 안 나감 · name·code·fn만 · 식별자 아닌 값은 빈칸 · 같은 오류 1번
// 사용: node tests/telemetry_unit.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { decide, createTelemetry } = createRequire(import.meta.url)('../shared/telemetry.cjs');

const results = [];
const log = (k, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${k} ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'acora-tm-'));
const CANARY = 'LEAK_CANARY_7f3';

// 가짜 받는 서버: 받은 본문을 모음, delay = 답을 늦춤
const got = []; let delay = 0;
const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { got.push({ url: req.url, body: JSON.parse(b || '{}') }); setTimeout(() => { try { res.end('{}'); } catch {} }, delay); }); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const HOST = `http://127.0.0.1:${srv.address().port}`;
const until = async (fn, ms = 3000) => { for (let t = 0; t < ms; t += 50) { if (fn()) return true; await sleep(50); } return !!fn(); };

try {
  // T1
  const d = (env, packaged = false, conf = { host: 'https://x.invalid', key: 'phc_conf' }) => decide({ packaged, dataDir: path.join(DIR, 'd1'), version: '9.9.9', env, conf });
  const off = [d({}, true, { host: 'https://x', key: '' }), d({ DO_NOT_TRACK: '1' }, true), d({ ACORA_TELEMETRY: '0' }, true), d({}, false)];
  const testOn = d({ ACORA_TELEMETRY_HOST: HOST }), pkgOn = d({}, true), envKey = d({ ACORA_TELEMETRY_HOST: HOST, ACORA_TELEMETRY_KEY: 'phc_env' }), internal = d({ ACORA_TELEMETRY_INTERNAL: '1' }, true);
  log('T1 켜짐 판단', off.every((x) => x === null) && testOn?.host === HOST && testOn.key === 'phc_conf' && pkgOn?.host === 'https://x.invalid' && envKey?.key === 'phc_env' && internal?.internal === true && pkgOn.internal === false && pkgOn.version === '9.9.9',
    JSON.stringify(off) + ' ' + JSON.stringify(testOn));

  // T2
  const f2 = path.join(DIR, 'd1', 'telemetry.json'), id1 = pkgOn.id, id2 = d({}, true).id, file = JSON.parse(fs.readFileSync(f2, 'utf8'));
  fs.writeFileSync(f2, '{깨짐'); const id3 = d({}, true).id;
  log('T2 ID 하나·깨지면 새로', id1 === id2 && id1 === testOn.id && Object.keys(file).join() === 'id' && file.id === id1 && id3 && id3 !== id1 && JSON.parse(fs.readFileSync(f2, 'utf8')).id === id3, `${id1} ${id3}`);

  // T3
  const cfg = { id: 'test-id-0001', host: HOST, key: 'phc_test', version: '9.9.9', internal: false };
  const tm = createTelemetry(cfg, { lang: () => 'ko' }), offTm = createTelemetry(null);
  offTm.capture('app_opened', {}); offTm.error('main', new Error(CANARY));
  tm.capture('app_opened', { engines_ready: 1, screen: 'main' });
  await until(() => got.length >= 1);
  const g = got[0], P = g?.body.properties || {};
  log('T3 보내기 모양·꺼짐 = 요청 없음', got.length === 1 && g.url === '/i/v0/e/' && g.body.api_key === 'phc_test' && g.body.distinct_id === 'test-id-0001' && g.body.event === 'app_opened' && !!g.body.timestamp
    && P.app_version === '9.9.9' && P.app_lang === 'ko' && P.is_internal === false && !!P.$os && !!P.arch && 'timezone' in P && P.engines_ready === 1 && offTm.on === false, JSON.stringify(g?.body));

  // T4 늦은·죽은 받는 서버
  delay = 5000; got.length = 0;
  const slow = createTelemetry({ ...cfg }), dead = createTelemetry({ ...cfg, host: 'http://127.0.0.1:1' });
  const t0 = Date.now(); let threw = false;
  try { slow.capture('message_sent', {}); dead.capture('message_sent', {}); } catch { threw = true; }
  const back = Date.now() - t0;
  await sleep(3600); // 3초 시간 제한 뒤에도 앞서 던진 예외 없음 (처리 안 된 거절이 있으면 이 프로세스가 꺼짐)
  log('T4 늦은·죽은 받는 곳 = 바로 돌아옴·예외 없음', !threw && back < 100, `${back}ms`);
  delay = 0;

  // T5 오류
  got.length = 0;
  const e1 = Object.assign(new TypeError(`${CANARY} C:\\Users\\홍길동\\a.txt`), { code: 'ENOENT' });
  function boomFn() { return new Error(CANARY); }
  tm.error('server', e1); tm.error('server', e1); tm.error('renderer', { name: `bad name ${CANARY}`, code: 'x y', fn: `${CANARY} 글` }); tm.error('main', boomFn());
  await until(() => got.length >= 3); await sleep(200);
  const errs = got.map((x) => x.body.properties), raw = JSON.stringify(got);
  const e1p = errs.find((x) => x.where === 'server'), rp = errs.find((x) => x.where === 'renderer'), mp = errs.find((x) => x.where === 'main');
  log('T5 오류 = name·code·fn만·같은 오류 1번', got.length === 3 && got.every((x) => x.body.event === 'app_error') && !raw.includes(CANARY) && !raw.includes('홍길동')
    && e1p?.name === 'TypeError' && e1p.code === 'ENOENT' && rp?.name === '' && rp.code === '' && rp.fn === '' && mp?.fn === 'boomFn' && !('message' in e1p) && !('stack' in e1p), JSON.stringify(errs));
} finally {
  srv.close(); fs.rmSync(DIR, { recursive: true, force: true });
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
