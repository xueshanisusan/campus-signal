import { findListedEpisode, loadDefaultEpisode, loadListedEpisodes } from '../episode-loader.js';
import { buildPageText } from '../page-text.js';
import { renderPage, type ArchiveEntryView, type RenderInput } from '../render.js';
import { selectedEpisodeParam } from './query.js';
import { archiveLogOf, episodeNotFound, withArchiveLog, type RouteContext, type RouteLoadError, type RouteResult } from './route-types.js';

/** GET/HEAD /: the Web_Player page. Load failures serve the empty page with 200. */
export function root(ctx: RouteContext): RouteResult {
  const param = selectedEpisodeParam(ctx);
  if (param.kind === 'invalid') return episodeNotFound(ctx);

  const basePath = ctx.basePath ?? '';
  const listed = loadListedEpisodes(ctx.dataDir);
  let selectedId: string | undefined;
  let input: RenderInput;
  let loadError: RouteLoadError | undefined;

  if (param.kind === 'value') {
    const match = findListedEpisode(listed.episodes, param.value);
    if (match === undefined) return withArchiveLog(episodeNotFound(ctx), archiveLogOf(listed));
    selectedId = match.id;
    input = {
      kind: 'published',
      episode: match.episode,
      audioSrc:
        ctx.pathEpisodeId !== undefined
          ? `${basePath}/episodes/${match.id}/episode.mp3`
          : `${basePath}/episode.mp3?episode=${encodeURIComponent(match.id)}`,
    };
  } else {
    const loaded = loadDefaultEpisode(ctx.dataDir, listed.episodes);
    if (loaded.ok) {
      // The Default_Episode is the selected entry when a Listed_Episode shares its id.
      selectedId =
        loaded.value.fallbackId ?? listed.episodes.find((e) => e.id === loaded.value.episode.generatedFor)?.id;
      input = { kind: 'published', episode: loaded.value.episode, audioSrc: `${basePath}/episode.mp3` };
    } else {
      input = { kind: 'empty' };
      // Kind and field name only; the parse message is never reported.
      loadError =
        loaded.error.kind === 'invalid-field'
          ? { kind: loaded.error.kind, field: loaded.error.field }
          : { kind: loaded.error.kind };
    }
  }
  const archiveLog = archiveLogOf(listed);
  let listedViews: readonly ArchiveEntryView[] = [];

  if (input.kind === 'published') {
    const views: ArchiveEntryView[] = listed.episodes.map((e) => ({
      id: e.id,
      generatedFor: e.episode.generatedFor,
      storyTitles: e.episode.stories.map((s) => s.title),
      storyCount: e.storyCount,
      durationSeconds: e.durationSeconds,
      isSelected: e.id === selectedId,
    }));
    listedViews = views;
  }

  const text = buildPageText(ctx.config, basePath, listedViews);
  const html = renderPage(input, text);
  const result: RouteResult = {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(html, 'utf8')),
    },
    body: ctx.method === 'HEAD' ? null : html,
  };
  if (loadError) result.loadError = loadError;
  withArchiveLog(result, archiveLog);
  if (param.kind === 'value' && selectedId !== undefined) result.episodeId = selectedId;
  return result;
}
