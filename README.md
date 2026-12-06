# NURSING STEP

기본간호학 실습 시험 대비 학습 웹앱. 학교 실습 자료집 원문(체크리스트 7개 실습, EMR 기록, 수기 시험 28주제)을 그대로 데이터로 써서 순서 암기, 자유서술 채점, EMR 무힌트 기록, 수기 시험, 종합 실전시험, 오답노트를 한 곳에서 한다.

- 사이트: https://webgame-kr.github.io/nursing-step/ (배포 확인 결과는 `docs/FINAL_TEST_REPORT.md`)
- 저장소: https://github.com/webgame-kr/nursing-step

> **학교 시험 학습용이다. 실제 환자에게 쓰는 임상 지침이 아니다.**
> 모든 점수는 웹 학습용 연습 점수다. 학교 공식 채점 기준이 아니다. 채점 규칙은 교수 검토 전(`draft`·`review_required`)이다.
> 수혈반응 3개 주제는 임상 검토 보류라 자동 출제·채점하지 않는다.

## 할 수 있는 것

| 메뉴 | 내용 |
| --- | --- |
| 실습 학습 | 실습별 01 원문 익히기 → 02 가리고 떠올리기 → 03 다음 행동 고르기 → 04 순서 조립 → 05 실전 자유서술 → 06 EMR·수기·종합시험 |
| EMR | 기록 항목 참고 → 무힌트 자유서술(빈 입력란 하나) → 가상 연습 사례 기록 |
| 수기 시험 | 자료집 74~77쪽 기반 연습 문제(학교 기출 아님), 수액 속도 계산 |
| 주사부위 정리 | 근육·피하·피내·정맥주사의 주사부위·각도·소독 범위 원문 행과 수기 자료를 한 화면에(`#/sites`) |
| 모의시험 | 체크리스트 → EMR → 수기 순서의 종합 실전시험. 최종 제출 전 정답·점수 비공개 |
| 오답노트 | 오류 유형별 모아 보기, 고른 항목으로 다시 시험 |
| 학습기록·설정 | 실습별 진행, 글자 크기, 백업 내보내기·가져오기 |

## 개인정보

- 회원가입·서버·외부 AI 없음. 답안 채점은 브라우저 안에서만 한다. 답안을 외부로 보내지 않는다.
- 학습 기록은 이 브라우저의 LocalStorage에만 저장된다. 브라우저 데이터를 지우면 사라진다 → 설정에서 백업 파일로 내보내 둔다.
- **실제 환자 이름·등록번호 등 개인정보를 입력하지 않는다.** EMR 사례는 모두 가상이다.

## 공개 범위

2026-12-04 학교 실습 자료 공개 재배포 허락을 확인하고 공개 배포했다. 정적 사이트라 원문·채점 규칙(정답)이 브라우저에 그대로 내려간다. 원본 사진은 저장소에 없다.

## 개발

Vite 5 · React 18 · TypeScript(strict) · Tailwind 4 · Zod · Vitest · Playwright.

```powershell
npm ci
```

```powershell
npm run dev
```

| 명령 | 내용 |
| --- | --- |
| `npm run validate:data` | 원본 SHA·재조립·스키마·관계·기준값 |
| `npm run validate:grading` / `npm run report:grading` | 채점 규칙 검증 / 테스트 답안 통과율 |
| `npm run typecheck` / `npm test` | 타입 검사 / 단위 테스트(Vitest) |
| `npm run build` / `npm run check:dist` | 빌드(`/nursing-step/` 경로) / 결과물 검사 |
| `npm run preview` | 빌드 결과 미리보기 http://localhost:4173/nursing-step/ |
| `npm run test:e2e` | Playwright E2E(Chromium 1개·워커 1개) |

배포는 `main`에 푸시하면 GitHub Actions가 검증 → 빌드 → Pages 배포한다(`docs/DEPLOYMENT_GUIDE.md`).

## 구조

| 경로 | 내용 |
| --- | --- |
| `data/raw/nursing_step_database.json` | 원본. 수정 금지(SHA-256 검사) |
| `src/data/` | 정규화 데이터, 채점 규칙(`grading-rules/`), 별칭(`aliases/`), EMR 가상 사례 |
| `src/repositories/` | 화면이 쓰는 데이터 접근 함수 |
| `src/engine/` | 채점·학습·EMR·수기·시험·숙련도 엔진(React와 분리) |
| `src/features/` | 화면(학습 모드, EMR, 수기, 시험, 결과, 오답노트, 기록, 설정, 개발자 메뉴) |
| `src/storage/` | LocalStorage 저장(버전 키, 백업·마이그레이션) |
| `tests/`, `e2e/` | 단위 테스트 / 브라우저 시험 |
| `docs/` | 설계·채점·검증·배포 문서 |

## 문서

- 작업 규칙: `CLAUDE.md`
- 현황: `docs/DEVELOPMENT_STATUS.md`, 알려진 문제: `docs/KNOWN_ISSUES.md`
- 시험 결과: `docs/FINAL_TEST_REPORT.md`, 채점 검증: `docs/GRADING_VALIDATION_REPORT.md`, 한계: `docs/GRADING_LIMITATIONS.md`
- 디자인: `docs/DESIGN_SYSTEM.md`, `docs/UI_UX_GUIDELINES.md`, 접근성: `docs/ACCESSIBILITY_REPORT.md`, 성능: `docs/PERFORMANCE_REPORT.md`
- 배포·업데이트: `docs/DEPLOYMENT_GUIDE.md`, `docs/UPDATE_GUIDE.md`
