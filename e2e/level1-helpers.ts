import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { BookManifest } from '@paperstage/schema';
import { PNG } from 'pngjs';
import {
  current,
  disallowedPrint,
  doTask,
  emulateGraphics,
  enter,
  loadStageBookManifest,
  mode,
  next,
  part,
  position,
  prev,
  stage,
  test,
  touch,
} from './library.ts';

/** 单页定制期望（供各书 E2E 按需覆写） */
export interface Level1SpreadExpectation {
  /** 指定需要额外触发校验的机关 ID（默认校验该页全部 mechanisms） */
  mechanismIds?: string[];
  /** 指定该页互动时期望命中的专属 SFX 标识 */
  expectedSfxIds?: string[];
  /** 互动前后 3D 画布最小像素变化率（默认 0.008） */
  minPixelDiffRatio?: number;
}

/** 单本幼儿启蒙 3D 机关书的 E2E 验收规格 */
export interface Level1BookTestSpec {
  /** 书本 slug（与 stage-books/<slug>/book.json 目录名一致） */
  slug: string;
  /** 预期纯英文书名 */
  expectedTitle: string;
  /** 预期页数（默认 6 页） */
  expectedSpreadCount?: number;
  /** 每页定制期望（按 0-based 页索引） */
  spreads?: Partial<Record<number, Level1SpreadExpectation>>;
  /** 可选 WebGL 渲染预算覆写 */
  renderBudget?: {
    minArtBytes?: number;
    maxArtBytes?: number;
    minDraws?: number;
    maxDraws?: number;
    minTriangles?: number;
    maxTriangles?: number;
    maxGeometries?: number;
    minTextures?: number;
    maxTextures?: number;
  };
  /** 是否允许使用非按书路径的静态兜底图（默认 false，要求使用 /stills/<slug>/） */
  allowSharedFallbackStill?: boolean;
}

interface StageAudioEvent {
  bus: 'bgm' | 'sfx' | 'speech' | 'unknown';
  id: string;
  url: string;
  loop: boolean;
  offset: number;
  duration: number;
  bufferDuration: number;
  rms: number;
  ctxState: string;
  at: number;
}

interface StageAudioProbeSnapshot {
  events: StageAudioEvent[];
  readWords: Record<string, string[]>;
  bgmGainCurrent: number | null;
  bgmGainBeforeSpeech: number | null;
  bgmMinGainDuringSpeech: number | null;
  bgmGainAfterSpeech: number | null;
  bgmDuckObserved: boolean;
}

interface StageFrameSeries {
  count: number;
  p95: number;
  fps: number;
  long: number;
}

interface StageFrameReport {
  pages: StageFrameSeries;
  transitions: StageFrameSeries;
  peakResident: number;
  peakArtBytes: number;
}

interface StageAudioTag {
  bus: 'bgm' | 'sfx' | 'speech';
  id: string;
  url: string;
}

interface ProbeWindow extends Window {
  __stageAudioProbe?: {
    snapshot: () => StageAudioProbeSnapshot;
    resetEvents: () => void;
    eventCount: () => number;
  };
  __stageFrameMetrics?: {
    frames: number[];
    turns: number[];
    residents: number;
    artBytes: number;
  };
}

