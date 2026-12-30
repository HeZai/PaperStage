/** Run against a production build, or import checkSound for the standalone edition. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { observePlayer } from './book-checks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'apps/web');
const viewport = { width: 320, height: 640 };
const scores = {
  sky: ['cloud-bakery', 'A Letter from the Clouds'],
  harbor: ['whale-takes-a-breath', 'Sails and Letters'],
  garden: ['snail-shortcut', 'Morning on a Leaf'],
  moonlight: ['bear-borrows-the-moon', 'Moon in a Bowl'],
  workshop: ['grumpy-little-train', 'The Lane Workshop'],
};
const effects = ['open', 'page', 'back', 'heart', 'finish', 'success'];
const soundFiles = [...Object.keys(scores), ...effects].map((id) => id + '.mp3').sort();
const order = JSON.parse(readFileSync(join(root, 'content/order.json'), 'utf8'));

// Follow the actual graph (source -> fade -> volume -> speakers) and decoded
// buffers. Leave the native decoder, audio clock and all gain automation running.
function observeSoundGraph() {
  const decoded = new WeakSet();
  const targets = new WeakMap();
  const ended = new WeakSet();
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function () {
    const result = decode.apply(this, arguments);
    result.then((buffer) => decoded.add(buffer), () => {});
    return result;
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target) {
    const result = connect.apply(this, arguments);
    targets.set(this, target);
    if (this.soundscapeClip) this.addEventListener('ended', () => ended.add(this), { once: true });
    return result;
  };

  function samples(buffer, offset = 0, duration = buffer.duration) {
    if (!(buffer instanceof AudioBuffer) || !decoded.has(buffer)) throw Error('Unverified audio buffer');
    const from = Math.round(offset * buffer.sampleRate);
    const to = Math.round((offset + duration) * buffer.sampleRate);
    if (from < 0 || to <= from || to > buffer.length) throw Error('Invalid audio range');
    let sum = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const pcm = buffer.getChannelData(channel);
      for (let i = from; i < to; i++) sum += pcm[i] * pcm[i];
    }
    const rms = Math.sqrt(sum / ((to - from) * buffer.numberOfChannels));
    if (!Number.isFinite(rms) || rms < 0.002) throw Error('Corrupt or silent audio');
    return {
      durationMs: Math.round(duration * 1000), rms: +rms.toFixed(5),
      channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate,
    };
  }
  function output(source) {
    const bus = targets.get(targets.get(source));
    if (targets.get(bus) !== source.context.destination || source.context.state !== 'running') {
      throw Error('Disconnected sound: ' + source.soundscapeClip);
    }
    return bus.gain.value;
  }
  const loops = () => window.measure.sounds.filter(({ source }) => source.loop && !ended.has(source));
  window.soundProbe = {
    settled(id) {
      const active = loops();
      if (!id) return !active.length;
      return active.length === 1 && active[0].id === id && targets.get(active[0].source).gain.value > 0.98;
    },
    level: () => output(loops()[0].source),
    clip(id) {
      const { source } = window.measure.sounds.findLast((sound) => sound.id === id);
      const { buffer, loop, loopStart, loopEnd } = source;
      const bounds = loop ? {
        loopStartMs: Math.round(loopStart * 1000),
        loopEndMs: Math.round((loopEnd || buffer.duration) * 1000),
      } : {};
      return { ...samples(buffer), loop, ...bounds, gain: output(source) };
    },
    speech() {
      const { offset, duration, state } = window.measure.calls.at(-1);
      if (state !== 'running') throw Error('Speech scheduled on a suspended audio context');
      return samples(window.measure.buffer, offset, duration);
    },
  };
}

function visibleControl(el) {
  const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
  const hit = document.elementFromPoint(left + width / 2, top + height / 2);
  if (!el.contains(hit) || width < 43.99 || height < 43.99 || left < -0.5 || top < -0.5 ||
    right > innerWidth + 0.5 || bottom > innerHeight + 0.5 || el.scrollWidth > el.clientWidth + 1) {
    return { issue: 'Obscured or overflowing sound control: ' + JSON.stringify({
      control: el.className, left, top, right, bottom, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
      centerHit: hit?.className, whiteSpace: getComputedStyle(el).whiteSpace,
    }) };
  }
  return { x: Math.round(left), y: Math.round(top), width: Math.round(width), height: Math.round(height) };
}

async function checkRelease(page) {
  assert.equal(new Set(order).size, 50);
  assert.deepEqual(await page.locator('.volume').evaluateAll((els) => els.map((el) => el.dataset.slug)), order);
  assert.equal(await page.locator('a[href="#stage"]').count(), 0);
  // The UI filters unknown books. Check the unfiltered catalog and packaged files too.
  const embedded = await page.evaluate(() => {
    const index = document.getElementById('resource:/books/index.json');
    if (!index) return null;
    return {
      books: JSON.parse(index.textContent).books,
      files: [...document.querySelectorAll('script[id^="resource:/books/"]')].map((s) => s.id.slice('resource:/books/'.length)),
      demo: [...document.querySelectorAll('script:not([id])')].some((s) => s.textContent.includes('pips-honey-picnic')),
    };
  });
  const dir = join(web, 'dist/books');
  const books = embedded?.books ?? JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).books;
  const folders = embedded ? [...new Set(embedded.files.map((s) => s.split('/')[0]))] : readdirSync(dir);
  const folderFiles = (name) => embedded
    ? embedded.files.filter((s) => s.startsWith(name + '/')).map((s) => s.slice(name.length + 1)).sort()
    : readdirSync(join(dir, name)).sort();
  // Compare both release formats with the union of banks named in the voice
  // indexes. A stale numbered file is a release error even if its name is valid.
  const banks = new Set();
  for (const slug of order) {
    const voice = JSON.parse(readFileSync(join(root, 'content/narration', slug + '.json'), 'utf8'));
    for (const id of Object.keys(voice.banks ?? {})) {
      assert.match(id, /^\d{2}$/);
      banks.add(id + '.mp3');
    }
  }
  assert.deepEqual(folders.sort(), [...order, 'index.json', 'sounds', ...(banks.size ? ['words'] : [])].sort());
  assert.deepEqual(folderFiles('sounds'), soundFiles);
  if (banks.size) assert.deepEqual(folderFiles('words'), [...banks].sort());
  assert.deepEqual(books.map((b) => b.slug).sort(), order.toSorted());
  assert.ok(books.every((b) => b.summary && b.id === b.slug));
  const assets = join(web, 'dist/assets');
  const demo = embedded?.demo ?? readdirSync(assets).some((name) =>
    name.endsWith('.js') && readFileSync(join(assets, name)).includes('pips-honey-picnic'));
  assert.equal(demo, false, 'Development reader in release');
  return { books: books.length, embedded: !!embedded, demo };
}

async function checkDucking(page) {
  const before = await page.evaluate(() => window.soundProbe.level());
  const count = await page.evaluate(() => window.measure.calls.length);
  await page.locator('.english .line-audio').click();
  const during = await page.waitForFunction((level) => {
    const gain = window.soundProbe.level();
    return window.measure.playing.size && gain > 0 && gain < level / 3 && gain;
  }, before);
  const speech = await page.evaluate(() => window.soundProbe.speech());
  await page.waitForFunction((level) => !window.measure.playing.size &&
    Math.abs(window.soundProbe.level() - level) < 0.001, before);
  const after = await page.evaluate(() => window.soundProbe.level());
  assert.equal(await page.evaluate(() => window.measure.calls.length), count + 1);
  return { ...speech, before, during: await during.jsonValue(), after };
}

async function checkTimedTurn(page) {
  const slug = await page.locator('.reader').getAttribute('data-book');
  const manifest = '/books/' + slug + '/book.json';
  const first = await page.evaluate((path) => {
    const node = document.getElementById('resource:' + path);
    return node && JSON.parse(node.textContent).spreads[0];
  }, manifest) ?? JSON.parse(readFileSync(join(web, 'dist', manifest), 'utf8')).spreads[0];
  // A shared-reading page follows its declared reading time without speech.
  assert.equal(first.sentences[0].audioTrackId, undefined);
  const expectedMs = first.autoPlayTimeline.totalDurationMs;
  assert.ok(expectedMs >= 1000);
  const play = page.locator('.play-book');
  assert.equal(await play.textContent(), 'Auto turn');
  const checkPage = async () => {
    assert.equal(await page.locator('.line-audio').count(), 0);
    assert.equal(await page.locator('.reading-invite').count(), 1);
    await page.locator('.english p').waitFor();
  };
  await checkPage();
  const start = await page.evaluate(() => ({
    at: performance.now(), speech: window.measure.calls.length, sounds: window.measure.sounds.length,
  }));
  await play.click();
  assert.equal(await play.textContent(), 'Pause');
  await page.locator('.spread[data-page="2"]').waitFor({ timeout: 60_000 });
  const elapsedMs = await page.evaluate((at) => Math.round(performance.now() - at), start.at);
  await page.waitForFunction((n) => window.measure.sounds.length > n, start.sounds);
  await checkPage();
  await play.click();
  assert.equal(await play.textContent(), 'Resume');
  const result = await page.evaluate(({ speech, sounds }) => ({
    speechStarts: window.measure.calls.length - speech,
    effects: window.measure.sounds.slice(sounds).map((s) => s.id), speaking: window.measure.playing.size,
  }), start);
  assert.ok(elapsedMs >= expectedMs, 'Premature page turn in ' + slug);
  assert.deepEqual(result.effects, ['page']);
  assert.equal(result.speechStarts, 0);
  assert.equal(result.speaking, 0);
  return { slug, language: 'en', expectedMs, elapsedMs, ...result };
}

/** Pass a fresh Playwright page and a loader that navigates, then reloads with
 * the same local storage when called with true. Works with streamed offline HTML. */
