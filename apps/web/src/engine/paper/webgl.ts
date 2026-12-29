import { WebGLRenderer } from 'three/src/renderers/WebGLRenderer.js';
import { Color, AmbientLight, DirectionalLight, PCFSoftShadowMap, Scene } from 'three/src/Three.Core.js';
import type { PaperStock } from './stock.ts';
import type { Theatre } from './theatre.ts';

/** All 3D modes share a scene. Software WebGL retains the painted contact
 * shadows and uses a smaller drawing buffer without a shadow-map pass. */
export class WebGLDisplay {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private readonly warmed = new WeakMap<PaperStock, number>();
  private ambient = new AmbientLight(0xfffaf3, 2.36);
  private sky = new Color(0xfffaf3);
  private twilight = new Color(0xacaed4);
  private moon = new Color(0xd4dcff);
  private sun = new Color(0xfff8eb);
  private key = new DirectionalLight(0xfff8eb, 1.52);

  constructor(
    context: WebGL2RenderingContext,
    theatre: Theatre,
    private software: boolean,
  ) {
    this.gl = new WebGLRenderer({ context, canvas: context.canvas, alpha: true, antialias: !software });
    this.gl.debug.onShaderError = () => { throw Error('Paper shader unavailable') };
    this.gl.shadowMap.enabled = !software;
    this.gl.shadowMap.type = PCFSoftShadowMap;
    this.key.position.set(3.3, 6.5, 4);
    this.key.castShadow = true;
    const shadow = this.key.shadow;
    shadow.mapSize.set(1024, 1024);
    Object.assign(shadow.camera, { left: -4, right: 4, top: 3.8, bottom: -3.8, far: 16 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00038;
    shadow.normalBias = 0.012;
    this.scene.add(this.ambient, this.key, theatre.root);
  }

  resize(w: number, h: number) {
    const pixels = this.software ? 360000 : 2400000;
    const dpr = Math.min(window.devicePixelRatio, 2, Math.sqrt(pixels / Math.max(1, w * h)));
    this.gl.setDrawingBufferSize(w, h, dpr);
  }

  // Upload one neighbouring texture per quiet frame. Prioritise the next page.
  // Keys are weak, so eviction also invalidates any partial warm-up.
  private warm(theatre: Theatre) {
    const visible = theatre.current;
    if (this.software || !visible || theatre.reduced.matches) return;
    for (const i of [visible.index + 1, visible.index - 1, -1]) {
      if (i === visible.index) continue;
      const stock = theatre.stock.get(i);
      if (!stock) continue;
      const index = this.warmed.get(stock) ?? 0;
      const texture = stock.textures[index];
      if (!texture) continue;
      this.gl.initTexture(texture);
      this.warmed.set(stock, index + 1);
      return;
    }
  }

  render(theatre: Theatre) {
    if (theatre.lighting) {
      // 按书/按页自定义光照色温（翻页时已由 Theatre 平滑插值）
      this.ambient.color.copy(theatre.lighting.ambient);
      this.key.color.copy(theatre.lighting.key);
      this.ambient.intensity = theatre.lighting.ambientIntensity;
      this.key.intensity = theatre.lighting.keyIntensity;
    } else {
      this.ambient.color.lerpColors(this.sky, this.twilight, theatre.dusk);
      this.key.color.lerpColors(this.sun, this.moon, theatre.dusk);
      this.ambient.intensity = 2.36;
      this.key.intensity = 1.52;
    }
    this.gl.render(this.scene, theatre.camera);
    this.warm(theatre);
    const { render, memory } = this.gl.info;
    return {
      draws: render.calls,
      triangles: render.triangles,
      textures: memory.textures,
      geometries: memory.geometries,
    };
  }

  dispose() {
    this.key.shadow.dispose();
    this.scene.clear();
    this.gl.dispose();
    if (!this.gl.getContext().isContextLost()) this.gl.forceContextLoss();
  }
}
