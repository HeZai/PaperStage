import * as THREE from 'three/src/Three.Core.js';
import type { CharacterSpec, HotspotSpec, MechanismSpec, SpreadSpec } from '@paperstage/schema';
import { clamp01, smoothstep } from '../pageCurve.ts';
import { type Illustration, type Print, type PaperImage, release, pigment, paint } from './art.ts';
import type { BookLighting } from './bookTypes.ts';
import { type Die, paperGeometry, paperInk } from './dieCut.ts';
import { Motion, hop } from './motion.ts';
import { type Floor } from './paint.ts';
import { pageY } from './volume.ts';

export interface Handle {
  id: string;
  label: string;
  anchor: THREE.Object3D;
  mechanism?: MechanismSpec;
  character?: CharacterSpec;
  hotspot?: HotspotSpec;
  /** An optional linkage actuated by a different physical piece. */
  link?: string;
  halfTurn?: boolean;
  /** The object behind a hinged cover cannot steal the cover's drag. */
  revealedBy?: string;
}

export interface Frame {
  time: number;
  instant: boolean;
  open: number;
  value: (id: string) => number;
  since: (id: string) => number;
  wave: (id: string, duration?: number) => number;
}

type Update = (frame: Frame) => void;
type Card = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;

export interface Placement {
  x: number;
  z: number;
  y?: number;
  w: number;
  h: number;
  parent?: THREE.Object3D;
  yaw?: number;
  lean?: number;
  tilt?: number;
  rim?: number;
  shadow?: boolean;
  contact?: number;
  delay?: number;
  thickness?: number;
  duplex?: boolean;
}

function artSize(source: string | Print) {
  return typeof source === 'string' ? source : source.bounds.join('-');
}

export interface Cut {
  die: Die;
  image: PaperImage;
  key: string;
}
/** 模切供给回调：默认收窄为全局 Illustration 兼容既有测试，传入 <string> 时可接受任意按书自定义精灵 key */
export type CutProvider<K extends string = Illustration> = (
  source: K | Print,
  p: Placement,
  key: string,
) => Cut | undefined;

export class Diorama<K extends string = Illustration> {
  readonly root = new THREE.Group();
  readonly handles = new Map<string, Handle>();
  readonly ground: THREE.Texture;
  readonly index: number;
  readonly floor: Floor;
  readonly spread?: SpreadSpec;
  /** 可选：本页自定义 3D 光照色温配置 */
  readonly lighting?: BookLighting;
  private motions = new Map<string, Motion>();
  private response = new Map<string, number>();
  private wrapping = new Set<string>();
  private starts = new Map<string, number>();
  private updates: Update[] = [];
  private shadows: Update[] = [];
  dusk = 0;
  /** 场景动画事件音效回调（支持任意公共或按书专属 SFX ID） */
  onEffect?: (sound: string) => void;
  private resources = new Set<{ dispose(): void }>();
  private cutouts = new Map<string, Card>();
  private cut: CutProvider<string>;
  private shadow?: THREE.Texture;
  private lightMap?: THREE.Texture;
  private tintedLightMaps = new Map<string, THREE.Texture>();
  private frame: Frame = {
    open: 1,
    time: 0,
    instant: false,
    value: (id) => this.motions.get(id)?.position ?? 0,
    since: (id) => this.since(id),
    wave: (id, duration = 0.86) => hop(this.frame.since(id) / duration),
  };

  constructor(
    index: number,
    floor: Floor,
    spread: SpreadSpec | undefined,
    cut: CutProvider<K>,
    ground?: PaperImage,
    lighting?: BookLighting,
  ) {
    this.index = index;
    this.floor = floor;
    this.lighting = lighting;
    this.root.name = spread?.id ?? 'cover';
    this.spread = spread;
    this.cut = cut as CutProvider<string>;
    this.ground = this.keep(ground ? pigment(ground) : new THREE.Texture());
    this.ground.anisotropy = 4;
    if (ground) this.keep({ dispose: () => release(ground) });
    for (const mech of spread?.mechanisms ?? []) {
      this.motions.set(mech.id, new Motion());
      const speed = {
        'v-fold': 9,
        flap: 8,
        'parallel-box': 8,
        wheel: 7,
        'pull-tab': 5.2,
        'accordion-bridge': 5.8,
      }[mech.type];
      this.response.set(mech.id, speed);
      if (mech.type === 'wheel' && spread?.interactiveTask?.kind !== 'spin-wheel') this.wrapping.add(mech.id);
    }
  }

  keep<T extends { dispose(): void }>(resource: T): T {
    this.resources.add(resource);
    return resource;
  }

