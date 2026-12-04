# 채점 규칙과 엔진 동작 (STEP 2)

자유서술 답안을 학교 자료집 원문 기준으로 채점하는 방식이다. 규칙 작성 방법은 `GRADING_RULE_AUTHORING.md`에 따로 있다.
**모든 점수는 웹 학습용 연습 점수이며 학교 공식 채점 기준이 아니다.** 결과에는 항상 `scoreDisclaimer`가 붙는다.

## 1. 구성

```
src/engine/grading/            채점 엔진(React와 분리, 순수 함수)
  index.ts                     공개 API(화면은 이 파일만 import)
  normalization.ts             정규화·절 나누기·어미 정리
  alias-matcher.ts             표현 문법(* 와 {별칭}) → 정규식
  negation-detector.ts         부정 표현 범위 판정
  concept-matcher.ts           개념 일치(matched / missing / contradicted / uncertain / not_applicable)
  numeric-parser.ts            수치·단위 추출, 같은 차원 안에서만 단위 변환
  numeric-validator.ts         수치 규칙 판정(값·단위·범위·대상 연결)
  contradiction-detector.ts    반대 행동·오류 표현
  relationship-matcher.ts      대상-행동 연결, 순서 관계
  conditional-rules.ts         상황 조건(무의식, 알약/물약, PRN 등)
  rule-evaluator.ts            위를 묶어 규칙 하나를 평가
  score-calculator.ts          문제 목록 → 상태 결정
  feedback-builder.ts          GradingResult 생성
  checklist-grader.ts          체크리스트 한 행
  sequence-aligner.ts          전체 수행 순서(동적 계획법 정렬)
  emr-grader.ts                EMR 기억 작성 / 사례 기반 작성
  written-grader.ts            수기 시험(목록·서술·비교·계산)
  rule-validation.ts           규칙 검증(npm run validate:grading)
  coverage.ts                  구축률 집계
src/data/grading-rules/        행·주제·EMR 규칙(유일한 채점 근거)
src/data/aliases/              별칭 사전
```

원본 DB의 `grading` 필드는 보존만 하고 채점에 쓰지 않는다. 채점 근거는 `src/data/grading-rules/` 하나다.

## 2. 상태와 연습 점수

| 상태 | 뜻 | 연습 점수 |
| --- | --- | --- |
| correct | 완전 정답 | 2 |
| partial | 핵심은 맞지만 세부사항 누락·부정확 | 1 |
| incorrect | 핵심 누락, 반대 행동, 핵심 수치 오류, 안전 관련 오류 | 0 |
| unanswered | 빈 답 | 0 |
| uncertain | 자동 판단 불확실 → 원문과 비교해 사용자가 판정 | 보류 |
| not_applicable | 시험 상황에 해당하지 않는 항목 | 평가 제외 |
| ungraded | 규칙 없음 또는 임상 안전 검토 보류 | 보류 |

- 규칙이 없거나 빈 규칙은 `ungraded`다. **자동으로 정답 처리하지 않는다.**
- `clinical_hold`(수혈반응 3개 주제)는 언제나 `ungraded`다.
- `draft`·`review_required` 규칙도 채점은 하지만 결과의 `ruleStatus`에 그대로 표시된다. 교수 검토 후 `validated`로 바꾸는 것은 사람이 한다.

## 3. 채점 방식(모드)

시험 시작 전에 정하고 시험 중에는 바꾸지 않는다(`startGradingSession`이 고정). 결과에 `mode`와 `gradingRuleVersion`이 기록된다.

| 모드 | 판정 |
| --- | --- |
| concept(일반 학습) | 핵심·정확도 문제만 감점. 비핵심 세부 누락은 피드백만 |
| strict_semantic(실전 대비, 기본) | 세부사항 누락도 부분 정답. 표현이 달라도 필수 내용이 다 있으면 정답 |
| near_verbatim(원문 암기) | strict 판정 + 원문 유사도 85% 이상. 달라진 부분을 단어 단위로 표시 |

모든 모드에서 수치 오류, 반대 행동, 안전 관련 오류는 정답이 되지 않는다.

## 4. 판정 순서

