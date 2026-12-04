# NURSING STEP — 작업 규칙

기본간호학 실습 시험 대비 학습 웹앱. 학교 실습 자료집 원문을 데이터로 쓴다.
**학교 시험 학습용이다. 실제 임상 지침이 아니다.**

## 단계 진행

- 사용자가 단계(STEP)별로 지시한다. **지시받은 단계만 한다. 다음 단계로 넘어가지 않는다.**
- 현재 완료: STEP 1(데이터 보존·구조·접근 계층·확인용 화면), STEP 2(채점 엔진·전체 채점 규칙·개발자 채점 콘솔), STEP 3(사용자 화면·학습 모드 A~H·세션 저장), STEP 4~7(EMR·수기 시험·종합 실전시험·오답노트·학습기록, 통합 지시로 진행), STEP 8~9(UI 전면 개선·검증·E2E·공개 배포, 통합 지시로 진행, `docs/DEVELOPMENT_STATUS.md`).
- `drafts/step2/`는 STEP 1 전 초안이며 쓰지 않는다(엔진은 `src/engine/grading/`에 새로 만듦).

## 원문 보존 원칙 (절대)

1. `data/raw/nursing_step_database.json`은 수정하지 않는다. SHA-256을 `src/data/metadata/import-manifest.json`에 기록하고 테스트·검증 스크립트가 확인한다.
2. `originalText`를 요약·삭제·재작성·순서 변경하지 않는다.
3. 체크리스트 번호를 다시 매기지 않는다. `3-1`, `2-1` 같은 하위 번호와 괄호 내용을 유지한다.
4. 반복되는 손위생 항목을 합치지 않는다. 물·비누 손씻기 13개, 손소독제 24개는 각각 독립 항목이다.
5. 숫자·단위·각도·거리·시간을 바꾸지 않는다.
6. 원문, 학습용 설명, 필기 메모를 섞지 않는다. 필기 메모는 `handwrittenAnnotations`에만 둔다.
7. 원문에 없는 내용을 추가하지 않는다. 확인 안 된 것은 "확인 필요"로 표시한다.
8. 원문 간 기준 차이(5 rights vs 투약의 6원칙 등)는 기록만 하고 합치지 않는다.

## 채점 안전 원칙

- 채점 근거는 `src/data/grading-rules/`(규칙)와 `src/data/aliases/`(별칭)뿐이다. 원본 DB의 `grading` 필드는 보존만 한다.
- 규칙이 없거나 빈 규칙은 `ungraded`다. **절대 자동 정답 처리하지 않는다.**
- `draft`·`review_required` 규칙도 연습 채점은 하지만 결과에 `ruleStatus`를 그대로 보인다. `validated`로 바꾸는 것은 교수 검토 뒤 사람이 한다.
- `clinical_hold`(수혈반응 3개 주제)는 언제나 `ungraded`. 승인 없이 상태를 바꾸지 않는다.
- 모든 점수는 연습 점수다. 결과에 `scoreDisclaimer`를 붙이고 학교 공식 점수처럼 보이지 않게 한다.
- 규칙의 개념·수치·반대 규칙은 그 행 원문(`sourceExcerpt`가 원문에 실제로 있어야 함)에 근거한다. 일반 간호학 지식으로 필수 개념을 보태지 않는다.
- U(인슐린 단위)를 mL로 바꾸지 않는다. 단위 변환은 같은 차원 안에서만.
- 테스트 답안의 기대 결과는 원문을 보고 정한다. 엔진 출력을 복사하지 않는다. 엔진 한계로 원문대로 채점이 안 되면 기대값을 바꾸지 말고 `reviewNotes`·`docs/GRADING_LIMITATIONS.md`에 적는다.
- 채점은 브라우저 안에서만 한다. 사용자 답안을 외부 AI 서비스로 보내지 않는다.
- EMR 시험 화면은 빈 textarea 하나. 항목 목록·개수·예시·자동완성·힌트를 보여주지 않는다.
- PO 루브릭은 0/1/2 선택지만 있다. 세부 배점 기준을 지어내지 않는다.
- `reviewIssues` 항목을 임의로 채우지 않는다.
- 개발자 메뉴(`#/dev`, 채점 콘솔 `#/dev/grading`)는 정답·규칙을 보여주는 개발용 화면이다. 학습 화면에 섞지 않는다.

