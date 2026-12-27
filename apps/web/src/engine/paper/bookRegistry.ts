import { registerDialogueResolver } from '../readingModes/readingModeController.ts';
import {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type AtlasJsonDocument,
  type AtlasJsonEntry,
  type BookAudioConfig,
  type BookBindingTheme,
  type BookCharacterDialogue,
  type BookLighting,
  type BookSceneRecipe,
  type BookStageModule,
} from './bookTypes.ts';
import { bearBorrowsTheMoon } from './books/bearBorrowsTheMoon.ts';
import { cloudBakery } from './books/cloudBakery.ts';
import { elephantBoots } from './books/elephantBoots.ts';
import { grumpyLittleTrain } from './books/grumpyLittleTrain.ts';
import { hedgehogPeeksOut } from './books/hedgehogPeeksOut.ts';
import { leafBoatAhoy } from './books/leafBoatAhoy.ts';
import { rabbitOnTheWall } from './books/rabbitOnTheWall.ts';
import { seedStretches } from './books/seedStretches.ts';
import { spoonInTheBath } from './books/spoonInTheBath.ts';
import { whaleTakesABreath } from './books/whaleTakesABreath.ts';

export {
  atlasFromJson,
  defaultBookAudio,
  sheetsFromAtlasJson,
  type AtlasJsonDocument,
  type AtlasJsonEntry,
  type BookAudioConfig,
  type BookBindingTheme,
  type BookCharacterDialogue,
  type BookLighting,
  type BookSceneRecipe,
  type BookStageModule,
};

/** 已注册的全部 10 本幼儿启蒙 3D 机关书模块（同步静态注册，兼容 Worker 与单文件离线打包） */
const REGISTERED_MODULES: readonly BookStageModule[] = [
  bearBorrowsTheMoon,
  whaleTakesABreath,
  cloudBakery,
  hedgehogPeeksOut,
  spoonInTheBath,
  leafBoatAhoy,
  rabbitOnTheWall,
  elephantBoots,
  grumpyLittleTrain,
  seedStretches,
];

/** 按 slug 索引的 3D 机关书注册表 */
export const bookRegistry: ReadonlyMap<string, BookStageModule> = new Map(
  REGISTERED_MODULES.map((mod) => [mod.slug, mod]),
);

/** 按书籍 id/slug 查询对应的 3D 机关书模块 */
export function getBookStageModule(slug: string): BookStageModule | undefined {
  return bookRegistry.get(slug);
}

/** 列出所有已注册的 3D 机关书模块（供单元测试与书架校验） */
export function listBookStageModules(): readonly BookStageModule[] {
  return REGISTERED_MODULES;
}

// 仅在 /stage/ 加载 3D 场景引擎时向 readingModeController 注入对话解析器，避免主书架打包引入 Three.js
registerDialogueResolver((character, spread, bookSlug) => {
  if (bookSlug) {
    const mod = bookRegistry.get(bookSlug);
    const cue = mod?.getCharacterDialogue?.(character.id, spread.index, spread);
    if (cue) return cue;
  }
  return undefined;
});
