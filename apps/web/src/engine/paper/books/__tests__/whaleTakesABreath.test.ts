import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh, Vector3 } from 'three/src/Three.Core.js';
import { Diorama } from '../../diorama.ts';
import { whaleTakesABreath } from '../whaleTakesABreath.ts';

/** 纯英文禁令正则：禁止汉字、注音、中文全角标点、带声调拼音字母以及 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const PUBLIC_ROOT = join(import.meta.dirname, '../../../../../public');
const BOOK_JSON_PATH = join(PUBLIC_ROOT, 'stage-books/whale-takes-a-breath/book.json');
const VOICE_JSON_PATH = join(PUBLIC_ROOT, 'stage-books/whale-takes-a-breath/voice.json');
const SFX_JSON_PATH = join(PUBLIC_ROOT, 'stage-books/whale-takes-a-breath/sfx.json');
const ATLAS_JSON_PATH = join(PUBLIC_ROOT, 'paper/books/whale-takes-a-breath/atlas.json');

interface VoiceIndex {
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  texts: Record<string, string>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxIndex {
  clips: Record<string, [number, number]>;
}

interface AtlasDoc {
  sprites: Record<string, { sheet: string; x: number; y: number; w: number; h: number }>;
}

function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const out: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) out.push(...obj.matrixWorld.elements);
  });
  return out;
}

function buildScene(manifest: BookManifest, index: number, usedSprites?: Set<string>) {
  const recipe = whaleTakesABreath.planSpread(manifest, index);
  const atlas = recipe.atlas ?? whaleTakesABreath.atlas;
  const set = new Diorama(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        const rect = atlas[source];
        expect(rect, `场景 ${index} 引用了未注册精灵 "${source}"`).toBeDefined();
        expect(recipe.sheets).toContain(rect![0]);
        usedSprites?.add(source);
      }
      return undefined;
    },
    undefined,
    recipe.lighting,
  );
  recipe.build(set);
  return set;
}

describe('Little Whale Takes a Breath (whale-takes-a-breath) — pure English manifest, audio & 7 ocean dioramas', () => {
  const rawBook = readFileSync(BOOK_JSON_PATH, 'utf8');
  const manifest = StageManifestSchema.parse(JSON.parse(rawBook));
  const voice = JSON.parse(readFileSync(VOICE_JSON_PATH, 'utf8')) as VoiceIndex;
  const sfx = JSON.parse(readFileSync(SFX_JSON_PATH, 'utf8')) as SfxIndex;
  const atlas = JSON.parse(readFileSync(ATLAS_JSON_PATH, 'utf8')) as AtlasDoc;

  it('passes StageManifestSchema with 100% pure English and exact voice.json synchronization', () => {
    expect(rawBook).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('whale-takes-a-breath');
    expect(manifest.title).toBe('Little Whale Takes a Breath');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.cover.coverArt).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    const expectedSpreadIds = [
      'deep-dive',
      'orange-school',
      'tiny-gills',
      'swim-up',
      'misty-spout',
      'big-tail',
    ];
    const expectedKeywords = ['dives', 'fish', 'gills', 'up', 'air', 'breath'];
    const expectedMechTypes = ['pull-tab', 'wheel', 'flap', 'parallel-box', 'v-fold', 'accordion-bridge'];

    expect(manifest.spreads.map((s) => s.id)).toEqual(expectedSpreadIds);
    expect(manifest.spreads.map((s) => s.mechanisms[0]!.type)).toEqual(expectedMechTypes);

    manifest.spreads.forEach((spread, idx) => {
      const pageNum = idx + 1;
      const enKey = `en${pageNum}`;
      const promptKey = `prompt-${pageNum}`;
      const line = spread.sentences[0]!;

      // 校验逐词时间戳严格对齐 voice.json 的 wordStarts 与 enN 时长
      const starts = voice.wordStarts[enKey]!;
      const [enStart, enDur] = voice.clips[enKey]!;
      expect(line.words.map((w) => w.startMs)).toEqual(starts);
      expect(line.words.at(-1)!.endMs).toBe(enDur);

      // 校验重点词高亮标记准确
      const targets = line.words
        .filter((w) => w.isTargetVocabulary)
        .map((w) => w.word.toLowerCase().replace(/[^a-z]/g, ''));
      expect(targets).toContain(expectedKeywords[idx]);

      // 校验整句旁白、提示音与所有单词音轨偏移均精确匹配 voice.json
      const narrationTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(narrationTrack).toMatchObject({
        src: '/stage-books/whale-takes-a-breath/voice.mp3',
        startMs: enStart,
        durationMs: enDur,
      });

      const promptTrack = spread.audioTracks.find((t) => t.id === promptKey);
      const [pStart, pDur] = voice.clips[promptKey]!;
      expect(promptTrack).toMatchObject({
        src: '/stage-books/whale-takes-a-breath/voice.mp3',
        startMs: pStart,
        durationMs: pDur,
      });
      expect(spread.interactiveTask?.promptAudioTrackId).toBe(promptKey);

      for (const track of spread.audioTracks) {
        const clip = voice.clips[track.id];
        expect(clip, `缺少 voice.json 切片 ${track.id}`).toBeDefined();
        expect(track.startMs).toBe(clip![0]);
        expect(track.durationMs).toBe(clip![1]);
      }

      // 校验自动翻页仅前 5 页为 true，末页为 false
      expect(spread.autoPlayTimeline.autoAdvanceOnComplete).toBe(idx < 5);
    });
  });

  it('uses all 12 approved ocean sprites and maps pure-English character dialogues to voice.json', () => {
    const usedSprites = new Set<string>();
    for (let i = -1; i < manifest.spreads.length; i++) {
      const set = buildScene(manifest, i, usedSprites);
      set.dispose();
    }
    expect([...usedSprites].sort()).toEqual(Object.keys(atlas.sprites).sort());

    const dialogueTexts = new Set(voice.dialogues.map((d) => d.text));
    for (const spread of manifest.spreads) {
      for (const ch of spread.characters) {
        const cue = whaleTakesABreath.getCharacterDialogue?.(ch.id, spread.index, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(dialogueTexts.has(cue!.line), `角色台词不在 voice.json dialogues 中: ${cue!.line}`).toBe(true);
        expect(sfx.clips[cue!.sfx], `角色 SFX "${cue!.sfx}" 未在 sfx.json 定义`).toBeDefined();
      }
    }
  });

  it('builds 7 deterministic, leak-free ocean dioramas with valid SFX cues and well-separated anchors', () => {
    const expectedSfx = ['p1-dive', 'p2-fish', 'p3-gills', 'p4-swim-up', 'p5-spout', 'p6-tail'];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const set = buildScene(manifest, index);
      const emitted: string[] = [];
      set.onEffect = (id) => emitted.push(id);

      // 初始态与矩阵有限性
      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      // 校验每个机关/角色/热区完整绑定
      if (set.spread) {
        for (const m of set.spread.mechanisms) {
          expect(set.handles.has(m.id)).toBe(true);
        }
        for (const c of set.spread.characters) {
          expect(set.handles.has(c.id)).toBe(true);
        }
        const boundHotspots = new Set([...set.handles.values()].map((h) => h.hotspot?.id).filter(Boolean));
        for (const h of set.spread.hotspots) {
          expect(boundHotspots.has(h.id), `第 ${index + 1} 页未绑定热区 ${h.id}`).toBe(true);
        }

        // 触发主机关至 1，确认 3D 变换与对应专属 SFX 触发
        const mech = set.spread.mechanisms[0]!;
        set.step(0.5, 1 / 60, 1, { [mech.id]: 1 }, null, true);
        expect(pose(set)).not.toEqual(start);
        expect(emitted).toContain(expectedSfx[index]);
        expect(sfx.clips[expectedSfx[index]!]).toBeDefined();
      }

      // 校验初态与终态全部可交互锚点位置安全且两两间距充裕（避免手机端触控按钮重叠）
      const states: Record<string, number>[] = [
        {},
        Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1])),
      ];
      for (const state of states) {
        set.step(1.2, 1 / 60, 1, state, null, true);
        set.root.updateMatrixWorld();
        const coords: { id: string; pos: Vector3 }[] = [];
        for (const [id, handle] of set.handles) {
          const pos = new Vector3().setFromMatrixPosition(handle.anchor.matrixWorld);
          expect(Math.abs(pos.x), `场景 ${index} 锚点 ${id} x 越界: ${pos.x}`).toBeLessThan(2.45);
          expect(pos.y, `场景 ${index} 锚点 ${id} y 越界: ${pos.y}`).toBeGreaterThan(0.18);
          expect(pos.y, `场景 ${index} 锚点 ${id} y 过高: ${pos.y}`).toBeLessThan(2.15);
          coords.push({ id, pos });
        }
        for (let a = 0; a < coords.length; a++) {
          for (let b = a + 1; b < coords.length; b++) {
            const dist = Math.hypot(
              coords[a]!.pos.x - coords[b]!.pos.x,
              coords[a]!.pos.y - coords[b]!.pos.y,
            );
            expect(
              dist,
              `场景 ${index} 锚点 ${coords[a]!.id} 与 ${coords[b]!.id} 间距过近 (${dist.toFixed(2)})`,
            ).toBeGreaterThan(0.95);
          }
        }
      }

      // 720 帧连续推演与直跳第 12 秒逐矩阵完全一致（零漂移）
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);

      const fresh = buildScene(manifest, index);
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与收折压平
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 彻底释放无残留
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }
  });
});
