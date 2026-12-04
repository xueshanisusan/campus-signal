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
import { ARCHIVE_LIST_SIZE } from "../config/index.js";
import type { EpisodeJson } from "../publish/episode-json.js";
import { formatMinutesSeconds } from "./player/progress.js";
import { CLUSTER_MARKUP, FAN_MARKUP, HATCH_MARKUP, SCENE_MARKUP, WHY_ICON_MARKUPS } from "./decorative-layer.js";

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
  /** Marker shown next to the frequency label (text, e.g. "fictional"). Omitted together with an empty label. */
  frequencyFictionalMarker: string;
};

/** One Fictional_Team member (text). */
export type TeamMember = { name: string; role: string; bio: string };

/** Config-sourced text block rendered as an `<h2>` plus paragraphs. Plain text only; never a form. */
export type ExtraSection = {
  /** Heading text (text). */
  heading: string;
  /** Body paragraphs (text). */
  paragraphs: readonly string[];
};

export type PageText = {
  /** Mount prefix for emitted URLs; '' or unset means the site root. */
  basePath?: string;
  brand: Brand;
  pageTitle: string;
  emptyStateMessage: string;
  /** Message on the not-found page (text). */
  notFoundMessage: string;
  /** Label of the not-found page link back to the site root (text). */
  notFoundHomeLabel: string;
  audioLabel: string;
  /** Empty by default: no extra section appears unless config supplies one. */
  extraSections: readonly ExtraSection[];
  /** In-page nav links (label plus `#id` href). Empty renders no nav. */
  navLinks: readonly { label: string; href: string }[];
  /** Fictional_Team members (rendered by the Team section). */
  team: readonly TeamMember[];
  /** Visible note that the team is fictional (text). */
  teamNote: string;
  /** Join_Panel text (text). */
  joinPanelText: { heading: string; body: string; inactiveNote: string };
  /** Hero tags (text). Omitted or empty renders none. */
  heroTags?: readonly string[];
  /** "Why Listen?" section text (text). Omitted renders no section. */
  whyListen?: { heading: string; cards: readonly { title: string; body: string }[] };
  /** "Bunker B-12" section text (text). Omitted renders no section. */
  bunker?: { heading: string; lead: string; rows: readonly { label: string; value: string }[] };
  /** Footer disclaimer lines (text). Omitted or empty renders no footer. */
  footerLines?: readonly string[];
  /** Listed_Episodes, newest first (rendered by the Transmission_Log). Ignored on the empty page. */
  listedEpisodes: readonly ArchiveEntryView[];
  /** Transmission_Log note, already formatted from the episode count (text). */
  transmissionLogNote: string;
};

/** One Listed_Episode as the Transmission_Log needs it (rendered in a later task). */
export type ArchiveEntryView = {
  /** Episode_Id (YYYY-MM-DD). */
  id: string;
  generatedFor: string;
  storyTitles: readonly string[];
  storyCount: number;
  /** Duration in seconds, from the Archive_Entry. */
  durationSeconds: number;
  isSelected: boolean;
};

export type RenderInput =
  | {
      kind: "published";
      episode: EpisodeJson;
      /** Audio `src`; defaults to `/episode.mp3`. */
      audioSrc?: string;
    }
  | { kind: "empty" }
  | { kind: "not-found" };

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

/**
 * The one frequency-label helper (top bar, hero pill, player bar). Returns "" for an empty label, so the
 * label and its marker are omitted together. Shows only the configured label; never any other frequency.
 */
export function renderFrequencyLabel(label: string, marker: string): string {
  if (label === "") return "";
  const note = marker === "" ? "" : ` <span class="freq-note">${escapeHtml(marker)}</span>`;
  return `<span class="freq">${escapeHtml(label)}</span>${note}`;
}

/**
 * In-page navigation. Returns "" when no link survives. A link survives only when its href is `#` plus an
 * id in `presentIds` (a section that exists on this page); anything else is dropped.
 */
