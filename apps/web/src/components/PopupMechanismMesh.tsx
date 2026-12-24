import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { MechanismSpec } from '@paperstage/schema';
import { getAudioMixer } from '../engine/audio/index.ts';
import {
  AccordionBridgeController,
  createArchCardstockGeometry,
  createCardstockMaterialPair,
  createCardstockPanelGeometry,
  createMechanismController,
  createPbrCardstockMaterialPair,
  FlapController,
  ParallelBoxController,
  PullTabController,
  VFoldController,
  WheelController,
} from '../engine/mechanisms/index.ts';
import {
  acquirePbrTextureSet,
  inferMechanismMaterialPreset,
  releasePbrTextureSet,
} from '../engine/renderer/proceduralPbrTextures.ts';
import type { SlidingWindowManager } from '../engine/slidingWindow.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

interface PopupMechanismMeshProps {
  mechanism: MechanismSpec;
  spreadOpenProgress: number;
  spreadIndex: number;
  paperGrainTexture: THREE.Texture | null;
  windowManager?: SlidingWindowManager;
  onRegisterResource: (
    spreadIndex: number,
    kind: 'geometry' | 'material',
    resource: THREE.BufferGeometry | THREE.Material,
  ) => void;
}

const WHEEL_SEGMENT_COLORS = [
  '#F5CF74',
  '#F2A88B',
  '#9DC7B5',
  '#9EC3D6',
  '#E7B7D2',
  '#E8C589',
];

/**
 * High-craft 3D cardstock renderer for all 6 parametric PaperStage mechanisms.
 * - Uses unified math-driven `update(openProgress, interactProgress)` controllers
 * - Renders beveled rounded cardstock panels with paper grain and cream core edges
 * - Supports direct pointer/touch manipulation for flap, pull-tab, and wheel
 *   while locking out page-turn drag gestures cleanly
 */
