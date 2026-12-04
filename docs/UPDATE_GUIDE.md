# 업데이트 안내 (실습·자료·채점 규칙 추가)

## 원칙

- 기존 항목 ID(`<skillId>:<번호>`, `w:<topicId>`, `emr:<skillId>:<fieldId>`)는 바꾸지 않는다. 학습 기록·오답·숙련도가 이 ID에 붙어 있다.
- ID를 꼭 바꿔야 하면 `src/storage/migrations.ts`에 옛 ID → 새 ID 매핑 마이그레이션을 추가하고 meta revision을 올린다.
- 채점 규칙이 바뀌어도 이전 결과는 그 결과에 저장된 `gradingRuleVersion` 그대로 둔다. 새 기준으로 옛 점수를 다시 매기지 않는다.
- 원본 DB(`data/raw/nursing_step_database.json`)를 바꾸면 SHA가 달라진다 → `npm run import:data` 후 `src/data/metadata/import-manifest.json`과 `validate:data` 기준값을 함께 갱신한다.

## 새 실습 추가

1. 원본 DB에 실습 추가(원문 그대로, 번호·하위 번호·괄호 유지) → `npm run import:data`
2. `src/data/annotations/`에 학습용 메타데이터(ID 참조만)
3. `src/data/grading-rules/<skillId>.json` 규칙 작성 — 개념·수치·반대 규칙은 그 행 원문(`sourceExcerpt`)에 근거. `docs/GRADING_RULE_AUTHORING.md`
4. 별칭이 필요하면 `src/data/aliases/`
5. 테스트 답안: 기대값은 원문을 보고 정한다(엔진 출력 복사 금지)
6. EMR 정의가 있으면 원본에 추가, 사례는 `src/data/emr-scenarios/scenarios.json`(교수 검토 전에는 `abstract_practice`)
7. 수기 주제는 원본 written 자료 + `src/engine/written/question-bank.ts`
8. `npm run validate:data && npm run validate:grading && npm test && npm run test:final`
9. 데이터 버전(`src/data/metadata`) 올리기 → 커밋 → `main` 푸시하면 자동 배포

## 검토 상태 바꾸기

- `draft`/`review_required` → `validated`: 교수 검토 뒤 사람이 직접.
- `clinical_hold`(수혈반응 3개 주제)·`needs_review` 사례: 승인 기록 없이 바꾸지 않는다.
