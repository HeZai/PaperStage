import { clamp01 } from '../pageCurve.ts';

/** Closed-form damped spring. Units and response time stay constant across refresh rates. */
export class Motion {
  position: number;
  velocity = 0;

  constructor(start = 0) {
    this.position = start;
  }

  snap(target: number) {
    this.position = target;
    this.velocity = 0;
    return target;
  }

  step(target: number, dt: number, speed = 14, damping = 0.79) {
    const x = this.position - target;
    const decay = Math.exp(-speed * damping * dt);
    const w = speed * Math.sqrt(1 - damping * damping);
    const s = Math.sin(w * dt) / w;
    const c = Math.cos(w * dt);
    const q = speed * damping;
    this.position = target + (x * c + (this.velocity + q * x) * s) * decay;
    this.velocity = (this.velocity * c - (speed * speed * x + q * this.velocity) * s) * decay;
    if (Math.abs(target - this.position) < 0.0001 && Math.abs(this.velocity) < 0.001) this.snap(target);
    return this.position;
  }
}

export function arc(t: number) {
  const p = clamp01(t);
  return 4 * p * (1 - p);
}

export function hop(t: number) {
  // A short wind-up, a ballistic arc, then the little bounce of a loose paper hinge.
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.12) return -0.05 * Math.sin((t / 0.12) * Math.PI);
  return t < 0.77 ? arc((t - 0.12) / 0.65) : 0.1 * arc((t - 0.77) / 0.23);
}

/**
 * A drag may cross most of the book while its destination is still printing.
 * Follow the finger at a bounded speed only while recovering from that wait.
 * On release the regular page animation takes over at the last visible pose.
 * Values run from the source to the destination in either reading direction.
 */
export class TurnTravel {
  private pending: number | null = null;

  wait() {
    this.pending = 0;
  }
  reset() {
    this.pending = null;
  }

  follow(requested: number, dt: number, held: boolean) {
    if (this.pending === null) return requested;
    const visible = this.pending;
    const gap = requested - visible;
    const step = 1.9 * Math.min(dt, 1 / 30);
    if (!held || Math.abs(gap) <= step) {
      this.reset();
      return held ? requested : visible;
    }
    this.pending = visible + Math.sign(gap) * step;
    return this.pending;
  }
}
