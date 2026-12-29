import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer.js';
import {
  AmbientLight, DirectionalLight, Group, Mesh, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, type Texture,
} from 'three/src/Three.Core.js';
import type { Discovery } from '@paperstage/schema';
import { smoothstep } from '../../engine/pageCurve.ts';
import type { getGraphics } from '../../engine/graphics.ts';
import { Accents } from './accents.ts';
import { PopUp } from './popUp.ts';
import { printSheet } from './paper.ts';
import { cameraDistance, pullPeak, responseMs, type Part } from './motion.ts';

type Context = NonNullable<ReturnType<typeof getGraphics>>;

/** One live print per reader. The previous print can be reclaimed as soon
 * as its two flattened leaves have been captured by the page turn. */
export class Theatre {
  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(26, 1, 10, 2600);
  private readonly scene = new Scene();
  private readonly root = new Group();
  private readonly observer: ResizeObserver;
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly host: HTMLDivElement;
  private readonly fallback: () => void;
  private readonly software: boolean;
  private print?: ReturnType<typeof printSheet>;
  private accents?: Accents;
  private book?: PopUp;
  private readonly point = new Vector3();
  private raised = true;
  private index = -1;
  private page = '';
  private frame = 0;
  private last = 0;
  private start = 0;
  private action = -Infinity;
  private interrupted = -Infinity;
  private leaf?: HTMLCanvasElement | null;
  private part: Part = 'main';
  private held?: number;
  private aimX = 0;
  private aimY = 0;
  private x = 0;
  private y = 0;
  private stopped = false;

