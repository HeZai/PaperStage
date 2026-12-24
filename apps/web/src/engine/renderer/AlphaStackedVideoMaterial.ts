import * as THREE from 'three';

export type AlphaStackLayout = 'top-bottom' | 'left-right';

export interface AlphaStackedVideoMaterialOptions {
  /** VideoTexture or procedural CanvasTexture containing stacked RGB + Alpha */
  map: THREE.Texture | null;
  /** Layout of RGB and Alpha halves (default: 'top-bottom' for H.264 stacked MP4) */
  alphaLayout?: AlphaStackLayout;
  /** Half-texel UV inset near the split seam to eliminate linear-filter edge bleed */
  edgeInset?: number;
  /** Overall opacity multiplier [0, 1] */
  opacity?: number;
  /** Subtle warm tint color */
  tint?: THREE.ColorRepresentation;
  /** Alpha cutoff threshold below which fragments are discarded */
  alphaCutoff?: number;
  /** Softness of alpha edge anti-aliasing */
  alphaFeather?: number;
  /** Optional HTMLVideoElement owned by this material so dispose() pauses & detaches it */
  videoElement?: HTMLVideoElement | null;
}

export const ALPHA_STACKED_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ALPHA_STACKED_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMap;
uniform float uLayoutMode;
uniform float uEdgeInset;
uniform float uOpacity;
uniform vec3 uTint;
uniform float uAlphaCutoff;
uniform float uAlphaFeather;

varying vec2 vUv;

vec3 srgbToLinearApprox(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

void main() {
  // Clamp local UV slightly inside [0, 1] to avoid texture-border bleed
  vec2 safeUv = clamp(vUv, vec2(uEdgeInset), vec2(1.0 - uEdgeInset));

  vec2 rgbUv;
  vec2 alphaUv;

  if (uLayoutMode < 0.5) {
    // top-bottom layout (default):
    // In WebGL UV space (v=1 is top of video/canvas, v=0 is bottom):
    // Top half [0.5 + inset, 1.0 - inset] = RGB color
    // Bottom half [inset, 0.5 - inset]    = Grayscale Alpha mask
    float halfSpan = 0.5 - 2.0 * uEdgeInset;
    rgbUv = vec2(safeUv.x, 0.5 + uEdgeInset + safeUv.y * halfSpan);
    alphaUv = vec2(safeUv.x, uEdgeInset + safeUv.y * halfSpan);
  } else {
    // left-right layout:
    // Left half  [inset, 0.5 - inset]     = RGB color
    // Right half [0.5 + inset, 1.0 - inset] = Grayscale Alpha mask
    float halfSpan = 0.5 - 2.0 * uEdgeInset;
    rgbUv = vec2(uEdgeInset + safeUv.x * halfSpan, safeUv.y);
    alphaUv = vec2(0.5 + uEdgeInset + safeUv.x * halfSpan, safeUv.y);
  }

  vec4 rgbSample = texture2D(uMap, rgbUv);
  vec4 alphaSample = texture2D(uMap, alphaUv);

  // Use luminance of grayscale alpha mask for compression resilience
  float rawAlpha = dot(alphaSample.rgb, vec3(0.299, 0.587, 0.114));
  float alpha = smoothstep(uAlphaCutoff, uAlphaCutoff + max(uAlphaFeather, 0.001), rawAlpha) * uOpacity;

  if (alpha < 0.015) {
    discard;
  }

  // VideoTexture / CanvasTexture arrives in sRGB; convert to linear for Three.js output pipeline
  vec3 linearColor = srgbToLinearApprox(rgbSample.rgb) * uTint;

  gl_FragColor = vec4(linearColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Custom Three.js ShaderMaterial that consumes an RGB+Alpha vertically (or horizontally)
 * stacked H.264 MP4 VideoTexture (or procedural CanvasTexture fallback), 100% compatible
 * with iPad Safari hardware H.264 decoding.
 */
export class AlphaStackedVideoMaterial extends THREE.ShaderMaterial {
  private ownedVideo: HTMLVideoElement | null;
  private isDisposed = false;

  constructor(options: AlphaStackedVideoMaterialOptions) {
    const layoutMode = options.alphaLayout === 'left-right' ? 1.0 : 0.0;
    const tintColor = new THREE.Color(options.tint ?? '#FFFFFF');

    super({
      vertexShader: ALPHA_STACKED_VERTEX_SHADER,
      fragmentShader: ALPHA_STACKED_FRAGMENT_SHADER,
      uniforms: {
        uMap: { value: options.map },
        uLayoutMode: { value: layoutMode },
        uEdgeInset: { value: options.edgeInset ?? 0.003 },
        uOpacity: { value: options.opacity ?? 1.0 },
        uTint: { value: tintColor },
        uAlphaCutoff: { value: options.alphaCutoff ?? 0.04 },
        uAlphaFeather: { value: options.alphaFeather ?? 0.08 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ownedVideo = options.videoElement ?? null;
  }

  setTexture(texture: THREE.Texture | null, videoElement?: HTMLVideoElement | null): void {
    const mapUniform = this.uniforms.uMap;
    if (mapUniform) {
      mapUniform.value = texture;
    }
    if (videoElement !== undefined) {
      this.ownedVideo = videoElement;
    }
  }

  getTexture(): THREE.Texture | null {
    return (this.uniforms.uMap?.value as THREE.Texture | null) ?? null;
  }

  setOpacity(opacity: number): void {
    const opacityUniform = this.uniforms.uOpacity;
    if (opacityUniform) {
      opacityUniform.value = Math.max(0, Math.min(1, opacity));
    }
  }

  setAlphaLayout(layout: AlphaStackLayout): void {
    const layoutUniform = this.uniforms.uLayoutMode;
    if (layoutUniform) {
      layoutUniform.value = layout === 'left-right' ? 1.0 : 0.0;
    }
  }

  getIsDisposed(): boolean {
    return this.isDisposed;
  }

  /**
   * Disposes the ShaderMaterial, its bound texture (if present), and cleanly stops/detaches
   * any HTMLVideoElement to avoid GPU/decoder leaks on iPad Safari.
   */
  disposeWithResources(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    const tex = this.getTexture();
    if (tex) {
      tex.dispose();
      this.setTexture(null);
    }

    if (this.ownedVideo) {
      try {
        this.ownedVideo.pause();
        this.ownedVideo.removeAttribute('src');
        this.ownedVideo.load();
      } catch {
        // Ignore video teardown errors in non-browser/mock environments
      }
      this.ownedVideo = null;
    }

    super.dispose();
  }

  override dispose(): void {
    this.isDisposed = true;
    super.dispose();
  }
}

/**
 * Configures an HTMLVideoElement + THREE.VideoTexture for iPad Safari hardware H.264 playback.
 */
export function createStackedVideoTexture(
  src: string,
  loop = true,
): { video: HTMLVideoElement; texture: THREE.VideoTexture } | null {
  if (typeof document === 'undefined') return null;

  const video = document.createElement('video');
  video.src = src;
  video.crossOrigin = 'anonymous';
  video.loop = loop;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  video.preload = 'metadata';

  const texture = new THREE.VideoTexture(video);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace; // Shader handles sRGB-to-linear explicitly
  return { video, texture };
}
