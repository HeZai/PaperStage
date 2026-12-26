import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  BookSummarySchema, parseBookManifest, READING_LEVELS, wordKey,
  type AudioTrackSpec, type BookManifest, type BookSummary, type MechanismSpec,
  type Discovery, type ReadingGuide, type SpreadSpec, type WordTimestamp,
} from '@paperstage/schema';
import { MAX_WORD_DURATION_MS, validateAudioTimeline } from './stages/audioTimelineStudio.ts';
import {
  createParametricMechanism, defaultPositionForType, estimateSpreadGpuMemoryMb, validatePopupMotion,
} from './stages/popupMotionDirector.ts';

// The authored stories, alignment data, and final assets are deliberately separate.
// Publishing never sends a manuscript to a remote service or synthesizes dummy audio.
export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const booksPath = join(root, 'apps/web/public/books');
const content = join(root, 'content');
const files = ['1', '2', '3', '4a', '4b', '5'];

export interface Manuscript {
  slug: string;
  title: string;
  en: string;
  blurb: string;
  topic: BookSummary['topic'];
  art: string;
  pages: [chinese: string, english: string, word: string, gloss: string, picture: string][];
  quiz: [string, string[], number, string];
}

interface VoiceFile {
  audioHash: string;
  durationMs: number;
}

type Clip = [startMs: number, durationMs: number, bank?: string];

export interface VoiceIndex extends VoiceFile {
  textHash: string;
  /** Only the two-digit word banks referenced by this title. Original single-file indexes omit this. */
  banks?: Record<string, VoiceFile>;
  wordStarts: Record<string, number[]>;
  /** Page ID to reading time for pages without a recording or recorded word starts. */
  readAlongMs?: Record<string, number>;
  /** Pronunciation IDs explicitly offered as text-only cards. */
  silentWords?: string[];
  /** One spelling can have two pronunciations in a story, e.g. a violin bow and a bow on stage. */
  pronunciations?: Record<string, Record<string, string>>;
  clips: Record<string, Clip>;
}

export interface Edition {
  story: Manuscript;
  discoveries: Discovery[];
  titlePinyin: string;
  pinyin: string[];
  level: number;
  rank: number;
}

function read<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function editions(): Edition[] {
  const order = read<string[]>(join(content, 'order.json'));
  const readings = read<Record<string, string[]>>(join(content, 'pinyin.json'));
  const titles = read<Record<string, string>>(join(content, 'title-pinyin.json'));
  const all = files.flatMap((file) => {
    const stories = read<Manuscript[]>(join(content, `level-${file}.json`));
    const clues = read<Record<string, [string, string, string, Discovery['bounds']][]>>(
      join(content, 'discover', `level-${file}.json`),
    );
    if (Object.keys(clues).length !== stories.length) throw Error('Unmatched picture activities in level ' + file);
    return stories.map((story) => {
      const rank = order.indexOf(story.slug);
      const pinyin = readings[story.slug];
      const level = Number(file[0]);
      if (rank < 0 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(story.slug)) {
        throw Error(`Missing or invalid catalog slug: ${story.slug}`);
      }
      if (!pinyin || pinyin.length !== story.pages.length || story.pages.length !== (level < 4 ? 6 : 9)) {
        throw Error(`${story.slug}: inconsistent page count`);
      }
      const titlePinyin = titles[story.slug];
      if (!titlePinyin || titlePinyin.split(' ').length !== story.title.match(/\p{Script=Han}/gu)?.length) {
        throw Error(story.slug + ': expected one syllable per character in the title');
      }
      const rows = clues[story.slug];
      if (!rows || rows.length !== story.pages.length || rows.some((row) => row.length !== 4)) {
        throw Error(story.slug + ': missing or malformed picture activities');
      }
      const discoveries = rows.map(([question, hint, feedback, bounds]) => ({ question, hint, feedback, bounds }));
      return { story, discoveries, titlePinyin, pinyin, level, rank };
    });
  });
  if (all.length !== 50 || order.length !== all.length ||
    new Set(all.map(({ rank }) => rank)).size !== order.length ||
    new Set(all.map(({ story }) => story.title)).size !== order.length ||
    READING_LEVELS.some((_, i) => all.filter((b) => b.level === i + 1).length !== 10)) {
    throw Error('Expected 50 distinct ordered books, 10 per level');
  }
  return all.sort((a, b) => a.rank - b.rank);
}

