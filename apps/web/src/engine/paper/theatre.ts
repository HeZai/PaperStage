import * as THREE from 'three/src/Three.Core.js';
import type { BookManifest } from '@paperstage/schema';
import { useReaderStore } from '../../store/useReaderStore.ts';
import { clamp01, smoothstep } from '../pageCurve.ts';
import { Press } from './press.ts';
import type { PrintedScene } from './printRun.ts';
import { getBookStageModule } from './bookRegistry.ts';
import { Diorama, type Handle } from './diorama.ts';
import { compose, plan } from './scenes.ts';
import { PaperStock } from './stock.ts';
import { Volume } from './volume.ts';
import { getAudioMixer } from '../audio/index.ts';
import { Motion, TurnTravel } from './motion.ts';

const folded: Record<string, number> = {};

const DEFAULT_SKY = new THREE.Color(0xfffaf3);
const DEFAULT_TWILIGHT = new THREE.Color(0xacaed4);
const DEFAULT_SUN = new THREE.Color(0xfff8eb);
const DEFAULT_MOON = new THREE.Color(0xd4dcff);

export interface ResolvedLighting {
  ambient: THREE.Color;
  key: THREE.Color;
  ambientIntensity: number;
  keyIntensity: number;
}

export type PageStatus = 'ready' | 'loading' | 'error';
export type SceneChange = (scene: Diorama | null) => void;

export class Theatre {
  readonly root = new THREE.Group();
  readonly volume: Volume;
  readonly pointer = new THREE.Vector2();
  readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  current: Diorama | null = null;
  dusk = 0;
  /** 按书/按页插值后的自定义 3D 光照（为空时 WebGLDisplay 沿用默认 Pip 光照） */
  lighting: ResolvedLighting | null = null;
  width = 0;
  unit = 1;
  height = 0;
  private disposed = false;
  private press: Press;
  private status: PageStatus = 'loading';
  get waiting() {
    return this.status !== 'ready';
  }
  private failed = new Set<number>();
  private scenes = new Map<number, Diorama>();
  private readonly bindingBytes: number;
  private readonly shelf = new Map<number, PaperStock>();
  /** 复用颜色计算缓冲，避免渲染循环内逐帧分配对象 */
  private readonly lightA = new THREE.Color();
  private readonly lightB = new THREE.Color();
  private readonly keyA = new THREE.Color();
  private readonly keyB = new THREE.Color();
  private readonly tmpColor = new THREE.Color();
  private readonly blendedLight: ResolvedLighting = {
    ambient: new THREE.Color(),
    key: new THREE.Color(),
    ambientIntensity: 2.36,
    keyIntensity: 1.52,
  };
  get stock(): ReadonlyMap<number, PaperStock> {
    return this.shelf;
  }
  private recordBytes() {
    let bytes = this.bindingBytes;
    for (const stock of this.shelf.values()) bytes += stock.bytes;
    this.host.dataset.artBytes = String(bytes);
    this.host.dataset.resident = String(this.scenes.size);
  }
  private window = new Set<number>();
  private time = 0;
  private turnSound = 0;
  private readonly travel = new TurnTravel();
  private ray = new THREE.Raycaster();
  private aim = new THREE.Vector2();
  private anchor = new THREE.Vector3();
  private panX = new Motion();
  private panY = new Motion();
  private focus = new Motion();
  private focusX = new Motion();
  private focusStart = 0;
  private request?: object | null;
  private story?: object | null;
  private character?: object | null;
  private layout?: { unit: number; offset: number }[];
  private lastLayout = '';

