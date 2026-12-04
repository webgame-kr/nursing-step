# 개발 현황

## STEP 1 — 완료

- Vite 5 + React 18 + TypeScript 5.6(strict) + Tailwind 4 + lucide-react + Zod 3 + Vitest 2
- 원본 보존(`data/raw/`, SHA-256), 정규화 분해(26개 파일 + manifest), 재조립 동일성 검사
- Zod 스키마 + 관계 검증 + 회귀 기준값 비교, 오류는 `[파일] 대상: 메시지` 형식
- 실습별 특수 처리 주석(분기, 하위 개념, 학습 영역, 관련 기록지, R-I Scale 구조, 계산 템플릿, 원문 차이)
- 공통 접근 계층 `src/repositories/database-repository.ts`
- 확인용 대시보드(개요 / 실습 체크리스트 / 수기 자료 / 검토 사항)
- 테스트 78개

## STEP 2 — 완료 (2026-12-04)

- 채점 엔진 `src/engine/grading/`(정규화, 별칭, 개념, 부정, 수치·단위, 모순, 관계, 조건, 점수, 피드백, 순서 정렬, EMR, 수기). React와 분리된 순수 함수, 외부 호출 없음
- 채점 방식 3개(일반 학습 / 실전 대비(기본) / 원문 암기), 시험 중 고정, 결과에 방식·규칙 버전 기록
- 규칙: 체크리스트 206행, 수기 28주제(보류 3), EMR 7실습 — `src/data/grading-rules/`, 별칭 220묶음 `src/data/aliases/`
- 테스트 답안 1,092개(체크리스트 970, 수기 122), 전체 테스트 1,307개
- 개발자용 채점 콘솔 `#/grading`(단일 문항 / 전체 순서 / EMR 기억 / EMR 사례 / 수기, 구축 현황 표)
- STEP 1 화면의 채점 현황은 규칙 파일 기준으로 바뀜(원본 `grading` 필드는 참고로만 표시)
- 문서: `GRADING_RULES.md`, `GRADING_STATUS.md`, `GRADING_TEST_REPORT.md`, `GRADING_LIMITATIONS.md`, `GRADING_RULE_AUTHORING.md`
- `drafts/step2/`(STEP 1 전 초안)는 쓰지 않았다. 엔진은 새로 만들었다. 지워도 되는지는 사용자 확인 후.

## STEP 3 — 완료 (2026-12-04)

- **사용자 화면**:
  - 기본 화면은 홈 대시보드.
  - 주 메뉴: 실습 학습 / 모의시험 / 오답노트(준비 중, STEP 7) / 학습기록 / 설정.
  - STEP 1·2 데이터 화면과 채점 콘솔은 개발자 메뉴 `#/dev`로 옮겼다(옛 주소 `#/skills`, `#/grading` 등은 개발자 메뉴로 연결).
- **학습 엔진** `src/engine/learning/`(순수 함수): 범위 선택, 보기 생성, 순서 조립, 빈칸, 누락 문제, 결과 만들기, 세션·시간.
- **모드 8개**(A~H) `src/features/modes/`: 공통 계약 `ModeDefinition`(init / finalize / View / Options).
- **세션·결과·별표·완료·설정**: 버전 있는 LocalStorage `src/storage/`에 저장. 새로고침 뒤 복원.
  - 시간은 마감 시각 기준. 끝나면 자동 제출 또는 입력 잠금.
- **채점**: STEP 2 엔진 그대로 연결. `gradeSkillSequence`에 범위 옵션(`itemIds`)만 추가했다(범위 밖 행을 누락으로 세지 않음).
  - 이 변경 뒤에도 기존 채점 테스트 1,229개와 테스트 답안 1,092개는 그대로 통과한다.
- **테스트**: 학습 83개 추가, 전체 1,390개.
- **문서**: `LEARNING_MODES.md`, `SESSION_SCHEMA.md`, `LEARNING_TEST_REPORT.md`. 스크린샷 `docs/screenshots/step3/`.
- **아직 없는 것**:
  - (STEP 3 당시) EMR·수기·종합 시험·오답노트 → STEP 4~7에서 구현.
  - 브라우저 자동 시험(E2E).

## STEP 4~7 — 통합 지시로 진행 (2026-12-04)

| 단계 | 상태 | 핵심 | 보류·한계 |
| --- | --- | --- | --- |
| STEP 4 EMR | 구현 | 기록 항목 참고·표지 가리기·무힌트 자유서술·사례 기반·비교·EMR 오답 | 사례 7개 모두 가상. 6개 `abstract_practice`(기록값 대조만), 수혈 1개 `needs_review`(자동 채점 안 함). `verified` 사례 0개 |
| STEP 5 수기 | 구현 | 28개 주제 + 수액 속도 변형 4개, 모드 A~H, 계산 문제 | 수혈반응 3개 주제 `hold_for_clinical_review`(출제·채점 안 함). 계산은 ±0.05 안 반올림 모두 인정 |
| STEP 6 종합시험 | 구현 | 체크리스트 → EMR → 수기, 제출 전 정답 비공개, EMR 중복 감점 방지, 전체·단계별 타이머, 새로고침 복원, 통합 결과, 자가·동료 평가 | 시험 중에는 학습 화면 전체를 막음(경로 차단) |
| STEP 7 오답·기록 | 구현 | 시도 기록, 복습 항목, 숙련도, 간격 복습, 추천, 통계, 준비 상태, 수동 판정, 백업·가져오기, 마이그레이션 | IndexedDB 없음(LocalStorage만) |

