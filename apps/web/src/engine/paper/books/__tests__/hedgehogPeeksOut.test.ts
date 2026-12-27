import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/hedgehog-peeks-out/atlas.json';
import { Diorama } from '../../diorama.ts';
import { hedgehogPeeksOut } from '../hedgehogPeeksOut.ts';

const REPO_ROOT = join(import.meta.dirname, '../../../../../../..');
const STAGE_BOOK_DIR = join(REPO_ROOT, 'apps/web/public/stage-books/hedgehog-peeks-out');
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const EXPECTED_SPREADS = [
  { id: 'thunder-leaf', vocab: 'thunder', mechType: 'v-fold', sfx: 'p1-thunder' },
  { id: 'prickly-ball', vocab: 'ball', mechType: 'flap', sfx: 'p2-curl' },
  { id: 'snail-whisper', vocab: 'scared', mechType: 'pull-tab', sfx: 'p3-shell' },
  { id: 'drip-drop', vocab: 'listen', mechType: 'pull-tab', sfx: 'p4-raindrop' },
  { id: 'slow-peek', vocab: 'slowly', mechType: 'wheel', sfx: 'p5-peek' },
  { id: 'nose-plop', vocab: 'nose', mechType: 'parallel-box', sfx: 'p6-plop' },
] as const;

interface VoiceManifest {
  audio: string;
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  texts: Record<string, string>;
  dialogues: { id: string; speaker: string; text: string }[];
}

interface SfxManifest {
  audio: string;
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
  const values: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) values.push(...obj.matrixWorld.elements);
  });
  return values;
}

function buildSpreadDiorama(manifest: BookManifest, index: number, usedSprites?: Set<string>): Diorama {
  const recipe = hedgehogPeeksOut.planSpread(manifest, index);
  const set = new Diorama<string>(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        expect(hedgehogPeeksOut.atlas[source], `未知精灵键 "${source}"`).toBeDefined();
        expect(recipe.sheets).toContain(hedgehogPeeksOut.atlas[source]![0]);
        usedSprites?.add(source);
      }
      return undefined;
    },
    undefined,
    recipe.lighting,
  );
  recipe.build(set as unknown as Diorama);
  return set as unknown as Diorama;
}