  constructor(
    private manifest: BookManifest,
    readonly camera: THREE.PerspectiveCamera,
    private host: HTMLElement,
    private onSceneChange: SceneChange,
    private invalidate: () => void,
    private setStatus: (state: PageStatus) => void,
  ) {
    this.volume = new Volume(getBookStageModule(manifest.id)?.bindingTheme);
    this.bindingBytes = PaperStock.measure(this.volume.root).bytes;
    this.root.add(this.volume.root);
    this.resize(host.clientWidth, host.clientHeight);
    this.press = new Press(
      manifest,
      (run) => this.assemble(run),
      (index, error) => {
        if (!this.disposed) {
          this.failed.add(index);
          console.warn('Could not assemble spread', index, error);
          if (this.waiting) this.invalidate();
        }
      },
    );
    this.retain(-1, -1, false);
  }

  /** 将单个 Diorama 的光照定义（含 dusk 混合）解析写入目标色值与强度 */
  private sampleLighting(
    set: Diorama,
    ambientOut: THREE.Color,
    keyOut: THREE.Color,
  ): { ambientIntensity: number; keyIntensity: number } {
    const cfg = set.lighting;
    if (!cfg) {
      ambientOut.lerpColors(DEFAULT_SKY, DEFAULT_TWILIGHT, set.dusk);
      keyOut.lerpColors(DEFAULT_SUN, DEFAULT_MOON, set.dusk);
      return { ambientIntensity: 2.36, keyIntensity: 1.52 };
    }
    ambientOut.set(cfg.ambient);
    if (cfg.duskAmbient !== undefined && set.dusk > 0) {
      this.tmpColor.set(cfg.duskAmbient);
      ambientOut.lerp(this.tmpColor, set.dusk);
    }
    keyOut.set(cfg.key);
    if (cfg.duskKey !== undefined && set.dusk > 0) {
      this.tmpColor.set(cfg.duskKey);
      keyOut.lerp(this.tmpColor, set.dusk);
    }
    return {
      ambientIntensity: cfg.ambientIntensity ?? 2.36,
      keyIntensity: cfg.keyIntensity ?? 1.52,
    };
  }

  private syncLighting(source: Diorama, target?: Diorama, blend = 0) {
    if (!source.lighting && !target?.lighting) {
      this.lighting = null;
      return;
    }
    const a = this.sampleLighting(source, this.lightA, this.keyA);
    if (!target || blend <= 0) {
      this.blendedLight.ambient.copy(this.lightA);
      this.blendedLight.key.copy(this.keyA);
      this.blendedLight.ambientIntensity = a.ambientIntensity;
      this.blendedLight.keyIntensity = a.keyIntensity;
    } else {
      const b = this.sampleLighting(target, this.lightB, this.keyB);
      this.blendedLight.ambient.lerpColors(this.lightA, this.lightB, blend);
      this.blendedLight.key.lerpColors(this.keyA, this.keyB, blend);
      this.blendedLight.ambientIntensity = a.ambientIntensity + (b.ambientIntensity - a.ambientIntensity) * blend;
      this.blendedLight.keyIntensity = a.keyIntensity + (b.keyIntensity - a.keyIntensity) * blend;
    }
    this.lighting = this.blendedLight;
  }

  returnToSource() {
    if (!this.disposed && this.status !== 'ready') useReaderStore.getState().cancelPageLoad();
  }

  retry() {
    if (this.disposed) return;
    this.failed.clear();
    this.press.schedule(this.window, this.scenes);
    this.invalidate();
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.layout = undefined;
    this.lastLayout = '';
  }

