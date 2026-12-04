import { defineConfig, devices } from '@playwright/test';

/**
 * E2E(브라우저) 시험. PC 부담을 줄이려고 Chromium 하나·워커 하나로만 돈다(사용자 승인 범위).
 * 실제 배포와 같은 조건을 보려고 프로덕션 빌드를 /nursing-step/ 하위 경로로 띄워서 시험한다.
 * 실행: npm run test:e2e  (먼저 한 번 npx playwright install chromium)
 */
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/nursing-step/',
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }, grepInvert: /@mobile/ },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }, grep: /@mobile/ },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173/nursing-step/',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
