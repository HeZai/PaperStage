import { expect } from '@playwright/test';
import { bundled, current, enter, load, mode, part, stage, test, touch } from './library.ts';
import { picture } from './picture.ts';

// Avoid capturing a second, continuous video stream while stepping every frame.
test.use({ reducedMotion: 'reduce', trace: 'off' });
test.describe.configure({ timeout: 180_000 });

// Leave network, worker, canvas and user events untouched. Advance the native
// reader's animation and narration callbacks with Playwright's clock so every
// frame is reproducible independently of the test machine's display speed.
const poses = [
  {
    index: -1,
    beats: [
      [352, 'wave'],
      [640, 'tail'],
    ],
  },
  { index: 0, beats: [[2208, 'sunrise']] },
  { index: 1, beats: [[912, 'apple-arc']] },
  { index: 2, beats: [[2800, 'dial']] },
  { index: 3, beats: [[3460, 'chase']] },
  {
    index: 4,
    beats: [
      [1888, 'jump'],
      [1936, 'flip'],
      [2448, 'splash'],
    ],
  },
  {
    index: 5,
    beats: [
      [1248, 'ladybug'],
      [3344, 'peek'],
    ],
  },
  { index: 6, beats: [[3744, 'drop']] },
  {
    index: 7,
    beats: [
      [912, 'garland'],
      [2496, 'share'],
    ],
  },
  {
    index: 8,
    beats: [
      [3712, 'sunset'],
      [4624, 'fireflies'],
    ],
  },
] as const;

for (const { index, beats } of poses) {
  test(`@regression animation beats — ${beats[0][1]}`, async ({ page }) => {
    await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
    await load(page, bundled, 'software');
    if (index >= 0) {
      await enter(page);
      if (index > 0)
        await page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(index).click();
      await current(page, bundled.manifest.spreads[index]!.id);
    }
    await page.mouse.move(-5, -5);
    await page.clock.pauseAt(new Date('2025-01-02T00:00:00Z'));
    // 必须在 emulateMedia 之前挂载监听：emulateMedia 会同步更新 matches，但异步派发 change 事件；
    // 按标准派发顺序，后创建的 MediaQueryList 收到 change 时，Theatre 自身的 resetClock() 必然已执行并排入首帧 rAF。
    const reducedMotion = await page.evaluateHandle(() => {
      const q = matchMedia('(prefers-reduced-motion: reduce)');
      const done = !q.matches
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            q.addEventListener('change', () => resolve(), { once: true });
          });
      return { q, done };
    });
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await reducedMotion.evaluate(({ done }) => done);
    } finally {
      await reducedMotion.dispose();
    }
    await page.clock.runFor(32);
    if (index < 0) {
      await touch(page, part(page, 'pip'));
      await touch(page, part(page, 'momo'));
    } else await mode(page, 'auto-read');
    await page.mouse.move(-5, -5);
    let elapsed = 0;
    for (const [ms, name] of beats) {
      await page.clock.runFor(ms - elapsed);
      elapsed = ms;
      await expect(stage(page)).not.toHaveAttribute('data-scene', 'turning');
      if (index === 4) await expect(part(page, 's5-accordion-bridge')).toHaveAttribute('data-value', '1');
      if (index === 8) await expect(part(page, 's9-wheel-sunset')).toHaveAttribute('data-value', '1');
      await picture(page, 'animation', name);
    }
  });
}
