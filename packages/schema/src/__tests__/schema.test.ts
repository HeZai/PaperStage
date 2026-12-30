import { describe, expect, it } from 'vitest';
import {
  BookManifestSchema,
  CharacterSpecSchema,
  InteractiveTaskSpecSchema,
  MechanismSpecSchema,
  parseBookManifest,
  safeParseBookManifest,
  TimelineSpecSchema,
} from '../index.ts';

function createValidManifest() {
  return {
    schemaVersion: '1.0.0' as const,
    id: 'pips-honey-picnic',
    title: "Pip's Honey Picnic",
    subtitle: 'A sunny pop-up adventure',
    author: 'PaperStage Studio',
    illustrator: 'Warm Cream Atelier',
    locale: 'en-US',
    englishLevel: {
      ortStage: 2,
      cefr: 'Pre-A1' as const,
      lexileRange: 'BR-150L',
    },
    targetAge: { min: 5, max: 7 },
    theme: {
      aesthetic: 'warm-healing-cream',
      backgroundHex: '#FAF5EB',
      paperHex: '#FBF6EC',
      primaryAccentHex: '#E5954E',
      secondaryAccentHex: '#6F9272',
      inkHex: '#4A382B',
    },
    supportedModes: ['auto-read', 'point-and-read', 'interactive-task'] as const,
    cover: {
      title: "Pip's Honey Picnic",
      subtitle: 'Tap to open the pop-up meadow',
      coverColor: '#E9B374',
      spineColor: '#C9864A',
      foilColor: '#FFF8EB',
      ctaLabel: 'Open Book',
    },
    spreads: [
      {
        index: 0,
        id: 'spread-1-cottage',
        title: 'Sunny Cottage Morning',
        leftPageColor: '#FBF4E4',
        rightPageColor: '#FBF4E4',
        sceneLayers: [
          {
            id: 'layer-bg-1',
            name: 'Morning Hills',
            side: 'center' as const,
            depthOrder: 0,
            zOffset: -0.2,
            fallbackColor: '#D6E4C8',
          },
        ],
        mechanisms: [
          {
            id: 'mech-vfold-cottage',
            type: 'v-fold' as const,
            label: 'Pip Cottage',
            side: 'center' as const,
            position: [0, 0, -0.15] as [number, number, number],
            foldAngleDeg: 90,
            creaseOffset: 0,
            width: 1.5,
            height: 1.2,
            depth: 0.9,
            anchor: [0, 0] as [number, number],
            color: '#F2C994',
          },
        ],
        characters: [
          {
            id: 'char-pip',
            name: 'Pip the Bear',
            side: 'left' as const,
            position: [-0.8, 0, 0.3] as [number, number, number],
            scale: 1,
            initialState: 'idle' as const,
            states: {
              idle: {
                format: 'rgb-alpha-stacked-mp4' as const,
                codec: 'h264' as const,
                alphaLayout: 'top-bottom' as const,
                src: '/assets/pip-idle-stacked.mp4',
                fps: 24,
                durationMs: 2400,
                loop: true,
              },
              action: {
                format: 'rgb-alpha-stacked-mp4' as const,
                codec: 'h264' as const,
                alphaLayout: 'top-bottom' as const,
                src: '/assets/pip-wave-stacked.mp4',
                fps: 24,
                durationMs: 1600,
                loop: false,
              },
            },
          },
        ],
        hotspots: [
          {
            id: 'hs-honey-jar',
            label: 'Honey Jar',
            spokenWord: 'honey',
            side: 'right' as const,
            position: [0.9, 0.2, 0.2] as [number, number, number],
            hitRadius: 0.4,
            linkedMechanismId: 'mech-vfold-cottage',
          },
        ],
        sentences: [
          {
            id: 'sent-1',
            text: 'Pip packs a sweet honey jar.',
            words: [
              { word: 'Pip', startMs: 0, endMs: 420, isTargetVocabulary: false },
              { word: 'packs', startMs: 440, endMs: 850, isTargetVocabulary: true },
              { word: 'a', startMs: 860, endMs: 1000, isTargetVocabulary: false },
              { word: 'sweet', startMs: 1020, endMs: 1450, isTargetVocabulary: true },
              { word: 'honey', startMs: 1470, endMs: 1920, isTargetVocabulary: true },
              { word: 'jar.', startMs: 1940, endMs: 2350, isTargetVocabulary: true },
            ],
          },
        ],
        audioTracks: [
          {
            id: 'audio-narration-1',
            role: 'narration' as const,
            src: '/audio/spread-1.mp3',
            durationMs: 2500,
            volume: 1,
            loop: false,
          },
        ],
        autoPlayTimeline: {
          totalDurationMs: 3200,
          autoAdvanceOnComplete: false,
          cues: [
            { id: 'cue-1', atMs: 0, action: 'highlight-sentence' as const, sentenceId: 'sent-1' },
            { id: 'cue-2', atMs: 100, action: 'play-audio' as const, audioTrackId: 'audio-narration-1' },
            { id: 'cue-3', atMs: 500, action: 'set-character-state' as const, characterId: 'char-pip', state: 'action' as const },
          ],
        },
        interactiveTask: {
          id: 'task-1',
          mode: 'interactive-task' as const,
          kind: 'tap-hotspot' as const,
          promptText: 'Tap the sweet honey jar!',
          targetIds: ['hs-honey-jar'],
          successMessage: 'Yum! You found the honey jar!',
          maxAttempts: 3,
        },
      },
    ],
  };
}

