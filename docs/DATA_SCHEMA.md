# 데이터 구조

스키마 정의: `src/schemas/raw-database.schema.ts`(원본 모양), `src/schemas/normalized.schema.ts`(정규화 파일·주석).
타입: `src/types/index.ts`. 모든 Zod 스키마는 strict(정의 안 된 키가 있으면 실패)다.

## 파일 배치

| 경로 | 생성 방식 | 내용 |
| --- | --- | --- |
| `data/raw/nursing_step_database.json` | 원본 | 수정 금지. SHA-256 `8f18bea1…0d44` |
| `src/data/skills/<id>.json` | 자동 | 실습 1개(체크리스트 포함, EMR·루브릭 제외) |
| `src/data/emr/<id>.json` | 자동 | EMR 정의 + `skillId` |
| `src/data/rubrics/<id>.json` | 자동 | PO1·PO2·PO5 루브릭 + `skillId` |
| `src/data/written-exam/written-exam.json` | 자동 | 수기 주제 28개, 계산 예시 |
| `src/data/sources/sources.json` | 자동 | 원본 사진 22장의 파일 이름·페이지 |
| `src/data/metadata/database.json` | 자동 | 버전, 학습 설정, 출처 정책, 원본이 선언한 검증값 |
| `src/data/metadata/review-issues.json` | 자동 | 원본 `reviewIssues` 9개 |
| `src/data/metadata/handwritten-annotations.json` | 자동 | 필기 메모 3개 |
| `src/data/metadata/import-manifest.json` | 자동 | 원본 경로·SHA, 실습 순서, 파일별 원본 위치 |
| `src/data/metadata/regression-baseline.json` | 수동 | 기대 집계값(STEP 1 지시서 기준) |
| `src/data/annotations/*.json` | 수동 | 학습용 분류 메타데이터(아래) |

"자동" 파일은 `npm run import:data`가 다시 만든다. 손으로 고치지 않는다.

## 보존 보장

- `recombine(정규화 파일) == 원본` (깊은 동일). `tests/data/preservation.test.ts`, `npm run validate:data`가 확인.
- 원본을 다시 분해한 결과 == 저장된 정규화 파일.
- 체크리스트 `number`는 문자열(`"3-1"`), `order`는 원문 순서 그대로.

## 주요 타입

- `Skill` — `id`, `name`, `durationMinutes`(null 가능), `numberedMainItemCount`, `sourceImages`, `checklist`, `writtenTopicIds`, `notes`
- `ChecklistItem` — `id`(`<skillId>:<number>`), `number`, `order`, `type`, `originalText`, `source`, `grading`, 선택: `branchGroup`, `branchActivation`, `condition`, `section`
- `GradingRule` — `status`, `mode`, `requiredConcepts`, `numericConstraints`, `contradictions`
- `EMRDefinition` — `skillId`, `checklistItemId`, `fieldRules`(별칭 초안)
- `SkillRubric` — `PO1`·`PO5`(id는 둘 다 null), `PO2.checklistItemIds`, 점수 선택지 0/1/2
- `WrittenExamTopic` — `id`, `title`, `originalText`, `source`, `relatedSkillIds`, `gradingStatus`, `flags`, `practicePrompt`
- `ReviewIssue` — `{ id, text, origin: 'database.reviewIssues' }`

## 주석(annotations) — 원문 밖 학습 메타데이터

ID로만 원문을 참조한다. 원문 문장을 복사하거나 고치지 않는다. 모두 `draft_review_required` 상태.

| 파일 | 내용 |
| --- | --- |
| `skill-areas.json` | id 9개, iv 13개, transfusion 12개 학습 영역과 소속 항목 ID |
| `branch-scenarios.json` | oral 알약/물약 분기. 학습 기본값 `show_all`, 시험 적용은 `undecided_requires_exam_instruction` |
| `subconcepts.json` | im:10 하위 개념 ①~④ 4개 부위. 공식 평가 항목은 1개 |
| `related-records.json` | 혈당 기록지(sc-bst:15), 인슐린 주사 부위 기록지(sc-bst:32, sc:16), 피부 표시(id:22), 수액 라벨(iv:5), 필름 드레싱 기록(iv:29), EMR |
| `ri-scale.json` | sc-bst R-I Scale 구조. 표가 자료에 없어 `ranges: []` (값을 지어내지 않음) |
| `written-topics.json` | 수기 28개 주제의 카테고리·문항 유형 |
| `calculation-templates.json` | 분당 방울 수(원문 공식 있음), 시간당 주입량(원문 공식 없음) |
| `source-differences.json` | 원문 간 기준 차이 3건 |
| `skill-meta.json` | 이름 확인 상태, 제한 시간 출처, 검토 메모 |

## 접근 계층

`src/repositories/database-repository.ts`가 유일한 접근점이다. 단건 조회는 없으면 `undefined`,
실습 ID를 받는 목록 함수는 없는 ID면 `DataNotFoundError`를 던진다.
EMR 시험 화면용 `getEMRExamView()`는 `{ skillId, checklistItemId, inputMode }`만 돌려준다.

## 검증 오류 형식

`[파일 경로] 대상: 메시지` — 예: `[src/data/skills/oral.json] oral:1: 체크리스트 ID 중복`.

## 새 실습 추가 방법

1. 원본 JSON에 실습을 추가한다(원본 갱신은 사용자 확인 후).
2. `npm run import:data` — 정규화 파일과 manifest가 다시 생성된다. `src/data/index.ts`는 폴더를 자동으로 읽으므로 코드 수정이 필요 없다.
3. `src/data/annotations/skill-meta.json`, `written-topics.json` 등 해당 주석을 추가한다.
4. `src/data/metadata/regression-baseline.json` 기대값을 갱신한다.
5. `npm run validate:data && npm test`.
