import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { StageManifestSchema, type BookManifest, type MechanismSpec } from '@paperstage/schema';
import { Mesh } from 'three/src/Three.Core.js';
import { art } from '../art.ts';
import { bookRegistry, listBookStageModules, type BookStageModule } from '../bookRegistry.ts';
import { Diorama } from '../diorama.ts';
import { compose, plan } from '../scenes.ts';

/** 全部 10 本幼儿启蒙 3D 机关书官方 slug 清单 */
export const LEVEL1_STAGE_SLUGS = [
  'bear-borrows-the-moon',
  'whale-takes-a-breath',
  'cloud-bakery',
  'hedgehog-peeks-out',
  'spoon-in-the-bath',
  'leaf-boat-ahoy',
  'rabbit-on-the-wall',
  'elephant-boots',
  'grumpy-little-train',
  'seed-stretches',
] as const;

/** 纯英文禁令正则：禁止汉字、注音、中文全角标点、带声调拼音字母以及 pinyin 词条 */
const DISALLOWED_PRINT =
  /[\p{Script=Han}\p{Script=Bopomofo}\u3000-\u303F\uFF00-\uFFEF\u0101\u00e1\u01ce\u00e0\u0113\u00e9\u011b\u00e8\u012b\u00ed\u01d0\u00ec\u014d\u00f3\u01d2\u00f2\u016b\u00fa\u01d4\u00f9\u01d6\u01d8\u01da\u01dc\u00fc]|\bpinyin\b/iu;

const STAGE_BOOKS_DIR = join(import.meta.dirname, '../../../../public/stage-books');

interface StageCatalogEntry {
  slug: string;
  id: string;
  title: string;
  subtitle?: string;
  coverColor: string;
  spreadCount: number;
  manifestPath: string;
}

const SIX_MECHANISM_TYPES: readonly MechanismSpec['type'][] = [
  'flap',
  'v-fold',
  'parallel-box',
  'pull-tab',
  'wheel',
  'accordion-bridge',
];

