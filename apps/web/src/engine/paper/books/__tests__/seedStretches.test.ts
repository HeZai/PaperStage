import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import { Diorama } from '../../diorama.ts';
import { seedStretches } from '../seedStretches.ts';

/** 纯英文禁令正则：禁止汉字、注音、中文全角标点、带声调拼音字母以及 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_ROOT = join(import.meta.dirname, '../../../../../public');
const STAGE_BOOK_DIR = join(PUBLIC_ROOT, 'stage-books/seed-stretches');
const ATLAS_DIR = join(PUBLIC_ROOT, 'paper/books/seed-stretches');

const EXPECTED_SENTENCES = [
  'A seed sleeps in the soil.',
  'Rain soaks into the soil.',
  'Pop! The seed coat splits!',
  'A little root grows down.',
  'A little shoot grows up.',
  'A big stretch. Hello, sun!',
] as const;

const EXPECTED_TARGET_WORDS = ['seed', 'rain', 'coat', 'root', 'shoot', 'sun'] as const;

const EXPECTED_MECHANISM_TYPES = [
  'flap',
  'pull-tab',
  'v-fold',
  'accordion-bridge',
  'parallel-box',
  'wheel',
] as const;

const EXPECTED_PAGE_SFX = [
  'p1-soil',
  'p2-rain',
  'p3-pop',
  'p4-root',
  'p5-shoot',
  'p6-sun',
] as const;

/** 采样场景内所有可见 Mesh 的世界矩阵快照 */
function snapshotPose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const out: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) out.push(...obj.matrixWorld.elements);
  });
  return out;
}

