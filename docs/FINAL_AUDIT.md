# 최종 감사 (STEP 8~9 시작 시점, 2026-12-04)

STEP 1~7 코드·화면·문서를 실제로 열어 확인했다. 수정 여부는 표의 "조치" 열과 `docs/FINAL_TEST_REPORT.md`에 적는다.

## 확인 범위

- 문서: CLAUDE.md, README, PROJECT_SPEC, DATA_SCHEMA, SOURCE_AUDIT, REVIEW_ISSUES, GRADING_*, LEARNING_MODES, EMR_SYSTEM, WRITTEN_EXAM_SYSTEM, MOCK_EXAM_SYSTEM, REVIEW_SYSTEM, STORAGE_SCHEMA, DEVELOPMENT_STATUS
- 코드: `src/app`, `src/components`, `src/features/*`, `src/storage/*`, `src/hooks/*`, `vite.config.ts`, `package.json`
- 화면: STEP 4~7 통합 확인 때 내장 미리보기로 본 흐름(종합시험·오답노트·기록·설정·동료평가, 360~1920px)
- 빌드: `dist/assets` 단일 JS 1.3MB, CSS 32KB
- git: `nursing-step/`은 상위 `C:\codex`(balance-vote 저장소) 안의 추적 안 된 폴더. 자체 저장소 없음. 배포 대상 `webgame-kr/nursing-step`(비어 있음)

## 발견한 문제