## 학습 화면 원칙 (STEP 3)

- 보기·빈칸·카드·가리기는 원문(`originalText`)과 채점 규칙 `sourceExcerpt`에서만 만든다. 지어낸 오답 보기·빈칸 금지.
- 보기에 원본 번호를 붙이지 않는다. 정답 위치는 시드 난수. 같은 행동(`actionKeyOf`) 보기는 하나만.
- 범위는 원본 `order` 순서. 떨어진 범위는 "중간 항목 생략"을 보이고 이어진 순서처럼 다루지 않는다.
- 실전(C·D·G 실전, H)은 제출 전까지 정답 여부·힌트를 보이지 않는다. H 시작 화면에 행 수·번호·순서·키워드 금지.
- 학습 모드 결과는 첫 시도 기준. 시도 기록(`attemptHistory`)·저장된 결과는 지우지 않는다. 자기평가는 자동 채점과 섞지 않는다.
- 검토 필요·미채점·해당 없음은 정답으로 세지 않는다. 평가 행이 없으면 정확도는 null.
- 학습 기록은 LocalStorage(`src/storage/`, 버전 키)에만. 실제 환자 정보 입력 안내. 가짜 기록·수치 금지.
- 모드를 추가할 때는 `src/features/modes/types.ts`의 `ModeDefinition`을 따르고 `registry.ts`에 등록한다. 채점 로직은 React 밖(`logic.ts`)에 둔다.
- 브라우저 확인은 내장 미리보기로 한다. 헤드리스 브라우저 자동 시험은 사용자 승인 없이 돌리지 않는다(PC 부담).

## EMR·수기·종합시험·오답노트 원칙 (STEP 4~7)

- **EMR 무힌트 자유서술**: EMR 시험은 빈 입력란 하나. 기록 항목 이름·개수·항목별 입력칸·힌트·자동완성·실시간 누락 표시 금지. 항목 암기와 사례 실제 기록값 오류를 구분해 저장한다.
- EMR 사례: `verified`(교수 검토)만 정식 자동 채점. `abstract_practice`(추상 약물명, 임상 근거 없는 값, 기록값 대조만 채점)는 배너로 표시. `needs_review`는 자동 채점 안 함. R-I Scale 없이 혈당으로 인슐린 용량을 정하지 않는다.
- **수기 시험은 자료집 74~77쪽 기반**: 연습 문제는 "자료집 기반 연습 문제, 학교 기출 아님"으로 표시. 국가고시식 문제로 바꾸지 않는다. 국소투약 7개 주제는 실습 체크리스트가 없어도 독립 카테고리로 유지.
- 수혈반응 3개 주제(hold_for_clinical_review)는 원문·보류 상태를 보이되 자동 출제·자동 채점 금지. 자가판정으로 보류를 풀지 않는다.
- 체크리스트 5 rights와 수기 6원칙처럼 출처가 다른 기준은 합치지 않는다(각 시험은 자기 출처 기준).
- **종합시험 중 정답 미공개**: 최종 제출 전에는 단계 결과·점수·누락·개수를 보이지 않는다. 시험 화면에서 원문·비교표·오답노트·개발자 메뉴로 가는 경로를 두지 않는다. 체크리스트 단계는 EMR 기록 행의 기록 항목 목록을 표시 정책(`display-policy.tsx`)으로 가린다.
- **EMR 중복 감점 방지**: 체크리스트 EMR 기록 행은 기록 행동·시점만, 기록 내용은 EMR 영역에서만 평가(`separateEmrRole`).
- **오답 유형별 반복 학습**: 오류 분류는 `ErrorType`(types.ts). 검토 필요·규칙 미작성·안전 보류는 확정 오답과 섞지 않는다. 최초 오답·자동 판정은 지우지 않고 사용자 판정은 따로 둔다. 한 번 맞혔다고 숙달로 올리지 않는다.
- **학습용 점수와 공식 점수 구분**: 모든 점수·숙련도·준비 상태는 웹 학습용. 총점은 사용자가 고른 학습용 가중치로만.
- 실제 술기 자가·동료 평가(`peer-evals`)는 수기 시험과 별개이며 자동 채점 근거로 쓰지 않는다.