/** 等待两个渲染帧以确保交互和样式变化完全落定 */
async function settledFrames(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** 断言当前页面的 document.title、主区域可见文本与无障碍属性 100% 纯英文，无中文/拼音/全角标点 */
export async function assertPureEnglishUi(page: Page, contextLabel: string) {
  const title = await page.title();
  expect(title, `${contextLabel} 页面标题不应包含中文或拼音`).not.toMatch(disallowedPrint);
  const textDump = await page.locator('main').evaluate((mainEl) => {
    const pieces: string[] = [mainEl.textContent ?? ''];
    for (const el of mainEl.querySelectorAll('[aria-label],[title],[alt]')) {
      for (const attr of ['aria-label', 'title', 'alt']) {
        const val = el.getAttribute(attr);
        if (val) pieces.push(val);
      }
    }
    return pieces.join(' ');
  });
  expect(textDump, `${contextLabel} DOM 与无障碍文本不应包含中文、拼音或中文标点`).not.toMatch(
    disallowedPrint,
  );
}

/** 校验 WebGL 渲染统计数据处于合理预算内 */
async function measureWebgl(
  page: Page,
  budget?: Level1BookTestSpec['renderBudget'],
): Promise<{ textures: number; geometries: number; draws: number; triangles: number; artBytes: number }> {
  const detail = await stage(page).evaluate((el) => ({ ...el.dataset }));
  const resident = Number(detail.resident);
  const artBytes = Number(detail.artBytes);
  const draws = Number(detail.draws);
  const triangles = Number(detail.triangles);
  const geometries = Number(detail.geometries);
  const textures = Number(detail.textures);

  expect(detail.renderer).toBe('webgl');
  expect(resident).toBeGreaterThanOrEqual(1);
  expect(resident).toBeLessThanOrEqual(3);
  expect(artBytes).toBeGreaterThan(budget?.minArtBytes ?? 2 * 1024 * 1024);
  expect(artBytes).toBeLessThan(budget?.maxArtBytes ?? 250_000_000);
  expect(draws).toBeGreaterThan(budget?.minDraws ?? 4);
  expect(draws).toBeLessThan(budget?.maxDraws ?? 95);
  expect(triangles).toBeGreaterThan(budget?.minTriangles ?? 1000);
  expect(triangles).toBeLessThan(budget?.maxTriangles ?? 60_000);
  expect(geometries).toBeLessThan(budget?.maxGeometries ?? 170);
  expect(textures).toBeGreaterThan(budget?.minTextures ?? 3);
  expect(textures).toBeLessThan(budget?.maxTextures ?? 135);

  return { textures, geometries, draws, triangles, artBytes };
}

/** 截取 3D 舞台画布并校验中央区域非黑屏、非纯白、具有真实彩色画面与纹理方差 */
async function captureAndAssertCanvasArtwork(page: Page, label: string): Promise<PNG> {
  await page.mouse.move(4, 4);
  await settledFrames(page);
  const canvas = stage(page).locator('canvas');
  await expect(canvas).toBeVisible();
  const png = PNG.sync.read(await canvas.screenshot({ animations: 'disabled' }));

  const x0 = Math.floor(png.width * 0.2);
  const y0 = Math.floor(png.height * 0.2);
  const w = Math.max(1, Math.floor(png.width * 0.6));
  const h = Math.max(1, Math.floor(png.height * 0.6));
  const total = w * h;

  let nonBlack = 0;
  let nonWhite = 0;
  let colored = 0;
  let lumSum = 0;
  let lumSqSum = 0;

  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const idx = (y * png.width + x) * 4;
      const r = png.data[idx]!;
      const g = png.data[idx + 1]!;
      const b = png.data[idx + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      lumSum += lum;
      lumSqSum += lum * lum;
      if (lum > 12) nonBlack++;
      if (lum < 245) nonWhite++;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 25) colored++;
    }
  }

  const mean = lumSum / total;
  const stddev = Math.sqrt(Math.max(0, lumSqSum / total - mean * mean));

  expect(nonBlack / total, `${label} 画布不应黑屏`).toBeGreaterThan(0.2);
  expect(nonWhite / total, `${label} 画布不应白屏`).toBeGreaterThan(0.1);
  expect(stddev, `${label} 画布不应为纯色单调图`).toBeGreaterThan(8);
  expect(colored / total, `${label} 画布应包含有效彩色画面`).toBeGreaterThan(0.05);

  return png;
}

/** 计算两张同尺寸画布截图的有效像素差异率（任意通道变化 > 12 记为变化像素） */
export function computePixelDiffRatio(before: PNG, after: PNG): number {
  const width = Math.min(before.width, after.width);
  const height = Math.min(before.height, after.height);
  if (width <= 0 || height <= 0) return 0;

  let changed = 0;
  const total = width * height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const aIdx = (y * before.width + x) * 4;
      const bIdx = (y * after.width + x) * 4;
      const dr = Math.abs(before.data[aIdx]! - after.data[bIdx]!);
      const dg = Math.abs(before.data[aIdx + 1]! - after.data[bIdx + 1]!);
      const db = Math.abs(before.data[aIdx + 2]! - after.data[bIdx + 2]!);
      if (dr > 12 || dg > 12 || db > 12) changed++;
    }
  }
  return changed / total;
}

/** 通过 URL 直达方式加载指定 3D 机关书并完成通用状态校验 */
export async function loadStageBook(
  page: Page,
  manifest: BookManifest,
  options: {
    quality?: 'accelerated' | 'software' | 'static';
    mute?: boolean;
  } = {},
) {
  const { quality, mute = true } = options;
  if (quality) await emulateGraphics(page, quality);
  await page.goto(`/stage/?book=${encodeURIComponent(manifest.id)}`);

  if (quality === 'static') {
    await expect(stage(page)).toHaveAttribute('data-renderer', 'static', { timeout: 20_000 });
    await expect(stage(page)).toHaveAttribute('data-scene', 'cover', { timeout: 20_000 });
  } else {
    await current(page, 'cover');
    await expect(stage(page)).toHaveAttribute('data-renderer', 'webgl');
    if (quality) await expect(page.locator('main')).toHaveAttribute('data-graphics', quality);
    const closeNotice = page.getByRole('button', { name: 'Dismiss graphics notice' });
    if (quality === 'accelerated') await expect(closeNotice).toHaveCount(0);
    else if (await closeNotice.isVisible()) await closeNotice.click();
  }

  await expect(page).toHaveTitle('PaperStage — ' + manifest.title);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(manifest.title);
  await page.evaluate(() => document.fonts.ready);

  if (mute) {
    const muteBtn = page.getByTestId('mute-toggle-button');
    if ((await muteBtn.getAttribute('aria-pressed')) !== 'true') {
      await muteBtn.click();
    }
  }
}

/** 对单个机关派发真实指针操作，若点击后未改变状态则补充短拖拽以覆盖滑轨/转盘机关 */
async function triggerMechanismRealPointer(page: Page, item: Locator, kind: string) {
  const readVal = async () => Number((await item.getAttribute('data-value')) ?? '0');
  const before = await readVal();
  await touch(page, item);
  await settledFrames(page);
  if (Math.abs((await readVal()) - before) > 0.05) return;

  const p = await position(item);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  if (kind === 'wheel') {
    for (let i = 1; i <= 8; i++) {
      const angle = -Math.PI / 2 + (Math.PI * 0.75 * i) / 8;
      await page.mouse.move(p.x + 42 * Math.cos(angle), p.y + 42 * Math.sin(angle));
    }
  } else if (kind === 'pull-tab') {
    await page.mouse.move(p.x + 60, p.y - 50, { steps: 5 });
  } else {
    await page.mouse.move(p.x + 48, p.y - 36, { steps: 4 });
  }
  await page.mouse.up();
  await settledFrames(page);
}

