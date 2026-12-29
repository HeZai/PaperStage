/** Exercise real catalog links, title jackets, search and reading-position restoration in the built app. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { READING_LEVELS, TOPICS } from '@paperstage/schema';
import { catalogEntry, editions, root } from '../packages/pipeline/src/library.ts';

const web = join(root, 'apps/web');
const index = JSON.parse(readFileSync(join(web, 'dist/books/index.json'), 'utf8'));
const books = index.books.filter((b) => b.summary).sort((a, b) => a.rank - b.rank);
const stage = JSON.parse(readFileSync(join(web, 'dist/stage/stage-books/index.json'), 'utf8')).books;
assert.equal(stage.length, 10);
assert.deepEqual(books, editions().map(catalogEntry));
assert.doesNotMatch(JSON.stringify(index), /\p{Script=Han}|pinyin/iu);
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage'] });
const results = [];
let server;

async function checkJackets(page, viewport) {
  await page.locator('.books-grid').waitFor();
  const cards = await page.locator('.volume').evaluateAll((volumes) => volumes.map((card) => ({
    slug: card.dataset.slug,
    title: card.querySelector('.jacket-title').textContent,
    src: card.querySelector('.jacket img').getAttribute('src'),
    action: card.querySelector('.volume-open').getAttribute('aria-label'),
  })));
  assert.deepEqual(cards, books.map(({ slug, title, coverSrc }) => ({ slug, title, src: coverSrc, action: 'Read ' + title })));
  assert.equal(await page.locator('.stage-link').getAttribute('href'), '/stage/');
  const links = await page.locator('.stage-showcase a').evaluateAll((els) => els.map((el) =>
    ({ title: el.textContent.trim(), href: el.getAttribute('href') })));
  assert.deepEqual(links, stage.map(({ title, slug }) => ({ title, href: '/stage/?book=' + slug })));
  assert.doesNotMatch(await page.locator('.library').innerHTML(), /\p{Script=Han}|pinyin/iu);
  const widths = viewport.width < 600 ? [320, 360, 390, 414, 490, 600] : [601, 768, 801, 930, 931, 1041, 1161, 1280, 1440];
  const layoutErrors = [];
  for (const width of widths) {
    const height = width < 360 ? 568 : width < 768 ? 844 : 1024;
    await page.setViewportSize({ width, height });
    const errors = await page.evaluate(async () => {
      await document.fonts.ready;
      const bad = [];
      if (document.documentElement.scrollWidth > innerWidth) bad.push('document overflow');
      const header = ['.brand', '.shelf-header nav', '.shelf-search'].map((sel) => document.querySelector(sel).getBoundingClientRect());
      for (const [i, a] of header.entries()) {
        for (const b of header.slice(i + 1)) {
          if (Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)) {
            bad.push('overlapping header controls');
          }
        }
      }
      // A display font's ink can extend past its line box. Test against the banner that actually clips it.
      const feature = document.querySelector('.feature').getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('.feature h1'));
      const title = range.getBoundingClientRect();
      if (title.left < feature.left || title.top < feature.top || title.right > feature.right ||
          title.bottom > document.querySelector('#feature-open').getBoundingClientRect().top) bad.push('clipped banner title');
      for (const el of document.querySelectorAll('.jacket-title, .volume-meta, .stage-link, .stage-pill, .shelf-tools, .topic-strip button')) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
          bad.push('clipped ' + el.tagName + '.' + el.className + ' ' + el.textContent);
        }
      }
      for (const button of document.querySelectorAll('.volume-favorite, .topic-strip button, .layout-switch button, .select-shell, #feature-open, .stage-link, .stage-pill')) {
        const box = button.getBoundingClientRect();
        if (box.width < 43.5 || box.height < 43.5 || box.left < 0 || box.right > innerWidth + .5) bad.push(button.outerHTML.slice(0, 70));
      }
      const storyLink = document.querySelector('.stage-link').getBoundingClientRect();
      const heading = document.querySelector('.shelf-heading h2').getBoundingClientRect();
      if (storyLink.top >= heading.bottom) bad.push('wrapped bonus link');
      for (const card of document.querySelectorAll('.volume')) {
        const text = card.querySelector('.volume-meta').getBoundingClientRect();
        const heart = card.querySelector('.volume-favorite').getBoundingClientRect();
        if (text.right > heart.left + 1) bad.push('favorite covers metadata for ' + card.dataset.slug);
      }
      return bad;
    });
    if (errors.length) layoutErrors.push({ width, errors });
    if (process.env.SHELF_SCREENSHOTS) {
      await page.locator('.feature-art').evaluate((img) => img.decode());
      await page.screenshot({ path: join(process.env.SHELF_SCREENSHOTS, 'shelf-' + width + '.png') });
    }
    if ([320, 390, 601, 801, 931, 1041, 1161, 1280].includes(width)) {
      await page.locator('.volume-open').nth(16).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      const jump = page.getByRole('button', { name: 'Back to top' });
      await jump.waitFor();
      if (process.env.SHELF_SCREENSHOTS && (width === 320 || width === 1280)) {
        await page.screenshot({ path: join(process.env.SHELF_SCREENSHOTS, 'jackets-' + width + '.png') });
      }
      const covered = await page.evaluate(() => {
        const controls = document.querySelectorAll('.brand, nav > a, nav > button, .shelf-search input, .volume-favorite');
        const header = document.querySelector('.shelf-header').getBoundingClientRect();
        return [...controls].filter((el) => {
          const r = el.getBoundingClientRect();
          if (el.matches('.volume-favorite') && (r.top < header.bottom || r.bottom > innerHeight)) return false;
          return r.right > innerWidth || !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }).map((el) => el.className || el.textContent);
      });
      if (covered.length) layoutErrors.push({ width, covered });
      await jump.click();
      await jump.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => scrollY), 0);
    }
  }
  assert.deepEqual(layoutErrors, [], 'Shelf layout regression');
  if (process.env.SHELF_SCREENSHOTS) {
    await page.locator('.stage-showcase').screenshot({ path: join(process.env.SHELF_SCREENSHOTS, 'stage-' + widths.at(-1) + '.png') });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.setViewportSize(viewport);
  for (const [i, slug] of ['fox-above-the-clouds', 'bear-borrows-the-moon', 'leaf-boat-ahoy'].entries()) {
    await page.locator('.feature-dots button').nth(i).click();
    await page.locator('.feature-' + slug + ' .feature-art').evaluate((img) => img.decode());
    const feature = page.locator('.feature');
    assert.equal(await feature.locator('h1').textContent(), books.find((b) => b.slug === slug).title);
    assert.ok(await feature.evaluate((el) => {
      const action = el.querySelector('#feature-open').getBoundingClientRect();
      return [...el.querySelectorAll('.feature-dots button')].every((button) => {
        const dot = button.getBoundingClientRect();
        return action.right <= dot.left || action.bottom <= dot.top;
      });
    }), 'Featured story controls overlap on ' + slug);
    if (process.env.SHELF_SCREENSHOTS) {
      await feature.screenshot({ path: join(process.env.SHELF_SCREENSHOTS, slug + '-' + viewport.width + '.png') });
    }
  }
  return widths;
}

async function checkFilters(page, viewport) {
  const search = page.getByRole('searchbox', { name: 'Search books' });
  const age = page.getByLabel('Filter by age');
  const sort = page.getByLabel('Sort books');
  const topics = page.locator('.topic-strip button');
  const ids = () => page.locator('.volume').evaluateAll((cards) => cards.map((card) => card.dataset.slug));
  const verify = async (matches) => {
    assert.deepEqual(await ids(), matches.map((b) => b.slug));
    assert.equal(await page.locator('.result-count').textContent(), matches.length + (matches.length === 1 ? ' book' : ' books'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width, 'Horizontal overflow');
  };
  const jacketWidths = await checkJackets(page, viewport);
  console.log('Checked 50 jackets at', jacketWidths.join(', '), 'px');
  await verify(books);
  const links = [];
  for (const [idx] of READING_LEVELS.entries()) {
    const level = idx + 1;
    await age.selectOption(String(level));
    for (const topic of TOPICS) {
      await topics.filter({ hasText: topic }).click();
      const matches = books.filter((b) => b.summary.level === level && b.summary.topic === topic);
      assert.ok(matches.length >= 1, 'No book for ' + level + ' ' + topic);
      await verify(matches);
      const query = new URLSearchParams(new URL(page.url()).hash.split('?')[1]);
      assert.equal(query.get('topic'), topic);
      assert.equal(query.get('level'), String(level));
      // Reload the actual saved link including its fragment.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.books-grid').waitFor();
      await verify(matches);
      assert.equal(await age.inputValue(), String(level));
      assert.equal(await topics.filter({ hasText: topic }).getAttribute('aria-pressed'), 'true');
      links.push({ level, topic, slugs: await ids() });
    }
  }
  assert.equal(new Set(links.flatMap((entry) => entry.slugs)).size, 50);
  console.log('Checked', links.length, 'saved filter links at', viewport.width, 'px');
  await search.fill('nonexistent-title-98765');
  await page.locator('.shelf-empty').waitFor();
  assert.equal(await page.locator('a[href^="/stage/"]').count(), 0, 'Stage links in search results');
  await verify([]);
  await page.locator('.shelf-empty button').click();
  await verify(books);
  assert.equal(await age.inputValue(), '0');
  assert.equal(await search.inputValue(), '');
  await page.keyboard.press('/');
  assert.equal(await search.evaluate((input) => input === document.activeElement), true);
  let searches = 0;
  for (const b of books) {
    const { keywords, topic } = b.summary;
    for (const term of [b.title, b.title.toUpperCase(), keywords.join(' '), 'age ' + b.targetAge.min + ' ' + topic + ' ' + b.title]) {
      await search.fill(term);
      assert.ok((await ids()).includes(b.slug), 'Could not find ' + b.slug + ' via ' + term);
      searches++;
    }
  }
  const group = (level) => books.filter((b) => b.summary.level === level);
  for (let i = 1; i <= 6; i++) {
    await search.fill('Grade ' + i);
    await verify(group(Math.ceil(i / 2) + 2));
  }
  let extraSearches = 0;
  const verifyQuery = async (query, expected) => {
    await search.fill(query);
    await verify(expected);
    extraSearches++;
  };
  for (const b of books) await verifyQuery(b.title.replace(/[^a-z0-9 ]/gi, ''), [b]);
  for (const topic of TOPICS) await verifyQuery(topic, books.filter((b) => b.summary.topic === topic));
  for (const [i, { min, max, label }] of READING_LEVELS.entries()) {
    await verifyQuery('Ages ' + min + '–' + max, group(i + 1));
    await verifyQuery(label, group(i + 1));
  }
  for (const [slug, query] of [
    ['bear-borrows-the-moon', '2–3 Friendship bowl'],
    ['grandmas-long-scarf', 'grandmas scarf'],
    ['fox-above-the-clouds', 'FOX CLOUDS'],
    ['blue-paint-splash', 'blue paint'],
  ]) await verifyQuery(query, books.filter((b) => b.slug === slug));
  for (const [query, levels] of [
    ['grades 1-2', [3]], ['grade 3 to 4', [4]], ['10-11', [5]], ['Grades 2 – 3', [3, 4]],
    ['Age 3 - 4', [1, 2]], ['５～８', [2, 3, 4]], ['ages 9 to 11', [4, 5]],
    ['13–15', []], ['6-4', []], ['Grades 1-4 age 8', [4]],
    ['  2 - 6  ', [1, 2, 3]], ['Ｇｒａｄｅ 5', [5]], ['Ages ２～３', [1]],
    ['GRADES 4 TO 6', [4, 5]], ['Age 5 Age 6', []], ['Grade 1 age 7', [3]],
  ]) await verifyQuery(query, books.filter((b) => levels.includes(b.summary.level)));
  await search.press('Escape');
  await verify(books);
  await page.getByLabel('List view').click();
  await page.locator('.books-list').waitFor();
  assert.deepEqual(await page.locator('.volume-blurb').allTextContents(), books.map((b) => b.summary.blurb));
  await sort.selectOption('title');
  await verify(books.toSorted((a, b) => a.title.localeCompare(b.title, 'en')));
  await sort.selectOption('youngest');
  await verify(books.toSorted((a, b) => a.summary.level - b.summary.level));
  await sort.selectOption('oldest');
  await verify(books.toSorted((a, b) => b.summary.level - a.summary.level));
  await sort.selectOption('shortest');
  await verify(books.toSorted((a, b) => a.spreadCount - b.spreadCount));
  // A reader returning to the shelf must see the same query, view and sort order.
  await search.fill('age 3 bear');
  const expected = await ids();
  assert.ok(expected.includes('bear-borrows-the-moon'));
  const url = page.url();
  await page.locator('#book-bear-borrows-the-moon').click();
  await page.locator('.spread').waitFor();
  await page.locator('.reader-back').click();
  await page.locator('.books-list').waitFor();
  assert.equal(page.url(), url);
  assert.deepEqual(await ids(), expected);
  assert.equal(await search.inputValue(), 'age 3 bear');
  assert.equal(await sort.inputValue(), 'shortest');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'book-bear-borrows-the-moon');
  return { viewport, jacketWidths, stageLinks: stage.length + 1, links, searches, extraSearches, titleOrder: true, grades: 6, reset: true, restore: true };
}

try {
  server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port: 4176, strictPort: true } });
  for (const viewport of [{ width: 1024, height: 768 }, { width: 360, height: 740 }]) {
    // Reload each saved filter against the built site. The offline suite covers the separate service worker path.
    const page = await browser.newPage({ viewport, locale: 'en-US', hasTouch: true, isMobile: true,
      reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (req) => {
      if (new URL(req.url()).pathname.startsWith('/stage/')) errors.push('Unexpected stage preload ' + req.url());
    });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) });
    try {
      await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
      const row = await checkFilters(page, viewport);
      assert.deepEqual(errors, []);
      results.push(row);
      console.log('PASS', viewport, row.links.length, 'filter links,', row.searches, 'searches,',
        row.extraSearches, 'additional searches, title order and 6 grades');
    } finally {
      await page.close();
    }
  }
  mkdirSync(join(root, 'dist'), { recursive: true });
  writeFileSync(join(root, 'dist/shelf-checks.json'), JSON.stringify({
    browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(), results,
  }, null, 2) + '\n');
} finally {
  await browser.close();
  await server?.close();
}
