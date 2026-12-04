import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Result } from '../../types.js';
import { etagOfBytes, matchesIfNoneMatch } from './etag.js';
import { jsonResult, type RouteContext, type RouteResult } from './route-types.js';

/** The fixed set of served assets. Request URLs never select a file; only these literals do. */
export type AssetRoute = '/signal.css' | '/player.js';

const ASSET_FILES: Readonly<Record<AssetRoute, { file: string; contentType: string }>> = {
  '/signal.css': { file: 'signal.css', contentType: 'text/css; charset=utf-8' },
  '/player.js': { file: 'player.js', contentType: 'text/javascript; charset=utf-8' },
};

export type AssetLoadError = { kind: 'unreadable' };

/** Single loader for asset bytes. Missing or unreadable files return an error, never throw. */
export async function loadAsset(
  assetDir: string,
  file: string,
): Promise<Result<Buffer, AssetLoadError>> {
  try {
    return { ok: true, value: await readFile(join(assetDir, file)) };
  } catch {
    return { ok: false, error: { kind: 'unreadable' } };
  }
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Build the GET/HEAD handler for one fixed asset route. */
export function asset(route: AssetRoute): (ctx: RouteContext) => Promise<RouteResult> {
  const { file, contentType } = ASSET_FILES[route];
  return async (ctx) => {
    const isHead = ctx.method === 'HEAD';
    const loaded = await loadAsset(ctx.config.assetDir, file);
    if (!loaded.ok) {
      return jsonResult(500, { error: 'asset-unreadable' }, {}, isHead);
    }
    const bytes = loaded.value;
    const etag = etagOfBytes(bytes);
    const headers: Record<string, string> = {
      ETag: etag,
      'Cache-Control': `max-age=${ctx.config.assetCacheMaxAgeSeconds}`,
    };
    if (matchesIfNoneMatch(headerValue(ctx.headers['if-none-match']), etag)) {
      return { status: 304, headers, body: null };
    }
    headers['Content-Type'] = contentType;
    headers['Content-Length'] = String(bytes.length);
    return { status: 200, headers, body: isHead ? null : bytes };
  };
}