/** 注入真实 Web Audio 三轨音频探针与逐词卡拉 OK 监听（绝不 mock 时钟、fetch 或解码器） */
async function installStageAudioProbe(page: Page) {
  await page.addInitScript(() => {
    const events: StageAudioEvent[] = [];
    const readWords: Record<string, string[]> = {};
    const targets = new WeakMap<AudioNode, AudioNode>();
    const activeSpeechSources = new Set<AudioBufferSourceNode>();
    let activeBgmSource: AudioBufferSourceNode | null = null;
    let bgmGainBeforeSpeech: number | null = null;
    let bgmMinGainDuringSpeech: number | null = null;
    let bgmGainAfterSpeech: number | null = null;
    let bgmDuckObserved = false;

    // 监听逐词高亮属性，捕获短音节单词避免轮询遗漏
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (!(target instanceof HTMLElement) || target.dataset.karaokeActive !== 'true') continue;
        const scene = document.querySelector<HTMLElement>('[data-scene]')?.dataset.scene;
        if (scene && target.dataset.word) {
          (readWords[scene] ??= []).push(target.dataset.word);
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-karaoke-active'] });

    // 记录 AudioNode 连接关系以追踪 BGM 总线真实增益与 ducking
    const origConnect = AudioNode.prototype.connect as (...args: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const dest = args[0];
      if (dest instanceof AudioNode) {
        targets.set(this, dest);
      }
      return origConnect.apply(this, args);
    } as typeof AudioNode.prototype.connect;

    function computeRms(buffer: AudioBuffer | null, offset: number, duration?: number): number {
      if (!buffer || buffer.length === 0) return 0;
      const sr = buffer.sampleRate;
      const from = Math.max(0, Math.min(buffer.length - 1, Math.floor(offset * sr)));
      const endSec = duration !== undefined ? offset + duration : buffer.duration;
      const to = Math.max(from + 1, Math.min(buffer.length, Math.ceil(endSec * sr)));
      let sum = 0;
      const channels = buffer.numberOfChannels;
      for (let ch = 0; ch < channels; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = from; i < to; i++) {
          const v = data[i]!;
          sum += v * v;
        }
      }
      return Math.sqrt(sum / ((to - from) * channels));
    }

    function readEffectiveGain(source: AudioBufferSourceNode | null): number | null {
      if (!source) return null;
      let node: AudioNode | undefined = targets.get(source);
      let gainProduct = 1;
      let sawGain = false;
      let guard = 0;
      while (node && guard++ < 12) {
        if (typeof GainNode !== 'undefined' && node instanceof GainNode) {
          gainProduct *= node.gain.value;
          sawGain = true;
        }
        node = targets.get(node);
      }
      return sawGain ? gainProduct : null;
    }

    // 定时采样 BGM 增益以捕获语音播放期间的真实 ducking 衰减与恢复
    window.setInterval(() => {
      if (!activeBgmSource) return;
      const g = readEffectiveGain(activeBgmSource);
      if (g === null) return;
      if (activeSpeechSources.size > 0) {
        if (bgmMinGainDuringSpeech === null || g < bgmMinGainDuringSpeech) {
          bgmMinGainDuringSpeech = g;
        }
        if (bgmGainBeforeSpeech !== null && bgmGainBeforeSpeech > 0.01 && g < bgmGainBeforeSpeech * 0.65) {
          bgmDuckObserved = true;
        }
      } else if (bgmDuckObserved) {
        bgmGainAfterSpeech = g;
      } else if (g > 0.05) {
        bgmGainBeforeSpeech = bgmGainBeforeSpeech === null ? g : Math.max(bgmGainBeforeSpeech, g);
      }
    }, 30);

    const origStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode & { paperStageAudio?: StageAudioTag },
      when?: number,
      offset?: number,
      duration?: number,
    ) {
      const tag = this.paperStageAudio;
      const buf = this.buffer;
      const bufDur = buf?.duration ?? 0;
      const startOff = offset ?? 0;
      const playDur = duration ?? Math.max(0, bufDur - startOff);
      const bus: StageAudioEvent['bus'] = tag?.bus ?? (this.loop ? 'bgm' : 'unknown');

      const record: StageAudioEvent = {
        bus,
        id: tag?.id ?? '',
        url: tag?.url ?? '',
        loop: this.loop,
        offset: startOff,
        duration: playDur,
        bufferDuration: bufDur,
        rms: +computeRms(buf, startOff, duration).toFixed(5),
        ctxState: this.context.state,
        at: performance.now(),
      };
      events.push(record);

      if (bus === 'bgm') {
        activeBgmSource = this;
        this.addEventListener(
          'ended',
          () => {
            if (activeBgmSource === this) activeBgmSource = null;
          },
          { once: true },
        );
      } else if (bus === 'speech') {
        if (bgmGainBeforeSpeech === null && activeBgmSource) {
          const g = readEffectiveGain(activeBgmSource);
          if (g !== null && g > 0.01) bgmGainBeforeSpeech = g;
        }
        activeSpeechSources.add(this);
        this.addEventListener(
          'ended',
          () => {
            activeSpeechSources.delete(this);
          },
          { once: true },
        );
      }

      return origStart.apply(this, [when, offset, duration]);
    };

    (window as ProbeWindow).__stageAudioProbe = {
      snapshot: () => ({
        events: events.slice(),
        readWords: structuredClone(readWords),
        bgmGainCurrent: readEffectiveGain(activeBgmSource),
        bgmGainBeforeSpeech,
        bgmMinGainDuringSpeech,
        bgmGainAfterSpeech,
        bgmDuckObserved,
      }),
      resetEvents: () => {
        events.length = 0;
      },
      eventCount: () => events.length,
    };
  });
}

