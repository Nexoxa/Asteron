'use strict';

// Optional static host for the browser build. It serves the same local-first
// client and adds liveness and readiness endpoints for a container or load
// balancer. It has no data access, no credentials and no server-side analysis.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const DEFAULT_PORT = 8080;
const DEFAULT_HOST = '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function contentType(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/** Resolve a URL path inside the dist root, or return null for a traversal. */
function resolveStaticPath(root, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(requestPath).split('?')[0]);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0')) return null;
  const relative = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  const rootPath = path.resolve(root);
  const resolved = path.resolve(rootPath, relative);
  if (resolved !== rootPath && !resolved.startsWith(rootPath + path.sep)) return null;
  return resolved;
}

function sendJson(res, status, body, head = false) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(head ? undefined : text);
}

function sendFile(res, filePath, data, head = false, noCache = false) {
  res.writeHead(200, {
    'Content-Type': contentType(filePath),
    'Content-Length': data.length,
    'Cache-Control': noCache ? 'no-cache' : 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(head ? undefined : data);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

function createServer(options = {}) {
  const root = path.resolve(options.root ?? path.join(__dirname, '..', 'dist'));
  const startedAt = options.startedAt ?? Date.now();
  const indexFile = path.join(root, 'index.html');

  return http.createServer((req, res) => {
    const method = req.method ?? 'GET';
    const head = method === 'HEAD';
    if (method !== 'GET' && !head) {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }

    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      sendText(res, 400, 'Bad request');
      return;
    }

    if (url.pathname === '/healthz') {
      sendJson(res, 200, { status: 'ok', uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) }, head);
      return;
    }

    if (url.pathname === '/readyz') {
      try {
        const stat = fs.statSync(indexFile);
        if (!stat.isFile()) throw new Error('index.html is not a file');
        sendJson(res, 200, { status: 'ready', indexBytes: stat.size }, head);
      } catch (error) {
        sendJson(res, 503, { status: 'not-ready', error: error.message }, head);
      }
      return;
    }

    const filePath = resolveStaticPath(root, url.pathname);
    if (!filePath) {
      sendText(res, 400, 'Bad request');
      return;
    }

    let target = filePath;
    try {
      if (fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    } catch {
      // A route without a file extension is a client-side page.
      if (!path.extname(url.pathname)) target = indexFile;
    }

    fs.readFile(target, (error, data) => {
      if (!error) {
        sendFile(res, target, data, head, target === indexFile);
        return;
      }
      if (!path.extname(url.pathname)) {
        fs.readFile(indexFile, (indexError, indexData) => {
          if (indexError) {
            sendText(res, 503, 'Not ready');
            return;
          }
          sendFile(res, indexFile, indexData, head, true);
        });
        return;
      }
      sendText(res, 404, 'Not found');
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const host = process.env.HOST ?? DEFAULT_HOST;
  const root = process.env.ASTERON_DIST ? path.resolve(process.env.ASTERON_DIST) : path.join(__dirname, '..', 'dist');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`[serve] invalid PORT: ${process.env.PORT}`);
    process.exit(1);
  }
  const server = createServer({ root });
  server.listen(port, host, () => {
    console.log(`[serve] listening on http://${host}:${port}`);
    console.log(`[serve] dist=${root}`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

module.exports = { createServer, resolveStaticPath, contentType, DEFAULT_PORT, DEFAULT_HOST };
