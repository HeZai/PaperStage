import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CameraRigController } from '../engine/camera/cameraRig.ts';
import { useReaderStore } from '../store/useReaderStore.ts';

interface CameraRigProps {
  pointerOffsetRef: RefObject<{ x: number; y: number }>;
}

/**
 * R3F Cinematography Rig:
 * - Applies damped pointer & gyroscope parallax within a safe viewing cone
 * - Executes smooth Camera Push-In toward focal points and eases back to full-spread framing
 */
export function CameraRig({ pointerOffsetRef }: CameraRigProps) {
  const { camera, size } = useThree();
  const cameraFocus = useReaderStore((s) => s.cameraFocus);
  const resetCameraFocus = useReaderStore((s) => s.resetCameraFocus);

  const controller = useMemo(
    () =>
      new CameraRigController({
        defaultPosition: { x: 0, y: 5.15, z: 5.3 },
        defaultTarget: { x: 0, y: 0.12, z: 0.05 },
        maxParallaxX: 0.65,
        maxParallaxY: 0.32,
        maxParallaxZ: 0.25,
      }),
    [],
  );

  const lookAtVec = useRef(new THREE.Vector3(0, 0.12, 0.05));
  const wasFocusedRef = useRef(false);

  // Keep the full two-page footprint in frame on tall screens.
  useEffect(() => {
    camera.zoom = Math.min(1, size.width / Math.max(1, size.height) / 1.8);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  // Sync store focus requests into the pure controller
  useEffect(() => {
    if (cameraFocus) {
      controller.focusOn(cameraFocus);
      wasFocusedRef.current = true;
    } else {
      controller.resetFocus();
      wasFocusedRef.current = false;
    }
  }, [cameraFocus, controller]);

  // Optional passive gyroscope listener (gracefully no-ops if unavailable or blocked)
  useEffect(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      return;
    }
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (typeof e.gamma === 'number' && typeof e.beta === 'number') {
        controller.setGyroscopeTilt(e.gamma, e.beta);
      }
    };
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [controller]);

  useFrame((_, delta) => {
    const ptr = pointerOffsetRef.current;
    if (ptr) {
      controller.setPointerOffset(ptr.x, ptr.y);
    }

    const pose = controller.step(Math.min(delta, 0.05));

    // If auto-return hold timer expired inside controller, sync store cleanly
    if (wasFocusedRef.current && !controller.isFocused()) {
      wasFocusedRef.current = false;
      resetCameraFocus();
    }

    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    lookAtVec.current.set(pose.target.x, pose.target.y, pose.target.z);
    camera.lookAt(lookAtVec.current);
  });

  return null;
}