export function summary({ story, level, titlePinyin }: Edition): BookSummary {
  return BookSummarySchema.parse({
    level, topic: story.topic, blurb: story.blurb, titlePinyin,
    keywords: story.pages.flatMap(([, , word, gloss]) => [word, gloss]),
  });
}

export function catalogEntry(edition: Edition) {
  const { story, level, rank } = edition;
  const { slug, title, en } = story;
  const { min, max, ortStage, cefr } = READING_LEVELS[level - 1]!;
  return {
    id: slug, slug, title, subtitle: en, rank, author: 'PaperStage',
    ortStage, cefr, targetAge: { min, max }, spreadCount: story.pages.length,
    coverColor: ['#A8CDE4', '#F8BE8C', '#BDD29C', '#D3CBE8', '#F5D690'][level - 1]!,
    coverSrc: `/books/${slug}/cover.webp`, manifestPath: `/books/${slug}/book.json`,
    summary: summary(edition),
  };
}

function assertDisjoint(scope: string, clips: [string, Clip][]): void {
  clips.sort(([, a], [, b]) => a[0] - b[0]);
  let end = 0;
  for (const [id, [start, length]] of clips) {
    if (start < end) throw Error(scope + ': overlapping audio clip ' + id);
    end = start + length;
  }
}

/** Check the source table before using any bank ID in a filesystem path. */
export function validateVoiceIndex(slug: string, voice: VoiceIndex, load?: (path: string) => Buffer): void {
  const banks = voice.banks;
  if (banks !== undefined && (!banks || typeof banks !== 'object' || Array.isArray(banks))) {
    throw Error(slug + ': invalid word bank table');
  }
  const files = new Map<string, VoiceFile>([['', voice]]);
  for (const [id, file] of Object.entries(banks ?? {})) {
    if (!/^\d{2}$/.test(id)) throw Error(slug + ': invalid word bank ' + id);
    files.set(id, file);
  }
  const grouped = new Map<string, [string, Clip][]>();
  for (const [id, clip] of Object.entries(voice.clips)) {
    if (!Array.isArray(clip) || (clip.length !== 2 && clip.length !== 3)) {
      throw Error(slug + ': invalid audio clip ' + id);
    }
    const [start, length, bank] = clip;
    if (clip.length === 3 && (typeof bank !== 'string' || !/^\d{2}$/.test(bank) ||
      !files.has(bank) || !/^word-.+/.test(id))) {
      throw Error(slug + ': invalid word bank reference for ' + id);
    }
    const key = bank ?? '';
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(length) || length <= 0 ||
      start + length > (files.get(key)?.durationMs ?? 0)) {
      throw Error(slug + ': out-of-bounds audio clip ' + id);
    }
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push([id, clip]);
  }
  for (const [bank, file] of files) {
    const clips = grouped.get(bank);
    if (bank && !clips) throw Error(slug + ': unused word bank ' + bank);
    const path = bank ? 'words/' + bank + '.mp3' : slug + '/voice.mp3';
    if (!file || !Number.isSafeInteger(file.durationMs) || file.durationMs <= 0 ||
      typeof file.audioHash !== 'string' || !/^[0-9a-f]{64}$/.test(file.audioHash)) {
      throw Error(slug + ': invalid audio metadata for ' + path);
    }
    assertDisjoint(path, clips ?? []);
    if (load) {
      const mp3 = load(path);
      if (!mp3.length || createHash('sha256').update(mp3).digest('hex') !== file.audioHash) {
        throw Error(slug + ': audio file and clip index differ for ' + path);
      }
    }
  }
}