  private assemble({ index, pieces, ground }: PrintedScene) {
    const recipe = plan(this.manifest, index);
    let slot = 0;
    const set = new Diorama(
      index,
      recipe.floor,
      recipe.spread,
      (_art, _p, key) => {
        const part = pieces[slot++];
        if (!part || part.key !== key) throw new Error('Inconsistent paper layout on scene ' + index);
        return part;
      },
      ground,
      recipe.lighting,
    );
    try {
      compose(set, recipe);
    } catch (error) {
      set.dispose();
      throw error;
    }
    set.onEffect = (sound) => {
      const s = useReaderStore.getState();
      if (!s.turnState.active && s.currentSpreadIndex === index) {
        const mixer = getAudioMixer() as { playSfx: (id: string, scale?: number) => void };
        mixer.playSfx(sound, s.readingMode === 'auto-read' ? 0.52 : 1);
      }
    };
    this.failed.delete(index);
    set.root.visible = false;
    this.root.add(set.root);
    this.scenes.set(index, set);
    this.shelf.set(index, PaperStock.measure(set.root, set.ground));
    this.recordBytes();
    this.host.dataset.press = this.press.mode;
    // A speculative neighbour has no visible pixels. Only wake a sleeping
    // renderer if the reader is waiting for the cover or a page.
    if (this.waiting) this.invalidate();
  }

  private retain(a: number, b: number, transitioning: boolean) {
    if (this.window.has(a) && this.window.has(b) && transitioning) return;
    const next = new Set([a, b]);
    if (!transitioning) {
      if (a > 0) next.add(a - 1);
      if (a + 1 < this.manifest.spreads.length) next.add(a + 1);
      // The binding is the previous leaf of the first page and the next leaf
      // of the last one. Keep it ready in the unused neighbour slot.
      if (a === 0 || a === this.manifest.spreads.length - 1) next.add(-1);
    }
    if (this.window.size === next.size && [...next].every((n) => this.window.has(n))) return;
    this.window = next;
    for (const [i, scene] of this.scenes) {
      if (!next.has(i)) {
        this.root.remove(scene.root);
        scene.dispose();
        this.scenes.delete(i);
        this.shelf.delete(i);
      }
    }
    this.recordBytes();
    this.press.schedule(next, this.scenes);
  }

  private frameCamera(dt: number, cover: number) {
    const x = this.panX.step(this.reduced.matches ? 0 : this.pointer.x, dt, 5.6, 0.92);
    const y = this.panY.step(this.reduced.matches ? 0 : this.pointer.y, dt, 5.6, 0.92);
    const camera = this.camera;
    const w = this.width,
      h = this.height;
    if (!this.layout) {
      // Measure both margins once per resize. Opening the cover no longer
      // changes the viewpoint abruptly when the reading controls mount.
      const box = this.host.parentElement!;
      this.layout = [...box.querySelectorAll<HTMLElement>('.frame-slot')].map((slot) => ({
        unit: Math.min(w / (h > w * 1.1 ? 7.88 : 8.34), slot.offsetHeight / 4.13),
        offset: (h - slot.offsetHeight) / 2 - slot.offsetTop,
      }));
    }
    const [start, end] = this.layout;
    const ease = smoothstep(0.1, 0.9, cover);
    this.unit = start!.unit + (end!.unit - start!.unit) * ease;
    const offset = start!.offset + (end!.offset - start!.offset) * ease;
    const key = String(ease);
    if (this.lastLayout !== key) {
      camera.aspect = w / h;
      camera.fov = (360 / Math.PI) * Math.atan(h / 2 / this.unit / 12);
      camera.setViewOffset(w, h, 0, offset, w, h);
      this.lastLayout = key;
    }
    const s = useReaderStore.getState();
    const focus = s.cameraFocus;
    if (this.request !== focus) {
      this.request = focus;
      this.focusStart = this.time;
    }
    if (focus && s.autoReadPaused) this.focusStart += dt;
    const target =
      focus &&
      !this.reduced.matches &&
      (!focus.holdSeconds || this.time - this.focusStart < focus.holdSeconds);
    // Keep the paper edges, all tappable pieces and the turn controls in view.
    const z = this.focus.step(
      target ? Math.min(0.55, 3 * (1 - (focus.zoomFactor ?? 0.84))) : 0,
      dt,
      3.6,
      0.96,
    );
    const aim = this.focusX.step(target ? focus.target[0] * 0.13 : 0, dt, 3.6, 0.96);
    camera.position.set(x * 0.55 + aim, 5.34 - y * 0.22 - z * 0.38, 11.08 - z * 0.92);
    camera.lookAt(aim, 0.74, 0);
    camera.updateMatrixWorld();
  }

