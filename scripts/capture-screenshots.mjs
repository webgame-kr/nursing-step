// 최종 화면 캡처(docs/screenshots/step8-9). 사용: npm run build → npx vite preview(4173) 실행 중에 node scripts/capture-screenshots.mjs
// 빈 브라우저 저장소에서 시작해 실제 조작으로 화면을 만든다(가짜 기록 주입 없음). 끝나면 브라우저를 닫는다.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.env.SHOT_BASE ?? 'http://localhost:4173/nursing-step/';
const OUT = 'docs/screenshots/step8-9';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  for (const [tag, viewport, mobile] of [
    ['pc', { width: 1280, height: 800 }, false],
    ['mobile', { width: 390, height: 844 }, true],
  ]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => {
      throw e;
    });
    const go = async (hash) => {
      await page.goto(BASE + hash);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);
    };
    const shot = async (name) => page.screenshot({ path: `${OUT}/${tag}-${name}.png` });
    const start = async (skill, mode) => {
      await go(`#/learn/${skill}/${mode}`);
      await page.getByRole('button', { name: /바로 시작|시험 시작/ }).first().click();
      await page.waitForURL(/#\/session\//);
      await page.waitForTimeout(300);
    };
    const submit = async () => {
      await page.getByRole('button', { name: /^(제출|기록 제출|학습 마침)/ }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: /^(제출|마치기)$/ }).click();
      await page.waitForURL(/#\/result\//);
      await page.waitForTimeout(300);
    };

    await go('#/');
    await shot('01-home');
    await go('#/learn/im');
    await shot('02-skill-detail');
    await start('im', 'original');
    await shot('03-original');
    await start('im', 'cover');
    await shot('04-cover');
    await start('oral', 'next_choice');
    await shot('05-next-choice');
    await start('im', 'assemble');
    await shot('06-assemble');
    await start('im', 'full_write');
    await page.locator('textarea').first().fill('물과 비누로 손을 씻는다.');
    await shot('07-free-write');
    await submit();
    await shot('08-result');
    await go('#/emr/im');
    await page.getByRole('button', { name: '시험 시작' }).first().click();
    await page.waitForURL(/#\/session\//);
    await shot('09-emr-recall');
    await go('#/emr/im');
    await page.getByRole('button', { name: '사례 시험 시작' }).click();
    await page.waitForURL(/#\/session\//);
    await shot('10-emr-case');
    await go('#/written-exam/rights6');
    await page.getByRole('button', { name: /^시작/ }).click();
    await page.waitForURL(/#\/session\//);
    await shot('11-written');
    await go('#/written-exam/iv-rate');
    await page.getByRole('button', { name: /^시작/ }).click();
    await page.waitForURL(/#\/session\//);
    await shot('12-written-calc');
    await go('#/exam');
    await page.getByRole('button', { name: '근육주사' }).first().click();
    await page.getByRole('button', { name: '시험 시작' }).last().click();
    await page.waitForURL(/#\/mock\//);
    await page.waitForTimeout(300);
    await shot('13-mock-exam');
    for (let s = 0; s < 3; s++) {
      await page.getByRole('button', { name: '이 단계 확정' }).click();
      await page.getByRole('dialog').getByRole('button', { name: /확정하고 다음으로|다음으로/ }).click();
    }
    await page.getByRole('button', { name: '최종 제출' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: '최종 제출' }).click();
    await page.waitForURL(/#\/mock-result\//);
    await page.waitForTimeout(300);
    await shot('14-mock-result');
    await go('#/wrong');
    await shot('15-wrong-note');
    await go('#/records');
    await shot('16-records');
    await ctx.close(); // 시험 저장소(localStorage)는 컨텍스트와 함께 사라진다
  }
} finally {
  await browser.close();
}
console.log('saved to', OUT);
