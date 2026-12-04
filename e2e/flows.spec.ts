import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { failOnPageError, noHorizontalScroll, startMode, submitSession } from './helpers';

/*
 * 지시서 §34 사용자 흐름. 각 시험은 빈 브라우저 저장소에서 시작한다(Playwright 기본: 시험마다 새 컨텍스트).
 * 정답은 원문을 그대로 붙여 넣어 만든다(엔진 출력 복사 아님).
 */

test.beforeEach(async ({ page }) => failOnPageError(page));

test('1 원문 학습: 실습 선택 → 원문 → 별표 → 학습 완료 → 새로고침 뒤 유지', async ({ page }) => {
  await page.goto('#/');
  await page.getByRole('link', { name: /근육주사/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: '근육주사' })).toBeVisible();
  await startMode(page, 'im', 'original');
  await page.getByRole('button', { name: '별표', exact: true }).first().click();
  await page.getByRole('checkbox', { name: /학습 완료 표시/ }).first().check();
  await page.reload();
  await expect(page.getByRole('button', { name: '별표 해제', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /학습 완료 표시/ }).first()).toBeChecked();
});

test('2 다음 행동 선택: 선택지 고르기 → 결과', async ({ page }) => {
  await startMode(page, 'oral', 'next_choice');
  // 첫 선택지를 몇 번 고른다(정답 여부와 관계없이 진행되는지)
  for (let i = 0; i < 3; i++) {
    const choice = page.locator('button.choice:not([disabled])').first();
    if (await choice.count()) await choice.click();
  }
  await submitSession(page);
  await expect(page.locator('main, body').first()).toContainText(/연습 점수|웹 학습용/);
});

test('3 순서 조립: 카드 넣기 → 순서 바꾸기 → 일부 누락 → 결과에 누락 표시', async ({ page }) => {
  await startMode(page, 'im', 'assemble');
  // PC는 두 칸, 모바일 칸은 숨김 → 보이는 카드 목록만
  const deck = page.locator('section[aria-label="섞인 행동 카드"]:visible');
  for (let i = 0; i < 4; i++) await deck.locator('button:visible:not([disabled])').filter({ hasText: /\S{6,}/ }).first().click();
  await page.getByRole('button', { name: '2번째 위로' }).click();
  await submitSession(page);
  await expect(page.locator('body')).toContainText('누락');
});

test('4 전체 자유서술: 답 쓰기 → 새로고침해도 남음 → 제출 → 결과', async ({ page }) => {
  await startMode(page, 'im', 'full_write');
  const first = page.locator('textarea').first();
  await first.fill('물과 비누로 손을 씻는다.');
  await page.waitForTimeout(800); // 자동 저장(모아 쓰기 0.4초)
  await page.reload();
  await expect(page.locator('textarea').first()).toHaveValue('물과 비누로 손을 씻는다.');
  await submitSession(page);
  await expect(page.locator('body')).toContainText('정답');
});

