import { useMemo } from 'react';
import * as THREE from 'three';
import type { MechanismSpec } from '@paperstage/schema';
import { computeMechanismUnfold } from '../engine/pageCurve.ts';

interface PopupMechanismMeshProps {
  mechanism: MechanismSpec;
  spreadOpenProgress: number;
  spreadIndex: number;
  onRegisterResource: (
    spreadIndex: number,
    kind: 'geometry' | 'material',
    resource: THREE.BufferGeometry | THREE.Material,
  ) => void;
}

/**
 * Renders distinct parametric 3D pop-up placeholder geometry for each of the 6
 * PaperStage mechanism types, smoothly folding/unfolding in sync with `openProgress`.
 */
export function PopupMechanismMesh({
  mechanism,
  spreadOpenProgress,
  spreadIndex,
  onRegisterResource,
}: PopupMechanismMeshProps) {
  const unfold = computeMechanismUnfold(
    spreadOpenProgress,
    mechanism.unfoldStart,
    mechanism.unfoldEnd,
  );

  // Hide completely when fully folded flat to prevent z-fighting with turning pages
  const visible = unfold > 0.015;
  const rotY = (mechanism.rotationYDeg * Math.PI) / 180;

  const { mainMat, accentMat, paperMat } = useMemo(() => {
    const m1 = new THREE.MeshStandardMaterial({
      color: mechanism.color,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const m2 = new THREE.MeshStandardMaterial({
      color: mechanism.accentColor ?? '#D88D4C',
      roughness: 0.75,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const m3 = new THREE.MeshStandardMaterial({
      color: '#FBF5E8',
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    onRegisterResource(spreadIndex, 'material', m1);
    onRegisterResource(spreadIndex, 'material', m2);
    onRegisterResource(spreadIndex, 'material', m3);
    return { mainMat: m1, accentMat: m2, paperMat: m3 };
  }, [mechanism.color, mechanism.accentColor, spreadIndex, onRegisterResource]);

  if (!visible) return null;

  switch (mechanism.type) {
    case 'v-fold': {
      // Two hinged cardstock panels that rise from flat (0) into a crisp V-fold tent/cottage/tree
      const halfW = mechanism.width / 2;
      const liftAngle = (Math.PI / 2) * unfold; // 0 = flat on page, π/2 = standing upright
      const vSpread = ((mechanism.foldAngleDeg * Math.PI) / 180) * 0.35 * unfold;

      return (
        <group
          position={[mechanism.position[0], 0.04, mechanism.position[2]]}
          rotation={[0, rotY, 0]}
        >
          {/* Left V-wing */}
          <group rotation={[-(Math.PI / 2 - liftAngle), vSpread, 0]}>
            <mesh
              position={[-halfW / 2, mechanism.height / 2, 0]}
              material={mainMat}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[halfW, mechanism.height, 0.045]} />
            </mesh>
            {/* Roof / canopy accent */}
            <mesh
              position={[-halfW / 2, mechanism.height * 0.86, 0.035]}
              material={accentMat}
              castShadow
            >
              <boxGeometry args={[halfW * 1.08, mechanism.height * 0.28, 0.05]} />
            </mesh>
          </group>

          {/* Right V-wing */}
          <group rotation={[-(Math.PI / 2 - liftAngle), -vSpread, 0]}>
            <mesh
              position={[halfW / 2, mechanism.height / 2, 0]}
              material={mainMat}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[halfW, mechanism.height, 0.045]} />
            </mesh>
            <mesh
              position={[halfW / 2, mechanism.height * 0.86, 0.035]}
              material={accentMat}
              castShadow
            >
              <boxGeometry args={[halfW * 1.08, mechanism.height * 0.28, 0.05]} />
            </mesh>
          </group>
        </group>
      );
    }

    case 'parallel-box': {
      // Classic 90-degree parallelogram pop-up box that collapses flat as openProgress -> 0
      const currentH = Math.max(0.02, mechanism.height * unfold);
      const shearX = (1 - unfold) * mechanism.height * 0.4;

      return (
        <group
          position={[
            mechanism.position[0] + shearX,
            0.035,
            mechanism.position[2],
          ]}
          rotation={[0, rotY, 0]}
        >
          {/* Main box body */}
          <mesh
            position={[0, currentH / 2, 0]}
            material={mainMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[mechanism.width, currentH, mechanism.depth]} />
          </mesh>
          {/* Decorative lid / top plate */}
          <mesh
            position={[0, currentH + 0.025, 0]}
            material={accentMat}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[mechanism.width * 1.06, 0.05, mechanism.depth * 1.06]}
            />
          </mesh>
          {/* Paper support struts */}
          <mesh
            position={[-mechanism.width * 0.38, currentH / 2, mechanism.depth * 0.52]}
            material={paperMat}
            castShadow
          >
            <boxGeometry args={[0.06, currentH, 0.02]} />
          </mesh>
        </group>
      );
    }

    case 'flap': {
      // Interactive lift-the-flap cardstock door hinged along one edge
      const peekAngle = unfold * 0.65; // Gently lifts to invite a child's tap
      return (
        <group
          position={[mechanism.position[0], 0.04, mechanism.position[2]]}
          rotation={[0, rotY, 0]}
        >
          {/* Underneath reveal plate */}
          <mesh position={[0, 0.005, 0]} material={accentMat} receiveShadow>
            <boxGeometry args={[mechanism.width * 0.9, 0.015, mechanism.height * 0.9]} />
          </mesh>
          {/* Hinged flap leaf */}
          <group
            position={[-mechanism.width / 2, 0.02, 0]}
            rotation={[0, 0, peekAngle]}
          >
            <mesh
              position={[mechanism.width / 2, 0.01, 0]}
              material={mainMat}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[mechanism.width, 0.03, mechanism.height]} />
            </mesh>
          </group>
        </group>
      );
    }

    case 'pull-tab': {
      // Cardstock pull-tab slider with directional handle
      const slide = unfold * mechanism.travelDistance * 0.55;
      return (
        <group
          position={[mechanism.position[0], 0.045, mechanism.position[2]]}
          rotation={[0, rotY, 0]}
        >
          {/* Slot guide */}
          <mesh position={[0, 0.01, 0]} material={paperMat} receiveShadow>
            <boxGeometry
              args={[mechanism.tabWidth * 1.35, 0.02, mechanism.tabHeight * 1.2]}
            />
          </mesh>
          {/* Sliding pull handle */}
          <mesh
            position={[slide, 0.045, 0]}
            material={mainMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[mechanism.tabWidth, 0.04, mechanism.tabHeight]} />
          </mesh>
          <mesh position={[slide + mechanism.tabWidth * 0.35, 0.07, 0]} material={accentMat}>
            <cylinderGeometry args={[0.08, 0.08, 0.02, 16]} />
          </mesh>
        </group>
      );
    }

    case 'wheel': {
      // Rotating cardstock dial wheel standing upright via fold hinge
      const standAngle = (Math.PI / 2) * unfold;
      const spinAngle = ((mechanism.initialAngleDeg * Math.PI) / 180) + unfold * 0.5;
      return (
        <group
          position={[mechanism.position[0], 0.05, mechanism.position[2]]}
          rotation={[-(Math.PI / 2 - standAngle), rotY, 0]}
        >
          <group position={[0, mechanism.radius * 0.95, 0]} rotation={[0, 0, spinAngle]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mainMat} castShadow receiveShadow>
              <cylinderGeometry args={[mechanism.radius, mechanism.radius, 0.05, 24]} />
            </mesh>
            <mesh position={[0, 0, 0.032]} rotation={[Math.PI / 2, 0, 0]} material={accentMat}>
              <cylinderGeometry
                args={[mechanism.radius * 0.45, mechanism.radius * 0.45, 0.03, 18]}
              />
            </mesh>
          </group>
        </group>
      );
    }

    case 'accordion-bridge': {
      // Pleated multi-fold arch bridge spanning across the book spine
      const segments = Math.max(4, mechanism.folds);
      const segW = mechanism.spanWidth / segments;
      const indices = Array.from({ length: segments }, (_, i) => i);

      return (
        <group
          position={[mechanism.position[0], 0.04, mechanism.position[2]]}
          rotation={[0, rotY, 0]}
        >
          {indices.map((i) => {
            const t = (i + 0.5) / segments;
            const x = -mechanism.spanWidth / 2 + t * mechanism.spanWidth;
            const archY = Math.sin(t * Math.PI) * mechanism.archHeight * unfold;
            const slope = Math.cos(t * Math.PI) * 0.38 * unfold;
            return (
              <mesh
                key={i}
                position={[x, archY + 0.03, 0]}
                rotation={[0, 0, slope]}
                material={i % 2 === 0 ? mainMat : accentMat}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[segW * 0.94, 0.045, mechanism.bridgeDepth]} />
              </mesh>
            );
          })}
        </group>
      );
    }
  }
}
