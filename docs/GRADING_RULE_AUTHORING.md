# 채점 규칙 작성 가이드 (STEP 2)

채점 규칙과 테스트 답안을 쓰는 사람(사람·에이전트 모두)이 따르는 규칙이다.
엔진 코드는 `src/engine/grading/`, 스키마는 `src/schemas/grading-rule.schema.ts`.

## 0. 절대 원칙

- 원본 데이터(`data/raw/`, `src/data/skills/` 등)는 **절대 수정하지 않는다.**
- 모든 개념·수치·반대 규칙은 그 항목의 `originalText`에 근거한다(`sourceExcerpt`는 원문에 실제로 있는 글자여야 하고, 검증이 확인한다). 일반 간호학 지식으로 필수 개념을 보태지 않는다.
- "주로·약·정도·필요시"를 절대 조건으로 바꾸지 않는다. 예: 원문이 "주로 23G"면 23G만 정답이라고 하지 않는다(그 수치는 critical=false, 다른 규격을 반대 행동으로 만들지 않는다).
- 테스트를 통과시키려고 기대 결과를 바꾸거나 규칙을 느슨하게 하지 않는다. 엔진 한계로 원문대로 채점이 안 되면 `reviewNotes`에 적고 보고한다.
- 반복되는 행동(손위생, 대상자 확인 등)도 행마다 규칙을 따로 둔다. 공통 기본값으로 때우지 않는다.

## 1. 파일

| 파일 | 내용 |
| --- | --- |
| `src/data/grading-rules/<skillId>.json` | 그 실습의 모든 행 규칙(체크리스트 순서대로) |
| `src/data/grading-rules/conditions/<이름>.json` | 새 조건 키(공통 키는 `common.json`) |
| `src/data/aliases/<도메인>.json` | 별칭 묶음. ID는 파일 접두어를 붙여 전역에서 겹치지 않게(예: `iv.drip-chamber`) |
| `tests/grading/fixtures/checklist/<skillId>.json` | 그 실습의 테스트 답안 |

규칙 파일 형식:

```json
{ "skillId": "im", "version": "2.0.0-draft", "authoredFrom": "checklist_original_text", "rules": [ { "itemId": "im:1", ... } ] }
```

행 규칙의 필드(모두 필수, 비면 `[]`): `itemId`, `status`, `version`, `requiredConcepts`, `optionalConcepts`, `numericRules`,
`contradictions`, `alternativeGroups`, `conditionalRules`, `relationshipRules`. 선택: `itemCondition`, `reviewNotes`.

- `status`: 작성한 규칙은 모두 `draft`(교수 검토 전). 원문이 모호하거나 확인이 필요한 행은 `review_required` + `reviewNotes`. `validated`는 쓰지 않는다.
- `version`: `"2.0.0-draft"`.

## 2. 표현 문법

답안은 띄어쓰기·문장부호를 지운 형태(compact)로 비교한다. 단위는 정규화된다(cc→ml, °→도, 직각→90도, G→gauge, U/단위→u, gtts/min·방울/분→gtt/min, 분당 N방울→Ngtt/min, mL/hr·시간당→ml/hr).

- 일반 글자: 그대로 들어 있어야 한다. **동사는 어간만**("씻는다"→"씻", "삽입한다"→"삽입"). 불규칙 활용은 형태를 모두("누워"/"눕").
- `*`: 사이 최대 12글자(부정 표현은 건너뛰지 못함). 예: `"바늘*{act.insert}"`
- `{별칭ID}`: 별칭 묶음. 공통 묶음은 `common.json`, `hand-hygiene.json`, `patient-identification.json`에 있다.
- 너무 짧은 표현(한 글자, "넣", "재")은 혼자 쓰지 말고 대상과 묶는다.
- 문장 전체를 표현으로 쓰지 않는다. 의미 단위(행동, 대상, 방법, 위치, 시점)로 나눈다.

## 3. 개념 나누기

