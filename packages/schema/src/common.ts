import { z } from 'zod';

export const Vec2Schema = z.tuple([z.number().finite(), z.number().finite()]);
export type Vec2 = z.infer<typeof Vec2Schema>;

export const Vec3Schema = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const ColorHexSchema = z
  .string()
  .regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/, 'Must be a valid 6- or 8-digit hex color');
export type ColorHex = z.infer<typeof ColorHexSchema>;

export const ReadingModeSchema = z.enum([
  'auto-read',
  'point-and-read',
  'interactive-task',
]);
export type ReadingMode = z.infer<typeof ReadingModeSchema>;

export const PageSideSchema = z.enum(['left', 'right', 'center']);
export type PageSide = z.infer<typeof PageSideSchema>;

export const AssetRefSchema = z.object({
  id: z.string().min(1),
  src: z.string().min(1),
  mimeType: z.string().min(1).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  alt: z.string().optional(),
});
export type AssetRef = z.infer<typeof AssetRefSchema>;

export const PbrMaterialPresetSchema = z.enum([
  'cardstock',
  'wood',
  'grass',
  'bark',
  'petal',
  'water',
  'plush',
]);
export type PbrMaterialPreset = z.infer<typeof PbrMaterialPresetSchema>;

export const CharacterRigTemplateSchema = z.enum([
  'pip',
  'momo',
  'buzzy',
  'bear',
  'cat',
  'bee',
  'bunny',
  'fox',
  'critter',
]);
export type CharacterRigTemplate = z.infer<typeof CharacterRigTemplateSchema>;

export const CharacterPropKindSchema = z.enum([
  'none',
  'honey-jar',
  'spoon',
  'lantern',
  'basket',
]);
export type CharacterPropKind = z.infer<typeof CharacterPropKindSchema>;

export const CharacterActionClipSchema = z.enum([
  'hop',
  'wave',
  'walk',
  'eat-honey',
  'spin',
  'buzz-loop',
]);
export type CharacterActionClip = z.infer<typeof CharacterActionClipSchema>;
