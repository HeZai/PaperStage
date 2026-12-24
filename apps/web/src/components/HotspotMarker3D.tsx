import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { HotspotSpec } from '@paperstage/schema';
import { getAudioMixer } from '../engine/audio/index.ts';
import type { SlidingWindowManager } from '../engine/slidingWindow.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

interface HotspotMarker3DProps {
  hotspot: HotspotSpec;
  spreadIndex: number;
  openProgress: number;
  windowManager: SlidingWindowManager;
}

function resolveHotspotColor(word: string): { core: string; halo: string } {
  const w = word.toLowerCase();
  if (w.includes('sun')) return { core: '#F6C64C', halo: '#FFF0A8' };
  if (w.includes('honey')) return { core: '#E9A23B', halo: '#FCE29F' };
  if (w.includes('apple')) return { core: '#E16C59', halo: '#F9C4B8' };
  if (w.includes('flower')) return { core: '#E987A8', halo: '#FAD3E0' };
  if (w.includes('stone')) return { core: '#9DA5A2', halo: '#D8DDD9' };
  if (w.includes('bridge')) return { core: '#C79263', halo: '#F1D4AF' };
  return { core: '#E5954E', halo: '#FBE4BC' };
}

/**
 * Interactive 3D scene hotspot marker:
 * - Subtle idle shimmer & floating bob
 * - Generous invisible child-friendly hitSlop collider sphere (forgiving for 5–7yo fingers)
 * - Tap bounce & golden glow feedback + slow clear English word pronunciation
 * - Golden pulsing hint ring when targeted by an active Interactive Task hint
 */
