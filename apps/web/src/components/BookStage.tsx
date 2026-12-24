import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import {
  BOOK_PAGE_HEIGHT,
  BOOK_PAGE_WIDTH,
  computeSpreadOpenProgress,
} from '../engine/pageCurve.ts';
import { createPageCanvasTexture } from '../engine/pageTexture.ts';
import {
  acquirePbrTextureSet,
  releasePbrTextureSet,
} from '../engine/renderer/proceduralPbrTextures.ts';
import { useReaderStore } from '../store/useReaderStore.ts';
import { AmbientEnvironment } from './AmbientEnvironment.tsx';
import { CameraRig } from './CameraRig.tsx';
import { CurvedPageMesh } from './CurvedPageMesh.tsx';
import { SpreadScene3D } from './SpreadScene3D.tsx';

interface SpreadTexturePair {
  left: THREE.CanvasTexture;
  right: THREE.CanvasTexture;
}

function StudioTabletop() {
  const woodPbr = useMemo(() => acquirePbrTextureSet('wood', 128), []);
  const normalScale = useMemo(() => new THREE.Vector2(0.14, 0.14), []);

  useEffect(() => {
    return () => {
      releasePbrTextureSet('wood', 128);
    };
  }, []);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.32, 0]} receiveShadow>
      <planeGeometry args={[30, 30]} />
      <meshStandardMaterial
        color="#F8F0E0"
        normalMap={woodPbr.normal}
        normalScale={normalScale}
        roughnessMap={woodPbr.roughness}
        roughness={0.92}
      />
    </mesh>
  );
}

