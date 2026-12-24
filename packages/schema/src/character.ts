import { z } from 'zod';
import {
  CharacterActionClipSchema,
  CharacterPropKindSchema,
  CharacterRigTemplateSchema,
  ColorHexSchema,
  PageSideSchema,
  Vec2Schema,
  Vec3Schema,
} from './common.ts';

export const CharacterStateNameSchema = z.enum([
  'idle',
  'action',
  'story-sequence',
]);
export type CharacterStateName = z.infer<typeof CharacterStateNameSchema>;

/**
 * Stacked RGB + Alpha H.264 MP4 asset specification for iOS Safari / WebGL
 * alpha-matted character animation without WebM VP9 compatibility gaps.
 */
export const StackedAlphaVideoAssetSchema = z.object({
  format: z.literal('rgb-alpha-stacked-mp4'),
  codec: z.literal('h264'),
  alphaLayout: z.enum(['top-bottom', 'left-right']).default('top-bottom'),
  src: z.string().min(1),
  posterSrc: z.string().min(1).optional(),
  fps: z.number().int().min(12).max(60).default(24),
  durationMs: z.number().int().positive(),
  loop: z.boolean().default(true),
  resolution: Vec2Schema.optional(),
});
export type StackedAlphaVideoAsset = z.infer<typeof StackedAlphaVideoAssetSchema>;

export const CharacterStatesMapSchema = z.object({
  idle: StackedAlphaVideoAssetSchema,
  action: StackedAlphaVideoAssetSchema.optional(),
  'story-sequence': StackedAlphaVideoAssetSchema.optional(),
});
export type CharacterStatesMap = z.infer<typeof CharacterStatesMapSchema>;

export const CharacterRenderModeSchema = z.enum([
  'procedural-3d',
  'stacked-video',
]);
export type CharacterRenderMode = z.infer<typeof CharacterRenderModeSchema>;

export const CharacterRigSpecSchema = z.object({
  template: CharacterRigTemplateSchema.optional(),
  renderMode: CharacterRenderModeSchema.default('procedural-3d'),
  primaryColor: ColorHexSchema.optional(),
  secondaryColor: ColorHexSchema.optional(),
  accentColor: ColorHexSchema.optional(),
  prop: CharacterPropKindSchema.optional(),
  actionClip: CharacterActionClipSchema.optional(),
});
export type CharacterRigSpec = z.infer<typeof CharacterRigSpecSchema>;

export const CharacterSpecSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    side: PageSideSchema.default('center'),
    position: Vec3Schema,
    scale: z.number().positive().default(1),
    initialState: CharacterStateNameSchema.default('idle'),
    states: CharacterStatesMapSchema,
    attachedMechanismId: z.string().min(1).optional(),
    rig: CharacterRigSpecSchema.optional(),
  })
  .superRefine((char, ctx) => {
    if (!char.states[char.initialState]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initialState'],
        message: `initialState "${char.initialState}" must have a corresponding video asset in states`,
      });
    }
  });
export type CharacterSpec = z.infer<typeof CharacterSpecSchema>;
