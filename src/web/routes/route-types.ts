import type { IncomingHttpHeaders } from 'node:http';
import type { Readable } from 'node:stream';
import type { WebConfig } from '../../config/index.js';

/** Episode load problem reported to the handler for logging (kind and field name only, never the message). */
export type RouteLoadError = { kind: string; field?: string };

export type RouteResult = {
  status: number;
  headers: Record<string, string>;
  /** null for HEAD, 304 and 416. */
  body: Buffer | string | Readable | null;
  /** First byte served for a 206 (inclusive), for logging. */
  rangeStart?: number;
  /** Last byte served for a 206 (inclusive), for logging. */
  rangeEnd?: number;
  /** Set when the episode loader failed, for logging. */
  loadError?: RouteLoadError;
  /** Set only when the `episode` query value matched a Listed_Episode, for logging. */
  episodeId?: string;
  /** Archive problems seen while listing, for logging only. Never changes the response. */
  archiveLog?: ArchiveLog;
};

export type ArchiveLog = {
  skipped: { id: string; kind: string }[];
  indexError?: RouteLoadError;
};

/** Returns an ArchiveLog only when there is something to report. */
export function archiveLogOf(listed: {
  skipped: { id: string; kind: string }[];
  indexError?: RouteLoadError;
}): ArchiveLog | undefined {
  if (listed.skipped.length === 0 && listed.indexError === undefined) return undefined;
  return {
    skipped: listed.skipped,
    ...(listed.indexError !== undefined ? { indexError: listed.indexError } : {}),
  };
}

/** Attach an ArchiveLog to a result when present. */
export function withArchiveLog(result: RouteResult, log: ArchiveLog | undefined): RouteResult {
  if (log !== undefined) result.archiveLog = log;
  return result;
}

export type RouteContext = {
  /** Upper-case HTTP method, e.g. GET or HEAD. */
  method: string;
  headers: IncomingHttpHeaders;
  dataDir: string;
  config: WebConfig;
  /** Mount prefix to put in front of emitted URLs; '' or unset means the site root. */
  basePath?: string;
  /** Request URL, parsed once in the handler. Routes read `searchParams` only. */
  url: URL;
  /** Set when the client aborts; routes streaming a body should stop. */
  signal?: AbortSignal;
  /** Id captured from a `/episodes/<id>/...` path. Matches `YYYY-MM-DD` only; still compared to the index by string equality. */
  pathEpisodeId?: string;
};

/** 404 for an `episode` value that is invalid, unmatched or not approved. */
export function episodeNotFound(ctx: RouteContext): RouteResult {
  return jsonResult(404, { error: 'episode-not-found' }, {}, ctx.method === 'HEAD');
}

/** Build a JSON response with Content-Type and Content-Length set. */
export function jsonResult(
  status: number,
  value: unknown,
  extraHeaders: Record<string, string> = {},
  omitBody = false,
): RouteResult {
  const text = JSON.stringify(value);
  return {
    status,
    headers: {
      ...extraHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(text, 'utf8')),
    },
    body: omitBody ? null : text,
  };
}