export function PopupMechanismMesh({
  mechanism,
  spreadOpenProgress,
  spreadIndex,
  paperGrainTexture,
  windowManager,
  onRegisterResource,
}: PopupMechanismMeshProps) {
  const targetInteract = useReaderStore((s) => s.mechanismProgress[mechanism.id] ?? 0);
  const setMechanismProgress = useReaderStore((s) => s.setMechanismProgress);
  const toggleMechanismProgress = useReaderStore((s) => s.toggleMechanismProgress);
  const setActiveMechanismDrag = useReaderStore((s) => s.setActiveMechanismDrag);
  const focusCameraOn = useReaderStore((s) => s.focusCameraOn);
  const triggerStorySequence = useReaderStore((s) => s.triggerStorySequence);
  const submitTaskInteraction = useReaderStore((s) => s.submitTaskInteraction);

  const controller = useMemo(() => createMechanismController(mechanism), [mechanism]);

  // Spring/smooth state for flap & wheel animations
  const flapHingeRef = useRef<THREE.Group>(null);
  const wheelSpinRef = useRef<THREE.Group>(null);
  const wheelSmoothRef = useRef(targetInteract);
  const pullHintRef = useRef<THREE.Mesh>(null);

  // Build procedural PBR cardstock/wood/bark/petal/grass/water materials & beveled geometries once per mechanism
  const { mainMats, accentMats, creamMats, geometries } = useMemo(() => {
    const mainPreset =
      mechanism.materialPreset ??
      inferMechanismMaterialPreset(mechanism.label, mechanism.type);
    const mainPbr = acquirePbrTextureSet(mainPreset, 128);
    const cardstockPbr = acquirePbrTextureSet('cardstock', 128);

    if (windowManager) {
      windowManager.registerDisposeCallback(spreadIndex, () => {
        releasePbrTextureSet(mainPreset, 128);
        releasePbrTextureSet('cardstock', 128);
      });
    }

    const mPair = createPbrCardstockMaterialPair(mechanism.color, mainPbr, '#F6ECD8');
    const aPair = createPbrCardstockMaterialPair(
      mechanism.accentColor ?? '#D88D4C',
      mainPreset === 'bark' ? acquirePbrTextureSet('grass', 128) : cardstockPbr,
      '#F8EFE0',
    );
    if (mainPreset === 'bark' && windowManager) {
      windowManager.registerDisposeCallback(spreadIndex, () => {
        releasePbrTextureSet('grass', 128);
      });
    }
    const cPair = paperGrainTexture
      ? createPbrCardstockMaterialPair('#FCF5E6', cardstockPbr, '#EFE2C9')
      : createCardstockMaterialPair('#FCF5E6', paperGrainTexture, '#EFE2C9');

    for (const mat of [...mPair, ...aPair, ...cPair]) {
      onRegisterResource(spreadIndex, 'material', mat);
    }

    const geos: Record<string, THREE.BufferGeometry> = {};
    if (mechanism.type === 'v-fold') {
      const halfW = mechanism.width / 2;
      geos.wing = createCardstockPanelGeometry(halfW, mechanism.height, 0.048, 0.09);
      geos.accent = createArchCardstockGeometry(halfW * 0.94, mechanism.height * 0.36, 0.052);
    } else if (mechanism.type === 'parallel-box') {
      geos.bg = createArchCardstockGeometry(mechanism.width * 1.04, mechanism.height * 1.12, 0.044);
      geos.mid = createCardstockPanelGeometry(mechanism.width, mechanism.height, 0.048, 0.08);
      geos.fg = createCardstockPanelGeometry(
        mechanism.width * 0.92,
        mechanism.height * 0.72,
        0.044,
        0.08,
      );
      geos.lid = createCardstockPanelGeometry(
        mechanism.width * 1.06,
        mechanism.depth * 1.04,
        0.042,
        0.07,
      );
    } else if (mechanism.type === 'flap') {
      geos.leaf = createCardstockPanelGeometry(mechanism.width, mechanism.height, 0.042, 0.08);
      geos.under = createCardstockPanelGeometry(
        mechanism.width * 0.92,
        mechanism.height * 0.92,
        0.022,
        0.06,
      );
    } else if (mechanism.type === 'pull-tab') {
      geos.slot = createCardstockPanelGeometry(
        mechanism.tabWidth * 1.4,
        mechanism.tabHeight * 1.25,
        0.024,
        0.07,
      );
      geos.tab = createCardstockPanelGeometry(
        mechanism.tabWidth,
        mechanism.tabHeight,
        0.042,
        0.09,
      );
    } else if (mechanism.type === 'wheel') {
      geos.frame = createArchCardstockGeometry(
        mechanism.radius * 2.15,
        mechanism.radius * 2.15,
        0.042,
      );
    } else if (mechanism.type === 'accordion-bridge') {
      const segW = mechanism.spanWidth / Math.max(2, mechanism.folds);
      geos.plank = createCardstockPanelGeometry(
        segW * 0.96,
        mechanism.bridgeDepth,
        0.044,
        0.05,
      );
    }

    for (const geo of Object.values(geos)) {
      onRegisterResource(spreadIndex, 'geometry', geo);
    }

    return { mainMats: mPair, accentMats: aPair, creamMats: cPair, geometries: geos };
  }, [mechanism, paperGrainTexture, spreadIndex, windowManager, onRegisterResource]);

  // Track window pointer listeners for smooth drag without losing capture
  const cleanupDragRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  // Animate flap spring physics, smooth wheel detent ease, and pull-tab hint pulse
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);

    if (controller instanceof FlapController && flapHingeRef.current) {
      const springVal = controller.stepPhysics(targetInteract, dt);
      const pose = controller.update(spreadOpenProgress, springVal);
      flapHingeRef.current.rotation.set(
        pose.hingeRotation[0],
        pose.hingeRotation[1],
        pose.hingeRotation[2],
      );
    }

    if (controller instanceof WheelController && wheelSpinRef.current) {
      wheelSmoothRef.current +=
        (targetInteract - wheelSmoothRef.current) * (1 - Math.exp(-12 * dt));
      const pose = controller.update(spreadOpenProgress, wheelSmoothRef.current);
      wheelSpinRef.current.rotation.z = pose.spinAngleRad;
    }

    if (controller instanceof PullTabController && pullHintRef.current) {
      const pulse = 1 + Math.sin(state.clock.getElapsedTime() * 3.8) * 0.08;
      pullHintRef.current.scale.setScalar(pulse);
    }
  });

  // Compute current pose via unified update(openProgress, interactProgress)
  const basePose = controller.update(spreadOpenProgress, targetInteract);
  if (!basePose.visible) return null;

  // --- Interactive Pointer Handlers (lock out page-turn drag!) ---
  const handleFlapPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!(controller instanceof FlapController)) return;
    e.stopPropagation();
    setActiveMechanismDrag(mechanism.id);

    const startX = e.nativeEvent.clientX;
    const startY = e.nativeEvent.clientY;
    const startVal = targetInteract;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.hypot(dx, dy) > 8) moved = true;
      if (!moved) return;

      const delta =
        controller.spec.hingeEdge === 'left'
          ? -dx / 120
          : controller.spec.hingeEdge === 'right'
            ? dx / 120
            : controller.spec.hingeEdge === 'top'
              ? -dy / 120
              : dy / 120;
      const next = Math.max(0, Math.min(1, startVal + delta));
      controller.setSpringValue(next);
      setMechanismProgress(mechanism.id, next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      cleanupDragRef.current = null;
      setActiveMechanismDrag(null);

      if (!moved) {
        const next = toggleMechanismProgress(mechanism.id);
        getAudioMixer().playSfx('unfold');
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: next,
        });
        if (next > 0.5) {
          focusCameraOn({
            target: [mechanism.position[0], 0.35, mechanism.position[2]],
            zoomFactor: 0.68,
            holdSeconds: 2.6,
          });
          triggerStorySequence(spreadIndex);
        }
      } else {
        const cur = useReaderStore.getState().mechanismProgress[mechanism.id] ?? 0;
        const snapped = cur > 0.4 ? 1 : 0;
        setMechanismProgress(mechanism.id, snapped);
        getAudioMixer().playSfx('unfold');
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: snapped,
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    cleanupDragRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };

  const handlePullTabPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!(controller instanceof PullTabController)) return;
    e.stopPropagation();
    setActiveMechanismDrag(mechanism.id);

    const startX = e.nativeEvent.clientX;
    const startY = e.nativeEvent.clientY;
    const startVal = targetInteract;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startX;
      const dyPx = ev.clientY - startY;
      if (Math.hypot(dxPx, dyPx) > 7) moved = true;
      if (!moved) return;

      // Convert screen px to approximate page-plane world units
      const worldScale = 0.008;
      const next = controller.projectDragToProgress(
        startVal,
        dxPx * worldScale,
        dyPx * worldScale,
      );
      setMechanismProgress(mechanism.id, next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      cleanupDragRef.current = null;
      setActiveMechanismDrag(null);

      if (!moved) {
        const next = toggleMechanismProgress(mechanism.id);
        getAudioMixer().playSfx('tap-pop');
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: next,
        });
        if (next > 0.5) {
          focusCameraOn({
            target: [mechanism.position[0] * 0.5, 0.35, mechanism.position[2]],
            zoomFactor: 0.72,
            holdSeconds: 2.4,
          });
        }
      } else {
        const cur = useReaderStore.getState().mechanismProgress[mechanism.id] ?? 0;
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: cur,
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    cleanupDragRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };

  const handleWheelPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!(controller instanceof WheelController)) return;
    e.stopPropagation();
    setActiveMechanismDrag(mechanism.id);

    const startX = e.nativeEvent.clientX;
    const startY = e.nativeEvent.clientY;
    const startVal = targetInteract;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.hypot(dx, dy) > 8) moved = true;
      if (!moved) return;

      const deltaTurns = (dx - dy * 0.5) / 220;
      const next = (((startVal + deltaTurns) % 1) + 1) % 1;
      setMechanismProgress(mechanism.id, next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      cleanupDragRef.current = null;
      setActiveMechanismDrag(null);

      if (!moved) {
        const next = controller.nextDetentProgress(startVal);
        setMechanismProgress(mechanism.id, next);
        getAudioMixer().playSfx('tap-pop');
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: Math.max(next, 0.16),
        });
        focusCameraOn({
          target: [mechanism.position[0], 0.75, mechanism.position[2]],
          zoomFactor: 0.68,
          holdSeconds: 2.4,
        });
        triggerStorySequence(spreadIndex);
      } else {
        const cur = useReaderStore.getState().mechanismProgress[mechanism.id] ?? 0;
        const snapped = controller.snapProgressToDetent(cur);
        setMechanismProgress(mechanism.id, snapped);
        getAudioMixer().playSfx('tap-pop');
        submitTaskInteraction(spreadIndex, {
          kind: 'mechanism-progress',
          mechanismId: mechanism.id,
          mechanismType: mechanism.type,
          progress: Math.max(snapped, Math.abs(cur - startVal)),
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    cleanupDragRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  };

  // --- Render 6 Parametric Cardstock Mechanisms ---
  if (controller instanceof VFoldController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    const halfW = controller.spec.width / 2;

    return (
      <group
        position={[
          controller.spec.position[0],
          0.04 + pose.accentLiftY,
          controller.spec.position[2] + pose.creaseOffsetZ,
        ]}
        rotation={[0, pose.rotationYRad, 0]}
        name={`mech-vfold-${mechanism.id}`}
      >
        {/* Left hinged V-wing */}
        <group rotation={[pose.liftRotationX, pose.leftWingYaw, 0]}>
          <mesh
            position={[-halfW / 2, controller.spec.height / 2, 0]}
            geometry={geometries.wing}
            material={mainMats}
            castShadow
            receiveShadow
          />
          <mesh
            position={[-halfW / 2, controller.spec.height * 0.84, 0.042]}
            geometry={geometries.accent}
            material={accentMats}
            castShadow
          />
        </group>

        {/* Right hinged V-wing */}
        <group rotation={[pose.liftRotationX, pose.rightWingYaw, 0]}>
          <mesh
            position={[halfW / 2, controller.spec.height / 2, 0]}
            geometry={geometries.wing}
            material={mainMats}
            castShadow
            receiveShadow
          />
          <mesh
            position={[halfW / 2, controller.spec.height * 0.84, 0.042]}
            geometry={geometries.accent}
            material={accentMats}
            castShadow
          />
        </group>

        {/* Crisp cardstock center crease strip */}
        <mesh
          position={[0, pose.peakHeight * 0.5, 0.035]}
          rotation={[pose.liftRotationX, 0, 0]}
          material={creamMats[0]}
          castShadow
        >
          <boxGeometry args={[0.045, controller.spec.height * 0.96, 0.03]} />
        </mesh>
      </group>
    );
  }

  if (controller instanceof ParallelBoxController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    const [bgLayer, midLayer, fgLayer] = pose.layers;

    return (
      <group
        position={[controller.spec.position[0], 0.038, controller.spec.position[2]]}
        rotation={[0, pose.rotationYRad, 0]}
        name={`mech-parallel-box-${mechanism.id}`}
      >
        {/* Background theatrical stage layer */}
        <mesh
          position={[bgLayer.shearX, bgLayer.height * 0.5, bgLayer.zOffset]}
          scale={[1, Math.max(0.05, pose.unfold), 1]}
          geometry={geometries.bg}
          material={accentMats}
          castShadow
          receiveShadow
        />

        {/* Midground main cardstock layer */}
        <mesh
          position={[midLayer.shearX, midLayer.height * 0.5, midLayer.zOffset]}
          scale={[1, Math.max(0.05, pose.unfold), 1]}
          geometry={geometries.mid}
          material={mainMats}
          castShadow
          receiveShadow
        />

        {/* Foreground depth layer */}
        <mesh
          position={[fgLayer.shearX, fgLayer.height * 0.5, fgLayer.zOffset]}
          scale={[1, Math.max(0.05, pose.unfold), 1]}
          geometry={geometries.fg}
          material={creamMats}
          castShadow
          receiveShadow
        />

        {/* Top beveled cornice / lid plate */}
        <mesh
          position={[pose.shearX, pose.lidElevationY, controller.spec.offsetZ]}
          rotation={[Math.PI / 2 + pose.lidTiltX, 0, 0]}
          geometry={geometries.lid}
          material={accentMats}
          castShadow
          receiveShadow
        />

        {/* Left & Right visible paper-engineering parallelogram struts */}
        {[-1, 1].map((sideSign) => (
          <mesh
            key={sideSign}
            position={[
              pose.shearX + sideSign * controller.spec.width * 0.44,
              pose.currentHeight * 0.5,
              controller.spec.offsetZ,
            ]}
            rotation={[0, 0, pose.strutTiltZ * 0.25]}
            material={creamMats[0]}
            castShadow
          >
            <boxGeometry
              args={[0.04, Math.max(0.04, pose.currentHeight), controller.spec.depth * 0.96]}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (controller instanceof FlapController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    return (
      <group
        position={[controller.spec.position[0], 0.042, controller.spec.position[2]]}
        rotation={[0, pose.rotationYRad, 0]}
        name={`mech-flap-${mechanism.id}`}
      >
        {/* Underneath warm surprise reveal recess */}
        <mesh
          position={[0, 0.008, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={geometries.under}
          material={accentMats}
          receiveShadow
        />
        {/* Golden star/honey surprise emblem revealed underneath */}
        <mesh position={[0, 0.026, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.024, 16]} />
          <meshStandardMaterial color="#F7D56F" roughness={0.72} />
        </mesh>

        {/* Hinged spring-physics cardstock flap leaf */}
        <group
          ref={flapHingeRef}
          position={pose.hingePivot}
          rotation={pose.hingeRotation}
        >
          <mesh
            position={pose.leafOffset}
            rotation={[Math.PI / 2, 0, 0]}
            geometry={geometries.leaf}
            material={mainMats}
            castShadow
            receiveShadow
            onPointerDown={handleFlapPointerDown}
          />
          {/* Tactile rounded corner lift-tab knob */}
          <mesh
            position={[
              pose.leafOffset[0] * 1.55,
              pose.leafOffset[1] + 0.032,
              pose.leafOffset[2],
            ]}
            material={creamMats[0]}
            castShadow
            onPointerDown={handleFlapPointerDown}
          >
            <cylinderGeometry args={[0.065, 0.065, 0.028, 16]} />
          </mesh>
        </group>
      </group>
    );
  }

  if (controller instanceof PullTabController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    const [ax, az] = pose.axisVector;
    const handleX = pose.tabOffset[0] + ax * (controller.spec.tabWidth * 0.42);
    const handleZ = pose.tabOffset[2] + az * (controller.spec.tabHeight * 0.42);

    return (
      <group
        position={[controller.spec.position[0], 0.045, controller.spec.position[2]]}
        rotation={[0, pose.rotationYRad, 0]}
        name={`mech-pull-tab-${mechanism.id}`}
      >
        {/* Cardstock slot track guide */}
        <mesh
          position={[0, 0.012, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={geometries.slot}
          material={creamMats}
          receiveShadow
        />

        {/* Draggable cardstock pull-tab strip */}
        <mesh
          position={pose.tabOffset}
          rotation={[Math.PI / 2, 0, 0]}
          geometry={geometries.tab}
          material={mainMats}
          castShadow
          receiveShadow
          onPointerDown={handlePullTabPointerDown}
        />

        {/* Subtle tactile pull handle ring affordance */}
        <mesh
          ref={pullHintRef}
          position={[handleX, pose.tabOffset[1] + 0.035, handleZ]}
          material={accentMats[0]}
          castShadow
          onPointerDown={handlePullTabPointerDown}
        >
          <torusGeometry args={[0.085, 0.024, 10, 20]} />
        </mesh>
      </group>
    );
  }

  if (controller instanceof WheelController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    const segments = Math.max(2, controller.spec.segments);
    const radius = controller.spec.radius;

    return (
      <group
        position={[controller.spec.position[0], 0.05, controller.spec.position[2]]}
        rotation={[pose.standRotationX, pose.rotationYRad, 0]}
        name={`mech-wheel-${mechanism.id}`}
      >
        {/* Stationary cardstock backing frame with top indicator arrow */}
        <mesh
          position={[0, radius * 0.96, -0.05]}
          geometry={geometries.frame}
          material={creamMats}
          castShadow
          receiveShadow
        />
        {/* Golden top detent pointer triangle */}
        <mesh position={[0, radius * 2.02, 0.05]} rotation={[0, 0, Math.PI]} castShadow>
          <coneGeometry args={[0.11, 0.18, 3]} />
          <meshStandardMaterial color="#E07D4F" roughness={0.72} />
        </mesh>

        {/* Rotatable circular dial */}
        <group
          ref={wheelSpinRef}
          position={[0, radius * 0.96, 0.01]}
          rotation={[0, 0, pose.spinAngleRad]}
          onPointerDown={handleWheelPointerDown}
        >
          {/* Thick cardstock wheel disc */}
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mainMats[0]} castShadow receiveShadow>
            <cylinderGeometry args={[radius, radius, 0.052, 32]} />
          </mesh>

          {/* Colored wedge segments around dial face */}
          {Array.from({ length: segments }, (_, i) => {
            const angle = (i / segments) * Math.PI * 2;
            const dotR = radius * 0.62;
            const color = WHEEL_SEGMENT_COLORS[i % WHEEL_SEGMENT_COLORS.length]!;
            return (
              <mesh
                key={i}
                position={[Math.cos(angle) * dotR, Math.sin(angle) * dotR, 0.032]}
                rotation={[Math.PI / 2, 0, 0]}
                castShadow
              >
                <cylinderGeometry args={[radius * 0.19, radius * 0.19, 0.018, 16]} />
                <meshStandardMaterial color={color} roughness={0.75} />
              </mesh>
            );
          })}

          {/* Center brass/paper brad pivot */}
          <mesh position={[0, 0, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={accentMats[0]}>
            <cylinderGeometry args={[radius * 0.24, radius * 0.24, 0.03, 20]} />
          </mesh>
        </group>
      </group>
    );
  }

  // Accordion Bridge
  if (controller instanceof AccordionBridgeController) {
    const pose = controller.update(spreadOpenProgress, targetInteract);
    return (
      <group
        position={[controller.spec.position[0], 0.04, controller.spec.position[2]]}
        rotation={[0, pose.rotationYRad, 0]}
        name={`mech-accordion-${mechanism.id}`}
      >
        {pose.segments.map((seg) => (
          <group key={seg.index} position={[seg.x, seg.y, seg.z]} rotation={[0, 0, seg.slopeZ]}>
            <mesh
              rotation={[Math.PI / 2, 0, 0]}
              geometry={geometries.plank}
              material={seg.isPeak ? mainMats : accentMats}
              castShadow
              receiveShadow
            />
            {/* Charming cardstock bridge railing posts on both sides */}
            {[-1, 1].map((railSide) => (
              <mesh
                key={railSide}
                position={[0, 0.11, railSide * (controller.spec.bridgeDepth * 0.44)]}
                material={creamMats[0]}
                castShadow
              >
                <boxGeometry args={[0.045, 0.2, 0.032]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    );
  }

  return null;
}
