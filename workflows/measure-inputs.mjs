// 실측용 입력 만들기 (H단계): node workflows/measure-inputs.mjs <폴더> → 회의록·계약서 PDF·어지러운 폴더·중복 폴더·영수증 사진
// PDF·사진은 Edge 머리 없는 모드로 HTML을 찍어 만듦. 내용은 모두 지어낸 시험용 (실제 회사·사람 아님)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const OUT = path.resolve(process.argv[2] || 'measure-inputs');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
fs.mkdirSync(OUT, { recursive: true });
const w = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const edge = (args) => execFileSync(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(OUT, '.edge')}`, ...args], { stdio: 'ignore', timeout: 60000 });

// 1) 회의록
w(path.join(OUT, '회의록_0710.txt'), `주간 운영 회의 (7월 10일 목 10:00~11:00)
참석: 김지원(대표), 박서준(영업), 이하늘(마케팅), 최민호(개발)

1. 3분기 예산
- 지원: 3분기 예산안은 내가 다음 주 금요일(7/18)까지 초안 만들게요. 마케팅 비용은 하늘 님이 숫자 주세요.
- 하늘: 네, 광고비·콘텐츠 제작비 나눠서 7/15까지 드릴게요.
- 결정: 3분기 마케팅 예산 상한은 2,000만 원.

2. 고객 인터뷰
- 서준: 기존 고객 5곳 인터뷰 일정 잡겠습니다. 이번 달 안에 끝내는 걸로.
- 민호: 인터뷰 때 결제 화면 불편한 점도 물어봐 주세요. 질문지는 제가 월요일까지 공유할게요.

3. 가격 정책
- 지원: 경쟁사 3곳 가격 비교가 필요해요. 누가 할지는 다음 회의에서 정하죠.
- 결정: 연간 결제 할인율은 15%에서 20%로 올리는 쪽으로 검토 (확정은 8월).

4. 기타
- 민호: 서버 비용이 지난달보다 30% 늘었어요. 원인 분석해서 보고드릴게요. (기한 말 안 함)
- 하늘: 8월 웨비나 연사 섭외 중. 후보 2명.
다음 회의: 7월 17일 목 10:00
`);

// 2) 계약서 PDF (6쪽 정도)
const art = (n, t, b) => `<h2>제${n}조 (${t})</h2><p>${b}</p>`;
const filler = '본 조의 내용은 당사자 간 성실히 협의하여 정한다. 이 계약에서 정하지 않은 사항은 관련 법령과 일반 상관례에 따른다. '.repeat(6);
const arts = [
  ['목적', '이 계약은 갑(주식회사 한빛데이터)이 을(주식회사 누리소프트)에게 고객관리 시스템 유지보수 업무를 맡기고 그 대가를 정함을 목적으로 한다.'],
  ['정의', `"서비스"란 을이 갑에게 제공하는 시스템 점검, 장애 대응, 기능 개선을 말한다. ${filler}`],
  ['계약 기간', '계약 기간은 2026년 8월 1일부터 2028년 7월 31일까지 2년으로 한다. 기간 만료 90일 전까지 어느 쪽도 서면으로 해지 의사를 밝히지 않으면 같은 조건으로 1년씩 자동 갱신된다.'],
  ['업무 범위', `을은 월 1회 정기 점검과 장애 접수 후 4시간 안의 1차 대응을 한다. ${filler}`],
  ['대금', '갑은 을에게 월 4,500,000원(부가가치세 별도)을 매월 10일까지 지급한다. 지급이 늦어지면 연 12%의 지연 이자를 더한다.'],
  ['단가 조정', '을은 물가 상승 등 사정이 있으면 30일 전 통지로 월 대금을 10% 범위 안에서 올릴 수 있다. 갑의 동의는 필요하지 않다.'],
  ['비밀 유지', `양 당사자는 계약 기간과 종료 후 3년 동안 상대방의 영업 비밀을 지킨다. ${filler}`],
  ['손해 배상', '을의 고의 또는 중과실로 갑에게 손해가 생기면 을은 그 손해를 배상한다. 다만 배상액은 직전 12개월 대금 합계를 넘지 않는다.'],
  ['해지', '어느 한쪽이 계약을 중대하게 위반하고 14일 안에 고치지 않으면 상대방은 계약을 해지할 수 있다. 갑이 사정 없이 중도 해지하면 남은 기간 대금의 3개월분을 위약금으로 지급한다.'],
  ['지식재산', `을이 수행 중 만든 개선 코드의 권리는 갑에게 귀속한다. ${filler}`],
  ['분쟁 해결', '이 계약에 관한 분쟁은 서울중앙지방법원을 1심 관할 법원으로 한다.'],
];
const html = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><style>body{font-family:'Malgun Gothic',sans-serif;font-size:13pt;line-height:1.8;margin:40px}h1{text-align:center}h2{font-size:14pt;margin-top:28px;page-break-after:avoid}p{text-align:justify}</style>
<h1>시스템 유지보수 계약서</h1><p>주식회사 한빛데이터(이하 "갑")와 주식회사 누리소프트(이하 "을")는 다음과 같이 계약을 맺는다.</p>
${arts.map(([t, b], i) => art(i + 1, t, b + ' ' + filler)).join('')}
<p style="margin-top:40px">2026년 7월 20일<br>갑: 주식회사 한빛데이터 대표이사 (인)<br>을: 주식회사 누리소프트 대표이사 (인)</p></html>`;
const htmlPath = path.join(OUT, '.contract.html'); w(htmlPath, html);
edge([`--print-to-pdf=${path.join(OUT, '유지보수_계약서.pdf')}`, '--no-pdf-header-footer', 'file:///' + htmlPath.replace(/\\/g, '/')]);

