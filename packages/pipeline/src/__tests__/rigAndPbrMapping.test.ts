import { describe, expect, it } from 'vitest';
import { parseBookManifest } from '@paperstage/schema';
import {
  resolvePipelineMaterialPreset,
  resolvePipelineRigTemplate,
} from '../stages/popupMotionDirector.ts';
import { runBookPipeline } from '../pipeline.ts';

describe('Pipeline 3D Rig & PBR Material Preset Mapping', () => {
  it('maps newly generated book themes to 3D rig templates and PBR presets while staying under 250 MB GPU budget', async () => {
    const result = await runBookPipeline({
      theme: "Lumi's Lantern Walk",
      englishLevel: 'ort-stage-1-plus',
      spreadCount: 6,
      offline: true,
      dryRun: true,
    });

    const manifest = parseBookManifest(result.manifest);
    expect(manifest.spreads.length).toBe(6);

    for (const spread of manifest.spreads) {
      expect(spread.groundMaterialPreset).toBeDefined();
      expect(spread.lightingMood).toBeDefined();
      for (const mech of spread.mechanisms) {
        expect(mech.materialPreset).toBeDefined();
      }
      for (const char of spread.characters) {
        expect(char.rig).toBeDefined();
        expect(char.rig?.renderMode).toBe('procedural-3d');
        expect(char.rig?.template).toBeDefined();
        expect(char.rig?.actionClip).toBeDefined();
      }
    }

    // Lumi's Lantern Walk protagonist gets fox rig + lantern prop
    const firstChar = manifest.spreads[0]?.characters[0];
    expect(firstChar?.rig?.prop).toBe('lantern');
    expect(result.popupMotion.maxSlidingWindowGpuMb).toBeLessThan(250);
  });

  it('resolves rig templates and material presets deterministically across species and settings', () => {
    expect(resolvePipelineRigTemplate('Pip', 'bear cub')).toBe('pip');
    expect(resolvePipelineRigTemplate('Momo', 'tabby cat')).toBe('momo');
    expect(resolvePipelineRigTemplate('Buzzy', 'bumblebee')).toBe('buzzy');
    expect(resolvePipelineRigTemplate('Clover', 'fluffy bunny')).toBe('bunny');
    expect(resolvePipelineRigTemplate('Lumi', 'little fox')).toBe('fox');
    expect(resolvePipelineRigTemplate('Pebble', 'hedgehog')).toBe('critter');

    expect(resolvePipelineMaterialPreset('Wooden Kitchen Table', 'parallel-box')).toBe('wood');
    expect(resolvePipelineMaterialPreset('Towering Forest Tree', 'v-fold')).toBe('bark');
    expect(resolvePipelineMaterialPreset('Giant Flower Petal', 'flap')).toBe('petal');
    expect(resolvePipelineMaterialPreset('Stream Crossing', 'accordion-bridge')).toBe('wood');
    expect(resolvePipelineMaterialPreset('Babbling Water Brook', 'parallel-box')).toBe('water');
  });
});
