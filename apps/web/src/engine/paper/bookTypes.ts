import type { BookManifest, SpreadSpec } from '@paperstage/schema';
import type { AtlasMap, JointsMap, PaperContext, SheetUrlMap } from './art.ts';
import type { Diorama } from './diorama.ts';
import type { Floor } from './paint.ts';

/** 单页 3D 光照色温配置（未配置时默认沿用 Pip 经典暖光/暮色配置） */
export interface BookLighting {
  ambient: string | number;
  key: string | number;
  duskAmbient?: string | number;
  duskKey?: string | number;
  ambientIntensity?: number;
  keyIntensity?: number;
}

/** 书体硬壳装帧布面与丝带书签主题色 */
export interface BookBindingTheme {
  boardDark: string;
  boardMid: string;
  boardLight: string;
  ribbon: string;
}

/** 单本 3D 机关书专属音频资源路径（GPT sound BGM/SFX + 纯英文语音雪碧图） */
export interface BookAudioConfig {
  bgmUrl: string;
  sfxUrl: string;
  sfxManifestUrl: string;
  voiceUrl: string;
  voiceManifestUrl: string;
}

/** 通用场景配方（兼容原有 Pip/Lumi 场景与 10 本按书定制场景） */
export interface BookSceneRecipe {
  floor: Floor;
  /** 本页需要加载的图集 ID（可为全局 Sheet 或本书 sheets 中声明的本地图集键） */
  sheets: string[];
  /** 可选：本地图集路径映射（若省略则自动继承 BookStageModule.sheets） */
  sheetUrls?: SheetUrlMap;
  /** 可选：本地精灵裁切矩形表（若省略则自动继承 BookStageModule.atlas） */
  atlas?: AtlasMap;
  /** 可选：本地关节切分 SVG 路径表（若省略则自动继承 BookStageModule.joints） */
  joints?: JointsMap;
  /** 可选：自定义页面底图绘制（自动保留统一纸框、中缝折痕与颗粒质感） */
  paintGround?: (ctx: PaperContext, index: number) => void;
  /** 可选：自定义纸底外框底色与细线描边色 */
  groundBorder?: { paper?: string; line?: string };
  /** 可选：本页 3D 光照色温 */
  lighting?: BookLighting;
  /** 可选：是否跳过默认的蓝天草丘 environment()（每本定制书默认可自行构建专属背景） */
  customEnvironment?: boolean;
  /** 3D 立体场景构建回调 */
  build: (set: Diorama) => void;
  spread?: SpreadSpec;
}

/** 点读角色对话返回结构 */
export interface BookCharacterDialogue {
  line: string;
  sfx: string;
}

/** 单本 3D 机关书插件模块契约（供 10 本启蒙书并行独立实现） */
export interface BookStageModule {
  slug: string;
  /** 本书透明纸艺图集映射：sheetKey -> '/paper/books/<slug>/sheet-1.webp' */
  sheets: SheetUrlMap;
  /** 本书精灵切片矩形表：artKey -> [sheetKey, left, top, right, bottom] */
  atlas: AtlasMap;
  /** 可选：关节切分 SVG Path2D 表 */
  joints?: JointsMap;
  /** 可选：书体硬壳装帧主题色 */
  bindingTheme?: BookBindingTheme;
  /** 可选：本书专属音频路径 */
  audio?: BookAudioConfig;
  /** 规划封面（index = -1）与各内页（index = 0..N-1）的 3D 场景配方 */
  planSpread: (manifest: BookManifest, index: number) => BookSceneRecipe;
  /** 可选：点读模式下点击角色返回的纯英文台词与 SFX ID */
  getCharacterDialogue?: (
    characterId: string,
    spreadIndex: number,
    spread: SpreadSpec,
  ) => BookCharacterDialogue | undefined;
}

/** `apps/web/public/paper/books/<slug>/atlas.json` 的精灵条目标准格式 */
export interface AtlasJsonEntry {
  sheet: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `apps/web/public/paper/books/<slug>/atlas.json` 顶层文档格式 */
export interface AtlasJsonDocument {
  sheets?: Record<string, { path: string }>;
  sprites: Record<string, AtlasJsonEntry>;
}

/** 将 atlas.json（或其中的 sprites 字典）无损转换为引擎使用的 [sheet, l, t, r, b] 矩形表 */
export function atlasFromJson(
  raw: AtlasJsonDocument | Record<string, AtlasJsonEntry>,
): AtlasMap {
  const sprites =
    'sprites' in raw && raw.sprites && typeof raw.sprites === 'object'
      ? (raw.sprites as Record<string, AtlasJsonEntry>)
      : (raw as Record<string, AtlasJsonEntry>);
  const result: AtlasMap = {};
  for (const [key, item] of Object.entries(sprites)) {
    result[key] = [item.sheet, item.x, item.y, item.x + item.w, item.y + item.h];
  }
  return result;
}

/** 从 atlas.json 顶层文档中提取图集路径映射表（sheetKey -> '/paper/books/<slug>/sheet-1.webp'） */
export function sheetsFromAtlasJson(raw: AtlasJsonDocument): SheetUrlMap {
  const result: SheetUrlMap = {};
  for (const [key, info] of Object.entries(raw.sheets ?? {})) {
    if (info?.path) result[key] = info.path;
  }
  return result;
}

/** 生成某本 3D 机关书在 `/stage-books/<slug>/` 下的标准音频路径配置 */
export function defaultBookAudio(slug: string): BookAudioConfig {
  const base = `/stage-books/${slug}`;
  return {
    bgmUrl: `${base}/bgm.mp3`,
    sfxUrl: `${base}/sfx.mp3`,
    sfxManifestUrl: `${base}/sfx.json`,
    voiceUrl: `${base}/voice.mp3`,
    voiceManifestUrl: `${base}/voice.json`,
  };
}
