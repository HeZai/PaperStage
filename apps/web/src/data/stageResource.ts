/** The normal web build uses HTTP paths. In the single-file edition, local
 * objects have URL mappings in both the page and the printing worker. */
export function resource(path: string) {
  const origin = globalThis as typeof globalThis & { __paperStageAssets?: Record<string, string> };
  if (origin.__paperStageAssets) return origin.__paperStageAssets[path] ?? path;
  // Vite already prefixes the worker entry. Book manifests use root-relative asset paths.
  const base = import.meta.env?.BASE_URL ?? '/';
  return path.startsWith('/') && !path.startsWith(base) ? base + path.slice(1) : path;
}
