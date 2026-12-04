import { expect, type Page } from '@playwright/test';

/** 화면 오류(흰 화면·예외)를 시험 실패로 */
export function failOnPageError(page: Page): void {
  page.on('pageerror', (e) => {
    throw e;
  });
}

/** 실습 학습 모드를 기본값으로 바로 시작 → 세션 화면 */
export async function startMode(page: Page, skillId: string, mode: string): Promise<void> {
  await page.goto(`#/learn/${skillId}/${mode}`);
  await page.getByRole('button', { name: /바로 시작|시험 시작/ }).first().click();
  await expect(page).toHaveURL(/#\/session\//);
}

/** 세션 위쪽 제출 버튼 → 확인 대화상자 제출 → 결과 화면 */
export async function submitSession(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(제출|기록 제출|학습 마침)/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /^(제출|마치기)$/ }).click();
  await expect(page).toHaveURL(/#\/result\//);
}

export async function noHorizontalScroll(page: Page): Promise<void> {
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
}