/** 仅用于 Phase 2A 桩阶段（book.json 尚未落盘时）的 6 页纯英文合法测试 manifest */
function createFallbackManifest(entry: StageCatalogEntry): BookManifest {
  const spreads = SIX_MECHANISM_TYPES.map((type, idx) => {
    const pageNum = idx + 1;
    const mechId = `s${pageNum}-mech-primary`;
    const charId = `s${pageNum}-char-hero`;
    const hsId = `s${pageNum}-hs-target`;
    const sentenceId = `s${pageNum}-line-1`;
    const mechBase = {
      id: mechId,
      label: `Scene ${pageNum} interactive ${type}`,
      position: [0, 0, 0] as [number, number, number],
      color: entry.coverColor,
      accentColor: '#F5D28B',
    };
    const mechanism =
      type === 'flap'
        ? { ...mechBase, type: 'flap' as const, hingeEdge: 'left' as const, maxOpenAngleDeg: 145, width: 1.2, height: 1.2 }
        : type === 'v-fold'
          ? { ...mechBase, type: 'v-fold' as const, foldAngleDeg: 90, height: 1.4, width: 1.2, depth: 0.9 }
          : type === 'parallel-box'
            ? { ...mechBase, type: 'parallel-box' as const, depth: 0.9, height: 1.2, width: 1.2, strutLength: 0.85 }
            : type === 'pull-tab'
              ? {
                  ...mechBase,
                  type: 'pull-tab' as const,
                  direction: 'right' as const,
                  travelDistance: 1.1,
                  tabWidth: 1.0,
                  tabHeight: 0.9,
                }
              : type === 'wheel'
                ? { ...mechBase, type: 'wheel' as const, segments: 4, radius: 0.9 }
                : {
                    ...mechBase,
                    type: 'accordion-bridge' as const,
                    folds: 4,
                    spanWidth: 1.8,
                    bridgeDepth: 0.7,
                    archHeight: 0.85,
                    leftAnchor: [-0.9, 0] as [number, number],
                    rightAnchor: [0.9, 0] as [number, number],
                  };

    return {
      id: `spread-${pageNum}-${entry.slug}`,
      index: idx,
      title: `${pageNum}. Scene ${pageNum}`,
      narrationText: `Look at scene ${pageNum}.`,
      sentences: [
        {
          id: sentenceId,
          text: `Look at scene ${pageNum}.`,
          words: [
            { word: 'Look', startMs: 0, endMs: 320, isTargetVocabulary: false },
            { word: 'at', startMs: 320, endMs: 560, isTargetVocabulary: false },
            { word: 'scene', startMs: 560, endMs: 920, isTargetVocabulary: true },
            { word: `${pageNum}.`, startMs: 920, endMs: 1280, isTargetVocabulary: false },
          ],
        },
      ],
      sceneLayers: [],
      mechanisms: [mechanism],
      characters: [
        {
          id: charId,
          name: `Friend ${pageNum}`,
          position: [-0.6, 0, 0.5] as [number, number, number],
          scale: 1,
          initialState: 'idle' as const,
          states: {
            idle: {
              format: 'rgb-alpha-stacked-mp4' as const,
              codec: 'h264' as const,
              src: `/stage-books/${entry.slug}/placeholder.mp4`,
              durationMs: 1200,
            },
          },
        },
      ],
      hotspots: [
        {
          id: hsId,
          label: `Scene ${pageNum} prop`,
          spokenWord: 'scene',
          position: [0.6, 0.3, 0.6] as [number, number, number],
          radius: 0.6,
          linkedMechanismId: mechId,
        },
      ],
      audioTracks: [],
      autoPlayTimeline: {
        totalDurationMs: 1800,
        autoAdvanceOnComplete: idx < 5,
        cues: [{ id: `s${pageNum}-cue-hl`, action: 'highlight-sentence' as const, sentenceId, atMs: 0 }],
      },
      interactiveTask: {
        id: `s${pageNum}-task`,
        kind: (type === 'wheel' ? 'spin-wheel' : 'pull-mechanism') as 'spin-wheel' | 'pull-mechanism',
        promptText: `Try the scene ${pageNum} pop-up!`,
        hintText: 'Tap the glowing piece.',
        successMessage: 'Great job!',
        targetIds: [mechId],
      },
    };
  });

  return StageManifestSchema.parse({
    schemaVersion: '1.0.0',
    id: entry.slug,
    title: entry.title,
    subtitle: entry.subtitle,
    author: 'PaperStage Studio',
    locale: 'en-US',
    englishLevel: { ortStage: 1, cefr: 'Pre-A1' },
    targetAge: { min: 2, max: 3 },
    theme: {
      aesthetic: 'warm-healing-cream',
      backgroundHex: '#FAF5EB',
      paperHex: '#FBF6EC',
      primaryAccentHex: '#E5954E',
      secondaryAccentHex: '#6F9272',
      inkHex: '#4A382B',
    },
    supportedModes: ['auto-read', 'point-and-read', 'interactive-task'],
    cover: {
      title: entry.title,
      subtitle: entry.subtitle,
      coverColor: entry.coverColor,
      spineColor: '#4A382B',
      foilColor: '#FFF8EB',
      ctaLabel: 'Open Book',
    },
    spreads,
  });
}

/** 提取当前场景内所有可见网格的世界变换矩阵快照 */
function pose(set: Diorama): number[] {
  set.root.updateMatrixWorld();
  const result: number[] = [];
  set.root.traverseVisible((obj) => {
    if (obj instanceof Mesh) result.push(...obj.matrixWorld.elements);
  });
  return result;
}

