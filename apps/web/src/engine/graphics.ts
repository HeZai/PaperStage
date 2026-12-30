export type Graphics = 'accelerated' | 'software' | 'static';

/** Some browsers hide the renderer name. A successful strict context request
 * is the best available signal on those devices. Never require the extension. */
export function getGraphics() {
  let canvas = document.createElement('canvas');
  const opts = { alpha: true, powerPreference: 'high-performance' as const };
  const fast = canvas.getContext('webgl2', { ...opts, antialias: true, failIfMajorPerformanceCaveat: true });
  let gl = fast ?? canvas.getContext('webgl2', { ...opts, antialias: false });
  if (!gl || gl.isContextLost()) return;
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  const software =
    !fast || /SwiftShader|llvmpipe|softpipe|Software Rasterizer|Basic Render Driver|\bWARP\b/i.test(name);
  // An explicitly allowed software driver can pass the caveat test. Avoid
  // multisampling every pixel in that case. Context attributes are immutable.
  if (software && gl.getContextAttributes()?.antialias) {
    const plain = document.createElement('canvas');
    const context = plain.getContext('webgl2', { ...opts, antialias: false });
    if (context) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas = plain;
      gl = context;
    }
  }
  return { canvas, gl, software };
}
