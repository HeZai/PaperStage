import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 4174);
const baseURL = `http://127.0.0.1:${port}`;
// 按优先级探测浏览器可执行文件：显式环境变量 -> CHROME_EXECUTABLE -> 本机 Chromium / Chrome
const chromeFromEnv = process.env.CHROME_EXECUTABLE;
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (chromeFromEnv && existsSync(chromeFromEnv) ? chromeFromEnv : undefined) ||
  (!process.env.CI ? ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync) : undefined);

export default defineConfig({
  testDir: './e2e',
  timeout: 100_000,
  expect: { timeout: 9_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    viewport: { width: 1080, height: 740 },
    deviceScaleFactor: 1,
    launchOptions: { executablePath, args: ['--enable-unsafe-swiftshader', '--disable-gpu-compositing'] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run preview --workspace=@paperstage/web -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
