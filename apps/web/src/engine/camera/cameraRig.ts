export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface CameraFocusRequest {
  /** World-space focal point to glide toward */
  target: [number, number, number];
  /** Distance multiplier for push-in (0.55..0.85, lower = closer) */
  zoomFactor?: number;
  /** Optional auto-return timeout in seconds (0 = stay until reset) */
  holdSeconds?: number;
}

export interface CameraRigConfig {
  defaultPosition?: Vec3Tuple;
  defaultTarget?: Vec3Tuple;
  /** Safe viewing cone parallax limits in world units */
  maxParallaxX?: number;
  maxParallaxY?: number;
  maxParallaxZ?: number;
  /** Damping lambda (higher = snappier, lower = creamier film glide) */
  parallaxDamping?: number;
  focusDamping?: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const factor = 1 - Math.exp(-lambda * Math.max(0, dt));
  return current + (target - current) * factor;
}

/**
 * Pure cinematography controller managing:
 * 1) Damped pointer & gyroscope parallax strictly clamped inside a safe viewing cone
 * 2) Smooth Camera Push-In toward a character/mechanism focal point and ease-back
 */
export class CameraRigController {
  readonly defaultPosition: Vec3Tuple;
  readonly defaultTarget: Vec3Tuple;
  readonly maxParallaxX: number;
  readonly maxParallaxY: number;
  readonly maxParallaxZ: number;
  readonly parallaxDamping: number;
  readonly focusDamping: number;

  private rawPointerX = 0;
  private rawPointerY = 0;
  private rawGyroX = 0;
  private rawGyroY = 0;

  private dampedParallaxX = 0;
  private dampedParallaxY = 0;

  private currentPosition: Vec3Tuple;
  private currentTarget: Vec3Tuple;

  private activeFocus: CameraFocusRequest | null = null;
  private focusRemainingSeconds = 0;

  constructor(config: CameraRigConfig = {}) {
    this.defaultPosition = config.defaultPosition ?? { x: 0, y: 5.15, z: 5.3 };
    this.defaultTarget = config.defaultTarget ?? { x: 0, y: 0.15, z: 0.05 };
    this.maxParallaxX = config.maxParallaxX ?? 0.68;
    this.maxParallaxY = config.maxParallaxY ?? 0.34;
    this.maxParallaxZ = config.maxParallaxZ ?? 0.28;
    this.parallaxDamping = config.parallaxDamping ?? 5.5;
    this.focusDamping = config.focusDamping ?? 4.2;

    this.currentPosition = { ...this.defaultPosition };
    this.currentTarget = { ...this.defaultTarget };
  }

  /** Sets normalized pointer offset in [-1, 1] */
  setPointerOffset(nx: number, ny: number): void {
    this.rawPointerX = clamp(nx, -1, 1);
    this.rawPointerY = clamp(ny, -1, 1);
  }

  /** Sets device orientation tilt from beta/gamma degrees, clamped cleanly */
  setGyroscopeTilt(gammaDeg: number, betaDeg: number): void {
    // Landscape iPad tilt around neutral ~40 deg pitch
    this.rawGyroX = clamp(gammaDeg / 30, -1, 1);
    this.rawGyroY = clamp((betaDeg - 40) / 30, -1, 1);
  }

  /** Initiates a smooth cinematic push-in toward a focal point */
  focusOn(request: CameraFocusRequest): void {
    this.activeFocus = {
      target: request.target,
      zoomFactor: clamp(request.zoomFactor ?? 0.62, 0.45, 0.92),
      holdSeconds: request.holdSeconds ?? 3.2,
    };
    this.focusRemainingSeconds = this.activeFocus.holdSeconds ?? 3.2;
  }

  /** Smoothly eases back to full-spread framing */
  resetFocus(): void {
    this.activeFocus = null;
    this.focusRemainingSeconds = 0;
  }

