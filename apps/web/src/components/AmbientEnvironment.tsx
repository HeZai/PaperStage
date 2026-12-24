import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const SUNBEAM_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SUNBEAM_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform vec3 uColor;
varying vec2 vUv;

void main() {
  // Soft vertical falloff from upper window down toward the book pages
  float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
  // Soft horizontal beam envelope with subtle dual-shaft modulation
  float edgeFade = sin(vUv.x * 3.14159265);
  float shafts = 0.65 + 0.35 * sin(vUv.x * 9.4247 + uTime * 0.45);
  float breath = 0.78 + 0.22 * sin(uTime * 0.9);
  float alpha = verticalFade * pow(max(edgeFade, 0.0), 1.4) * shafts * breath * uIntensity;
  gl_FragColor = vec4(uColor, alpha);
}
`;

const MOTE_COUNT = 42;

interface MoteSeed {
  baseX: number;
  baseY: number;
  baseZ: number;
  radius: number;
  speed: number;
  phase: number;
  scale: number;
}

interface AmbientEnvironmentProps {
  /** 0 when cover closed, 1 when book open */
  visibilityFactor: number;
  /** True on Spread 9 (Sweet Good Night) for warm amber twilight fireflies */
  sunsetMode?: boolean;
}

/**
 * Lightweight ambient environment life:
 * 1) Breathing window sunbeams (additive soft gradient ShaderMaterial)
 * 2) Floating golden pollen/dust motes (or glowing twilight fireflies on Spread 9) in a single InstancedMesh
 */
export function AmbientEnvironment({
  visibilityFactor,
  sunsetMode = false,
}: AmbientEnvironmentProps) {
  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const sunbeamMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SUNBEAM_VERTEX,
        fragmentShader: SUNBEAM_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0.14 },
          uColor: { value: new THREE.Color('#FFF0C2') },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const moteGeo = useMemo(() => new THREE.SphereGeometry(0.024, 8, 8), []);
  const moteMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFE6A0',
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  const moteSeeds = useMemo<MoteSeed[]>(() => {
    const seeds: MoteSeed[] = [];
    let s = 4201;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < MOTE_COUNT; i += 1) {
      seeds.push({
        baseX: (rand() - 0.5) * 6.2,
        baseY: 0.25 + rand() * 2.4,
        baseZ: (rand() - 0.5) * 3.8,
        radius: 0.12 + rand() * 0.24,
        speed: 0.35 + rand() * 0.55,
        phase: rand() * Math.PI * 2,
        scale: 0.55 + rand() * 0.95,
      });
    }
    return seeds;
  }, []);

  useEffect(() => {
    return () => {
      sunbeamMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
    };
  }, [sunbeamMat, moteGeo, moteMat]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const vis = Math.max(0, Math.min(1, visibilityFactor));

    if (sunbeamMat.uniforms.uTime) {
      sunbeamMat.uniforms.uTime.value = t;
    }
    if (sunbeamMat.uniforms.uIntensity) {
      sunbeamMat.uniforms.uIntensity.value = (sunsetMode ? 0.17 : 0.13) * vis;
    }
    if (sunbeamMat.uniforms.uColor) {
      (sunbeamMat.uniforms.uColor.value as THREE.Color).set(
        sunsetMode ? '#FFB86B' : '#FFF0C2',
      );
    }
    moteMat.color.set(sunsetMode ? '#FFD866' : '#FFE6A0');
    moteMat.opacity = (sunsetMode ? 0.88 : 0.58) * vis;

    const mesh = instancedRef.current;
    if (mesh) {
      for (let i = 0; i < MOTE_COUNT; i += 1) {
        const seed = moteSeeds[i]!;
        const x = seed.baseX + Math.sin(t * seed.speed + seed.phase) * seed.radius;
        const y =
          seed.baseY +
          Math.sin(t * seed.speed * 0.7 + seed.phase * 1.3) * 0.18 +
          ((t * 0.06 * seed.speed) % 0.6);
        const z = seed.baseZ + Math.cos(t * seed.speed * 0.8 + seed.phase) * seed.radius;
        const fireflyBoost = sunsetMode ? 1.45 : 1.0;
        const pulse =
          (0.62 + 0.38 * Math.sin(t * (sunsetMode ? 3.2 : 2.2) + seed.phase)) *
          seed.scale *
          fireflyBoost *
          vis;

        dummy.position.set(x, y, z);
        dummy.scale.setScalar(Math.max(0.001, pulse));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  if (visibilityFactor <= 0.02) return null;

  return (
    <group name="ambient-environment">
      {/* Breathing morning window sunbeams */}
      <mesh
        position={[-1.4, 2.0, -0.5]}
        rotation={[0.25, 0.2, -0.42]}
        material={sunbeamMat}
        renderOrder={5}
      >
        <planeGeometry args={[2.5, 4.6]} />
      </mesh>
      <mesh
        position={[1.1, 2.1, -0.7]}
        rotation={[0.22, -0.15, -0.36]}
        material={sunbeamMat}
        renderOrder={5}
      >
        <planeGeometry args={[1.9, 4.2]} />
      </mesh>

      {/* Single-draw-call InstancedMesh golden pollen & dust motes */}
      <instancedMesh
        ref={instancedRef}
        args={[moteGeo, moteMat, MOTE_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}

interface AmbientFoliageClusterProps {
  openProgress: number;
  spreadIndex: number;
}

/**
 * Gentle sine-wave wind-swaying cardstock meadow tufts & pastel blossoms along spread corners.
 */
export function AmbientFoliageCluster({
  openProgress,
  spreadIndex,
}: AmbientFoliageClusterProps) {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);

  const clusters = useMemo(
    () => [
      { pos: [-2.45, 0.04, 1.35] as [number, number, number], color: '#8CB081', flower: '#F5C469', phase: 0.2 },
      { pos: [2.42, 0.04, 1.28] as [number, number, number], color: '#7FA574', flower: '#EFA190', phase: 1.7 },
      { pos: [-2.38, 0.04, -1.32] as [number, number, number], color: '#94B889', flower: '#FFF4CE', phase: 3.1 },
      { pos: [2.36, 0.04, -1.25] as [number, number, number], color: '#85AA7A', flower: '#F4CE74', phase: 4.4 },
    ],
    [],
  );

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    for (let i = 0; i < clusters.length; i += 1) {
      const grp = groupRefs.current[i];
      const cluster = clusters[i]!;
      if (grp) {
        const sway = Math.sin(t * 1.9 + cluster.phase + spreadIndex) * 0.09 * openProgress;
        grp.rotation.z = sway;
        grp.rotation.x = -(Math.PI / 2) * (1 - openProgress);
      }
    }
  });

  if (openProgress <= 0.05) return null;

  return (
    <group name={`ambient-foliage-${spreadIndex}`}>
      {clusters.map((c, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={c.pos}
        >
          {/* Rounded cardstock leaf blades */}
          <mesh position={[-0.08, 0.14, 0]} rotation={[0, 0, 0.24]} castShadow>
            <boxGeometry args={[0.09, 0.28, 0.025]} />
            <meshStandardMaterial color={c.color} roughness={0.85} />
          </mesh>
          <mesh position={[0.07, 0.17, 0.015]} rotation={[0, 0, -0.2]} castShadow>
            <boxGeometry args={[0.1, 0.34, 0.025]} />
            <meshStandardMaterial color={c.color} roughness={0.85} />
          </mesh>
          {/* Pastel blossom head */}
          <mesh position={[0.08, 0.36, 0.02]} castShadow>
            <cylinderGeometry args={[0.075, 0.075, 0.024, 12]} />
            <meshStandardMaterial color={c.flower} roughness={0.78} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
