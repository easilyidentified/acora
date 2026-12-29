# Acora 개인정보 처리방침

- 운영자: Acora
- 연락처: deulaka604@gmail.com
- 시행일: 2026년 12월 30일

이 문서는 Windows용 Acora가 접근·수집·전송하는 정보를 적습니다. 운영자가 받는 정보는 2번의 사용 통계와, 연락처로 보내 주신 문의뿐입니다.

## 1. 대화, 파일, 명령

- AI 도구(Claude Code, Codex 등)에게 일을 맡기면 채팅 내용, 첨부한 것, 도구가 읽은 파일과 실행한 명령의 결과가 그 도구를 거쳐 사용자가 고른 AI 회사로 갈 수 있습니다. 사용자 본인의 계정을 쓰며, 그 회사의 약관과 처리방침을 따릅니다.
- 운영자는 이 내용을 받지 않습니다.
- 앱은 PC에 있는 AI 도구의 설정과 대화 기록을 읽고, 도구의 설정 파일에 앱 연동 설정을 씁니다.

## 2. 사용 통계

어떤 기능이 쓰이고 어디에서 막히는지 알기 위해 보냅니다. 앱을 처음 켤 때부터 보내며, 앱 안에는 안내 화면과 끄기 스위치가 없습니다.

| 상황 | 함께 보내는 값 |
| --- | --- |
| 앱을 켬 | 몇 가지 화면·기능 설정의 켬/끔, 활동 막대 위치, 등록한 프로젝트 폴더 수, 앱 서명 종류 |
| 채팅을 보냄 | AI 도구 종류, 실행 위치 종류, 컴퓨터·휴대폰 구분. 하루 첫 번째는 보내고 그 뒤는 약 10%만 보냅니다(그 비율 0.1 포함) |
| 처음 실행 화면을 시작·완료·닫음 | 신규·기존 사용자 구분, 마지막 단계, 넘긴 방법, 걸린 시간, 프로젝트를 추가한 방법, 이어서 시작한 단계 |
| 뒤에서 도는 실행기가 시작에 실패 | 오류의 분류 이름 |
| 통계를 켬·끔 | 어느 화면에서 바꿨는지. 지금은 스위치가 없어 보통 생기지 않습니다 |
| 프로젝트를 만듦, 할 일을 만듦·완료 | 사람이 했는지 봇이 했는지 |
| 봇을 만듦, 쓸 수 있는 AI 도구를 찾지 못함 | 없음 |
| workflow를 시작·끝냄 | 단계 수, 저장해 둔 workflow인지, 완료했는지 중지했는지 |
| 앱 오류 | 종류 3가지 중 하나. 오류 문장은 보내지 않습니다 |

- 모든 기록에 붙는 값: 설치할 때 무작위로 만든 번호, 앱을 켤 때마다 새로 만드는 번호, 앱 버전, 배포 채널, 앱 이름, 운영자 본인의 컴퓨터인지 표시, 운영체제 종류와 버전, CPU 종류, 시각, 기록 번호, 전송 도구의 이름과 버전
- 보내지 않는 것: 채팅 내용, AI의 답, 파일 내용·이름, 폴더 경로, 프로젝트 이름, 할 일 제목과 설명, 봇 이름, workflow 내용, 이름, 이메일, 계정 ID, 비밀번호, 키, 오류 문장
- 팀 프로젝트와 팀 할 일은 세지 않습니다.
- 받는 곳: PostHog, Inc.에 처리를 맡깁니다. 저장 위치는 미국입니다. PostHog 서버는 접속한 IP 주소를 볼 수 있습니다. 앱은 IP로 위치를 알아내는 기능을 끄고 보내며, IP 주소는 기록과 함께 저장하지 않습니다.
- 보관 기간: 1년

## 3. 앱이 스스로 하는 접속

아래 접속에서 상대 서버는 IP 주소 같은 접속 정보를 볼 수 있습니다. 운영자는 이 접속에서 정보를 받지 않습니다.

