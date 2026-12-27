import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import { Diorama } from '../../diorama.ts';
import { cloudBakery } from '../cloudBakery.ts';

/** 纯英文禁令正则：严禁任何汉字、注音、中文全角标点、带声调拼音及 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_ROOT = join(import.meta.dirname, '../../../../../public');
const BOOK_DIR = join(PUBLIC_ROOT, 'stage-books/cloud-bakery');
const ATLAS_PATH = join(PUBLIC_ROOT, 'paper/books/cloud-bakery/atlas.json');

interface VoiceIndex {
  audio: string;
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxIndex {
  audio: string;
  clips: Record<string, [number, number]>;
}

const EXPECTED_SPRITES = [
  'bunny-wave',
  'bunny-knead',
  'bunny-amazed',
  'bunny-mitts',
  'cloud-dough',
  'blue-bowl',
  'dough-tower',
  'oven-brick',
  'cloud-bun',
  'bun-tray',
  'bluebird',
  'bakery-flowers',
] as const;

const EXPECTED_PAGE_SFX = [
  'p1-shutters',
  'p2-knead',
  'p3-grow',
  'p4-oven',
  'p5-float',
  'p6-birds',
] as const;

/** 提取当前场景所有可见网格的世界变换矩阵快照 */
function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const out: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) out.push(...obj.matrixWorld.elements);
  });
  return out;
}

