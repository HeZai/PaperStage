import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildProceduralCharacterRig,
  resolveCharacterRigTemplate,
  type CharacterRigTemplate,
} from '../proceduralCharacterRig.ts';
import {
  disposeAllPbrTextures,
  getPbrCacheStats,
} from '../../renderer/proceduralPbrTextures.ts';

afterEach(() => {
  disposeAllPbrTextures();
});

describe('buildProceduralCharacterRig', () => {
  it('builds Pip with complete hierarchical bone chain, knitted scarf, and honey-jar prop', () => {
    const rig = buildProceduralCharacterRig({
      idOrName: 'char-pip-s3 Pip the Bear',
      rigSpec: {
        template: 'pip',
        renderMode: 'procedural-3d',
        prop: 'honey-jar',
      },
      pbrTextureSize: 32,
    });

    expect(rig.template).toBe('pip');

    // Verify strict parent -> child bone hierarchy
    const { bones } = rig;
    expect(bones.hips.parent).toBe(bones.root);
    expect(bones.spine.parent).toBe(bones.hips);
    expect(bones.chest.parent).toBe(bones.spine);
    expect(bones.head.parent).toBe(bones.chest);
    expect(bones.leftEar.parent).toBe(bones.head);
    expect(bones.rightEar.parent).toBe(bones.head);
    expect(bones.snout.parent).toBe(bones.head);
    expect(bones.leftEye.parent).toBe(bones.head);
    expect(bones.rightEye.parent).toBe(bones.head);
    expect(bones.leftEyelid.parent).toBe(bones.head);
    expect(bones.rightEyelid.parent).toBe(bones.head);
    expect(bones.leftArm.parent).toBe(bones.chest);
    expect(bones.leftForearm.parent).toBe(bones.leftArm);
    expect(bones.rightArm.parent).toBe(bones.chest);
    expect(bones.rightForearm.parent).toBe(bones.rightArm);
    expect(bones.leftLeg.parent).toBe(bones.hips);
    expect(bones.rightLeg.parent).toBe(bones.hips);

    // Pip-specific scarf & prop
    expect(bones.scarf).toBeDefined();
    expect(bones.scarf?.parent).toBe(bones.chest);
    expect(bones.scarfTail?.parent).toBe(bones.scarf);
    expect(bones.propMount?.children.length).toBeGreaterThan(0);

    // Uses MeshPhysicalMaterial for clay/plush sheen
    const hasPhysicalMat = rig.materials.some((m) => m instanceof THREE.MeshPhysicalMaterial);
    expect(hasPhysicalMat).toBe(true);
    expect(rig.geometries.length).toBeGreaterThan(8);

    // Disposal releases shared plush PBR texture when ref-count hits 0
    expect(getPbrCacheStats().activeEntries).toBe(1);
    rig.dispose();
    expect(rig.isDisposed()).toBe(true);
    expect(getPbrCacheStats().activeEntries).toBe(0);
  });

  it('builds Momo with 3-segment articulated tail and pointy ears', () => {
    const rig = buildProceduralCharacterRig({
      idOrName: 'char-momo-s3 Momo the Cat',
      pbrTextureSize: 32,
    });

    expect(rig.template).toBe('momo');
    expect(rig.bones.tail).toBeDefined();
    expect(rig.bones.tail?.parent).toBe(rig.bones.hips);
    expect(rig.bones.tailMid?.parent).toBe(rig.bones.tail);
    expect(rig.bones.tailTip?.parent).toBe(rig.bones.tailMid);

    rig.dispose();
    expect(rig.isDisposed()).toBe(true);
  });

  it('builds Buzzy with translucent 3D wings and antennae', () => {
    const rig = buildProceduralCharacterRig({
      idOrName: 'char-buzzy-s1 Buzzy Bee',
      pbrTextureSize: 32,
    });

    expect(rig.template).toBe('buzzy');
    expect(rig.bones.leftWing).toBeDefined();
    expect(rig.bones.rightWing).toBeDefined();
    expect(rig.bones.leftWing?.parent).toBe(rig.bones.chest);
    expect(rig.bones.rightWing?.parent).toBe(rig.bones.chest);
    expect(rig.bones.antennae?.parent).toBe(rig.bones.head);

    rig.dispose();
  });

  it('supports all generic theme templates and resolves keywords deterministically', () => {
    const templates: CharacterRigTemplate[] = [
      'pip',
      'momo',
      'buzzy',
      'bear',
      'cat',
      'bee',
      'bunny',
      'fox',
      'critter',
    ];

    for (const template of templates) {
      const rig = buildProceduralCharacterRig({
        rigSpec: { template, renderMode: 'procedural-3d' },
        pbrTextureSize: 16,
      });
      expect(rig.template).toBe(template);
      expect(rig.bones.root.children.length).toBeGreaterThan(0);
      expect(rig.restPose.size).toBeGreaterThanOrEqual(15);
      rig.dispose();
    }

    expect(resolveCharacterRigTemplate('Lumi the Lantern Fox')).toBe('fox');
    expect(resolveCharacterRigTemplate('Clover Bunny')).toBe('bunny');
    expect(resolveCharacterRigTemplate('Mystery Woodland Friend')).toBe('critter');
  });
});