function PopUpBookAssembly() {
  const manifest = useReaderStore((s) => s.manifest);
  const coverOpenProgress = useReaderStore((s) => s.coverOpenProgress);
  const currentSpreadIndex = useReaderStore((s) => s.currentSpreadIndex);
  const turnState = useReaderStore((s) => s.turnState);
  const activeWindow = useReaderStore((s) => s.activeWindow);
  const windowManager = useReaderStore((s) => s.windowManager);
  const stepTurnAnimation = useReaderStore((s) => s.stepTurnAnimation);

  // Maintain page textures strictly for spreads inside the 3-spread sliding window.
  const textureCacheRef = useRef<Map<number, SpreadTexturePair>>(new Map());

  const activeTextures = useMemo(() => {
    const cache = textureCacheRef.current;
    const activeSet = new Set(activeWindow);

    // Ensure every spread inside the 3-spread window has textures created & registered
    for (const idx of activeWindow) {
      if (!cache.has(idx)) {
        const spread = manifest.spreads[idx];
        if (spread) {
          const left = createPageCanvasTexture(spread, 'left');
          const right = createPageCanvasTexture(spread, 'right');
          windowManager.registerTexture(idx, left);
          windowManager.registerTexture(idx, right);
          windowManager.registerDisposeCallback(idx, () => {
            cache.delete(idx);
          });
          cache.set(idx, { left, right });
        }
      }
    }

    // Remove stale map entries if outside window (disposal itself is handled by SlidingWindowManager)
    for (const key of Array.from(cache.keys())) {
      if (!activeSet.has(key)) {
        cache.delete(key);
      }
    }

    return cache;
  }, [activeWindow, manifest.spreads, windowManager]);

  // Shared embossed cardstock PBR normal + roughness maps for book pages
  const cardstockPbr = useMemo(() => acquirePbrTextureSet('cardstock', 128), []);

  useEffect(() => {
    return () => {
      windowManager.disposeAll();
      releasePbrTextureSet('cardstock', 128);
    };
  }, [windowManager]);

  useFrame((_, delta) => {
    stepTurnAnimation(Math.min(delta, 0.05));
  });

  // Determine which static left/right base pages are visible underneath any turning leaf
  const leftBaseIndex = turnState.active
    ? turnState.direction === 'forward'
      ? turnState.fromIndex
      : turnState.toIndex
    : currentSpreadIndex;

  const rightBaseIndex = turnState.active
    ? turnState.direction === 'forward'
      ? turnState.toIndex
      : turnState.fromIndex
    : currentSpreadIndex;

  const leftBaseTex = activeTextures.get(leftBaseIndex)?.left ?? null;
  const rightBaseTex = activeTextures.get(rightBaseIndex)?.right ?? null;

  // Turning leaf front (+Y at p=0) and back (-Y at p=0, faces camera at p=1)
  const turningFrontIndex =
    turnState.direction === 'forward' ? turnState.fromIndex : turnState.toIndex;
  const turningBackIndex =
    turnState.direction === 'forward' ? turnState.toIndex : turnState.fromIndex;

  const turningFrontTex = activeTextures.get(turningFrontIndex)?.right ?? null;
  const turningBackTex = activeTextures.get(turningBackIndex)?.left ?? null;

  // Hardcover opening angle: 0 = closed over right pages (π), 1 = flat open on left (0)
  // Actually when closed, front cover rests over the right stack (+X), rotating around spine to -X as cover opens.
  const coverAngle = coverOpenProgress * Math.PI;

  return (
    <group position={[0, -0.15, 0.1]}>
      {/* Hardcover back board (right side) */}
      <mesh
        position={[BOOK_PAGE_WIDTH / 2 + 0.06, -0.11, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BOOK_PAGE_WIDTH + 0.24, 0.09, BOOK_PAGE_HEIGHT + 0.28]} />
        <meshStandardMaterial color={manifest.cover.coverColor} roughness={0.78} />
      </mesh>

      {/* Hardcover spine lying along the Z crease */}
      <mesh
        position={[0, -0.09, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        receiveShadow
        castShadow
      >
        <cylinderGeometry args={[0.11, 0.11, BOOK_PAGE_HEIGHT + 0.28, 20]} />
        <meshStandardMaterial color={manifest.cover.spineColor} roughness={0.72} />
      </mesh>

      {/* Animated Front Hardcover pivoting from right (+X, closed) to left (-X, open) */}
      <group position={[0, -0.02, 0]} rotation={[0, 0, coverAngle]}>
        <mesh
          position={[BOOK_PAGE_WIDTH / 2 + 0.06, 0.06, 0]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[BOOK_PAGE_WIDTH + 0.24, 0.09, BOOK_PAGE_HEIGHT + 0.28]} />
          <meshStandardMaterial color={manifest.cover.coverColor} roughness={0.76} />
        </mesh>
        {/* Warm cream embossed cover plaque on top of closed cover */}
        <mesh position={[BOOK_PAGE_WIDTH / 2 + 0.06, 0.112, -0.15]} castShadow>
          <boxGeometry args={[2.0, 0.018, 2.3]} />
          <meshStandardMaterial color={manifest.cover.foilColor} roughness={0.85} />
        </mesh>
      </group>

      {/* Left page block (visible once cover opens) */}
      {coverOpenProgress > 0.35 && (
        <mesh
          position={[-BOOK_PAGE_WIDTH / 2, -0.02, 0]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[BOOK_PAGE_WIDTH, 0.08, BOOK_PAGE_HEIGHT]} />
          <meshStandardMaterial
            color={leftBaseTex ? '#FFFFFF' : '#FCF5E5'}
            map={leftBaseTex}
            normalMap={cardstockPbr.normal}
            normalScale={new THREE.Vector2(0.16, 0.16)}
            roughnessMap={cardstockPbr.roughness}
            roughness={0.9}
          />
        </mesh>
      )}

      {/* Right page block */}
      <mesh
        position={[BOOK_PAGE_WIDTH / 2, -0.02, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BOOK_PAGE_WIDTH, 0.08, BOOK_PAGE_HEIGHT]} />
        <meshStandardMaterial
          color={rightBaseTex ? '#FFFFFF' : '#FAF2DF'}
          map={rightBaseTex}
          normalMap={cardstockPbr.normal}
          normalScale={new THREE.Vector2(0.16, 0.16)}
          roughnessMap={cardstockPbr.roughness}
          roughness={0.9}
        />
      </mesh>

      {/* Active 3D vertex-deformed curved turning page */}
      {turnState.active && coverOpenProgress > 0.85 && (
        <CurvedPageMesh
          progress={turnState.progress}
          frontTexture={turningFrontTex}
          backTexture={turningBackTex}
          yOffset={0.04}
        />
      )}

      {/* 3-Spread Sliding Window: mount ONLY spreads inside activeWindow */}
      {coverOpenProgress > 0.25 &&
        activeWindow.map((spreadIdx) => {
          const spread = manifest.spreads[spreadIdx];
          if (!spread) return null;

          let openProgress = 0;
          if (!turnState.active) {
            openProgress = spreadIdx === currentSpreadIndex ? coverOpenProgress : 0;
          } else if (spreadIdx === turnState.fromIndex) {
            openProgress =
              computeSpreadOpenProgress(
                'outgoing',
                turnState.progress,
                turnState.direction,
              ) * coverOpenProgress;
          } else if (spreadIdx === turnState.toIndex) {
            openProgress =
              computeSpreadOpenProgress(
                'incoming',
                turnState.progress,
                turnState.direction,
              ) * coverOpenProgress;
          }

          return (
            <SpreadScene3D
              key={spread.id}
              spread={spread}
              openProgress={openProgress}
              windowManager={windowManager}
            />
          );
        })}
        {/* Ambient morning window sunbeams & single-InstancedMesh golden pollen/firefly motes */}
        <AmbientEnvironment
          visibilityFactor={coverOpenProgress}
          sunsetMode={currentSpreadIndex === manifest.spreads.length - 1}
        />
      </group>
    );
  }

export function BookStage() {
  const isBookOpen = useReaderStore((s) => s.isBookOpen);
  const beginDragTurn = useReaderStore((s) => s.beginDragTurn);
  const updateDragTurn = useReaderStore((s) => s.updateDragTurn);
  const endDragTurn = useReaderStore((s) => s.endDragTurn);

  const pointerOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    lastX: number;
    lastTime: number;
    direction: 'forward' | 'backward' | null;
    started: boolean;
  }>({
    pointerId: null,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    direction: null,
    started: false,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isBookOpen) return;
    // Lock out page-turn drag when the user is interacting with a 3D mechanism
    if (useReaderStore.getState().activeMechanismDragId !== null) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      direction: null,
      started: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Update normalized pointer offset [-1, 1] for damped cinematography parallax
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      pointerOffsetRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerOffsetRef.current.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    }

    // Never turn pages while an interactive mechanism owns the pointer gesture
    if (useReaderStore.getState().activeMechanismDragId !== null) {
      dragRef.current.pointerId = null;
      dragRef.current.started = false;
      return;
    }

    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    if (!drag.started && Math.abs(dx) > 14) {
      const dir: 'forward' | 'backward' = dx < 0 ? 'forward' : 'backward';
      if (beginDragTurn(dir)) {
        drag.started = true;
        drag.direction = dir;
      } else {
        drag.pointerId = null;
        return;
      }
    }

    if (drag.started && drag.direction) {
      const span = Math.max(260, e.currentTarget.clientWidth * 0.48);
      const progress =
        drag.direction === 'forward'
          ? Math.min(1, Math.max(0, -dx / span))
          : Math.min(1, Math.max(0, 1 - dx / span));
      updateDragTurn(progress);
      drag.lastX = e.clientX;
      drag.lastTime = performance.now();
    }
  };

  const handlePointerLeave = () => {
    pointerOffsetRef.current.x = 0;
    pointerOffsetRef.current.y = 0;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    if (drag.started) {
      const dt = Math.max(16, performance.now() - drag.lastTime);
      const vx = (drag.lastX - e.clientX) / dt; // positive when swiping left (forward)
      endDragTurn(vx);
    }

    drag.pointerId = null;
    drag.started = false;
    drag.direction = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      className="relative h-full w-full touch-none select-none cursor-grab active:cursor-grabbing"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      data-testid="book-stage"
    >
      <Canvas
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ position: [0, 5.15, 5.3], fov: 36, near: 0.1, far: 50 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
      >
        {/* Warm healing cream studio backdrop */}
        <color attach="background" args={['#FAF5EB']} />
        <fog attach="fog" args={['#FAF5EB', 13, 25]} />

        {/* Cinematic storybook PBR lighting: hemisphere ambient fill + warm cream key + backlit silhouette rim */}
        <ambientLight intensity={0.28} color="#FFF8EC" />
        <hemisphereLight args={['#FFFDF7', '#E7D1B0', 0.96]} />
        <directionalLight
          position={[4.8, 8.8, 4.6]}
          intensity={1.58}
          color="#FFF2D6"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={1}
          shadow-camera-far={22}
          shadow-camera-left={-5.5}
          shadow-camera-right={5.5}
          shadow-camera-top={5.5}
          shadow-camera-bottom={-5.5}
          shadow-bias={-0.0004}
          shadow-normalBias={0.024}
        />
        {/* Backlit warm honey rim light sculpting 3D character plush silhouettes & pop-up edges */}
        <directionalLight
          position={[-3.8, 5.2, -5.8]}
          intensity={1.15}
          color="#FFE0B0"
        />
        {/* Secondary cool-cream bounce fill on left to separate foreground depth */}
        <directionalLight
          position={[-5.2, 3.2, 3.4]}
          intensity={0.34}
          color="#F5EFE6"
        />
        <pointLight position={[0, 2.8, 2.4]} intensity={0.36} distance={10} color="#FFF1CF" />

        {/* Warm cream storybook studio tabletop with subtle wood grain */}
        <StudioTabletop />

        <ContactShadows
          position={[0, -0.29, 0.1]}
          opacity={0.38}
          scale={11.8}
          blur={2.3}
          far={4.0}
          color="#7E5F42"
        />

        <CameraRig pointerOffsetRef={pointerOffsetRef} />
        <PopUpBookAssembly />
      </Canvas>

      {/* Subtle interaction hint pill when book is open */}
      {isBookOpen && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-[#FFFBF2]/85 px-3.5 py-1 text-xs font-medium text-[#7C6655] shadow-sm backdrop-blur-xs border border-[#E7D7BC]/70">
          Tap characters, lift flaps, pull tabs &amp; spin wheels · Drag page to turn
        </div>
      )}
    </div>
  );
}