/** 校验当前视口下所有可交互按钮尺寸 >= 44px、不超视口、无遮挡，文字不裁剪、页面无横向溢出 */
export async function checkResponsiveTargets(page: Page) {
  await settledFrames(page);
  const issues = await page.evaluate(() => {
    const errors: string[] = [];
    const labelOf = (el: Element | null | undefined) =>
      el?.getAttribute('data-piece') ?? el?.getAttribute('aria-label') ?? el?.textContent?.trim();

    if (document.documentElement.scrollWidth > innerWidth + 1) {
      errors.push(`horizontal overflow: ${document.documentElement.scrollWidth} > ${innerWidth}`);
    }

    for (const el of document.querySelectorAll<HTMLButtonElement>('button:enabled')) {
      const r = el.getBoundingClientRect();
      if (el.hidden || !r.width || !r.height) continue;
      if (
        ((innerWidth >= 960 && innerHeight >= 680) || el.hasAttribute('data-piece')) &&
        (r.width < 43.98 || r.height < 43.98)
      ) {
        errors.push(`${labelOf(el)} has a small tap area (${Math.round(r.width)}x${Math.round(r.height)})`);
      }
      if (r.x < -0.5 || r.y < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5) {
        errors.push(`${labelOf(el)} outside viewport`);
      }
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button');
      if (el !== hit) {
        errors.push(`${labelOf(el)} overlapped by ${labelOf(hit)}`);
      }
    }

    for (const text of document.querySelectorAll<HTMLElement>('h1,.line,.prompt')) {
      const r = text.getBoundingClientRect();
      if (
        text.scrollWidth > text.clientWidth + 1 ||
        r.left < -0.5 ||
        r.right > innerWidth + 0.5 ||
        r.bottom > innerHeight + 0.5 ||
        r.top < -0.5
      ) {
        errors.push(`${labelOf(text)} clipped`);
      }
    }

    return errors;
  });
  expect.soft(issues).toEqual([]);
}

/** 静态校验单本 3D 机关书的 manifest 结构、6 页独立性与 100% 纯英文约束 */
function assertManifestContract(manifest: BookManifest, spec: Level1BookTestSpec) {
  const expectedSpreads = spec.expectedSpreadCount ?? 6;
  expect(manifest.id).toBe(spec.slug);
  expect(manifest.title).toBe(spec.expectedTitle);
  expect(manifest.guide).toBeUndefined();
  expect(manifest.spreads).toHaveLength(expectedSpreads);
  expect(JSON.stringify(manifest)).not.toMatch(disallowedPrint);

  const spreadIds = new Set<string>();
  const spreadTitles = new Set<string>();
  const allMechanismIds = new Set<string>();
  const sentenceSet = new Set<string>();

  for (const [idx, spread] of manifest.spreads.entries()) {
    expect(spread.index).toBe(idx);
    expect(spreadIds.has(spread.id), `重复 spread.id: ${spread.id}`).toBe(false);
    spreadIds.add(spread.id);

    const normalizedTitle = spread.title.replace(/^\d+\.\s*/, '').trim();
    expect(spreadTitles.has(normalizedTitle), `重复页面标题: ${normalizedTitle}`).toBe(false);
    spreadTitles.add(normalizedTitle);

    const lineText = spread.sentences.map((s) => s.text.trim()).join(' ');
    expect(lineText.length).toBeGreaterThan(0);
    expect(sentenceSet.has(lineText), `重复页面故事正文: ${lineText}`).toBe(false);
    sentenceSet.add(lineText);

    expect(spread.mechanisms.length, `${spread.id} 至少需要 1 个立体机关`).toBeGreaterThan(0);
    expect(spread.interactiveTask, `${spread.id} 必须配置互动任务`).toBeDefined();

    for (const mech of spread.mechanisms) {
      expect(allMechanismIds.has(mech.id), `跨页重复机关 ID: ${mech.id}`).toBe(false);
      allMechanismIds.add(mech.id);
    }
  }
}

/**
 * 为单本幼儿启蒙 3D 机关书注册完整 8 维逐本 E2E + 回归验收测试。
 * Phase 2B 每个 `e2e/books/<slug>.spec.ts` 仅需调用本函数即可获得一致门禁。
 */