한 행을 여러 개념으로 쪼갠다: 핵심 행동 / 대상 / 방법 / 위치 / 시점 / 목적 / 세부사항.

| 필드 | 뜻 |
| --- | --- |
| `critical: true` | 핵심 행동. 빠지거나 반대이면 오답. 행마다 최소 1개(또는 critical 수치). 보통 "무엇을 하는가"(동사+대상) |
| `required: true, critical: false` | 필수 세부사항. 빠지면 실전 대비 모드 부분 정답, 일반 학습 모드는 피드백만 |
| `optionalConcepts` | 빠져도 감점 없음(원문의 예시 나열 "등", 괄호 속 예 등). 대체 묶음의 구성원도 여기에 |
| `polarity: "negative"` | 원문이 "하지 않는다"인 행동. 답안이 부정으로 써야 충족, 긍정이면 반대 행동 |
| `recallOnly: true` | 원문 암기 시험에서만 평가(예: "단, 무의식 대상자의 경우 …" 조건 문구 자체) |
| `appliesWhen` | 조건 키(`!키`는 그 조건이 아닐 때). 항목의 `conditionalRules`에 선언해야 함 |

`alternativeGroups`: OR 관계. `conceptIds`의 개념은 `optionalConcepts`에 넣고(required=false), 묶음이 `required`/`critical`을 갖는다.

괄호 안 물품 나열(예: "(혈당측정기, 검사지, 채혈기 …등)"): 원문이 "등"으로 예시한 것이므로 개별 물품을 critical로 하지 않는다. 각 물품을 required=false가 아닌 **required=true, critical=false**로 둘지, 묶음(minMatches)으로 둘지는 원문을 보고 정한다. 원문 암기 대상인 물품 목록은 required 세부사항으로 둔다(실전 대비 모드에서 빠지면 부분 정답).

## 4. 수치

`numericRules`: `kind`(exact/range/minimum/maximum), `value` 또는 `min`/`max`, `unit`(표준 단위: ml, mg, g, mg/ml, u, mm, cm, 인치, gauge, 초, 분, 시간, 도, gtt/min, gtt/ml, ml/hr, mg/dl, gtt, %), `contextExpressions`(그 수치가 무엇의 값인지 알려주는 말), `critical`, `sourceExcerpt`.

- 범위는 범위 전체를 요구한다(하나만 쓰면 `range_incomplete` → 부분 정답).
- 같은 차원 단위는 환산한다(5~8cm = 50~80mm). 숫자는 같은데 단위가 다르면 단위 오류(15초 ≠ 15분).
- 숫자가 여러 개 나오는 행(희석 등)은 `bindingRequired: true` + `contextExpressions`로 "같은 절 안에서" 대상과 연결되어야 인정한다. 절 경계는 문장부호와 "~고 / ~며 / ~후 / ~뒤 / ~면서 / ~다음 " 이다.
- 원문 "약·가량"은 `tolerance`를 줄 수 있지만 값을 바꾸지 않는다.
- 수치 표현(숫자)은 개념 표현에 넣지 않는다. 수치는 numericRules로만.

## 5. 반대 행동·잘못된 방법

`contradictions`: 부정되지 않은 채로 나오면 오류. `severity`: minor(부분 정답) / major·critical(오답).

- 다른 방법을 쓴 경우(손소독제 행에 "물과 비누", 씻는 행에 "손소독제")는 major.
- 원문과 반대 행동(마사지하지 않는다 ↔ 마사지한다)은 개념의 `polarity: "negative"`로 처리한다(반대 규칙을 따로 만들 필요 없음).
- `appliesWhen`이 붙은 반대 규칙은 그 조건이 "확실히 참"인 상황에서만 검사한다.
- 원문에 근거가 있어야 한다(sourceExcerpt). 근거 없는 금지 사항을 만들지 않는다.

## 6. 조건