// 3) 어지러운 업무 폴더 (내용은 짧은 글)
const messy = ['견적서_한빛_0612.xlsx', '견적서(최종).xlsx', '계약서_누리소프트_서명본.pdf', '계약서 초안 v2.docx', '세금계산서_6월.pdf', '세금계산서_5월.pdf', '영수증_스타벅스.jpg', '영수증 택시 0603.jpg',
  '회의록_0703.txt', '회의록_0710.txt', '제안서_A사.pptx', '제안서_A사_수정.pptx', '고객명단.xlsx', '고객 인터뷰 메모.docx', 'IMG_2041.png', 'IMG_2042.png', '스크린샷 2026-06-30.png',
  '사업자등록증.pdf', '통장사본.pdf', '급여대장_6월.xlsx', '마케팅_예산.xlsx', '광고_소재_v1.png', '광고_소재_v2.png', '웨비나_기획.docx', '보도자료_초안.docx', 'readme.txt', '새 텍스트 문서.txt',
  '다운로드.zip', '설치파일_v3.exe.txt', '노트.md'];
for (const f of messy) w(path.join(OUT, '업무폴더', f), `시험용 파일: ${f}\n`);

// 4) 중복 폴더: 60개 중 묶음 6개 (같은 내용 다른 이름·다른 폴더)
for (let i = 0; i < 48; i++) w(path.join(OUT, '중복시험', i % 2 ? '사진' : '문서', `파일_${String(i).padStart(2, '0')}.txt`), `고유 내용 ${i} ${'x'.repeat(i * 37)}`);
const dups = [['사진/IMG_0412.txt', '다운로드/IMG_0412 (1).txt'], ['문서/제안서_v3.txt', '바탕화면/제안서_최종.txt', '다운로드/제안서_v3 (2).txt'], ['문서/계약서.txt', '백업/계약서_복사본.txt'],
  ['사진/가족.txt', '백업/가족.txt'], ['문서/견적.txt', '다운로드/견적 (1).txt'], ['문서/메모.txt', '바탕화면/메모.txt']];
dups.forEach((g, k) => g.forEach((f) => w(path.join(OUT, '중복시험', f), `중복 묶음 ${k} ${'내용'.repeat(200 + k * 50)}`)));
w(path.join(OUT, '중복시험', '문서', '크기만같음_a.txt'), 'a'.repeat(500)); w(path.join(OUT, '중복시험', '문서', '크기만같음_b.txt'), 'b'.repeat(500)); // 크기 같고 내용 다름

// 5) 영수증 사진 6장 (7월 4장 + 6월 1장(기간 밖) + 흐린 1장)
const recs = [['2026-07-02 12:31', '김밥나라 역삼점', [['참치김밥', 4500], ['라볶이', 6500]], '신용카드'], ['2026-07-03 08:12', '카카오T 택시', [['운임', 18400]], '카카오페이'],
  ['2026-07-05 15:40', '다이소 강남점', [['A4 용지', 5000], ['볼펜 10개', 3000], ['파일철', 2000]], '현금'], ['2026-07-08 19:05', '한우마을 선릉점', [['한우 모둠 2인', 78000], ['공깃밥', 2000]], '법인카드'],
  ['2026-06-28 11:00', '교보문고 광화문', [['업무 도서', 22000]], '신용카드'], ['2026-07-09 ??:??', '(흐림)', [['품목 흐림', null]], '?']];
recs.forEach(([dt, shop, items, pay], i) => {
  const tot = items.reduce((s, [, v]) => s + (v || 0), 0);
  const blur = i === 5 ? 'filter:blur(2.2px);' : '';
  const h = `<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><body style="margin:0;background:#ddd"><div style="width:360px;margin:20px auto;background:#fff;padding:22px;font-family:'Malgun Gothic';font-size:15px;${blur}">
<div style="text-align:center;font-weight:bold;font-size:19px">${shop}</div><div style="text-align:center;font-size:12px">사업자 123-45-6789${i}</div><hr>
<div>${dt}</div><hr>${items.map(([n, v]) => `<div style="display:flex;justify-content:space-between"><span>${n}</span><span>${v == null ? '????' : v.toLocaleString('ko-KR')}</span></div>`).join('')}<hr>
<div style="display:flex;justify-content:space-between;font-weight:bold"><span>합계</span><span>${i === 5 ? '??,???' : tot.toLocaleString('ko-KR') + '원'}</span></div><div>결제: ${pay}</div></div></body></html>`;
  const hp = path.join(OUT, `.r${i}.html`); w(hp, h);
  fs.mkdirSync(path.join(OUT, '영수증'), { recursive: true });
  edge([`--screenshot=${path.join(OUT, '영수증', `receipt_${i + 1}.png`)}`, '--window-size=560,460', '--force-device-scale-factor=1', '--hide-scrollbars', 'file:///' + hp.replace(/\\/g, '/')]);
});
fs.rmSync(path.join(OUT, '.edge'), { recursive: true, force: true });
for (const f of fs.readdirSync(OUT)) if (f.startsWith('.') && f.endsWith('.html')) fs.rmSync(path.join(OUT, f));
console.log('입력 만듦:', OUT);
