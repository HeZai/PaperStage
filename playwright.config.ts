import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 4174);
const baseURL = `http://127.0.0.1:${port}`;
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (!process.env.CI && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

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
