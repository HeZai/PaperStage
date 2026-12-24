import { useCallback, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { SpreadSpec } from '@paperstage/schema';
import {
  StorySequenceCoordinator,
  type CoordinatedStoryCue,
} from '../engine/character/characterFsm.ts';
import {
  createPaperGrainTexture,
  PullTabController,
} from '../engine/mechanisms/index.ts';
import type { SlidingWindowManager } from '../engine/slidingWindow.ts';
import { useReaderStore } from '../store/useReaderStore.ts';
import { AmbientFoliageCluster } from './AmbientEnvironment.tsx';
import { CharacterStandee } from './CharacterStandee.tsx';
import { HotspotMarker3D } from './HotspotMarker3D.tsx';
import { PopupMechanismMesh } from './PopupMechanismMesh.tsx';

interface SpreadScene3DProps {
  spread: SpreadSpec;
  openProgress: number;
  windowManager: SlidingWindowManager;
}

/**
 * Renders the 3D pop-up mechanisms, living animated characters (AlphaStackedVideoMaterial + FSM),
 * pull-tab linkages, and gentle wind-swaying cardstock foliage for a single spread,
 * registering all GPU resources with the 3-spread SlidingWindowManager.
 */
export function SpreadScene3D({
  spread,
  openProgress,
  windowManager,
}: SpreadScene3DProps) {
  const mechanismProgress = useReaderStore((s) => s.mechanismProgress);
  const storySequenceCue = useReaderStore((s) => s.storySequenceCue);
  const triggerStorySequence = useReaderStore((s) => s.triggerStorySequence);

  const handleRegisterResource = useCallback(
    (
      spreadIndex: number,
      kind: 'geometry' | 'material',
      resource: THREE.BufferGeometry | THREE.Material,
    ) => {
      if (kind === 'geometry') {
        windowManager.registerGeometry(spreadIndex, resource);
      } else {
        windowManager.registerMaterial(spreadIndex, resource);
      }
    },
    [windowManager],
  );

  // Per-spread subtle paper grain bump texture registered for clean eviction
  const paperGrainTexture = useMemo(() => {
    const tex = createPaperGrainTexture(128);
    windowManager.registerTexture(spread.index, tex);
    return tex;
  }, [spread.index, windowManager]);

  // Multi-character StorySequenceCoordinator for this spread
  const coordinator = useMemo(() => new StorySequenceCoordinator(), []);

  const launchCoordinatedSequence = useCallback(() => {
    const cues: CoordinatedStoryCue[] = spread.characters.map((char, idx) => {
      const lower = `${char.id} ${char.name}`.toLowerCase();
      const isMomo = lower.includes('momo') || lower.includes('cat');
      const isPip = lower.includes('pip') || lower.includes('bear');

      // Bespoke multi-character sequential choreography for key story beats
      let beat: CoordinatedStoryCue['beat'] = 'cheer';
      let delayMs = idx * 240;
      if (spread.index === 2) {
        // Spread 3 (Uh-Oh! Empty Jar): Pip freezes in shock, Momo giggles 260ms later
        beat = isPip ? 'freeze' : isMomo ? 'giggle' : 'surprised';
        delayMs = isPip ? 0 : 260;
      } else if (spread.index === 6) {
        // Spread 7 (Too High!): Momo braces as base, Pip stacks & reaches high
        beat = isMomo ? 'stack-base' : isPip ? 'stack-top' : 'cheer';
        delayMs = isMomo ? 0 : isPip ? 220 : 420;
      } else if (spread.index === 7) {
        // Spread 8 (Picnic Feast): Friends share honey together
        beat = 'share-honey';
        delayMs = idx * 180;
      } else {
        beat = isMomo
          ? 'giggle'
          : idx === 0 && spread.characters.length > 1
            ? 'surprised'
            : 'cheer';
      }

      return {
        characterId: char.id,
        beat,
        delayMs,
        durationMs: 2600,
      };
    });
    coordinator.scheduleSequence(cues);
  }, [coordinator, spread.characters, spread.index]);

  // Listen for spread-wide story sequence triggers (e.g., from opening a fridge flap or spinning wheel)
  useEffect(() => {
    if (storySequenceCue && storySequenceCue.spreadIndex === spread.index) {
      launchCoordinatedSequence();
    }
  }, [launchCoordinatedSequence, spread.index, storySequenceCue]);

  useFrame((_, delta) => {
    coordinator.step(Math.min(delta, 0.05));
  });

  // Compute linked pull-tab displacement offsets for any attached characters
  const linkedOffsetsById = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    for (const mech of spread.mechanisms) {
      if (mech.type === 'pull-tab') {
        const ctrl = new PullTabController(mech);
        const interact = mechanismProgress[mech.id] ?? 0;
        const pose = ctrl.update(openProgress, interact);
        map.set(mech.id, pose.linkedDelta);
      }
    }
    return map;
  }, [mechanismProgress, openProgress, spread.mechanisms]);

  if (openProgress <= 0.01) {
    return null;
  }

  return (
    <group name={`spread-scene-${spread.index}`}>
      {spread.mechanisms.map((mech) => (
        <PopupMechanismMesh
          key={mech.id}
          mechanism={mech}
          spreadOpenProgress={openProgress}
          spreadIndex={spread.index}
          paperGrainTexture={paperGrainTexture}
          windowManager={windowManager}
          onRegisterResource={handleRegisterResource}
        />
      ))}

      {spread.characters.map((char) => {
        const linkedOffset = char.attachedMechanismId
          ? linkedOffsetsById.get(char.attachedMechanismId)
          : undefined;
        return (
          <CharacterStandee
            key={char.id}
            character={char}
            spreadIndex={spread.index}
            openProgress={openProgress}
            linkedOffset={linkedOffset}
            coordinator={coordinator}
            windowManager={windowManager}
            onTriggerStorySequence={() => triggerStorySequence(spread.index)}
          />
        );
      })}

      {spread.hotspots.map((hs) => (
        <HotspotMarker3D
          key={hs.id}
          hotspot={hs}
          spreadIndex={spread.index}
          openProgress={openProgress}
          windowManager={windowManager}
        />
      ))}

      {/* Gentle sine-wave wind-swaying cardstock foliage & blossoms */}
      <AmbientFoliageCluster openProgress={openProgress} spreadIndex={spread.index} />
    </group>
  );
}
