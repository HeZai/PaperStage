// The page curl can run while the full scene renderer is still loading.
import { BufferAttribute } from 'three/src/core/BufferAttribute.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { Matrix4 } from 'three/src/math/Matrix4.js';

const columns = 48;
const rows = 8;

// A fixed, indexed sheet needs only Three.js buffer attributes, no scene graph.
function paperGrid() {
  const stride = columns + 1;
  const count = stride * (rows + 1);
  const position = new BufferAttribute(new Float32Array(count * 3), 3);
  const normal = new BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new BufferAttribute(new Float32Array(count * 2), 2);
  const attributes = { position, normal, uv };
  const indices = new Uint16Array(columns * rows * 6);
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const a = row * stride + col, b = a + stride;
      uv.setXY(a, col / columns, 1 - row / rows);
      if (row < rows && col < columns) {
        indices.set([a, b, a + 1, b, b + 1, a + 1], 6 * (row * columns + col));
      }
    }
  }

  // Accumulate each triangle's area-weighted normal at its three vertices.
  const center = new Vector3(), edge = new Vector3(), face = new Vector3();
  function computeVertexNormals() {
    normal.array.fill(0);
    for (let i = 0; i < indices.length; i += 3) {
      center.fromBufferAttribute(position, indices[i + 1]!);
      edge.fromBufferAttribute(position, indices[i]!).sub(center);
      face.fromBufferAttribute(position, indices[i + 2]!).sub(center).cross(edge);
      for (let j = i; j < i + 3; j++) {
        const v = indices[j]!;
        center.fromBufferAttribute(normal, v).add(face).toArray(normal.array, v * 3);
      }
    }
    for (let v = 0; v < count; v++) {
      center.fromBufferAttribute(normal, v).normalize().toArray(normal.array, v * 3);
    }
  }

  return {
    index: new BufferAttribute(indices, 1),
    getAttribute: (name: keyof typeof attributes) => attributes[name],
    computeVertexNormals,
  };
}

export function paperMesh(left: number, right: number, height: number) {
  const distance = Math.max(left, right) * 5.7;
  const halfHeight = height * .62 / distance;
  // Use an asymmetric frustum so the spine stays at x=0 in world space.
  const projection = new Matrix4()
    .makePerspective(-left / distance, right / distance, halfHeight, -halfHeight, 1, distance * 2)
    .multiply(new Matrix4().makeTranslation(0, 0, -distance));
  const geometry = paperGrid();
  const position = geometry.getAttribute('position');

  // Integrate the tangent of a circular arc along each row of the sheet.
  // The lower corner turns first. The curl relaxes to flat at both ends.
  function bend(progress: number) {
    const angle = Math.PI * progress;
    const lift = Math.sin(angle);
    const span = (left + right + (right - left) * Math.cos(angle)) / 2;
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      const direction = angle + lift * (.36 * v - .04);
      const curl = lift * (.92 + .22 * v);
      // Pull the free edge in very slightly when perspective would clip it.
      const side = Math.cos(direction) < 0 ? left : right;
      const extent = span * sinc(curl) * (Math.abs(Math.cos(direction)) + side / distance * Math.sin(direction));
      const length = span * Math.min(1, side / extent);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const a = direction + curl * (u - 1);
        const chord = length * u * sinc(curl * u);
        position.setXYZ(row * (columns + 1) + col, chord * Math.cos(a),
          height * (.5 - v), chord * Math.sin(a));
      }
    }
    geometry.computeVertexNormals();
  }

  // Soften each shadow between direct occlusion and a light from the upper left.
  function shadow(bottom: boolean) {
    const i = bottom ? position.count - 1 : columns;
    const x = position.getX(i), z = position.getZ(i);
    return left + x * (1 + .5 * z / (distance - z)) + .1 * z;
  }
  return { geometry, projection, bend, shadow };
}

function sinc(x: number) {
  return x ? Math.sin(x) / x : 1;
}

const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform mat4 projection;
out vec2 coord;
out vec3 surface;
void main() {
  coord = uv;
  surface = normal;
  gl_Position = projection * vec4(position, 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 coord;
in vec3 surface;
uniform sampler2D words;
uniform sampler2D picture;
out vec4 color;
void main() {
  vec4 ink = gl_FrontFacing ? texture(words, coord) : texture(picture, vec2(1. - coord.x, coord.y));
  if (ink.a < .01) discard;
  vec3 n = normalize(gl_FrontFacing ? surface : -surface);
  float crease = .19 * exp(-62. * coord.x);
  float sheen = .05 * pow(max(dot(n, vec3(-.8, .08, .59)), 0.), 14.);
  float shade = .23 * (1. - n.z) + .07 * n.x - .09 * n.y + crease;
  color = vec4(ink.rgb * (1. - vec3(.82, .9, 1.) * shade) + sheen, 1.) * ink.a;
}`;

export type ThreeTurn = ReturnType<typeof renderer>;

export function createThreeTurn(antialias: boolean) {
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  if (navigator.hardwareConcurrency <= 2 || (deviceMemory ?? 8) <= 2) return;
  const surface = document.createElement('canvas');
  surface.dataset.turnSheet = '';
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = surface.getContext('webgl2', { antialias, powerPreference: 'low-power' });
    if (gl) return renderer(surface, gl);
  } catch {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** One WebGL context per mounted reader. Only the turning sheet is rasterised
 * here. The existing Canvas layer composites it over the cast shadow. */
function renderer(surface: HTMLCanvasElement, gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('Unsupported paper shader');
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.uniform1i(gl.getUniformLocation(program, 'picture'), 1);
  const projection = gl.getUniformLocation(program, 'projection');
  const buffers = [0, 1, 2].map((location) => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, location === 2 ? 2 : 3, gl.FLOAT, false, 0, 0);
    return buffer;
  });
  const index = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  const textures: WebGLTexture[] = [];

  function release() {
    for (const texture of textures) gl.deleteTexture(texture);
    textures.length = 0;
    surface.width = surface.height = 1;
  }

  function begin(target: HTMLCanvasElement, words: HTMLCanvasElement, picture: HTMLCanvasElement,
    left: number, right: number, height: number) {
    if (gl.isContextLost()) return;
    surface.width = target.width;
    surface.height = target.height;
    gl.viewport(0, 0, surface.width, surface.height);
    const mesh = paperMesh(left, right, height);
    const { geometry } = mesh;
    gl.uniformMatrix4fv(projection, false, mesh.projection.elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.index.array, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[2]!);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.getAttribute('uv').array, gl.STATIC_DRAW);

    function upload(sheet: HTMLCanvasElement, unit: number) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      const texture = textures[unit] ??= gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    upload(words, 0);
    upload(picture, 1);
    let waiting = !!picture.dataset.pending;

    return (p: number) => {
      if (gl.isContextLost()) return;
      // An incoming illustration may have finished decoding during the turn.
      if (waiting && !picture.dataset.pending) {
        upload(picture, 1);
        waiting = false;
      }
      mesh.bend(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]!);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.getAttribute('position').array, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]!);
      gl.bufferData(gl.ARRAY_BUFFER, geometry.getAttribute('normal').array, gl.DYNAMIC_DRAW);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, geometry.index.count, gl.UNSIGNED_SHORT, 0);
      return { surface, top: mesh.shadow(false), bottom: mesh.shadow(true) };
    };
  }

  function dispose() {
    release();
    for (const buffer of [...buffers, index]) gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return { begin, release, dispose };
}
