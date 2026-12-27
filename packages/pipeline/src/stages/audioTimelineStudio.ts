import type {
  AudioTrackSpec,
  HotspotSpec,
  InteractiveTaskSpec,
  SentenceSpec,
  TimelineCue,
  TimelineSpec,
  WordTimestamp,
} from '@paperstage/schema';
import {
  OpenAIAudioAdapter,
  type OpenAIAudioAdapterOptions,
} from '../audio/openaiAudioAdapter.ts';
import type {
  AudioTimelinePackage,
  GeneratedAudioAsset,
  PopupMotionPackage,
  QACheckResult,
  SpreadAudioTimeline,
  StoryBible,
} from '../types.ts';

export const MIN_WORD_DURATION_MS = 140;
export const MAX_WORD_DURATION_MS = 1400;
export const MIN_LEARNER_WPM = 60;
export const MAX_LEARNER_WPM = 190;

export interface AudioTimelineStudioOptions extends OpenAIAudioAdapterOptions {
  adapter?: OpenAIAudioAdapter;
}

/**
 * Computes strictly monotonic word-level timestamps calibrated for 5–7yo English learners
 * (~115–145 WPM with crisp inter-word separation).
 */
export function buildWordTimestamps(
  text: string,
  targetVocabulary: string[],
  startOffsetMs = 0,
): { words: WordTimestamp[]; endMs: number } {
  const vocabSet = new Set(targetVocabulary.map((v) => v.toLowerCase()));
  const tokens = text.trim().split(/\s+/).filter(Boolean);

  let cursor = Math.max(0, Math.round(startOffsetMs));
  const words: WordTimestamp[] = [];

  for (const rawWord of tokens) {
    const clean = rawWord.replace(/[^A-Za-z0-9']/g, '').toLowerCase();
    const charLen = Math.max(1, clean.length);
    const isTarget = vocabSet.has(clean);
    // Warm, unhurried learner pacing: ~320ms base + 34ms per character, slightly emphasized for target vocab
    const wordDurationMs = Math.min(
      MAX_WORD_DURATION_MS - 100,
      Math.max(
        240,
        Math.round(250 + charLen * 34 + (isTarget ? 60 : 0)),
      ),
    );

    const startMs = cursor;
    const endMs = startMs + wordDurationMs;
    words.push({
      word: rawWord,
      startMs,
      endMs,
      isTargetVocabulary: isTarget,
    });
    // 40ms gap between spoken words guarantees strict monotonicity
    cursor = endMs + 40;
  }

  return {
    words,
    endMs: words.at(-1)?.endMs ?? cursor,
  };
}

/**
 * Automated QA gate for Stage 4 (Audio & Timeline Studio).
 */
export function validateAudioTimeline(
  pkg: {
    provider: AudioTimelinePackage['provider'] | 'local-narration';
    spreads: Pick<SpreadAudioTimeline, 'spreadId' | 'audioTracks' | 'sentences' | 'hotspots' | 'autoPlayTimeline'>[];
  },
  popupMotion: { spreads: Pick<PopupMotionPackage['spreads'][number], 'characters' | 'mechanisms'>[] },
): QACheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalWords = 0;
  let totalTracks = 0;

  for (let i = 0; i < pkg.spreads.length; i++) {
    const spreadAudio = pkg.spreads[i]!;
    const spreadMotion = popupMotion.spreads[i];
    if (!spreadMotion) {
      errors.push(`Missing motion spec for spread "${spreadAudio.spreadId}".`);
      continue;
    }

    const trackIds = new Set(spreadAudio.audioTracks.map((t) => t.id));
    const sentenceIds = new Set(spreadAudio.sentences.map((s) => s.id));
    const charIds = new Set(spreadMotion.characters.map((c) => c.id));
    const mechIds = new Set(spreadMotion.mechanisms.map((m) => m.id));
    totalTracks += spreadAudio.audioTracks.length;

    // 1. Validate sentences & monotonic word timestamps & 5–7yo speech pacing
    for (const sentence of spreadAudio.sentences) {
      // A library read-along has a reading timer instead of spoken-word pacing.
      const readAlong = pkg.provider === 'local-narration' && !sentence.audioTrackId;
      if (sentence.audioTrackId && !trackIds.has(sentence.audioTrackId)) {
        errors.push(
          `Sentence "${sentence.id}" references dangling audioTrackId "${sentence.audioTrackId}".`,
        );
      }

      let prevEndMs = -1;
      for (const word of sentence.words) {
        totalWords += 1;
        if (word.audioTrackId && !trackIds.has(word.audioTrackId)) {
          errors.push(`Word "${word.word}" is missing its pronunciation audio.`);
        }
        if (word.startMs < 0 || word.endMs <= word.startMs) {
          errors.push(
            `Word "${word.word}" in "${sentence.id}" has invalid timestamps [${word.startMs}, ${word.endMs}].`,
          );
        }
        if (prevEndMs >= 0 && word.startMs < prevEndMs) {
          errors.push(
            `Word "${word.word}" in "${sentence.id}" violates monotonicity (startMs ${word.startMs} < prev endMs ${prevEndMs}).`,
          );
        }
        const dur = word.endMs - word.startMs;
        if (!readAlong && (dur < MIN_WORD_DURATION_MS || dur > MAX_WORD_DURATION_MS)) {
          errors.push(
            `Word "${word.word}" duration ${dur}ms outside 5–7yo pacing bounds [${MIN_WORD_DURATION_MS}, ${MAX_WORD_DURATION_MS}].`,
          );
        }
        prevEndMs = word.endMs;
      }

      if (!readAlong && sentence.words.length > 0) {
        const spanMs =
          sentence.words.at(-1)!.endMs - sentence.words[0]!.startMs;
        const wpm = (sentence.words.length / Math.max(1, spanMs)) * 60_000;
        if (wpm < MIN_LEARNER_WPM || wpm > MAX_LEARNER_WPM) {
          errors.push(
            `Sentence "${sentence.id}" pacing ${Math.round(wpm)} WPM outside 5–7yo range [${MIN_LEARNER_WPM}, ${MAX_LEARNER_WPM}].`,
          );
        }
      }
    }

    // 2. Validate hotspot refs
    for (const hs of spreadAudio.hotspots) {
      if (hs.audioTrackId && !trackIds.has(hs.audioTrackId)) {
        errors.push(
          `Hotspot "${hs.id}" references dangling audioTrackId "${hs.audioTrackId}".`,
        );
      }
      if (hs.linkedMechanismId && !mechIds.has(hs.linkedMechanismId)) {
        errors.push(
          `Hotspot "${hs.id}" references dangling linkedMechanismId "${hs.linkedMechanismId}".`,
        );
      }
      if (hs.linkedCharacterId && !charIds.has(hs.linkedCharacterId)) {
        errors.push(
          `Hotspot "${hs.id}" references dangling linkedCharacterId "${hs.linkedCharacterId}".`,
        );
      }
    }

    // 3. Validate timeline cues
    for (const cue of spreadAudio.autoPlayTimeline.cues) {
      if (cue.atMs > spreadAudio.autoPlayTimeline.totalDurationMs) {
        errors.push(
          `Timeline cue "${cue.id}" atMs (${cue.atMs}) exceeds totalDurationMs (${spreadAudio.autoPlayTimeline.totalDurationMs}).`,
        );
      }
      if (cue.action === 'play-audio' && !trackIds.has(cue.audioTrackId)) {
        errors.push(
          `Cue "${cue.id}" references dangling audioTrackId "${cue.audioTrackId}".`,
        );
      }
      if (
        cue.action === 'set-character-state' &&
        !charIds.has(cue.characterId)
      ) {
        errors.push(
          `Cue "${cue.id}" references dangling characterId "${cue.characterId}".`,
        );
      }
      if (cue.action === 'trigger-mechanism' && !mechIds.has(cue.mechanismId)) {
        errors.push(
          `Cue "${cue.id}" references dangling mechanismId "${cue.mechanismId}".`,
        );
      }
      if (
        cue.action === 'highlight-sentence' &&
        !sentenceIds.has(cue.sentenceId)
      ) {
        errors.push(
          `Cue "${cue.id}" references dangling sentenceId "${cue.sentenceId}".`,
        );
      }
    }
  }

  return {
    passed: errors.length === 0,
    stage: 'audio-timeline-studio',
    errors,
    warnings,
    metrics: {
      provider: pkg.provider,
      spreadCount: pkg.spreads.length,
      totalTracks,
      totalWords,
    },
  };
}

/**
 * Runs Stage 4 — `audio-timeline-studio`.
 */
export async function runAudioTimelineStudio(
  storyBible: StoryBible,
  popupMotion: PopupMotionPackage,
  options: AudioTimelineStudioOptions = {},
): Promise<AudioTimelinePackage> {
  const adapter = options.adapter ?? new OpenAIAudioAdapter(options);
  const provider: 'openai' | 'offline-fallback' = adapter.isOnlineEnabled()
    ? 'openai'
    : 'offline-fallback';

  // Generate warm BGM track for the book
  const bgmResult = await adapter.generateSound({
    kind: 'bgm',
    prompt: `Warm acoustic children's picture-book background music for "${storyBible.title}" (${storyBible.styleBible.aesthetic}). Gentle marimba, soft acoustic guitar, calm tempo.`,
    estimatedDurationMs: 12_000,
  });

  const bgmRelPath = `assets/audio/bgm-theme.${bgmResult.extension}`;
  const bgmAsset: GeneratedAudioAsset = {
    trackId: 'bgm-theme',
    role: 'ambience',
    relativePath: bgmRelPath,
    publicSrc: `/books/${storyBible.slug}/${bgmRelPath}`,
    durationMs: bgmResult.durationMs,
    provider: bgmResult.provider,
    model: bgmResult.model,
    mimeType: bgmResult.mimeType,
    offlineFallback: bgmResult.offlineFallback,
    buffer: bgmResult.buffer,
  };

  const spreads: SpreadAudioTimeline[] = [];

  for (let i = 0; i < storyBible.spreads.length; i++) {
    const draft = storyBible.spreads[i]!;
    const motion = popupMotion.spreads[i]!;
    const num = i + 1;

    const sentences: SentenceSpec[] = [];
    const audioTracks: AudioTrackSpec[] = [];
    const generatedAssets: GeneratedAudioAsset[] = [];
    const cues: TimelineCue[] = [];

    let timelineCursorMs = 0;

    // 1. Sentence narrations & word timestamps
    for (let sIdx = 0; sIdx < draft.sentences.length; sIdx++) {
      const sentDraft = draft.sentences[sIdx]!;
      const { words, endMs } = buildWordTimestamps(
        sentDraft.text,
        sentDraft.targetVocabulary,
        0,
      );
      const trackId = `audio-s${num}-sent-${sIdx + 1}`;
      const durationMs = Math.max(400, endMs + 120);

      const speech = await adapter.generateSpeech({
        kind: 'narration',
        text: sentDraft.text,
        estimatedDurationMs: durationMs,
      });

      const relPath = `assets/audio/${trackId}.${speech.extension}`;
      const publicSrc = `/books/${storyBible.slug}/${relPath}`;

      generatedAssets.push({
        trackId,
        role: 'narration',
        relativePath: relPath,
        publicSrc,
        durationMs,
        provider: speech.provider,
        model: speech.model,
        mimeType: speech.mimeType,
        offlineFallback: speech.offlineFallback,
        buffer: speech.buffer,
      });

      audioTracks.push({
        id: trackId,
        role: 'narration',
        src: publicSrc,
        durationMs,
        volume: 1,
        loop: false,
      });

      sentences.push({
        id: sentDraft.id,
        text: sentDraft.text,
        audioTrackId: trackId,
        words,
      });

      cues.push({
        id: `s${num}-cue-hl-${sIdx + 1}`,
        atMs: timelineCursorMs,
        action: 'highlight-sentence',
        sentenceId: sentDraft.id,
      });
      cues.push({
        id: `s${num}-cue-audio-${sIdx + 1}`,
        atMs: timelineCursorMs + 60,
        action: 'play-audio',
        audioTrackId: trackId,
      });

      if (sIdx === 0 && motion.characters[0]) {
        cues.push({
          id: `s${num}-cue-char-action`,
          atMs: timelineCursorMs + 280,
          action: 'set-character-state',
          characterId: motion.characters[0].id,
          state: 'action',
        });
      }

      timelineCursorMs += durationMs + 180;
    }

    // 2. Foley SFX track for the spread
    const sfxTrackId = `audio-s${num}-sfx`;
    const sfxRes = await adapter.generateSound({
      kind: 'sfx',
      prompt: draft.foleyCueDescriptions[0] ?? `Playful paper pop-up sound for ${draft.title}`,
      estimatedDurationMs: 650,
    });
    const sfxRelPath = `assets/audio/${sfxTrackId}.${sfxRes.extension}`;
    const sfxPublicSrc = `/books/${storyBible.slug}/${sfxRelPath}`;

    generatedAssets.push({
      trackId: sfxTrackId,
      role: 'sfx',
      relativePath: sfxRelPath,
      publicSrc: sfxPublicSrc,
      durationMs: sfxRes.durationMs,
      provider: sfxRes.provider,
      model: sfxRes.model,
      mimeType: sfxRes.mimeType,
      offlineFallback: sfxRes.offlineFallback,
      buffer: sfxRes.buffer,
    });

    audioTracks.push({
      id: sfxTrackId,
      role: 'sfx',
      src: sfxPublicSrc,
      durationMs: sfxRes.durationMs,
      volume: 0.78,
      loop: false,
    });

    if (motion.mechanisms[0]) {
      cues.push({
        id: `s${num}-cue-mech`,
        atMs: Math.max(120, Math.round(timelineCursorMs * 0.45)),
        action: 'trigger-mechanism',
        mechanismId: motion.mechanisms[0].id,
        targetProgress: 0.85,
        durationMs: 650,
      });
    }

    // 3. Single-word pronunciation audio for hotspots
    const hotspots: HotspotSpec[] = [];
    for (let hIdx = 0; hIdx < motion.hotspots.length; hIdx++) {
      const hs = motion.hotspots[hIdx]!;
      const wordTrackId = `audio-s${num}-word-${hIdx + 1}`;
      const wordSpeech = await adapter.generateSpeech({
        kind: 'word',
        text: hs.spokenWord,
        estimatedDurationMs: 550,
      });
      const wordRelPath = `assets/audio/${wordTrackId}.${wordSpeech.extension}`;
      const wordPublicSrc = `/books/${storyBible.slug}/${wordRelPath}`;

      generatedAssets.push({
        trackId: wordTrackId,
        role: 'word-pronunciation',
        relativePath: wordRelPath,
        publicSrc: wordPublicSrc,
        durationMs: wordSpeech.durationMs,
        provider: wordSpeech.provider,
        model: wordSpeech.model,
        mimeType: wordSpeech.mimeType,
        offlineFallback: wordSpeech.offlineFallback,
        buffer: wordSpeech.buffer,
      });

      audioTracks.push({
        id: wordTrackId,
        role: 'word-pronunciation',
        src: wordPublicSrc,
        durationMs: wordSpeech.durationMs,
        volume: 1,
        loop: false,
      });

      hotspots.push({
        ...hs,
        audioTrackId: wordTrackId,
      });
    }

    // 4. Interactive task prompt audio
    const promptTrackId = `audio-s${num}-prompt`;
    const promptSpeech = await adapter.generateSpeech({
      kind: 'dialogue',
      text: draft.interactiveTask.promptText,
      estimatedDurationMs: 1200,
    });
    const promptRelPath = `assets/audio/${promptTrackId}.${promptSpeech.extension}`;
    const promptPublicSrc = `/books/${storyBible.slug}/${promptRelPath}`;

    generatedAssets.push({
      trackId: promptTrackId,
      role: 'narration',
      relativePath: promptRelPath,
      publicSrc: promptPublicSrc,
      durationMs: promptSpeech.durationMs,
      provider: promptSpeech.provider,
      model: promptSpeech.model,
      mimeType: promptSpeech.mimeType,
      offlineFallback: promptSpeech.offlineFallback,
      buffer: promptSpeech.buffer,
    });

    audioTracks.push({
      id: promptTrackId,
      role: 'narration',
      src: promptPublicSrc,
      durationMs: promptSpeech.durationMs,
      volume: 1,
      loop: false,
    });

    const interactiveTask: InteractiveTaskSpec = {
      id: draft.interactiveTask.id,
      mode: 'interactive-task',
      kind: draft.interactiveTask.kind,
      promptText: draft.interactiveTask.promptText,
      promptAudioTrackId: promptTrackId,
      targetIds: draft.interactiveTask.targetIds,
      successMessage: draft.interactiveTask.successMessage,
      hintText: draft.interactiveTask.hintText,
      maxAttempts: 3,
    };

    const totalDurationMs = Math.max(1200, timelineCursorMs + 300);
    const autoPlayTimeline: TimelineSpec = {
      totalDurationMs,
      autoAdvanceOnComplete: true,
      cues: cues.sort((a, b) => a.atMs - b.atMs),
    };

    spreads.push({
      spreadIndex: i,
      spreadId: draft.id,
      sentences,
      audioTracks,
      autoPlayTimeline,
      interactiveTask,
      hotspots,
      generatedAssets,
    });
  }

  const pkg: AudioTimelinePackage = {
    provider,
    bgmAsset,
    spreads,
    qa: {
      passed: false,
      stage: 'audio-timeline-studio',
      errors: [],
      warnings: [],
      metrics: {},
    },
  };

  const qa = validateAudioTimeline(pkg, popupMotion);
  pkg.qa = qa;
  if (!qa.passed) {
    throw new Error(
      `Stage 4 (audio-timeline-studio) QA failed: ${qa.errors.join(' | ')}`,
    );
  }

  return pkg;
}
