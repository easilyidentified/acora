# 도는 workflow의 아직 안 돈 단계 고치기 v0 (설계만, 12-02 D1)

출처: next-build-v4.md D1 (사용자 todo 14). 이번 빌드는 설계 문서만, 구현은 다음 판

---

## 1. 결론

- 도는 중 고칠 수 있는 것 = 아직 차례가 오지 않은 노드의 글·칸·화살표. 지금 도는·끝난·다시 돌 차례인 노드는 잠금
    - why: 지금 단계 글은 이미 엔진 세션에 보냄 → 고쳐도 그 턴에 안 닿음. 끝난 노드를 고치면 기록(run.done)과 그림이 어긋남
- 고치는 길 = 기존 편집 동작 하나 (src/slots/planOps.js) + 서버 검사 하나 (shared/plan.mjs checkPlan) + 새 API 하나 (PATCH 판 바꾸기)
    - why: 캔버스·목록 보기·카드 편집기가 이미 같은 planOps를 씀. 도는 중 전용 편집 규칙을 따로 만들지 않음
- 단계 글은 보낼 때마다 plan에서 새로 만듦 (stepText) → 저장된 plan만 바꾸면 다음 차례부터 자동 반영
    - evidence: workspace.mjs planStep이 매 턴 `(c.plans).find(run.planId)` → stepText(plan, node)로 글을 만듦 (캐시 없음)

---

## 2. 고칠 수 있는 노드 (잠금 규칙 하나)

<잠금 = 아래 중 하나라도 해당>

| 칸 | 뜻 | 잠금 이유 |
|---|---|---|
| run.at | 지금 도는 노드 | 이미 세션에 보낸 글 |
| run.group | 지금 도는 병렬 묶음 | 같은 턴에 보냄 |
| run.done[].nodeId | 끝난 노드 | 결과·카드(msgId)와 짝 |
| run.again | 반복으로 다시 돌 차례 (12-02 T6) | 끝남 기록이 아직 남아 고리 계산이 그 노드를 앎 |
| run.paused · run.pausedGroup | 확인 멈춤 중인 노드 | [다시](retry)가 그 노드 글을 다시 씀 → 고치기는 기존 '고칠 점' 칸으로 |
| kind start | 시작점 | Automation 언제(when)는 Automation 화면 몫 |

- 그 밖의 노드 = 고칠 수 있음 (run.queue에 든 대기 노드 포함: 아직 안 보냄)
- 판정 함수 하나: `lockedNodes(run) → Set` (shared/plan.mjs, 화면·서버 같이 씀)
- caution: run.status가 running·paused일 때만 잠금 판정. stopped·done = 지금처럼 새 실행(입력칸 보내기)

---

## 3. 서버 검사 (기존 planOps 경로 그대로)

<API>

- `PATCH /api/convs/:id/plan {as, planId, plan}` (주인·사람만, humanOnly)
    - how: 화면이 planOps로 고친 판 전체를 보냄 (부분 패치 형식 새로 만들지 않음)

<검사 순서 — 하나라도 걸리면 409, 저장 안 함>

1. run.planId === planId · status running|paused
    - 아니면 409 PLAN_NOT_RUNNING
2. cleanPlan · checkPlan (startPlan과 같은 함수)
    - 실패 = 400 INVALID_PLAN + reason (지금 메시지 그대로)
3. 잠긴 노드 비교: 잠긴 노드마다 `{kind, name, items, pause, answer}`가 옛 판과 같음 · 노드가 그대로 있음
    - 다르면 409 PLAN_LOCKED {nodes: [id]}
4. 잠긴 노드에서 나가는 화살표(from = 잠긴 노드)가 같음
    - why: 지금 도는 노드의 다음(next)은 이미 세션 지도(<now next=…>)에 보냄 + planAdvance가 끝날 때 그 출구를 읽음
5. run.queue 정리: 지워진 노드 id는 queue에서 뺌 (planPick이 이미 `has` 거름 — 저장 전에 같은 거름을 한 번)

<저장>

- mutateDomain 한 번 안에서 검사 + plan 덮어쓰기 (plans[] 같은 id, updatedAt) → CONV_UPDATED {plan: true}
- 세션에 알림 없음: 다음 단계 글(stepText)에 새 글이 실림. 계획 전체 지도는 첫 턴에만 → 바뀐 판이면 run.remap = true (다음 턴에 지도 다시 붙임, resume과 같은 칸)
- risk: 지금 턴이 끝나는 순간과 겹침 → 같은 mutateDomain 안에서 run.at을 다시 읽어 잠금 판정 (경합 시 409, 화면이 다시 읽음)

