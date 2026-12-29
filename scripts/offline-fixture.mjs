import assert from 'node:assert/strict';

export const offlineUrl = 'https://books.invalid/index.html';

export function offlineFiles(offlineBytes) {
  const bundled = new Map();
  // Match the actual shipped bytes to the source before the network-disabled run.
  const tag = Buffer.from('<script type="application/octet-stream" id="resource:');
  let start = 0;
  while ((start = offlineBytes.indexOf(tag, start)) !== -1) {
    start += tag.length;
    const end = offlineBytes.indexOf('">', start);
    const next = offlineBytes.indexOf('</script>', end + 2);
    assert.ok(end > start && next > end);
    const path = offlineBytes.toString('utf8', start, end);
    assert.ok(!bundled.has(path), 'Duplicate bundled resource ' + path);
    bundled.set(path, offlineBytes.subarray(end + 2, next));
    start = next + 9;
  }
  return (path) => {
    const resource = bundled.get(path);
    assert.ok(resource, 'Missing offline resource ' + path);
    return path.endsWith('.json') ? resource : Buffer.from(resource.toString('ascii'), 'base64');
  };
}

export async function offlineRoute(context, base, errors) {
  // Reserve a stable origin for local storage. No page content or other resource
  // is fetched by this browser. Each navigation starts with an empty document.
  await context.route('**/*', (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && request.url().split('#')[0] === base) {
      return route.fulfill({ body: '<!doctype html>', contentType: 'text/html; charset=utf-8' });
    }
    errors.push('Offline dependency ' + request.url().slice(0, 100));
    return route.abort();
  });
}

export async function loadDocument(page, base, offlineBytes, reload = false) {
  const options = { waitUntil: 'domcontentloaded', timeout: 120_000 };
  if (reload) await page.reload(options);
  else await page.goto(base, options);
  if (!offlineBytes) return;
  // The standalone file is too large for a single Chromium protocol message.
  // Stream the unchanged UTF-8 document to the HTML parser in smaller pieces.
  await page.evaluate(() => { document.open() });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const step = 2 ** 21;
  for (let i = 0; i < offlineBytes.length; i += step) {
    const text = decoder.decode(offlineBytes.subarray(i, i + step), { stream: true });
    await page.evaluate((part) => { document.write(part) }, text);
  }
  await page.evaluate((tail) => { document.write(tail); document.close() }, decoder.decode());
}
