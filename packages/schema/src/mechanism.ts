import { z } from 'zod';
import {
  AssetRefSchema,
  ColorHexSchema,
  PageSideSchema,
  PbrMaterialPresetSchema,
  Vec2Schema,
  Vec3Schema,
} from './common.ts';

const BaseMechanismSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  side: PageSideSchema.default('center'),
  position: Vec3Schema,
  rotationYDeg: z.number().finite().default(0),
  color: ColorHexSchema.default('#E8C08B'),
  accentColor: ColorHexSchema.optional(),
  materialPreset: PbrMaterialPresetSchema.optional(),
  asset: AssetRefSchema.optional(),
  /** Threshold of spread openProgress at which this mechanism starts unfolding (0..1) */
  unfoldStart: z.number().min(0).max(1).default(0),
  /** Threshold of spread openProgress at which this mechanism finishes unfolding (0..1) */
  unfoldEnd: z.number().min(0).max(1).default(1),
});

export const VFoldMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('v-fold'),
  foldAngleDeg: z.number().min(10).max(175),
  creaseOffset: z.number().finite().default(0),
  width: z.number().positive(),
  height: z.number().positive(),
  depth: z.number().positive(),
  anchor: Vec2Schema.default([0, 0]),
});

export const ParallelBoxMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('parallel-box'),
  width: z.number().positive(),
  height: z.number().positive(),
  depth: z.number().positive(),
  strutLength: z.number().positive(),
  offsetX: z.number().finite().default(0),
  offsetZ: z.number().finite().default(0),
});

export const FlapMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('flap'),
  hingeEdge: z.enum(['left', 'right', 'top', 'bottom']),
  width: z.number().positive(),
  height: z.number().positive(),
  maxOpenAngleDeg: z.number().min(15).max(180).default(135),
  underneathAsset: AssetRefSchema.optional(),
  revealText: z.string().optional(),
});

export const PullTabMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('pull-tab'),
  direction: z.enum(['left', 'right', 'up', 'down']),
  travelDistance: z.number().positive(),
  tabWidth: z.number().positive(),
  tabHeight: z.number().positive(),
  targetMechanismId: z.string().min(1).optional(),
});

export const WheelMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('wheel'),
  radius: z.number().positive(),
  segments: z.number().int().min(2).max(12),
  initialAngleDeg: z.number().finite().default(0),
  stepAngleDeg: z.number().positive().default(60),
  pivot: Vec2Schema.default([0, 0]),
});

export const AccordionBridgeMechanismSchema = BaseMechanismSchema.extend({
  type: z.literal('accordion-bridge'),
  folds: z.number().int().min(2).max(16),
  spanWidth: z.number().positive(),
  bridgeDepth: z.number().positive(),
  archHeight: z.number().positive(),
  leftAnchor: Vec2Schema,
  rightAnchor: Vec2Schema,
});

export const MechanismSpecSchema = z
  .discriminatedUnion('type', [
    VFoldMechanismSchema,
    ParallelBoxMechanismSchema,
    FlapMechanismSchema,
    PullTabMechanismSchema,
    WheelMechanismSchema,
    AccordionBridgeMechanismSchema,
  ])
  .superRefine((val, ctx) => {
    if (val.unfoldStart >= val.unfoldEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unfoldEnd'],
        message: 'unfoldEnd must be strictly greater than unfoldStart',
      });
    }
  });

export type VFoldMechanism = z.infer<typeof VFoldMechanismSchema>;
export type ParallelBoxMechanism = z.infer<typeof ParallelBoxMechanismSchema>;
export type FlapMechanism = z.infer<typeof FlapMechanismSchema>;
export type PullTabMechanism = z.infer<typeof PullTabMechanismSchema>;
export type WheelMechanism = z.infer<typeof WheelMechanismSchema>;
export type AccordionBridgeMechanism = z.infer<typeof AccordionBridgeMechanismSchema>;
export type MechanismSpec = z.infer<typeof MechanismSpecSchema>;
