import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WEB_CONFIG } from '../config/index.js';
import { createLogger } from '../lib/log.js';
import { createRequestHandler } from './handler.js';

describe('base path mounting', () => {
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    const logger = { ...createLogger(), info: () => {} };
    server = createServer(
      createRequestHandler({ dataDir: 'no-such-dir', config: WEB_CONFIG, logger, basePath: '/mount' }),
    );
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.close();
  });

  it('serves routes under the prefix, with or without a trailing slash', async () => {
    for (const path of ['/mount', '/mount/', '/mount/healthz', '/mount/signal.css']) {
      expect((await fetch(origin + path)).status).toBe(200);
    }
  });

  it('returns 404 outside the prefix', async () => {
    for (const path of ['/', '/healthz', '/mountx/healthz']) {
      expect((await fetch(origin + path)).status).toBe(404);
    }
  });

  it('emits prefixed asset URLs', async () => {
    const html = await (await fetch(`${origin}/mount`)).text();
    expect(html).toContain('href="/mount/signal.css"');
  });
});
