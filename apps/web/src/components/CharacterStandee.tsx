import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterSpec } from '@paperstage/schema';
import { getAudioMixer } from '../engine/audio/index.ts';
import {
  CharacterFSM,
  type StorySequenceCoordinator,
} from '../engine/character/characterFsm.ts';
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
 * Living 3D character standee backed by AlphaStackedVideoMaterial:
 * - Attempts hardware-decoded stacked RGB+Alpha H.264 MP4 when available
 * - Seamlessly falls back to high-craft animated CanvasTexture (Pip, Momo, Buzzy)
 * - Driven by CharacterFSM (idle breathing/blinking -> tap action -> story-sequence)
 * - Registers all GPU resources with SlidingWindowManager for clean 3-spread disposal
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
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const focusCameraOn = useReaderStore((s) => s.focusCameraOn);
  const readingMode = useReaderStore((s) => s.readingMode);
  const spread = useReaderStore((s) => s.manifest.spreads[spreadIndex]);
  const characterCue = useReaderStore((s) => s.characterCue);
  const showFloatingBadge = useReaderStore((s) => s.showFloatingBadge);
  const submitTaskInteraction = useReaderStore((s) => s.submitTaskInteraction);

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

  // Create stacked RGB+Alpha material, procedural fallback surface, and plane geometry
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

    // Render first frame immediately so there is never a blank flash
    surface?.renderFrame({
      archetype,
      state: character.initialState,
      timeSeconds: 0,
      blinkFactor: 0,
      actionProgress: 0,
      storyBeat: character.initialState === 'story-sequence' ? 'cheer' : undefined,
    });

    // Register every GPU resource with the 3-spread SlidingWindowManager
    windowManager.registerGeometry(spreadIndex, geometry);
    windowManager.registerGeometry(spreadIndex, shadowGeo);
    windowManager.registerMaterial(spreadIndex, material);
    windowManager.registerMaterial(spreadIndex, shadowMat);
    if (surface) {
      windowManager.registerTexture(spreadIndex, surface.texture);
    }

    return { surface, geometry, shadowGeo, shadowMat, material };
  }, [archetype, character.initialState, character.states.idle.alphaLayout, spreadIndex, windowManager]);

  // Optional progressive upgrade to real H.264 stacked MP4 if the file exists at runtime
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
        // Autoplay policy fallback: stay on animated procedural canvas
        usingVideoRef.current = false;
        resources.material.setTexture(resources.surface?.texture ?? null, null);
      });
    };
    const onError = () => {
      // Expected when MP4 assets aren't rendered yet — stay silently on procedural fallback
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

  const frameAccumRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const pose = fsm.step(dt);

    // Update procedural canvas at ~24fps to match storybook film cadence and stay light on iPad GPU
    frameAccumRef.current += dt;
    if (!usingVideoRef.current && resources.surface && frameAccumRef.current >= 1 / 24) {
      frameAccumRef.current = 0;
      resources.surface.renderFrame({
        archetype,
        state: pose.state,
        timeSeconds: state.clock.getElapsedTime(),
        blinkFactor: pose.blinkFactor,
        actionProgress: pose.actionProgress,
        storyBeat: pose.storyBeat,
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
    // Alpha-pixel hit-test with child-friendly 18px hitSlop prevents accidental taps on transparent margins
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

    // Trigger either coordinated multi-character story-sequence (when available) or tap action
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

    // Point-and-read (or exploratory tap): play character SFX + English dialogue + floating speech pill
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

  return (
    <group
      ref={rootRef}
      position={[character.position[0], 0.04 + character.position[1], character.position[2]]}
      scale={character.scale}
      name={`character-${character.id}`}
    >
      {/* Soft grounded contact shadow oval */}
      <mesh
        geometry={resources.shadowGeo}
        material={resources.shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
      />

      {/* Living animated character standee */}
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
