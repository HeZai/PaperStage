import { PerspectiveCamera } from 'three/src/Three.Core.js';
import type { BookManifest } from '@paperstage/schema';
import { useReaderStore } from '../../store/useReaderStore.ts';
import { Theatre, type SceneChange, type PageStatus } from './theatre.ts';
import type { WebGLDisplay } from './webgl.ts';

import { getGraphics, type Graphics } from '../graphics.ts';
export type { Graphics } from '../graphics.ts';

export function mountBook(
  stage: HTMLDivElement,
  manifest: BookManifest,
  show: SceneChange,
  connect: (theatre: Theatre | null) => void,
  report: (state: PageStatus) => void,
  graphics: (mode: Graphics) => void,
) {
  let canvas: HTMLCanvasElement | undefined;
  let theatre: Theatre | undefined, display: WebGLDisplay | undefined;
  let stopped = false,
    frame = 0,
    last = 0;
  let software = false,
    animateUntil = 0;
  let resized = false;
  let observer: ResizeObserver | undefined;
  let unsubscribe: (() => void) | undefined;

  function schedule() {
    if (stopped || document.hidden) return;
    if (software) animateUntil = performance.now() + 1800;
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function animate() {
    if (!theatre?.reduced.matches) schedule();
  }
  function tick(now: number) {
    frame = 0;
    if (!theatre || !display || document.hidden) return;
    try {
      const ready = theatre.step(last ? (now - last) / 1000 : 0);
      last = now;
      if (!ready) {
        last = 0;
        return;
      }
      // Changing the buffer clears it. Keep the previous picture in place
      // until both the layout and the next frame are ready to paint.
      if (resized) {
        display.resize(theatre.width, theatre.height);
        resized = false;
      }
      const stats = display.render(theatre);
      for (const [key, n] of Object.entries(stats)) {
        if (stage.dataset[key] !== String(n)) stage.dataset[key] = String(n);
      }
    } catch (error) {
      console.warn('WebGL drawing failed', error);
      fallback();
      return;
    }
    // Keep the full animation on a GPU. On a CPU allow the hinges and
    // character responses to settle, then redraw on the next interaction.
    const s = useReaderStore.getState();
    const reading = s.readingMode === 'auto-read' && s.timelineStatus === 'playing';
    if (
      !frame &&
      !theatre.reduced.matches &&
      !theatre.waiting &&
      (!software || reading || now < animateUntil)
    )
      frame = requestAnimationFrame(tick);
    if (!frame) last = 0;
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h || !theatre || !display) return;
    theatre.resize(w, h);
    resized = true;
    schedule();
  }
  function resetClock() {
    last = 0;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    schedule();
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    unsubscribe?.();
    observer?.disconnect();
    window.removeEventListener('resize', resize);
    document.removeEventListener('visibilitychange', resetClock);
    theatre?.reduced.removeEventListener('change', resetClock);
    stage.removeEventListener('click', animate);
    canvas?.removeEventListener('webglcontextlost', fallback);
    connect(null);
    canvas?.remove();
    theatre?.dispose();
    display?.dispose();
    for (const key of [
      'scene',
      'resident',
      'artBytes',
      'renderer',
      'error',
      'press',
      'draws',
      'triangles',
      'geometries',
      'textures',
    ])
      delete stage.dataset[key];
  }

  function fallback() {
    if (stopped) return;
    stop();
    show(null);
    report('ready');
    graphics('static');
  }

  async function start() {
    if (stopped) return;
    const context = getGraphics();
    if (!context) {
      fallback();
      return;
    }
    canvas = context.canvas;
    const { gl } = context;
    software = context.software;
    canvas.addEventListener('webglcontextlost', fallback);
    const { WebGLDisplay } = await import('./webgl.ts');
    if (stopped) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    theatre = new Theatre(manifest, new PerspectiveCamera(28, 1, 1, 30), stage, show, schedule, report);
    display = new WebGLDisplay(gl, theatre, software);
    connect(theatre);
    stage.dataset.renderer = 'webgl';
    graphics(software ? 'software' : 'accelerated');
    stage.prepend(canvas);
    if (software) stage.addEventListener('click', animate);
    observer = new ResizeObserver(resize);
    observer.observe(stage);
    window.addEventListener('resize', resize);
    theatre.reduced.addEventListener('change', resetClock);
    document.addEventListener('visibilitychange', resetClock);
    unsubscribe = useReaderStore.subscribe((s, p) => {
      if (
        s.mechanismProgress !== p.mechanismProgress ||
        s.isBookOpen !== p.isBookOpen ||
        s.turnState !== p.turnState ||
        s.coverOpenProgress !== p.coverOpenProgress
      )
        schedule();
      else if (
        s.storySequenceCue !== p.storySequenceCue ||
        s.characterCue !== p.characterCue ||
        s.cameraFocus !== p.cameraFocus
      )
        animate();
    });
    resize();
  }
  // Strict Mode mounts and immediately cleans up its first instance.
  queueMicrotask(
    () =>
      void start().catch((error) => {
        console.warn('WebGL could not start', error);
        fallback();
      }),
  );
  return stop;
}
