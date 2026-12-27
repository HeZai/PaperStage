import { expect, type Page } from '@playwright/test';
import { bundled, current, enter, library, load, mode, part, position, test, touch } from './library.ts';

test.use({ reducedMotion: 'reduce' });
interface Take {
  length: number;
  offset: number;
  duration: number;
  rate: number;
}
declare global {
  interface Window {
    effects: number[];
    takes: Take[];
    readWords: Record<string, string[]>;
  }
}

async function monitor(page: Page) {
  // Observe the real decoded audio reaching the Web Audio graph. No simulated
  // clock, requests, buffers, or fallback voices.
  await page.addInitScript(() => {
    window.takes = [];
    window.effects = [];
    // Capture even short syllables. Assertion polling can miss a whole word.
    window.readWords = {};
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (!(target instanceof HTMLElement) || target.dataset.karaokeActive !== 'true') continue;
        const scene = document.querySelector<HTMLElement>('[data-scene]')?.dataset.scene;
        if (scene && target.dataset.word) (window.readWords[scene] ??= []).push(target.dataset.word);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-karaoke-active'] });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const length = this.buffer?.duration ?? 0;
      // Only monitor the speech bus here. The independent paper effects share
      // one 4.825 second sample bank.
      if (Math.abs(length - 4.825) < 0.003) window.effects.push(args[1] ?? 0);
      else if (length > 0.5)
        window.takes.push({
          length,
          offset: args[1] ?? 0,
          duration: args[2] ?? length,
          rate: this.playbackRate.value,
        });
      return start.apply(this, args);
    };
  });
}
function takes(page: Page) {
  return page.evaluate(() => window.takes);
}
function lit(page: Page) {
  return page.locator('[data-karaoke-active=true]');
}

test('@regression immediate task response owns the voice, then word and full sentence', async ({ page }) => {
  await monitor(page);
  await load(page);
  await page.getByTestId('mute-toggle-button').click();
  await enter(page);
  await touch(page, part(page, 's1-flap-window'));
  await expect(page.getByTestId('task-complete-badge')).toBeVisible();
  await expect.poll(async () => (await takes(page)).at(-1)?.offset).toBeCloseTo(22, 1);
  await page.waitForTimeout(450); // The scheduled arrival prompt must not interrupt the reward.
  expect((await takes(page)).at(-1)?.offset).toBeCloseTo(22, 1);
  await mode(page, 'point-and-read');
  await page.locator('[data-word="morning,"]').click();
  await expect.poll(async () => (await takes(page)).at(-1)?.length).toBeCloseTo(45.5, 0);
  expect((await takes(page)).at(-1)).toMatchObject({ rate: 1, offset: 1.12, duration: 1.12 });
  await page.getByTestId('read-sentence-button').click();
  await expect(lit(page)).toHaveCount(1);
  const narration = (await takes(page)).at(-1)!;
  expect(narration.length).toBeCloseTo(3.38, 1);
  expect(narration.offset).toBe(0);
  await touch(page, part(page, 'hs-s1-sun'));
  await expect(page.getByTestId('floating-vocab-pill')).toHaveText(/sun/i);
  await expect(lit(page)).toHaveCount(0);
  await expect.poll(async () => (await takes(page)).at(-1)?.offset).toBeCloseTo(6.79, 2);
  await page.getByRole('button', { name: 'Mute audio', exact: true }).click();
  const total = (await takes(page)).length;
  await page.locator('[data-word="Pip!"]').click();
  await page.getByTestId('read-sentence-button').click();
  await expect(lit(page)).toHaveCount(1);
  await expect(page.getByTestId('floating-vocab-pill')).toHaveCount(0);
  expect(await takes(page)).toHaveLength(total);
});