1. 정규화: 전각·공백·문장부호 정리, 단위 표기 통일(cc→ml, °→도, 분당 N방울→Ngtt/min, U/단위→u 등). 비교는 띄어쓰기 없는 형태(compact).
2. 개념: `acceptedExpressions` 중 하나라도 있으면 일치. `*`는 최대 12글자 간격이며 부정 표현을 건너뛰지 못한다.
3. 부정: 일치한 표현 뒤 같은 절 안 10글자 이내의 부정 표지("~지 않", "금지", "생략" 등) 또는 바로 앞 "안/못"이면 반대. 더 멀면 `uncertain`. 문장에 부정어가 있다고 전체를 오답 처리하지 않는다.
4. 수치: 값·단위·범위를 따로 판정한다(ok / unit_missing / range_incomplete / wrong_value / wrong_unit / misbound / unbound / missing). 단위 변환은 같은 차원(부피, 무게, 길이, 시간…) 안에서만. **U를 mL로 바꾸지 않는다.** `bindingRequired` 수치는 같은 절 20글자 이내의 대상 표현과 연결돼야 한다.
5. 조건: 상황(`GradingContext.scenario.conditions`)이 주어지면 해당 없는 항목·개념은 `not_applicable`. 상황이 없으면 규칙의 `whenUnknown`(required / optional)을 따른다.
6. 반대 행동·관계 규칙.
7. 상태 결정(`score-calculator.ts`):
   - 핵심 문제 → incorrect. 단, 핵심 문제가 "핵심 개념 못 찾음"뿐이고 원문 유사도 ≥ 0.6 또는 충족률 ≥ 0.5이면 uncertain(표현을 못 알아들었을 수 있음).
   - 정확도 문제(값·단위) → 모든 모드에서 partial 이하.
   - 세부 문제 → strict·near_verbatim에서 partial.
   - near_verbatim은 유사도 < 0.85이면 partial.

## 5. 전체 수행 순서

`gradeSkillSequence(skillId, lines, mode, ctx)`. 배열 인덱스 비교를 쓰지 않는다.

1. 분절: 문장부호와 "~고 / ~며 / ~후 / ~다음 / ~뒤" 뒤에서 나눈다. 한 문장에 두 행동이 있으면 나뉜다.
2. 일치도: 행 규칙의 개념 충족률. 핵심 개념이 하나도 없으면 0, 반대 행동마다 −0.4.
3. 정렬: 순서를 지키는 최대 점수 정렬(LCS 일반화). 연속 분절 최대 4개를 한 행으로 합친다.
4. 같은 줄 이어 붙이기: 짝지어진 분절과 같은 줄에 붙은 남은 분절(괄호 설명 등)은 일치도가 떨어지지 않으면 그 행에 붙인다.
5. 순서 밖 복구: 남은 분절(같은 줄 연속 분절 포함)과 남은 행을 일치도 0.5 이상이면 "행동은 맞지만 순서 오류"로 짝짓는다.
6. 중복·추가: 이미 짝지은 행과 다시 맞으면 중복(점수 없음), 아니면 추가 문장(감점 없음).

행동 정확도와 순서 정확도를 따로 낸다. 한 행을 빠뜨려도 뒤 행은 연쇄 오답이 되지 않는다.

## 6. EMR

- 기억 작성(`gradeEMRRecall`): 순서 무관. 항목 이름·별칭으로 각 항목 기록 여부를 본다. concept 모드는 조건부 항목(필요시 투약목적, 투약 못한 이유 등)을 선택으로 본다.
- 사례 작성(`gradeEMRCase`): 가상 사례의 값과 비교한다. 다른 값·단위 오류·하지 않은 행동 기록·확인되지 않은 반응 기록 → 오답. 누락·항목 이름만 씀·단위 생략·해당 없는 조건부 항목 기록 → 부분 정답.
- 시험 화면에는 항목 목록·개수·예시를 보여주지 않는다(`getEMRExamView`).

## 7. 수기 시험

- list: `listPolicy.requiredCount`만큼 맞으면 정답. 틀린 항목을 섞으면 감점.
- descriptive / comparison: 체크리스트와 같은 개념 판정. comparison은 관계 규칙으로 대상이 뒤바뀐 답을 잡는다.
- calculation(분당 방울 수): 공식 개념 + 결과 수치. 방울계수를 문제에서 받는다(모든 수액세트에 같은 값을 강제하지 않음). 방울계수 혼동·mL/hr 혼동을 따로 알려준다. 자료집 계산 예시와 원문 결과가 일치하는지 `checkCalculationExample`로 확인한다.
- 수혈반응 3개 주제는 `clinical_hold` → `ungraded`.

## 8. 사용자 판정

자동 판정이 `uncertain`이면 사용자가 원문과 비교해 판정할 수 있다(`SelfJudgement`). 자동 결과와 따로 저장하며 별칭 사전에 자동 반영하지 않는다(STEP 3 이후 화면에서 사용).

## 9. 검증과 테스트

- `npm run validate:grading`: 스키마, 근거 문구가 원문에 실제로 있는지, 별칭·조건 참조, 핵심 개념 유무, **원문 자체를 세 모드로 채점하면 모두 정답인지**, EMR 항목 이름이 원본과 같은지, 보류 주제 상태.
- `npm run test:grading`: 테스트 답안(기대 결과는 원문을 보고 사람이 정함, 엔진 출력으로 만들지 않음), 순서 정렬, EMR, 정규화, 수치, 모순, 조건.
- `npm run report:grading`: 구축률, 테스트 답안 통과율, uncertain 사례 목록.
