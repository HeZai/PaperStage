import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BOOK_PAGE_HEIGHT,
  BOOK_PAGE_THICKNESS,
  BOOK_PAGE_WIDTH,
  evaluateCurvedPagePoint,
} from '../engine/pageCurve.ts';

interface CurvedPageMeshProps {
  /** Turn progress p ∈ [0, 1]: 0 = flat on right, 1 = flat on left */
  progress: number;
  frontTexture: THREE.Texture | null;
  backTexture: THREE.Texture | null;
  frontColor?: string;
  backColor?: string;
  edgeColor?: string;
  yOffset?: number;
}

/**
 * Real 3D vertex-deformed curved page with cardstock thickness.
 *
 * Uses a subdivided BoxGeometry whose base vertices span x ∈ [0, BOOK_PAGE_WIDTH],
 * y ∈ [-thickness/2, +thickness/2], z ∈ [-height/2, +height/2].
 * Every frame during a turn, vertices are deformed along `evaluateCurvedPagePoint(u, v, p)`
 * and offset along the surface normal by `y0` so both front/back faces and all 4 cardstock
 * edges bend smoothly without z-fighting.
 */
export function CurvedPageMesh({
  progress,
  frontTexture,
  backTexture,
  frontColor = '#FCF5E5',
  backColor = '#FAF2DF',
  edgeColor = '#E7D4B5',
  yOffset = 0.025,
}: CurvedPageMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const lastProgressRef = useRef<number>(-1);

  const { geometry, basePositions } = useMemo(() => {
    const geo = new THREE.BoxGeometry(
      BOOK_PAGE_WIDTH,
      BOOK_PAGE_THICKNESS,
      BOOK_PAGE_HEIGHT,
      36,
      1,
      14,
    );
    // Shift geometry so the book spine sits exactly at x = 0
    geo.translate(BOOK_PAGE_WIDTH / 2, 0, 0);

    // Flip UVs on the underside (-Y face, group index 3) horizontally so back page reads naturally when turned to left
    const uvAttr = geo.attributes.uv;
    const posAttr = geo.attributes.position;
    if (uvAttr && posAttr) {
      for (let i = 0; i < posAttr.count; i += 1) {
        const y = posAttr.getY(i);
        if (y < 0) {
          const u = uvAttr.getX(i);
          uvAttr.setX(i, 1 - u);
        }
      }
      uvAttr.needsUpdate = true;
    }

    const snapshot = posAttr
      ? new Float32Array(posAttr.array as Float32Array)
      : new Float32Array(0);

    return { geometry: geo, basePositions: snapshot };
  }, []);

  const materials = useMemo(() => {
    const edgeMat = new THREE.MeshStandardMaterial({
      color: edgeColor,
      roughness: 0.9,
      metalness: 0.0,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      color: frontTexture ? '#FFFFFF' : frontColor,
      map: frontTexture,
      roughness: 0.85,
      metalness: 0.0,
    });
    const backMat = new THREE.MeshStandardMaterial({
      color: backTexture ? '#FFFFFF' : backColor,
      map: backTexture,
      roughness: 0.85,
      metalness: 0.0,
    });
    // BoxGeometry material groups: 0:+x, 1:-x, 2:+y (front), 3:-y (back), 4:+z, 5:-z
    return [edgeMat, edgeMat, frontMat, backMat, edgeMat, edgeMat];
  }, [edgeColor, frontColor, backColor, frontTexture, backTexture]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      const unique = new Set(materials);
      unique.forEach((m) => m.dispose());
    };
  }, [materials]);

  const deformForProgress = (p: number) => {
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const count = posAttr.count;

    for (let i = 0; i < count; i += 1) {
      const bx = basePositions[i * 3]!;
      const by = basePositions[i * 3 + 1]!;
      const bz = basePositions[i * 3 + 2]!;

      const u = bx / BOOK_PAGE_WIDTH;
      const v = bz / BOOK_PAGE_HEIGHT;
      const pt = evaluateCurvedPagePoint(u, v, p);

      posAttr.setXYZ(
        i,
        pt.x + pt.nx * by,
        pt.y + pt.ny * by,
        pt.z + pt.nz * by,
      );
    }

    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };

  useFrame(() => {
    if (Math.abs(lastProgressRef.current - progress) > 0.0005) {
      deformForProgress(progress);
      lastProgressRef.current = progress;
    }
  });

  // Apply initial deformation synchronously on mount
  useEffect(() => {
    deformForProgress(progress);
    lastProgressRef.current = progress;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry]);

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={materials}
      position={[0, yOffset, 0]}
      castShadow
      receiveShadow
    />
  );
}
