# 저장 형식 전체 (STEP 3~7)

모든 학습 기록은 **이 브라우저의 LocalStorage에만** 저장된다. 서버로 보내지 않고 다른 기기와 자동 동기화하지 않는다.
키 `nursing-step:v{STORAGE_VERSION}:{이름}`, 값 `{ v, savedAt, data }`(`src/storage/local-store.ts`). 세션·결과 세부 필드는 `docs/SESSION_SCHEMA.md`.

| 이름 | 내용 | 파일 |
| --- | --- | --- |
| `sessions` | 세션 ID → StudySession | storage/sessions.ts |
| `results` | StudyResult[](지우지 않고 쌓음, 같은 ID 재저장 무시) | storage/study-results.ts |
| `attempts` | AttemptEntry[] — 결과 행마다 하나, ID `${resultId}#${rowKey}` | storage/review-items.ts |
| `review.items` | 원본 항목 ID → ReviewItem(attempts에서 다시 만들 수 있는 캐시) | storage/review-items.ts |
| `review.judgments` | ManualJudgment[] — 검토 필요 답안의 사용자 판정(자동 판정과 따로) | storage/review-items.ts |
| `review.settings` | MasterySettings(복습 간격·숙련도 기준) | storage/mastery-settings.ts |
| `bookmarks.starred` | 별표 ID[](체크리스트 행·`emr:`·`w:`·`w:<topic>#<q>`·`skill:`) | storage/bookmarks.ts |
| `bookmarks.completed` | 원문 학습 완료 표시 ID[] | storage/bookmarks.ts |
| `settings` | 글자 크기, 최근 학습 위치 | storage/settings.ts |
| `exams` | 시험 ID → 종합 실전시험 세션(STEP 6) | storage/exams.ts |
| `peer-evals` | 실제 술기 자가·동료 평가(STEP 6, StudyResult 아님) | storage/peer-evals.ts |
| `meta` | `{ schemaRevision, migratedAt }` | storage/migrations.ts |

## AttemptEntry (engine/mastery/types.ts)

`id, resultId, rowKey, sessionId, examId, skillId, domain, mode, difficulty, gradingMode, sourceItemId, questionId, autoStatus, orderError, selfRating, firstAttemptCorrect, evidence, outcome, errorTypes, missedConcepts, at, dataVersion, gradingRuleVersion`

- 답안 원문·원본 문장은 결과(StudyResult)에 있고, 시도는 resultId·rowKey로 가리킨다(저장 공간 절약).
- 최초 답·수정 답: 즉시 판정 모드의 첫 시도는 `firstAttemptCorrect`와 세션 `attemptHistory`에 남는다.
- 경과 시간은 결과 단위(`durationSec`)로만 있다(행 단위 시간은 재지 않음).

## ReviewItem

`id(=sourceItemId), skillId, domain, errorTypes, errorTypeCounts, conceptMisses, firstIncorrectAt, lastIncorrectAt, lastAttemptAt, lastCorrectAt, incorrectCount, partialCount, correctCount, pendingCount, consecutiveCorrectCount, freeTextStreak, peer{correct,partial,wrong}, masteryScore, intervalStep, nextReviewAt, lastOutcome, attemptIds, lastWrongAttemptId`

- `bookmarked`는 저장하지 않고 `bookmarks.starred`에서 읽는다(화면마다 다른 값이 되지 않게).
- 시간 값은 ms(epoch).

## 저장 실패

쓰기가 실패하면(저장 공간 부족 등) `StorageFullError`를 던지고 `getStorageError()`에 안내 문구를 남긴다. 화면 위쪽 안내(StorageNotice)에 보인다.
결과 저장은 됐는데 오답노트 반영만 실패하면 다음에 앱을 열 때 다시 반영한다. 기존 기록은 지우지 않는다.
대량 기록용 IndexedDB 확장은 하지 않았다(필요해지면 기존 기록을 옮기는 마이그레이션과 함께).
