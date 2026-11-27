<!-- 초안. easilyidentified/acora, docs/readme/*.png 자리는 공개 전에 바꿈 (design.md '공개 전 채울 것') -->

<p align="right"><b>한국어</b> · <a href="README.en.md">English</a></p>

<div align="center">
  <img src="build/icon.png" alt="Acora" width="96" height="96">
  <h1>Acora</h1>
  <p><b>Claude에게 일을 단계로 맡기고, 결과를 화면으로 받는 Windows 앱</b></p>
  <p>모든 데이터는 내 PC에. Claude 구독만 있으면 됩니다.</p>

  <p>
    <a href="https://github.com/easilyidentified/acora/releases/latest"><img alt="최신 버전" src="https://img.shields.io/github/v/release/easilyidentified/acora?label=%EC%B5%9C%EC%8B%A0%20%EB%B2%84%EC%A0%84"></a>
    <a href="https://github.com/easilyidentified/acora/releases"><img alt="다운로드" src="https://img.shields.io/github/downloads/easilyidentified/acora/total?label=%EB%8B%A4%EC%9A%B4%EB%A1%9C%EB%93%9C"></a>
    <a href="LICENSE"><img alt="AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
  </p>

  <p>
    <a href="https://github.com/easilyidentified/acora/releases/latest"><b>Windows용 다운로드</b></a>
  </p>
  <sub>준비물: Windows 10·11 (64비트) · Claude Pro·Max 구독 또는 Anthropic API 키</sub><br>
  <sub>Claude Code는 처음 실행할 때 앱이 설치를 도와줍니다.</sub>
</div>

<br>

<p align="center">
  <!-- 이미지 1: 바로 써보기 → 단계 진행 → 결과 화면 (12~15초 GIF) -->
  <img src="docs/readme/hero.gif" alt="Workflows에서 '회의록 → 할 일 정리'를 바로 써보고 결과 표를 받는 모습" width="860">
</p>

---

## 맡길 수 있는 일

설치하면 바로 쓸 수 있는 공식 workflow 8개가 들어 있습니다. 카드를 누르고 [바로 써보기]를 누르면 시작합니다.

| 일 | 결과 | 예상 시간 |
|---|---|---|
| 회의록 → 할 일 정리 | 담당·기한이 붙은 할 일 표 + 공유용 요약 | 1~3분 |
| 긴 문서·계약서 요약 | 핵심 조항·기한·금액·위험을 쪽수와 함께 1쪽으로 | 2~5분 |
| 폴더 구조 제안·만들기 | 업무에 맞는 폴더 구조와 이름 규칙 (확인 후 빈 폴더만 만듦) | 2~4분 |
| 중복 파일 찾기 | 내용이 같은 파일 보고서 (지우지 않음) | 2~5분 |
| 영수증 → 경비 엑셀 | 날짜·가게·금액·분류가 있는 경비 엑셀 | 4~8분 |
| 회사 첫 검토 메모 | 상장사 개요·재무 3년·공시·뉴스·실사 질문 1장 | 4~8분 |
| 보유 종목 아침 브리핑 | 종목마다 전일 종가·공시·뉴스 3줄 (출처 포함) | 2~4분 |
| 이번 주 시황 → 블로그 글 | 출처가 붙은 블로그 초안 + 제목 3안 | 5~10분 |

- 시간은 예상치이며 문서 크기·종목 수에 따라 달라집니다.
- 금융 관련 결과는 정보 정리용이며 투자 권유가 아닙니다.
- 다른 사람이 만든 workflow는 [Community](#community)에서 더 받을 수 있습니다.

---

## 무엇이 다른가

**단계를 그려서 지시합니다**
긴 프롬프트 대신 단계 상자를 잇습니다. 갈래(조건)와 확인 지점(여기서 멈추고 내가 확인)도 넣을 수 있습니다.

<!-- 이미지 2: 입력칸 workflow 편집 — 단계 상자 3~4개 + 갈래 + 확인 깃발 -->
<img src="docs/readme/workflow-editor.png" alt="단계 상자와 갈래로 workflow를 그리는 화면" width="760">

**결과를 화면으로 받습니다**
표·차트·보고서가 대화 옆 패널에 열리고, 저장하면 agent 페이지에 쌓입니다.

<!-- 이미지 3: agent 대화 + 오른쪽 아티팩트 패널 -->
<img src="docs/readme/artifact.png" alt="대화 오른쪽에 결과 화면이 열린 모습" width="760">

**바로 쓸 수 있는 일 목록이 있습니다**
Workflows에서 걸리는 시간·준비물·단계·결과물 예시를 먼저 보고 시작합니다.

<!-- 이미지 4: Workflows 카드 목록 + 오른쪽 패널 -->
<img src="docs/readme/workflows.png" alt="Workflows 카드 목록과 상세 패널" width="760">

**나를 아는 agent를 여러 개 둡니다**
agent마다 지침(항상 지킬 것)과 메모리(대화에서 기억한 것)를 가집니다. 업무별로 나눠 쓸 수 있습니다.

**같은 일을 매일 자동으로 돌립니다**
Automation으로 매일·매주·N시간마다 같은 일을 실행합니다. 결과는 알림으로 받습니다. (앱이 켜져 있을 때만)

---

## 설치

1. [최신 버전](https://github.com/easilyidentified/acora/releases/latest)에서 `Acora-Setup-x.y.z.exe`를 받습니다.
2. 실행합니다. 파란 경고 창이 뜨면 **[추가 정보] → [실행]** 을 누릅니다.
3. 첫 화면 안내에 따라 Claude에 연결합니다. Claude Code가 없으면 앱이 공식 설치를 진행합니다.

<details>
<summary><b>파란 경고 창("Windows의 PC 보호")이 뜨는 이유</b></summary>

<br>

Acora 설치 파일에는 아직 코드 서명이 없습니다. 서명이 없는 프로그램은 Windows가 처음 보는 프로그램으로 분류해 이 창을 띄웁니다.

<!-- 이미지 5, 6: 경고 창 (누르기 전 / [실행] 버튼이 보이는 상태) -->
<img src="docs/readme/smartscreen-1.png" alt="Windows의 PC 보호 창" width="360"> <img src="docs/readme/smartscreen-2.png" alt="추가 정보를 누른 뒤 실행 버튼" width="360">

- 받은 파일이 원본인지 확인하려면, 받은 폴더에서 PowerShell을 열고 아래 명령의 결과를 Releases 페이지의 SHA-256 값과 비교합니다.
  ```powershell
  Get-FileHash .\Acora-Setup-x.y.z.exe -Algorithm SHA256
  ```
- [실행] 버튼이 보이지 않으면 Windows 11의 "스마트 앱 컨트롤"이 켜져 있는 경우입니다. 이 경우 [이슈](https://github.com/easilyidentified/acora/issues)로 알려 주세요.
- 소스 코드는 이 저장소에 모두 공개되어 있습니다.

</details>

- 새 버전은 아직 자동으로 설치되지 않습니다. Releases에서 새 설치 파일을 받아 실행하면 데이터는 그대로 둔 채 업데이트됩니다.

---

## 내 데이터는 어디에

Acora에는 별도 계정이나 클라우드 저장소가 없습니다.

| 내 PC에만 남는 것 | 밖으로 나가는 것 |
|---|---|
| 대화 · agent · 지침·메모리 · 올린 파일 | 대화 내용 → Claude Code를 거쳐 Anthropic (Claude를 쓰는 것과 같음) |
| 아티팩트 · 보드 · Automation과 실행 기록 | Community에 내가 올린 workflow와 누른 좋아요 → Community 서버 |
| 내려받은 workflow · Saved 목록 · 설정 | |

- 저장 위치: `%APPDATA%\Acora\data`
- 사용 통계를 수집하지 않습니다.
- API 키를 넣으면 Windows 암호화(DPAPI)로 저장되며 화면에 다시 보이지 않습니다.

---

## 자주 묻는 질문

<details>
<summary><b>비용이 드나요?</b></summary>

Acora는 무료입니다. AI는 내 Claude 구독(Pro·Max) 또는 Anthropic API 키를 씁니다. API 키를 쓰면 사용량만큼 Anthropic에 비용이 청구됩니다.
</details>

<details>
<summary><b>Claude Code를 몰라도 쓸 수 있나요?</b></summary>

네. 명령어를 입력할 일이 없습니다. 첫 실행 때 앱이 Claude Code 설치와 로그인을 안내합니다.
</details>

<details>
<summary><b>AI가 내 파일을 마음대로 지우거나 바꾸지 않나요?</b></summary>

입력칸 아래 Mode로 정합니다. Manual은 바꾸기 전에 항상 묻고, Plan은 계획만 세우고 아무것도 바꾸지 않습니다. 묻는 경우 대화에 [허용] [거절] 카드가 뜹니다.
</details>

<details>
<summary><b>Mac에서도 되나요?</b></summary>

지금은 Windows만 지원합니다.
</details>

<details>
<summary><b>Community에서 받은 workflow는 안전한가요?</b></summary>

받기 전에도 패널에서 단계와 하는 일을 모두 볼 수 있습니다. 제목 옆 체크 표시는 공식 또는 검수된 workflow입니다. 검수되지 않은 것은 내용을 읽고 시작하세요.
</details>

<details>
<summary><b>앱을 닫으면 Automation도 멈추나요?</b></summary>

창을 닫으면 트레이로 숨고 Automation은 계속 돕니다. 트레이 메뉴의 [완전 종료]를 누르면 멈춥니다.
</details>

---

## Community

- Workflows 화면 오른쪽 위 Community 버튼에서 다른 사람이 만든 workflow를 받고, 좋아요를 누를 수 있습니다.
- 내 workflow를 올리려면 Community 화면의 올리기 아이콘 → 이메일 코드 로그인 → 대화에서 보낸 workflow 선택. 검수 뒤 공개됩니다. 이메일은 공개되지 않습니다.

## 버그 신고·제안

- [Issues](https://github.com/easilyidentified/acora/issues)에 남겨 주세요. 화면 캡처가 있으면 빨리 고칠 수 있습니다.
- 코드 기여 방법은 [CONTRIBUTING.md](CONTRIBUTING.md), 개발 환경은 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)에 있습니다.

## 라이선스·상표

- 소스 코드: [AGPL-3.0](LICENSE)
- "Acora" 이름과 로고는 상표입니다. 수정한 버전을 배포할 때는 다른 이름과 로고를 써 주세요. 자세한 범위: [TRADEMARKS.md](TRADEMARKS.md)
- Acora는 Anthropic과 제휴·보증 관계가 없는 독립 프로젝트입니다. Claude는 Anthropic, PBC의 상표입니다.