| 목적 | 접속하는 곳 | 언제 |
| --- | --- | --- |
| 앱 업데이트 확인 | github.com | 켤 때와 하루 한 번 정도 |
| AI 도구의 업데이트 확인과 업데이트(앱이 설치한 것과 PC에 있던 것) | registry.npmjs.org, downloads.claude.ai, github.com, api.github.com, raw.githubusercontent.com, formulae.brew.sh, code.kimi.com, cdn.agentclientprotocol.com, antigravity-cli-auto-updater-974169037036.us-central1.run.app 등 도구별 배포 서버 | 켠 뒤와 이후 주기적으로. 설정에서 자동 업데이트를 끌 수 있습니다 |
| 로그인한 AI 계정의 사용량 확인 | 해당 AI 회사(api.anthropic.com, chatgpt.com 등). 사용자의 로그인 정보를 씁니다 | 사용량을 보여 주는 동안 |
| 플러그인 목록 받기 | github.com (stablyai/orca-plugins) | 켠 뒤. 설정에서 플러그인을 끄면 하지 않습니다 |
| git 저장소의 상태 확인 | 그 저장소의 서버. 사용자의 git·gh 로그인을 씁니다 | 프로젝트를 보는 동안 |
| 저장소 아이콘 | www.google.com (프로젝트에 적힌 홈페이지 주소의 도메인을 보냅니다) | 프로젝트를 추가해 아이콘을 보여 줄 때 |
| AI 답의 도표 등 시각 자료 | cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com, esm.sh, fonts.googleapis.com, fonts.gstatic.com | 답에 시각 자료가 있을 때 |

## 4. 사용자가 켜거나 시킨 기능

- Telegram, Google, MCP 앱, Composio, GitHub·GitLab·Linear·Jira 같은 연결을 켜면 그 서비스와 정보를 주고받습니다.
- 연결에 쓰는 토큰과 키는 PC에 저장하며 운영자에게 보내지 않습니다. Windows의 암호화를 사용하고, 암호화를 쓸 수 없으면 일부는 암호화하지 않고 저장합니다. Composio를 쓰면 연결한 계정 정보는 Composio에도 저장됩니다.
- 음성 입력을 외부 서비스(OpenAI, Groq)로 설정하면 녹음이 그 서비스로 갑니다.
- 내장 브라우저로 연 사이트, SSH로 연결한 원격 컴퓨터에는 사용자가 시킨 작업의 정보가 갑니다.
- 링크 미리보기는 그 링크의 사이트에 접속합니다.
- 휴대폰을 연결해 알림을 받으면 알림이 Orca 프로젝트의 알림 서버(push.onorca.dev)를 거칩니다. 알림에는 프로젝트 이름이나 AI 답의 일부가 들어갈 수 있습니다.

## 5. PC에 저장하는 것

| 위치 | 내용 |
| --- | --- |
| `%APPDATA%\Acora` | 설정, 작업 기록, 저장한 로그인과 키, 내장 브라우저 자료 |
| `%LOCALAPPDATA%\Acora` | 뒤에서 도는 실행기의 사본 |
| `문서\Acora` | 작업 폴더와 결과물 |

- AI 도구는 사용자 폴더(`.claude`, `.codex` 등)에 자기 설정과 기록을 저장합니다.

## 6. 통계를 거부하는 방법

앱 안에는 스위치가 없습니다. 컴퓨터의 환경 변수로 끕니다.

Windows

1. 시작 메뉴에서 "계정의 환경 변수 편집"을 엽니다.
2. "새로 만들기"를 누르고 변수 이름에 `DO_NOT_TRACK`, 값에 `1`을 넣습니다.
3. Acora를 완전히 종료한 뒤 다시 켭니다. 그래도 적용되지 않으면 Windows에서 로그아웃한 뒤 다시 로그인합니다.

- 변수 `ORCA_TELEMETRY_DISABLED`에 `1`을 넣어도 됩니다.
- 두 변수는 같은 이름을 읽는 다른 프로그램(Orca 등)에도 적용됩니다.

Mac: "터미널"에서 `launchctl setenv DO_NOT_TRACK 1`을 실행하고 Acora를 완전히 종료(Cmd+Q)한 뒤 다시 켭니다. 컴퓨터를 다시 켜거나 로그아웃하면 다시 해야 합니다.

끈 뒤에는 새 통계를 보내지 않습니다. 이미 보낸 기록은 지워지지 않습니다.

## 7. 문의, 확인, 삭제 요청

이미 보낸 기록의 확인·삭제 요청과 문의는 위 연락처로 해 주세요.

---

# Acora Privacy Policy

- Operator: Acora
- Contact: deulaka604@gmail.com
- Effective date: December 30, 2026

This document describes the information Acora for Windows accesses, collects or sends. The operator receives only the usage statistics in section 2 and the inquiries you send to the contact address.

## 1. Conversations, files and commands

- When you give work to an AI tool (Claude Code, Codex and others), your chat, attachments, the files the tool reads and the results of commands it runs may go through that tool to the AI provider you chose. It uses your own account, under that provider's terms and privacy policy.
- The operator does not receive this content.
- The app reads the settings and conversation records of AI tools on your PC, and writes app integration settings into the tools' settings files.

## 2. Usage statistics