describe('@paperstage/schema', () => {
  it('parses a complete, valid BookManifest', () => {
    const manifest = parseBookManifest(createValidManifest());
    expect(manifest.id).toBe('pips-honey-picnic');
    expect(manifest.spreads).toHaveLength(1);
    expect(manifest.englishLevel.ortStage).toBe(2);
    expect(manifest.spreads[0]?.mechanisms[0]?.type).toBe('v-fold');
  });

  it('keeps theatre timing and audio IDs while dropping obsolete annotations', () => {
    const source = createValidManifest();
    const stage = source.spreads[0]!;
    Object.assign(stage.sentences[0]!, {
      translation: '皮普带着蜂蜜。', pinyin: ['pí', 'pǔ', 'dài', 'zhe', 'fēng', 'mì'],
      audioTrackId: stage.audioTracks[0]!.id,
    });
    const spread = parseBookManifest(source).spreads[0]!;
    expect(spread.sentences[0]!.audioTrackId).toBe(stage.audioTracks[0]!.id);
    expect(spread.sentences[0]).not.toHaveProperty('translation');
    expect(spread.sentences[0]).not.toHaveProperty('pinyin');
    expect(spread.audioTracks).toEqual(stage.audioTracks);
    expect(spread.autoPlayTimeline).toEqual(stage.autoPlayTimeline);
  });

  it('validates all 6 parametric mechanism types via discriminated union', () => {
    const mechanisms = [
      {
        id: 'm1',
        type: 'v-fold',
        label: 'Hill V-Fold',
        position: [0, 0, 0],
        foldAngleDeg: 90,
        width: 1.2,
        height: 1.0,
        depth: 0.8,
      },
      {
        id: 'm2',
        type: 'parallel-box',
        label: 'Picnic Basket',
        position: [0.6, 0, 0.2],
        width: 0.9,
        height: 0.6,
        depth: 0.7,
        strutLength: 0.6,
      },
      {
        id: 'm3',
        type: 'flap',
        label: 'Bush Peek Flap',
        position: [-0.8, 0, 0.4],
        hingeEdge: 'left',
        width: 0.7,
        height: 0.7,
        maxOpenAngleDeg: 140,
      },
      {
        id: 'm4',
        type: 'pull-tab',
        label: 'Bee Pull Tab',
        position: [1.1, 0, 0.1],
        direction: 'right',
        travelDistance: 0.5,
        tabWidth: 0.3,
        tabHeight: 0.25,
      },
      {
        id: 'm5',
        type: 'wheel',
        label: 'Weather Wheel',
        position: [0.7, 0, -0.5],
        radius: 0.55,
        segments: 4,
      },
      {
        id: 'm6',
        type: 'accordion-bridge',
        label: 'Meadow Bridge',
        position: [0, 0, 0.1],
        folds: 5,
        spanWidth: 2.2,
        bridgeDepth: 0.6,
        archHeight: 0.45,
        leftAnchor: [-1.1, 0.1],
        rightAnchor: [1.1, 0.1],
      },
    ];

    for (const mech of mechanisms) {
      const result = MechanismSpecSchema.safeParse(mech);
      expect(result.success).toBe(true);
    }
  });

  it('rejects a mechanism with invalid unfoldStart >= unfoldEnd', () => {
    const res = MechanismSpecSchema.safeParse({
      id: 'm-bad',
      type: 'v-fold',
      label: 'Bad Fold',
      position: [0, 0, 0],
      foldAngleDeg: 90,
      width: 1,
      height: 1,
      depth: 1,
      unfoldStart: 0.8,
      unfoldEnd: 0.5,
    });
    expect(res.success).toBe(false);
  });

  it('rejects unknown mechanism type', () => {
    const res = MechanismSpecSchema.safeParse({
      id: 'm-unknown',
      type: 'origami-dragon',
      label: 'Unknown',
      position: [0, 0, 0],
    });
    expect(res.success).toBe(false);
  });

  it('validates CharacterSpec RGB+Alpha stacked H.264 MP4 states and rejects missing initialState asset', () => {
    const badChar = CharacterSpecSchema.safeParse({
      id: 'char-1',
      name: 'Pip',
      position: [0, 0, 0],
      initialState: 'story-sequence',
      states: {
        idle: {
          format: 'rgb-alpha-stacked-mp4',
          codec: 'h264',
          src: '/pip-idle.mp4',
          durationMs: 2000,
        },
      },
    });
    expect(badChar.success).toBe(false);

    const wrongCodec = CharacterSpecSchema.safeParse({
      id: 'char-2',
      name: 'Pip',
      position: [0, 0, 0],
      initialState: 'idle',
      states: {
        idle: {
          format: 'rgb-alpha-stacked-mp4',
          codec: 'vp9',
          src: '/pip-idle.webm',
          durationMs: 2000,
        },
      },
    });
    expect(wrongCodec.success).toBe(false);
  });

  it('rejects manifest with non-sequential spread indices or duplicate spread IDs', () => {
    const manifest = createValidManifest();
    manifest.spreads.push({
      ...manifest.spreads[0]!,
      index: 5, // should be 1
      id: 'spread-2',
    });

    const res = safeParseBookManifest(manifest);
    expect(res.success).toBe(false);

    const dupManifest = createValidManifest();
    dupManifest.spreads.push({
      ...dupManifest.spreads[0]!,
      index: 1,
      id: dupManifest.spreads[0]!.id, // duplicate id
    });
    expect(safeParseBookManifest(dupManifest).success).toBe(false);
  });

  it('rejects inverted targetAge or invalid word timestamps', () => {
    const manifest = createValidManifest();
    manifest.targetAge = { min: 8, max: 5 };
    expect(BookManifestSchema.safeParse(manifest).success).toBe(false);

    const badWordManifest = createValidManifest();
    badWordManifest.spreads[0]!.sentences[0]!.words[0] = {
      word: 'Pip',
      startMs: 500,
      endMs: 400,
      isTargetVocabulary: false,
    };
    expect(safeParseBookManifest(badWordManifest).success).toBe(false);
  });

  it('validates TimelineSpec and InteractiveTaskSpec independently', () => {
    const timeline = TimelineSpecSchema.safeParse({
      totalDurationMs: 4000,
      cues: [
        { id: 'c1', atMs: 0, action: 'trigger-mechanism', mechanismId: 'm1', targetProgress: 1, durationMs: 800 },
        { id: 'c2', atMs: 1200, action: 'pause', durationMs: 500 },
      ],
    });
    expect(timeline.success).toBe(true);

    const task = InteractiveTaskSpecSchema.safeParse({
      id: 't1',
      kind: 'pull-mechanism',
      promptText: 'Pull the tab to wake the bees!',
      targetIds: ['mech-tab'],
      successMessage: 'Buzz! Buzz!',
    });
    expect(task.success).toBe(true);
  });
});