| 등급 | 문제 | 근거 | 조치 |
| --- | --- | --- | --- |
| P0 | 저장 공간이 가득 차면 입력한 답이 화면에서 사라질 수 있음 | `useStudySession.update`가 `saveSession`(실패 시 throw) 다음에 `setSession`을 부름 → 예외가 나면 화면 상태가 갱신되지 않음 | 화면 상태 먼저 갱신, 저장 실패는 잡아서 화면에 계속 표시 |
| P0 | 렌더링 중 예외가 나면 흰 화면 | Error Boundary 없음 | 앱·페이지 Error Boundary와 복구 안내 추가 |
| P1 | 저장 실패를 사용자에게 알리지 않음 | `getStorageError()`를 쓰는 화면 없음 | 저장 실패 배너(사라지지 않음) |
| P1 | 실습 상세 화면에 "EMR 기록 시험 준비 중 · STEP 4", "수기 시험 예정", "종합 시험 예정"이 남아 있음 | `SkillDetailPage`의 `PLANNED` | 실제 EMR·수기·종합시험으로 연결 |
| P2 | 글자 하나 칠 때마다 전체 세션 목록을 JSON으로 다시 저장 | `useStudySession.update` → `saveSession` 즉시 | 짧게 모아 저장 + 화면 이탈·숨김 때 즉시 저장 |
| P2 | 모바일 하단 탭 8개(360px에서 글자 11px, 좁음) | `App.tsx` `grid-cols-8` | 주요 4개 + 더보기 |
| P2 | 없는 주소는 말없이 홈으로 | `parseHash` default → home | "찾을 수 없는 화면" 안내 |
| P2 | 학습기록 "수행 순서"(전체 행 기준)와 종합시험 결과 "수행 순서 정확도"(쓴 행 기준) 분모가 달라 같은 시험이 4%·100%로 보임 | STEP 4~7 통합 확인 | 기준을 이름에 밝힘 |
| P2 | 실습 상세 화면에 학습 방식이 한꺼번에 나열되고 EMR·수기·종합시험으로 가는 길이 없음 | `SkillDetailPage` | 01~06 학습 흐름으로 재배치 |
| P2 | 종합시험 설정 옵션이 한 화면에 모두 펼쳐짐 | `ExamPage` | 기본 설정 + 세부 설정 접기 |
| P2 | 학습기록에서 실습별 별표·완료 수가 빠짐 | STEP 7 보고 | 다시 표시 |
| P3 | 색이 컴포넌트마다 직접 적힘(`border-[#f1dfb5]` 등) | `ui.tsx`, `Badge.tsx` | 디자인 토큰으로 |
| P3 | 지시서 색(Background #F6F7F5, Text #202725 등)과 토큰 값이 조금 다름 | `styles/index.css` | 지시서 값으로 맞춤 |
| 성능 | 단일 JS 1.3MB(500kB 경고). 개발자 채점 콘솔·데이터 화면도 처음에 함께 내려받음 | `dist/assets` | 페이지 단위 나누기 |
| 배포 | `vite.config.ts` `base: './'`, 배포 워크플로 없음, E2E 없음 | 설정 파일 | 9-D에서 처리 |

## 정상으로 확인한 것 (STEP 4~7 통합 확인 기준)

- 종합시험 제출 전 정답·점수 비공개, 새로고침 복원, 시험 중 정답 화면 경로 차단, 결과 중복 저장 방지(단위 테스트)
- EMR 시험 입력란 1개, placeholder·항목명·개수 없음
- 수혈반응 3개 주제 보류 유지, 국소투약 7개 주제 유지
- 360~1920px 가로 넘침 없음(확인한 화면 한정)
- 한글 조합 중 단축키 막힘(`shouldHandle`의 `isComposing`)

## 조치 결과 (STEP 8~9 끝, 2026-12-04)

| 등급 | 문제 | 결과 | 확인 |
| --- | --- | --- | --- |
| P0 | 저장 공간 부족 시 답 사라짐 | 고침: 화면 상태 먼저 갱신(`useStudySession`), 저장 실패는 배너 | 단위 테스트 `session-autosave` |
| P0 | 흰 화면 | 고침: 화면별 `ErrorBoundary`, 복구 안내·홈 이동 | 코드 확인 |
| P1 | 저장 실패 미표시 | 고침: `StorageErrorBanner`(닫지 않음) | 코드 확인 |
| P1 | "준비 중 STEP 4" 문구 | 고침: 실습 상세를 01~06 흐름으로, EMR·수기·종합시험 실제 연결 | 내장 미리보기 01~06 |
| P2 | 글자마다 저장 | 고침: 0.4초 모아 저장 + 이탈 시 즉시 | 단위 4개, E2E 4 |
| P2 | 모바일 탭 8개 | 고침: 홈·실습·시험·오답 + 더보기 | E2E 12, 320·390px 확인 |
| P2 | 없는 주소 → 홈 | 고침: "찾을 수 없는 화면" | E2E routing |
| P2 | 순서 정확도 분모 불일치 | 고침: 기준을 이름에 밝힘(포크 C) | 코드 확인 |
| P2 | 실습 상세 과밀 | 고침: 01~06 단계 | 스크린샷 `step8-9/*-02-skill-detail.png` |
| P2 | 종합시험 설정 과밀 | 고침: 기본 + 세부 설정 접기 | 스크린샷 |
| P2 | 별표·완료 수 누락 | 고침: 학습기록에 다시 표시 | 코드 확인 |
| P3 | 직접 적은 색 | 고침: TSX 안 16진 색 0개, 토큰으로 | `grep '#[0-9a-f]{6}' src --include=*.tsx` |
| P3 | 토큰 값 차이 | 고침: 지시서 값 | `index.css` |
| 성능 | 1.3MB 단일 JS | 부분: 화면별 분리, 첫 JS 930 kB. 데이터 때문에 경고 남음 | `PERFORMANCE_REPORT.md` |
| 배포 | base·워크플로·E2E 없음 | 고침: `/nursing-step/` base, Actions 워크플로, `check:dist`, Playwright E2E | `FINAL_TEST_REPORT.md` |

### STEP 8~9 중 새로 찾아 고친 것

- 사용자 CSS가 Tailwind 유틸리티를 덮어써 검색 아이콘이 입력 글자와 겹침 → 사용자 클래스를 `@layer components`로.
- 모바일 순서 조립에서 넣은 카드 글자가 좁게 눌림 → 배지 위로, 조작 버튼 세로 배치.
- 본문 건너뛰기 링크가 해시 라우팅과 부딪혀 "찾을 수 없는 화면"으로 이동 → 초점만 옮김(E2E 추가).
- 모의시험 "수기 문항 수" 입력란 이름 없음 → `aria-label`.
- 원문 학습 완료 체크박스 이름이 "완료"뿐 → "N번 학습 완료 표시".
- 채점: `5L`(리터) 단위 미인식, "꽂는다" 미인식 → 단위·별칭 추가(`GRADING_VALIDATION_REPORT.md`).
- 실제 사이트 296px 폭에서 EMR 상세의 긴 배지("검토 전 가상 연습 사례 · 기록값 대조만 채점")가 줄바꿈 금지라 가로 넘침 → 배지를 낱말 단위로 줄바꿈(`break-keep`, `max-w-full`).
