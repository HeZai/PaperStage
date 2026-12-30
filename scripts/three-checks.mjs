// Observe actual GL calls in the production bundle. The app gets no test switches.
export function observe(mode) {
  const qa = window.qa = { contexts: 0, draws: [], projection: false, textures: [], errors: [] };
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: mode === 'limited' ? 2 : 6 });
  Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
  const canvas = HTMLCanvasElement.prototype;
  const get = canvas.getContext;
  canvas.getContext = function (type, ...args) {
    if (type !== 'webgl2') return get.call(this, type, ...args);
    // Keep the pop-up compositor independent of the sheet renderer.
    if (!this.hasAttribute('data-turn-sheet')) return null;
    qa.contexts++;
    if (mode === 'blocked') return null;
    return qa.gl = get.call(this, type, ...args);
  };
  if (mode !== 'three') return;
  const resources = qa.resources = {};
  let depth = 0;
  const gl = WebGL2RenderingContext.prototype;
  function track(name, listener) {
    const original = gl[name];
    gl[name] = function (...args) {
      const result = original.apply(this, args);
      listener(this, ...args);
      return result;
    };
  }
  for (const kind of ['Program', 'Shader', 'Texture', 'Buffer']) {
    const usage = resources[kind] = { created: 0, deleted: 0 };
    track('create' + kind, () => { usage.created++ });
    track('delete' + kind, () => { usage.deleted++ });
  }
  track('uniformMatrix4fv', (_gl, _loc, _transpose, values) => { qa.projection ||= values[11] === -1 });
  track('bufferData', (g, target, values, usage) => {
    if (target !== g.ARRAY_BUFFER || usage !== g.DYNAMIC_DRAW ||
        g.getParameter(g.ARRAY_BUFFER_BINDING) !== g.getVertexAttrib(0, g.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)) return;
    depth = 0;
    for (let i = 2; i < values.length; i += 3) depth = Math.max(depth, values[i]);
  });
  track('texImage2D', (g, ...args) => {
    qa.textures[g.getParameter(g.ACTIVE_TEXTURE) - g.TEXTURE0] = args.at(-1);
  });
  track('drawElements', (g, type, count) => {
    const error = g.getError();
    if (error) qa.errors.push(error);
    qa.draws.push({ triangles: type === g.TRIANGLES ? count / 3 : 0, depth, zTest: g.isEnabled(g.DEPTH_TEST) });
  });
}

// Compare visible text and illustration against the actual source textures in
// both directions. A reversed or upside-down page must not score as a match.
export function faceError(unit) {
  const source = window.qa.textures[unit];
  if (!source || source.dataset.pending) return null;
  const surface = document.querySelector('.turn-surface');
  const paper = document.querySelector(unit ? '.picture-page' : '.text-page').getBoundingClientRect();
  const sheet = surface.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  const w = canvas.width = 120, h = canvas.height = 96;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  const expected = ctx.getImageData(0, 0, w, h).data;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(surface, (paper.x - sheet.x) * surface.width / sheet.width,
    (paper.y - sheet.y) * surface.height / sheet.height, paper.width * surface.width / sheet.width,
    paper.height * surface.height / sheet.height, 0, 0, w, h);
  const actual = ctx.getImageData(0, 0, w, h).data;
  function difference(flipX, flipY) {
    let sum = 0;
    for (let y = 3; y < h - 3; y++) for (let x = 6; x < w - 6; x++) {
      const a = (y * w + x) * 4;
      const b = ((flipY ? h - y - 1 : y) * w + (flipX ? w - x - 1 : x)) * 4;
      for (let c = 0; c < 3; c++) sum += Math.abs(expected[a + c] - actual[b + c]);
    }
    return sum / ((w - 12) * (h - 6) * 3);
  }
  return [difference(false, false), difference(true, false), difference(false, true)];
}
