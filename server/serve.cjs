'use strict';

// Optional static host for the browser build. It serves the same local-first
// client and adds liveness, readiness, metrics and structured request logs for
// a container or load balancer. It has no data access, no credentials and no
// server-side analysis.
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createLogger } = require('./logger.cjs');
const { createMetrics, METRICS_CONTENT_TYPE } = require('./metrics.cjs');

const DEFAULT_PORT = 8080;
const DEFAULT_HOST = '127.0.0.1';
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,64}$/;
const ENVIRONMENT = /^[A-Za-z0-9._-]{1,32}$/;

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

function readVersion() {
  try {
    const packageFile = path.join(__dirname, '..', 'package.json');
    return JSON.parse(fs.readFileSync(packageFile, 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** A short deployment label, or null when ASTERON_ENV is not safe to display. */
function parseEnvironment(value) {
  const text = String(value ?? 'local').trim();
  return ENVIRONMENT.test(text) ? text : null;
}

function requestIdFor(req) {
  const supplied = req.headers['x-request-id'];
  if (typeof supplied === 'string' && REQUEST_ID.test(supplied)) return supplied;
  return crypto.randomUUID();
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

function sendText(res, status, text, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(text);
}

function sendMetrics(res, text, head = false) {
  res.writeHead(200, {
    'Content-Type': METRICS_CONTENT_TYPE,
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(head ? undefined : text);
}

function handleRequest(req, res, context) {
  const method = req.method ?? 'GET';
  const head = method === 'HEAD';

  let url;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  context.setPath(url.pathname);

  if (method !== 'GET' && !head) {
    sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return;
  }

  if (url.pathname === '/healthz') {
    sendJson(res, 200, {
      status: 'ok',
      version: context.version,
      environment: context.environment,
      uptimeSeconds: Math.round((Date.now() - context.startedAt) / 1000),
    }, head);
    return;
  }

  if (url.pathname === '/readyz') {
    try {
      const stat = fs.statSync(context.indexFile);
      if (!stat.isFile()) throw new Error('index.html is not a file');
      sendJson(res, 200, { status: 'ready', version: context.version, environment: context.environment, indexBytes: stat.size }, head);
    } catch (error) {
      sendJson(res, 503, { status: 'not-ready', version: context.version, environment: context.environment, error: error.message }, head);
    }
    return;
  }

  if (url.pathname === '/metrics') {
    sendMetrics(res, context.metrics.render(), head);
    return;
  }

  const filePath = resolveStaticPath(context.root, url.pathname);
  if (!filePath) {
    sendText(res, 400, 'Bad request');
    return;
  }

  let target = filePath;
  try {
    if (fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  } catch {
    // A route without a file extension is a client-side page.
    if (!path.extname(url.pathname)) target = context.indexFile;
  }

  fs.readFile(target, (error, data) => {
    if (!error) {
      sendFile(res, target, data, head, target === context.indexFile);
      return;
    }
    if (!path.extname(url.pathname)) {
      fs.readFile(context.indexFile, (indexError, indexData) => {
        if (indexError) {
          sendText(res, 503, 'Not ready');
          return;
        }
        sendFile(res, context.indexFile, indexData, head, true);
      });
      return;
    }
    sendText(res, 404, 'Not found');
  });
}

function createServer(options = {}) {
  const root = path.resolve(options.root ?? path.join(__dirname, '..', 'dist'));
  const startedAt = options.startedAt ?? Date.now();
  const version = options.version ?? readVersion();
  const environment = options.environment ?? parseEnvironment(process.env.ASTERON_ENV) ?? 'local';
  const indexFile = path.join(root, 'index.html');
  const logger = typeof options.logger === 'function'
    ? options.logger
    : createLogger({ format: options.logFormat ?? process.env.LOG_FORMAT });
  const metrics = createMetrics({
    startedAt,
    version,
    environment,
    isReady: () => {
      try {
        return fs.statSync(indexFile).isFile();
      } catch {
        return false;
      }
    },
  });

  const server = http.createServer((req, res) => {
    const requestId = requestIdFor(req);
    res.setHeader('X-Request-Id', requestId);
    const start = process.hrtime.bigint();
    const method = req.method ?? 'GET';
    let requestPath = 'invalid';
    let finished = false;
    metrics.begin();

    const finish = () => {
      if (finished) return;
      finished = true;
      const durationSeconds = Number(process.hrtime.bigint() - start) / 1e9;
      const aborted = !res.writableEnded;
      const status = aborted ? 499 : (res.statusCode || 0);
      const contentLength = Number(res.getHeader('Content-Length')) || 0;
      const bytes = method === 'HEAD' ? 0 : contentLength;
      metrics.end({ method, status, durationSeconds, bytes });
      try {
        logger({
          level: aborted ? 'error' : status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
          event: 'request',
          requestId,
          method,
          path: requestPath,
          status,
          durationMs: Math.round(durationSeconds * 1000),
          bytes,
        });
      } catch {
        // A custom logger must not break the response.
      }
    };

    res.on('finish', finish);
    res.on('close', finish);

    handleRequest(req, res, {
      root,
      indexFile,
      startedAt,
      version,
      environment,
      metrics,
      setPath: (value) => {
        requestPath = value;
      },
    });
  });

  server.on('clientError', (error, socket) => {
    const requestId = crypto.randomUUID();
    try {
      logger({
        level: 'warn',
        event: 'client_error',
        requestId,
        error: error && error.code ? String(error.code) : 'invalid request',
      });
    } catch {
      // Ignore logger failures.
    }
    if (socket.writable) {
      socket.end(`HTTP/1.1 400 Bad Request\r\nX-Request-Id: ${requestId}\r\nConnection: close\r\n\r\n`);
    }
  });
  server.on('close', () => metrics.close());

  server.metrics = metrics;
  server.logger = logger;
  server.version = version;
  server.environment = environment;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const host = process.env.HOST ?? DEFAULT_HOST;
  const root = process.env.ASTERON_DIST ? path.resolve(process.env.ASTERON_DIST) : path.join(__dirname, '..', 'dist');
  const logger = createLogger({ format: process.env.LOG_FORMAT });
  const environment = parseEnvironment(process.env.ASTERON_ENV);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    logger({ level: 'error', event: 'config_error', message: `invalid PORT: ${process.env.PORT ?? ''}` });
    process.exit(1);
  }
  if (!environment) {
    logger({ level: 'error', event: 'config_error', message: `invalid ASTERON_ENV: ${process.env.ASTERON_ENV ?? ''}` });
    process.exit(1);
  }

  const version = readVersion();
  const server = createServer({ root, version, logger, environment });
  server.on('error', (error) => {
    logger({ level: 'error', event: 'server_error', message: error.message });
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    logger({
      level: 'info',
      event: 'start',
      message: 'Asteron deployment host started',
      version,
      environment,
      host,
      port,
      root,
    });
  });

  const stop = (signal) => {
    logger({ level: 'info', event: 'stop', message: 'Stopping deployment host', signal });
    server.close(() => process.exit(0));
    setTimeout(() => {
      server.closeAllConnections?.();
      process.exit(1);
    }, 10_000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

module.exports = {
  createServer,
  resolveStaticPath,
  contentType,
  parseEnvironment,
  requestIdFor,
  createLogger,
  DEFAULT_PORT,
  DEFAULT_HOST,
  METRICS_CONTENT_TYPE,
};
