import { formatTransmissionLogNote, type WebConfig } from '../config/index.js';
import type { ArchiveEntryView, PageText } from './render.js';

/**
 * Assemble the PageText for one page from config, the mount prefix and the Transmission_Log views.
 * Shared by the Web_Service root route and the static site planner so the two cannot drift.
 */
export function buildPageText(
  config: WebConfig,
  basePath: string,
  listed: readonly ArchiveEntryView[],
): PageText {
  return {
    basePath,
    brand: config.brand,
    pageTitle: config.brand.title,
    emptyStateMessage: config.emptyStateMessage,
    notFoundMessage: config.notFoundMessage,
    notFoundHomeLabel: config.notFoundHomeLabel,
    audioLabel: config.audioLabel,
    extraSections: config.extraSections,
    navLinks: config.navLinks,
    team: config.team,
    teamNote: config.teamNote,
    joinPanelText: config.joinPanelText,
    heroTags: config.heroTags,
    whyListen: config.whyListen,
    bunker: config.bunker,
    footerLines: config.footerLines,
    listedEpisodes: listed,
    transmissionLogNote: formatTransmissionLogNote(listed.length),
  };
}