test('@regression pauses before playback, seeks on resume, rewinds, then turns once', async ({ page }) => {
  await monitor(page);
  await load(page);
  await enter(page);
  await page.getByTestId('mute-toggle-button').click();
  // Pause at the instant the player appears. A round trip to the test
  // runner on a software driver can exceed the 320 ms lead-in.
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      const play = document.querySelector<HTMLButtonElement>('[data-testid="autoread-play-pause"]');
      if (play) {
        watch.disconnect();
        play.click();
      }
    });
    watch.observe(document.body, { childList: true, subtree: true });
  });
  await mode(page, 'auto-read');
  const play = page.getByTestId('autoread-play-pause');
  await expect(play).toHaveAccessibleName('Resume Auto-Read');
  await page.waitForTimeout(450);
  await expect(lit(page)).toHaveCount(0);
  // The highlight only lasts 495 ms and Playwright's polling interval can
  // grow beyond that. Observe the actual class change and pause on that beat.
  await play.evaluate((button) => {
    const word = document.querySelector('[data-word="morning,"]')!;
    const watch = new MutationObserver(() => {
      if (word.classList.contains('lit')) {
        watch.disconnect();
        (button as HTMLButtonElement).click();
      }
    });
    watch.observe(word, { attributes: true, attributeFilter: ['class'] });
  });
  await play.click();
  await expect(page.locator('button.lit[data-word="morning,"]')).toBeVisible();
  await expect(play).toHaveAccessibleName('Resume Auto-Read');
  const active = await lit(page).textContent();
  const before = (await takes(page)).length;
  await page.waitForTimeout(580);
  await expect(lit(page)).toHaveText(active!);
  await play.click();
  await expect.poll(async () => (await takes(page)).length).toBe(before + 1);
  const resumed = (await takes(page)).at(-1)!;
  expect(resumed.offset).toBeGreaterThan(0.4);
  expect(resumed.offset + resumed.duration).toBeCloseTo(3.38, 1);
  const window = part(page, 's1-flap-window');
  await expect(window).toHaveAttribute('data-value', '1');
  await page.getByTestId('autoread-replay').click();
  await expect(window).toHaveAttribute('data-value', '0');
  await expect.poll(async () => (await takes(page)).at(-1)?.offset).toBe(0);
  await expect(window).toHaveAttribute('data-value', '1');
  await expect(page.getByTestId('repeat-after-me-pill')).toBeVisible();
  await current(page, bundled.manifest.spreads[1]!.id);
  await expect(part(page, 's2-flap-fridge')).toHaveAttribute('data-value', '1');
  expect((await takes(page)).at(-1)?.length).toBeCloseTo(3.94, 1);
  await mode(page, 'point-and-read');
  await expect(lit(page)).toHaveCount(0);
});

for (const book of library) {
  test(`@regression synchronized voice through the last spread — ${book.slug}`, async ({ page }) => {
    test.setTimeout(Math.max(100000, book.manifest.spreads.length * 16000));
    await monitor(page);
    await load(page, book);
    await enter(page, book);
    await page.getByTestId('mute-toggle-button').click();
    await mode(page, 'auto-read');
    for (const [index, spread] of book.manifest.spreads.entries()) {
      await current(page, spread.id);
      await expect(lit(page)).toHaveCount(1);
      if (book.manifest.id === bundled.manifest.id) {
        const track = bundled.manifest.spreads[index]!.audioTracks[0]!;
        const take = (await takes(page)).at(-1)!;
        expect(take?.length).toBeCloseTo(track.durationMs / 1000, 1);
        expect(take?.rate).toBe(1);
      }
      if (book.manifest.id === bundled.manifest.id && spread.id.endsWith('hide-and-seek')) {
        // The legacy edition had only one hinge. Test the two distinct cues,
        // including the pink flower closing before the yellow one opens.
        const pink = part(page, book === bundled ? 's6-flap-pink-flower' : 'hs-s6-pink-flower-flap');
        const yellow = part(page, book === bundled ? 's6-flap-yellow-flower' : 's6-mech-primary');
        await expect(pink).toHaveAttribute('data-value', '1');
        await expect(pink).toHaveAttribute('data-value', '0');
        await expect(yellow).toHaveAttribute('data-value', '1');
      }
      await expect(page.getByTestId('repeat-after-me-pill')).toBeVisible();
      const words = await page.evaluate((id) => window.readWords[id], spread.id);
      expect(words).toEqual(spread.sentences.flatMap((line) => line.words.map((w) => w.word)));
      if (book === bundled) {
        for (const m of spread.mechanisms) {
          const final = spread.autoPlayTimeline.cues
            .filter((c) => c.action === 'trigger-mechanism' && c.mechanismId === m.id)
            .at(-1);
          if (final?.action === 'trigger-mechanism')
            await expect(part(page, m.id)).toHaveAttribute('data-value', String(final.targetProgress));
        }
      }
    }
    const start = page.getByRole('button', { name: 'Read from the beginning' });
    await expect(start).toBeVisible();
    await start.click();
    await current(page, book.manifest.spreads[0]!.id);
    await expect(lit(page)).toHaveCount(1);
  });
}

