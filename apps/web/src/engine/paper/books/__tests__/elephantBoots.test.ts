import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/elephant-boots/atlas.json';
import sfxJson from '../../../../../public/stage-books/elephant-boots/sfx.json';
import voiceJson from '../../../../../public/stage-books/elephant-boots/voice.json';
import { Diorama } from '../../diorama.ts';
import { elephantBoots } from '../elephantBoots.ts';

/** 零中文、零注音、零带声调拼音字母与零中文全角标点正则 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const BOOK_JSON_PATH = join(
  import.meta.dirname,
  '../../../../../public/stage-books/elephant-boots/book.json',
);

function pose(set: Diorama<string>): number[] {
  set.root.updateMatrixWorld();
  const out: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) out.push(...obj.matrixWorld.elements);
  });
  return out;
}

function buildScene(manifest: BookManifest, index: number, usedSprites?: Set<string>) {
  const recipe = elephantBoots.planSpread(manifest, index);
  const set = new Diorama<string>(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        const rect = elephantBoots.atlas[source];
        expect(rect, `未在 atlas.json 中注册的精灵键: ${source}`).toBeDefined();
        expect(recipe.sheets).toContain(rect![0]);
        usedSprites?.add(source);
      }
      return undefined;
    },
    undefined,
    recipe.lighting,
  );
  recipe.build(set as Diorama);
  return set;
}

describe("Elephant's Rain Boots (elephant-boots) — manifest, audio & 7 deterministic 3D dioramas", () => {
  const rawBookText = readFileSync(BOOK_JSON_PATH, 'utf8');
  const manifest = StageManifestSchema.parse(JSON.parse(rawBookText));

  it('validates StageManifestSchema with 100% pure English, zero guide & exact voice.json timings', () => {
    expect(rawBookText).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('elephant-boots');
    expect(manifest.title).toBe("Elephant's Rain Boots");
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    const expectedSpreadIds = [
      'rainy-doorstep',
      'right-boot',
      'tickly-left',
      'croaking-boot',
      'frog-pop',
      'puddle-jump',
    ];
    const expectedKeywords = ['boots', 'right', 'left', 'croak', 'frog', 'jump'];
    const expectedMechanisms = [
      'v-fold',
      'pull-tab',
      'flap',
      'parallel-box',
      'wheel',
      'accordion-bridge',
    ];
    const voiceClips = voiceJson.clips as Record<string, number[]>;
    const wordStarts = voiceJson.wordStarts as Record<string, number[]>;

    manifest.spreads.forEach((spread, idx) => {
      expect(spread.index).toBe(idx);
      expect(spread.id).toBe(expectedSpreadIds[idx]);
      expect(spread.mechanisms[0]?.type).toBe(expectedMechanisms[idx]);

      const sentence = spread.sentences[0]!;
      const enKey = `en${idx + 1}`;
      const [enStart, enDur] = voiceClips[enKey]!;
      const starts = wordStarts[enKey]!;
      expect(sentence.audioTrackId).toBe(enKey);
      expect(sentence.words).toHaveLength(starts.length);
      expect(sentence.words.map((w) => w.startMs)).toEqual(starts);
      expect(sentence.words.at(-1)?.endMs).toBe(enDur);

      const targetWords = sentence.words
        .filter((w) => w.isTargetVocabulary)
        .map((w) => w.word.toLowerCase().replace(/[^a-z']/g, ''));
      expect(targetWords).toEqual([expectedKeywords[idx]]);

      // 所有 audioTracks 必须精确对齐 voice.json 的切片偏移与时长
      const enTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(enTrack).toMatchObject({
        src: voiceJson.audio,
        startMs: enStart,
        durationMs: enDur,
      });
      for (const track of spread.audioTracks) {
        expect(track.src).toBe(voiceJson.audio);
        const clip = voiceClips[track.id];
        expect(clip, `voice.json 缺少音轨 ${track.id}`).toBeDefined();
        expect(track.startMs).toBe(clip![0]);
        expect(track.durationMs).toBe(clip![1]);
      }

      // 提示音与成功语均需命中 voice.json
      const task = spread.interactiveTask!;
      expect(task.promptAudioTrackId).toBe(`prompt-${idx + 1}`);
      expect(voiceClips[`prompt-${idx + 1}`]).toBeDefined();
      expect(voiceClips[`success-${idx + 1}`]).toBeDefined();
    });
  });

  it('uses all 12 atlas sprites across cover + 6 spreads and wires pure-English dialogues & sfx', () => {
    const usedSprites = new Set<string>();
    const sfxClips = sfxJson.clips as Record<string, number[]>;
    const expectedPageSfx = [
      'p1-puddle',
      'p2-boot-on',
      'p3-tickle',
      'p4-croak',
      'p5-frog-hop',
      'p6-splash',
    ];

    for (let idx = -1; idx < manifest.spreads.length; idx++) {
      const set = buildScene(manifest, idx, usedSprites);
      set.dispose();
    }

    // 确认 atlas.json 中的全部 12 个已过审精灵均被真实使用
    for (const spriteKey of Object.keys(atlasJson.sprites)) {
      expect(usedSprites.has(spriteKey), `未使用的图集精灵: ${spriteKey}`).toBe(true);
    }

    // 校验 6 页角色对话均来自 voice.json.dialogues 且为纯英文，音效均存在于 sfx.json
    const dialogueTexts = new Set(voiceJson.dialogues.map((d) => d.text));
    manifest.spreads.forEach((spread, idx) => {
      for (const char of spread.characters) {
        const cue = elephantBoots.getCharacterDialogue!(char.id, idx, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(dialogueTexts.has(cue!.line)).toBe(true);
        expect(sfxClips[cue!.sfx], `sfx.json 缺少角色音效 ${cue!.sfx}`).toBeDefined();
      }
      expect(sfxClips[expectedPageSfx[idx]!]).toBeDefined();
    });
  });

  it('keeps all 7 dioramas deterministic, zero-drift, emits per-page SFX, and disposes cleanly', () => {
    const expectedPageSfx = [
      'p1-puddle',
      'p2-boot-on',
      'p3-tickle',
      'p4-croak',
      'p5-frog-hop',
      'p6-splash',
    ];

    for (let idx = -1; idx < manifest.spreads.length; idx++) {
      const set = buildScene(manifest, idx);
      expect(set.handles.size).toBeGreaterThan(0);

      // 校验初态矩阵全有限
      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      // 校验本页角色、机关、热区全部被绑定且主机关触发时产出专属 SFX + 明显 3D 矩阵变化
      if (set.spread) {
        for (const c of set.spread.characters) {
          expect(set.handles.has(c.id), `${set.spread.id} 缺少角色绑定 ${c.id}`).toBe(true);
        }
        for (const m of set.spread.mechanisms) {
          expect(set.handles.has(m.id), `${set.spread.id} 缺少机关绑定 ${m.id}`).toBe(true);
        }
        const boundHotspots = new Set(
          [...set.handles.values()].flatMap((h) => (h.hotspot ? [h.hotspot.id] : [])),
        );
        for (const hs of set.spread.hotspots) {
          expect(boundHotspots.has(hs.id), `${set.spread.id} 缺少热区绑定 ${hs.id}`).toBe(true);
        }

        const primaryMech = set.spread.mechanisms[0]!;
        const emitted: string[] = [];
        set.onEffect = (sound) => emitted.push(sound);
        set.step(0, 0, 1, { [primaryMech.id]: 0.67 }, null, true);
        const moved = pose(set);
        expect(moved.every(Number.isFinite)).toBe(true);
        expect(moved).not.toEqual(start);
        expect(emitted).toEqual([expectedPageSfx[idx]!]);
      }

      // 720 帧零漂移验证（与直跳 12 秒逐矩阵完全相等）
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildScene(manifest, idx);
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位归零与收折压平
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 零残留
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }
  });
});
