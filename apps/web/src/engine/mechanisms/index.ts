import type { MechanismSpec } from '@paperstage/schema';
import { AccordionBridgeController } from './accordionBridge.ts';
import { FlapController } from './flap.ts';
import { ParallelBoxController } from './parallelBox.ts';
import { PullTabController } from './pullTab.ts';
import { VFoldController } from './vFold.ts';
import { WheelController } from './wheel.ts';

export * from './types.ts';
export * from './vFold.ts';
export * from './parallelBox.ts';
export * from './flap.ts';
export * from './pullTab.ts';
export * from './wheel.ts';
export * from './accordionBridge.ts';
export * from './paperMaterial.ts';

export type AnyMechanismController =
  | VFoldController
  | ParallelBoxController
  | FlapController
  | PullTabController
  | WheelController
  | AccordionBridgeController;

export function createMechanismController(spec: MechanismSpec): AnyMechanismController {
  switch (spec.type) {
    case 'v-fold':
      return new VFoldController(spec);
    case 'parallel-box':
      return new ParallelBoxController(spec);
    case 'flap':
      return new FlapController(spec);
    case 'pull-tab':
      return new PullTabController(spec);
    case 'wheel':
      return new WheelController(spec);
    case 'accordion-bridge':
      return new AccordionBridgeController(spec);
  }
}
