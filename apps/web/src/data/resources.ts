/** The normal web build uses HTTP paths. In the single-file edition, local
 * objects have URL mappings in both the page and the printing worker. */
export function resource(path: string) {
  const origin = globalThis as typeof globalThis & { __paperStageAssets?: Record<string, string> };
  return origin.__paperStageAssets?.[path] ?? path;
}