/** One book sees only a subset of a bank. Check the union before publishing any title. */
export function validateSharedWords(voices: VoiceIndex[]): void {
  if (!voices.some((v) => Object.keys(v.banks ?? {}).length)) return;
  const banks = new Map<string, VoiceFile>();
  const words = new Map<string, Clip>();
  const shared = new Set<string>();
  for (const voice of voices) {
    for (const [id, bank] of Object.entries(voice.banks ?? {})) {
      const previous = banks.get(id);
      if (previous && (previous.audioHash !== bank.audioHash || previous.durationMs !== bank.durationMs)) {
        throw Error('Inconsistent word bank metadata for ' + id);
      }
      banks.set(id, bank);
    }
    for (const [id, clip] of Object.entries(voice.clips)) {
      if (!id.startsWith('word-')) continue;
      const known = words.get(id);
      if (known) {
        if (!clip[2] || known[2] !== clip[2] || known[0] !== clip[0] || known[1] !== clip[1]) {
          throw Error('Inconsistent shared pronunciation for ' + id);
        }
        shared.add(id);
      }
      words.set(id, clip);
    }
  }
  for (const [id, clip] of words) {
    if (clip[2] && !shared.has(id)) throw Error('Unshared pronunciation in word bank: ' + id);
  }
  for (const bank of banks.keys()) {
    assertDisjoint('Word bank ' + bank, [...words].filter(([, clip]) => clip[2] === bank));
  }
}

export function readVoiceIndex({ story }: Edition): VoiceIndex {
  const index = read<VoiceIndex>(join(content, 'narration', story.slug + '.json'));
  const lines = story.pages.map((page) => page[1]);
  const textHash = createHash('sha256').update(JSON.stringify(lines)).digest('hex');
  if (index.textHash !== textHash) throw Error(`${story.slug}: recordings are out of date`);
  validateVoiceIndex(story.slug, index, (path) => readFileSync(join(booksPath, path)));
  return index;
}

function align(
  text: string, target: string, length: number, starts: number[] | undefined,
  pronunciation: (key: string) => string | undefined,
): WordTimestamp[] {
  const words = text.trim().split(/\s+/);
  // A read-along has no speech to align. Divide the reading time evenly.
  const offsets = starts ?? words.map((_, i) => Math.floor(i * length / words.length));
  if (!words.some((w) => wordKey(w) === target) || offsets.length !== words.length ||
    offsets[0] !== 0 || length < words.length) {
    throw Error(`Invalid word alignment for "${target}" in ${text}`);
  }
  return words.map((word, i) => {
    const key = wordKey(word);
    const audioTrackId = pronunciation(key);
    const startMs = offsets[i]!;
    const end = offsets[i + 1] ?? length;
    return {
      word, isTargetVocabulary: key === target, startMs,
      // Bound highlights across long pauses in recorded speech only.
      endMs: starts ? Math.min(end, startMs + MAX_WORD_DURATION_MS) : end,
      ...(audioTrackId === undefined ? { textOnly: true as const } : { audioTrackId }),
    };
  });
}

const folds: MechanismSpec['type'][] = [
  'flap', 'pull-tab', 'wheel', 'v-fold', 'parallel-box', 'accordion-bridge',
];

