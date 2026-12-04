// Validates: Requirements 1.3, 2.6, 13.3
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";

import type { EpisodeJson } from "../publish/episode-json.js";
import { escapeHtml, renderPage, type PageText } from "./render.js";

const PAGE_TEXT: PageText = {
  brand: WEB_CONFIG.brand,
  pageTitle: WEB_CONFIG.pageTitle,
  emptyStateMessage: WEB_CONFIG.emptyStateMessage,
  audioLabel: WEB_CONFIG.audioLabel,
  extraSections: WEB_CONFIG.extraSections,
  navLinks: WEB_CONFIG.navLinks,
  team: WEB_CONFIG.team,
  teamNote: WEB_CONFIG.teamNote,
  joinPanelText: WEB_CONFIG.joinPanelText,
  listedEpisodes: [],
  transmissionLogNote: "", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
};

/** The Design_Source's hard-coded episodes (campus-signal/index.html, #epList). */
const FICTIONAL_TITLES = [
  "The Soda Fountain Reopens (And Other Miracles)",
  "Dean Vickers Declares War on the Squirrels",
  "Midterms in the Underground: A Survivor's Guide",
  "Who Keeps Leaving Soda in the Library?",
  "The Great Parking Lot Radiation Scare of '77",
];
const FICTIONAL_IDS = ["ep8", "ep9", "ep10", "ep11", "ep12", "ep8.wav", "ep9.wav", "ep10.wav", "ep11.wav", "ep12.wav"];

const FORBIDDEN: readonly string[] = [
  ".wav",
  "data-src",
  "<form",
  "audio/",
  ...FICTIONAL_TITLES,
  ...FICTIONAL_TITLES.map(escapeHtml),
  ...FICTIONAL_IDS,
];

// Story text is letters, digits and spaces only, so it cannot spell ".wav", "data-src", "<form",
// "audio/" or a punctuated fictional title. Ids like "ep12" are excluded explicitly.
const safeTextArb = fc
  .stringMatching(/^[A-Za-z0-9 ]{0,30}$/)
  .filter((s) => !/ep\d/i.test(s));

const episodeArb: fc.Arbitrary<EpisodeJson> = fc.record({
  generatedFor: safeTextArb,
  selectedItemIds: fc.array(safeTextArb, { maxLength: 3 }),
  stories: fc.array(fc.record({ guid: safeTextArb, title: safeTextArb, script: safeTextArb }), { maxLength: 5 }),
});

const lowerForbidden = FORBIDDEN.map((f) => f.toLowerCase());

function assertClean(html: string): void {
  const lower = html.toLowerCase();
  lowerForbidden.forEach((needle, i) => {
    expect(lower.includes(needle), `unexpected "${FORBIDDEN[i]}"`).toBe(false);
  });
}

describe("Page_Renderer contains no Design_Source fictional assets", () => {
  // Feature: campus-signal-frontend, Property 2: Rendered output contains no reference to the Design_Source's fictional assets
  it("published pages reference none of the fictional assets", () => {
    fc.assert(
      fc.property(episodeArb, (episode) => {
        assertClean(renderPage({ kind: "published", episode }, PAGE_TEXT));
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  it("empty pages reference none of the fictional assets", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        assertClean(renderPage({ kind: "empty" }, PAGE_TEXT));
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