describe('Hedgehog Peeks Out (hedgehog-peeks-out) — manifest, audio & 7 deterministic 3D dioramas', () => {
  const bookRaw = readFileSync(join(STAGE_BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'voice.json'), 'utf8')) as VoiceManifest;
  const sfxJson = JSON.parse(readFileSync(join(STAGE_BOOK_DIR, 'sfx.json'), 'utf8')) as SfxManifest;
  const manifest = StageManifestSchema.parse(JSON.parse(bookRaw));

  it('passes StageManifestSchema with 100% pure English and zero Chinese/pinyin', () => {
    expect(bookRaw).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('hedgehog-peeks-out');
    expect(manifest.title).toBe('Hedgehog Peeks Out');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    manifest.spreads.forEach((spread, i) => {
      const expected = EXPECTED_SPREADS[i]!;
      expect(spread.index).toBe(i);
      expect(spread.id).toBe(expected.id);
      expect(spread.mechanisms[0]?.type).toBe(expected.mechType);
      const sentence = spread.sentences[0]!;
      const vocabWords = sentence.words.filter((w) => w.isTargetVocabulary);
      expect(vocabWords).toHaveLength(1);
      expect(normalizeText(vocabWords[0]!.word)).toBe(expected.vocab);
    });
  });

  it('aligns all narration, word timings, prompts, successes and character dialogues with voice.json & sfx.json', () => {
    expect(hedgehogPeeksOut.audio).toEqual({
      bgmUrl: '/stage-books/hedgehog-peeks-out/bgm.mp3',
      sfxUrl: '/stage-books/hedgehog-peeks-out/sfx.mp3',
      sfxManifestUrl: '/stage-books/hedgehog-peeks-out/sfx.json',
      voiceUrl: '/stage-books/hedgehog-peeks-out/voice.mp3',
      voiceManifestUrl: '/stage-books/hedgehog-peeks-out/voice.json',
    });

    manifest.spreads.forEach((spread, i) => {
      const enKey = `en${i + 1}`;
      const promptKey = `prompt-${i + 1}`;
      const successKey = `success-${i + 1}`;
      const sentence = spread.sentences[0]!;
      const starts = voiceJson.wordStarts[enKey]!;
      const [enStart, enDur] = voiceJson.clips[enKey]!;

      // 校验逐词时间戳与 voice.json wordStarts 严格对齐
      expect(sentence.words).toHaveLength(starts.length);
      expect(sentence.words.map((w) => w.word).join(' ')).toBe(sentence.text);
      sentence.words.forEach((w, wi) => {
        expect(w.startMs).toBe(starts[wi]);
        const expectedEnd = wi < starts.length - 1 ? starts[wi + 1]! : enDur;
        expect(w.endMs).toBe(expectedEnd);
        expect(w.audioTrackId).toBeDefined();
        expect(voiceJson.clips[w.audioTrackId!]).toBeDefined();
      });

      // 校验音轨切片起止与 voice.json clips 一致
      const enTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(enTrack).toMatchObject({ src: voiceJson.audio, startMs: enStart, durationMs: enDur });
      const promptTrack = spread.audioTracks.find((t) => t.id === promptKey);
      expect(promptTrack).toMatchObject({
        src: voiceJson.audio,
        startMs: voiceJson.clips[promptKey]![0],
        durationMs: voiceJson.clips[promptKey]![1],
      });

      // 校验 prompt 与 success 文案可被 voice.json texts 零延迟命中
      const task = spread.interactiveTask!;
      expect(voiceJson.texts[normalizeText(task.promptText)]).toBe(promptKey);
      expect(voiceJson.texts[normalizeText(task.successMessage)]).toBe(successKey);

      // 校验角色对话命中 voice.json dialogues 与 sfx.json char-sfx
      for (const ch of spread.characters) {
        const cue = hedgehogPeeksOut.getCharacterDialogue?.(ch.id, i, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(voiceJson.dialogues.some((d) => d.text === cue!.line)).toBe(true);
        expect(sfxJson.clips[cue!.sfx]).toBeDefined();
      }
    });
  });

  it('uses all 12 approved atlas sprites and builds 7 deterministic, leak-free 3D dioramas with per-page SFX', () => {
    const usedSprites = new Set<string>();

    for (let index = -1; index < manifest.spreads.length; index++) {
      const set = buildSpreadDiorama(manifest, index, usedSprites);
      const emittedSfx: string[] = [];
      set.onEffect = (sound) => emittedSfx.push(sound);

      expect(set.handles.size).toBeGreaterThanOrEqual(4);
      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      if (set.spread) {
        const expected = EXPECTED_SPREADS[index]!;
        for (const mech of set.spread.mechanisms) {
          expect(set.handles.has(mech.id)).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const moved = pose(set);
          expect(moved.every(Number.isFinite)).toBe(true);
          expect(moved).not.toEqual(start);
        }
        for (const ch of set.spread.characters) {
          expect(set.handles.has(ch.id)).toBe(true);
        }
        const boundHotspots = new Set([...set.handles.values()].map((h) => h.hotspot?.id).filter(Boolean));
        for (const hs of set.spread.hotspots) {
          expect(boundHotspots.has(hs.id), `${set.spread.id} 未绑定热区 ${hs.id}`).toBe(true);
        }
        // 机关推至 0.67 应触发该页专属 SFX，且该 SFX 键存在于 sfx.json
        expect(emittedSfx).toContain(expected.sfx);
        expect(sfxJson.clips[expected.sfx]).toBeDefined();
      }

      // 720 帧零漂移与无状态确定性校验
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let f = 0; f < 720; f++) {
        set.step(f / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildSpreadDiorama(manifest, index);
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled).toEqual(pose(fresh));

      // 复位与收折检查
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 零泄漏检查
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }

    // 确认 atlas.json 中全部 12 个已过审原画风精灵均被 3D 场景充分使用
    for (const spriteKey of Object.keys(atlasJson.sprites)) {
      expect(usedSprites.has(spriteKey), `图集精灵 "${spriteKey}" 未被使用`).toBe(true);
    }
  });
});