test('@regression actor lines and tactile sounds stay with the moving part', async ({ page }) => {
  await monitor(page);
  await load(page);
  await enter(page);
  await page.getByTestId('mute-toggle-button').click();
  await mode(page, 'point-and-read');
  await touch(page, part(page, 'char-pip-s1'));
  await expect.poll(async () => (await takes(page)).at(-1)?.length).toBeCloseTo(34.99, 1);
  await expect(page.getByTestId('floating-vocab-pill')).toContainText('bright morning sun');
  await touch(page, part(page, 'char-buzzy-s1'));
  await expect.poll(async () => (await takes(page)).at(-1)?.length).toBeCloseTo(19.37, 1);
  await expect(page.getByTestId('floating-vocab-pill')).toContainText('Buzz, buzz!');
  const effects = () => page.evaluate(() => window.effects);
  // Pick the very corner of the page, away from the clock and the flowerpot.
  const x = 1040,
    y = 545;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 56, y, { steps: 4 });
  await expect.poll(effects).toEqual([0]);
  await page.waitForTimeout(120);
  await page.mouse.up();
  await current(page, bundled.manifest.spreads[0]!.id);
  expect(await effects()).toEqual([0]);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 250, y, { steps: 5 });
  await expect.poll(effects).toEqual([0, 0, 0.471]);
  await page.mouse.move(x - 450, y, { steps: 4 });
  await expect.poll(effects).toEqual([0, 0, 0.471, 1.043]);
  await page.mouse.up();
  await current(page, bundled.manifest.spreads[1]!.id);
  await touch(page, part(page, 'char-momo-s2'));
  await expect.poll(async () => (await takes(page)).at(-1)?.length).toBeCloseTo(29.3, 1);
  await expect(page.getByTestId('floating-vocab-pill')).toContainText('Meow!');
  await page.getByTestId('mute-toggle-button').click();
  await touch(page, part(page, 's2-flap-fridge'));
  await page.keyboard.press('ArrowRight');
  await current(page, bundled.manifest.spreads[2]!.id);
  expect(await effects()).toEqual([0, 0, 0.471, 1.043]);
});

test('@regression slow first take waits for the recording and a cancelled turn resumes in place', async ({
  page,
}) => {
  await monitor(page);
  let release!: () => void;
  const loaded = new Promise<void>((r) => {
    release = r;
  });
  let requested = false;
  await page.route('**/voice/page-1.mp3', async (route) => {
    requested = true;
    await loaded;
    await route.continue();
  });
  await load(page);
  await enter(page);
  await page.getByTestId('mute-toggle-button').click();
  await mode(page, 'auto-read');
  await expect.poll(() => requested).toBe(true);
  // Hold the real MP3 until well after the first word would have appeared.
  await page.waitForTimeout(870);
  expect(await page.evaluate(() => Object.keys(window.readWords))).toEqual([]);
  const flap = part(page, 's1-flap-window');
  await expect(flap).toHaveAttribute('data-value', '0');
  release();
  await expect(lit(page)).toHaveCount(1);
  await expect(flap).toHaveAttribute('data-value', '1');
  const before = await takes(page);
  const x = 1040,
    y = 545;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 70, y, { steps: 4 });
  await expect(flap).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await current(page, bundled.manifest.spreads[0]!.id);
  await expect(flap).toHaveAttribute('data-value', '1');
  await expect.poll(async () => (await takes(page)).length).toBe(before.length + 1);
  const take = (await takes(page)).at(-1)!;
  expect(take.offset).toBeGreaterThan(1.5);
  expect(take.offset + take.duration).toBeCloseTo(3.38, 1);
  await expect(page.getByTestId('repeat-after-me-pill')).toBeVisible();
  const spoken = await page.evaluate(() => window.readWords['spread-1-wake-up']);
  expect(spoken).toEqual(bundled.manifest.spreads[0]!.sentences[0]!.words.map((w) => w.word));
});