---

## 4. 단계 글 반영 (stepText)

- 바꿀 코드 없음
    - evidence: planStep = 매 턴 저장된 plan에서 node를 찾아 stepText · groupText · judgeText
- 번호 n/N = planOrder(plan) 매번 계산 → 노드를 더하거나 지우면 다음 카드부터 새 번호
    - caution: 이미 쌓인 단계 카드(planStep.n/N)는 보낸 때의 번호 그대로 (기록)
- 갈래 조건 글 고침 = 판단 턴 글(judgeText)에 다음 판단부터 반영

---

## 5. 화면 표시

- 진행 줄(Plan.jsx PlanBar)·지도에서 [고치기] → 입력칸 캔버스와 같은 편집기(PlanEditor)를 '도는 판' 모드로
    - 잠긴 노드 = 지금 칩 색(cur·done·again) 그대로 + 자물쇠 아이콘 + 편집 막힘 (글 칸 읽기 전용, 지우기·화살표 끊기 막힘). 이유는 툴팁만
    - 고칠 수 있는 노드 = 평소 편집
- [적용] = PATCH. 성공 → 편집기 닫힘, 진행 줄 다시 읽음 · 409 PLAN_LOCKED = 한 줄 오류 + 최신 판 다시 읽기
- 되돌리기 기록 = 초안(dkey `run:<planId>`) 하나, 기존 planOps 기록 규칙 그대로
- limit: 시안 없음. 빌드 전에 시안 1장 (사용자 확인)

---

## 6. 갈래 길 바꾸기 규칙

| 경우 | 판단 |
|---|---|
| 아직 판단 전인 갈래의 yes·no 화살표 바꾸기 | 허용 (판단 턴 뒤 planNexts가 새 화살표를 읽음) |
| 지금 판단 중인 갈래(run.at)의 출구 | 잠금 (4번 검사) |
| 끝난 갈래의 출구 (run.done, choice 있음) | 잠금 — 고른 길이 이미 queue에 들어감 |
| 대기 노드로 들어오는 화살표를 끊어 닿지 않게 됨 | checkPlan '안 닿음' 오류로 거절 (지금 규칙 그대로) |
| 새 노드를 대기 노드 뒤에 잇기 | 허용 |
| 끝난 노드로 되돌아가는 새 화살표 (반복 추가) | 허용 — 고리 계산은 planAdvance·loopMax 그대로 |
| 병렬 묶음 안 노드끼리 새 화살표 | 지금 묶음 = 잠금 노드라 출구 변경 거절 |

- risk: queue에 든 노드를 지움 → 그 노드로만 가던 길이 끊김. checkPlan 도달 검사가 막음 (시작점 기준). 시작점에서는 닿지만 지금 위치에서 안 닿는 노드 = 실행 안 됨 (지금도 같음, 오류 아님)

---

## 7. 나중에 넣을 시험

<plan_ops_engine (서버 없음)>

- lockedNodes: at · group · done · again · paused 각각 잠금, queue 노드는 풀림
- 잠긴 노드 글 바뀜 · 잠긴 노드 출구 바뀜 · 잠긴 노드 지움 = PLAN_LOCKED

<plan_api (가짜 claude SLOW)>

- 도는 중 대기 단계 글 고침 → 다음 단계 카드·세션 글(engine-view)에 새 글
- 지금 단계 고침 = 409 · 도는 중 아님 = 409 PLAN_NOT_RUNNING · 깨진 판 = 400 INVALID_PLAN
- 노드 추가 → 다음 카드 n/N 새 번호 · 지운 대기 노드는 queue에서 빠짐
- 판단 전 갈래 yes 출구 바꿈 → 판단 뒤 새 길로
- 턴 끝과 겹침: PATCH 직전 at이 바뀌면 409 (가짜 시계·SLOW 짧게)
- 바뀐 판 다음 턴에 계획 지도 다시 붙음 (remap)

<plan_bar_ui>

- [고치기] → 잠긴 노드 자물쇠·읽기 전용 · 대기 노드 편집 → [적용] → 진행 줄 갱신 · 409 한 줄 오류

---

## 8. 미검증

- limit: 엔진 세션이 앞 계획 지도(첫 턴)를 기억한 상태에서 바뀐 지도를 다시 받을 때 혼동 여부 — 진짜 claude 확인 필요 (remap은 재개에서만 써 봄)
- limit: 병렬 묶음이 도는 중 queue 노드 고치기 = 서버 규칙상 허용, 화면 표시는 시안에서 정함
