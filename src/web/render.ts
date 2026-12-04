/*
 * Page_Renderer: a pure function from (episode or empty, page text) to one HTML string.
 *
 * Hooks for the Player_Script (src/web/assets/player.js). Markup stays the contract:
 *   #player            player container; player.js inserts its own controls here (also class "player")
 *   #episode-audio     the single native <audio controls>; player.js hides controls only after set-up
 *   #episode-facts     Episode_Facts paragraph (class "facts")
 *   #transcript        Transcript section (class "transcript"); each story is an .story with one <h2>
 *   #needle            dial needle <g> (class "needle"); player.js sets its transform rotation
 *   #odo               odometer <text> inside the cluster SVG; player.js sets its text
 *   #knob              tuner knob (class "knob"), decorative <div>, not a control
 *   #knob-pointer      rotating child of the knob (class "pointer"); player.js sets its transform
 *   #ticker            Ticker container (class "ticker"), aria-hidden, one <span> per story title
 *   #hero              wrapper that holds the windshield and the dashboard; player.js may observe it
 *   #dash              dashboard (instrument cluster and tuner), aria-hidden
 * The body gets class "is-playing" from player.js while the audio plays (styles key on it).
 */
import type { EpisodeJson } from "../publish/episode-json.js";
import { CLUSTER_MARKUP, SCENE_MARKUP } from "./decorative-layer.js";

/** Brand text shown on the page. */
export type Brand = {
  /** Station brand title shown as the page heading (text). */
  title: string;
  /** Campus name shown in the pill above the heading (text). */
  outletName: string;
  /** Short descriptive line under the heading (text). */
  tagline: string;
  /** Frequency label (text). Empty string omits the element and its container from the DOM. */
  frequencyLabel: string;
};

/** Config-sourced text block rendered as an `<h2>` plus paragraphs. Plain text only; never a form. */
export type ExtraSection = {
  /** Heading text (text). */
  heading: string;
  /** Body paragraphs (text). */
  paragraphs: readonly string[];
};

export type PageText = {
  brand: Brand;
  pageTitle: string;
  emptyStateMessage: string;
  audioLabel: string;
  /** Empty by default: no extra section appears unless config supplies one. */
  extraSections: readonly ExtraSection[];
};

export type RenderInput = { kind: "published"; episode: EpisodeJson } | { kind: "empty" };

/** Escapes & < > " ' so a string is safe in element text and quoted attribute values. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Neon heading markup from the brand title. The last word splits into a lit stem and a two-letter
 * flickering "al" (the aria-hidden copy is not read). Words before it form the small "the" line.
 * A last word under 4 letters falls back to the plain escaped title.
 */
function renderTitle(title: string): string {
  const words = title.trim().split(/\s+/).filter((w) => w !== "");
  const last = words[words.length - 1] ?? "";
  if (last.length < 4) return `<span class="sign lit">${escapeHtml(title)}</span>`;
  const head = words.slice(0, -1).join(" ");
  const the = head === "" ? "" : `<span class="the">${escapeHtml(head)}</span> `;
  const stem = escapeHtml(last.slice(0, -2));
  const al = escapeHtml(last.slice(-2));
  return (
    the +
    `<span class="sign"><span class="lit">${stem}</span><span class="al"><span class="al-dark">${al}</span>` +
    `<span class="al-lit lit" aria-hidden="true">${al}</span></span></span>`
  );
}
function renderTopbar(brand: Brand): string {
  if (brand.frequencyLabel === "") return "";
  return `<div class="topbar"><div class="wrap"><span class="freq">${escapeHtml(brand.frequencyLabel)}</span></div></div>`;
}

/** Windshield (with the page heading) and the dashboard. Only the decorative parts are aria-hidden. */
function renderHero(brand: Brand): string {
  return (
    `<div class="hero" id="hero"><div class="hero-inner">` +
    `<div class="windshield">` +
    `<div class="scene" aria-hidden="true">${SCENE_MARKUP.replace(/^<div class="scene" aria-hidden="true">/, "").replace(/<\/div>$/, "")}</div>` +
    `<div class="ws-content"><span class="pill">${escapeHtml(brand.outletName)}</span><h1 class="title">${renderTitle(brand.title)}</h1>` +
    `<p class="tagline">${escapeHtml(brand.tagline)}</p></div>` +
    `</div>` +
    `<div class="dash" id="dash" aria-hidden="true"><div class="wrap">${CLUSTER_MARKUP}` +
    `<div class="tuner"><div class="tuner-ring" id="ring"><div class="knob" id="knob"><span class="pointer" id="knob-pointer"></span></div></div>` +
    `<span class="tuner-label">Tune</span></div></div></div>` +
    `</div></div>`
  );
}

function renderTicker(episode: EpisodeJson): string {
  const entries = episode.stories.map((s) => `<span>${escapeHtml(s.title)}</span>`).join("");
  return (
    `<div class="ticker" id="ticker" aria-hidden="true"><div class="ticker-track">` +
    `<div class="ticker-set">${entries}</div></div></div>`
  );
}

function renderExtraSections(sections: readonly ExtraSection[]): string {
  return sections
    .map(
      (s) =>
        `<section class="extra-section"><h2>${escapeHtml(s.heading)}</h2>` +
        s.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") +
        `</section>`,
    )
    .join("");
}

function renderPublishedMain(episode: EpisodeJson, text: PageText): string {
  const label = escapeHtml(text.audioLabel);
  const player =
    `<div class="player" id="player"><div class="player-inner">` +
    `<audio controls id="episode-audio" preload="metadata" aria-label="${label}" src="/episode.mp3">` +
    `<a href="/episode.mp3">${label}</a></audio></div></div>`;
  const facts = `<p class="facts" id="episode-facts">${escapeHtml(text.brand.outletName)}, ${escapeHtml(episode.generatedFor)}</p>`;
  const stories = episode.stories
    .map((s) => `<article class="story panel"><h2>${escapeHtml(s.title)}</h2><p>${escapeHtml(s.script)}</p></article>`)
    .join("");
  return (
    `<main><div class="wrap">${player}${facts}` +
    `<section class="transcript" id="transcript">${stories}</section>` +
    `${renderExtraSections(text.extraSections)}</div></main>`
  );
}

function renderEmptyMain(text: PageText): string {
  return (
    `<main><div class="wrap"><p class="empty-state">${escapeHtml(text.emptyStateMessage)}</p>` +
    `${renderExtraSections(text.extraSections)}</div></main>`
  );
}

export function renderPage(input: RenderInput, text: PageText): string {
  const published = input.kind === "published";
  const ticker = input.kind === "published" ? renderTicker(input.episode) : "";
  const main = input.kind === "published" ? renderPublishedMain(input.episode, text) : renderEmptyMain(text);
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(text.pageTitle)}</title>` +
    `<link rel="stylesheet" href="/signal.css">` +
    (published ? `<script defer src="/player.js"></script>` : "") +
    `</head><body>` +
    renderTopbar(text.brand) +
    renderHero(text.brand) +
    ticker +
    main +
    `</body></html>`
  );
}
