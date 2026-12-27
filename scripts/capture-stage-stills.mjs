#!/usr/bin/env node
/**
 * 3D 机关书静态兜底图（Stills）批量截取与压缩工具。
 *
 * 用法：
 *   node scripts/capture-stage-stills.mjs --slug <slug> [--port <port>] [--dist] [--width 1080] [--height 736]
 *
 * 输出目录：`apps/web/public/stills/<slug>/`（与 StaticSpread.tsx 和 e2e/level1-helpers.ts 寻址契约 100% 一致）：
 *   - cover.webp
 *   - <spread.id>-start.webp（每页未触发初始态）
 *   - <spread.id>.webp（每页完成互动任务并展开机关后的终态）
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer as createViteServer } from 'vite';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const webRoot = join(repoRoot, 'apps/web');
const publicRoot = join(webRoot, 'public');

const { values } = parseArgs({
  options: {
    slug: { type: 'string' },
    port: { type: 'string', default: '0' },
    dist: { type: 'boolean', default: false },
    width: { type: 'string', default: '1080' },
    height: { type: 'string', default: '736' },
    quality: { type: 'string', default: '84' },
    'out-dir': { type: 'string' },
  },
});

const slug = values.slug?.trim();
if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('用法: node scripts/capture-stage-stills.mjs --slug <slug> [--port <port>] [--dist]');
  process.exit(1);
}

const requestedPort = Number(values.port ?? '0');
const outWidth = Math.max(480, Number(values.width ?? '1080'));
const outHeight = Math.max(320, Number(values.height ?? '736'));
const baseQuality = Math.max(50, Math.min(95, Number(values.quality ?? '84')));

/** 向操作系统申请一个当前空闲的 TCP 端口，供多 worker 并发截图且零端口冲突 */
async function allocateFreePort() {
  return new Promise((ok, fail) => {
    const srv = createNetServer();
    srv.once('error', fail);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => ok(port));
    });
  });
}

/** 按与 playwright.config.ts 一致的顺序探测本机 Chromium/Chrome 可执行文件 */
function resolveBrowserExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.CHROME_EXECUTABLE,
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  return undefined;
}

/** 读取目标书籍的 manifest（优先 /stage-books/<slug>/book.json，兼容 /books/<slug>/book.json） */
function loadTargetManifest(bookSlug) {
  const stagePath = join(publicRoot, 'stage-books', bookSlug, 'book.json');
  const legacyPath = join(publicRoot, 'books', bookSlug, 'book.json');
  const filePath = existsSync(stagePath) ? stagePath : existsSync(legacyPath) ? legacyPath : null;
  if (!filePath) {
    throw new Error(`找不到书籍 manifest：${stagePath}（也未找到 ${legacyPath}）`);
  }
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

/** 启动独立本地服务（默认 Vite dev 以支持多 worker 零冲突并发，传入 --dist 时托管 apps/web/dist） */
async function startLocalServer(port, useDist, viteCacheDir) {
  const listenPort = port > 0 ? port : await allocateFreePort();

  if (useDist) {
    const distDir = join(webRoot, 'dist');
    if (!existsSync(join(distDir, 'stage/index.html'))) {
      throw new Error('启用 --dist 需要先构建 apps/web/dist/stage/index.html');
    }
    const mime = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webp': 'image/webp',
      '.png': 'image/png',
      '.mp3': 'audio/mpeg',
      '.woff2': 'font/woff2',
      '.woff': 'font/woff',
      '.svg': 'image/svg+xml',
    };
    const server = createHttpServer((req, res) => {
      const pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);
      const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
      const target = resolve(distDir, '.' + rel);
      if (!target.startsWith(distDir) || !existsSync(target)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': mime[extname(target)] ?? 'application/octet-stream' });
      res.end(readFileSync(target));
    });
    await new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(listenPort, '127.0.0.1', () => ok());
    });
    return {
      url: `http://127.0.0.1:${listenPort}`,
      close: () => new Promise((ok) => server.close(() => ok())),
    };
  }

  // 使用 apps/web/vite.config.ts（root=apps/web）拉起 Vite dev，支持 /stage/ 与 /src/stage.tsx，并隔离 cacheDir 防多进程冲突
  const vite = await createViteServer({
    configFile: join(webRoot, 'vite.config.ts'),
    root: webRoot,
    publicDir: publicRoot,
    cacheDir: viteCacheDir,
    logLevel: 'silent',
    server: {
      host: '127.0.0.1',
      port: listenPort,
      strictPort: true,
      hmr: false,
      fs: { allow: [repoRoot] },
    },
  });
  await vite.listen();
  return {
    url: `http://127.0.0.1:${listenPort}`,
    close: () => vite.close(),
  };
}

