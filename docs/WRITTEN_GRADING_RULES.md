# 수기 채점 (STEP 5)

채점은 STEP 2 `gradeWrittenAnswer`(src/engine/grading/written-grader.ts)만 쓴다. 규칙은 `src/data/grading-rules/written-exam/written.json`(28개, 버전 2.0.0-draft).
STEP 5에서 규칙 파일은 바꾸지 않았다(아래 확인 결과 빈틈 없음).

## 규칙 현황(실제 데이터)

| 상태 | 주제 |
| --- | --- |
| draft(자동 채점) | 23개 |
| review_required(자동 채점, 결과에 상태 표시) | nasal, nebulizer — 사진 우측 잘림으로 원문 재확인 필요 |
| clinical_hold(미채점) | transfusion-hemolytic, transfusion-febrile, transfusion-allergic |

유형(규칙 questionKind): 나열 14 · 단답 4 · 비교 4 · 서술 5(보류 3 포함) · 계산 1. 이유 개념("이유:")이 있는 주제는 결과·출제에서 "이유 설명 포함"으로 표시한다.

확인: 자동 채점 25개 주제 모두 자료집 원문을 그대로 쓰면 `correct`(tests/written/bank.test.ts).

## 채점 방식별 처리

| 유형 | 판정 |
| --- | --- |
| 나열 | 필수 개념 전부(전체 암기). 순서 무관, 같은 개념 반복은 한 번만. 수치·반대 오류는 오답 |
| 단답·서술 | 개념·수치·반대 규칙. 이유를 빼면 완전 정답 아님 |
| 비교 | 대상↔내용 연결 규칙(relationshipRules)과 반대 연결(contradictions). 단어가 다 있어도 대상을 바꾸면 정답 아님 |
| 계산 | 공식 개념 3개 + 문제 조건으로 계산한 최종값(gtt/min). 사용자 수식은 실행하지 않는다(eval 없음) |

채점 엄격도(concept / strict_semantic / near_verbatim)는 설정에서 고른다. 단, **최종값만 묻는 계산 문제**는 concept 모드로 채점해 계산 과정 누락을 감점하지 않는다(수치·단위는 그대로 엄격).

## 계산 규칙

- 공식: 분당 방울 수 = 전체 주입량 × 방울계수 ÷ 전체 주입 시간(분) (자료집 p.76)
- 문제 조건은 `WrittenQuestionContext.calculation`으로 넘긴다(변형 문제의 방울계수·시간 그대로).
- 반올림: 규칙의 `rounding: any`, `tolerance: 0.05` → 정수(내림·반올림·올림) 또는 소수 첫째 자리 모두 인정. 문제마다 이 기준을 화면에 표시한다.
- 원문 예시(800mL·480분·20gtt/mL → 약 33.3방울/분)는 그대로 둔다.
- 시간을 분으로 바꾸지 않은 값(전체량×방울계수÷시간)은 `w_unit_conversion`, 그 외 다른 값은 `w_calc_result`, 공식 개념 누락은 `w_formula`.

## 결과 행과 오류 분류

`writtenRow`: itemId `w:<topicId>` · questionId · number(주제명) · originalText(원문) · sourceRef(자료집 p.N) · 대상 연결 오류는 contradictions에 "대상·조건 연결 오류"로 덧붙임.

| 코드 | 조건 |
| --- | --- |
| w_list_missing | 나열형에서 빠진 개념 |
| w_concept_missing | 그 외 빠진 개념 |
| w_reason_missing | "이유:" 개념 누락 |
| w_numeric | 수치·단위 오류 |
| w_comparison | 비교형의 대상 연결·반대 오류 |
| w_detail_wrong | 비교형이 아닌 반대·잘못 쓴 개념 |
| w_formula / w_unit_conversion / w_calc_result | 계산 |
| review_uncertain | 자동 판단 불확실 |
| clinical_hold / rule_missing | 미채점(확정 오답 아님) |

정답·미응답에는 오류 코드를 붙이지 않는다.
