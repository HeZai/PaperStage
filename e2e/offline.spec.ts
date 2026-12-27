import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { bundled, current, doTask, enter, next, stage, test } from './library.ts';

test.use({ reducedMotion: 'reduce', hasTouch: true });

test('@regression a single offline file retains all nine scenes, taps, voice clips and the printing worker', async ({
  page,
  context,
}) => {
  const external: string[] = [];
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  await context.setOffline(true);
  const monitor = () => {
    const durations: number[] = [];
    Object.assign(window, { durations });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) durations.push(this.buffer.duration);
      return start.apply(this, args);
    };
  };
  const read = () => page.evaluate(() => (window as unknown as { durations: number[] }).durations);
  const url = pathToFileURL('dist/PaperStage.html');
  // A blank document has no origin or local server. Use file navigation
  // in CI and support managed browsers where file URLs are disabled.
  if (process.env.CI) {
    await page.addInitScript(monitor);
    await page.goto(url.href);
  } else {
    await page.evaluate(monitor);
    await page.setContent(await readFile(url, 'utf8'));
  }
  await current(page, 'cover');
  await expect(stage(page)).toHaveAttribute('data-press', 'worker');
  await expect(page.getByRole('heading', { name: bundled.manifest.title })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
  );
  expect(fonts).toEqual(expect.arrayContaining(['Caprasimo', 'Nunito Variable']));
  await page.getByTestId('open-book-button').tap();
  for (const [index, s] of bundled.manifest.spreads.entries()) {
    await current(page, s.id);
    await expect(stage(page)).toHaveAttribute('data-press', 'worker');
    await doTask(page, s);
    await expect(page.locator('.stars')).toHaveText(String(index + 1));
    await page.getByTestId('read-sentence-button').tap();
    await expect.poll(async () => (await read()).at(-1)).toBeCloseTo(s.audioTracks[0]!.durationMs / 1000, 1);
    await next(page).tap();
  }
  await current(page, 'cover');
  await enter(page);
  await expect(page.locator('.stars')).toHaveCount(0);
  expect(external).toEqual([]);
});