/** 等待 3D 场景切换到指定 scene ID 并渲染稳定 */
async function waitForScene(page, sceneId) {
  const stageEl = page.getByTestId('book-stage');
  await page.waitForFunction(
    (expected) => {
      const el = document.querySelector('[data-testid="book-stage"]');
      if (!el) return false;
      return (
        el.getAttribute('data-scene') === expected &&
        !el.getAttribute('data-error') &&
        el.querySelector('[data-piece]') !== null
      );
    },
    sceneId,
    { timeout: 30_000 },
  );
  // 等待两帧 rAF 确保 WebGL 与投影位置彻底收敛
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const err = await stageEl.getAttribute('data-error');
  if (err) throw new Error(`场景 ${sceneId} 渲染出错（data-error=${err}）`);
}

/** 仅在截图瞬间隐藏 UI 浮层并将背景置透明，拍出与 Pip stills 一致的纯透明 3D 立体书画面 */
async function captureCleanStagePng(page, filePath) {
  await page.mouse.move(2, 2);
  await page.evaluate(() => {
    let style = document.getElementById('stills-capture-mask');
    if (!style) {
      style = document.createElement('style');
      style.id = 'stills-capture-mask';
      style.textContent = `
        html, body, #root, .reader {
          background: transparent !important;
          background-image: none !important;
        }
        .reader::before, .reader::after {
          display: none !important;
        }
        .top, .cover, .chapter, .reading, .side, .badge, .graphics-note, .press-status, .bookshelf {
          visibility: hidden !important;
        }
        .stage .piece, .stage .piece::before, .stage .piece::after {
          visibility: hidden !important;
          opacity: 0 !important;
        }
      `;
      document.head.appendChild(style);
    }
  });
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  await page.screenshot({ path: filePath, omitBackground: true, animations: 'disabled' });
  await page.evaluate(() => {
    document.getElementById('stills-capture-mask')?.remove();
  });
}

/** 对单个可交互定位件执行真实点击（若数值未变化则自动补一次拖拽，覆盖拉条与转盘） */
async function activatePiece(page, pieceLocator, kind) {
  const box = await pieceLocator.boundingBox();
  if (!box) return;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const readVal = () => pieceLocator.getAttribute('data-value').then((v) => (v == null ? null : Number(v)));
  const before = await readVal();

  await page.mouse.click(cx, cy);
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  const afterClick = await readVal();
  if (before === null || (afterClick !== null && Math.abs(afterClick - before) > 0.05)) return;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  if (kind === 'wheel') {
    for (let i = 1; i <= 8; i++) {
      const a = -Math.PI / 2 + (Math.PI * 0.75 * i) / 8;
      await page.mouse.move(cx + 42 * Math.cos(a), cy + 42 * Math.sin(a));
    }
  } else if (kind === 'pull-tab') {
    await page.mouse.move(cx + 60, cy - 55, { steps: 5 });
  } else {
    await page.mouse.move(cx + 48, cy - 36, { steps: 4 });
  }
  await page.mouse.up();
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

/** 完成当前页互动任务并展开全部未激活机关，使终态静态图展示完整立体效果 */
async function solveSpreadToFinalState(page, spread) {
  const stageEl = page.getByTestId('book-stage');

  // 1) 若为 find-word 任务，直接点击带有 data-match 的目标单词按钮
  const wordMatch = page.locator('[data-word][data-match]').first();
  if (await wordMatch.isVisible().catch(() => false)) {
    await wordMatch.click();
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    );
  } else {
    // 2) 优先点击 live DOM 上高亮的任务目标（.piece.marked），先提取稳定 data-piece ID 防止完成后 .marked 移除导致超时
    const marked = stageEl.locator('[data-piece].marked:visible').first();
    if (await marked.isVisible().catch(() => false)) {
      const pieceId = await marked.getAttribute('data-piece');
      const kind = (await marked.getAttribute('data-kind')) ?? '';
      const stable = pieceId ? stageEl.locator(`[data-piece="${pieceId}"]`).first() : marked;
      await activatePiece(page, stable, kind);
    } else if (spread.interactiveTask?.targetIds?.length) {
      const selector = spread.interactiveTask.targetIds
        .flatMap((id) => [`[data-piece="${id}"]:visible`, `[data-hotspot="${id}"]:visible`])
        .join(',');
      const target = stageEl.locator(selector).first();
      if (await target.isVisible().catch(() => false)) {
        const pieceId = await target.getAttribute('data-piece');
        const kind = (await target.getAttribute('data-kind')) ?? '';
        const stable = pieceId ? stageEl.locator(`[data-piece="${pieceId}"]`).first() : target;
        await activatePiece(page, stable, kind);
      }
    }
  }

  // 3) 检查 live DOM 上所有仍处于初始态（data-value < 0.15）的机关件，逐一触发至终态
  const mechIds = await stageEl
    .locator('[data-piece][data-value]:visible')
    .evaluateAll((els) =>
      els
        .map((el) => ({
          id: el.getAttribute('data-piece') ?? '',
          kind: el.getAttribute('data-kind') ?? '',
          val: Number(el.getAttribute('data-value') ?? '0'),
        }))
        .filter((item) => item.id && item.val < 0.15),
    );
  for (const item of mechIds) {
    const loc = stageEl.locator(`[data-piece="${item.id}"]:visible`).first();
    if (!(await loc.isVisible().catch(() => false))) continue;
    const currentVal = Number((await loc.getAttribute('data-value')) ?? '0');
    if (currentVal < 0.15) {
      await activatePiece(page, loc, item.kind);
    }
  }

  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
}

