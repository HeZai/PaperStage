import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import { Diorama } from '../../diorama.ts';
import { compose, plan } from '../../scenes.ts';
import { leafBoatAhoy } from '../leafBoatAhoy.ts';

/** 纯英文禁令正则：严禁汉字、注音、中文全角标点、带声调拼音字母与 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_ROOT = join(import.meta.dirname, '../../../../../public');
const STAGE_BOOK_DIR = join(PUBLIC_ROOT, 'stage-books/leaf-boat-ahoy');
const ATLAS_PATH = join(PUBLIC_ROOT, 'paper/books/leaf-boat-ahoy/atlas.json');

interface VoiceIndex {
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  texts: Record<string, string>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxIndex {
  clips: Record<string, [number, number]>;
}

interface AtlasIndex {
  sprites: Record<string, { sheet: string; x: number; y: number; w: number; h: number }>;
}

/** 采集当前 Diorama 所有可见网格的世界变换矩阵快照 */
function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const out: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) out.push(...obj.matrixWorld.elements);
  });
  return out;
}

describe('leaf-boat-ahoy — All Aboard the Leaf Boat! 3D pop-up book', () => {
  const rawBookText = readFileSync(join(STAGE_BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'voice.json'), 'utf8')) as VoiceIndex;
  const sfxJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'sfx.json'), 'utf8')) as SfxIndex;
  const atlasJson = JSON.parse(readFileSync(ATLAS_PATH, 'utf8')) as AtlasIndex;
  const manifest = StageManifestSchema.parse(JSON.parse(rawBookText));

  it('validates StageManifestSchema with 100% pure English and zero Chinese/pinyin', () => {
    expect(rawBookText).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('leaf-boat-ahoy');
    expect(manifest.title).toBe('All Aboard the Leaf Boat!');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    // 校验 6 页唯一 ID、6 种差异化纸艺机关、6 句英文原文与重点词
    expect(manifest.spreads.map((s) => s.id)).toEqual([
      'leaf-hop',
      'sail-lotus',
      'still-mirror',
      'twig-paddle',
      'row-ripples',
      'lotus-bloom',
    ]);
    expect(manifest.spreads.map((s) => s.mechanisms[0]!.type)).toEqual([
      'v-fold',
      'pull-tab',
      'flap',
      'parallel-box',
      'wheel',
      'accordion-bridge',
    ]);
    expect(manifest.spreads.map((s) => s.sentences[0]!.text)).toEqual([
      'Ant hops onto a leaf.',
      "Let's go see the lotus!",
      'The wind stops. So does the boat.',
      'A twig makes a fine paddle!',
      'Paddle left. Paddle right.',
      "We're here! The flower opens!",
    ]);

    const expectedKeyWords = ['leaf', 'lotus', 'wind', 'twig', 'paddle', 'flower'];
    manifest.spreads.forEach((spread, idx) => {
      const targetWord = expectedKeyWords[idx]!;
      const words = spread.sentences[0]!.words;
      expect(
        words.some(
          (w) => w.isTargetVocabulary && w.word.toLowerCase().replace(/[^a-z']/g, '') === targetWord,
        ),
        `Spread ${idx + 1} 应标注重点词 ${targetWord}`,
      ).toBe(true);
    });
  });

  it('aligns every audio clip, word timestamp, prompt, success text and character dialogue with voice.json & sfx.json', () => {
    expect(leafBoatAhoy.audio).toEqual({
      bgmUrl: '/stage-books/leaf-boat-ahoy/bgm.mp3',
      sfxUrl: '/stage-books/leaf-boat-ahoy/sfx.mp3',
      sfxManifestUrl: '/stage-books/leaf-boat-ahoy/sfx.json',
      voiceUrl: '/stage-books/leaf-boat-ahoy/voice.mp3',
      voiceManifestUrl: '/stage-books/leaf-boat-ahoy/voice.json',
    });

    const normalize = (s: string) =>
      s
        .trim()
        .toLowerCase()
        .replace(/[?!.,";:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    manifest.spreads.forEach((spread, idx) => {
      const pageNum = idx + 1;
      const enKey = `en${pageNum}`;
      const promptKey = `prompt-${pageNum}`;
      const successKey = `success-${pageNum}`;

      // 整句 narration 与 voice.json clips 逐毫秒对齐
      const narrationTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(narrationTrack).toBeDefined();
      expect([narrationTrack!.startMs, narrationTrack!.durationMs]).toEqual(voiceJson.clips[enKey]);

      // 逐词 startMs/endMs 与 voice.json wordStarts 精确一致
      const sentence = spread.sentences[0]!;
      const starts = voiceJson.wordStarts[enKey]!;
      expect(sentence.words).toHaveLength(starts.length);
      sentence.words.forEach((wordSpec, wIdx) => {
        expect(wordSpec.startMs).toBe(starts[wIdx]);
        const expectedEnd = wIdx + 1 < starts.length ? starts[wIdx + 1]! : voiceJson.clips[enKey]![1];
        expect(wordSpec.endMs).toBe(expectedEnd);
        expect(wordSpec.audioTrackId).toBeDefined();
        expect(voiceJson.clips[wordSpec.audioTrackId!]).toBeDefined();
      });

      // 提示语与成功语精确命中 voice.json 反向索引
      const task = spread.interactiveTask!;
      expect(task.promptAudioTrackId).toBe(promptKey);
      const promptTrack = spread.audioTracks.find((t) => t.id === promptKey);
      expect(promptTrack).toBeDefined();
      expect([promptTrack!.startMs, promptTrack!.durationMs]).toEqual(voiceJson.clips[promptKey]);
      expect(voiceJson.texts[normalize(task.promptText)]).toBe(promptKey);
      expect(voiceJson.texts[normalize(task.successMessage)]).toBe(successKey);

      // 角色点读台词来自 voice.json dialogues[] 且返回合法 sfx.json 键
      const dialogue = leafBoatAhoy.getCharacterDialogue?.(spread.characters[0]!.id, idx, spread);
      expect(dialogue).toBeDefined();
      expect(dialogue!.line).not.toMatch(DISALLOWED_PRINT);
      expect(voiceJson.dialogues.map((d) => d.text)).toContain(dialogue!.line);
      expect(sfxJson.clips[dialogue!.sfx]).toBeDefined();
    });
  });

  it('uses all 12 approved atlas sprites and guarantees determinism, SFX emission and zero leak across all 7 dioramas', () => {
    const usedSprites = new Set<string>();
    const expectedSfx = ['p1-hop', 'p2-sail', 'p3-mirror', 'p4-twig', 'p5-paddle', 'p6-lotus'];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const recipe = plan(manifest, index);
      const buildSet = () => {
        const set = new Diorama(
          index,
          recipe.floor,
          recipe.spread,
          (source) => {
            if (typeof source === 'string') {
              expect(atlasJson.sprites[source], `未注册精灵 ${source}`).toBeDefined();
              expect(recipe.sheets).toContain(atlasJson.sprites[source]!.sheet);
              usedSprites.add(source);
            }
            return undefined;
          },
          undefined,
          recipe.lighting,
        );
        compose(set, recipe);
        return set;
      };

      const set = buildSet();
      const emitted: string[] = [];
      set.onEffect = (id) => emitted.push(id);

      expect(set.handles.size).toBeGreaterThanOrEqual(3);

      // 初态矩阵有效
      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      // 内页：验证角色、机关与热区全覆盖 + 机关推至 0.67 形变与专属 SFX 触发
      if (index >= 0) {
        const spread = manifest.spreads[index]!;
        for (const char of spread.characters) {
          expect(set.handles.has(char.id)).toBe(true);
        }
        for (const mech of spread.mechanisms) {
          expect(set.handles.has(mech.id)).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const moved = pose(set);
          expect(moved.every(Number.isFinite)).toBe(true);
          expect(moved).not.toEqual(start);
        }
        const boundHotspots = new Set(
          [...set.handles.values()].map((h) => h.hotspot?.id).filter(Boolean),
        );
        for (const hs of spread.hotspots) {
          expect(boundHotspots.has(hs.id), `缺少热区绑定 ${hs.id}`).toBe(true);
        }
        expect(emitted).toContain(expectedSfx[index]);
        expect(sfxJson.clips[expectedSfx[index]!]).toBeDefined();
      }

      // 连续 720 帧后与全新场景直跳 t=12s 矩阵逐项相等（零累加漂移）
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildSet();
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与折叠收平 + dispose() 零残留
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }

    // 确认本书 atlas.json 全部 12 个已过审精灵全部被 3D 场景实际使用
    expect([...usedSprites].sort()).toEqual(Object.keys(atlasJson.sprites).sort());
  });
});
