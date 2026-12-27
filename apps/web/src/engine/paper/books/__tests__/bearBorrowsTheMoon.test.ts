import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/bear-borrows-the-moon/atlas.json';
import { Diorama } from '../../diorama.ts';
import { bearBorrowsTheMoon } from '../bearBorrowsTheMoon.ts';

/** 禁止出现汉字、注音、中文全角标点、带声调拼音字母以及 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_DIR = join(import.meta.dirname, '../../../../../public');
const STAGE_BOOK_DIR = join(PUBLIC_DIR, 'stage-books/bear-borrows-the-moon');

interface VoiceManifest {
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  texts: Record<string, string>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxManifest {
  clips: Record<string, [number, number]>;
}

function normalizeText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replaceAll('‘', "'")
    .replaceAll('“', '')
    .replaceAll('”', '')
    .replace(/[?!.,";:…—–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const elements: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) elements.push(...obj.matrixWorld.elements);
  });
  return elements;
}

describe('Bear Borrows the Moon — 3D Pop-Up Book', () => {
  const bookRaw = readFileSync(join(STAGE_BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'voice.json'), 'utf8')) as VoiceManifest;
  const sfxJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'sfx.json'), 'utf8')) as SfxManifest;
  const manifest = StageManifestSchema.parse(JSON.parse(bookRaw));

  it('validates StageManifestSchema with 100% pure English and complete voice.json alignment', () => {
    expect(bookRaw).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('bear-borrows-the-moon');
    expect(manifest.title).toBe('Bear Borrows the Moon');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    const expectedSpreadIds = [
      'dark-hollow',
      'borrow-moon',
      'pond-scoop',
      'moon-bowl',
      'tiptoe-path',
      'good-night',
    ];
    const expectedFocusWords = ['dark', 'moon', 'water', 'bowl', 'wobbles', 'night'];
    const expectedMechanismTypes = ['flap', 'pull-tab', 'v-fold', 'wheel', 'accordion-bridge', 'parallel-box'];

    manifest.spreads.forEach((spread, idx) => {
      expect(spread.index).toBe(idx);
      expect(spread.id).toBe(expectedSpreadIds[idx]);
      expect(spread.mechanisms[0]?.type).toBe(expectedMechanismTypes[idx]);

      const sentence = spread.sentences[0]!;
      const enKey = `en${idx + 1}`;
      const [clipStart, clipDur] = voiceJson.clips[enKey]!;
      const starts = voiceJson.wordStarts[enKey]!;

      // 校验逐词时间戳严格对齐 voice.json 的 wordStarts 与切片总时长
      expect(sentence.words).toHaveLength(starts.length);
      expect(sentence.words.map((w) => w.startMs)).toEqual(starts);
      expect(sentence.words.at(-1)?.endMs).toBe(clipDur);
      expect(voiceJson.texts[normalizeText(sentence.text)]).toBe(enKey);

      // 校验重点词高亮覆盖每页目标英文词
      const vocabWords = sentence.words
        .filter((w) => w.isTargetVocabulary)
        .map((w) => normalizeText(w.word));
      expect(vocabWords).toContain(expectedFocusWords[idx]);

      // 校验本页音频轨道切片偏移与时长与 voice.json 100% 吻合
      const narrationTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(narrationTrack).toMatchObject({
        role: 'narration',
        src: '/stage-books/bear-borrows-the-moon/voice.mp3',
        startMs: clipStart,
        durationMs: clipDur,
      });

      const promptKey = `prompt-${idx + 1}`;
      const [pStart, pDur] = voiceJson.clips[promptKey]!;
      expect(spread.interactiveTask?.promptAudioTrackId).toBe(promptKey);
      expect(spread.audioTracks.find((t) => t.id === promptKey)).toMatchObject({
        startMs: pStart,
        durationMs: pDur,
      });
      expect(voiceJson.texts[normalizeText(spread.interactiveTask!.promptText)]).toBe(promptKey);
      expect(voiceJson.texts[normalizeText(spread.interactiveTask!.successMessage)]).toBe(
        `success-${idx + 1}`,
      );

      for (const word of sentence.words) {
        expect(word.audioTrackId).toBeDefined();
        const wordClip = voiceJson.clips[word.audioTrackId!];
        expect(wordClip, `缺少词音切片 ${word.audioTrackId}`).toBeDefined();
        expect(spread.audioTracks.find((t) => t.id === word.audioTrackId)).toMatchObject({
          role: 'word-pronunciation',
          src: '/stage-books/bear-borrows-the-moon/voice.mp3',
          startMs: wordClip![0],
          durationMs: wordClip![1],
        });
      }
    });
  });

  it('uses all 12 approved atlas sprites and matches pure-English character dialogues to voice.json', () => {
    const usedSprites = new Set<string>();
    const dialogueLines = new Set(voiceJson.dialogues.map((d) => d.text));

    for (let index = -1; index < manifest.spreads.length; index++) {
      const recipe = bearBorrowsTheMoon.planSpread(manifest, index);
      const set = new Diorama(
        index,
        recipe.floor,
        recipe.spread,
        (source) => {
          if (typeof source === 'string') {
            expect(bearBorrowsTheMoon.atlas[source], `未知精灵 key: ${source}`).toBeDefined();
            usedSprites.add(source);
          }
          return undefined;
        },
        undefined,
        recipe.lighting,
      );
      recipe.build(set);

      if (recipe.spread) {
        for (const char of recipe.spread.characters) {
          const cue = bearBorrowsTheMoon.getCharacterDialogue?.(char.id, index, recipe.spread);
          expect(cue).toBeDefined();
          expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
          expect(dialogueLines.has(cue!.line), `台词未命中 voice.json: ${cue!.line}`).toBe(true);
          expect(voiceJson.texts[normalizeText(cue!.line)]).toBeDefined();
          expect(sfxJson.clips[cue!.sfx]).toBeDefined();
        }
      }

      set.dispose();
    }

    // 确认 atlas.json 中的全部 12 个已过审精灵都被 3D 场景实际使用
    const allSpriteKeys = Object.keys(atlasJson.sprites).sort();
    expect([...usedSprites].sort()).toEqual(allSpriteKeys);
  });

  it('builds 7 deterministic, drift-free dioramas that trigger per-spread SFX and dispose cleanly', () => {
    const expectedSfx = ['p1-quilt', 'p2-moon', 'p3-splish', 'p4-bowl', 'p5-tiptoe', 'p6-lullaby'];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const buildScene = () => {
        const recipe = bearBorrowsTheMoon.planSpread(manifest, index);
        const set = new Diorama(
          index,
          recipe.floor,
          recipe.spread,
          () => undefined,
          undefined,
          recipe.lighting,
        );
        recipe.build(set);
        return set;
      };

      const set = buildScene();
      const emitted: string[] = [];
      set.onEffect = (id) => emitted.push(id);

      set.step(0, 0, 1, {}, null, true);
      const initial = pose(set);
      expect(initial.length).toBeGreaterThan(0);
      expect(initial.every(Number.isFinite)).toBe(true);

      if (index >= 0) {
        const mech = manifest.spreads[index]!.mechanisms[0]!;
        expect(set.handles.has(mech.id)).toBe(true);

        // 触发机关后验证 3D 形变与专属 SFX 命中 sfx.json
        set.step(0.1, 1 / 60, 1, { [mech.id]: 0.72 }, null, true);
        const moved = pose(set);
        expect(moved.every(Number.isFinite)).toBe(true);
        expect(moved).not.toEqual(initial);
        expect(emitted).toContain(expectedSfx[index]);
        expect(sfxJson.clips[expectedSfx[index]!]).toBeDefined();
      }

      // 720 帧连续推演与直接跳转第 12 秒逐矩阵完全一致（零漂移、零 NaN）
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let frame = 0; frame < 720; frame++) {
        set.step(frame / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildScene();
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与折叠校验
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(initial);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }
  });
});
