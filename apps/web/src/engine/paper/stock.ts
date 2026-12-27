import { BufferGeometry, Mesh, Texture, type Object3D } from 'three/src/Three.Core.js';

/** The resident artwork budget includes both sides of each cut, its index
 * buffer and the entire mip chain. Count a shared mesh or texture only once.
 * Driver allocations and the device framebuffer are outside this estimate. */
export class PaperStock {
  readonly textures: Texture[] = [];
  bytes = 0;

  static measure(root: Object3D, ground?: Texture) {
    const stock = new PaperStock();
    const seen = new Set<BufferGeometry | Texture>();
    const count = (tex: Texture | null) => {
      if (!tex?.image || seen.has(tex)) return;
      seen.add(tex);
      stock.textures.push(tex);
      let w = tex.image.width,
        h = tex.image.height;
      for (;;) {
        stock.bytes += w * h * 4;
        if (!tex.generateMipmaps || (w === 1 && h === 1)) return;
        w = Math.max(1, w >> 1);
        h = Math.max(1, h >> 1);
      }
    };
    if (ground) count(ground);
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const g: BufferGeometry = obj.geometry;
      if (!seen.has(g)) {
        seen.add(g);
        stock.bytes += g.index?.array.byteLength ?? 0;
        for (const a of Object.values(g.attributes)) stock.bytes += a.array.byteLength;
      }
      count(obj.material.map);
    });
    return stock;
  }
}