  step(dt: number) {
    const s = useReaderStore.getState();
    dt = Math.min(0.1, dt);
    const reduced = this.reduced.matches;
    if (!reduced) this.time += dt;
    const current = s.currentSpreadIndex;
    const coverTurn = s.isBookOpen ? s.coverOpenProgress < 1 : s.coverOpenProgress > 0;
    const turn = s.turnState;
    const turning = coverTurn || turn.active;
    const a = coverTurn ? (s.isBookOpen ? -1 : current) : s.isBookOpen ? current : -1;
    const b = coverTurn ? (s.isBookOpen ? current : -1) : turn.active ? turn.toIndex : a;
    const forward = a < b;
    this.retain(a, b, turning);
    const source = this.scenes.get(a);
    const target = this.scenes.get(b);
    // A short pull can be released while the destination is still downloading.
    // In this case the source was never folded and can remain at rest immediately.
    if (turn.active && !target && !turn.isDragging && turn.targetProgress === 0) {
      this.travel.reset();
      s.cancelPageLoad();
      return false;
    }
    this.frameCamera(dt, s.coverOpenProgress);
    // A failed speculative neighbour must never interrupt a working page.
    const status =
      this.failed.has(a) || this.failed.has(b) ? 'error' : !source || !target ? 'loading' : 'ready';
    if (status !== this.status) {
      this.status = status;
      if (status === 'error') this.host.dataset.error = 'art';
      else delete this.host.dataset.error;
      this.setStatus(status);
    }
    if (reduced || !turn.active) this.travel.reset();
    else if (!target) this.travel.wait();
    if (!source) return false;
    const requested = coverTurn
      ? s.isBookOpen
        ? s.coverOpenProgress
        : 1 - s.coverOpenProgress
      : turn.progress;
    for (const set of this.scenes.values()) set.root.visible = false;
    if (turning && target) {
      const t = this.travel.follow(requested, dt, turn.isDragging);
      // Fold both halves of the set before lifting the moving leaf. At rest
      // there is only one paper surface, so there is no flicker at the seam.
      // Trigger against physical travel, including a held finger or a reversal.
      // A cancelled short pull has only the sound of catching the page edge.
      // Give the two sound thresholds some hysteresis for a trembling hand.
      const landAt = this.turnSound === 2 ? 0.723 : 0.788;
      const liftAt = this.turnSound >= 1 ? 0.192 : 0.249;
      const sound = t >= landAt ? 2 : t >= liftAt ? 1 : 0;
      if (sound > this.turnSound) getAudioMixer().playSfx(sound === 2 ? 'land' : 'page-turn');
      this.turnSound = sound;
      const spin = smoothstep(0.236, 0.764, t);
      const progress = forward ? spin : 1 - spin;
      if (spin === 0) this.volume.show(source.ground);
      else if (spin === 1) this.volume.show(target.ground);
      else this.volume.show(source.ground, target.ground, progress, forward);
      source.step(this.time, dt, 1 - clamp01(t / 0.245), s.mechanismProgress, null, reduced);
      // The new chapter rises in its opening pose. Preserve any saved pose
      // for exploration, including a page the reader is about to put back.
      const arriving = s.readingMode === 'auto-read' ? folded : s.mechanismProgress;
      target.step(this.time, dt, clamp01((t - 0.755) / 0.245), arriving, null, true);
      this.dusk = source.dusk * (1 - spin) + target.dusk * spin;
      this.syncLighting(source, target, spin);
      s.stepTurnAnimation(reduced ? 2 : dt, t);
    } else {
      this.turnSound = 0;
      this.volume.show(source.ground);
      if (!turning && source.spread && !reduced) {
        if (s.characterCue && s.characterCue !== this.character && s.characterCue.spreadIndex === a) {
          source.kick(s.characterCue.characterId);
        }
        if (s.storySequenceCue && s.storySequenceCue !== this.story && s.storySequenceCue.spreadIndex === a) {
          source.spread.characters.forEach((actor, i) => {
            // Let the task mechanism lead, then stagger the friends' response.
            if (source.since(actor.id) > 0.12)
              source.kick(actor.id, (s.readingMode === 'auto-read' ? 0 : 0.33) + i * 0.13);
          });
        }
        this.story = s.storySequenceCue;
        this.character = s.characterCue;
      }
      source.step(this.time, dt, 1, s.mechanismProgress, s.activeMechanismDragId, reduced);
      this.dusk = source.dusk;
      this.syncLighting(source);
    }
    const visible = turning ? null : source;
    if (this.current !== visible) {
      this.current = visible;
      this.host.dataset.scene = visible?.root.name ?? 'turning';
      this.onSceneChange(visible);
    }
    if (visible) this.updateAnchors(visible);
    return true;
  }

