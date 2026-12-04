# EMR 사례 형식 (STEP 4)

파일: `src/data/emr-scenarios/scenarios.json` · 스키마: `src/data/emr-scenarios/schema.ts`(Zod, 불러올 때 검증).
모든 사례는 **가상**이다. 실제 환자 정보·실제 처방이 아니다. 학교 제공 사례는 아직 없다.

| 필드 | 뜻 |
| --- | --- |
| `scenarioId` | 고유 ID(소문자·숫자·하이픈) |
| `skillId` | 실습 ID |
| `scenarioVersion` | 사례 버전 |
| `sourceType` | `fictional_practice`(가상 연습) · `school_case`(학교 제공, 현재 없음) |
| `sourceReference` | 출처 설명 |
| `reviewStatus` | `verified` · `abstract_practice` · `needs_review`(아래) |
| `reviewNote` | 검토 상태 설명(화면에 보임) |
| `title` | 사례 제목 |
| `patientContext` | 가상 이름, 상황 요약 |
| `medicationOrder` | 처방지 줄(가상) |
| `procedureEvents` | 시각·내용·`performed`. `performed: false`는 "하지 않은 행동"이며 `expressions`가 있으면 기록 시 오류 |
| `observationEvents` | 시각·내용·`phase`(수혈 전·중·후). 아직 관찰하지 않은 시점은 넣지 않는다 |
| `recordingAuthor` | 기록자(가상) |
| `applicableConditions` | 조건부 기록 조건(`prn_medication`, `medication_not_given`, `glucose_measured`) |
| `expectedRecordValues` | fieldId → 기대 값(`text`·`quantity`·`time`·`signature`·`presence`). STEP 2 `EMRCaseValue` 형식 |
| `unconfirmedReactions` | 관찰되지 않은 반응(긍정으로 기록하면 오류) |
| `referenceNote` | 사례 기반 참고 기록(제출 뒤에만 보임) |

## 검토 상태

- `verified`: 교수 검토로 임상 안전·처방 적절성이 확인됨 → 자동 채점.
- `abstract_practice`: 약물명은 추상(약물A·인슐린A·수액A 등), 값은 임상 근거 없는 연습용 → 자동 채점하되 **기록값 대조만**.
- `needs_review`: 실제 제제·임상 수치가 들어감 → 자동 채점 안 함.

## 현재 사례

| ID | 실습 | 상태 | 특징 |
| --- | --- | --- | --- |
| oral-practice-1 | 경구투약 | abstract_practice | 예정 09:00 / 실제 09:10(시간 구분) |
| im-practice-1 | 근육주사 | abstract_practice | 우측 측둔부위, 마사지 안 함(하지 않은 행동) |
| sc-bst-practice-1 | 피하주사(혈당 포함) | abstract_practice | 혈당 182mg/dL, 인슐린A 4U는 **정해진 처방값**(혈당으로 계산하지 않음, R-I Scale 없음) |
| sc-practice-1 | 피하주사 단독 | abstract_practice | 혈당 미측정 → 혈당·인슐린 요소 해당 없음 |
| id-practice-1 | 피내주사 | abstract_practice | 10:00 주사 / 10:15 판독 음성(자료집 판독 시간 15-20분 범위) |
| iv-practice-1 | 정맥주사 | abstract_practice | 22G, 수액A 1000mL, 100mL/hr, 투여목적 |
| transfusion-review-1 | 수혈 | needs_review | 수혈 진행 중(수혈 후 활력징후는 아직 관찰 전이라 요구하지 않음) |

## 사례를 추가할 때

1. 실제 환자 정보를 쓰지 않는다.
2. 실제 약물·혈액제제·임상 수치가 들어가면 `needs_review`로 두고, 교수 검토 뒤 사람이 `verified`로 바꾼다.
3. R-I Scale 자료 없이 혈당으로 인슐린 투여량을 정하지 않는다.
4. `expectedRecordValues`의 키는 그 실습 채점 규칙의 fieldId여야 한다. 조건이 적용되는 요소는 모두 값이 있어야 한다(테스트가 확인).
5. `referenceNote`를 그대로 채점하면 정답이 나와야 한다(테스트가 확인).
