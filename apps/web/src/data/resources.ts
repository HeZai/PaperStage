/** The standalone build stores public assets in inert script elements.
 * Keep manifests and audio offsets identical to the server version. */
const embedded = import.meta.env.MODE === 'offline';
const pictures = new Map<string, string>();

function bundled(path: string) {
  const node = document.getElementById('resource:' + path);
  if (!node?.textContent) throw new Error('Missing bundled file: ' + path);
  return node.textContent;
}

function bytes(path: string) {
  const value = atob(bundled(path));
  const data = new Uint8Array(value.length);
  for (let i = 0; i < data.length; i++) data[i] = value.charCodeAt(i);
  return data;
}

export function picture(path: string) {
  if (!embedded) return path;
  let src = pictures.get(path);
  if (!src) {
    src = URL.createObjectURL(new Blob([bytes(path)], { type: 'image/webp' }));
    pictures.set(path, src);
  }
  return src;
}

export const fetchResource: typeof fetch = async (input, init) => {
  if (!embedded) return globalThis.fetch(input, init);
  if (typeof input !== 'string' || !input.startsWith('/books/')) throw Error('Unknown book resource');
  if (init?.signal?.aborted) throw init.signal.reason ?? new DOMException('Aborted', 'AbortError');
  const json = input.endsWith('.json');
  const mime = json ? 'application/json' : input.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
  return new Response(json ? bundled(input) : bytes(input), { headers: { 'Content-Type': mime } });
};
