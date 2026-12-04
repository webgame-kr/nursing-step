# 디자인 시스템

방향: 전문 의료 교육 플랫폼 + 정돈된 실습 자료집 + 집중형 시험 화면. 장식보다 정보의 중요도로 화면을 짠다.

## 토큰 (`src/styles/index.css` `@theme`)

색은 이 파일에서만 정한다. 컴포넌트에 색 코드(`#...`)를 쓰지 않는다(`grep "\[#" src` 결과 0개 유지).

| 역할 | 토큰 | 값 | 흰 바탕 명암비 |
| --- | --- | --- | --- |
| Primary | `brand-900` | #183D38 | 11.9 (흰 글자 on Primary) |
| Secondary | `brand-600` | #39786B | 5.16 |
| Background | `canvas` | #F6F7F5 | — |
| Surface | `surface` | #FFFFFF | — |
| Text Primary | `ink` | #202725 | 14.2 (canvas 위) |
| Text Secondary | `muted` | #65716C | 5.08 (흰), 4.73 (canvas) |
| Border | `line` | #DFE5E1 | — |
| Success | `success` / 글자 `success-700` | #287D59 / #1F6446 | 5.04 |
| Warning | `warning` / 글자 `warn-700` | #A66A17 / #8A5A00 | 4.47 → **글자에 쓰지 않음**, 글자는 warn-700(연노랑 위 5.56) |
| Error | `error` / 글자 `danger-700` | #C24747 / #9B2C2C | 4.90 / 6.68(연분홍 위) |

명암비는 WCAG 상대 휘도 공식으로 계산했다(계산 스크립트는 `docs/ACCESSIBILITY_REPORT.md`).

## 글꼴·크기

- 글꼴: Pretendard → Apple SD Gothic Neo → Noto Sans KR → Malgun Gothic → system-ui. **외부 글꼴을 내려받지 않는다**(로딩 실패·라이선스 문제 없음).
- 페이지 제목 24px(`text-2xl`), 섹션 제목 16~18px, 본문 15~16px, 체크리스트 원문 기본 17px(설정 14~22px), 보조 설명 12~14px, 버튼 14px.
- 설정 → **화면 글자 크기**(작게·기본·크게·아주 크게)는 `html` 글자 크기 배율(`--ui-scale`)이라 rem 단위가 모두 따라 커진다. **원문 글자 크기**는 따로 정한다.

## 형태

- 모서리 4~8px(`rounded`, `rounded-md`, `rounded-lg`만). 큰 그림자·그라데이션 없음.
- 버튼 높이 40px(`.btn`), 작은 버튼 32px(`.btn-sm`), 모바일 탭 56px. 터치 영역 최소 36px 이상.
- 목록은 카드보다 구분선(`divide-y divide-line`)을 먼저 쓴다.

## 공통 상태

| 상태 | 표현 |
| --- | --- |
| 정답·부분·오답·누락·검토 필요·미채점·해당 없음 | `StatusBadge`: 아이콘 + 글자 + 색(색만으로 구분하지 않음) |
| Focus | 2px `brand-600` 외곽선(`:focus-visible`) |
| Disabled | 투명도 45% + `not-allowed` |
| Loading | `LoadingState`(움직임 줄이기면 회전 없음) |
| Empty | `EmptyState`(가짜 예시 없음) |
| Error | `ErrorState`(복구 방법 포함), 화면 오류는 `ErrorBoundary` |
| 저장 실패 | `StorageErrorBanner`(사라지지 않음), `AutosaveIndicator`가 "저장 실패"로 바뀜 |
| 간단한 완료 안내 | `toast()` |

## 공통 컴포넌트

`src/components/common/`
- `states.tsx`: EmptyState, ErrorState, LoadingState, StorageErrorBanner, ErrorBoundary, PageHeader(경로 표시 포함), FilterChips, AutosaveIndicator
- `toast.tsx`: toast(), ToastHost
- `ui.tsx`: StatusBadge, Notice, Segmented, ConfirmDialog(Esc로 닫힘, 네이티브 dialog로 포커스 가둠), Kbd, Pct
- `Panel.tsx`: Panel, Stat, PageTitle
- `Badge.tsx`: Badge
- 앱 틀(`src/app/App.tsx`): PC 왼쪽 사이드바, 모바일 위 막대 + 아래 탭(주요 4개 + 더보기), 학습·시험 집중 화면(메뉴 없음), 본문 건너뛰기 링크

## 움직임

모달 등장·펼침에만 120ms 페이드(`.anim-in`, `dialog[open]`). `prefers-reduced-motion`이면 전환·애니메이션을 끈다. 반복 학습 화면에는 전환 애니메이션을 넣지 않는다.
