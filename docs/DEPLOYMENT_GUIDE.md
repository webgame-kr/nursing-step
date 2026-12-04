# 배포 안내 (GitHub Pages)

## 공개 허락

- 2026-12-04 사용자가 학교 실습 자료집 원문의 공개 재배포 허락을 받았다고 확인했다. 그 확인을 근거로 공개 배포한다.
- 정적 사이트이므로 **체크리스트 원문·수기 자료·채점 규칙(정답)이 JS 번들에 들어가 누구나 개발자 도구로 볼 수 있다.** 숨길 방법이 없다.
- 원본 사진·PDF·원본 DB 파일(`data/raw/`)은 빌드 결과물에 넣지 않는다(`npm run check:dist`가 검사). 원본 DB 파일은 저장소에는 있다(데이터 검증용).
- 허락 범위가 바뀌면 저장소를 비공개로 돌리고 Pages를 끈다(Settings → Pages → Unpublish).

## 저장소·주소

- 저장소: https://github.com/webgame-kr/nursing-step
- 사이트: https://webgame-kr.github.io/nursing-step/ (Pages 첫 배포가 끝나야 열림)
- 빌드 하위 경로: `vite.config.ts`의 `VITE_BASE`(기본 `/nursing-step/`). 다른 주소로 올리면 `VITE_BASE=/ npm run build`처럼 바꾼다.
- 라우팅은 해시(`#/learn/im`)라 새로고침·직접 접근에 404가 나지 않는다. 없는 화면은 "찾을 수 없는 화면" 안내가 나온다(홈으로 몰래 보내지 않음).

## 자동 배포 (`.github/workflows/deploy.yml`)

`main`에 푸시하거나 Actions 탭에서 수동 실행하면:

1. checkout → Node 22 → `npm ci`
2. `validate:data` → `validate:grading` → `typecheck` → `npm test` → `build`
3. `check:dist`(배포 경로·금지 파일·비밀 키 검사)
4. Pages 아티팩트 업로드 → 배포

하나라도 실패하면 배포하지 않는다.

### 처음 한 번 필요한 설정

저장소 **Settings → Pages → Build and deployment → Source = "GitHub Actions"**. 이 설정이 없으면 deploy 단계가 실패한다.

## 로컬에서 배포와 같은 조건으로 확인

```
npm ci
npm run validate:data
npm run validate:grading
npm run typecheck
npm test
npm run build
npm run check:dist
npm run preview      # http://localhost:4173/nursing-step/
npm run test:e2e     # 위 미리보기를 스스로 띄워 시험(Chromium 1개·워커 1개)
```

## 배포 뒤 확인

실제 주소에서 홈·실습 목록·체크리스트 학습·자유서술 채점·EMR·수기·종합시험·오답노트·새로고침·주소 직접 접근·모바일 폭을 본다. Actions 성공만으로 정상이라고 보지 않는다. 결과는 `docs/FINAL_TEST_REPORT.md`에 적는다.

## 업데이트 시 캐시

PWA(서비스 워커)는 쓰지 않는다(이유: `docs/PERFORMANCE_REPORT.md`). 그래서 새 배포는 새로고침하면 바로 적용되고, 진행 중인 시험이 강제 갱신되지 않는다(시험 답은 LocalStorage에 남음). 학습 기록은 배포와 관계없이 각 브라우저에만 있다.
