import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EPISODE_JSON_FILE } from '../../publish/publish.js';
import { ARCHIVE_DIR } from '../../publish/archive-index.js';
import { findListedEpisode, loadDefaultEpisode, loadListedEpisodes } from '../episode-loader.js';
import { etagOfBytes, matchesIfNoneMatch } from './etag.js';
import { selectedEpisodeParam } from './query.js';
import { archiveLogOf, episodeNotFound, jsonResult, withArchiveLog, type ArchiveLog, type RouteContext, type RouteResult } from './route-types.js';

function noEpisode(ctx: RouteContext, loadError?: RouteResult['loadError']): RouteResult {
  const result = jsonResult(404, { error: 'no-episode' }, {}, ctx.method === 'HEAD');
  if (loadError !== undefined) result.loadError = loadError;
  return result;
}

/** Serves the published episode.json bytes exactly as stored on disk. */
export function episodeJson(ctx: RouteContext): RouteResult {
  const param = selectedEpisodeParam(ctx);
  if (param.kind === 'invalid') return episodeNotFound(ctx);

  let jsonPath = join(ctx.dataDir, EPISODE_JSON_FILE);
  let matchedId: string | undefined;
  let archiveLog: ArchiveLog | undefined;
  if (param.kind === 'absent') {
    const loaded = loadDefaultEpisode(ctx.dataDir, loadListedEpisodes(ctx.dataDir).episodes);
    if (!loaded.ok) {
      const error = loaded.error;
      return noEpisode(
        ctx,
        error.kind === 'invalid-field' ? { kind: error.kind, field: error.field } : { kind: error.kind },
      );
    }
    jsonPath = loaded.value.jsonPath;
  } else if (param.kind === 'value') {
    const listed = loadListedEpisodes(ctx.dataDir);
    archiveLog = archiveLogOf(listed);
    const match = findListedEpisode(listed.episodes, param.value);
    if (match === undefined) return withArchiveLog(episodeNotFound(ctx), archiveLog);
    matchedId = match.id; // path comes from the index id, never from the request
    jsonPath = join(ctx.dataDir, ARCHIVE_DIR, match.id, EPISODE_JSON_FILE);
  }
  const result = serve(ctx, jsonPath);
  if (matchedId !== undefined) result.episodeId = matchedId;
  return withArchiveLog(result, archiveLog);
}

function serve(ctx: RouteContext, jsonPath: string): RouteResult {
  let bytes: Buffer;
  try {
    bytes = readFileSync(jsonPath);
  } catch {
    return noEpisode(ctx, { kind: 'no-episode' });
  }

  const etag = etagOfBytes(bytes);
  const headers: Record<string, string> = {
    'Cache-Control': `max-age=${ctx.config.jsonCacheMaxAgeSeconds}`,
    ETag: etag,
  };

  if (matchesIfNoneMatch(ctx.headers['if-none-match'], etag)) {
    return { status: 304, headers, body: null };
  }

  headers['Content-Type'] = 'application/json; charset=utf-8';
  headers['Content-Length'] = String(bytes.length);
  return { status: 200, headers, body: ctx.method === 'HEAD' ? null : bytes };
}
