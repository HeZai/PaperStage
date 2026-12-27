import assert from 'node:assert/strict';
import { exercisePicture } from './picture-checks.mjs';

/** Observe the real Web Audio source without replacing the player's clock, fetch or decoder. */
export function observePlayer() {
  const start = AudioBufferSourceNode.prototype.start;
  const stop = AudioBufferSourceNode.prototype.stop;
  const playing = new Set();
  // Embedded and service-worker responses can have an empty URL. Hash the
  // actual encoded bytes before decodeAudioData detaches the ArrayBuffer.
  // Keep only a weak association with each buffer and its playback events.
  const hashes = new WeakMap();
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (data) {
    const digest = crypto.subtle.digest('SHA-256', data).then((bytes) =>
      Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join(''));
    const result = decode.apply(this, arguments);
    result.then((audio) => hashes.set(audio, digest), () => {});
    return result;
  };
  window.measure = {
    calls: [], playing, sounds: [], bankEnergy: new Map(),
    async assertSource(record, src, expected) {
      const actual = await hashes.get(record);
      if (!actual || actual !== expected) throw Error('Unexpected decoded audio for ' + src + ' (SHA-256 ' + actual + ')');
    },
  };
  AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
    const result = start.apply(this, arguments);
    if (this.soundscapeClip) {
      window.measure.sounds.push({ id: this.soundscapeClip, source: this, when });
    } else if (this.buffer?.length > 1) {
      playing.add(this);
      this.addEventListener('ended', () => playing.delete(this), { once: true });
      window.measure.buffer = this.buffer;
      const call = { offset, duration, when, state: this.context.state };
      hashes.set(call, hashes.get(this.buffer));
      window.measure.calls.push(call);
    }
    return result;
  };
  AudioBufferSourceNode.prototype.stop = function () {
    const result = stop.apply(this, arguments);
    playing.delete(this);
    return result;
  };
}

async function checkAudio({ clips, durationMs, banks = {} }) {
  const measure = window.measure;
  const main = '/books/' + document.querySelector('.reader').dataset.book + '/voice.mp3';
  const embedded = !!document.getElementById('resource:/books/index.json');
  const decoder = new OfflineAudioContext(1, 1, 24000);
  async function energyFor(src) {
    let bytes;
    if (embedded) {
      const tag = document.getElementById('resource:' + src);
      if (!tag?.textContent) throw Error('Missing embedded audio ' + src);
      const raw = atob(tag.textContent);
      const data = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
      bytes = data.buffer;
    } else {
      const response = await fetch(src);
      if (!response.ok) throw Error('Cannot fetch audio ' + src);
      bytes = await response.arrayBuffer();
    }
    const audio = await decoder.decodeAudioData(bytes);
    await measure.assertSource(audio, src, measure.audioHashes[src]);
    // All clip boundaries are integer milliseconds. Save a cumulative energy
    // value per millisecond so later titles never need the bank's PCM buffer.
    const samples = audio.getChannelData(0);
    const perMs = audio.sampleRate / 1000;
    const sums = new Float64Array(Math.floor(samples.length / perMs) + 1);
    for (let ms = 1, i = 0; ms < sums.length; ms++) {
      let sum = sums[ms - 1];
      for (; i < ms * perMs; i++) sum += samples[i] * samples[i];
      sums[ms] = sum;
    }
    return { sums, perMs, lengthMs: audio.duration * 1000 };
  }
  const groups = new Map([['', []], ...Object.keys(banks).map((id) => [id, []])]);
  for (const [name, [from, ms, bank = '']] of Object.entries(clips)) {
    if (!groups.has(bank)) throw Error('Unknown audio bank for ' + name);
    groups.get(bank).push({ name, from, ms });
  }
  let minRms = 1;
  let clipsVerified = 0;
  for (const [bank, entries] of groups) {
    const src = bank ? '/books/words/' + bank + '.mp3' : main;
    if (!entries.length) throw Error('Unused audio file ' + src);
    const key = src + ':' + measure.audioHashes[src];
    const energy = measure.bankEnergy.get(key) ?? await energyFor(src);
    if (bank) measure.bankEnergy.set(key, energy);
    const expected = bank ? banks[bank].durationMs : durationMs;
    if (Math.abs(energy.lengthMs - expected) > 100) throw Error('MP3 duration mismatch ' + src);
    for (const { name, from, ms } of entries) {
      const end = from + ms;
      if (from < 0 || ms <= 0 || end >= energy.sums.length) throw Error(name + ' out of bounds ' + src);
      const rms = Math.sqrt((energy.sums[end] - energy.sums[from]) / (ms * energy.perMs));
      if (!Number.isFinite(rms) || rms < .002) throw Error(name + ' is corrupt or silent in ' + src);
      minRms = Math.min(minRms, rms);
      clipsVerified++;
    }
  }
  return { clipsVerified, durationMs, minRms: +minRms.toFixed(5) };
}

