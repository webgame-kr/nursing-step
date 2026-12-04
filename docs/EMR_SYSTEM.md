# EMR 학습·시험 (STEP 4)

학생이 **무엇을 EMR에 기록해야 하는지**부터 직접 기억하고, 빈 기록란 하나에 자유서술로 쓰도록 한다.
항목별 입력 폼을 만들지 않는다.

## 데이터

| 실습 | 체크리스트 행 | 자료집 | 기록 요소(현재 데이터 집계) | 조건부 |
| --- | --- | --- | ---: | --- |
| 경구투약 oral | oral:19 | p.32 | 9 | 필요 시 투약목적, 투약 못한 이유 |
| 근육주사 im | im:25 | p.45 | 10 | 필요시 투약목적, 투약 못한 이유 |
| 피하주사(혈당 포함) sc-bst | sc-bst:36 | p.49 | 12 | 필요시 투약목적, 투약 못한 이유 |
| 피하주사 단독 sc | sc:20 | p.53 | 12 | 위 2개 + 혈당측정결과·인슐린 투여량(혈당 측정 시) |
| 피내주사 id | id:29 | p.55 | 11 | 필요시 투약목적, 투약못한 이유 |
| 정맥주사 iv | iv:39 | p.59 | 12 | 투약 못한 이유 |
| 수혈 transfusion | transfusion:27 | p.62 | 8 | 없음 |

- 기록 요소 이름: `src/data/emr/<skill>.json`의 `fields`(원본 표기 그대로).
- 채점용 fieldId·값 종류·조건: `src/data/grading-rules/emr/<skill>.json`(STEP 2).
- 기록 요소 ID: `emr:<skillId>:<fieldId>` (예: `emr:im:injection-site`). 별표·완료·결과·오답노트에서 모두 이 ID를 쓴다.
- 피내주사는 원문에 용량이 없다. 다른 주사와 맞추려고 추가하지 않았다. "피부반응결과: 양성 혹은 음성"과 "결과"는 둘 다 보존하며 의미 중복 여부는 확인 필요로 둔다(자동 중복 감점 없음).
- 수혈 체크리스트 원문은 "주입 시작시간과 주입속도"를 한데 적었고, 등록된 EMR 정의는 두 요소로 나눈다. 원문은 고치지 않았다.
- 등록된 기록 요소 수는 학교 공식 배점 단위가 아니다.

## 모드

| 모드 | ID | 내용 | 채점 |
| --- | --- | --- | --- |
| A 원문 학습 | `emr_reference` | 체크리스트 EMR 행 원문, 기록 요소 목록, 조건부 설명, 별표·학습 완료 | 없음 |
| B 가리기 암기 | `emr_cover` | 항목·개수를 가린 채 떠올림 → 공개 → 요소별 자기평가 → 기억 못한 항목만 다시 | 자기평가(자동 채점과 분리) |
| C 무힌트 기록 항목 쓰기 | `emr_recall` | "○○ 시행 후 EMR에 기록해야 하는 항목을 모두 작성하시오." + 빈 입력란 하나 | `gradeEMRRecall` |
| D 사례 기반 작성 | `emr_case` | 가상 사례(처방지·경과) + 빈 Nursing Note 하나 | `gradeEMRCase` |
| 비교 | `#/emr-compare` | 실습 간 공통·특수·조건부·확인 필요 표현 | 없음 |
| 오답 복습 | 실습 EMR 화면 | 최근 결과에 틀린 요소가 있으면 **그 실습 전체 기록 항목**을 다시 무힌트로 | `gradeEMRRecall` |

화면: `#/emr`(실습 목록) · `#/emr/<skill>`(실습별: B·C·D 시작, A 원문, 최근 결과) · `#/emr-compare`.
세션·결과는 공통 흐름(`SessionPage` → `finalize` → `StudyResult`, domain `emr`)을 쓴다.

### 시험 화면(C·D)에 보이지 않는 것

기록 항목 이름, 개수, 항목별 입력칸, 체크박스, 정답 키워드, 모범 답안, 실시간 누락 표시, 자동완성(autocomplete·autocorrect·spellcheck 끔).
Enter는 줄바꿈이다. 제출은 머리말 버튼 또는 Ctrl+Enter(한글 조합 중 무시).
종합 실전시험에 넣을 때(`embeddedInExam`)도 같은 화면이며 제출 전 피드백이 없다.

### 시간

EMR 작성의 공식 제한 시간은 자료에 없다. 타이머는 "없음" 또는 "직접 설정(연습용)"만 쓴다(`source` 타이머는 쓰지 않음).

## 결과 화면(제출 뒤에만)

사용자 원본 기록, 기록 요소별 결과(정답·부분·누락·실제 기록값 오류·해당 없음·검토 필요·미채점), 잘못 추가된 기록, 사례 참고 기록, 출처 쪽, 전체 평가 범위(요소 수).
기록 정확도는 연습 점수이며 검토 필요·미채점은 정답으로 세지 않는다.

## 오류 분류(STEP 7 연결)

| 상황 | 행 상태 | errorTypes |
| --- | --- | --- |
| 항목 암기에서 빠뜨림 | missing | `emr_field_missing` |
| 사례에서 기록 누락 | missing | `emr_field_missing` (+ 조건부면 `emr_conditional`) |
| 항목 이름만 쓰고 값 없음 | missing | `emr_field_missing` |
| 사례와 다른 값 | incorrect | `emr_value_wrong` + 약물·경로·용량·부위·시간 세부 |
| 단위 없음 | partial | `emr_value_wrong` + 세부 |
| 해당 없는 조건부 기록 | incorrect | `emr_conditional` |
| 하지 않은 행동·관찰되지 않은 반응 기록 | incorrect(추가 행) | `emr_unconfirmed` |
| 자동 판단 불확실 | uncertain | `review_uncertain` |
| 규칙 없음 | ungraded | `rule_missing` |

항목 암기 결과에는 `emr_field_missing`만 나온다. 그래서 "항목을 몰랐다"와 "값을 잘못 옮겼다"가 구분된다.

## 코드

- `src/engine/emr/` — 기록 요소(fields), 사례(scenarios), 결과 행(rows), 비교(compare). React 밖.
- `src/data/emr-scenarios/` — 사례 Zod 스키마와 사례 JSON.
- `src/features/modes/emr/` — 모드 정의(logic.ts 순수 함수, EmrModes.tsx 화면).
- `src/features/emr/` — EMR 홈·비교·결과 화면, `start-emr.ts`(세션 만들기, 종합시험용 `buildEmrSession`).