  private accessible(handle: Handle) {
    if (!handle.revealedBy) return handle;
    const id = handle.revealedBy;
    const commanded = useReaderStore.getState().mechanismProgress[id] ?? 0;
    if (commanded > 0.76 && this.current!.progress(id) > 0.76) return handle;
    return this.current?.handles.get(id);
  }

  updateAnchors(set: Diorama) {
    set.root.updateMatrixWorld();
    const buttons = this.host.querySelectorAll<HTMLElement>('[data-piece]');
    buttons.forEach((button) => {
      const target = set.handles.get(button.dataset.piece!);
      if (!target) return;
      let ancestor: THREE.Object3D | null = target.anchor;
      while (ancestor?.visible) ancestor = ancestor.parent;
      const hidden = ancestor !== null || this.accessible(target) !== target;
      if (button.hidden !== hidden) button.hidden = hidden;
      if (hidden) return;
      this.anchor.setFromMatrixPosition(target.anchor.matrixWorld).project(this.camera);
      const x = ((this.anchor.x + 1) * this.width) / 2;
      const y = ((1 - this.anchor.y) * this.height) / 2;
      // Keep the visible handle in subpixel lock with its moving pivot.
      const precision = button.dataset.held || button.classList.contains('marked') ? 16 : 1;
      const placement = `translate3d(${Math.round(x * precision) / precision}px,${Math.round(y * precision) / precision}px,0) translate(-50%,-50%)`;
      if (button.style.transform !== placement) button.style.transform = placement;
    });
  }

  projectedCenter(handle: Handle) {
    const obj = handle.mechanism?.type === 'wheel' ? handle.anchor.parent! : handle.anchor;
    const p = this.anchor.setFromMatrixPosition(obj.matrixWorld).project(this.camera);
    const r = this.host.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) * r.width) / 2, y: r.top + ((1 - p.y) * r.height) / 2 };
  }

  hit(clientX: number, clientY: number): Handle | undefined {
    if (!this.current) return;
    const rect = this.host.getBoundingClientRect();
    this.aim.set(((clientX - rect.left) * 2) / rect.width - 1, 1 - ((clientY - rect.top) * 2) / rect.height);
    this.ray.setFromCamera(this.aim, this.camera);
    for (const intersection of this.ray.intersectObject(this.current.root)) {
      let obj: THREE.Object3D | null = intersection.object;
      let handle: Handle | undefined;
      while (obj && obj.visible) {
        handle ??= this.current.handles.get(obj.userData.handle);
        obj = obj.parent;
      }
      if (!obj && handle) return this.accessible(handle);
    }
    return undefined;
  }

  dispose() {
    this.disposed = true;
    this.volume.dispose();
    for (const s of this.scenes.values()) s.dispose();
    this.scenes.clear();
    this.shelf.clear();
    this.press.dispose();
    this.root.clear();
  }
}
