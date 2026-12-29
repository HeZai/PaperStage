import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import atlasJson from '../../../../../public/paper/books/spoon-in-the-bath/atlas.json';
import { Diorama } from '../../diorama.ts';
import { spoonInTheBath } from '../spoonInTheBath.ts';

const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const BOOK_DIR = join(import.meta.dirname, '../../../../../public/stage-books/spoon-in-the-bath');

interface VoiceManifest {
  wordStarts: Record<string, number[]>;
  clips: Record<string, [number, number]>;
  texts: Record<string, string>;
  dialogues: Array<{ id: string; speaker: string; text: string }>;
}

interface SfxManifest {
  clips: Record<string, [number, number]>;
}

function normalizeToken(text: string): string {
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
  const result: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) result.push(...obj.matrixWorld.elements);
  });
  return result;
}

function buildSpreadDiorama(manifest: BookManifest, index: number, usedSprites?: Set<string>): Diorama {
  const recipe = spoonInTheBath.planSpread(manifest, index);
  const localAtlas = recipe.atlas ?? spoonInTheBath.atlas;
  const set = new Diorama(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        const rect = localAtlas[source];
        expect(rect, `spread[${index}] 引用了未在 atlas.json 注册的精灵 "${source}"`).toBeDefined();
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

describe('A Bath for Little Spoon (spoon-in-the-bath) — manifest, audio & 7 deterministic 3D dioramas', () => {
  const bookRaw = readFileSync(join(BOOK_DIR, 'book.json'), 'utf8');
  const voiceJson = JSON.parse(readFileSync(join(BOOK_DIR, 'voice.json'), 'utf8')) as VoiceManifest;
  const sfxJson = JSON.parse(readFileSync(join(BOOK_DIR, 'sfx.json'), 'utf8')) as SfxManifest;
  const manifest = StageManifestSchema.parse(JSON.parse(bookRaw));

  it('passes StageManifestSchema with 100% pure English and zero Chinese/pinyin/fullwidth punctuation', () => {
    expect(bookRaw).not.toMatch(DISALLOWED_PRINT);
    expect(manifest.id).toBe('spoon-in-the-bath');
    expect(manifest.title).toBe('A Bath for Little Spoon');
    expect(manifest.locale).toBe('en-US');
    expect(manifest.guide).toBeUndefined();
    expect(manifest.cover.coverArt).toBeUndefined();
    expect(manifest.spreads).toHaveLength(6);

    const expectedSpreads = [
      { id: 'hello-spoon', text: 'Hello, little spoon!', keyword: 'spoon', mechType: 'v-fold' },
      { id: 'pumpkin-soup', text: 'A scoop of pumpkin soup. Yum!', keyword: 'soup', mechType: 'pull-tab' },
      { id: 'strawberry-yogurt', text: 'A scoop of yogurt. Yum!', keyword: 'yogurt', mechType: 'flap' },
      { id: 'bubble-bath', text: 'What a mess! Bath time!', keyword: 'bath', mechType: 'parallel-box' },
      { id: 'sponge-rinse', text: 'Scrub, scrub. Rinse, rinse.', keyword: 'rinse', mechType: 'wheel' },
      { id: 'shiny-mirror', text: 'So shiny! I see my face!', keyword: 'face', mechType: 'flap' },
    ];

    expect(manifest.spreads.map((s) => s.id)).toEqual(expectedSpreads.map((e) => e.id));

    manifest.spreads.forEach((spread, i) => {
      const exp = expectedSpreads[i]!;
      expect(spread.index).toBe(i);
      expect(spread.sentences[0]!.text).toBe(exp.text);
      expect(spread.mechanisms[0]!.type).toBe(exp.mechType);
      const targetWords = spread.sentences[0]!.words
        .filter((w) => w.isTargetVocabulary)
        .map((w) => normalizeToken(w.word));
      expect(targetWords).toContain(exp.keyword);
    });
  });

  it('aligns every narration, word timing, prompt, success message and character dialogue with voice.json & sfx.json', () => {
    expect(spoonInTheBath.audio).toEqual({
      bgmUrl: '/stage-books/spoon-in-the-bath/bgm.mp3',
      sfxUrl: '/stage-books/spoon-in-the-bath/sfx.mp3',
      sfxManifestUrl: '/stage-books/spoon-in-the-bath/sfx.json',
      voiceUrl: '/stage-books/spoon-in-the-bath/voice.mp3',
      voiceManifestUrl: '/stage-books/spoon-in-the-bath/voice.json',
    });

    const dialogueTexts = new Set(voiceJson.dialogues.map((d) => d.text));

    manifest.spreads.forEach((spread, i) => {
      const pageNum = i + 1;
      const enKey = `en${pageNum}`;
      const promptKey = `prompt-${pageNum}`;
      const successKey = `success-${pageNum}`;

      // 校验整句音轨与逐词时间戳完全匹配 voice.json
      const [enStart, enDur] = voiceJson.clips[enKey]!;
      const narrationTrack = spread.audioTracks.find((t) => t.id === enKey);
      expect(narrationTrack).toBeDefined();
      expect(narrationTrack!.startMs).toBe(enStart);
      expect(narrationTrack!.durationMs).toBe(enDur);

      const sentence = spread.sentences[0]!;
      expect(sentence.words.map((w) => w.startMs)).toEqual(voiceJson.wordStarts[enKey]);
      expect(sentence.words.at(-1)!.endMs).toBe(enDur);

      // 校验每个单词音轨均存在于 voice.json
      for (const word of sentence.words) {
        expect(word.audioTrackId).toBeDefined();
        const clip = voiceJson.clips[word.audioTrackId!];
        expect(clip, `voice.json 缺少 ${word.audioTrackId}`).toBeDefined();
        const track = spread.audioTracks.find((t) => t.id === word.audioTrackId);
        expect(track?.startMs).toBe(clip![0]);
        expect(track?.durationMs).toBe(clip![1]);
      }

      // 校验任务提示与成功鼓励语均可命中 voice.json
      const task = spread.interactiveTask!;
      expect(voiceJson.texts[normalizeToken(task.promptText)]).toBe(promptKey);
      expect(voiceJson.texts[normalizeToken(task.successMessage)]).toBe(successKey);
      expect(task.promptAudioTrackId).toBe(promptKey);

      // 校验全部角色对话均来自 voice.json dialogues[] 且返回有效 sfx.json 键
      for (const char of spread.characters) {
        const cue = spoonInTheBath.getCharacterDialogue?.(char.id, i, spread);
        expect(cue).toBeDefined();
        expect(cue!.line).not.toMatch(DISALLOWED_PRINT);
        expect(dialogueTexts.has(cue!.line), `角色台词未对齐 voice.json: ${cue!.line}`).toBe(true);
        expect(sfxJson.clips[cue!.sfx]).toBeDefined();
      }
    });
  });

  it('uses all 12 approved atlas sprites across cover + 6 spreads, remains deterministic with zero drift, fires per-page SFX, and disposes cleanly', () => {
    const usedSprites = new Set<string>();
    const expectedSfx = ['p1-clink', 'p2-soup', 'p3-yogurt', 'p4-bubbles', 'p5-scrub', 'p6-mirror'];

    for (let index = -1; index < manifest.spreads.length; index++) {
      const set = buildSpreadDiorama(manifest, index, usedSprites);
      expect(set.handles.size).toBeGreaterThan(0);

      // 绑定完整性检查：所有机关、角色与热区均需注册为可交互锚点
      if (set.spread) {
        for (const mech of set.spread.mechanisms) {
          expect(set.handles.has(mech.id), `spread[${index}] 缺少机关锚点 ${mech.id}`).toBe(true);
        }
        for (const char of set.spread.characters) {
          expect(set.handles.has(char.id), `spread[${index}] 缺少角色锚点 ${char.id}`).toBe(true);
        }
        const boundHotspots = new Set(
          [...set.handles.values()].map((h) => h.hotspot?.id).filter(Boolean),
        );
        for (const hs of set.spread.hotspots) {
          expect(boundHotspots.has(hs.id), `spread[${index}] 缺少热区 ${hs.id}`).toBe(true);
        }
      }

      // 初态与机关推至 0.67 的 3D 变换校验 + 专属 SFX 触发校验
      const emitted: string[] = [];
      set.onEffect = (sound) => emitted.push(sound);

      set.step(0, 0, 1, {}, null, true);
      const start = pose(set);
      expect(start.length).toBeGreaterThan(0);
      expect(start.every(Number.isFinite)).toBe(true);

      for (const mech of set.spread?.mechanisms ?? []) {
        set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
        const moved = pose(set);
        expect(moved.every(Number.isFinite)).toBe(true);
        expect(moved, `spread[${index}] 机关 ${mech.id} 未产生 3D 变化`).not.toEqual(start);
      }

      if (index >= 0) {
        const expectedKey = expectedSfx[index]!;
        expect(sfxJson.clips[expectedKey]).toBeDefined();
        expect(emitted, `spread[${index}] 机关触发后应播放专属音效 ${expectedKey}`).toContain(expectedKey);
      }

      // 720 帧零漂移、零 NaN 确定性校验
      const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
      for (let frame = 0; frame < 720; frame++) {
        set.step(frame / 60, 1 / 60, 1, allOpen, null, true);
      }
      set.step(12, 1 / 60, 1, allOpen, null, true);
      const settled = pose(set);
      expect(settled.every(Number.isFinite)).toBe(true);

      const fresh = buildSpreadDiorama(manifest, index);
      fresh.step(12, 1 / 60, 1, allOpen, null, true);
      expect(settled, `spread[${index}] 存在帧间漂移`).toEqual(pose(fresh));

      // 复位与折叠收起
      set.step(0, 0, 1, {}, null, true);
      expect(pose(set)).toEqual(start);
      set.step(0, 0, 0, {}, null, true);
      expect(pose(set)).toEqual([]);

      // dispose() 零泄漏校验
      set.dispose();
      fresh.dispose();
      expect(set.root.children).toHaveLength(0);
      expect(fresh.root.children).toHaveLength(0);
    }

    // 校验 atlas.json 全部 12 个精灵均被真实使用
    const allSpriteKeys = Object.keys(atlasJson.sprites);
    expect(allSpriteKeys).toHaveLength(12);
    for (const key of allSpriteKeys) {
      expect(usedSprites.has(key), `图集精灵 "${key}" 未在本书任何页面登场`).toBe(true);
    }
  });
});