export function registerLevel1BookTests(spec: Level1BookTestSpec) {
  // Continuous trace screenshots skew software frame times. Keep the
  // explicit reference frames and the normal failure screenshots.
  test.use({ trace: 'off' });
  const expectedSpreads = spec.expectedSpreadCount ?? 6;

  test.describe(`Level-1 3D Pop-Up Book — ${spec.slug}`, () => {
    // 维度 1–4：纯英文零报错 + WebGL 渲染与 GPU 零泄漏 + 6 页独立场景翻页 + 每页互动前后状态与画布像素双校验
    test.describe('WebGL rendering, 6 unique scenes, interactions and GPU residency', () => {
      test.use({ reducedMotion: 'reduce', viewport: { width: 1080, height: 740 } });

      test(`@regression ${spec.slug}: pure English, WebGL artwork, 6-page interactions, pixel diff & zero GPU leak`, async ({
        page,
      }) => {
        test.setTimeout(240_000);
        const manifest = loadStageBookManifest(spec.slug);
        assertManifestContract(manifest, spec);

        // 拦截并记录：严禁加载旧的含中文书名封面 /books/<slug>/cover.webp
        const forbiddenCoverHits: string[] = [];
        page.on('request', (req) => {
          if (new URL(req.url()).pathname === `/books/${spec.slug}/cover.webp`) {
            forbiddenCoverHits.push(req.url());
          }
        });

        await loadStageBook(page, manifest, { quality: 'accelerated', mute: true });
        await expect(stage(page)).toHaveAttribute('data-press', 'worker');
        await assertPureEnglishUi(page, `${spec.slug} cover`);

        // 校验书架弹窗中正确高亮本书且弹窗无中文
        await page.getByRole('button', { name: 'Bookshelf' }).click();
        const shelf = page.getByTestId('bookshelf-selector');
        await expect(shelf).toBeVisible();
        await expect(shelf.locator(`[data-book="${spec.slug}"]`)).toHaveAttribute('aria-pressed', 'true');
        expect(await shelf.textContent()).not.toMatch(disallowedPrint);
        await page.getByRole('button', { name: 'Close bookshelf' }).click();
        await expect(shelf).not.toBeVisible();

        const coverStats = await measureWebgl(page, spec.renderBudget);
        await captureAndAssertCanvasArtwork(page, `${spec.slug} cover`);

        await enter(page, { slug: spec.slug, manifest });
        let earnedStars = 0;

        for (const [i, spread] of manifest.spreads.entries()) {
          const spreadExpect = spec.spreads?.[i];
          await test.step(`Spread ${i + 1}: ${spread.title}`, async () => {
            await current(page, spread.id);
            await assertPureEnglishUi(page, `${spec.slug} spread ${i + 1}`);

            // 核对标题、逐词英文文本、分页状态与全部角色/机关/热区锚点
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(
              spread.title.replace(/^\d+\.\s*/, ''),
            );
            expect(await page.locator('[data-word]').allTextContents()).toEqual(
              spread.sentences.flatMap((s) => s.words.map((w) => w.word)),
            );
            await expect(
              page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(i),
            ).toHaveAttribute('aria-current', 'page');
            if (i === 0) await expect(prev(page)).toBeDisabled();

            const pieces = await stage(page)
              .locator('[data-piece]')
              .evaluateAll((nodes) =>
                nodes.map((node) => ({
                  id: node.getAttribute('data-piece'),
                  label: node.getAttribute('aria-label'),
                  hotspot: node.getAttribute('data-hotspot'),
                })),
              );
            for (const { id } of [...spread.characters, ...spread.mechanisms]) {
              expect(pieces.map((p) => p.id), `${spread.id} 缺少锚点 ${id}`).toContain(id);
            }
            for (const { id } of spread.hotspots) {
              expect(pieces.map((p) => p.hotspot), `${spread.id} 缺少热区 ${id}`).toContain(id);
            }
            expect(pieces.every((p) => Boolean(p.label))).toBe(true);
            expect(await stage(page).locator('[data-piece]:visible').count()).toBeGreaterThan(0);

            // 初始机关状态归零校验
            for (const mech of spread.mechanisms) {
              await expect(part(page, mech.id)).toHaveAttribute('data-value', '0');
            }
            await expect(page.getByTestId('task-complete-badge')).toHaveCount(0);

            await measureWebgl(page, spec.renderBudget);
            const beforeCanvas = await captureAndAssertCanvasArtwork(
              page,
              `${spec.slug} page-${i + 1} before`,
            );

            // 完成本页互动任务（find-word 先验证误点提示）
            if (spread.interactiveTask?.kind === 'find-word') {
              const wrongWord = page.locator('[data-word]:not([data-match])').first();
              if ((await wrongWord.count()) > 0) {
                await wrongWord.click();
                await expect(page.getByTestId('task-complete-badge')).toHaveCount(0);
                await expect(page.locator('[data-hint]').first()).toBeVisible();
              }
            }
            await doTask(page, spread);
            earnedStars += 1;
            await expect(page.locator('.stars')).toHaveText(String(earnedStars));

            // 触发本页尚未动作的机关，验证全部可动部件均响应真实指针交互
            const targetMechIds = spreadExpect?.mechanismIds ?? spread.mechanisms.map((m) => m.id);
            for (const mechId of targetMechIds) {
              const mechSpec = spread.mechanisms.find((m) => m.id === mechId);
              if (!mechSpec) continue;
              const mechLocator = part(page, mechId);
              const val = Number((await mechLocator.getAttribute('data-value')) ?? '0');
              if (val < 0.05) {
                await triggerMechanismRealPointer(page, mechLocator, mechSpec.type);
              }
              expect(
                Number((await mechLocator.getAttribute('data-value')) ?? '0'),
                `${spread.id} 机关 ${mechId} 互动后应脱离初始值 0`,
              ).toBeGreaterThan(0.05);
            }

            await measureWebgl(page, spec.renderBudget);
            const afterCanvas = await captureAndAssertCanvasArtwork(
              page,
              `${spec.slug} page-${i + 1} after`,
            );
            const diffRatio = computePixelDiffRatio(beforeCanvas, afterCanvas);
            const minDiff = spreadExpect?.minPixelDiffRatio ?? 0.008;
            expect(
              diffRatio,
              `${spread.id} 互动前后 3D 画布像素变化率过低 (${diffRatio.toFixed(4)} <= ${minDiff})`,
            ).toBeGreaterThan(minDiff);

            if (i < manifest.spreads.length - 1) {
              await next(page).click();
            }
          });
        }

        // 验证回翻上一页保持完成状态，再回到末页并点击 Finish 归位封面
        await prev(page).click();
        const penultimate = manifest.spreads[expectedSpreads - 2]!;
        await current(page, penultimate.id);
        await expect(page.getByTestId('task-complete-badge')).toBeVisible();
        await next(page).click();
        await current(page, manifest.spreads[expectedSpreads - 1]!.id);

        await page.getByRole('button', { name: 'Finish book' }).click();
        await current(page, 'cover');

        // GPU 纹理与几何零泄漏校验
        const endStats = await measureWebgl(page, spec.renderBudget);
        expect(endStats.textures).toBeLessThanOrEqual(coverStats.textures + 2);
        expect(endStats.geometries).toBeLessThanOrEqual(coverStats.geometries + 2);
        expect(forbiddenCoverHits).toEqual([]);
      });
    });

    // 维度 5：动画帧流畅度、拖拽翻页过渡态与 settled 稳定性
    test(`@regression ${spec.slug}: smooth animation frame pacing, drag turn and settled convergence`, async ({
      page,
    }, info: TestInfo) => {
      test.setTimeout(180_000);
      const manifest = loadStageBookManifest(spec.slug);
      await page.setViewportSize({ width: 960, height: 660 });
      await loadStageBook(page, manifest, { mute: true });
      const software = (await page.locator('main').getAttribute('data-graphics')) === 'software';

      await page.evaluate(() => {
        const stageEl = document.querySelector<HTMLElement>('[data-scene]')!;
        const metrics = {
          frames: [] as number[],
          turns: [] as number[],
          residents: 0,
          artBytes: 0,
        };
        (window as ProbeWindow).__stageFrameMetrics = metrics;
        let last = 0;
        function sample(t: number) {
          if (last) {
            (stageEl.dataset.scene === 'turning' ? metrics.turns : metrics.frames).push(t - last);
          }
          last = t;
          metrics.artBytes = Math.max(metrics.artBytes, Number(stageEl.dataset.artBytes || 0));
          metrics.residents = Math.max(metrics.residents, Number(stageEl.dataset.resident || 0));
          requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });

      await enter(page, { slug: spec.slug, manifest });

      // 首页完成任务后执行一次真实指针拖拽翻页，验证 turning 过渡态正常落定下一页
      const first = manifest.spreads[0]!;
      await current(page, first.id);
      await doTask(page, first);
      await page.waitForTimeout(550);
      await page.mouse.move(925, 480);
      await page.mouse.down();
      await page.mouse.move(480, 480, { steps: 6 });
      await expect(stage(page)).toHaveAttribute('data-scene', 'turning');
      await page.mouse.up();
      await current(page, manifest.spreads[1]!.id);

      // 连续完成其余页面并验证每页动画收敛至 settled（有限值且无卡死）
      for (const spread of manifest.spreads.slice(1)) {
        await current(page, spread.id);
        await doTask(page, spread);
        await page.waitForTimeout(550);
        for (const mech of spread.mechanisms) {
          const val = Number((await part(page, mech.id).getAttribute('data-value')) ?? '0');
          expect(Number.isFinite(val), `${spread.id} 机关 ${mech.id} 数值非有限值`).toBe(true);
        }
        await next(page).click();
      }
      await current(page, 'cover');

      const report = await page.evaluate((): StageFrameReport => {
        const m = (window as ProbeWindow).__stageFrameMetrics!;
        const stat = (samples: number[]): StageFrameSeries => {
          const sorted = samples.slice().sort((a, b) => a - b);
          const totalMs = samples.reduce((acc, v) => acc + v, 0);
          return {
            count: sorted.length,
            p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
            fps: totalMs > 0 ? (1000 * samples.length) / totalMs : 0,
            long: samples.filter((v) => v > 100).length,
          };
        };
        return {
          pages: stat(m.frames),
          transitions: stat(m.turns),
          peakResident: m.residents,
          peakArtBytes: m.artBytes,
        };
      });

      await info.attach(`${spec.slug}-frame-stats`, {
        body: JSON.stringify(report, null, 2),
        contentType: 'application/json',
      });

      for (const series of [report.pages, report.transitions]) {
        expect(series.count).toBeGreaterThan(20);
        expect(series.p95).toBeLessThan(software ? 400 : 85);
        expect(series.fps).toBeGreaterThan(software ? 5 : 20);
        if (!software) {
          expect(series.long / series.count).toBeLessThan(0.04);
        }
      }
      expect(report.peakResident).toBeLessThanOrEqual(3);
      expect(report.peakArtBytes).toBeLessThan(250_000_000);
    });

    // 维度 6：GPT sound BGM/SFX + 英文朗读三轨音频、BGM ducking、卡拉 OK 高亮与静音抑制
    test.describe('GPT sound BGM/SFX and English narration audio graph', () => {
      test.use({ reducedMotion: 'reduce', viewport: { width: 1080, height: 740 } });

      test(`@regression ${spec.slug}: BGM loop, speech ducking, per-spread SFX, karaoke & mute`, async ({
        page,
      }) => {
        test.setTimeout(Math.max(120_000, expectedSpreads * 20_000));
        const manifest = loadStageBookManifest(spec.slug);
        await installStageAudioProbe(page);
        await loadStageBook(page, manifest, { mute: false });

        // 打开书本触发用户手势解锁 Web Audio 与 BGM
        await enter(page, { slug: spec.slug, manifest });

        const snap = () => page.evaluate(() => (window as ProbeWindow).__stageAudioProbe!.snapshot());

        // 1) 验证本书专属 GPT sound BGM 已启动、循环且非静音，并等待淡入达到稳态增益
        await expect
          .poll(async () => {
            const s = await snap();
            return s.events.some(
              (e) => e.bus === 'bgm' && e.loop && e.rms > 0.002 && e.url.includes(spec.slug),
            );
          }, { timeout: 10_000, message: `${spec.slug} 未检测到非静音循环 BGM` })
          .toBe(true);
        await expect
          .poll(async () => (await snap()).bgmGainCurrent ?? 0, {
            timeout: 5_000,
            message: `${spec.slug} BGM 未淡入到正常稳态音量`,
          })
          .toBeGreaterThan(0.12);

        // 2) 进入 auto-read 走完全书 6 页，校验英文朗读、BGM ducking 与逐词卡拉 OK 顺序高亮
        await mode(page, 'auto-read');
        for (const spread of manifest.spreads) {
          await current(page, spread.id);
          await expect(page.locator('[data-karaoke-active=true]')).toHaveCount(1);
          await expect(page.getByTestId('repeat-after-me-pill')).toBeVisible({ timeout: 15_000 });
          const currentSnap = await snap();
          const spokenWords = currentSnap.readWords[spread.id] ?? [];
          expect(spokenWords).toEqual(spread.sentences.flatMap((s) => s.words.map((w) => w.word)));
        }
        await expect(page.getByRole('button', { name: 'Read from the beginning' })).toBeVisible();

        const afterAutoRead = await snap();
        const speechEvents = afterAutoRead.events.filter((e) => e.bus === 'speech');
        expect(speechEvents.length, `${spec.slug} 应至少播放 6 页英文朗读`).toBeGreaterThanOrEqual(
          expectedSpreads,
        );
        expect(speechEvents.every((e) => e.rms > 0.002 && e.ctxState === 'running')).toBe(true);
        expect(afterAutoRead.bgmDuckObserved, `${spec.slug} 朗读期间应触发 BGM ducking`).toBe(true);

        // 3) 切回 point-and-read 遍历全部 6 页触发机关与翻页，验证每页 GPT sound SFX 非静音
        await mode(page, 'point-and-read');
        await page.getByRole('navigation', { name: 'Book spreads' }).getByRole('button').nth(0).click();
        await current(page, manifest.spreads[0]!.id);

        let bookSfxUrlSeen = false;
        for (const [i, spread] of manifest.spreads.entries()) {
          await current(page, spread.id);
          const beforeCount = (await snap()).events.filter((e) => e.bus === 'sfx').length;
          const targetMech = spread.mechanisms[0];
          if (targetMech) {
            await triggerMechanismRealPointer(page, part(page, targetMech.id), targetMech.type);
          } else {
            await touch(page, stage(page).locator('[data-piece]:visible').first());
          }
          await expect
            .poll(async () => (await snap()).events.filter((e) => e.bus === 'sfx').length, {
              timeout: 5_000,
              message: `${spread.id} 机关互动应触发 SFX`,
            })
            .toBeGreaterThan(beforeCount);

          const pageSfx = (await snap()).events.filter((e) => e.bus === 'sfx').slice(beforeCount);
          expect(pageSfx.every((e) => !e.loop && e.rms > 0.002 && e.ctxState === 'running')).toBe(true);
          if (pageSfx.some((e) => e.url.includes(spec.slug))) bookSfxUrlSeen = true;

          const expectedIds = spec.spreads?.[i]?.expectedSfxIds;
          if (expectedIds?.length) {
            for (const sfxId of expectedIds) {
              expect(
                pageSfx.some((e) => e.id === sfxId),
                `${spread.id} 期望命中专属音效 ${sfxId}，实际为 ${pageSfx.map((e) => e.id).join(', ')}`,
              ).toBe(true);
            }
          }

          if (i < manifest.spreads.length - 1) {
            await next(page).click();
          }
        }
        expect(bookSfxUrlSeen, `${spec.slug} 应命中本书专属 sfx.mp3 音频库`).toBe(true);

        // 4) 静音开关应彻底抑制后续朗读与 SFX 调度
        await page.getByTestId('mute-toggle-button').click();
        await expect(page.getByTestId('mute-toggle-button')).toHaveAttribute('aria-pressed', 'true');
        await page.waitForTimeout(200);
        const countBeforeMute = await page.evaluate(
          () => (window as ProbeWindow).__stageAudioProbe!.eventCount(),
        );
        await page.locator('[data-word]').first().click();
        await page.getByTestId('read-sentence-button').click();
        const lastMech = manifest.spreads.at(-1)!.mechanisms[0];
        if (lastMech) await touch(page, part(page, lastMech.id));
        await page.waitForTimeout(300);
        const countAfterMute = await page.evaluate(
          () => (window as ProbeWindow).__stageAudioProbe!.eventCount(),
        );
        expect(countAfterMute).toBe(countBeforeMute);
      });
    });

    // 维度 7：静态图片兜底模式（Static Fallback）与 WebGL 上下文丢失无缝恢复
    test.describe('Static picture fallback and WebGL context loss recovery', () => {
      test.use({ reducedMotion: 'reduce', viewport: { width: 780, height: 540 } });

      test(`@regression ${spec.slug}: static fallback renders dedicated stills and completes all 6 spreads`, async ({
        page,
      }) => {
        const manifest = loadStageBookManifest(spec.slug);
        await loadStageBook(page, manifest, { quality: 'static', mute: true });

        const surface = stage(page);
        await expect(surface.locator('canvas')).toHaveCount(0);
        const notice = page.getByRole('complementary', { name: 'Graphics settings' });
        await expect(notice).toContainText('picture mode');

        const img = surface.locator('img');
        const assertStill = async (contextLabel: string) => {
          await expect(img).toBeVisible();
          const src = (await img.getAttribute('src')) ?? '';
          expect(src, `${contextLabel} 不应加载含中文旧封面`).not.toContain(`/books/${spec.slug}/cover.webp`);
          if (!spec.allowSharedFallbackStill) {
            expect(src, `${contextLabel} 应使用本书专属 stills 路径`).toContain(`/stills/${spec.slug}/`);
          }
          await expect
            .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), {
              message: `${contextLabel} 静态图解码宽度应 > 300`,
            })
            .toBeGreaterThan(300);
          return src;
        };

        await assertStill(`${spec.slug} static cover`);
        await assertPureEnglishUi(page, `${spec.slug} static cover`);

        await page.getByTestId('open-book-button').click();
        for (const [i, spread] of manifest.spreads.entries()) {
          await expect(surface).toHaveAttribute('data-scene', spread.id);
          await assertPureEnglishUi(page, `${spec.slug} static page ${i + 1}`);
          const beforeSrc = await assertStill(`${spec.slug} static page-${i + 1} before`);

          const task = spread.interactiveTask!;
          if (task.kind === 'find-word') {
            await doTask(page, spread);
          } else {
            await surface.getByRole('button', { name: task.promptText }).click();
            await expect(page.getByTestId('task-complete-badge')).toHaveText(task.successMessage);
          }
          await expect(page.locator('.stars')).toHaveText(String(i + 1));

          const afterSrc = await assertStill(`${spec.slug} static page-${i + 1} after`);
          if (task.kind !== 'find-word' && beforeSrc.includes('-start.webp')) {
            expect(afterSrc).not.toBe(beforeSrc);
          }
          await next(page).click();
        }
        await expect(surface).toHaveAttribute('data-scene', 'cover');
        await assertStill(`${spec.slug} static return cover`);
      });

      test(`@regression ${spec.slug}: WebGL context loss falls back cleanly and preserves progress`, async ({
        page,
      }) => {
        const manifest = loadStageBookManifest(spec.slug);
        await loadStageBook(page, manifest, { quality: 'accelerated', mute: true });
        await enter(page, { slug: spec.slug, manifest });
        await doTask(page, manifest.spreads[0]!);
        await expect(page.locator('.stars')).toHaveText('1');

        await stage(page)
          .locator('canvas')
          .evaluate((canvas) => {
            const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
            gl?.getExtension('WEBGL_lose_context')?.loseContext();
          });

        await expect(stage(page)).toHaveAttribute('data-renderer', 'static');
        await expect(stage(page)).toHaveAttribute('data-scene', manifest.spreads[0]!.id);
        await expect(page.locator('.stars')).toHaveText('1');
        await expect(page.getByTestId('mute-toggle-button')).toHaveAttribute('aria-pressed', 'true');
        await next(page).click();
        await expect(stage(page)).toHaveAttribute('data-scene', manifest.spreads[1]!.id);
      });
    });

    // 维度 8：桌面 1180×820 与手机触屏 390×844 响应式布局和触控目标检查
    for (const [label, viewport, isMobile] of [
      ['desktop 1180×820', { width: 1180, height: 820 }, false],
      ['mobile 390×844', { width: 390, height: 844 }, true],
    ] as const) {
      test.describe(`Responsive layout — ${label}`, () => {
        test.use({ reducedMotion: 'reduce', hasTouch: true, isMobile, viewport });

        test(`@regression ${spec.slug}: accessible tap targets & no clipping on ${label}`, async ({
          page,
        }) => {
          const manifest = loadStageBookManifest(spec.slug);
          await loadStageBook(page, manifest, { mute: true });
          await checkResponsiveTargets(page);
          await enter(page, { slug: spec.slug, manifest });

          for (const spread of manifest.spreads) {
            await test.step(spread.title, async () => {
              await current(page, spread.id);
              await checkResponsiveTargets(page);
              await doTask(page, spread);
              await checkResponsiveTargets(page);
              await next(page).click();
            });
          }
          await current(page, 'cover');
        });
      });
    }
  });
}