  isFocused(): boolean {
    return this.activeFocus !== null;
  }

  getPose(): CameraPose {
    return {
      position: { ...this.currentPosition },
      target: { ...this.currentTarget },
    };
  }

  step(deltaSeconds: number): CameraPose {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.1);

    if (this.activeFocus && this.focusRemainingSeconds > 0) {
      this.focusRemainingSeconds -= dt;
      if (this.focusRemainingSeconds <= 0) {
        this.activeFocus = null;
      }
    }

    // Blend pointer + gyroscope inside [-1, 1] safe viewing cone
    const combinedX = clamp(this.rawPointerX + this.rawGyroX * 0.65, -1, 1);
    const combinedY = clamp(this.rawPointerY + this.rawGyroY * 0.65, -1, 1);

    this.dampedParallaxX = damp(
      this.dampedParallaxX,
      combinedX,
      this.parallaxDamping,
      dt,
    );
    this.dampedParallaxY = damp(
      this.dampedParallaxY,
      combinedY,
      this.parallaxDamping,
      dt,
    );

    // Reduce parallax amplitude slightly during push-in for steady framing
    const parallaxScale = this.activeFocus ? 0.45 : 1.0;
    const px = clamp(
      this.dampedParallaxX * this.maxParallaxX * parallaxScale,
      -this.maxParallaxX,
      this.maxParallaxX,
    );
    const py = clamp(
      -this.dampedParallaxY * this.maxParallaxY * parallaxScale,
      -this.maxParallaxY,
      this.maxParallaxY,
    );
    const pz = clamp(
      Math.abs(this.dampedParallaxX) * -0.12 * parallaxScale,
      -this.maxParallaxZ,
      this.maxParallaxZ,
    );

    let desiredPos: Vec3Tuple;
    let desiredTarget: Vec3Tuple;

    if (this.activeFocus) {
      const [fx, fy, fz] = this.activeFocus.target;
      const zoom = this.activeFocus.zoomFactor ?? 0.62;
      // Keep focal point within safe book bounds
      const safeFx = clamp(fx, -2.4, 2.4);
      const safeFy = clamp(fy, 0.05, 1.8);
      const safeFz = clamp(fz, -1.6, 1.6);

      desiredTarget = {
        x: safeFx,
        y: safeFy,
        z: safeFz,
      };
      desiredPos = {
        x: safeFx * 0.72 + px,
        y: this.defaultPosition.y * zoom + safeFy * 0.35 + py,
        z: safeFz + (this.defaultPosition.z - this.defaultTarget.z) * zoom + pz,
      };
    } else {
      desiredTarget = {
        x: this.defaultTarget.x + px * 0.14,
        y: this.defaultTarget.y,
        z: this.defaultTarget.z + py * 0.08,
      };
      desiredPos = {
        x: this.defaultPosition.x + px,
        y: this.defaultPosition.y + py,
        z: this.defaultPosition.z + pz,
      };
    }

    this.currentPosition.x = damp(this.currentPosition.x, desiredPos.x, this.focusDamping, dt);
    this.currentPosition.y = damp(this.currentPosition.y, desiredPos.y, this.focusDamping, dt);
    this.currentPosition.z = damp(this.currentPosition.z, desiredPos.z, this.focusDamping, dt);

    this.currentTarget.x = damp(this.currentTarget.x, desiredTarget.x, this.focusDamping, dt);
    this.currentTarget.y = damp(this.currentTarget.y, desiredTarget.y, this.focusDamping, dt);
    this.currentTarget.z = damp(this.currentTarget.z, desiredTarget.z, this.focusDamping, dt);

    return this.getPose();
  }
}

/**
 * Graceful iOS 13+ DeviceOrientationEvent permission helper with fallback.
 */
export async function requestGyroscopePermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
    return false;
  }
  const doe = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof doe.requestPermission === 'function') {
    try {
      const result = await doe.requestPermission();
      return result === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}