export function assembleEdition(edition: Edition, voice: VoiceIndex): BookManifest {
  const { story, pinyin } = edition;
  const item = catalogEntry(edition);
  const { slug } = item;
  validateVoiceIndex(slug, voice);
  const [question, choices, answer, explanation] = story.quiz;
  const guide: ReadingGuide = {
    ...item.summary, discoveries: edition.discoveries, quiz: { question, choices, answer, explanation },
  };
  const narrationIds = story.pages.map((_, i) => 'en' + (i + 1));
  for (const [id, ms] of Object.entries(voice.readAlongMs ?? {})) {
    if (!narrationIds.includes(id) || !Number.isSafeInteger(ms) || ms <= 0 ||
      id in voice.clips || id in voice.wordStarts) {
      throw Error(`${slug}: invalid or conflicting read-along declaration for ${id}`);
    }
  }
  if (Object.keys(voice.wordStarts).some((id) => !narrationIds.includes(id))) {
    throw Error(`${slug}: unexpected word alignment`);
  }
  const silent = new Set(voice.silentWords ?? []);
  if (silent.size !== (voice.silentWords?.length ?? 0) ||
    [...silent].some((id) => !/^word-.+/.test(id) || id in voice.clips)) {
    throw Error(`${slug}: invalid or conflicting silent word declaration`);
  }
  const used = new Set<string>();
  function track(id: string): AudioTrackSpec {
    const clip = voice.clips[id];
    if (!clip) throw Error(`${slug}: missing voice clip ${id}`);
    const [startMs, durationMs, bank] = clip;
    used.add(id);
    return {
      id, role: id.startsWith('word-') ? 'word-pronunciation' : 'narration',
      src: bank ? `/books/words/${bank}.mp3` : `/books/${slug}/voice.mp3`,
      startMs, durationMs, volume: 1, loop: false,
    };
  }
  const spreads: SpreadSpec[] = story.pages.map(([zh, en, word, gloss, picture], index) => {
    const number = index + 1;
    const id = `page-${number}`;
    const target = wordKey(word);
    const syllables = pinyin[index]!.split(' ');
    if (syllables.length !== zh.match(/\p{Script=Han}/gu)?.length) {
      throw Error(`${slug}/${id}: pinyin and text are out of sync`);
    }
    const narrationId = narrationIds[index]!;
    const readAlong = voice.readAlongMs?.[narrationId];
    const english = readAlong === undefined ? track(narrationId) : undefined;
    const starts = voice.wordStarts[narrationId];
    if (english && !starts) throw Error(`${slug}: missing word alignment for ${narrationId}`);
    const durationMs = english?.durationMs ?? readAlong!;
    const readings = voice.pronunciations?.[narrationId] ?? {};
    const words = align(en, target, durationMs, starts, (key) => {
      const clipId = readings[key] ?? 'word-' + key;
      if (!silent.has(clipId)) return clipId;
      used.add(clipId);
      return undefined;
    });
    const termTrack = words.find((w) => w.isTargetVocabulary)!.audioTrackId;
    const wordTracks = Array.from(new Set(words.flatMap((w) => w.audioTrackId ?? [])), track);
    const type = folds[index % folds.length]!;
    const { side, position } = defaultPositionForType(type, true);
    const mechanism = createParametricMechanism(type, id + '-fold', word, side, position, '#25826F', 'cardstock');
    if (mechanism.type === 'flap') mechanism.revealText = gloss;
    const hotspotId = id + '-word';
    const sentenceId = id + '-line';
    const pauseMs = 1100;
    return {
      index, id, title: gloss,
      leftPageColor: '#FFFCF4', rightPageColor: '#FFFCF4',
      sceneLayers: [{
        id: id + '-painting', name: picture, side: 'left', depthOrder: 0, zOffset: 0,
        asset: { id, src: `/books/${slug}/${id}.webp`, mimeType: 'image/webp', alt: picture },
      }],
      mechanisms: [mechanism], characters: [],
      hotspots: [{
        id: hotspotId, spokenWord: word, label: gloss, position, side, hitRadius: 0.42,
        linkedMechanismId: mechanism.id, ...(termTrack && { audioTrackId: termTrack }),
      }],
      sentences: [{
        id: sentenceId, text: en, translation: zh, pinyin: syllables,
        ...(english && { audioTrackId: english.id }), words,
      }],
      audioTracks: english ? [english, ...wordTracks] : wordTracks,
      autoPlayTimeline: {
        totalDurationMs: english ? durationMs + pauseMs : durationMs,
        autoAdvanceOnComplete: number < story.pages.length,
        cues: english ? [
          { id: 'en', atMs: 0, action: 'play-audio', audioTrackId: english.id },
          { id: 'read', atMs: 0, action: 'highlight-sentence', sentenceId },
          { id: 'rest', atMs: durationMs, action: 'pause', durationMs: pauseMs },
        ] : [{ id: 'read-along', atMs: 0, action: 'pause', durationMs }],
      },
      interactiveTask: {
        id: id + '-challenge', mode: 'interactive-task', kind: 'find-word',
        promptText: `哪个单词表示“${gloss}”？`, targetIds: [hotspotId],
        hintText: termTrack ? '再听一听这个词，试试另一个吧。' : '仔细看看单词的拼写，再试一次吧。',
        successMessage: `找到了！${word} · ${gloss}`, maxAttempts: 3,
      },
    };
  });
  for (const id of silent) {
    if (!used.has(id)) throw Error(`${slug}: unused silent word declaration ${id}`);
  }
  for (const id of Object.keys(voice.clips)) {
    if (!used.has(id)) throw Error(slug + ': unused audio clip ' + id);
  }
  const book = parseBookManifest({
    schemaVersion: '1.0.0',
    id: slug, title: story.title, subtitle: story.en,
    author: item.author, illustrator: 'PaperStage', locale: 'zh-CN',
    targetAge: item.targetAge, englishLevel: { ortStage: item.ortStage, cefr: item.cefr },
    theme: { primaryAccentHex: '#25826F' },
    cover: {
      title: story.title, subtitle: story.en, coverColor: item.coverColor, ctaLabel: '开始阅读',
      coverArt: { id: 'cover', src: item.coverSrc, mimeType: 'image/webp', alt: story.title },
    },
    guide, spreads,
  });
  const { motion, timeline } = verifyMotionAndAudio(book);
  if (!motion.passed || !timeline.passed) throw Error([slug, ...motion.errors, ...timeline.errors].join(' '));
  return book;
}

