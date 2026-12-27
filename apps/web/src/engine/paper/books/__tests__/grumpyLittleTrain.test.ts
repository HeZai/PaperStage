import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/grumpy-little-train/atlas.json';
import { bookRegistry } from '../../bookRegistry.ts';
import { Diorama } from '../../diorama.ts';
import { compose, plan } from '../../scenes.ts';
import { grumpyLittleTrain } from '../grumpyLittleTrain.ts';

/** 纯英文禁令正则：严禁任何汉字、注音、中文全角标点、带声调拼音字母与 pinyin 字样 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const BOOK_DIR = join(import.meta.dirname, '../../../../../public/stage-books/grumpy-little-train');

interface VoiceManifest {
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxManifest {
  clips: Record<string, [number, number]>;
}

/** 采集场景中全部可见网格的世界变换矩阵快照 */
function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const values: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) values.push(...obj.matrixWorld.elements);
  });
  return values;
}

/** 无头构建指定页 Diorama，并验证所有引用的精灵键均已注册在图集内 */
function buildSpreadDiorama(manifest: BookManifest, index: number): Diorama {
  const recipe = grumpyLittleTrain.planSpread(manifest, index);
  const atlas = recipe.atlas ?? grumpyLittleTrain.atlas;
  const set = new Diorama(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        const entry = atlas[source];
        expect(entry, `grumpy-little-train[${index}] 引用了未注册精灵键 "${source}"`).toBeDefined();
        expect(recipe.sheets, `grumpy-little-train[${index}] 缺少图集 "${entry![0]}"`).toContain(entry![0]);
      }
      return undefined;
    },
    undefined,
    recipe.lighting,
  );
  compose(set, plan(manifest, index));
  return set;
}