test('@regression a late download cannot restart the previous page or interrupt point reading', async ({
  page,
}) => {
  await monitor(page);
  let release!: () => void;
  const loaded = new Promise<void>((r) => {
    release = r;
  });
  await page.route('**/voice/page-1.mp3', async (route) => {
    await loaded;
    await route.continue();
  });
  await load(page);
  await enter(page);
  await page.getByTestId('mute-toggle-button').click();
  const requested = page.waitForRequest('**/voice/page-1.mp3');
  await mode(page, 'auto-read');
  await requested;
  await page.waitForTimeout(520);
  // Release as soon as navigation starts. A slow render between two UI
  // clicks must not trigger the four-second download timeout first.
  const response = page.waitForResponse('**/voice/page-1.mp3', { timeout: 6000 });
  await page.keyboard.press('ArrowRight');
  release();
  await response;
  await current(page, bundled.manifest.spreads[1]!.id);
  await mode(page, 'point-and-read');
  await page.locator('[data-word="apple."]').first().click();
  const id = 'spread-1-wake-up';
  await page.waitForTimeout(800);
  expect((await takes(page)).some((t) => Math.abs(t.length - 3.38) < 0.01)).toBe(false);
  expect(await page.evaluate((id) => window.readWords[id], id)).toBeUndefined();
  await expect(lit(page)).toHaveCount(0);
});

test('@regression holding an open shutter through the repeat pauses automatic page turns', async ({
  page,
}) => {
  await load(page);
  await enter(page);
  await mode(page, 'auto-read');
  const flap = part(page, 's1-flap-window');
  const wait = page.getByTestId('repeat-after-me-pill');
  await expect(wait).toBeVisible({ timeout: 8500 });
  const pos = await position(flap);
  await page.mouse.move(pos.x, pos.y);
  await page.mouse.down();
  await page.mouse.move(pos.x - 36, pos.y, { steps: 2 });
  await expect(wait).toHaveCount(0);
  await expect(flap).toHaveAttribute('data-held', 'true');
  await page.waitForTimeout(1730);
  await current(page, bundled.manifest.spreads[0]!.id);
  await page.mouse.up();
  await current(page, bundled.manifest.spreads[1]!.id);
  await expect(lit(page)).toHaveCount(1);
});

test('@regression a visibility change pauses the current take and restores the same sentence', async ({
  page,
}) => {
  await monitor(page);
  await load(page);
  await enter(page);
  await page.getByTestId('mute-toggle-button').click();
  await mode(page, 'auto-read');
  const hidden = (value: boolean) =>
    page.evaluate((value) => {
      // Headless Chromium keeps tab visibility fixed, so send the lifecycle
      // event with its matching visibility flag. Playback and time are real.
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, value);
  await expect(lit(page)).toHaveCount(1);
  await hidden(true);
  const frozen = await lit(page).textContent();
  const before = await takes(page);
  await page.waitForTimeout(1050);
  await expect(lit(page)).toHaveText(frozen!);
  expect(await takes(page)).toHaveLength(before.length);
  await hidden(false);
  await expect.poll(async () => (await takes(page)).length).toBe(before.length + 1);
  const next = (await takes(page)).at(-1)!;
  expect(next.length).toBeCloseTo(3.38, 1);
  expect(next.offset).toBeGreaterThan(0);
  expect(next.offset + next.duration).toBeCloseTo(3.38, 1);
  await expect(page.getByTestId('repeat-after-me-pill')).toBeVisible({ timeout: 6200 });
});