- 테스트: 153개 추가(EMR 34, 수기 44, 종합시험 37, 오답·저장 38), 전체 1,543개 통과.
- 문서: `EMR_*`, `WRITTEN_*`, `EXAM_SESSION_SCHEMA`, `MOCK_EXAM_SYSTEM`, `REVIEW_SYSTEM`, `MASTERY_RULES`, `STORAGE_SCHEMA`, `BACKUP_AND_MIGRATION`, `INTEGRATION_TEST_REPORT`. 스크린샷 `docs/screenshots/step4-7/`.
- 아직 없는 것: 브라우저 자동 시험(E2E), 교수 검토된 EMR 사례, IndexedDB.

## STEP 8~9 — 통합 지시로 진행 (2026-12-04)

| 단계 | 상태 | 내용 |
| --- | --- | --- |
| 8-A 감사·디자인 토큰 | 완료 | `FINAL_AUDIT.md`, 토큰(`index.css` `@theme`), `DESIGN_SYSTEM.md`, `UI_UX_GUIDELINES.md` |
| 8-B 공통·내비·홈·실습 | 완료 | 빈·오류·로딩 상태, ErrorBoundary, 저장 실패 배너, 알림, 모바일 4+더보기, 없는 화면 안내, 실습 상세 01~06 |
| 8-C 학습·EMR·수기 | 완료 | 모드 화면 정리, EMR 무힌트 유지(입력란 1개), 수기 화면 정리 |
| 8-D 시험·결과·오답·기록 | 완료 | 설정 접기, 결과 핵심 오류(`KeyErrors`), 오답노트 필터·선택 시험, 기록 기준 표시 |
| 8-E 모바일·접근성 | 완료 | `ACCESSIBILITY_REPORT.md`, 화면 글자 크기 설정 |
| 9-A 데이터·채점 검증 | 완료 | `tests/final/*` 152개, `GRADING_VALIDATION_REPORT.md`, 순서 채점 한계 3건 `it.fails` |
| 9-B E2E·저장 | 완료 | Playwright 15개(Chromium, 워커 1), 모아 저장 |
| 9-C 성능·보안 | 완료 | 화면별 분리, `check:dist`, `PERFORMANCE_REPORT.md`, `KNOWN_ISSUES.md` |
| 9-D 배포 준비 | 완료 | 자체 git 저장소, `.github/workflows/deploy.yml`, base `/nursing-step/` |
| 9-E 실사이트 확인 | `FINAL_TEST_REPORT.md` 참고 | |

## 명령

| 명령 | 내용 |
| --- | --- |
| `npm run validate:data` | 원본 SHA, 재조립, 스키마, 관계, 회귀 기준값. 실패 시 종료 코드 1 |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest |
| `npm run build` | 타입 검사 + 정적 빌드(`dist/`) |
| `npm run dev` | 개발 서버 |
| `npm run import:data` | 원본 재분해 |
| `npm run validate:grading` | 채점 규칙 검증(근거 문구, 참조, 원문 자기 채점). 실패 시 종료 코드 1 |
| `npm run test:grading` | 채점 테스트만 |
| `npm run report:grading` | 구축률·테스트 답안 통과율·검토 필요 사례 |
| `npm run test:learning` | 학습 모드·세션·저장소 테스트만 |
| `npm run test:emr` | EMR 테스트만 |
| `npm run test:written` | 수기 시험 테스트만 |
| `npm run test:exam` | 종합 실전시험 테스트만 |
| `npm run test:review` | 오답노트·숙련도·저장소 테스트만 |
| `npm run test:final` | STEP 9 데이터·채점 검증 테스트만 |
| `npm run check:dist` | 빌드 결과물 검사(경로·금지 파일·비밀 키) |
| `npm run test:e2e` | Playwright E2E(Chromium 1개·워커 1개, 미리보기 서버 자동 실행) |

## 알려진 사항

- `npm audit` 7건: 런타임 `zod` 1건(백업 파일 검사에만 해당), 나머지는 개발 의존성. `docs/KNOWN_ISSUES.md`.
- 원본 사진 대조 미완료(`docs/SOURCE_AUDIT.md`).
- 학습 기록은 브라우저 LocalStorage에만 있다. 브라우저 데이터를 지우면 사라지고 기기 간 동기화가 없다.

## 공개 배포

- 2026-12-04 사용자가 학교 실습 자료집 원문의 공개 재배포 허락을 받았다고 확인 → 공개 저장소 `webgame-kr/nursing-step`, GitHub Pages 배포.
- 정적 사이트라 데이터 JSON(원문, 체크리스트, 수기, 채점 규칙과 정답)이 번들에 들어가 누구나 볼 수 있다.
- 원본 사진은 저장소·결과물에 없다. 원본 DB(`data/raw/`)는 저장소에만 있고 결과물에는 없다(`check:dist`).
- 절차: `docs/DEPLOYMENT_GUIDE.md`.