const waitForPage = (page, num) => page.locator('.spread[data-page="' + num + '"]').waitFor();
const currentText = (page, selector) => page.locator(selector).textContent();

async function playAndCheck(page, button, tracks) {
  await page.evaluate(() => { window.measure.calls.length = 0 });
  await button.click();
  await page.waitForFunction((n) => window.measure.calls.length >= n || document.querySelector('.audio-error'), tracks.length);
  const calls = await page.evaluate(async (sources) => {
    const { calls, audioHashes, assertSource } = window.measure;
    for (const [i, src] of sources.entries()) await assertSource(calls[i], src, audioHashes[src]);
    return calls;
  }, tracks.map((t) => t.src));
  assert.equal(calls.length, tracks.length, 'Playback did not schedule the expected number of clips');
  for (const [i, track] of tracks.entries()) {
    assert.equal(calls[i].state, 'running');
    assert.equal(Math.round(calls[i].offset * 1000), track.startMs);
    assert.equal(Math.round(calls[i].duration * 1000), track.durationMs);
  }
  return calls;
}

async function testPlayer(page, spread, voice) {
  const line = spread.sentences[0];
  const en = spread.audioTracks.find((t) => t.id === line.audioTrackId);
  const play = page.locator('.play-book');
  assert.equal(await page.locator('.chinese .line-audio').count(), 0);
  assert.equal(await page.locator('.english .line-audio').count(), en ? 1 : 0);
  assert.equal(!!en, !!voice.clips.en1);
  await playAndCheck(page, play, en ? [en] : []);
  if (en) await page.locator('.english .read-word[aria-pressed=true], .english .plain-word[data-active=true]').first().waitFor();
  assert.equal(await play.textContent(), en ? '暂停朗读' : '暂停翻页');
  await play.click();
  assert.equal(await play.textContent(), en ? '继续朗读' : '继续翻页');
  assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  await play.click();
  if (en) {
    await page.waitForFunction(() => window.measure.calls.length > 1);
    const replay = await page.evaluate(() => window.measure.calls[1]);
    assert.ok(replay.offset * 1000 >= en.startMs && replay.duration * 1000 <= en.durationMs);
    await playAndCheck(page, page.locator('.english .line-audio'), [en]);
    await page.locator('.read-word[aria-pressed=true], .plain-word[data-active=true]').first().waitFor();
  } else {
    assert.equal(await play.textContent(), '暂停翻页');
    assert.equal(await page.evaluate(() => window.measure.calls.length), 0);
    assert.ok(voice.readAlongMs?.en1 >= 1000);
  }
  const word = line.words.find((w) => w.audioTrackId);
  assert.ok(word, 'First spread needs a pronunciation to test audio decoding');
  await playAndCheck(page, page.locator('button.read-word').first(), [
    spread.audioTracks.find((track) => track.id === word.audioTrackId),
  ]);
  const peaks = await page.evaluate(checkAudio, { clips: voice.clips, durationMs: voice.durationMs, banks: voice.banks });
  await page.locator('.page-art').click();
  await page.locator('.zoom-panel[open] img').evaluate((el) => el.decode());
  assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  await page.keyboard.press('ArrowRight');
  await waitForPage(page, 1);
  await page.keyboard.press('Escape');
  await page.locator('.zoom-panel').waitFor({ state: 'hidden' });
  return peaks;
}

