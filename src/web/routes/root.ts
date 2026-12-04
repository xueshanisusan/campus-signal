import { formatTransmissionLogNote } from '../../config/index.js';
import { findListedEpisode, loadEpisode, loadListedEpisodes } from '../episode-loader.js';
import { renderPage, type ArchiveEntryView, type PageText, type RenderInput } from '../render.js';
import { singleQueryValue } from './query.js';
import { archiveLogOf, episodeNotFound, withArchiveLog, type RouteContext, type RouteLoadError, type RouteResult } from './route-types.js';

/** GET/HEAD /: the Web_Player page. Load failures serve the empty page with 200. */
export function root(ctx: RouteContext): RouteResult {
  const param = singleQueryValue(ctx.url, 'episode');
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
      audioSrc: `${basePath}/episode.mp3?episode=${encodeURIComponent(match.id)}`,
    };
  } else {
    const loaded = loadEpisode(ctx.dataDir);
    if (loaded.ok) {
      // The Default_Episode is the selected entry when a Listed_Episode shares its id.
      selectedId = listed.episodes.find((e) => e.id === loaded.value.episode.generatedFor)?.id;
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

  const text: PageText = {
    basePath,
    brand: ctx.config.brand,
    pageTitle: ctx.config.brand.title,
    emptyStateMessage: ctx.config.emptyStateMessage,
    audioLabel: ctx.config.audioLabel,
    extraSections: ctx.config.extraSections,
    navLinks: ctx.config.navLinks,
    team: ctx.config.team,
    teamNote: ctx.config.teamNote,
    joinPanelText: ctx.config.joinPanelText,
    heroTags: ctx.config.heroTags,
    whyListen: ctx.config.whyListen,
    bunker: ctx.config.bunker,
    footerLines: ctx.config.footerLines,
    listedEpisodes: listedViews,
    transmissionLogNote: formatTransmissionLogNote(listedViews.length),
  };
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