export function verifyMotionAndAudio(book: BookManifest) {
  const qaSpreads = book.spreads.map((spread) => ({
    ...spread, spreadId: spread.id,
    estimatedGpuMemoryMb: estimateSpreadGpuMemoryMb(
      spread.sceneLayers.length, spread.mechanisms, spread.characters,
    ),
  }));
  const motion = validatePopupMotion({ spreads: qaSpreads });
  const timeline = validateAudioTimeline({ provider: 'local-narration', spreads: qaSpreads }, book);
  return { motion, timeline };
}

export function publishLibrary(): void {
  const indexFile = join(booksPath, 'index.json');
  const index = read<{ books: { slug: string }[] }>(indexFile);
  const source = editions();
  const catalog = source.map(catalogEntry);
  const previous = index.books.filter((item) =>
    item.slug !== 'pips-honey-picnic' && !catalog.some((b) => b.slug === item.slug));
  // Check the entire edition before replacing any files.
  const voices = source.map(readVoiceIndex);
  validateSharedWords(voices);
  const manifests = source.map((volume, i) => {
    const book = assembleEdition(volume, voices[i]!);
    const paths = new Set([book.cover.coverArt!.src, ...book.spreads.flatMap((s) =>
      [...s.sceneLayers.map((l) => l.asset!.src), ...s.audioTracks.map((a) => a.src)])]);
    for (const asset of paths) {
      const file = join(booksPath, '..', asset);
      if (!existsSync(file) || statSync(file).size === 0) throw Error('Missing asset: ' + asset);
    }
    return book;
  });
  const books = [...previous, ...catalog];
  let changed = JSON.stringify(books) !== JSON.stringify(index.books);
  for (const book of manifests) {
    const path = join(booksPath, book.id, 'book.json');
    const data = JSON.stringify(book) + '\n';
    if (existsSync(path) && readFileSync(path, 'utf8') === data) continue;
    changed = true;
    writeFileSync(path, data);
  }
  if (changed) {
    writeFileSync(indexFile, JSON.stringify({ ...index, updatedAt: new Date().toISOString(), books }, null, 2) + '\n');
  }
  console.log(`Published ${manifests.length} bilingual books, ${manifests.reduce((n, b) => n + b.spreads.length, 0)} spreads`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  parseArgs();
  publishLibrary();
}
