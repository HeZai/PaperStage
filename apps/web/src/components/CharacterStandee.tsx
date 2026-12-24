import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterSpec } from '@paperstage/schema';
import { getAudioMixer } from '../engine/audio/index.ts';
import {
  CharacterFSM,
  type StorySequenceCoordinator,
} from '../engine/character/characterFsm.ts';
import { KeyframeRigAnimator } from '../engine/character/keyframeAnimator.ts';
import {
  buildProceduralCharacterRig,
  resolveCharacterRigTemplate,
} from '../engine/character/proceduralCharacterRig.ts';
import { testCanvasAlphaHit } from '../engine/interaction/index.ts';
import { getCharacterDialogue } from '../engine/readingModes/index.ts';
import {
  AlphaStackedVideoMaterial,
  createStackedVideoTexture,
} from '../engine/renderer/AlphaStackedVideoMaterial.ts';
import {
  createProceduralStackedCharacterSurface,
  resolveCharacterArchetype,
} from '../engine/renderer/proceduralCharacterCanvas.ts';
import type { SlidingWindowManager } from '../engine/slidingWindow.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

interface CharacterStandeeProps {
  character: CharacterSpec;
  spreadIndex: number;
  openProgress: number;
  linkedOffset?: [number, number, number];
  coordinator: StorySequenceCoordinator;
  windowManager: SlidingWindowManager;
  onTriggerStorySequence: () => void;
}

/**
 * Living 3D character renderer:
 * - Defaults to the hierarchical multi-joint Procedural 3D Character Rig driven by
 *   KeyframeRigAnimator (Float32Array tracks + smooth cross-fades) and CharacterFSM.
 * - Preserves full AlphaStackedVideoMaterial compatibility when `character.rig.renderMode === 'stacked-video'`.
 * - Integrates cleanly with 3D pointer raycasting, hover feedback, Point-and-Read,
 *   Interactive Tasks, Auto-Read, and SlidingWindowManager GPU disposal.
 */
export function CharacterStandee({
  character,
  spreadIndex,
  openProgress,
  linkedOffset = [0, 0, 0],
  coordinator,
  windowManager,
  onTriggerStorySequence,
}: CharacterStandeeProps) {
  const useStackedVideo = character.rig?.renderMode === 'stacked-video';

  if (useStackedVideo) {
    return (
      <StackedVideoCharacterStandee
        character={character}
        spreadIndex={spreadIndex}
        openProgress={openProgress}
        linkedOffset={linkedOffset}
        coordinator={coordinator}
        windowManager={windowManager}
        onTriggerStorySequence={onTriggerStorySequence}
      />
    );
  }

  return (
    <Articulated3DCharacter
      character={character}
      spreadIndex={spreadIndex}
      openProgress={openProgress}
      linkedOffset={linkedOffset}
      coordinator={coordinator}
      windowManager={windowManager}
      onTriggerStorySequence={onTriggerStorySequence}
    />
  );
}

/**
 * Shared interaction handler for character tap across both 3D rig and stacked-video modes.
 */
function useCharacterInteraction(
  character: CharacterSpec,
  spreadIndex: number,
  linkedOffset: [number, number, number],
  fsm: CharacterFSM,
  onTriggerStorySequence: () => void,
) {
  const focusCameraOn = useReaderStore((s) => s.focusCameraOn);
  const readingMode = useReaderStore((s) => s.readingMode);
  const spread = useReaderStore((s) => s.manifest.spreads[spreadIndex]);
  const showFloatingBadge = useReaderStore((s) => s.showFloatingBadge);
  const submitTaskInteraction = useReaderStore((s) => s.submitTaskInteraction);

  return () => {
    if (character.states['story-sequence'] && Math.random() < 0.55) {
      onTriggerStorySequence();
    } else {
      fsm.triggerAction();
    }

    focusCameraOn({
      target: [
        character.position[0] + linkedOffset[0],
        0.55 + character.position[1],
        character.position[2] + linkedOffset[2],
      ],
      zoomFactor: 0.66,
      holdSeconds: 2.8,
    });

    if (readingMode === 'interactive-task') {
      const outcome = submitTaskInteraction(spreadIndex, {
        kind: 'tap-character',
        characterId: character.id,
      });
      if (outcome !== 'ignored') {
        return;
      }
    }

    if (spread) {
      const dialogue = getCharacterDialogue(character, spread);
      const mixer = getAudioMixer();
      mixer.playSfx(dialogue.sfx);
      showFloatingBadge({
        id: character.id,
        title: dialogue.line,
        subtitle: character.name,
        kind: 'dialogue',
      });
      void mixer.playSpeech({
        text: dialogue.line,
        rate: 0.94,
      });
    }
  };
}

