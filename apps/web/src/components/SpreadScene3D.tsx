import { useCallback } from 'react';
import type * as THREE from 'three';
import type { SpreadSpec } from '@paperstage/schema';
import type { SlidingWindowManager } from '../engine/slidingWindow.ts';
import { PopupMechanismMesh } from './PopupMechanismMesh.tsx';

interface SpreadScene3DProps {
  spread: SpreadSpec;
  openProgress: number;
  windowManager: SlidingWindowManager;
}

/**
 * Renders the 3D pop-up mechanisms and character standees for a single spread
 * while registering all created GPU resources with the 3-spread SlidingWindowManager.
 */
export function SpreadScene3D({
  spread,
  openProgress,
  windowManager,
}: SpreadScene3DProps) {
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
          onRegisterResource={handleRegisterResource}
        />
      ))}

      {/* Paper-cut character standees synced to spread openProgress */}
      {spread.characters.map((char) => {
        const standAngle = (Math.PI / 2) * openProgress;
        return (
          <group
            key={char.id}
            position={[char.position[0], 0.04, char.position[2]]}
            rotation={[-(Math.PI / 2 - standAngle), 0, 0]}
            scale={char.scale}
          >
            {/* Warm bear/character cardstock silhouette placeholder */}
            <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.24, 0.28, 0.65, 18]} />
              <meshStandardMaterial color="#B97A4B" roughness={0.82} />
            </mesh>
            <mesh position={[0, 0.78, 0]} castShadow>
              <sphereGeometry args={[0.22, 18, 18]} />
              <meshStandardMaterial color="#C88B59" roughness={0.8} />
            </mesh>
            {/* Little ears */}
            <mesh position={[-0.16, 0.96, 0]} castShadow>
              <sphereGeometry args={[0.07, 12, 12]} />
              <meshStandardMaterial color="#A86A3E" roughness={0.85} />
            </mesh>
            <mesh position={[0.16, 0.96, 0]} castShadow>
              <sphereGeometry args={[0.07, 12, 12]} />
              <meshStandardMaterial color="#A86A3E" roughness={0.85} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
