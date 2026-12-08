<div align="center">
  <img src="build/icon.png" alt="Acora" width="96" height="96">
  <h1>Acora</h1>
  <h3>하고 싶은 것과 목표만 만드세요.<br>Agent가 명확한 단계와 조건을 세우고 무조건 달성해냅니다.</h3>
  <p>시각적으로 쉽게 프롬프팅 하여 하네스와 루프를 만드세요. 내 Claude Code·Codex 요금제로 돌아갑니다.</p>
  <p>
    <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Setup.exe"><img alt="Windows용 다운로드" src="docs/readme/download-windows.svg" height="48"></a>
    &nbsp;
    <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Mac-arm64.dmg"><img alt="Mac용 다운로드" src="docs/readme/download-mac.svg" height="48"></a>
    <br><sub>Intel Mac은 <a href="https://github.com/easilyidentified/acora/releases/latest/download/Acora-Mac-x64.dmg">여기</a> · <a href="README.md">English</a></sub>
  </p>
  <p>
    <a href="LICENSE"><img alt="license AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-blue"></a>
    <a href="https://github.com/easilyidentified/acora/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/easilyidentified/acora?label=release"></a>
  </p>
</div>

## 문제

AI 모델은 똑똑합니다. 그런데 agent에게 실제 일을 매번 같은 방식으로 끝까지 시키기는 여전히 어렵습니다.

- CLAUDE.md를 고치고, 긴 프롬프트를 쓰고, 하네스와 루프를 공부하곤 합니다.
- 그럼에도 불구하고, agent는 중간에 멈추거나, 단계를 건너뛰거나, 실행할 때마다 다른 형식으로 결과를 가져오죠.
- 예약해 둔 작업이 실패해도 직접 들어가 보기 전까지는 모릅니다.
- 애초에 어떤 단계를 시켜야 하는지도 모르곤 하죠(AI를 극한으로 사용하고 있다고 자신있게 얘기할 수 있나요?).

결국, 작은 일 하나에 직접 하는 것보다 더 많은 시간이 듭니다.

## 해결

**AI가 일관되게 성공해낼 수밖에 없는 명확한 워크플로를 작동시키세요.**

- 캔버스에 일을 쪼개고, 성공의 조건을 걸어 놓으세요. 물론 이런 설계 자체는 AI가 매우 잘합니다. 우리는 실제로 그걸 잘 수행할 수 있도록 목줄만 걸어두면 되는 거죠.
- Acora는 agent에게 한 번에 한 단계씩 넘기고, 그 단계의 조건이 맞을 때까지 다음으로 가지 않습니다. 그래서 매번 같은 길로 끝까지 갑니다. 잘 도는 workflow는 예약해 두거나, 남이 이미 만든 것에서 시작할 수 있습니다.

실제로는 이렇게 보입니다.

<table>
  <tr>
    <td width="44%">
      <sub>Workflow</sub>
      <h3>클릭으로 잇는 단계</h3>
      노드를 이어 단계·갈래·반복을 만드세요. agent는 코드로 각 단계에 묶이고, 갈래는 조건을 통과할 때까지 되풀이합니다. 매번 같은 순서, 같은 결과 형식.
    </td>
    <td><img src="docs/readme/workflow.gif" alt="노드를 클릭해 단계·갈래·반복을 잇고, agent에게 workflow 초안을 부탁하는 모습" width="100%"></td>
  </tr>
  <tr>
    <td width="44%">
      <sub>Automation</sub>
      <h3>정해진 때 돌고, 다 보입니다</h3>
      어떤 workflow든 매일·매주·몇 시간마다 돌리세요. 언제 돌았고 어디서, 왜 멈췄는지 보이니 조용히 실패하는 일이 없습니다. 내가 나설 필요 없는 문제는 허용한 범위 안에서 agent가 처리하고 계속 갑니다.
    </td>
    <td><img src="docs/readme/automation.gif" alt="큰 workflow를 매일 04:00에 돌도록 두고 실행 기록을 보는 모습" width="100%"></td>
  </tr>
  <tr>
    <td width="44%">
      <sub>Community</sub>
      <h3>남이 만든 단계에서 시작</h3>
      여전히 뭘 어떻게 해야 할지 모르겠다고요? 전문적인 노하우와 지식을 활용해 실제 결과물을 만들어내는 workflow를 바로 가져와 사용하세요. 이제 남은 것은 도전을 향한 목표와 의지뿐입니다.
    </td>
    <td><img src="docs/readme/community.gif" alt="Community에서 공유된 workflow를 열고 빈칸을 채워 실행하는 모습" width="100%"></td>
  </tr>
</table>

## 제가 매일 돌리는 것

<img src="docs/readme/daily.gif" alt="skill 수집 Automation: 캔버스·목록·간단히 보기, 실행, 결과가 올라가는 공개 skill 목록" width="100%">

<p align="center"><sub>Automation 하나의 캔버스·목록·간단히 보기, 실행, 그리고 결과가 가는 곳.</sub></p>

**매일 04:00: GitHub에서 쓸 만한 skill 모으기**

후보 찾기 → 정해 둔 기준으로 50개 거르기 → 5묶음 동시에 쓰기 → 검사 → 공개

결과: [공개 skill 목록](https://acora-iljalhae-workflowsskills.pages.dev/#/skills). 매일 아침 늘어납니다.

이 밖에 돌리는 것:

- 한 번씩 하지만 방법이 정해진 일
  - 출처가 모두 확인될 때까지 반복하는 리서치 (주장마다 원문 인용)
  - 가설 검증 (ACH)
  - 부동산 경매 권리 분석
  - 등
- 매일 도는 Automation
  - 원하는 숫자만 모은 PostHog 대시보드
  - 비행기표 최저가 추적
  - 인스타·스레드 게시물 제작과 게시, 반응 분석
  - 등

## 설치

1. [Releases](https://github.com/easilyidentified/acora/releases/latest)에서 설치 파일을 받습니다.
2. 아직 코드 서명이 없습니다. Windows에서 파란 경고 창이 뜨면 **[추가 정보] → [실행]** 을 누릅니다. Mac에서 "열 수 없음" 창이 뜨면 **[시스템 설정] → [개인정보 보호 및 보안] → [그래도 열기]** 를 누릅니다.
3. 안내에 따라 Claude 또는 GPT에 연결합니다.

준비물: Windows 10·11 (64비트) 또는 Mac, Claude(Pro·Max)·ChatGPT(Plus·Pro) 구독 또는 API 키.

## 솔직한 한계

- 아직 코드 서명이 없어 설치할 때 경고가 뜹니다.
- 예약 실행은 컴퓨터가 켜져 있어야 합니다.
- 아직 휴대폰 앱이 없습니다.

## 로드맵

- 휴대폰에서 쓰기
- workflow를 올린 사람의 수익

## 라이선스

- [AGPL-3.0](LICENSE). "Acora" 이름·로고는 상표입니다. ([TRADEMARKS.md](TRADEMARKS.md))
- Anthropic과 제휴 관계가 아닙니다.
- 버그는 [Issues](https://github.com/easilyidentified/acora/issues)에, 보안 문제는 [SECURITY.md](SECURITY.md)로.
