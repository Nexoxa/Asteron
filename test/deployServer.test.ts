import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createServer, resolveStaticPath, contentType, parseEnvironment } = require('../server/serve.cjs') as {
  createServer: (options?: { root?: string; startedAt?: number; environment?: string; logger?: (entry: Record<string, unknown>) => void }) => import('node:http').Server;
  resolveStaticPath: (root: string, requestPath: string) => string | null;
  contentType: (filePath: string) => string;
  parseEnvironment: (value?: string) => string | null;
};

let root = '';
let server: import('node:http').Server;
let base = '';

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'asteron-deploy-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(root, 'assets', 'app.js'), 'console.log("asteron");');
  writeFileSync(join(root, 'data.json'), '{"ok":true}');
  server = createServer({ root, startedAt: Date.now() - 5_000, environment: 'test', logger: () => {} });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no test port');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(root, { recursive: true, force: true });
});

describe('deployment server', () => {
  it('reports liveness and readiness', async () => {
    const health = await fetch(`${base}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok', environment: 'test' });
    const ready = await fetch(`${base}/readyz`);
    expect(ready.status).toBe(200);
    expect(await ready.json()).toMatchObject({ status: 'ready', environment: 'test' });
    const metrics = await fetch(`${base}/metrics`);
    expect(await metrics.text()).toContain('environment="test"');
  });

  it('validates the deployment environment label', () => {
    expect(parseEnvironment(undefined)).toBe('local');
    expect(parseEnvironment('staging')).toBe('staging');
    expect(parseEnvironment('eu-west.1')).toBe('eu-west.1');
    expect(parseEnvironment('')).toBeNull();
    expect(parseEnvironment('two words')).toBeNull();
    expect(parseEnvironment('x'.repeat(33))).toBeNull();
  });

  it('serves the index, assets and JSON with the right types', async () => {
    const index = await fetch(`${base}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toContain('text/html');
    expect(await index.text()).toContain('id="root"');

    const asset = await fetch(`${base}/assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('text/javascript');
    expect(asset.headers.get('cache-control')).toContain('immutable');

    const data = await fetch(`${base}/data.json`);
    expect(data.status).toBe(200);
    expect(await data.json()).toEqual({ ok: true });
  });

  it('falls back to the app for client routes but not for missing assets', async () => {
    const route = await fetch(`${base}/dashboard/sales`);
    expect(route.status).toBe(200);
    expect(await route.text()).toContain('id="root"');
    const missing = await fetch(`${base}/assets/missing.js`);
    expect(missing.status).toBe(404);
  });

  it('rejects traversal, bad methods and malformed paths', async () => {
    // The URL parser removes dot segments before the handler sees them.
    const traversal = await fetch(`${base}/%2e%2e/secret.txt`);
    expect(traversal.status).toBe(404);
    const malformed = await fetch(`${base}/%E0%A4%A`);
    expect(malformed.status).toBe(400);
    const post = await fetch(`${base}/healthz`, { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
    expect(resolveStaticPath(root, '/../secret')).toBeNull();
    expect(resolveStaticPath(root, '/assets/app.js')).toBe(join(root, 'assets', 'app.js'));
  });

  it('answers HEAD without a body', async () => {
    const head = await fetch(`${base}/healthz`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
  });

  it('reports not ready when the bundle is missing', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'asteron-empty-'));
    const emptyServer = createServer({ root: empty, logger: () => {} });
    await new Promise<void>((resolve) => emptyServer.listen(0, '127.0.0.1', resolve));
    const address = emptyServer.address();
    if (!address || typeof address === 'string') throw new Error('no test port');
    const ready = await fetch(`http://127.0.0.1:${address.port}/readyz`);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toMatchObject({ status: 'not-ready' });
    const index = await fetch(`http://127.0.0.1:${address.port}/`);
    expect(index.status).toBe(503);
    await new Promise<void>((resolve) => emptyServer.close(() => resolve()));
    rmSync(empty, { recursive: true, force: true });
  });

  it('maps common file extensions', () => {
    expect(contentType('index.html')).toContain('text/html');
    expect(contentType('app.js')).toContain('text/javascript');
    expect(contentType('world.json')).toContain('application/json');
    expect(contentType('unknown.bin')).toBe('application/octet-stream');
  });
});