export function HotspotMarker3D({
  hotspot,
  spreadIndex,
  openProgress,
  windowManager,
}: HotspotMarker3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const hintRingRef = useRef<THREE.Mesh>(null);
  const bounceRef = useRef(0);

  const readingMode = useReaderStore((s) => s.readingMode);
  const currentSpread = useReaderStore((s) => s.manifest.spreads[spreadIndex]);
  const taskProgress = useReaderStore((s) =>
    currentSpread ? s.taskStateBySpread[currentSpread.id] : undefined,
  );
  const showFloatingBadge = useReaderStore((s) => s.showFloatingBadge);
  const focusCameraOn = useReaderStore((s) => s.focusCameraOn);
  const submitTaskInteraction = useReaderStore((s) => s.submitTaskInteraction);

  const isHinted =
    readingMode === 'interactive-task' &&
    Boolean(taskProgress?.hintTargetIds.includes(hotspot.id));

  const palette = useMemo(() => resolveHotspotColor(hotspot.spokenWord), [hotspot.spokenWord]);

  const resources = useMemo(() => {
    const coreGeo = new THREE.OctahedronGeometry(0.11, 1);
    const ringGeo = new THREE.TorusGeometry(0.19, 0.022, 10, 24);
    const hintRingGeo = new THREE.TorusGeometry(0.32, 0.032, 10, 28);
    // Child-friendly generous hitSlop sphere (base radius + forgiving margin)
    const hitGeo = new THREE.SphereGeometry(Math.max(0.36, hotspot.hitRadius * 1.15), 12, 10);

    const coreMat = new THREE.MeshStandardMaterial({
      color: palette.core,
      emissive: palette.core,
      emissiveIntensity: 0.28,
      roughness: 0.45,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: palette.halo,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const hintRingMat = new THREE.MeshBasicMaterial({
      color: '#F5B82E',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    windowManager.registerGeometry(spreadIndex, coreGeo);
    windowManager.registerGeometry(spreadIndex, ringGeo);
    windowManager.registerGeometry(spreadIndex, hintRingGeo);
    windowManager.registerGeometry(spreadIndex, hitGeo);
    windowManager.registerMaterial(spreadIndex, coreMat);
    windowManager.registerMaterial(spreadIndex, ringMat);
    windowManager.registerMaterial(spreadIndex, hintRingMat);
    windowManager.registerMaterial(spreadIndex, hitMat);

    return {
      coreGeo,
      ringGeo,
      hintRingGeo,
      hitGeo,
      coreMat,
      ringMat,
      hintRingMat,
      hitMat,
    };
  }, [hotspot.hitRadius, palette.core, palette.halo, spreadIndex, windowManager]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();

    if (bounceRef.current > 0) {
      bounceRef.current = Math.max(0, bounceRef.current - dt * 2.4);
    }

    const bounceArc = Math.sin(bounceRef.current * Math.PI);
    const shimmerScale = (1 + Math.sin(t * 2.8 + hotspot.position[0] * 2) * 0.08 + bounceArc * 0.42) * openProgress;

    if (groupRef.current) {
      groupRef.current.position.set(
        hotspot.position[0],
        hotspot.position[1] + 0.12 + Math.sin(t * 2.2 + hotspot.position[2]) * 0.04 + bounceArc * 0.16,
        hotspot.position[2],
      );
      groupRef.current.scale.setScalar(Math.max(0.01, shimmerScale));
      groupRef.current.rotation.y = t * 0.9 + bounceArc * Math.PI * 0.5;
    }

    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 3.2) * 0.14 + bounceArc * 0.35;
      ringRef.current.scale.setScalar(pulse);
      resources.ringMat.opacity = 0.42 + Math.sin(t * 3.2) * 0.22 + bounceArc * 0.35;
    }

    resources.coreMat.emissiveIntensity = 0.28 + bounceArc * 0.75 + (isHinted ? 0.35 : 0);

    if (hintRingRef.current) {
      const hintPulse = 1 + Math.sin(t * 6.0) * 0.24;
      hintRingRef.current.scale.setScalar(hintPulse);
      resources.hintRingMat.opacity = 0.55 + Math.sin(t * 6.0) * 0.35;
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    bounceRef.current = 1;

    const mixer = getAudioMixer();
    mixer.playSfx('tap-pop');

    showFloatingBadge({
      id: hotspot.id,
      title: hotspot.spokenWord,
      subtitle: hotspot.label,
      kind: 'vocab',
    });

    focusCameraOn({
      target: [hotspot.position[0], Math.max(0.35, hotspot.position[1]), hotspot.position[2]],
      zoomFactor: 0.74,
      holdSeconds: 2.2,
    });

    if (readingMode === 'interactive-task') {
      const outcome = submitTaskInteraction(spreadIndex, {
        kind: 'tap-hotspot',
        hotspotId: hotspot.id,
        linkedMechanismId: hotspot.linkedMechanismId,
        linkedCharacterId: hotspot.linkedCharacterId,
      });
      if (outcome !== 'ignored') {
        return;
      }
    }

    // Point-and-read (or post-completion tap): slow, clear English word pronunciation
    void mixer.playSpeech({
      text: hotspot.spokenWord,
      rate: 0.76,
    });
  };

  if (openProgress <= 0.15) return null;

  return (
    <group
      ref={groupRef}
      position={[hotspot.position[0], hotspot.position[1] + 0.12, hotspot.position[2]]}
      name={`hotspot-${hotspot.id}`}
    >
      {/* Shimmering 3D medallion core */}
      <mesh geometry={resources.coreGeo} material={resources.coreMat} castShadow />

      {/* Soft idle shimmer halo ring */}
      <mesh
        ref={ringRef}
        geometry={resources.ringGeo}
        material={resources.ringMat}
        rotation={[Math.PI / 2, 0, 0]}
      />

      {/* Golden pulsing hint ring when hinted in Interactive Task mode */}
      {isHinted && (
        <mesh
          ref={hintRingRef}
          geometry={resources.hintRingGeo}
          material={resources.hintRingMat}
          rotation={[Math.PI / 2, 0, 0]}
        />
      )}

      {/* Generous invisible hitSlop sphere for 5–7yo fingers */}
      <mesh
        geometry={resources.hitGeo}
        material={resources.hitMat}
        onPointerDown={handlePointerDown}
      />
    </group>
  );
}
