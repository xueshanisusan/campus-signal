import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { WebConfig } from '../config/index.js';
import type { Logger } from '../lib/log.js';
import { asset } from './routes/assets.js';
import { episodeJson } from './routes/episode-json.js';
import { episodeMp3 } from './routes/episode-mp3.js';
import { healthz } from './routes/healthz.js';
import { methodNotAllowed } from './routes/method-not-allowed.js';
import { notFound } from './routes/not-found.js';
import { root } from './routes/root.js';
import { jsonResult, type RouteContext, type RouteResult } from './routes/route-types.js';

export type HandlerOptions = {
  dataDir: string;
  config: WebConfig;
  logger: Logger;
  /** URL path prefix the service is mounted under, e.g. '/app'. '' or unset means the site root. */
  basePath?: string;
  /** Clock for request duration, in milliseconds. Defaults to Date.now. */
  now?: () => number;
};

type RouteFn = (ctx: RouteContext) => RouteResult | Promise<RouteResult>;

/** Fixed route table. The request URL is only ever compared to these keys, never used as a file path. */
const ROUTES: ReadonlyMap<string, RouteFn> = new Map<string, RouteFn>([
  ['/', root],
  ['/episode.json', episodeJson],
  ['/episode.mp3', episodeMp3],
  ['/healthz', healthz],
  ['/signal.css', asset('/signal.css')],
  ['/player.js', asset('/player.js')],
]);

/** `/episodes/<YYYY-MM-DD>/` with an optional `episode.json` or `episode.mp3` leaf. */
const EPISODE_PATH = /^\/episodes\/(\d{4}-\d{2}-\d{2})\/(episode\.json|episode\.mp3)?$/;

function matchEpisodePath(pathname: string | null): { id: string; route: RouteFn } | null {
  if (pathname === null) return null;
  const m = EPISODE_PATH.exec(pathname);
  if (m === null || m[1] === undefined) return null;
  const leaf = m[2];
  const route = leaf === 'episode.json' ? episodeJson : leaf === 'episode.mp3' ? episodeMp3 : root;
  return { id: m[1], route };
}

function parseUrl(url: string | undefined): URL | null {
  try {
    return new URL(url ?? '/', 'http://x');
  } catch {
    return null;
  }
}

/** The path below the mount prefix, or null when the request is outside it. */
function stripBasePath(pathname: string, basePath: string): string | null {
  if (basePath === '') return pathname;
  if (pathname === basePath) return '/';
  return pathname.startsWith(`${basePath}/`) ? pathname.slice(basePath.length) : null;
}

function bodyLength(body: Buffer | string): number {
  return typeof body === 'string' ? Buffer.byteLength(body, 'utf8') : body.length;
}

export function createRequestHandler(
  options: HandlerOptions,
): (req: IncomingMessage, res: ServerResponse) => void {
  const now = options.now ?? Date.now;
  const { logger } = options;
  const basePath = options.basePath ?? '';

  return (req, res) => {
    const requestId = randomUUID();
    const startedAt = now();
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = parseUrl(req.url);
    const pathname = parsedUrl === null ? null : stripBasePath(parsedUrl.pathname, basePath);
    const episodePath = matchEpisodePath(pathname);
    const routeFn = episodePath?.route ?? (pathname === null ? undefined : ROUTES.get(pathname));
    const route = episodePath !== null ? '/episodes' : routeFn !== undefined && pathname !== null ? pathname : 'other';

    let bytesSent = 0;
    let status = 0;
    let rangeFields: { rangeStart?: number; rangeEnd?: number } = {};
    let logged = false;
    let episodeId: string | undefined;

    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    const writeLog = (): void => {
      if (logged) return;
      logged = true;
      logger.info('request', {
        route,
        method,
        status: status || res.statusCode,
        durationMs: now() - startedAt,
        bytesSent,
        requestId,
        ...rangeFields,
        ...(episodeId !== undefined ? { episodeId } : {}),
      });
    };
    res.on('finish', writeLog);
    // Client went away before finish: still record the request once.
    res.on('close', writeLog);

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const run = async (): Promise<RouteResult> => {
      const ctx: RouteContext = {
        method,
        headers: req.headers,
        dataDir: options.dataDir,
        config: options.config,
        basePath,
        url: parsedUrl ?? new URL('http://x/'),
        signal: abort.signal,
        ...(episodePath !== null ? { pathEpisodeId: episodePath.id } : {}),
      };
      if (routeFn === undefined) return notFound(ctx);
      if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed();
      return routeFn(ctx);
    };

    void (async () => {
      let result: RouteResult;
      try {
        result = await run();
      } catch (err) {
        logger.info('request-error', {
          route,
          requestId,
          errorName: err instanceof Error ? err.name : 'unknown',
          errorMessage: err instanceof Error ? err.message : 'non-error thrown',
        });
        result = jsonResult(500, { error: 'internal-error' }, {}, method === 'HEAD');
      }

      if (result.loadError) {
        const { kind, field } = result.loadError;
        logger.info('episode-load-error', {
          route,
          requestId,
          kind,
          ...(field !== undefined ? { field } : {}),
        });
      }
      if (result.archiveLog) {
        for (const s of result.archiveLog.skipped) {
          logger.info('archive-entry-skipped', { route, requestId, episodeId: s.id, kind: s.kind });
        }
        if (result.archiveLog.indexError) {
          const { kind, field } = result.archiveLog.indexError;
          logger.info('archive-index-error', {
            route,
            requestId,
            kind,
            ...(field !== undefined ? { field } : {}),
          });
        }
      }
      rangeFields = {
        ...(result.rangeStart !== undefined ? { rangeStart: result.rangeStart } : {}),
        ...(result.rangeEnd !== undefined ? { rangeEnd: result.rangeEnd } : {}),
      };

      episodeId = result.episodeId;

      status = result.status;
      try {
        res.writeHead(result.status, result.headers);
        const body = result.body;
        if (body === null) {
          res.end();
        } else if (body instanceof Readable) {
          const counter = new Transform({
            transform(chunk: Buffer, _enc, cb) {
              bytesSent += chunk.length;
              cb(null, chunk);
            },
          });
          try {
            await pipeline(body, counter, res);
          } catch {
            // Client abort or stream failure: pipeline already destroyed both ends.
            if (!res.writableEnded) res.destroy();
          }
        } else {
          bytesSent += bodyLength(body);
          res.end(body);
        }
      } catch (err) {
        logger.info('response-error', {
          route,
          requestId,
          errorName: err instanceof Error ? err.name : 'unknown',
        });
        res.destroy();
      }
    })();
  };
}