describe('The Cloud Bakery (cloud-bakery) — manifest, audio alignment, sprites & 7 deterministic dioramas', () => {
  const manifestRaw = readFileSync(join(BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(BOOK_DIR, 'voice.json'), 'utf8')) as VoiceIndex;
  const sfxJson = JSON.parse(readFileSync(join(BOOK_DIR, 'sfx.json'), 'utf8')) as SfxIndex;
  const atlasJson = JSON.parse(readFileSync(ATLAS_PATH, 'utf8')) as {
    sheets: Record<string, { path: string }>;
    sprites: Record<string, { sheet: string; x: number; y: number; w: number; h: number }>;
  };
  const manifest: BookManifest = StageManifestSchema.parse(JSON.parse(manifestRaw));

  it('passes StageManifestSchema with 100% pure English and zero guide/Chinese/pinyin', () => {
    expect(manifestRaw).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('cloud-bakery');
    expect(manifest.title).toBe('The Cloud Bakery');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    expect(manifest.spreads.map((s) => s.id)).toEqual([
      'bakery-shutters',
      'knead-cloud',
      'growing-dough',
      'oven-ding',
      'floating-buns',
      'sky-breakfast',
    ]);

    // 校验 6 页重点词严格覆盖故事核心词汇
    const targetVocab = manifest.spreads.map((spread) =>
      spread.sentences
        .flatMap((s) => s.words)
        .filter((w) => w.isTargetVocabulary)
        .map((w) => w.word.toLowerCase().replace(/[^a-z]/g, '')),
    );
    expect(targetVocab).toEqual([
      ['bakery'],
      ['cloud'],
      ['grows', 'grows'],
      ['bread'],
      ['float'],
      ['breakfast'],
    ]);
  });

  it('aligns all narration, prompt, word timings and character dialogues with voice.json and sfx.json', () => {
    manifest.spreads.forEach((spread, i) => {
      const pageNum = i + 1;
      const enKey = `en${pageNum}`;
      const promptKey = `prompt-${pageNum}`;
      const [enStart, enDur] = voiceJson.clips[enKey]!;
      const [promptStart, promptDur] = voiceJson.clips[promptKey]!;

      const trackMap = new Map(spread.audioTracks.map((t) => [t.id, t]));
      expect(trackMap.get(enKey)).toMatchObject({
        role: 'narration',
        src: voiceJson.audio,
        startMs: enStart,
        durationMs: enDur,
      });
      expect(trackMap.get(promptKey)).toMatchObject({
        role: 'narration',
        src: voiceJson.audio,
        startMs: promptStart,
        durationMs: promptDur,
      });
      expect(spread.interactiveTask?.promptAudioTrackId).toBe(promptKey);

      // 校验逐词时间戳严格对齐 voice.json wordStarts，且每个词音轨均命中 voice.json clips
      const sentence = spread.sentences[0]!;
      const expectedStarts = voiceJson.wordStarts[enKey]!;
      expect(sentence.words.map((w) => w.startMs)).toEqual(expectedStarts);
      expect(sentence.words.at(-1)?.endMs).toBe(enDur);

      for (const w of sentence.words) {
        expect(w.audioTrackId).toBeDefined();
        const clip = voiceJson.clips[w.audioTrackId!];
        expect(clip, `voice.json 缺少 ${w.audioTrackId}`).toBeDefined();
        expect(trackMap.get(w.audioTrackId!)).toMatchObject({
          role: 'word-pronunciation',
          src: voiceJson.audio,
          startMs: clip![0],
          durationMs: clip![1],
        });
      }
    });

    // 校验角色点读对话与 voice.json dialogues[] 及 sfx.json 精确匹配
    const validLines = new Set(voiceJson.dialogues.map((d) => d.text));
    for (const spread of manifest.spreads) {
      for (const ch of spread.characters) {
        const cue = cloudBakery.getCharacterDialogue?.(ch.id, spread.index, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(validLines.has(cue!.line), `角色台词 "${cue!.line}" 不在 voice.json dialogues[] 中`).toBe(true);
        expect(sfxJson.clips[cue!.sfx], `sfx.json 缺少角色音效 ${cue!.sfx}`).toBeDefined();
      }
    }
  });

  it('loads all 12 approved atlas sprites, uses every sprite across scenes, and passes 7-diorama determinism + zero-leak dispose', () => {
    expect(Object.keys(cloudBakery.atlas).sort()).toEqual([...EXPECTED_SPRITES].sort());
    expect(cloudBakery.sheets).toEqual({ 'sheet-1': atlasJson.sheets['sheet-1']!.path });

    const usedSprites = new Set<string>();

    for (let index = -1; index < manifest.spreads.length; index++) {
      const buildOne = () => {
        const recipe = cloudBakery.planSpread(manifest, index);
        expect(recipe.sheets).toContain('sheet-1');
        expect(recipe.customEnvironment).toBe(true);
        const set = new Diorama(
          index,
          recipe.floor,
          recipe.spread,
          (source) => {
            if (typeof source === 'string') {
              expect(cloudBakery.atlas[source], `未知精灵键 "${source}"`).toBeDefined();
              usedSprites.add(source);
            }
            return undefined;
          },
          undefined,
          recipe.lighting,
        );
        recipe.build(set);
        return set;
      };

      const set = buildOne();
      expect(set.handles.size).toBeGreaterThan(0);

      // 校验首帧零 NaN 且机关触发能驱动 3D 变换与专属 SFX
      set.step(0, 0, 1, {}, null, true);
      const startPose = pose(set);
      expect(startPose.length).toBeGreaterThan(0);
      expect(startPose.every(Number.isFinite)).toBe(true);

      const emittedSfx: string[] = [];
      set.onEffect = (sound) => emittedSfx.push(sound);

      if (index >= 0) {
        const spread = manifest.spreads[index]!;
        for (const mech of spread.mechanisms) {
          expect(set.handles.has(mech.id)).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const movedPose = pose(set);
          expect(movedPose.every(Number.isFinite)).toBe(true);
          expect(movedPose).not.toEqual(startPose);
        }
        const expectedSfx = EXPECTED_PAGE_SFX[index]!;
        expect(emittedSfx).toContain(expectedSfx);
        expect(sfxJson.clips[expectedSfx]).toBeDefined();
      }

      // 校验 720 帧连续步进与直跳第 12 秒逐矩阵完全一致（零帧间累加漂移）
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildOne();
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与收折压平
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(startPose);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 彻底释放场景树无残留泄漏
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
      expect(set.handles.size).toBe(0);
    }

    // 确认本书全部 12 个已过审原画风精灵在 7 个场景中全部得到使用
    expect([...usedSprites].sort()).toEqual([...EXPECTED_SPRITES].sort());
  });
});
