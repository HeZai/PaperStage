// PaperStage 生产静态资源与 PWA / 3D 机关书托管服务器（零第三方依赖，适配 Cloud Run）
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, 'apps/web/dist');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

// 按文件扩展名映射标准 Content-Type，确保 PWA 清单、Service Worker、字体、WebP 与音频正常解析
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

// 根据路径策略返回 Cache-Control：入口/清单/JSON/SW 允许重新验证，带指纹静态资源长缓存
function cacheHeaderFor(urlPath) {
  if (
    urlPath === '/sw.js' ||
    urlPath === '/manifest.webmanifest' ||
    urlPath.endsWith('.html') ||
    urlPath.endsWith('.json')
  ) {
    return 'no-cache';
  }
  if (urlPath.startsWith('/assets/') || urlPath.startsWith('/stage/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=86400';
}

// 安全解析目标静态文件路径，防止目录穿越
function resolveStaticFile(pathname) {
  let relPath = pathname;
  if (relPath === '/' || relPath === '') {
    relPath = '/index.html';
  } else if (relPath.endsWith('/')) {
    relPath = `${relPath}index.html`;
  }

  const candidate = path.resolve(DIST_DIR, `.${relPath}`);
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return null;
  }
  return candidate;
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', 'http://localhost');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(parsedUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  // 规范化 /stage 到 /stage/，保留 ?book=<slug> 查询参数以确保相对资源路径正确
  if (pathname === '/stage') {
    const location = `/stage/${parsedUrl.search}`;
    res.writeHead(308, { Location: location });
    res.end();
    return;
  }

  // 轻量健康检查路由
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(method === 'HEAD' ? undefined : '{"status":"ok"}');
    return;
  }

  const filePath = resolveStaticFile(pathname);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': cacheHeaderFor(pathname),
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
    };

    // 支持 HTTP Range 分片读取，确保浏览器音轨跳转与流式解码顺畅
    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = startStr ? Number.parseInt(startStr, 10) : 0;
      const end = endStr ? Number.parseInt(endStr, 10) : stat.size - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      const clampedEnd = Math.min(end, stat.size - 1);
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${clampedEnd}/${stat.size}`,
        'Content-Length': clampedEnd - start + 1,
      });
      if (method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath, { start, end: clampedEnd });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }

    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`PaperStage server listening at http://localhost:${PORT}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