export function renderNav(links: readonly { label: string; href: string }[], presentIds: ReadonlySet<string>): string {
  const items = links
    .filter((l) => /^#[A-Za-z][\w-]*$/.test(l.href) && presentIds.has(l.href.slice(1)))
    .map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`)
    .join("");
  return items === "" ? "" : `<nav class="nav" aria-label="Primary">${items}</nav>`;
}

/** Top bar: in-page nav and frequency label. Omitted when both are empty. */
function renderTopbar(brand: Brand, nav: string): string {
  const freq = renderFrequencyLabel(brand.frequencyLabel, brand.frequencyFictionalMarker);
  if (nav === "" && freq === "") return "";
  return `<header class="topbar"><div class="wrap">${nav}${freq}</div></header>`;
}

/** Ids of the sections present in the given markup (attribute values are escaped, so this cannot be forged). */
function idsIn(html: string): Set<string> {
  return new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1] ?? ""));
}

// Hook points for later tasks. Each returns "" until its task fills it in.
/** Day of month ("01".."31") from a YYYY-MM-DD date; the bezel text. Empty when the shape is unexpected. */
function bezelOf(generatedFor: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(generatedFor) ? generatedFor.slice(8, 10) : "";
}

function renderLogEntry(e: ArchiveEntryView, basePath: string): string {
  const href = `${basePath}/episodes/${encodeURIComponent(e.id)}/`;
  const current = e.isSelected ? ` aria-current="true"` : "";
  const titles = e.storyTitles.map((t) => `<li>${escapeHtml(t)}</li>`).join("");
  const stories = `${e.storyCount} ${e.storyCount === 1 ? "story" : "stories"}`;
  return (
    `<li class="log-entry"><a class="log-link" href="${escapeHtml(href)}"${current}>` +
    `<span class="bezel">${escapeHtml(bezelOf(e.generatedFor))}</span>` +
    `<span class="log-date">${escapeHtml(e.generatedFor)}</span>` +
    `<ul class="log-titles">${titles}</ul>` +
    `<span class="log-meta">${escapeHtml(stories)}, ${escapeHtml(formatMinutesSeconds(e.durationSeconds))}</span>` +
    `</a></li>`
  );
}

/**
 * Transmission_Log: `<section id="episodes">`, at most ARCHIVE_LIST_SIZE entries (input is newest first).
 * Returns "" when there is no entry. The side column holds only the Join_Panel hook (filled by task 7.5).
 */
export function renderTransmissionLog(entries: readonly ArchiveEntryView[], note: string, sideHtml: string = "", basePath: string = ""): string {
  const shown = entries.slice(0, ARCHIVE_LIST_SIZE);
  if (shown.length === 0) return "";
  return (
    `<section class="log" id="episodes"><div class="wrap"><h2>Transmission Log</h2>` +
    `<p class="log-note">${escapeHtml(note)}</p>` +
    `<div class="log-grid"><ol class="log-list">${shown.map((e) => renderLogEntry(e, basePath)).join("")}</ol>` +
    `<div class="log-side" id="log-side">${sideHtml}</div></div></div></section>`
  );
}

/** Join_Panel: text only, with a decorative field and button look (aria-hidden). No form, input, button or link. */
export function renderJoinPanel(t: PageText["joinPanelText"]): string {
  return (
    `<div class="join" id="join"><h3>${escapeHtml(t.heading)}</h3><p>${escapeHtml(t.body)}</p>` +
    `<div class="join-field" aria-hidden="true"><span class="join-box"></span><span class="join-go"></span></div>` +
    `<p class="join-note">${escapeHtml(t.inactiveNote)}</p></div>`
  );
}

/** Up to two uppercase initials from a name's first two words ("" for a blank name). Pure. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "")
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();
}

/** "Why Listen?" section: one h3 card per config entry, icons from WHY_ICON_MARKUPS in aria-hidden containers. */
function renderWhyListenSection(w: PageText["whyListen"]): string {
  if (w === undefined) return "";
  const cards = w.cards
    .map(
      (c, i) =>
        `<article class="why-card"><div class="why-icon" aria-hidden="true">${WHY_ICON_MARKUPS[i] ?? ""}</div>` +
        `<h3>${escapeHtml(c.title)}</h3><p>${escapeHtml(c.body)}</p></article>`,
    )
    .join("");
  return `<section class="why" id="why"><div class="wrap"><h2>${escapeHtml(w.heading)}</h2><div class="why-grid">${cards}</div></div></section>`;
}

/** Team section: one h3 per member and the visible fictional-characters note. */
function renderTeamSection(text: PageText): string {
  const members = text.team
    .map(
      (m) =>
        `<div class="member"><span class="avatar" aria-hidden="true">${escapeHtml(initialsOf(m.name))}</span>` +
        `<h3>${escapeHtml(m.name)}</h3><p class="role">${escapeHtml(m.role)}</p><p class="bio">${escapeHtml(m.bio)}</p></div>`,
    )
    .join("");
  return (
    `<section class="team" id="team"><div class="wrap"><h2>Broadcast Team</h2>` +
    `<p class="team-note">${escapeHtml(text.teamNote)}</p><div class="team-grid">${members}</div></div></section>`
  );
}

/** "Bunker B-12" section: lead paragraph, spec rows and the hatch artwork in an aria-hidden container. */
function renderBunkerSection(b: PageText["bunker"]): string {
  if (b === undefined) return "";
  const rows = b.rows
    .map((r) => `<div class="spec-row"><dt>${escapeHtml(r.label)}</dt><dd>${escapeHtml(r.value)}</dd></div>`)
    .join("");
  return (
    `<section class="bunker" id="bunker"><div class="wrap"><div class="bunker-text"><h2>${escapeHtml(b.heading)}</h2>` +
    `<p>${escapeHtml(b.lead)}</p><dl class="spec">${rows}</dl></div>` +
    `<div class="bunker-art" aria-hidden="true">${HATCH_MARKUP}</div></div></section>`
  );
}

/** Footer: disclaimer lines and the fan artwork in an aria-hidden container. Omitted when there are no lines. */
function renderFooter(lines: readonly string[] | undefined): string {
  if (lines === undefined || lines.length === 0) return "";
  return (
    `<footer class="foot"><div class="wrap"><div class="foot-art" aria-hidden="true">${FAN_MARKUP}</div>` +
    lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("") +
    `</div></footer>`
  );
}

function renderHeroTags(tags: readonly string[] | undefined): string {
  if (tags === undefined || tags.length === 0) return "";
  return `<ul class="hero-tags">${tags.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>`;
}

function heroFreq(brand: Brand): string {
  const freq = renderFrequencyLabel(brand.frequencyLabel, brand.frequencyFictionalMarker);
  return freq === "" ? "" : ` · ${freq}`;
}

/** Windshield (with the page heading) and the dashboard. Only the decorative parts are aria-hidden. */
function renderHero(brand: Brand, tags: readonly string[] | undefined, listed: readonly ArchiveEntryView[]): string {
  return (
    `<div class="hero" id="hero"><div class="hero-inner">` +
    `<div class="windshield">` +
    `<div class="scene" aria-hidden="true">${SCENE_MARKUP.replace(/^<div class="scene" aria-hidden="true">/, "").replace(/<\/div>$/, "")}</div>` +
    `<div class="ws-content"><span class="pill">${escapeHtml(brand.outletName)}${heroFreq(brand)}</span><h1 class="title">${renderTitle(brand.title)}</h1>` +
    `<p class="tagline">${escapeHtml(brand.tagline)}</p>${renderHeroTags(tags)}</div>` +
    `</div>` +
    `<div class="dash" id="dash" aria-hidden="true"><div class="wrap">${CLUSTER_MARKUP}` +
    `<div class="lamps">${renderLamps(listed)}</div>` +
    `<div class="tuner"><div class="tuner-ring" id="ring">${renderRingDots(listed)}<div class="knob" id="knob"><span class="pointer" id="knob-pointer"></span></div></div>` +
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

/**
 * Shared_Player: the fixed bottom bar with the one `<audio>`, plus the polite live region the Player_Script
 * announces into. Rendered right after the top bar so keyboard order is nav, player controls, then the rest.
 */
function renderPlayerBar(text: PageText, audioSrc: string): string {
  const label = escapeHtml(text.audioLabel);
  const src = escapeHtml(audioSrc);
  const base = text.basePath ? ` data-base-path="${escapeHtml(text.basePath)}"` : "";
  const playerFreq = renderFrequencyLabel(text.brand.frequencyLabel, text.brand.frequencyFictionalMarker);
  return (
    `<div class="player-bar" id="player"><div class="player-inner">` +
    (playerFreq === "" ? "" : `<span class="plabel">${playerFreq}</span>`) +
    `<audio controls id="episode-audio" preload="metadata" aria-label="${label}" src="${src}"${base}>` +
    `<a href="${src}">${label}</a></audio></div></div>` +
    `<div class="sr-only" id="announcer" aria-live="polite"></div>`
  );
}

/** Channel lamps (instrument cluster) and tuner-ring dots: one of each per Listed_Episode, no count fixed here. */
function renderLamps(entries: readonly ArchiveEntryView[]): string {
  return entries
    .slice(0, ARCHIVE_LIST_SIZE)
    .map((e) => `<i class="lamp" data-episode-id="${escapeHtml(e.id)}"></i>`)
    .join("");
}

function renderRingDots(entries: readonly ArchiveEntryView[]): string {
  return entries
    .slice(0, ARCHIVE_LIST_SIZE)
    .map((e) => `<i data-episode-id="${escapeHtml(e.id)}"></i>`)
    .join("");
}

function renderPublishedMain(episode: EpisodeJson, text: PageText): string {
  const facts = `<p class="facts" id="episode-facts">${escapeHtml(text.brand.outletName)}, ${escapeHtml(episode.generatedFor)}</p>`;
  const stories = episode.stories
    .map((s) => `<article class="story panel"><h2>${escapeHtml(s.title)}</h2><p>${escapeHtml(s.script)}</p></article>`)
    .join("");
  return (
    `<main><div class="wrap">${facts}` +
    `<section class="transcript" id="transcript">${stories}</section>` +
    `${renderExtraSections(text.extraSections)}</div>${renderSections(text, true)}</main>`
  );
}

function renderEmptyMain(text: PageText): string {
  return (
    `<main><div class="wrap"><p class="empty-state">${escapeHtml(text.emptyStateMessage)}</p>` +
    `${renderExtraSections(text.extraSections)}</div>${renderSections(text, false)}</main>`
  );
}

/** Not-found main: same shell as the empty page, with the message as visible text and a link to the site root. */
function renderNotFoundMain(text: PageText): string {
  const home = `${text.basePath ?? ""}/`;
  return (
    `<main><div class="wrap"><p class="empty-state">${escapeHtml(text.notFoundMessage)}</p>` +
    `<p class="not-found-home"><a href="${escapeHtml(home)}">${escapeHtml(text.notFoundHomeLabel)}</a></p>` +
    `${renderExtraSections(text.extraSections)}</div>${renderSections(text, false)}</main>`
  );
}

/** Design_Source order after the ticker: Transmission Log, Why Listen?, Broadcast Team, Bunker B-12. */
function renderSections(text: PageText, listed: boolean): string {
  const log = listed ? renderTransmissionLog(text.listedEpisodes, text.transmissionLogNote, renderJoinPanel(text.joinPanelText), text.basePath ?? "") : "";
  return log + renderWhyListenSection(text.whyListen) + renderTeamSection(text) + renderBunkerSection(text.bunker);
}

export function renderPage(input: RenderInput, text: PageText): string {
  const published = input.kind === "published";
  const basePath = text.basePath ?? "";
  const assets = escapeHtml(basePath);
  const ticker = input.kind === "published" ? renderTicker(input.episode) : "";
  const main =
    input.kind === "published"
      ? renderPublishedMain(input.episode, text)
      : input.kind === "not-found"
        ? renderNotFoundMain(text)
        : renderEmptyMain(text);
  const playerBar = input.kind === "published" ? renderPlayerBar(text, input.audioSrc ?? `${basePath}/episode.mp3`) : "";
  const listed = published ? text.listedEpisodes : [];
  const footer = renderFooter(text.footerLines);
  // Nav targets are the section ids actually present in the page body.
  const nav = renderNav(text.navLinks, idsIn(main + footer));
  return (
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${escapeHtml(text.pageTitle)}</title>` +
    `<link rel="stylesheet" href="${assets}/signal.css">` +
    (published ? `<script defer src="${assets}/player.js"></script>` : "") +
    `</head><body>` +
    renderTopbar(text.brand, nav) +
    playerBar +
    renderHero(text.brand, text.heroTags, listed) +
    ticker +
    main +
    footer +
    `</body></html>`
  );
}
