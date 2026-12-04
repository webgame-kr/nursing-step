# STEP 2 사전 초안 (앱과 연결되지 않음)

STEP 1 사양을 받기 전에 만든 자유서술 채점 엔진과 채점 규칙 초안이다.
STEP 1 범위(채점 엔진·규칙 구축은 STEP 2에서 진행)를 넘어서므로 **앱, 데이터 접근 계층, `npm test`, 빌드 어디에도 연결하지 않았다.**
삭제하지 않고 보관만 한다. STEP 2 지시를 받으면 사양에 맞춰 다시 검토하고 연결한다.

## 들어 있는 것

| 경로 | 내용 |
| --- | --- |
| `engine/normalize.ts` | 답안 정규화(단위 표기 통일, 띄어쓰기 무시) |
| `engine/numbers.ts` | 수치·범위·단위 추출과 비교 |
| `engine/grade.ts` | concept / strict_semantic / near_verbatim 채점, 규칙 없는 항목은 `rule_pending`, 보류 항목은 `clinical_hold` |
| `engine/emr.ts` | EMR 자유서술 항목 존재 판정 |
| `engine/rules.ts` | 덧씌우는 채점 규칙 형식 |
| `rules/checklist/*.json` | 체크리스트 169개 항목 규칙 초안 |
| `rules/written.json` | 수기 주제 23개 규칙 초안 (수혈반응 3개·코약·분무기 제외) |
| `tests/` | 위 엔진·규칙 테스트 (예전 경로 기준이라 STEP 2에서 import 경로 수정 필요) |

## 상태

- 모든 규칙은 `draft_needs_instructor_review`다. **검증된 규칙이 아니다.**
- 원본 DB의 `grading.status`는 바뀌지 않았다(체크리스트 draft_rule 37 / 작성 필요 169, 수기 작성 필요 25 / 보류 3).
- 당시 기준 테스트는 통과했지만, STEP 1에서 폴더 구조가 바뀌어 지금은 실행되지 않는다.