/**
 * Default true 3D articulated character renderer using hierarchical bone rigs
 * and GC-friendly keyframe interpolation.
 */
function Articulated3DCharacter({
  character,
  spreadIndex,
  openProgress,
  linkedOffset = [0, 0, 0],
  coordinator,
  windowManager,
  onTriggerStorySequence,
}: CharacterStandeeProps) {
  const rootRef = useRef<THREE.Group>(null);
  const hoverScaleRef = useRef(1);
  const shadowRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  const characterCue = useReaderStore((s) => s.characterCue);

  const template = useMemo(
    () => resolveCharacterRigTemplate(`${character.id} ${character.name}`, character.rig?.template),
    [character.id, character.name, character.rig?.template],
  );

  const fsm = useMemo(
    () =>
      new CharacterFSM({
        initialState: character.initialState,
        defaultActionDurationMs: character.states.action?.durationMs ?? 1700,
        defaultStoryDurationMs: character.states['story-sequence']?.durationMs ?? 2800,
        storyLoops: character.states['story-sequence']?.loop ?? false,
        phaseOffsetSeconds: spreadIndex * 0.9 + character.position[0] * 0.5,
      }),
    [character, spreadIndex],
  );

  const animator = useMemo(
    () => new KeyframeRigAnimator(template, character.rig?.actionClip),
    [template, character.rig?.actionClip],
  );

  // Build 3D articulated rig & grounding contact shadow, registering clean disposal
  const resources = useMemo(() => {
    const rig = buildProceduralCharacterRig({
      idOrName: `${character.id} ${character.name}`,
      rigSpec: character.rig,
    });
    const isBee = template === 'buzzy' || template === 'bee';
    const shadowGeo = new THREE.CircleGeometry(isBee ? 0.24 : 0.36, 22);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#6C4F35',
      transparent: true,
      opacity: isBee ? 0.16 : 0.26,
      depthWrite: false,
    });
    // Generous invisible collider for small flying characters (5-7yo child-friendly tap area)
    const hitGeo = new THREE.SphereGeometry(isBee ? 0.42 : 0.48, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    windowManager.registerGeometry(spreadIndex, shadowGeo);
    windowManager.registerGeometry(spreadIndex, hitGeo);
    windowManager.registerMaterial(spreadIndex, shadowMat);
    windowManager.registerMaterial(spreadIndex, hitMat);
    windowManager.registerDisposeCallback(spreadIndex, () => {
      rig.dispose();
    });

    return { rig, shadowGeo, shadowMat, hitGeo, hitMat, isBee };
  }, [character.id, character.name, character.rig, spreadIndex, template, windowManager]);

  // Register with spread's multi-character story coordinator
  useEffect(() => {
    coordinator.register(character.id, fsm);
    return () => {
      coordinator.unregister(character.id);
    };
  }, [character.id, coordinator, fsm]);

  // Respond to SpreadTimelineRunner set-character-state cues
  useEffect(() => {
    if (
      characterCue &&
      characterCue.spreadIndex === spreadIndex &&
      characterCue.characterId === character.id
    ) {
      if (characterCue.state === 'action') {
        fsm.triggerAction();
      } else if (characterCue.state === 'story-sequence') {
        fsm.startStorySequence('cheer');
      } else {
        fsm.resetToIdle();
      }
    }
  }, [character.id, characterCue, fsm, spreadIndex]);

  // Update pointer cursor on hover
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (hovered) {
      document.body.style.cursor = 'pointer';
      return () => {
        document.body.style.cursor = '';
      };
    }
  }, [hovered]);

  const triggerInteraction = useCharacterInteraction(
    character,
    spreadIndex,
    linkedOffset,
    fsm,
    onTriggerStorySequence,
  );

  // Subtle facing toward center of book stage so characters look naturally engaged
  const baseYaw = useMemo(() => {
    if (character.position[0] < -0.5) return 0.22;
    if (character.position[0] > 0.5) return -0.22;
    return 0;
  }, [character.position]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const pose = fsm.step(dt);
    animator.update(dt, resources.rig, pose);

    const targetHoverScale = hovered ? 1.06 : 1.0;
    hoverScaleRef.current += (targetHoverScale - hoverScaleRef.current) * (1 - Math.exp(-14 * dt));

    if (rootRef.current) {
      const standAngle = (Math.PI / 2) * openProgress;
      rootRef.current.rotation.set(-(Math.PI / 2 - standAngle), baseYaw, 0);
      rootRef.current.position.set(
        character.position[0] + linkedOffset[0],
        0.04 + character.position[1] + linkedOffset[1],
        character.position[2] + linkedOffset[2],
      );
      const s = character.scale * hoverScaleRef.current * Math.max(0.01, Math.min(1, openProgress * 1.15));
      rootRef.current.scale.setScalar(s);
    }

    // Dynamically soften & shrink contact shadow when character jumps/hovers higher
    if (shadowRef.current) {
      const hipLift = Math.max(0, resources.rig.bones.hips.position.y - 0.24);
      const shadowScale = Math.max(0.6, 1 - hipLift * 0.75);
      shadowRef.current.scale.setScalar(shadowScale);
      resources.shadowMat.opacity = (resources.isBee ? 0.16 : 0.26) * shadowScale * openProgress;
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    triggerInteraction();
  };

  return (
    <group
      ref={rootRef}
      position={[character.position[0], 0.04 + character.position[1], character.position[2]]}
      scale={character.scale}
      name={`character-${character.id}`}
    >
      {/* Soft grounded contact shadow oval */}
      <mesh
        ref={shadowRef}
        geometry={resources.shadowGeo}
        material={resources.shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
      />

      {/* Hierarchical 3D articulated character rig */}
      <primitive
        object={resources.rig.root}
        onPointerDown={handlePointerDown}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHovered(false);
        }}
      />

      {/* Child-friendly forgiving hit collider centered on torso */}
      <mesh
        geometry={resources.hitGeo}
        material={resources.hitMat}
        position={[0, resources.isBee ? 0.36 : 0.52, 0]}
        onPointerDown={handlePointerDown}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
      />
    </group>
  );
}

