# 채점 규칙 현황 (STEP 2 종료 시점, 2026-12-04)

`npm run report:grading`으로 언제든 다시 집계할 수 있다. 숫자는 이 명령의 실제 출력이다.
**모든 점수는 웹 학습용 연습 점수이며 학교 공식 채점 기준이 아니다.**

## 상태 구분

| 상태 | 뜻 | 채점 |
| --- | --- | --- |
| 규칙 미작성 | 규칙 파일 없음 또는 빈 규칙 | `ungraded`(자동 정답 금지) |
| 초안(draft) | 원문 기준으로 작성, 교수 검토 전 | 연습 채점. 결과에 `ruleStatus: draft` |
| 검토 필요(review_required) | 원문이 모호하거나 엔진 한계로 판정이 갈림 | 연습 채점. `reviewNotes`에 이유 |
| 임상 검토 보류(clinical_hold) | 수혈반응 3개 주제 | 항상 `ungraded` |
| 검증 완료(validated) | 교수 검토 완료 | 현재 0개. 사람만 바꾼다 |

원본 DB의 `grading` 필드(STEP 1의 초안 37 / 미작성 169)는 보존만 하고 채점에 쓰지 않는다. 채점 근거는 `src/data/grading-rules/`다.

## 체크리스트 206행

| 실습 | 행 | 규칙 작성 | 초안 | 검토 필요 | 미작성 | 테스트 완료* | 테스트 답안 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| oral 경구투약 | 29 | 29 | 27 | 2 | 0 | 29 | 117 |
| im 근육주사 | 25 | 25 | 23 | 2 | 0 | 25 | 103 |
| sc-bst 피하주사(간이 혈당 포함) | 36 | 36 | 27 | 9 | 0 | 36 | 183 |
| sc 피하주사 | 20 | 20 | 15 | 5 | 0 | 20 | 106 |
| id 피내주사 | 29 | 29 | 26 | 3 | 0 | 29 | 141 |
| iv 정맥주사(주입펌프 포함) | 39 | 39 | 38 | 1 | 0 | 39 | 177 |
| transfusion 수혈 | 28 | 28 | 26 | 2 | 0 | 28 | 143 |
| **합계** | **206** | **206** | **182** | **24** | **0** | **206** | **970** |

\* 테스트 완료 = 그 행의 테스트 답안이 3개 이상, 정답·정답 아닌 답이 모두 있고 전부 통과.

검토 필요 24행: oral:3-4, oral:20 / im:10, im:12 / sc-bst:10, 11, 13, 16, 18, 25, 29, 31, 34 / sc:2, 9, 13, 15, 18 / id:15, 20, 28 / iv:6 / transfusion:16, 22. 이유는 각 규칙의 `reviewNotes`와 `GRADING_LIMITATIONS.md`.

## 수기 주제 28개

| 구분 | 수 |
| --- | ---: |
| 규칙 작성(초안 23 + 검토 필요 2) | 25 |
| 임상 검토 보류(transfusion-hemolytic, -febrile, -allergic) | 3 |
| 미작성 | 0 |
| 테스트 답안 | 122 (보류 주제는 모두 `ungraded` 기대) |

유형: list 15, short 4, descriptive 2(+보류 3), comparison 4, calculation 1(iv-rate).
검토 필요: nasal(사진 오른쪽 잘림), nebulizer(셋째 줄 잘림).

## EMR 7개 실습

| 실습 | 기록 항목 | 규칙 상태 | 기억 작성 | 사례 작성 | 확인용 가상 사례 |
| --- | ---: | --- | --- | --- | ---: |
| oral | 9 | review_required | 채점 | 엔진 지원 | 0 |
| im | 10 | review_required | 채점 | 엔진 지원 | 1 |
| sc-bst | 12 | review_required | 채점 | 엔진 지원 | 1 |
| sc | 12 | review_required | 채점 | 엔진 지원 | 0 |
| id | 11 | review_required | 채점 | 엔진 지원 | 0 |
| iv | 12 | review_required | 채점 | 엔진 지원 | 0 |
| transfusion | 8 | review_required | 채점 | 엔진 지원 | 0 |

EMR 규칙은 원본의 항목 이름·별칭(`fieldRules`, 모두 검토 전 초안)에 기댄다. 학교 실제 사례·처방이 없어 사례 작성 시험용 사례는 가상 2개뿐이며 실제 시험 사례가 아니다.

## 별칭 사전

220개 묶음: common 24, hand-hygiene 4, patient-identification 7, medication 23, injection 24, blood-glucose 23, subcutaneous 26, intradermal 28, intravenous 33, transfusion 21, written-exam 7.
