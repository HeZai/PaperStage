import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/rabbit-on-the-wall/atlas.json';
import { Diorama } from '../../diorama.ts';
import { rabbitOnTheWall } from '../rabbitOnTheWall.ts';

/** 纯英文禁令正则：禁止汉字、注音、中文全角标点、带声调拼音字母与 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_DIR = join(import.meta.dirname, '../../../../../public');
const BOOK_DIR = join(PUBLIC_DIR, 'stage-books/rabbit-on-the-wall');

function normalizeVoiceText(text: string): string {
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

function pose(set: Diorama<string>): number[] {
  set.root.updateMatrixWorld();
  const result: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) result.push(...obj.matrixWorld.elements);
  });
  return result;
}

describe('Rabbit on the Wall — manifest, audio contract & 7 deterministic 3D shadow-play dioramas', () => {
  const bookRaw = readFileSync(join(BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(BOOK_DIR, 'voice.json'), 'utf8')) as {
    wordStarts: Record<string, number[]>;
    clips: Record<string, [number, number]>;
    texts: Record<string, string>;
    dialogues: { id: string; speaker: string; text: string }[];
  };
  const sfxJson = JSON.parse(readFileSync(join(BOOK_DIR, 'sfx.json'), 'utf8')) as {
    clips: Record<string, [number, number]>;
  };
  const manifest: BookManifest = StageManifestSchema.parse(JSON.parse(bookRaw));

  it('passes StageManifestSchema with 100% pure English and exact voice.json word timing alignment', () => {
    expect(bookRaw).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('rabbit-on-the-wall');
    expect(manifest.title).toBe('Rabbit on the Wall');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    const expectedSpreadIds = [
      'lamp-click',
      'shadow-hop',
      'big-rabbit',
      'tiny-rabbit',
      'moonlit-wall',
      'quilt-snuggle',
    ];
    const expectedKeywords = ['lamp', 'rabbit', 'big', 'tiny', 'where', 'quilt'];
    const expectedTexts = [
      'Click! On goes the lamp!',
      'A rabbit hops onto the wall.',
      'Closer to the lamp. Big rabbit!',
      'Closer to the wall. Tiny rabbit!',
      'Click! Where did Rabbit go?',
      'Rabbit snuggles under the quilt, too!',
    ];

    expect(manifest.spreads.map((s) => s.id)).toEqual(expectedSpreadIds);

    for (const [i, spread] of manifest.spreads.entries()) {
      const enKey = `en${i + 1}`;
      const sentence = spread.sentences[0]!;
      expect(sentence.text).toBe(expectedTexts[i]);
      expect(sentence.audioTrackId).toBe(enKey);

      // 核对逐词 startMs 与 voice.json wordStarts 完全一致
      const expectedStarts = voiceJson.wordStarts[enKey]!;
      expect(sentence.words.map((w) => w.startMs)).toEqual(expectedStarts);
      expect(sentence.words.at(-1)!.endMs).toBe(voiceJson.clips[enKey]![1]);

      // 核对重点词已标注
      const targetWord = sentence.words.find((w) => w.isTargetVocabulary);
      expect(targetWord?.word.toLowerCase().replace(/[^a-z]/g, '')).toBe(expectedKeywords[i]);

      // 核对所有音轨切片均与 voice.json 一致
      for (const track of spread.audioTracks) {
        expect(track.src).toBe('/stage-books/rabbit-on-the-wall/voice.mp3');
        const clip = voiceJson.clips[track.id];
        expect(clip, `voice.json 缺少音频切片 ${track.id}`).toBeDefined();
        expect(track.startMs).toBe(clip![0]);
        expect(track.durationMs).toBe(clip![1]);
      }

      // 核对任务提示与鼓励语精确命中 voice.json texts 反向索引
      const task = spread.interactiveTask!;
      expect(voiceJson.texts[normalizeVoiceText(task.promptText)]).toBe(`prompt-${i + 1}`);
      expect(voiceJson.texts[normalizeVoiceText(task.successMessage)]).toBe(`success-${i + 1}`);

      // 核对角色对话严格来自 voice.json dialogues[]
      const char = spread.characters[0]!;
      const dialogue = rabbitOnTheWall.getCharacterDialogue!(char.id, i, spread);
      expect(dialogue).toBeDefined();
      expect(dialogue!.line).not.toMatch(DISALLOWED_PRINT);
      expect(voiceJson.dialogues.some((d) => d.text === dialogue!.line)).toBe(true);
      expect(sfxJson.clips[dialogue!.sfx]).toBeDefined();
    }
  });

  it('references valid audio files, all 12 approved atlas sprites, and triggers per-spread SFX', () => {
    const audio = rabbitOnTheWall.audio!;
    for (const rel of [audio.bgmUrl, audio.sfxUrl, audio.sfxManifestUrl, audio.voiceUrl, audio.voiceManifestUrl]) {
      const fullPath = join(PUBLIC_DIR, rel.replace(/^\//, ''));
      expect(existsSync(fullPath), `缺少音频文件 ${fullPath}`).toBe(true);
    }

    const usedSprites = new Set<string>();
    const emittedEffects: string[] = [];
    const expectedEffects = [
      'p1-lamp-on',
      'p2-shadow-hop',
      'p3-big',
      'p4-tiny',
      'p5-lamp-off',
      'p6-quilt',
    ];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const recipe = rabbitOnTheWall.planSpread(manifest, index);
      const set = new Diorama<string>(
        index,
        recipe.floor,
        recipe.spread,
        (source) => {
          if (typeof source === 'string') {
            expect(rabbitOnTheWall.atlas[source], `未知精灵键 ${source}`).toBeDefined();
            usedSprites.add(source);
          }
          return undefined;
        },
        undefined,
        recipe.lighting,
      );
      set.onEffect = (id) => emittedEffects.push(id);
      recipe.build(set);

      if (index >= 0) {
        const mech = recipe.spread!.mechanisms[0]!;
        set.step(0, 0, 1, { [mech.id]: 0 }, null, true);
        set.step(0.5, 1 / 60, 1, { [mech.id]: 1 }, null, true);
      }
      set.dispose();
    }

    // 全部 12 个精灵均在 7 个场景中使用
    expect([...usedSprites].sort()).toEqual(Object.keys(atlasJson.sprites).sort());
    // 6 页全部触发对应专属 SFX 且均在 sfx.json 中存在
    expect(emittedEffects).toEqual(expectedEffects);
    for (const sfxId of emittedEffects) {
      expect(sfxJson.clips[sfxId], `sfx.json 缺少 ${sfxId}`).toBeDefined();
    }
  });

  it('builds 7 deterministic, drift-free, NaN-free 3D shadow-play dioramas with clean disposal', () => {
    for (let index = -1; index < manifest.spreads.length; index++) {
      const build = () => {
        const recipe = rabbitOnTheWall.planSpread(manifest, index);
        const set = new Diorama<string>(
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

      const set = build();
      expect(set.handles.size).toBeGreaterThanOrEqual(3);

      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);
      const startDusk = set.dusk;

      // 推动机关至 0.67 与 1.0 验证显著 3D 变换与冷暖光影切换
      const spread = manifest.spreads[index];
      if (spread) {
        for (const mech of spread.mechanisms) {
          expect(set.handles.has(mech.id)).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const mid = pose(set);
          expect(mid.every(Number.isFinite)).toBe(true);
          expect(mid).not.toEqual(start);
        }

        const openAll = Object.fromEntries(spread.mechanisms.map((m) => [m.id, 1]));
        set.step(0, 0, 1, openAll, null, true);
        if (index === 0) {
          // P1 开灯后 dusk 从暮蓝骤降至暖橙
          expect(startDusk).toBeGreaterThan(0.8);
          expect(set.dusk).toBeLessThan(0.15);
        }
        if (index === 4) {
          // P5 关灯后 dusk 从暖橙骤升至月蓝
          expect(startDusk).toBeLessThan(0.15);
          expect(set.dusk).toBeGreaterThan(0.85);
        }
      }

      // 连续跑 720 帧与全新实例直跳第 12 秒逐矩阵完全一致（零漂移）
      const allOpen = Object.fromEntries((spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = build();
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与合书压平
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // 彻底释放资源
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }
  });
});