describe('The Grumpy Little Train (grumpy-little-train) — manifest, audio alignment & 7 dioramas', () => {
  const rawBook = readFileSync(join(BOOK_DIR, 'book.json'), 'utf8');
  const rawVoice = readFileSync(join(BOOK_DIR, 'voice.json'), 'utf8');
  const rawSfx = readFileSync(join(BOOK_DIR, 'sfx.json'), 'utf8');
  const manifest = StageManifestSchema.parse(JSON.parse(rawBook));
  const voice = JSON.parse(rawVoice) as VoiceManifest;
  const sfx = JSON.parse(rawSfx) as SfxManifest;

  it('validates StageManifestSchema with 100% pure English and zero Chinese/pinyin/CJK punctuation', () => {
    expect(rawBook).not.toMatch(DISALLOWED_PRINT);
    expect(rawVoice).not.toMatch(DISALLOWED_PRINT);
    expect(rawSfx).not.toMatch(DISALLOWED_PRINT);

    expect(manifest.id).toBe('grumpy-little-train');
    expect(manifest.title).toBe('The Grumpy Little Train');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    // 校验 6 页独立 spread.id、唯一标题、六大不同机关原语与重点词
    expect(manifest.spreads.map((s) => s.id)).toEqual([
      'red-signal',
      'curvy-track',
      'angry-puffs',
      'slow-breath',
      'long-whooo',
      'butterfly-wait',
    ]);
    expect(manifest.spreads.map((s) => s.mechanisms[0]!.type)).toEqual([
      'flap',
      'accordion-bridge',
      'v-fold',
      'wheel',
      'pull-tab',
      'parallel-box',
    ]);
    expect(
      manifest.spreads.map((s) =>
        s.sentences[0]!.words
          .filter((w) => w.isTargetVocabulary)
          .map((w) => w.word.replace(/[^a-zA-Z']/g, '').toLowerCase()),
      ),
    ).toEqual([['red'], ['go'], ['angry'], ['slow'], ['long'], ['wait']]);
  });

  it('aligns all 6 narrated English sentences, wordStarts, prompts, successes and dialogues with voice.json', () => {
    for (let i = 0; i < 6; i++) {
      const spread = manifest.spreads[i]!;
      const clipId = `en${i + 1}`;
      const [clipStart, clipDur] = voice.clips[clipId]!;
      const expectedStarts = voice.wordStarts[clipId]!;
      const sentence = spread.sentences[0]!;

      expect(sentence.audioTrackId).toBe(clipId);
      const track = spread.audioTracks.find((t) => t.id === clipId);
      expect(track).toBeDefined();
      expect(track!.startMs).toBe(clipStart);
      expect(track!.durationMs).toBe(clipDur);

      expect(sentence.words).toHaveLength(expectedStarts.length);
      expect(sentence.words.map((w) => w.startMs)).toEqual(expectedStarts);
      expect(sentence.words.at(-1)!.endMs).toBe(clipDur);

      // 每个词均有对应 word-* 音轨
      for (const word of sentence.words) {
        expect(word.audioTrackId).toBeDefined();
        expect(voice.clips[word.audioTrackId!]).toBeDefined();
      }

      // 提示语音轨与 voice.json 对齐
      const promptId = `prompt-${i + 1}`;
      expect(spread.interactiveTask?.promptAudioTrackId).toBe(promptId);
      expect(voice.clips[promptId]).toBeDefined();
      expect(voice.clips[`success-${i + 1}`]).toBeDefined();
    }

    // 校验 12 个原画风纯净精灵均已注册
    expect(Object.keys(atlasJson.sprites)).toHaveLength(12);
    for (const key of Object.keys(atlasJson.sprites)) {
      expect(grumpyLittleTrain.atlas[key]).toBeDefined();
    }

    // 校验角色对话严格来自 voice.json dialogues[] 且返回合法 SFX key
    const validDialogues = new Set(voice.dialogues.map((d) => d.text));
    expect(bookRegistry.get('grumpy-little-train')).toBe(grumpyLittleTrain);
    for (let i = 0; i < 6; i++) {
      const spread = manifest.spreads[i]!;
      const cue = grumpyLittleTrain.getCharacterDialogue?.(spread.characters[0]!.id, i, spread);
      expect(cue).toBeDefined();
      expect(validDialogues.has(cue!.line)).toBe(true);
      expect(sfx.clips[cue!.sfx]).toBeDefined();
    }
  });

  it('keeps all 7 dioramas (cover + 6 spreads) deterministic, drift-free, finite and cleanly disposable', () => {
    const expectedSfxBySpread = ['p1-brake', 'p2-track', 'p3-puff', 'p4-inhale', 'p5-whooo', 'p6-butterfly'];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const set = buildSpreadDiorama(manifest, index);
      const emitted: string[] = [];
      set.onEffect = (id) => emitted.push(id);

      expect(set.handles.size, `page ${index} 至少包含 3 个可交互元素`).toBeGreaterThanOrEqual(3);

      // 初始态校验
      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      // 每页核心机关推至 0.67 产生真实 3D 变换并触发对应专属 SFX
      if (index >= 0) {
        const mech = manifest.spreads[index]!.mechanisms[0]!;
        expect(set.handles.has(mech.id)).toBe(true);
        set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
        const moved = pose(set);
        expect(moved.every(Number.isFinite)).toBe(true);
        expect(moved).not.toEqual(start);
        expect(emitted).toContain(expectedSfxBySpread[index]!);
        expect(sfx.clips[expectedSfxBySpread[index]!]).toBeDefined();
      }

      // 连续 720 帧（12 秒）与新建实例直跳第 12 秒矩阵完全一致（零漂移、零 NaN）
      const openState = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let frame = 0; frame < 720; frame++) {
        set.step(frame / 60, 1 / 60, 1, openState, null, true);
      }
      set.step(12, 1 / 60, 1, openState, null, true);
      const after720 = pose(set);
      expect(after720.every(Number.isFinite)).toBe(true);

      const fresh = buildSpreadDiorama(manifest, index);
      fresh.step(12, 1 / 60, 1, openState, null, true);
      expect(after720).toEqual(pose(fresh));

      // 归零复位与折叠隐藏校验
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 彻底释放所有子节点与引用
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(set.handles.size).toBe(0);
      expect(fresh.root.children).toHaveLength(0);
    }
  });
});