/** 使用无头 CutProvider 构建指定页的 Diorama，同时校验贴图键与图集声明一致 */
function buildDiorama(mod: BookStageModule, manifest: BookManifest, index: number): Diorama {
  const recipe = mod.planSpread(manifest, index);
  const localAtlas = recipe.atlas ?? mod.atlas;
  const set = new Diorama(
    index,
    recipe.floor,
    recipe.spread,
    (source) => {
      if (typeof source === 'string') {
        const localRect = localAtlas[source];
        if (localRect) {
          expect(recipe.sheets, `${manifest.id}[${index}] 缺少本地图集 ${localRect[0]}`).toContain(
            localRect[0],
          );
        } else if (source in art) {
          const globalSheet = art[source as keyof typeof art][0];
          expect(recipe.sheets, `${manifest.id}[${index}] 缺少公共图集 ${globalSheet}`).toContain(
            globalSheet,
          );
        } else {
          throw new Error(`${manifest.id}[${index}] 引用了未注册精灵键 "${source}"`);
        }
      }
      return undefined;
    },
    undefined,
    recipe.lighting,
  );
  // 与运行时 compose() 保持一致，确保默认/自定义环境构建路径一致
  if (recipe.customEnvironment) {
    recipe.build(set);
  } else {
    compose(set, plan(manifest, index));
  }
  return set;
}