  constructor(host: HTMLDivElement, { canvas, gl, software }: Context, fallback: () => void) {
    this.host = host;
    this.software = software;
    this.fallback = fallback;
    this.renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: !software });
    this.renderer.debug.onShaderError = () => { throw Error('Paper shader unavailable') };
    const light = new DirectionalLight('#fffaef', 1.38);
    light.position.set(-.52, .64, 1);
    this.scene.add(this.root, new AmbientLight('#fffdf8', 2.15), light);
    this.camera.position.z = cameraDistance;
    this.observer = new ResizeObserver(() => this.resize(false));
    this.observer.observe(host);
    this.reduced.addEventListener('change', this.schedule);
    document.addEventListener('visibilitychange', this.visibility);
    host.append(canvas);
  }

  private resize(draw: boolean, moving = false) {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || this.stopped) return;
    // Keep the fine print sharp at rest. Reduce fill work during motion
    // on software drivers, without changing the canvas or the camera.
    const limit = this.software ? (moving ? 120000 : 225000) : 1600000;
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(limit / (w * h)));
    const canvas = this.renderer.domElement;
    if (canvas.width === Math.floor(w * ratio) && canvas.height === Math.floor(h * ratio)) return;
    // Resizing clears the WebGL buffer. Keep the previous frame visible
    // until we can resize and paint in the same animation callback.
    if (draw) this.renderer.setDrawingBufferSize(w, h, ratio);
    else this.schedule();
  }

  private visibility = () => {
    if (!document.hidden) this.schedule();
    else {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  };

  private schedule = () => {
    if (!this.frame && this.print && !document.hidden && !this.stopped) this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = 0;
    if (!this.print || this.stopped || document.hidden) return;
    try {
      const reduced = this.reduced.matches;
      // While the sheet is turning, its reverse is the incoming artwork.
      // Wait to raise the folds until they can actually be seen.
      if (!reduced && this.leaf && !this.leaf.hidden && this.held === undefined && this.action === -Infinity) {
        this.start = this.last = now;
        this.schedule();
        return;
      }
      this.leaf = null;
      const elapsed = Math.max(0, now - this.start);
      const time = Math.max(0, now - this.action);
      const blend = reduced ? 1 : smoothstep(0, 160, now - this.interrupted);
      const live = time < responseMs + 135 || blend < 1;
      const held = this.held !== undefined;
      const idleWeight = this.software || reduced ? 0 : 1 - smoothstep(9000, 12000, elapsed);
      const progress = held ? this.held! * pullPeak : time / responseMs;
      const settle = 1 - Math.exp(-Math.min(48, Math.max(0, now - this.last)) / 106);
      this.last = now;
      this.x += (this.aimX - this.x) * settle;
      this.y += (this.aimY - this.y) * settle;
      const x = reduced ? 0 : this.x, y = reduced ? 0 : this.y;
      const opening = this.raised ? this.book!.update(this.root, reduced ? Infinity : elapsed, x, y) : elapsed;
      if (!this.raised) this.closeUp(this.print.height, x, y);
      this.print.parts.forEach((piece, i) => {
        piece.root.visible = opening >= 0;
        const primary = (this.part === 'main') === (i === 0);
        const open = reduced ? 1 : smoothstep(i ? 0 : 98, i ? 600 : 790, opening);
        const delayed = progress - 135 / responseMs;
        const idle = idleWeight * open * Math.sin(elapsed * .0018 + 1.8 * i) * 1.4;
        piece.update(open, reduced ? 0 : primary ? progress : delayed, primary ? 1 : .53, idle, blend, this.raised);
      });
      const front = this.print.foreground;
      front.mesh.visible = opening >= 0;
      front.update(this.raised, reduced ? 1 : smoothstep(192, 790, opening), reduced ? 0 : progress);
      this.accents!.update(reduced || opening < 0 ? 0 : progress);
      const view = this.raised ? 'pop-up' : 'close-up';
      const c = this.raised ? this.book!.camera : this.camera;
      this.resize(true, !reduced && (opening < 800 || live || held));
      this.renderer.render(this.scene, c);
      if (this.raised && opening >= 0) {
        // Project the attachment points too. The hint and the keyboard focus
        // ring stay centred on moving paper, not the original flat picture.
        const style = this.host.parentElement!.style;
        this.print.parts.forEach((piece, i) => {
          const p = this.point.copy(piece.tip).applyMatrix4(this.root.matrixWorld).project(c);
          style.setProperty('--x' + i, (50 + p.x * 50).toFixed(2) + '%');
          style.setProperty('--y' + i, (50 - p.y * 50).toFixed(2) + '%');
        });
      }
      const { dataset } = this.host;
      const phase = reduced ? 'still' : held ? 'pulling' : live ? 'playing' : opening < 800 ? 'opening' : 'ready';
      if (dataset.view !== view || dataset.phase !== phase || dataset.scene !== this.page || this.accents!.mesh.visible !== (dataset.effect === 'active')) {
        dataset.view = view;
        dataset.phase = phase;
        dataset.scene = this.page;
        dataset.effect = this.accents!.mesh.visible ? 'active' : 'idle';
        dataset.draws = String(this.renderer.info.render.calls);
        dataset.triangles = String(this.renderer.info.render.triangles);
        dataset.textures = String(this.renderer.info.memory.textures);
        dataset.geometries = String(this.renderer.info.memory.geometries);
      }
      if (!reduced && (idleWeight > 0 || opening < 800 || blend < 1 || (!held && live) ||
        Math.abs(this.x - this.aimX) + Math.abs(this.y - this.aimY) > .002)) this.schedule();
    } catch {
      this.fallback();
    }
  };

  private closeUp(height: number, x: number, y: number) {
    this.camera.position.set(x * 215, -y * 168, cameraDistance);
    // Off-axis perspective keeps the underlying print pinned to the page.
    const c = this.camera;
    c.projectionMatrix.makePerspective(
      (-500 - c.position.x) * c.near / cameraDistance, (500 - c.position.x) * c.near / cameraDistance,
      (.5 * height - c.position.y) * c.near / cameraDistance,
      (-.5 * height - c.position.y) * c.near / cameraDistance, c.near, c.far,
    );
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  // During decoding the last frame is still visible. During the turn the
  // new meshes exist, but raycasting can hit them before they rise.
  get turning() {
    return this.host.dataset.view === 'pop-up' && (!this.host.dataset.scene || !this.print?.parts[0].root.visible);
  }

  pick(x: number, y: number): Part | undefined {
    if (!this.print || !this.raised || !this.book || !this.host.dataset.scene) return;
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(x / 500 - 1, 1 - y / 500), this.book.camera);
    const cards = this.print.parts.map(p => p.card);
    const hit = ray.intersectObjects(cards, false)[0];
    if (hit) return hit.object === cards[0] ? 'main' : 'partner';
  }

  setView(raised: boolean) {
    this.raised = raised;
    if (!this.print || !this.book) return;
    this.book.volume.root.visible = this.book.panel.visible = raised;
    this.print.plate.visible = !raised;
    if (!raised) {
      this.book.settle();
      this.root.visible = true;
      const style = this.host.parentElement?.style;
      for (const key of ['--x0', '--x1', '--y0', '--y1']) style?.removeProperty(key);
      this.root.position.set(0, 0, 0);
      this.root.rotation.x = 0;
      this.root.scale.setScalar(1);
    }
    this.start = this.last = performance.now();
    this.schedule();
  }

  show(id: string, index: number, image: HTMLImageElement, clue: Discovery, cover: string) {
    if (this.stopped || this.page === id) return;
    try {
      this.page = id;
      this.leaf = this.host.closest('.spread')?.querySelector<HTMLCanvasElement>('.turn-surface');
      this.print = printSheet(image, clue);
      this.accents = new Accents(clue, this.print.height);
      this.root.add(this.print.plate, this.print.foreground.mesh, ...this.print.parts.map((piece) => piece.root), this.accents.mesh);
      const map = this.print.plate.material.map!;
      if (!this.book) {
        this.book = new PopUp(cover, map);
        this.scene.add(this.book.volume.root);
      }
      this.root.add(this.book.panel);
      this.book.setPage(map, this.print.painting, index < this.index, clue, this.print.foreground.reach);
      this.index = index;
      this.setView(this.raised);
    } catch {
      this.fallback();
    }
  }

  private interrupt() {
    const now = performance.now();
    if (this.held === undefined && now - this.action > responseMs + 135 && now - this.interrupted >= 160) return;
    this.print?.parts.forEach((piece) => piece.interrupt());
    this.interrupted = now;
  }

  play(part: Part) {
    if (this.held === undefined) this.interrupt();
    this.part = part;
    this.action = performance.now() - (this.held ?? 0) * pullPeak * responseMs;
    this.held = undefined;
    this.schedule();
  }

  pull(amount: number) {
    if (this.held === undefined) this.interrupt();
    this.held = amount;
    this.part = 'main';
    this.schedule();
  }

  release() {
    if (this.held === undefined) return;
    this.interrupt();
    this.action = -Infinity;
    this.held = undefined;
    this.schedule();
  }

  look(x: number, y: number) {
    if (this.reduced.matches) return;
    this.aimX = x;
    this.aimY = y;
    this.schedule();
  }

  clear(turning = false) {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.leaf = null;
    this.interrupted = this.action = -Infinity;
    this.held = undefined;
    this.aimX = this.x = this.aimY = this.y = 0;
    this.page = '';
    if (this.book) this.root.remove(this.book.panel);
    const style = this.host.parentElement?.style;
    for (const key of ['--x0', '--x1', '--y0', '--y1']) style?.removeProperty(key);
    // Leave the last composited frame in place while the next scan loads.
    if (!turning || this.host.dataset.view !== 'pop-up') delete this.host.dataset.view;
    for (const key of ['scene', 'phase', 'effect', 'draws', 'triangles', 'geometries', 'textures'])
      delete this.host.dataset[key];
    this.accents?.mesh.dispose();
    const textures = new Set<Texture>();
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      if (o.material.map) textures.add(o.material.map);
      o.material.dispose();
    });
    for (const t of textures) if (t !== this.print?.painting) t.dispose();
    this.root.clear();
    this.print = undefined;
    this.accents = undefined;
  }

  dispose() {
    if (this.stopped) return;
    this.stopped = true;
    this.clear();
    this.book?.dispose();
    this.observer.disconnect();
    document.removeEventListener('visibilitychange', this.visibility);
    this.reduced.removeEventListener('change', this.schedule);
    this.renderer.domElement.remove();
    this.renderer.dispose();
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss();
  }
}
