// Validates: Requirements 1.2, 1.4, 2.3, 6.2, 13.1
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";

import type { EpisodeJson } from "../publish/episode-json.js";
import { renderPage, type PageText } from "./render.js";

const PAGE_TEXT: PageText = {
  brand: WEB_CONFIG.brand,
  pageTitle: WEB_CONFIG.pageTitle,
  emptyStateMessage: WEB_CONFIG.emptyStateMessage,
  audioLabel: WEB_CONFIG.audioLabel,
  extraSections: [],
  navLinks: WEB_CONFIG.navLinks,
  team: WEB_CONFIG.team,
  teamNote: WEB_CONFIG.teamNote,
  joinPanelText: WEB_CONFIG.joinPanelText,
  listedEpisodes: [],
  transmissionLogNote: "", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
};

// Strings biased toward markup characters, headings and literal script tags.
const hostileStringArb = fc
  .array(
    fc.oneof(
      fc.constantFrom("<", ">", "&", '"', "'", "<script>", "<h1>", "<h3>", "<audio controls>", "<span>", "</div>"),
      fc.string({ maxLength: 8 }),
    ),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(""));

const episodeArb: fc.Arbitrary<EpisodeJson> = fc.record({
  generatedFor: hostileStringArb,
  selectedItemIds: fc.array(fc.string({ maxLength: 8 }), { maxLength: 5 }),
  stories: fc.array(
    fc.record({
      guid: fc.string({ maxLength: 8 }),
      title: fc.oneof(fc.constant(""), hostileStringArb),
      script: fc.oneof(fc.constant(""), hostileStringArb),
    }),
    { maxLength: 6 },
  ),
});

const countOf = (html: string, needle: string): number => html.split(needle).length - 1;

/** Number of `<span>` entries inside the Ticker container. */
function tickerEntryCount(html: string): number {
  const match = /<div class="ticker-set">(.*?)<\/div><\/div>/s.exec(html);
  expect(match).not.toBeNull();
  return countOf(match?.[1] ?? "", "<span>");
}

describe("Page_Renderer structure (published)", () => {
  // Feature: campus-signal-frontend, Property 1: Published page has fixed structural shape regardless of episode content
  it("has one h1, one audio to /episode.mp3, one h2 and one Ticker entry per story, and no heading above h2", () => {
    fc.assert(
      fc.property(episodeArb, (episode) => {
        const html = renderPage({ kind: "published", episode }, PAGE_TEXT);

        expect(countOf(html, "<h1")).toBe(1);
        expect(countOf(html, "<audio controls")).toBe(1);
        expect(countOf(html, 'src="/episode.mp3"')).toBe(1);
        expect(countOf(html, '<audio controls id="episode-audio" preload="metadata"')).toBe(1);
        expect(countOf(html, "<h2")).toBe(episode.stories.length + 1); // plus the Team section heading
        expect(tickerEntryCount(html)).toBe(episode.stories.length);
        expect(html).not.toMatch(/<h[4-6][\s>]/); // h3 is used by the Team members
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
