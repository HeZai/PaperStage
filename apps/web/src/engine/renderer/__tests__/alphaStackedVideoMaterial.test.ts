import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AlphaStackedVideoMaterial } from '../AlphaStackedVideoMaterial.ts';

describe('AlphaStackedVideoMaterial', () => {
  it('initializes uniforms and shaders for top-bottom stacked RGB+Alpha layout', () => {
    const tex = new THREE.DataTexture(new Uint8Array(16), 2, 2);
    const mat = new AlphaStackedVideoMaterial({
      map: tex,
      alphaLayout: 'top-bottom',
      edgeInset: 0.004,
      opacity: 0.9,
    });

    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.uniforms.uMap?.value).toBe(tex);
    expect(mat.uniforms.uLayoutMode?.value).toBe(0.0);
    expect(mat.uniforms.uEdgeInset?.value).toBeCloseTo(0.004, 5);
    expect(mat.uniforms.uOpacity?.value).toBeCloseTo(0.9, 5);
    expect(mat.fragmentShader).toContain('uEdgeInset');
    expect(mat.fragmentShader).toContain('#include <colorspace_fragment>');

    mat.setAlphaLayout('left-right');
    expect(mat.uniforms.uLayoutMode?.value).toBe(1.0);

    mat.setOpacity(1.5);
    expect(mat.uniforms.uOpacity?.value).toBe(1.0);

    mat.disposeWithResources();
    expect(mat.getIsDisposed()).toBe(true);
  });

  it('disposes bound texture and pauses/detaches owned video element cleanly', () => {
    const tex = new THREE.DataTexture(new Uint8Array(16), 2, 2);
    const texDisposeSpy = vi.spyOn(tex, 'dispose');

    const mockVideo = {
      pause: vi.fn(),
      removeAttribute: vi.fn(),
      load: vi.fn(),
    } as unknown as HTMLVideoElement;

    const mat = new AlphaStackedVideoMaterial({
      map: tex,
      videoElement: mockVideo,
    });

    mat.disposeWithResources();

    expect(texDisposeSpy).toHaveBeenCalledTimes(1);
    expect(mockVideo.pause).toHaveBeenCalledTimes(1);
    expect(mockVideo.removeAttribute).toHaveBeenCalledWith('src');
    expect(mat.getTexture()).toBeNull();
    expect(mat.getIsDisposed()).toBe(true);

    // Idempotent second call should not double-dispose
    mat.disposeWithResources();
    expect(texDisposeSpy).toHaveBeenCalledTimes(1);
  });
});
