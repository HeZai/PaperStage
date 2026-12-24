import { z } from 'zod';
import { CharacterSpecSchema } from './character.ts';
import {
  AssetRefSchema,
  ColorHexSchema,
  PageSideSchema,
  PbrMaterialPresetSchema,
  Vec2Schema,
  Vec3Schema,
} from './common.ts';
import { MechanismSpecSchema } from './mechanism.ts';
import {
  AudioTrackSpecSchema,
  InteractiveTaskSpecSchema,
  SentenceSpecSchema,
  TimelineSpecSchema,
} from './timeline.ts';

export const SceneLayerSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  side: PageSideSchema.default('center'),
  depthOrder: z.number().int().nonnegative(),
  zOffset: z.number().finite().default(0),
  asset: AssetRefSchema.optional(),
  fallbackColor: ColorHexSchema.optional(),
});
export type SceneLayerSpec = z.infer<typeof SceneLayerSpecSchema>;

export const HotspotSpecSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  spokenWord: z.string().min(1),
  side: PageSideSchema.default('center'),
  position: Vec3Schema,
  hitRadius: z.number().positive().default(0.35),
  audioTrackId: z.string().min(1).optional(),
  linkedMechanismId: z.string().min(1).optional(),
  linkedCharacterId: z.string().min(1).optional(),
  badgeOffset: Vec2Schema.optional(),
});
export type HotspotSpec = z.infer<typeof HotspotSpecSchema>;

export const SpreadLightingMoodSchema = z.enum([
  'morning',
  'daylight',
  'forest',
  'sunset',
]);
export type SpreadLightingMood = z.infer<typeof SpreadLightingMoodSchema>;

export const SpreadSpecSchema = z.object({
  index: z.number().int().nonnegative(),
  id: z.string().min(1),
  title: z.string().min(1),
  leftPageColor: ColorHexSchema.default('#FAF3E3'),
  rightPageColor: ColorHexSchema.default('#FAF3E3'),
  groundMaterialPreset: PbrMaterialPresetSchema.optional(),
  lightingMood: SpreadLightingMoodSchema.optional(),
  sceneLayers: z.array(SceneLayerSpecSchema),
  mechanisms: z.array(MechanismSpecSchema),
  characters: z.array(CharacterSpecSchema),
  hotspots: z.array(HotspotSpecSchema),
  sentences: z.array(SentenceSpecSchema).min(1),
  audioTracks: z.array(AudioTrackSpecSchema),
  autoPlayTimeline: TimelineSpecSchema,
  interactiveTask: InteractiveTaskSpecSchema.optional(),
});
export type SpreadSpec = z.infer<typeof SpreadSpecSchema>;