describe('10 Level-1 English 3D Pop-Up Books — registry, manifests & 70 deterministic dioramas', () => {
  const catalogPath = join(STAGE_BOOKS_DIR, 'index.json');
  const catalogRaw = readFileSync(catalogPath, 'utf8');
  const catalogJson = JSON.parse(catalogRaw) as { books: StageCatalogEntry[] };

  it('registers all 10 level-1 pop-up modules and keeps stage-books/index.json strictly pure English', () => {
    // 1) 校验目录 JSON 零中文、零拼音、零中文标点
    expect(catalogRaw).not.toMatch(DISALLOWED_PRINT);
    expect(catalogJson.books).toHaveLength(10);
    expect(catalogJson.books.map((b) => b.slug)).toEqual([...LEVEL1_STAGE_SLUGS]);

    // 2) 校验 bookRegistry 同步注册了全部 10 个模块且音频/装帧配置完备
    const modules = listBookStageModules();
    expect(modules).toHaveLength(10);
    expect(modules.map((m) => m.slug)).toEqual([...LEVEL1_STAGE_SLUGS]);

    for (const entry of catalogJson.books) {
      expect(entry.id).toBe(entry.slug);
      expect(entry.spreadCount).toBe(6);
      expect(entry.manifestPath).toBe(`/stage-books/${entry.slug}/book.json`);
      const mod = bookRegistry.get(entry.slug);
      expect(mod, `bookRegistry 缺少 ${entry.slug}`).toBeDefined();
      expect(mod!.audio).toMatchObject({
        bgmUrl: `/stage-books/${entry.slug}/bgm.mp3`,
        sfxUrl: `/stage-books/${entry.slug}/sfx.mp3`,
        sfxManifestUrl: `/stage-books/${entry.slug}/sfx.json`,
        voiceUrl: `/stage-books/${entry.slug}/voice.mp3`,
        voiceManifestUrl: `/stage-books/${entry.slug}/voice.json`,
      });
    }
  });

  it.each(catalogJson.books)(
    '$slug: validates pure-English manifest & 7 deterministic dioramas (cover + 6 spreads)',
    (entry) => {
      const mod = bookRegistry.get(entry.slug)!;
      const manifestFile = join(STAGE_BOOKS_DIR, entry.slug, 'book.json');
      const hasPublishedManifest = existsSync(manifestFile);

      if (process.env.STRICT_STAGE_BOOKS === '1') {
        expect(hasPublishedManifest, `缺少已发布的 ${manifestFile}`).toBe(true);
      }

      let manifest: BookManifest;
      if (hasPublishedManifest) {
        const rawText = readFileSync(manifestFile, 'utf8');
        expect(rawText, `${entry.slug}/book.json 不得包含中文、拼音或中文全角标点`).not.toMatch(
          DISALLOWED_PRINT,
        );
        manifest = StageManifestSchema.parse(JSON.parse(rawText));
        expect(manifest.id).toBe(entry.slug);
        expect(manifest.title).toBe(entry.title);
        expect(manifest.guide).toBeUndefined();
        expect(manifest.spreads).toHaveLength(6);

        // 校验 6 页独立场景：spread.id、标题、故事正文与机关 ID 全书唯一
        const spreadIds = new Set<string>();
        const spreadTitles = new Set<string>();
        const sentences = new Set<string>();
        const mechIds = new Set<string>();
        for (const [i, spread] of manifest.spreads.entries()) {
          expect(spread.index).toBe(i);
          expect(spreadIds.has(spread.id)).toBe(false);
          spreadIds.add(spread.id);

          const cleanTitle = spread.title.replace(/^\d+\.\s*/, '').trim();
          expect(spreadTitles.has(cleanTitle)).toBe(false);
          spreadTitles.add(cleanTitle);

          const lineText = spread.sentences.map((s) => s.text.trim()).join(' ');
          expect(sentences.has(lineText)).toBe(false);
          sentences.add(lineText);

          expect(spread.mechanisms.length).toBeGreaterThan(0);
          expect(spread.interactiveTask).toBeDefined();
          for (const mech of spread.mechanisms) {
            expect(mechIds.has(mech.id)).toBe(false);
            mechIds.add(mech.id);
          }
        }
      } else {
        manifest = createFallbackManifest(entry);
      }

      // 校验封面（-1）+ 全部 6 页（0..5）共 7 个 3D Diorama 的确定性与零漂移不变量
      for (let index = -1; index < manifest.spreads.length; index++) {
        const set = buildDiorama(mod, manifest, index);
        expect(set.handles.size, `${entry.slug}[${index}] 至少需要 1 个可交互锚点`).toBeGreaterThan(0);

        set.step(0, 0, 1, {}, null, true);
        const start = pose(set);
        expect(start.length, `${entry.slug}[${index}] 场景应包含可见 3D 网格`).toBeGreaterThan(0);
        expect(start.every(Number.isFinite)).toBe(true);

        // 每个机关推至 0.67 均需触发真实 3D 矩阵变化
        for (const mech of set.spread?.mechanisms ?? []) {
          expect(set.handles.has(mech.id), `${entry.slug}[${index}] 未绑定机关 ${mech.id}`).toBe(true);
          set.step(0, 0, 1, { [mech.id]: 0.67 }, null, true);
          const moved = pose(set);
          expect(moved.every(Number.isFinite)).toBe(true);
          expect(moved, `${entry.slug}[${index}] 机关 ${mech.id} 推至 0.67 后未产生 3D 形变`).not.toEqual(
            start,
          );
        }

        // 连续运行 720 帧（12 秒）与直跳第 12 秒逐矩阵完全一致（杜绝帧间漂移与 NaN）
        const allOpen = Object.fromEntries((set.spread?.mechanisms ?? []).map((m) => [m.id, 1]));
        for (let frame = 0; frame < 720; frame++) {
          set.step(frame / 60, 1 / 60, 1, allOpen, null, true);
        }
        set.step(12, 1 / 60, 1, allOpen, null, true);
        const settled = pose(set);
        expect(settled.every(Number.isFinite), `${entry.slug}[${index}] 720 帧后出现非有限矩阵值`).toBe(
          true,
        );

        const fresh = buildDiorama(mod, manifest, index);
        fresh.step(12, 1 / 60, 1, allOpen, null, true);
        expect(settled, `${entry.slug}[${index}] 存在帧间累加漂移`).toEqual(pose(fresh));

        // 复位归零与收折压平
        set.step(0, 0, 1, {}, null, true);
        expect(pose(set)).toEqual(start);
        set.step(0, 0, 0, {}, null, true);
        expect(pose(set)).toEqual([]);

        // dispose() 后场景根节点应彻底清零无残留
        set.dispose();
        fresh.dispose();
        expect(set.root.children).toHaveLength(0);
        expect(fresh.root.children).toHaveLength(0);
      }
    },
  );
});