## 공개 배포 (2026-12-04 허락 확인)

- 사용자가 학교 실습 자료집 원문의 공개 재배포 허락을 받았다고 확인했다. 저장소 `webgame-kr/nursing-step`(공개), GitHub Pages `https://webgame-kr.github.io/nursing-step/`.
- `main` 푸시 → `.github/workflows/deploy.yml`(검증·테스트·빌드·`check:dist` 통과해야 배포). 강제 푸시·커밋 삭제 금지.
- 정적 사이트는 JSON과 정답을 브라우저에 그대로 내려보낸다. 원본 사진·PDF·`data/raw/`는 결과물에 넣지 않는다(`check:dist`).
- 실제로 열어 본 주소만 "배포됨"으로 적는다. 허락 범위가 바뀌면 저장소 비공개·Pages 중지.
- E2E(`npm run test:e2e`)는 PC 부담이 있어 사용자가 허락한 최소 범위로만 돌리고, 끝나면 브라우저·node를 끈다.

## 데이터 흐름

```
data/raw/nursing_step_database.json  (원본, 수정 금지)
   └─ npm run import:data → src/data/{skills,emr,rubrics,written-exam,sources,metadata}/  (정규화, 자동 생성)
src/data/annotations/   (손으로 작성한 학습용 메타데이터, ID 참조만)
src/data/index.ts       (로드 + Zod 검증)
src/repositories/database-repository.ts  (모든 화면·모드의 단일 접근점)
src/data/grading-rules/, src/data/aliases/  (채점 규칙·별칭, 손으로 작성)
src/engine/grading/index.ts  (채점 공개 API, 화면은 이것만 import)
src/engine/learning/index.ts (학습 엔진: 범위·보기·조립·빈칸·누락·결과·세션)
src/features/modes/          (학습 모드 A~H, ModeDefinition 계약)
src/engine/exam/             (종합 실전시험 상태·채점 정리, STEP 6)
src/engine/emr/, src/engine/written/, src/engine/mastery/  (EMR·수기 문항·오답/숙련도, STEP 4·5·7)
src/storage/                 (LocalStorage: 세션·결과·시험·별표·시도·오답·설정·백업)
```

화면과 모드는 JSON을 직접 import하지 않고 repository 함수만 쓴다.

## 명령

- `npm run validate:data` — 원본 SHA, 분해·재조립 동일성, 스키마, 관계, 회귀 기준값
- `npm run typecheck` / `npm test` / `npm run build` / `npm run dev`
- `npm run import:data` — 원본을 다시 분해(원본이 바뀐 경우에만)
- `npm run validate:grading` / `npm run test:grading` / `npm run report:grading` — 채점 규칙 검증·테스트·구축률
- `npm run test:learning` — 학습 모드·세션·저장소 테스트
- `npm run check:dist` — 빌드 결과물 검사 / `npm run test:e2e` — Playwright(Chromium·워커 1)

## 코드 규칙

- React + TypeScript(strict, `noUncheckedIndexedAccess`) + Tailwind 4 + Zod + Vitest.
- 색: `#183D38`(brand-900), `#39786B`(brand-600), 흰색·연회색. 그라데이션·큰 그림자 금지.
- 동작하지 않는 버튼을 만들지 않는다. 예정 기능은 텍스트로만 표시한다.
- 백엔드·유료 AI API·프론트엔드 API 키 없음.