describe('A Seed Stretches (seed-stretches) — manifest, audio contract & 7 deterministic 3D scenes', () => {
  const manifestRaw = readFileSync(join(STAGE_BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'voice.json'), 'utf8')) as {
    wordStarts: Record<string, number[]>;
    clips: Record<string, [number, number]>;
    texts: Record<string, string>;
    dialogues: { id: string; speaker: string; text: string }[];
  };
  const sfxJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'sfx.json'), 'utf8')) as {
    clips: Record<string, [number, number]>;
  };
  const atlasJson = JSON.parse(readFileSync(join(ATLAS_DIR, 'atlas.json'), 'utf8')) as {
    sprites: Record<string, { sheet: string }>;
  };

  it('passes StageManifestSchema with 100% pure English and exact voice.json / sfx.json alignment', () => {
    expect(manifestRaw).not.toMatch(DISALLOWED_PRINT);
    const manifest = StageManifestSchema.parse(JSON.parse(manifestRaw));

    expect(manifest.id).toBe('seed-stretches');
    expect(manifest.title).toBe('A Seed Stretches');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    // 校验 6 页英文正文、重点词、机关类型、音频切片与时间轴严格对齐 voice.json
    manifest.spreads.forEach((spread, idx) => {
      const pageNum = idx + 1;
      const enKey = `en${pageNum}`;
      const promptKey = `prompt-${pageNum}`;
      const sentence = spread.sentences[0]!;

      expect(sentence.text).toBe(EXPECTED_SENTENCES[idx]);
      expect(sentence.audioTrackId).toBe(enKey);

      const enClip = voiceJson.clips[enKey]!;
      const enTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(enTrack).toMatchObject({
        role: 'narration',
        src: '/stage-books/seed-stretches/voice.mp3',
        startMs: enClip[0],
        durationMs: enClip[1],
      });

      const promptClip = voiceJson.clips[promptKey]!;
      const promptTrack = spread.audioTracks.find((t) => t.id === promptKey);
      expect(promptTrack).toMatchObject({
        role: 'narration',
        src: '/stage-books/seed-stretches/voice.mp3',
        startMs: promptClip[0],
        durationMs: promptClip[1],
      });
      expect(spread.interactiveTask?.promptAudioTrackId).toBe(promptKey);

      // 校验逐词时间戳严格对齐 voice.json 的 wordStarts 与 clips
      const expectedStarts = voiceJson.wordStarts[enKey]!;
      expect(sentence.words).toHaveLength(expectedStarts.length);
      sentence.words.forEach((wordSpec, wi) => {
        expect(wordSpec.startMs).toBe(expectedStarts[wi]);
        const expectedEnd = wi < expectedStarts.length - 1 ? expectedStarts[wi + 1]! : enClip[1];
        expect(wordSpec.endMs).toBe(expectedEnd);
        expect(wordSpec.audioTrackId).toBeDefined();
        const wordClip = voiceJson.clips[wordSpec.audioTrackId!];
        expect(wordClip, `缺少词音切片 ${wordSpec.audioTrackId}`).toBeDefined();
        const wordTrack = spread.audioTracks.find((t) => t.id === wordSpec.audioTrackId);
        expect(wordTrack).toMatchObject({
          role: 'word-pronunciation',
          src: '/stage-books/seed-stretches/voice.mp3',
          startMs: wordClip![0],
          durationMs: wordClip![1],
        });
      });

      // 校验每页核心重点词标记
      const targetWord = sentence.words.find((w) => w.isTargetVocabulary);
      expect(targetWord?.word.toLowerCase().replace(/[^a-z]/g, '')).toBe(EXPECTED_TARGET_WORDS[idx]);

      // 校验 6 页使用 6 种不同纸艺机关原语
      expect(spread.mechanisms[0]?.type).toBe(EXPECTED_MECHANISM_TYPES[idx]);

      // 校验末页关闭自动翻页、前 5 页开启自动翻页
      expect(spread.autoPlayTimeline.autoAdvanceOnComplete).toBe(idx < 5);

      // 校验全部角色对话均命中 voice.json 的 dialogues[] 与 sfx.json 的 char-sfx
      for (const ch of spread.characters) {
        const cue = seedStretches.getCharacterDialogue?.(ch.id, idx, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(voiceJson.dialogues.map((d) => d.text)).toContain(cue!.line);
        expect(sfxJson.clips[cue!.sfx]).toBeDefined();
      }
    });

    // 校验所有依赖音频和图集文件真实落盘
    for (const rel of [
      'stage-books/seed-stretches/bgm.mp3',
      'stage-books/seed-stretches/sfx.mp3',
      'stage-books/seed-stretches/voice.mp3',
      'paper/books/seed-stretches/sheet-1.webp',
    ]) {
      expect(existsSync(join(PUBLIC_ROOT, rel)), `缺少资产 ${rel}`).toBe(true);
    }
  });

  it('uses all 12 approved sprites, emits per-spread SFX, keeps 7 dioramas deterministic & leak-free', () => {
    const manifest = StageManifestSchema.parse(JSON.parse(manifestRaw));
    const usedSprites = new Set<string>();

    const buildScene = (index: number) => {
      const recipe = seedStretches.planSpread(manifest, index);
      expect(recipe.sheets).toContain('sheet-1');
      const set = new Diorama(
        index,
        recipe.floor,
        recipe.spread,
        (source) => {
          if (typeof source === 'string') {
            expect(seedStretches.atlas[source], `未注册精灵键 "${source}"`).toBeDefined();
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

    for (let index = -1; index < manifest.spreads.length; index++) {
      const set = buildScene(index);
      const emitted: string[] = [];
      set.onEffect = (sfx) => emitted.push(sfx);

      expect(set.handles.size).toBeGreaterThan(0);

      // 初态有限值
      set.step(0, 0, 1, {}, null, true);
      const startPose = snapshotPose(set);
      expect(startPose.length).toBeGreaterThan(0);
      expect(startPose.every(Number.isFinite)).toBe(true);

      // 绑定完整性 + 0.67 推进形变 + 专属页面音效边沿触发
      if (index >= 0) {
        const spread = manifest.spreads[index]!;
        for (const mech of spread.mechanisms) {
          expect(set.handles.has(mech.id)).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const movedPose = snapshotPose(set);
          expect(movedPose.every(Number.isFinite)).toBe(true);
          expect(movedPose).not.toEqual(startPose);
        }
        for (const ch of spread.characters) {
          expect(set.handles.has(ch.id)).toBe(true);
        }
        const boundHotspots = new Set(
          [...set.handles.values()].map((h) => h.hotspot?.id).filter(Boolean),
        );
        for (const hs of spread.hotspots) {
          expect(boundHotspots.has(hs.id), `${spread.id} 缺少热区绑定 ${hs.id}`).toBe(true);
        }

        const expectedSfx = EXPECTED_PAGE_SFX[index]!;
        expect(sfxJson.clips[expectedSfx]).toBeDefined();
        expect(emitted).toContain(expectedSfx);
      }

      // 连续 720 帧无漂移无 NaN，与直跳 12 秒逐矩阵一致
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = snapshotPose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildScene(index);
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(snapshotPose(fresh));

      // 复位与收折压平
      set.step(0, 0, 1, {}, null, true);
      expect(snapshotPose(set)).toEqual(startPose);
      set.step(0, 0, 0, {}, null, true);
      expect(snapshotPose(set)).toEqual([]);

      // dispose 彻底释放零残留
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
      expect(set.handles.size).toBe(0);
    }

    // 确认本书 atlas.json 全部 12 个自然主义精灵都被充分使用
    for (const spriteKey of Object.keys(atlasJson.sprites)) {
      expect(usedSprites.has(spriteKey), `精灵 "${spriteKey}" 未在 7 个场景中使用`).toBe(true);
    }
  });
});
