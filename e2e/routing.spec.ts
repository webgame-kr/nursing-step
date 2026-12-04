import { expect, test } from '@playwright/test';

/** 배포 경로(/nursing-step/)에서 주소 직접 접근·새로고침·없는 주소 */
test.describe('라우팅(배포 하위 경로)', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => {
      throw e;
    });
  });

  test('홈·실습·EMR·수기·모의시험·오답·기록·설정을 주소로 바로 열 수 있다', async ({ page }) => {
    const routes: Array<[string, RegExp]> = [
      ['#/', /NURSING STEP/],
      ['#/learn', /실습/],
      ['#/learn/im', /근육주사/],
      ['#/emr', /EMR/],
      ['#/written-exam', /수기/],
      ['#/exam', /모의시험|종합/],
      ['#/wrong', /오답/],
      ['#/records', /학습기록/],
      ['#/settings', /설정/],
    ];
    for (const [hash, text] of routes) {
      await page.goto(hash);
      await expect(page.locator('main, body').first()).toContainText(text);
      await page.reload();
      await expect(page.locator('main, body').first()).toContainText(text);
    }
  });

  test('없는 주소는 홈으로 몰래 보내지 않고 안내한다', async ({ page }) => {
    await page.goto('#/no-such-page');
    await expect(page.getByRole('heading', { name: '찾을 수 없는 화면입니다' })).toBeVisible();
  });

  test('CSS·JS가 하위 경로에서 정상으로 불러와진다', async ({ page }) => {
    const failed: string[] = [];
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });
    await page.goto('#/');
    await page.goto('#/dev/grading');
    await expect(page.locator('body')).toContainText('개발자 메뉴');
    expect(failed).toEqual([]);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe('rgb(246, 247, 245)');
  });
});

test('본문 건너뛰기 링크: 주소(화면)를 바꾸지 않고 본문으로 초점 이동', async ({ page }) => {
  await page.goto('#/learn/oral');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveText('본문으로 건너뛰기');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/learn\/oral$/);
  await expect(page.locator('main#main')).toBeFocused();
});