공통 조건 키(`conditions/common.json`): `patient_unconscious`, `oral_form_tablet`, `oral_form_liquid`, `im_site_gluteal_dorsal`, `im_site_gluteal_ventral`, `im_site_thigh`, `im_site_deltoid`, `id_false_positive`, `transfusion_request_form_by_policy`, `prn_medication`, `medication_not_given`, `glucose_measured`.

- 분기 행(알약 3-x, 물약 4-x): `itemCondition: "oral_form_tablet"` 등. 상황에서 거짓이면 행 전체가 해당 없음.
- 원문 암기 시험(상황 없음)에서는 조건부 설명도 학습 대상이다: `conditionalRules[].whenUnknown: "required"`.
- 새 조건이 필요하면 `conditions/<skillId>.json`에 추가(원문 근거 필수).

## 7. 공통 행 예시(그대로 맞춰 쓴다)

`tests/grading/sample-rules.ts`에 물·비누 손씻기, 손소독제, 대상자 확인 예시가 있다. 모든 실습의 같은 종류 행은 이 구조를 따른다(근거 원문과 카드 이름만 그 행 원문에 맞춘다: 약카드 / 투약카드 / 처치 준비표 / 혈액백).

- 물·비누 손씻기: `hand-hygiene`(critical) + `wash-method` + `soap-water`, 반대 `rub-instead`(major)
- 손소독제: `hand-hygiene`(critical) + `rub-agent`, 반대 `wash-instead`(major)
- 대상자 확인: `confirm`(critical) + 이름·등록번호·개방형 질문(`!patient_unconscious`) + 팔찌 + 카드 + 대조 + 무의식 문구(`recallOnly`), 반대(무의식인데 개방형 질문, `appliesWhen: patient_unconscious`)

## 8. 테스트 답안

`tests/grading/fixtures/checklist/<skillId>.json`:

```json
{ "skillId": "im", "fixtures": [
  { "itemId": "im:1", "mode": "strict_semantic", "answer": "…", "expectedStatus": "correct", "case": "verbatim", "description": "원문 그대로" }
] }
```

- 행마다 최소 3개, 그중 정답 1개 이상과 정답이 아닌 것 1개 이상. 해당하는 유형만 만든다:
  `verbatim`(원문), `paraphrase`(의미가 같은 자연스러운 다른 표현), `core_only`(핵심만), `missing_detail`, `wrong_method`, `negation`, `numeric_error`, `extra_content`, `condition`.
- 숫자가 없는 행에 수치 오류 테스트를 만들지 않는다.
- **기대 결과는 엔진을 돌려 보고 정하지 않는다.** 원문을 보고 "이 답이면 이래야 한다"를 먼저 정한다.
  누락 개념을 확인하고 싶으면 `expectedMissingConcepts`에 개념 ID를 쓴다(정확히 그 집합이어야 통과).
- 모드: 기본은 `strict_semantic`. 각 실습에서 `concept`, `near_verbatim` 테스트도 섞는다.
- 상황 테스트: `"context": { "scenario": { "conditions": { "patient_unconscious": true } } }`

## 9. 확인 명령

```
npm run validate:grading      # 내 실습 항목에 오류가 없어야 한다(다른 실습의 '규칙 없음'은 무시)
npx vitest run tests/grading/checklist.test.ts -t "<skillId>"
```

검증은 원문 자체를 세 모드 모두에서 정답으로 채점하는지도 본다.

## 부록. STEP 2 중 추가된 것

- `numericRules[].acceptSatisfyingValue: true` — minimum·maximum 규칙이 행동 요건("적어도 30초 닦는다")일 때만. 조건을 만족하는 다른 값(1분)을 인정한다. 외워야 할 기준값("1cm 이상이면 양성", "30분 이내 수혈")에는 쓰지 않는다.
- 배타 조건 묶음(`exclusiveGroup`)은 엔진이 처리한다. 상황에 한 조건만 참으로 주면 같은 묶음의 나머지는 거짓이다.
- 줄바꿈, 띄어 쓴 " / ", "~되(누르되)"도 절 경계다.