We send them to learn which features are used and where people get stuck. They are sent from the first launch. The app has no notice screen and no off switch.

| When | Values sent with it |
| --- | --- |
| The app opens | On/off state of a few screen and feature settings, activity bar position, number of project folders, app signing type |
| A chat message is sent | AI tool type, execution location type, computer or phone. The first of the day is sent, then about 10% (with that rate, 0.1) |
| First-run screens are started, finished or closed | New or existing user, last step, how it was advanced, time taken, how a project was added, step resumed from |
| The background runner fails to start | Error class name |
| Statistics are turned on or off | Which screen changed it. There is no switch now, so this normally does not happen |
| A project is created, a task is created or completed | Whether a person or a bot did it |
| A bot is created, no usable AI tool is found | Nothing |
| A workflow starts or ends | Number of steps, whether it was a saved workflow, completed or stopped |
| App error | One of 3 kinds. The error text is not sent |

- Sent with every record: a random number made at install, a new number made at each launch, app version, release channel, app name, a mark for the operator's own computer, operating system type and version, CPU type, time, record number, name and version of the sending library
- Not sent: chat content, AI answers, file contents or names, folder paths, project names, task titles and descriptions, bot names, workflow contents, name, email, account ID, passwords, keys, error text
- Team projects and team tasks are not counted.
- Recipient: processed by PostHog, Inc. and stored in the United States. PostHog's server can see the connecting IP address. The app sends with IP-based location lookup turned off, and the IP address is not stored with the records.
- Retention: 1 year

## 3. Connections the app makes on its own

In these connections the other server can see connection information such as your IP address. The operator receives nothing from them.

| Purpose | Where | When |
| --- | --- | --- |
| App update check | github.com | At launch and about once a day |
| Update checks and updates of AI tools (those the app installed and those already on your PC) | registry.npmjs.org, downloads.claude.ai, github.com, api.github.com, raw.githubusercontent.com, formulae.brew.sh, code.kimi.com, cdn.agentclientprotocol.com, antigravity-cli-auto-updater-974169037036.us-central1.run.app and each tool's distribution server | After launch and periodically. Automatic updates can be turned off in settings |
| Usage check of AI accounts you are signed in to | That provider (api.anthropic.com, chatgpt.com and others), with your sign-in | While usage is shown |
| Plugin list | github.com (stablyai/orca-plugins) | After launch. Not done if you turn plugins off in settings |
| Git repository status | The repository's server, with your git and gh sign-in | While you view the project |
| Repository icon | www.google.com (the domain of the homepage written in the project is sent) | When a project is added and its icon is shown |
| Charts and other visuals in AI answers | cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com, esm.sh, fonts.googleapis.com, fonts.gstatic.com | When an answer contains a visual |

## 4. Features you turn on or ask for

- When you turn on a connection such as Telegram, Google, MCP apps, Composio, GitHub, GitLab, Linear or Jira, information is exchanged with that service.
- Tokens and keys for connections are stored on your PC and are not sent to the operator. Windows encryption is used; if encryption is unavailable, some are stored unencrypted. With Composio, the connected account information is also stored by Composio.
- If you set voice input to an outside service (OpenAI, Groq), the recording goes to that service.
- Sites you open in the built-in browser and remote computers you connect to over SSH receive the information your task involves.
- Link previews connect to the linked site.
- If you connect a phone for notifications, they pass through the Orca project's notification server (push.onorca.dev). A notification may include a project name or part of an AI answer.

## 5. What is stored on your PC

| Location | Contents |
| --- | --- |
| `%APPDATA%\Acora` | Settings, work records, saved sign-ins and keys, built-in browser data |
| `%LOCALAPPDATA%\Acora` | A copy of the background runner |
| `Documents\Acora` | Work folders and results |

- AI tools keep their own settings and records in your user folder (`.claude`, `.codex` and others).

## 6. How to opt out of statistics

The app has no switch. Turn statistics off with an environment variable.

Windows

1. Open "Edit environment variables for your account" from the Start menu.
2. Choose "New", enter `DO_NOT_TRACK` as the name and `1` as the value.
3. Quit Acora completely and start it again. If it still does not apply, sign out of Windows and sign in again.

- You can also set `ORCA_TELEMETRY_DISABLED` to `1`.
- Both variables also apply to other programs that read the same names (such as Orca).

Mac: run `launchctl setenv DO_NOT_TRACK 1` in Terminal, quit Acora completely (Cmd+Q) and start it again. Repeat after restarting the computer or signing out.

After you turn it off, no new statistics are sent. Records already sent are not deleted.

## 7. Questions, access and deletion requests

Use the contact address above to ask about, see or delete records already sent.
