# 종합 실전시험 저장 형식 (STEP 6)

LocalStorage 키 `nursing-step:v1:exams` (봉투 `{ v, savedAt, data }`, data = examId → ExamSession).
단계 답은 일반 세션 저장소 `nursing-step:v1:sessions`에 `examId`가 붙은 StudySession으로 저장한다.
타입: `src/engine/exam/types.ts`. 저장: `src/storage/exams.ts`.

## ExamSession

| 필드 | 뜻 |
| --- | --- |
| `examId` | `exm_…` |
| `config` | ExamConfig(아래). 시작한 뒤에는 바꾸지 않는다(난이도·채점 기준 고정) |
| `steps[]` | 단계(ExamStep). 실습마다 체크리스트 → EMR, 마지막에 수기 |
| `currentStep` | 현재 단계 인덱스. `steps.length`이면 제출 전 확인 화면 |
| `status` | in_progress / submitted / graded / abandoned |
| `startedAt`, `deadlineAt`, `updatedAt`, `submittedAt`, `gradedAt` | ISO 시각. `deadlineAt`은 전체 시간 마감(절대 시각) |
| `timedOut` | 전체 시간 종료로 최종 제출됐는가 |
| `locked` | 전체 시간 종료(lock 정책)로 입력이 잠겼는가 |
| `resultIds` | 단계별 결과 ID(최종 제출 뒤) |
| `dataVersion` | DB schemaVersion |
| `gradingRuleVersions` | 단계 세션 ID → 채점 규칙 버전 |
| `scopeNotices` | 시작 전에 안내한 평가 범위(보류 주제 제외, 문항 수 부족 등) |

`examPhaseOf(exam)`가 화면 단계(`ExamPhase`: setup·checklist·emr·written·review·submitted·graded·abandoned)를 계산한다.

## ExamConfig

| 필드 | 값 |
| --- | --- |
| `examType` | full · checklist_emr · emr_written · custom · random · multi |
| `skillIds` | 시험 실습. 무작위 시험은 시작할 때 하나로 정해 저장 |
| `level` | basic · advanced · exam |
| `parts` | checklist · emr · written 중 |
| `checklistMethod` | next_choice · assemble · step_write · full_write |
| `emrMethod` | recall(기록 항목 쓰기) · case(사례 기반) |
| `writtenScope`, `writtenCount` | related · related_common · all, 문항 수(가용 수를 넘으면 가용 수만큼) |
| `gradingMode` | concept · strict_semantic · near_verbatim |
| `timer` | `{ kind: none/total/per_part, totalMinutes, partMinutes, onExpire: auto_submit/lock }` |
| `allowRevisit` | 확정한 단계로 돌아가 고치기(연습). 실전 기본 false |

## ExamStep

| 필드 | 뜻 |
| --- | --- |
| `key` | `<skillId>:checklist`, `<skillId>:emr`, `written` |
| `kind`, `skillId`, `mode`, `difficulty` | 단계 종류, 실습(수기는 null), 학습 모드, 언제나 `exam` |
| `sessionId` | 이 단계 답이 저장된 학습 세션 |
| `status` | pending → active → confirmed |
| `activatedAt`, `confirmedAt` | 시각 |
| `deadlineAt` | 단계별 시간 마감. 처음 시작할 때 한 번만 정한다(돌아와도 늘어나지 않음) |
| `timedOut` | 단계 시간 종료로 확정됐는가 |
| `scenarioId`, `notices` | EMR 사례 ID, 시작 안내 |

## 복구와 중복 방지

- 단계 세션은 시험을 시작할 때 모두 만든다. 보기·카드·문항은 세션 `seed`와 `modeState`(확정된 문제 목록)에 저장되므로 새로고침해도 다시 섞이지 않는다.
- 남은 시간 = min(전체 마감, 현재 단계 마감) − 지금. 0.5초마다, 화면이 다시 보일 때, 창 포커스 때, 시험 화면을 열 때 다시 확인한다(`checkExpiry`).
- 최종 제출 결과 ID는 `res_<examId>_<stepKey>`로 고정이다. 같은 ID가 이미 있으면 저장하지 않는다. 채점이 끝났거나 종료한 시험은 진행 중으로 되돌릴 수 없다(`saveExam`).
- 단계 세션 화면(`#/session/<id>`)으로 직접 들어가면 시험으로 돌려보낸다. 단계 결과(`#/result/<id>`)는 시험이 끝나기 전에는 보이지 않는다.
- 시험 종료(abandon)는 답을 지우지 않는다. 채점하지 않고 이어서 할 수 없게만 한다.
- 데이터 버전이 바뀌어 세션을 찾을 수 없으면 그 단계는 "답 저장 공간을 찾을 수 없음"으로 안내하고 나머지 단계는 그대로 채점한다.