/** 调用 Python PIL（零第三方 numpy 依赖）统一缩放、自适应压缩为透明 WebP，并执行非黑屏与前后帧差异校验 */
function convertAndVerifyWithPython(tempDir, outDir, pairs, width, height, initialQuality) {
  mkdirSync(outDir, { recursive: true });
  const script = `
import json, math, os, sys
from PIL import Image, ImageChops

temp_dir, out_dir, width, height, base_q, pairs_json = sys.argv[1:7]
width, height, base_q = int(width), int(height), int(base_q)
pairs = json.loads(pairs_json)

def analyze_rgba(im):
    # 降采样到 270x184 快速统计主体占比与亮度方差，不依赖 numpy
    small = im.resize((270, 184), Image.Resampling.BILINEAR)
    raw = small.tobytes()
    total = 270 * 184
    opaque = 0
    luma_sum = 0.0
    luma_sq = 0.0
    for i in range(0, len(raw), 4):
        a = raw[i + 3]
        if a > 16:
            opaque += 1
            y = 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2]
            luma_sum += y
            luma_sq += y * y
    opaque_ratio = opaque / total
    if opaque == 0:
        return opaque_ratio, 0.0
    mean = luma_sum / opaque
    var = max(0.0, luma_sq / opaque - mean * mean)
    return opaque_ratio, math.sqrt(var)

def diff_ratio_rgba(path_a, path_b):
    a = Image.open(path_a).convert("RGBA").resize((270, 184), Image.Resampling.BILINEAR)
    b = Image.open(path_b).convert("RGBA").resize((270, 184), Image.Resampling.BILINEAR)
    diff = ImageChops.difference(a, b).tobytes()
    total = 270 * 184
    changed = 0
    for i in range(0, len(diff), 4):
        if max(diff[i], diff[i + 1], diff[i + 2], diff[i + 3]) > 16:
            changed += 1
    return changed / total

def encode_all(names, target_q):
    stats = {}
    for name in names:
        src = os.path.join(temp_dir, name + ".png")
        dst = os.path.join(out_dir, name + ".webp")
        tmp = dst + ".tmp"
        im = Image.open(src).convert("RGBA")
        if im.size != (width, height):
            im = im.resize((width, height), Image.Resampling.LANCZOS)
        # 逐张独立自适应质量，保证单张 <= 110 KB
        q = target_q
        while True:
            im.save(tmp, format="WEBP", quality=q, method=6)
            size = os.path.getsize(tmp)
            if size <= 110_000 or q <= 52:
                break
            q = max(52, q - 6)
        os.replace(tmp, dst)
        opaque_ratio, luma_std = analyze_rgba(im)
        if opaque_ratio < 0.08:
            raise RuntimeError(f"{name}.webp 非透明主体占比过低 ({opaque_ratio:.3f})，疑似空屏")
        if luma_std < 8.0:
            raise RuntimeError(f"{name}.webp 画面方差过低 ({luma_std:.2f})，疑似黑屏或纯色")
        stats[name] = {
            "file": name + ".webp",
            "width": width,
            "height": height,
            "bytes": size,
            "quality": q,
            "opaqueRatio": round(opaque_ratio, 4),
            "lumaStd": round(luma_std, 2),
        }
    return stats

all_names = [key for entry in pairs for key in entry["names"]]
# 13 张默认总预算 <= 1.2 MB（约 92 KB/张）
max_total_bytes = max(1_200_000, len(all_names) * 92_000) if len(all_names) > 13 else 1_200_000

q_try = base_q
while True:
    stats = encode_all(all_names, q_try)
    total_bytes = sum(s["bytes"] for s in stats.values())
    if total_bytes <= max_total_bytes or q_try <= 52:
        break
    q_try = max(52, q_try - 6)

diffs = {}
for entry in pairs:
    if len(entry["names"]) == 2:
        a_name, b_name = entry["names"]
        diffs[entry["spreadId"]] = round(
            diff_ratio_rgba(os.path.join(out_dir, a_name + ".webp"), os.path.join(out_dir, b_name + ".webp")),
            4,
        )

print(json.dumps({"totalBytes": total_bytes, "items": list(stats.values()), "diffs": diffs}, ensure_ascii=False))
`;

  const result = spawnSync(
    'python3',
    ['-c', script, tempDir, outDir, String(width), String(height), String(baseQuality), JSON.stringify(pairs)],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(`Python WebP 压缩与校验失败：\n${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout.trim());
}

async function main() {
  const manifest = loadTargetManifest(slug);
  const outDir = values['out-dir']
    ? resolve(repoRoot, values['out-dir'])
    : join(publicRoot, 'stills', slug);
  const tempDir = mkdtempSync(join(tmpdir(), `paperstage-stills-${slug}-`));
  const server = await startLocalServer(requestedPort, values.dist, join(tempDir, '.vite'));
  const executablePath = resolveBrowserExecutable();
  let browser;

  try {
    browser = await chromium.launch({
      executablePath,
      args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
    });
    const context = await browser.newContext({
      viewport: { width: outWidth, height: outHeight },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();

    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
    });

    // 开启高质量硬件模式标志（保留 MSAA 抗锯齿与 1024 软阴影，同时不弹出降级提示条）
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: function (kind, opts) {
          if (kind !== 'webgl2') return Reflect.apply(orig, this, [kind, opts]);
          const gl = Reflect.apply(orig, this, [
            kind,
            { ...opts, failIfMajorPerformanceCaveat: false },
          ]);
          if (gl) {
            const name = gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER;
            const read = gl.getParameter.bind(gl);
            gl.getParameter = (key) => (key === name ? 'PaperStage Still GPU' : read(key));
          }
          return gl;
        },
      });
    });

    const query = slug === 'pips-honey-picnic' ? '' : `?book=${encodeURIComponent(slug)}`;
    await page.goto(`${server.url}/stage/${query}`);
    await waitForScene(page, 'cover');

    // 先静音，避免在截静态图过程中触发多余音频请求
    const muteBtn = page.getByTestId('mute-toggle-button');
    if ((await muteBtn.getAttribute('aria-pressed')) !== 'true') {
      await muteBtn.click();
    }

    const pairs = [];
    // 1. 截取封面 3D 舞台
    await captureCleanStagePng(page, join(tempDir, 'cover.png'));
    pairs.push({ spreadId: 'cover', names: ['cover'] });

    // 2. 打开书本，逐页截取初始态 (<spread.id>-start.webp) 与互动终态 (<spread.id>.webp)
    await page.getByTestId('open-book-button').click();
    for (let i = 0; i < manifest.spreads.length; i++) {
      const spread = manifest.spreads[i];
      await waitForScene(page, spread.id);

      const startName = `${spread.id}-start`;
      await captureCleanStagePng(page, join(tempDir, `${startName}.png`));

      await solveSpreadToFinalState(page, spread);
      const finalName = spread.id;
      await captureCleanStagePng(page, join(tempDir, `${finalName}.png`));
      pairs.push({ spreadId: spread.id, names: [startName, finalName] });

      if (i < manifest.spreads.length - 1) {
        await page.getByTestId('next-spread-button').click();
      }
    }

    if (errors.length) {
      throw new Error(`截图期间检测到页面错误：\n${errors.join('\n')}`);
    }

    const summary = convertAndVerifyWithPython(tempDir, outDir, pairs, outWidth, outHeight, baseQuality);
    console.log(`\n[capture-stage-stills] 完成 ${slug}（共 ${summary.items.length} 张，总计 ${(summary.totalBytes / 1024).toFixed(1)} KB）-> ${outDir}`);
    for (const item of summary.items) {
      console.log(
        `  - ${item.file.padEnd(32)} ${item.width}x${item.height}  ${String((item.bytes / 1024).toFixed(1)).padStart(6)} KB  q=${item.quality}  opaque=${(item.opaqueRatio * 100).toFixed(1)}%  std=${item.lumaStd}`,
      );
    }
    console.log('  每页互动前后像素差异率:', summary.diffs);
  } finally {
    await browser?.close();
    await server.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('[capture-stage-stills] 失败:', error);
  process.exit(1);
});
