# 세션·저장 형식 (STEP 3)

모든 학습 기록은 **이 브라우저의 LocalStorage에만** 저장된다. 다른 기기와 동기화하지 않는다. 서버로 보내지 않는다.
실제 환자 정보를 입력하지 않도록 화면에 안내한다.

## 키

`nursing-step:v{STORAGE_VERSION}:{이름}`. 현재 `STORAGE_VERSION = 1`(`src/storage/local-store.ts`).
값은 `{ v, savedAt, data }` 봉투로 저장한다. `v`가 현재 버전과 다르거나 JSON이 깨졌으면 읽지 않고 기본값을 쓴다.
저장 형식을 바꾸면 버전을 올린다. 이전 버전 값은 읽지 않는다(잘못된 복원 방지). 설정의 "모두 지우기"로 지울 수 있다.

| 이름 | 내용 | 파일 |
| --- | --- | --- |
| `sessions` | 세션 ID → StudySession. 진행 중 세션은 모두 보존. 끝난 세션은 최근 40개 | `src/storage/sessions.ts` |
| `results` | StudyResult 배열. 지우지 않고 쌓는다(같은 ID 재저장 무시) | `src/storage/study-results.ts` |
| `bookmarks.starred` | 별표 항목 ID 배열 | `src/storage/bookmarks.ts` |
| `bookmarks.completed` | 원문 학습 완료 표시 항목 ID 배열(별표와 별개) | `src/storage/bookmarks.ts` |
| `settings` | 글자 크기, 최근 학습 위치 | `src/storage/settings.ts` |

항목은 언제나 ID(`oral:3-1`)로 저장한다. 번호 문자열이나 배열 위치로 저장하지 않는다.

## StudySession (`src/engine/learning/types.ts`)

| 필드 | 뜻 |
| --- | --- |
| `id` | `ses_…` |
| `skillId`, `mode`, `difficulty` | 실습, 모드(A~H), 난이도 |
| `range` | 범위 선택 값(RangeSpec) |
| `selectedItemIds` | 범위 안 항목 ID(원본 order 순) |
| `gradingMode` | concept / strict_semantic(기본) / near_verbatim |
| `conditions` | 상황 조건(키 → 참/거짓). 없는 키는 "모름" |
| `timer` | `{ kind: none/source/custom, minutes, onExpire: auto_submit/lock }` |
| `seed` | 보기·카드·빈칸을 만드는 시드. 새로고침 뒤 같은 문제를 다시 만든다 |
| `currentIndex` | 현재 위치 |
| `userAnswers` | 문제 키 → 마지막 답 |
| `attemptHistory` | 시도 기록(문제 키, 항목, 시도 번호, 답, 즉시 판정 여부, 시각). **첫 시도를 지우지 않고 덧붙인다** |
| `selfRatings` | 자기평가(B). 자동 채점과 별개 |
| `modeState` | 모드별 상태(JSON). 예: 조립 순서와 실행 취소 기록, 빈칸 문제, 쓴 답 |
| `startedAt`, `deadlineAt`, `updatedAt`, `submittedAt` | ISO 시각. 마감은 절대 시각 |
| `status` | in_progress / submitted / expired(잠금) / abandoned(새로 시작해 중단) |
| `dataVersion` | DB schemaVersion |
| `gradingRuleVersion` | 그 실습 채점 규칙 파일 버전 |
| `resultId` | 제출 뒤 결과 ID |

### 시간

- 남은 시간은 언제나 `deadlineAt - 지금`이다. setInterval 횟수로 세지 않는다.
  - 0.5초마다 다시 계산한다. 탭이 다시 보일 때(`visibilitychange`)와 창 포커스 때도 다시 계산한다.
  - 그래서 새로고침·탭 전환·화면 잠금 뒤에도 맞다.
- 마감이 지난 세션을 열면 바로 처리한다.
  - `auto_submit`: 지금까지의 답으로 제출하고, 결과에 "시간 종료로 자동 제출"을 표시한다.
  - `lock`: 상태를 expired로 바꾸고 입력을 잠근다. 답은 보이며 제출할 수 있다.

## StudyResult

| 필드 | 뜻 |
| --- | --- |
| `rows[]` | 항목별 결과:<br>• `itemId`, `number`, `originalText`, `userAnswer`, `userPosition`(내 답 몇 번째 줄)<br>• `status`(정답·부분·오답·미응답·누락·검토 필요·미채점·해당 없음), `orderError`<br>• 맞은·빠진·반대 개념, 수치 오류, 반대 행동, 검토 사유, 피드백<br>• `judgedBy`(auto 엔진 / choice 보기 / self 자기평가), `firstAttemptCorrect`, `ruleStatus` |
| `summary` | 평가 행, 정답·부분·오답·누락·순서 오류·검토 필요 수, 행동 정확도, 순서 정확도, 첫 시도 정답률, 추가·중복 문장, 연습 점수 |
| `selfRatings` | 자기평가(따로) |
| `timedOut`, `partialSubmission` | 시간 종료 자동 제출, 일부 제출 |
| `extraStatements` | 어느 행에도 맞지 않은 문장, 중복 문장 |
| `scoreDisclaimer`, `dataVersion`, `gradingRuleVersion` | 연습 점수 안내, 버전 |

### 점수 원칙

- **평가 행**: 정답·부분·오답·미응답·누락. 검토 필요·미채점·해당 없음은 평가 행에서 빼고, 정답으로 세지 않는다.
- **행동 정확도**: (정답 + 부분×0.5) / 평가 행. 평가 행이 없으면 null로 표시하고, 0%나 100%로 꾸미지 않는다.
- **순서 정확도**: 순서 오류가 없는 행 / 답과 짝지어진 행. 순서를 보는 결과(C 실전·D·G 실전·H)에서만 낸다.
- **첫 시도 기준**: 학습 모드(C·E·F·G)의 결과는 첫 시도다. 다시 해서 맞혀도 첫 오답은 오답으로 남는다.
