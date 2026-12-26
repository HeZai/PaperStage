/** Cross-check the visible shelf, its shared links and the full set of search keys against the published catalog. */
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
assert.deepEqual(books, editions().map(catalogEntry));
const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage'] });
const results = [];
let server;

async function checkFilters(page, viewport) {
  const search = page.locator('.shelf-search input');
  const age = page.getByLabel('按年龄筛选');
  const topics = page.locator('.topic-strip button');
  const ids = () => page.locator('.volume').evaluateAll((cards) => cards.map((card) => card.dataset.slug));
  const dimensions = () => page.evaluate(() => document.documentElement.scrollWidth);
  const verify = async (matches) => {
    assert.deepEqual(await ids(), matches.map((b) => b.slug));
    assert.equal(await page.locator('.result-count').textContent(), matches.length + ' 本');
    assert.equal(await dimensions(), viewport.width, 'Horizontal overflow');
  };
  await page.locator('.books-grid').waitFor();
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
      const url = new URL(page.url());
      const query = new URLSearchParams(url.hash.split('?')[1]);
      assert.equal(query.get('topic'), topic);
      assert.equal(query.get('level'), String(level));
      // Reload a saved link, including its fragment. No application state is patched.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.books-grid').waitFor();
      await verify(matches);
      assert.equal(await age.inputValue(), String(level));
      assert.equal(await topics.filter({ hasText: topic }).getAttribute('aria-pressed'), 'true');
      links.push({ level, topic, slugs: await ids() });
    }
  }
  assert.equal(new Set(links.flatMap((entry) => entry.slugs)).size, 50);
  await search.fill('查不到的绘本');
  await page.locator('.shelf-empty').waitFor();
  await verify([]);
  await page.locator('.shelf-empty button').click();
  await verify(books);
  assert.equal(await age.inputValue(), '0');
  assert.equal(await search.inputValue(), '');
  await page.keyboard.press('/');
  assert.equal(await search.evaluate((input) => input === document.activeElement), true);
  let searches = 0;
  for (const b of books) {
    const { titlePinyin, topic } = b.summary;
    for (const term of [b.title, b.subtitle.toUpperCase(), titlePinyin.replaceAll(' ', ''), b.targetAge.min + '岁 ' + topic + ' ' + b.title]) {
      await search.fill(term);
      assert.ok((await ids()).includes(b.slug), 'Could not find ' + b.slug + ' via ' + term);
      searches++;
    }
  }
  for (const [i, grade] of [...'一二三四五六'].entries()) {
    await search.fill('小学' + grade + '年级');
    await verify(books.filter((b) => b.summary.level === Math.floor(i / 2) + 3));
  }
  let extraSearches = 0;
  const verifyQuery = async (query, expected) => {
    await search.fill(query);
    await verify(expected);
    extraSearches++;
  };
  for (const b of books) {
    const initials = b.summary.titlePinyin.split(' ').map((syllable) => syllable[0]).join('');
    await verifyQuery(initials, [b]);
  }
  const group = (level) => books.filter((b) => b.summary.level === level);
  for (const [i, { min, max }] of READING_LEVELS.entries()) {
    await verifyQuery(min + '–' + max + ' 岁', group(i + 1));
  }
  for (const [level, queries] of [
    [1, ['2岁', '两岁', '2 岁', '2 岁 3岁', '2 - 3 岁', '2']],
    [2, ['学龄前']],
    [3, ['一年级', '小学一二年级', '小学低年级']],
    [4, ['小学中年级']],
    [5, ['小学高年级']],
  ]) {
    for (const query of queries) await verifyQuery(query, group(level));
  }
  for (const [slug, queries] of [
    ['bear-borrows-the-moon', ['XXJ', '２–３ 岁 XXJ 友情 bowl']],
    ['grandmas-long-scarf', ['cwj']],
    ['last-tomato', ['lǚxíng', 'lu:xing', 'lvxing']],
    ['star-mender', ['nu:hai']],
  ]) {
    const expected = books.filter((b) => b.slug === slug);
    assert.equal(expected.length, 1);
    for (const query of queries) await verifyQuery(query, expected);
  }
  await verifyQuery('5岁 xxj', []);
  for (const [query, levels] of [
    ['1-2年级', [3]], ['小学一至二年级', [3]], ['3-4年级', [4]], ['10-11岁', [5]],
    ['小学 2 至 3 年级', [3, 4]], ['小学二年级到小学五年级', [3, 4, 5]],
    ['3 岁 - 4 岁', [1, 2]], ['５～８岁', [2, 3, 4]], ['九至十一岁', [4, 5]],
    ['3岁至5年级', []], ['6-4岁', []], ['小学1-4年级 8岁', [4]],
  ]) await verifyQuery(query, books.filter((b) => levels.includes(b.summary.level)));
  await search.press('Escape');
  await verify(books);
  await page.getByLabel('列表视图').click();
  await page.locator('.books-list').waitFor();
  await page.getByLabel('绘本排序').selectOption('title');
  const spellings = books.map((b) => b.summary.titlePinyin).sort();
  await verify(books.toSorted((a, b) => spellings.indexOf(a.summary.titlePinyin) - spellings.indexOf(b.summary.titlePinyin)));
  await page.getByLabel('绘本排序').selectOption('shortest');
  await verify(books.toSorted((a, b) => a.spreadCount - b.spreadCount));
  // A reader returning to the shelf must see the same query, view and sort order.
  await search.fill('三岁 小熊');
  const expected = await ids();
  assert.ok(expected.includes('bear-borrows-the-moon'));
  const url = page.url();
  await page.locator('#book-bear-borrows-the-moon').click();
  await page.locator('.spread').waitFor();
  await page.locator('.reader-back').click();
  await page.locator('.books-list').waitFor();
  assert.equal(page.url(), url);
  assert.deepEqual(await ids(), expected);
  assert.equal(await search.inputValue(), '三岁 小熊');
  assert.equal(await page.getByLabel('绘本排序').inputValue(), 'shortest');
  return { viewport, links, searches, extraSearches, titleOrder: true, grades: 6, reset: true, restore: true };
}

try {
  server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port: 4176, strictPort: true } });
  for (const viewport of [{ width: 1024, height: 768 }, { width: 360, height: 740 }]) {
    const page = await browser.newPage({ viewport, locale: 'zh-CN', hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) });
    try {
      await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
      const row = await checkFilters(page, viewport);
      assert.deepEqual(errors, []);
      results.push(row);
      console.log('PASS', viewport, row.links.length, 'filter links,', row.searches, 'searches,',
        row.extraSearches, 'additional searches, pinyin order and 6 grades');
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
