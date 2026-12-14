// 글 속 주소 찾기 시험 (노드 v2 N3, shared/addrs.mjs). 서버·화면 없음
// A1 인터넷 주소 (끝 문장 부호 뺌·짧은 이름 = 사이트 › 마지막 마디) · A2 이 PC 경로 (Windows·/·~, 파일·폴더) · A3 skill /이름 · A4 아닌 것 (1/2, and/or, 다른 컴퓨터 경로, 한 마디 /x)
import { findAddrs, quotePath } from '../shared/addrs.mjs';

const r = {};
const log = (k, ok, extra = '') => { r[k] = !!ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${k}${extra ? ' — ' + extra : ''}`); };
const one = (s) => findAddrs(s).map((a) => `${a.kind}|${a.text}|${a.label}`).join(' ; ');

const a1 = one('참고 https://www.notion.so/team/%EA%B2%AC%EC%A0%81?x=1, 그리고 (http://a.com).');
log('A1 인터넷 주소', a1 === 'url|https://www.notion.so/team/%EA%B2%AC%EC%A0%81?x=1|notion.so › 견적 ; url|http://a.com|a.com', a1);
const a2 = one('D:\\영업\\단가표_2026.xlsx 와 C:/work/견적/ 폴더, ~/Desktop/a.png. 그리고 /usr/local/bin');
log('A2 이 PC 경로', a2 === 'file|D:\\영업\\단가표_2026.xlsx|단가표_2026.xlsx ; folder|C:/work/견적/|견적 ; file|~/Desktop/a.png|a.png ; folder|/usr/local/bin|bin', a2);
const s3 = '/견적서-작성 으로 쓰고 끝에 /요약.';
const a3 = one(s3), f3 = findAddrs(s3)[0];
log('A3 skill', a3 === 'skill|/견적서-작성|견적서-작성 ; skill|/요약|요약' && s3.slice(f3.from, f3.to) === '/견적서-작성', a3);
const a4 = one('1/2 and/or \\\\host\\share 그리고 x/y /a.b 끝');
log('A4 주소 아님', a4 === '', a4);

// A5 (v3 12-13) https 없는 도메인 · 빈칸 있는 경로 = 따옴표로 감싸면 칩 하나 · Windows 파일은 확장자까지 한 덩이 · 붙여넣기 감싸기
const a5 = one('naver.com에서 www.d-office.com/pricing, 메일 a@b.com 그리고 C:\\자료\\경쟁사 가격_12월.xlsx 와 "C:\\My Docs\\보고서 폴더" "/Users/a b/c.txt"');
log('A5 도메인·빈칸 경로', a5 === 'url|naver.com|naver.com ; url|www.d-office.com/pricing|d-office.com › pricing ; file|C:\\자료\\경쟁사 가격_12월.xlsx|경쟁사 가격_12월.xlsx ; folder|C:\\My Docs\\보고서 폴더|보고서 폴더 ; file|/Users/a b/c.txt|c.txt', a5);
log('A6 붙여넣기 감싸기', quotePath('C:\\My Docs\\a.txt') === '"C:\\My Docs\\a.txt"' && quotePath('~/a b') === '"~/a b"' && quotePath('C:\\a.txt') === null && quotePath('그냥 글 a b') === null && quotePath('"C:\\a b"') === null && quotePath('C:\\a b\nC:\\c d') === null);
const n = Object.values(r).filter(Boolean).length, all = Object.keys(r).length;
console.log(`\n${n}/${all} 통과`);
process.exit(n === all ? 0 : 1);