  update(fn: Update) {
    this.updates.push(fn);
  }

  step(
    time: number,
    dt: number,
    open: number,
    targets: Record<string, number>,
    dragging: string | null,
    instant: boolean,
  ) {
    this.frame.open = open;
    this.frame.time = time;
    this.frame.instant = instant;
    this.root.visible = open > 0.001;
    for (const [id, motion] of this.motions) {
      const target = targets[id] ?? 0;
      if (instant || dragging === id) motion.snap(target);
      else {
        // A complete rotation of a detented dial ends next to its first stop.
        const wrap = this.wrapping.has(id);
        const stop = wrap ? target + Math.round(motion.position - target) : target;
        motion.step(stop, dt, this.response.get(id), 0.84);
      }
    }
    for (const update of this.updates) update(this.frame);
    for (const cast of this.shadows) cast(this.frame);
  }

  kick(id: string, delay = 0) {
    this.starts.set(id, this.frame.time + delay);
  }
  since(id: string) {
    const delta = this.frame.time - (this.starts.get(id) ?? -100);
    return delta < 0 ? 100 : delta;
  }
  progress(id: string) {
    return this.frame.value(id);
  }

  /** Independent fold hinges let the farthest scenery stand first. */
  hinge(x: number, z: number, delay = 0, y = pageY(x) + 0.012) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    this.root.add(group);
    const ground = pageY(x) + 0.012;
    const rise = y - ground;
    // Each register folds into its own slot. Bend the distant sky last,
    // while the foliage, actors and moving inserts nest closer to the spine.
    // Keep the bent paper above the crown of both curved leaves.
    const direction = -0.42 - 0.614 * z;
    const clearance = Math.max(0.012, 0.154 - ground) + 0.018 * (z + 2);
    this.update(({ open }) => {
      const u = smoothstep(delay, 0.94 + delay * 0.25, open);
      const folded = 1 - u;
      const angle = direction * folded;
      const tuck = 0.001 + 0.999 * u * (1 + 0.58 * folded);
      group.rotation.x = angle;
      group.position.y = ground + rise * Math.cos(angle) * tuck + clearance * folded;
      group.position.z = z + rise * Math.sin(angle) * tuck;
      group.scale.y = tuck;
      group.scale.z = 0.001 + 0.999 * u;
      group.visible = u > 0.008;
    });
    return group;
  }

  mech<T extends MechanismSpec['type']>(kind: T, index = 0) {
    const m = this.spread!.mechanisms.filter((m) => m.type === kind)[index];
    if (!m) throw new Error(`Missing ${kind} on ${this.root.name}`);
    return m as Extract<MechanismSpec, { type: T }>;
  }

  /** 触发场景事件音效（由 Theatre 桥接到 AudioMixer） */
  emitEffect(sound: string) {
    this.onEffect?.(sound);
  }

  /** Each illustration has a true pivot at its foot. Nested pieces inherit a common hinge. */
  card(art: string | Print, p: Placement) {
    const { x, z, w, h, parent, yaw = 0, tilt = 0, lean = -0.09, shadow = true, contact = 0, rim = 2 } = p;
    const key = typeof art === 'string' ? art + rim + !!p.duplex : null;
    let card = key ? this.cutouts.get(key)?.clone(false) : undefined;
    if (!card) {
      const cut = this.cut(art, p, key ?? 'paint-' + artSize(art));
      if (cut) {
        const { image, die } = cut;
        const tex = this.keep(pigment(image));
        this.keep({ dispose: () => release(image) });
        card = new THREE.Mesh(this.keep(paperGeometry(die)), this.keep(paperInk(tex)));
      } else {
        // While printing, the layout only needs pivots for assembling the scene.
        card = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
      }
      if (key) this.cutouts.set(key, card);
    }
    card.userData = {};
    card.name = typeof art === 'string' ? art : 'paper';
    card.castShadow = shadow;
    card.receiveShadow = true;
    card.scale.set(w, h, p.thickness ?? 0.025);
    card.rotation.set(lean, yaw, tilt, 'YXZ');
    if (parent) {
      parent.add(card);
      card.position.set(x, p.y ?? 0, z);
    } else {
      this.hinge(x, z, p.delay ?? clamp01((z + 2) / 4) * 0.19, p.y).add(card);
    }
    if (contact && this.ground.image) this.contact(card, Math.abs(contact));
    return card;
  }

  private contact(card: Card, width: number) {
    if (!this.shadow) {
      const stamp = paint(96, 64, (c) => {
        c.scale(1.5, 1);
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, '#592c1691');
        g.addColorStop(0.46, '#5423034d');
        g.addColorStop(1, '#50200700');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
      });
      this.shadow = this.keep(pigment(stamp.image));
    }
    const material = this.keep(
      new THREE.MeshBasicMaterial({ map: this.shadow, transparent: true, depthWrite: false }),
    );
    const mark = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(1, 1, 16, 1)), material);
    const pos = mark.geometry.attributes.position!;
    const { x, z } = card.parent!.position;
    // A contact patch follows the feet over the curved spine. Sample the
    // paper again only when the foot travels horizontally, after choreography.
    let previousX = NaN;
    this.root.add(mark);
    this.shadows.push(({ open }) => {
      const at = x + card.position.x;
      const lift = Math.max(0, card.position.y + pageY(x) - pageY(at));
      material.opacity = smoothstep(0.53, 0.95, open) / (1 + lift * 3.8);
      mark.visible = card.visible && material.opacity > 0.01;
      if (!mark.visible) return;
      if (at !== previousX) {
        previousX = at;
        for (let i = 0; i < pos.count; i++) {
          const u = at + ((i % 17) / 16 - 0.5) * width;
          pos.setXYZ(i, u, pageY(u) + 0.009, i < 17 ? -0.18 : 0.18);
        }
        pos.needsUpdate = true;
      }
      mark.position.z = z + card.position.z;
    });
  }

  /** A translucent pool of reflected light, independent of the printed die
   * line. All the lanterns in one scene share one small radial texture. */
  glow(parent: THREE.Object3D, x: number, y: number, z: number, size: number) {
    if (!this.lightMap) {
      const light = paint(128, 128, (c) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        g.addColorStop(0, '#fffbd2f5');
        g.addColorStop(0.19, '#ffed92a8');
        g.addColorStop(0.47, '#ffc03748');
        g.addColorStop(1, '#ffc03b00');
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      });
      this.lightMap = this.keep(this.ground.image ? pigment(light.image) : new THREE.Texture());
    }
    const ink = this.keep(
      new THREE.MeshBasicMaterial({ map: this.lightMap, transparent: true, depthWrite: false, opacity: 0 }),
    );
    const light = new THREE.Mesh(this.keep(new THREE.PlaneGeometry()), ink);
    light.position.set(x, y, z);
    light.scale.set(size, size, 1);
    light.raycast = () => {};
    parent.add(light);
    return light;
  }

  /** 按色标定制的径向柔光晕（适合月光、深海光束、台灯暖晕、信号红光），同色标共享一张纹理 */
  tintedGlow(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    size: number,
    stops: readonly [number, string][],
  ) {
    const key = stops.map(([at, col]) => `${at}:${col}`).join('|');
    let tex = this.tintedLightMaps.get(key);
    if (!tex) {
      const light = paint(128, 128, (c) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [at, col] of stops) g.addColorStop(at, col);
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      });
      tex = this.keep(this.ground.image ? pigment(light.image) : new THREE.Texture());
      this.tintedLightMaps.set(key, tex);
    }
    const ink = this.keep(
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }),
    );
    const light = new THREE.Mesh(this.keep(new THREE.PlaneGeometry()), ink);
    light.position.set(x, y, z);
    light.scale.set(size, size, 1);
    light.raycast = () => {};
    parent.add(light);
    return light;
  }

  /** Map real mesh hits and the keyboard/touch anchor to the same story event. */
  bind(object: THREE.Object3D, id: string, label: string, at = [0, 0.5, 0], link?: string): Handle {
    const anchor = new THREE.Object3D();
    anchor.position.set(at[0]!, at[1]!, at[2]!);
    object.add(anchor);
    const s = this.spread;
    const character = s?.characters.find((c) => c.id === id);
    const hotspot = s?.hotspots.find(
      (h) => h.id === id || h.linkedMechanismId === id || h.linkedCharacterId === id,
    );
    const mechanism = s?.mechanisms.find((m) => m.id === id || m.id === hotspot?.linkedMechanismId);
    const target: Handle = { id, label, anchor, character, hotspot, mechanism, link };
    if (mechanism?.type === 'wheel') {
      target.halfTurn = s?.interactiveTask?.kind === 'spin-wheel';
    }
    this.handles.set(id, target);
    object.userData.handle = id;
    return target;
  }

  dispose() {
    for (const resource of this.resources) resource.dispose();
    this.root.clear();
    this.resources.clear();
    this.handles.clear();
    this.cutouts.clear();
    this.tintedLightMaps.clear();

    this.updates.length = 0;
    this.shadows.length = 0;
  }
}