/**
 * Preserved AlphaStackedVideoMaterial renderer for characters explicitly specifying
 * external stacked RGB+Alpha H.264 MP4 video assets (`rig.renderMode === 'stacked-video'`).
 */
function StackedVideoCharacterStandee({
  character,
  spreadIndex,
  openProgress,
  linkedOffset = [0, 0, 0],
  coordinator,
  windowManager,
  onTriggerStorySequence,
}: CharacterStandeeProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const characterCue = useReaderStore((s) => s.characterCue);

  const archetype = useMemo(
    () => resolveCharacterArchetype(`${character.id} ${character.name}`),
    [character.id, character.name],
  );

  const fsm = useMemo(
    () =>
      new CharacterFSM({
        initialState: character.initialState,
        defaultActionDurationMs: character.states.action?.durationMs ?? 1700,
        defaultStoryDurationMs: character.states['story-sequence']?.durationMs ?? 2800,
        storyLoops: character.states['story-sequence']?.loop ?? false,
        phaseOffsetSeconds: spreadIndex * 0.9 + character.position[0] * 0.5,
      }),
    [character, spreadIndex],
  );

  useEffect(() => {
    coordinator.register(character.id, fsm);
    return () => {
      coordinator.unregister(character.id);
    };
  }, [character.id, coordinator, fsm]);

  useEffect(() => {
    if (
      characterCue &&
      characterCue.spreadIndex === spreadIndex &&
      characterCue.characterId === character.id
    ) {
      if (characterCue.state === 'action') {
        fsm.triggerAction();
      } else if (characterCue.state === 'story-sequence') {
        fsm.startStorySequence('cheer');
      } else {
        fsm.resetToIdle();
      }
    }
  }, [character.id, characterCue, fsm, spreadIndex]);

  const resources = useMemo(() => {
    const surface = createProceduralStackedCharacterSurface(384);
    const geometry = new THREE.PlaneGeometry(1.18, 1.18);
    const shadowGeo = new THREE.CircleGeometry(0.36, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#7A5B3E',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });

    const material = new AlphaStackedVideoMaterial({
      map: surface?.texture ?? null,
      alphaLayout: character.states.idle.alphaLayout ?? 'top-bottom',
      edgeInset: 0.004,
      opacity: 1,
    });

    surface?.renderFrame({
      archetype,
      state: character.initialState,
      timeSeconds: 0,
      blinkFactor: 0,
      actionProgress: 0,
      storyBeat: character.initialState === 'story-sequence' ? 'cheer' : undefined,
    });

    windowManager.registerGeometry(spreadIndex, geometry);
    windowManager.registerGeometry(spreadIndex, shadowGeo);
    windowManager.registerMaterial(spreadIndex, material);
    windowManager.registerMaterial(spreadIndex, shadowMat);
    if (surface) {
      windowManager.registerTexture(spreadIndex, surface.texture);
    }

    return { surface, geometry, shadowGeo, shadowMat, material };
  }, [archetype, character.initialState, character.states.idle.alphaLayout, spreadIndex, windowManager]);

  const usingVideoRef = useRef(false);
  useEffect(() => {
    const src = character.states.idle.src;
    if (!src || !src.endsWith('.mp4')) return;
    let cancelled = false;
    const videoBundle = createStackedVideoTexture(src, character.states.idle.loop);
    if (!videoBundle) return;

    const { video, texture } = videoBundle;
    const onCanPlay = () => {
      if (cancelled || resources.material.getIsDisposed()) {
        texture.dispose();
        return;
      }
      usingVideoRef.current = true;
      resources.material.setTexture(texture, video);
      windowManager.registerTexture(spreadIndex, texture);
      void video.play().catch(() => {
        usingVideoRef.current = false;
        resources.material.setTexture(resources.surface?.texture ?? null, null);
      });
    };
    const onError = () => {
      usingVideoRef.current = false;
      texture.dispose();
    };

    video.addEventListener('canplay', onCanPlay, { once: true });
    video.addEventListener('error', onError, { once: true });

    windowManager.registerDisposeCallback(spreadIndex, () => {
      video.pause();
      video.removeAttribute('src');
    });

    return () => {
      cancelled = true;
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('error', onError);
      if (!usingVideoRef.current) {
        texture.dispose();
      }
    };
  }, [character.states.idle.loop, character.states.idle.src, resources, spreadIndex, windowManager]);

  const triggerInteraction = useCharacterInteraction(
    character,
    spreadIndex,
    linkedOffset,
    fsm,
    onTriggerStorySequence,
  );

  const frameAccumRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const pose = fsm.step(dt);

    frameAccumRef.current += dt;
    if (!usingVideoRef.current && resources.surface && frameAccumRef.current >= 1 / 24) {
      frameAccumRef.current = 0;
      const legacyBeat =
        pose.storyBeat === 'giggle'
          ? 'giggle'
          : pose.storyBeat === 'surprised' || pose.storyBeat === 'freeze'
            ? 'surprised'
            : pose.storyBeat
              ? 'cheer'
              : undefined;
      resources.surface.renderFrame({
        archetype,
        state: pose.state,
        timeSeconds: state.clock.getElapsedTime(),
        blinkFactor: pose.blinkFactor,
        actionProgress: pose.actionProgress,
        storyBeat: legacyBeat,
      });
    }

    if (rootRef.current) {
      const standAngle = (Math.PI / 2) * openProgress;
      rootRef.current.rotation.x = -(Math.PI / 2 - standAngle);
      rootRef.current.position.set(
        character.position[0] + linkedOffset[0],
        0.04 + character.position[1] + linkedOffset[1],
        character.position[2] + linkedOffset[2],
      );
    }

    if (bodyRef.current) {
      bodyRef.current.position.y = 0.56 + pose.bobY;
      bodyRef.current.scale.set(pose.breathScaleX, pose.breathScaleY, 1);
      bodyRef.current.rotation.z = pose.tiltZ;
    }

    resources.material.setOpacity(Math.min(1, openProgress * 1.4));
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.uv && resources.surface?.canvas) {
      const alphaHit = testCanvasAlphaHit(resources.surface.canvas, e.uv.x, e.uv.y, {
        hitSlopPx: 18,
        alphaThreshold: 24,
        stackedBottomHalf: true,
      });
      if (!alphaHit.hit) {
        return;
      }
    }
    e.stopPropagation();
    triggerInteraction();
  };

  return (
    <group
      ref={rootRef}
      position={[character.position[0], 0.04 + character.position[1], character.position[2]]}
      scale={character.scale}
      name={`character-${character.id}`}
    >
      <mesh
        geometry={resources.shadowGeo}
        material={resources.shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
      />
      <group ref={bodyRef} position={[0, 0.56, 0]}>
        <mesh
          geometry={resources.geometry}
          material={resources.material}
          onPointerDown={handlePointerDown}
          renderOrder={3}
        />
      </group>
    </group>
  );
}