/** Runs in the browser so the line order, ruby text, decoded image and CSS geometry are the rendered values. */
async function inspectPage(expectedPath) {
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => Array.from(document.querySelectorAll(selector));
  const image = $('.page-art img');
  await image.decode();
  let src = image.getAttribute('src');
  if (src.startsWith('blob:')) {
    const actual = new Uint8Array(await (await fetch(src)).arrayBuffer());
    const encoded = document.getElementById('resource:' + expectedPath).textContent;
    const reference = atob(encoded);
    if (actual.length !== reference.length || !actual.every((byte, i) => byte === reference.charCodeAt(i))) {
      throw Error('Offline image mismatch');
    }
    src = expectedPath;
  }
  const zh = $('.chinese p').cloneNode(true);
  zh.querySelectorAll('rt').forEach((el) => el.remove());
  const targets = all('.reader button, .reader .select-shell').filter((el) => el.getClientRects().length);
  const overflow = targets.filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.left < -0.5 || rect.right > innerWidth + 0.5;
  }).map((el) => el.outerHTML.slice(0, 70));
  const minSize = Math.min(...targets.map((el) => {
    const r = el.getBoundingClientRect();
    return Math.min(r.width, r.height);
  }));
  const next = $('.next-page').getBoundingClientRect();
  const reached = document.elementFromPoint(next.x + next.width / 2, next.y + next.height / 2);
  return {
    heading: $('.reader h1').textContent,
    indicator: $('.page-indicator').textContent,
    cn: zh.textContent,
    spellings: all('.chinese rt').map((el) => el.textContent),
    en: all('.read-word').map((el) => el.textContent).join(' '),
    targets: all('.keyword').map((el) => el.textContent),
    word: $('.word-face strong').textContent,
    fold: $('.word-card').dataset.fold,
    caption: image.alt,
    src,
    imageOK: image.naturalWidth >= 470 && image.naturalHeight >= 350 && image.clientWidth > 160 && image.clientHeight > 100,
    horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    overflow,
    minSize,
    nextReady: $('.next-page').contains(reached),
    scrollHeight: document.documentElement.scrollHeight,
    error: $('[role=alert]')?.textContent,
  };
}

async function exerciseWord(page, spread, checkSpeech) {
  const word = spread.hotspots[0];
  const task = spread.interactiveTask;
  const card = page.locator('.word-card');
  if (checkSpeech && word.audioTrackId) {
    await playAndCheck(page, card, [spread.audioTracks.find((track) => track.id === word.audioTrackId)]);
  } else {
    const before = await page.evaluate(() => window.measure.calls.length);
    await card.click();
    if (!word.audioTrackId) {
      assert.ok(spread.sentences[0].words.some((w) => w.isTargetVocabulary && w.textOnly));
      assert.equal(await page.evaluate(() => window.measure.calls.length), before);
    }
  }
  assert.equal(await card.getAttribute('aria-expanded'), 'true');
  assert.equal(await currentText(page, '.word-inside'), word.label);
  await page.locator('.task-start').click();
  await page.locator('.word-panel[open]').waitFor();
  assert.equal(await currentText(page, '#task-question'), task.promptText);
  if (!word.audioTrackId) {
    await page.locator('.listen-hint').click();
    assert.equal(await currentText(page, '.task-feedback'), '答案的第一个字母是 ' + word.spokenWord[0]);
    assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
  }
  const options = page.locator('.word-options button');
  const words = await options.allTextContents();
  if (!word.audioTrackId) {
    const initial = word.spokenWord[0].toLowerCase();
    assert.equal(words.filter((value) => value[0].toLowerCase() === initial).length, 1, 'Ambiguous word hint');
  }
  assert.equal(new Set(words).size, 3, 'Expected three distinct matching choices');
  const answer = words.indexOf(word.spokenWord);
  assert.ok(answer >= 0);
  const wrong = options.nth((answer + 1) % 3);
  await wrong.click();
  assert.equal(await currentText(page, '.task-feedback'), task.hintText);
  assert.ok(await wrong.isDisabled());
  await options.nth(answer).click();
  assert.equal(await currentText(page, '.task-feedback'), task.successMessage);
  assert.equal(await currentText(page, '.word-options .answer-right'), word.spokenWord);
  await page.locator('.word-panel .primary-action').click();
  await page.locator('.word-panel').waitFor({ state: 'hidden' });
}