export async function checkSound(page, loadPage) {
  await page.setViewportSize(viewport);
  await page.addInitScript(observePlayer);
  await page.addInitScript(observeSoundGraph);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 300)) });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 120)) });
  const shelf = page.locator('.books-grid');
  const music = page.getByRole('switch', { name: 'Background music' });
  const cues = page.getByRole('switch', { name: 'Sound effects' });
  const count = () => page.evaluate(() => window.measure.sounds.length);
  const proof = { viewport, scores: {}, effects: {}, controls: {} };

  async function inspect(control) {
    const box = await control.evaluate(visibleControl);
    if (box.issue && !errors.includes(box.issue)) errors.push(box.issue);
    return box;
  }
  async function settings(id, enabled, effectsOn) {
    const button = page.locator('.audio-settings');
    const trigger = await inspect(button);
    await button.click();
    const dialog = page.locator('.sound-dialog[open]');
    await dialog.waitFor();
    const panel = await inspect(dialog);
    await inspect(music);
    await inspect(cues);
    await inspect(dialog.locator('.close-sound'));
    assert.equal(await music.locator('small').textContent(), scores[id][1]);
    assert.equal(await music.getAttribute('aria-checked'), String(enabled));
    assert.equal(await cues.getAttribute('aria-checked'), String(effectsOn));
    return { trigger, panel };
  }
  async function closeSettings() {
    await page.locator('.close-sound').click();
    await page.locator('.sound-dialog').waitFor({ state: 'hidden' });
  }
  async function score(id) {
    await page.waitForFunction((id) => window.soundProbe.settled(id), id);
    if (!id || proof.scores[id]) return;
    const audio = await page.evaluate((id) => window.soundProbe.clip(id), id);
    assert.ok(audio.loop && audio.gain > 0, id + ' should play in a loop');
    assert.ok(audio.loopStartMs > 0 && audio.loopStartMs < audio.loopEndMs && audio.loopEndMs <= audio.durationMs, id);
    proof.scores[id] = { slug: scores[id][0], title: scores[id][1], ...audio };
  }
  async function clickFor(locator, id) {
    const since = await count();
    await locator.click();
    await page.waitForFunction(({ since, id }) => window.measure.sounds.slice(since).some((s) => s.id === id),
      { since, id });
    const audio = await page.evaluate((id) => window.soundProbe.clip(id), id);
    assert.ok(!audio.loop && audio.gain > 0, id + ' should play once');
    proof.effects[id] = audio;
  }
  async function openBook(id, audible = true) {
    const slug = scores[id][0];
    const book = page.locator('#book-' + slug);
    if (audible) await clickFor(book, 'open');
    else await book.click();
    await page.locator('.reader[data-book="' + slug + '"] .spread[data-page="1"]').waitFor();
    if (audible) {
      await score(id);
      await settings(id, true, true);
      await closeSettings();
    }
  }
  async function returnToShelf() {
    await page.locator('.reader-back').click();
    await shelf.waitFor();
    await score('sky');
  }

  await loadPage();
  await shelf.waitFor();
  proof.release = await checkRelease(page);
  proof.controls.shelf = await settings('sky', false, true);
  assert.equal(await count(), 0, 'Music must be opt-in');
  await music.click();
  await score('sky');
  await cues.click();
  await closeSettings();
  const musicOnly = await count();
  await openBook('sky', false);
  await score('sky');
  await settings('sky', true, false);
  await closeSettings();
  await returnToShelf();
  assert.equal(await count(), musicOnly, 'Disabled open effect or restarted shelf music');

  // Both preferences differ from their defaults. A production #stage link must
  // reopen the library, even if a development reader exists in the source tree.
  await page.evaluate(() => { location.hash = 'stage' });
  await loadPage(true);
  await shelf.waitFor();
  assert.equal(new URL(page.url()).hash, '#stage');
  assert.equal(await page.locator('.volume').count(), 50);
  proof.release.stageLinkOpensLibrary = true;
  await settings('sky', true, false);
  await score('sky');
  proof.persisted = { music: true, effects: false };
  await music.click();
  await score(null);
  await closeSettings();
  const muted = await count();
  await openBook('harbor', false);
  await page.locator('.reader-favorite').click();
  await page.locator('.pull-tab').click();
  await page.locator('.find-field[data-state=success]').waitFor();
  await page.locator('.next-page').click();
  await page.locator('.spread[data-page="2"]').waitFor();
  await page.locator('.previous-page').click();
  await page.locator('.spread[data-page="1"]').waitFor();
  // Exercise the other two cues while muted as well: completion and quiz success.
  for (let n = 1; n <= 6; n++) await page.locator('.next-page').click();
  await page.locator('.quiz-options button').filter({ hasText: 'To take a breath' }).click();
  await page.locator('.quiz-options .answer-right').waitFor();
  await page.locator('.quiz-restart').click();
  await page.locator('.spread[data-page="1"]').waitFor();
  proof.controls.reader = await settings('harbor', false, false);
  proof.mutedStarts = (await count()) - muted;
  assert.equal(proof.mutedStarts, 0);
  await clickFor(cues, 'heart');
  await score(null);
  await music.click();
  await score('harbor');
  await closeSettings();
  await returnToShelf();

  await openBook('garden');
  await returnToShelf();
  await openBook('moonlight');
  await clickFor(page.locator('.reader-favorite'), 'heart');
  await clickFor(page.locator('.next-page'), 'page');
  await clickFor(page.locator('.previous-page'), 'back');
  proof.narration = await checkDucking(page);
  // Opening the paper mechanism must stop the current narration without
  // muting background music or playing a second voice.
  await page.locator('.english .line-audio').click();
  await page.waitForFunction(() => window.measure.playing.size === 1);
  const narrationStarts = await page.evaluate(() => window.measure.calls.length);
  await clickFor(page.locator('.find-target'), 'success');
  await page.locator('.find-field[data-state=success]').waitFor();
  assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  assert.equal(await page.evaluate(() => window.measure.calls.length), narrationStarts);
  await score('moonlight');
  proof.discovery = { stoppedNarration: true, musicKeptPlaying: true };
  for (let n = 2; n <= 6; n++) {
    await page.locator('.next-page').click();
    await page.locator('.spread[data-page="' + n + '"]').waitFor();
  }
  await clickFor(page.locator('.next-page'), 'finish');
  await clickFor(page.locator('.quiz-options button').filter({ hasText: 'In a bowl of water' }), 'success');
  await page.locator('.quiz-options .answer-right').waitFor();
  await returnToShelf();

  await openBook('workshop');
  proof.sharedReading = await checkTimedTurn(page);
  const calls = await page.evaluate(() => window.measure.calls.length);
  await page.locator('button.read-word').first().click();
  await page.waitForFunction((n) => window.measure.calls.length === n + 1, calls);
  proof.sharedReading.word = await page.evaluate(() => window.soundProbe.speech());
  await returnToShelf();
  assert.deepEqual(Object.keys(proof.scores).sort(), Object.keys(scores).sort());
  assert.deepEqual(Object.keys(proof.effects).sort(), effects.toSorted());
  assert.deepEqual(errors, []);
  return proof;
}

async function main() {
  const port = Number(process.env.SOUND_PORT || 4178);
  const executablePath = process.env.CHROMIUM_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
  const browser = await chromium.launch({ executablePath, args: ['--disable-dev-shm-usage', '--disable-webgl', '--disable-gpu-compositing'] });
  let server;
  try {
    server = await preview({ root: web, configFile: false, preview: { host: '127.0.0.1', port, strictPort: true } });
    const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true, locale: 'zh-CN', reducedMotion: 'reduce' });
    page.setDefaultTimeout(20_000);
    const options = { waitUntil: 'domcontentloaded' };
    const proof = await checkSound(page, (reload) => reload ? page.reload(options) : page.goto(server.resolvedUrls.local[0], options));
    mkdirSync(join(root, 'dist'), { recursive: true });
    writeFileSync(join(root, 'dist/sound-checks.json'), JSON.stringify({
      browser: 'Chromium ' + browser.version(), verifiedAt: new Date().toISOString(), ...proof,
    }, null, 2) + '\n');
    console.log('PASS · 5 scores, 6 effects, sound preferences, narration ducking, discovery and shared reading');
  } finally {
    await browser.close();
    await server?.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