test('5 EMR 무힌트: 입력란 하나·힌트 없음 → 제출 → 누락 요소 확인', async ({ page }) => {
  await page.goto('#/emr/im');
  await page.getByRole('button', { name: '시험 시작' }).first().click();
  await expect(page).toHaveURL(/#\/session\//);
  const fields = page.locator('main textarea, main input:not([type=radio]):not([type=checkbox])');
  await expect(fields).toHaveCount(1);
  expect(await fields.first().getAttribute('placeholder')).toBeFalsy();
  await fields.first().fill('대상자명, 약명, 용량, 경로, 시간, 대상자의 반응');
  await submitSession(page);
  await expect(page.locator('body')).toContainText('누락');
  await expect(page.locator('body')).toContainText('서명');
});

test('6 사례 EMR: 가상 연습 사례 안내 → 기록 → 실제 기록값 오류 표시', async ({ page }) => {
  await page.goto('#/emr/im');
  await page.getByRole('button', { name: '사례 시험 시작' }).click();
  await expect(page.locator('body')).toContainText('검토 전 가상 연습 사례');
  await page.locator('textarea').first().fill('09:00 홍길동 약물A 500mg IM 우측 측둔부위(중둔근) 투여. 특이 반응 없음. 김간호');
  await submitSession(page);
  await expect(page.locator('body')).toContainText('실제 기록값 오류');
});

test('7 수기 서술형: 투약의 6원칙 일부만 → 부분 정답', async ({ page }) => {
  await page.goto('#/written-exam/rights6');
  await page.getByRole('button', { name: /^시작/ }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.locator('textarea').first().fill('정확한 대상자, 정확한 약, 정확한 용량');
  await submitSession(page);
  await expect(page.locator('body')).toContainText('부분');
});

test('8 수기 계산: 수액 주입 속도 계산 → 결과', async ({ page }) => {
  await page.goto('#/written-exam/iv-rate');
  await page.getByRole('button', { name: /^시작/ }).click();
  await expect(page).toHaveURL(/#\/session\//);
  await page.locator('textarea').first().fill('분당 방울 수 = 총 주입량(mL) × 방울계수(gtt/mL) ÷ 주입 시간(분)');
  await submitSession(page);
  await expect(page.locator('body')).toContainText(/수액|주입/);
});

test('9·10 종합시험 → 통합 결과 → 오답노트 → 오답 다시 시험', async ({ page }) => {
  await page.goto('#/exam');
  await page.getByRole('button', { name: '근육주사' }).first().click();
  await page.getByRole('button', { name: '시험 시작' }).last().click();
  await expect(page).toHaveURL(/#\/mock\//);
  // 체크리스트: 한 줄만
  await page.locator('textarea').first().fill('물과 비누로 손을 씻는다');
  // 시험 중 정답 화면 경로 차단
  const examUrl = page.url();
  await page.goto(examUrl.replace(/#.*/, '#/emr-compare'));
  await expect(page.locator('body')).toContainText('종합 실전시험이 진행 중입니다');
  await page.goto(examUrl);
  await expect(page.locator('textarea').first()).toHaveValue('물과 비누로 손을 씻는다');
  for (let step = 0; step < 3; step++) {
    await page.getByRole('button', { name: '이 단계 확정' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /확정하고 다음으로|다음으로/ }).click();
  }
  // 제출 전에는 점수가 없다
  await expect(page.locator('body')).not.toContainText('%');
  await page.getByRole('button', { name: '최종 제출' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: '최종 제출' }).click();
  await expect(page).toHaveURL(/#\/mock-result\//);
  await expect(page.locator('body')).toContainText('체크리스트');
  await expect(page.locator('body')).toContainText('EMR');
  await page.goto(page.url().replace(/#.*/, '#/wrong'));
  await expect(page.locator('body')).toContainText('근육주사');
  await page.getByRole('button', { name: '보이는 항목 모두 선택' }).click();
  await page.getByRole('button', { name: /선택한 \d+개로 시험/ }).click();
  await page.getByRole('button', { name: /^시작$/ }).first().click();
  await expect(page).toHaveURL(/#\/session\/|#\/learn\//);
});

test('11 백업: 내보내기 → 새 브라우저에서 가져오기 → 기록 비교', async ({ page, browser }) => {
  await startMode(page, 'oral', 'original');
  await page.getByRole('button', { name: '별표', exact: true }).first().click();
  await page.goto('#/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /전체 기록 JSON 내보내기/ }).click()]);
  const path = await download.path();
  const exported = JSON.parse(readFileSync(path!, 'utf8')) as unknown;
  expect(JSON.stringify(exported)).toContain('oral:');

  const fresh = await browser.newContext({ baseURL: 'http://localhost:4173/nursing-step/' });
  const p2 = await fresh.newPage();
  failOnPageError(p2);
  await p2.goto('#/settings');
  await p2.locator('input[type=file]').setInputFiles(path!);
  await p2.getByRole('button', { name: '가져오기', exact: true }).click();
  await p2.getByRole('dialog').getByRole('button', { name: '병합' }).click();
  // 가져온 기록이 원래 브라우저 기록과 같은가(별표·세션 저장값 비교)
  // 키 순서와 빈 목록(새 브라우저가 처음 열 때 만드는 빈 완료 목록)은 비교에서 뺀다
  const dump = (pg: typeof page) =>
    pg.evaluate(() => {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(localStorage)) {
        if (!/:(bookmarks|sessions)/.test(k)) continue;
        const d = (JSON.parse(localStorage.getItem(k)!) as { data: unknown }).data;
        if (Array.isArray(d) && d.length === 0) continue;
        out[k] = d;
      }
      return out;
    });
  const [before, after] = [await dump(page), await dump(p2)];
  expect(JSON.stringify(after)).toContain('oral:');
  expect(after).toEqual(before);
  // 잘못된 파일은 기존 기록을 건드리지 않는다
  await p2.goto('#/settings');
  await p2.locator('input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"not":"backup"}') });
  await expect(p2.locator('body')).toContainText(/가져올 수 없|올바르지|형식/);
  await fresh.close();
});

test('12 모바일: 홈·더보기·자유서술·EMR·가로 스크롤 없음 @mobile', async ({ page }) => {
  for (const h of ['#/', '#/learn/iv', '#/emr/im', '#/written-exam', '#/exam', '#/wrong', '#/records', '#/settings']) {
    await page.goto(h);
    await noHorizontalScroll(page);
  }
  await page.goto('#/');
  await page.getByRole('button', { name: '더보기' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'EMR' }).click();
  await expect(page).toHaveURL(/#\/emr/);
  await startMode(page, 'im', 'full_write');
  await page.locator('textarea').first().fill('물과 비누로 손을 씻는다.');
  await noHorizontalScroll(page);
  await submitSession(page);
  await noHorizontalScroll(page);
});