async function exerciseQuiz(page, book, revisit) {
  const q = book.guide.quiz;
  await page.locator('.book-quiz h2').waitFor();
  if (revisit) {
    await page.locator('.quiz-back').click();
    await waitForPage(page, book.spreads.length);
    await page.locator('.next-page').click();
  }
  assert.equal(await currentText(page, '.book-quiz h2'), q.question);
  const opts = page.locator('.quiz-options button');
  assert.deepEqual((await opts.allTextContents()).map((s) => s.slice(1)), q.choices);
  await opts.nth((q.answer + 1) % 3).click();
  await page.locator('.quiz-options .answer-retry').waitFor();
  assert.match(await currentText(page, '.quiz-feedback'), /再想想/);
  await opts.nth(q.answer).click();
  await page.locator('.quiz-options .answer-right').waitFor();
  assert.equal(await currentText(page, '.quiz-feedback'), q.explanation);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
  await page.locator('.quiz-cover img').evaluate((img) => img.decode());
}

export async function checkVolume(page, book, voice, tablet, full) {
  const hashes = { ['/books/' + book.id + '/voice.mp3']: voice.audioHash };
  for (const [id, bank] of Object.entries(voice.banks ?? {})) hashes['/books/words/' + id + '.mp3'] = bank.audioHash;
  await page.evaluate((values) => { window.measure.audioHashes = values }, hashes);
  const selector = '#book-' + book.id;
  const search = page.locator('.shelf-search input');
  await search.fill(book.title);
  const open = page.locator(selector);
  await open.waitFor();
  assert.equal(await open.locator('strong').textContent(), book.title);
  const cover = await open.locator('img').evaluate(async (image) => {
    await image.decode();
    return image.naturalWidth >= 300 && image.naturalHeight > image.naturalWidth;
  });
  assert.ok(cover, 'Cover should load at portrait size');
  await open.click();
  await waitForPage(page, 1);
  const pinyin = page.locator('.pinyin-toggle');
  if ((await pinyin.getAttribute('aria-pressed')) !== 'true') await pinyin.click();
  const save = page.locator('.reader-favorite');
  await save.click();
  assert.equal(await save.getAttribute('aria-pressed'), 'true');
  if (full) {
    const language = page.locator('.reader-bar select');
    await language.selectOption('zh');
    assert.equal(await page.locator('.english').count(), 0);
    const play = page.locator('.play-book');
    await playAndCheck(page, play, []);
    assert.equal(await play.textContent(), '暂停翻页');
    assert.equal(await page.locator('.line-audio').count(), 0);
    await play.click();
    assert.equal(await play.textContent(), '继续翻页');
    await language.selectOption('en');
    assert.equal(await page.locator('.chinese').count(), 0);
    await pinyin.click();
    assert.equal(await language.inputValue(), 'both');
    await pinyin.click();
    assert.equal(await page.locator('.chinese rt').count(), 0);
    await pinyin.click();
  }
  const voiceCheck = await testPlayer(page, book.spreads[0], voice);
  let pictureGames = 0, minPictureTarget = Infinity;
  let minimum = Infinity, pages = 0, tallest = 0, spoken = 0;
  for (const [i, spread] of book.spreads.entries()) {
    await waitForPage(page, i + 1);
    try {
      const state = await page.evaluate(inspectPage, spread.sceneLayers[0].asset.src);
      const sentence = spread.sentences[0];
      assert.equal(state.heading, book.title);
      assert.equal(state.indicator, (i + 1) + ' / ' + book.spreads.length);
      assert.equal(state.cn, sentence.translation);
      assert.deepEqual(state.spellings, sentence.pinyin);
      assert.equal(state.en, sentence.text);
      assert.deepEqual(state.targets, sentence.words.filter((word) => word.isTargetVocabulary).map((w) => w.word));
      assert.equal(state.fold, spread.mechanisms[0].type);
      assert.equal(state.word, spread.hotspots[0].spokenWord);
      assert.equal(state.caption, spread.sceneLayers[0].asset.alt);
      assert.equal(state.src, spread.sceneLayers[0].asset.src);
      assert.ok(state.imageOK, 'Illustration is missing or too small');
      assert.equal(state.horizontalOverflow, 0, 'Horizontal overflow');
      assert.deepEqual(state.overflow, [], 'Controls outside viewport');
      assert.ok(state.nextReady, 'Turn button covered');
      assert.equal(state.error, undefined);
      minimum = Math.min(minimum, state.minSize);
      tallest = Math.max(tallest, state.scrollHeight);
      assert.ok(state.minSize >= 43.99, 'Reading touch target ' + state.minSize);
      const narration = spread.audioTracks.find((t) => t.id === sentence.audioTrackId);
      if (narration) {
        await playAndCheck(page, page.locator('.english .line-audio'), [narration]);
        await page.locator('.read-word[aria-pressed=true], .plain-word[data-active=true]').first().waitFor();
        assert.equal(await page.evaluate(() => window.measure.playing.size), 1);
        spoken++;
      } else {
        assert.ok(voice.readAlongMs?.['en' + (i + 1)], 'Missing narration without a reading timer');
        assert.equal(await page.locator('.line-audio').count(), 0);
        assert.equal(await page.locator('.reading-invite').count(), 1);
      }
      await exerciseWord(page, spread, true);
      const game = await exercisePicture(page, book.guide.discoveries[i], i, book.spreads.length);
      minimum = Math.min(minimum, game.minSize);
      minPictureTarget = Math.min(minPictureTarget, game.targetSize);
      pictureGames++;
      if (i === 0) {
        // A manual turn should also cancel narration in progress.
        await playAndCheck(page, page.locator('.play-book'), spread.audioTracks.filter((t) => t.id === sentence.audioTrackId));
      }
      await page.locator('.next-page').click();
      if (i === 0) {
        await waitForPage(page, 2);
        assert.equal(await page.evaluate(() => window.measure.playing.size), 0);
        await page.locator('.reader-back').click();
        await open.waitFor();
        assert.equal(await search.inputValue(), book.title);
        assert.equal(await open.locator('.volume-status').textContent(), '读到第 2 页');
        await open.click();
        await waitForPage(page, 2);
        assert.equal(await save.getAttribute('aria-pressed'), 'true');
      }
      pages++;
    } catch (error) {
      throw Error(book.title + ' / ' + (i + 1) + ' / ' + error.message, { cause: error });
    }
  }
  await exerciseQuiz(page, book, full);
  await page.locator('.quiz-actions .primary-action').click();
  await open.waitFor();
  assert.equal(await open.locator('.volume-status').textContent(), '已读完');
  assert.equal(await search.inputValue(), book.title);
  const errors = await page.locator('.audio-error, .library-state[role=alert]').count();
  assert.equal(errors, 0);
  return {
    viewport: page.viewportSize(), spreadCountVerified: pages, wordGamesVerified: pages, quizVerified: true,
    pictureGamesVerified: pictureGames, minPictureTargetPx: +minPictureTarget.toFixed(2),
    narrationPlaysVerified: spoken, sharedReadingVerified: pages - spoken,
    coverInteractiveReady: cover, minTouchTargetPx: +minimum.toFixed(2), maxDocumentHeightPx: tallest,
    safeAreaCompliant: true, ...voiceCheck,
  };
}
