// Validates: Requirements 6.3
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
  extraSections: WEB_CONFIG.extraSections,
  navLinks: WEB_CONFIG.navLinks,
  team: WEB_CONFIG.team,
  teamNote: WEB_CONFIG.teamNote,
  joinPanelText: WEB_CONFIG.joinPanelText,
  listedEpisodes: [],
  transmissionLogNote: "", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
};

const textArb = fc
  .array(
    fc.oneof(
      fc.constantFrom("<", ">", "&", '"', "<audio controls>", "<h2>", "</main>", "<main>"),
      fc.string({ maxLength: 8 }),
    ),
    { maxLength: 6 },
  )
  .map((parts) => parts.join(""));

const episodeArb: fc.Arbitrary<EpisodeJson> = fc.record({
  generatedFor: textArb,
  selectedItemIds: fc.array(fc.string({ maxLength: 8 }), { maxLength: 5 }),
  stories: fc.array(fc.record({ guid: fc.string({ maxLength: 8 }), title: textArb, script: textArb }), {
    minLength: 1,
    maxLength: 5,
  }),
});

const countOf = (html: string, needle: string): number => html.split(needle).length - 1;

describe("Page_Renderer document order", () => {
  // Feature: campus-signal-frontend, Property 4: Audio precedes the Transcript inside one <main>
  it("places the single <audio before the first story <h2>, both inside the one <main>", () => {
    fc.assert(
      fc.property(episodeArb, (episode) => {
        const html = renderPage({ kind: "published", episode }, PAGE_TEXT);

        expect(countOf(html, "<main")).toBe(1);
        expect(countOf(html, "</main>")).toBe(1);
        expect(countOf(html, "<audio")).toBe(1);

        const mainStart = html.indexOf("<main");
        const mainEnd = html.indexOf("</main>");
        const audioAt = html.indexOf("<audio");
        const firstH2 = html.indexOf("<h2");

        expect(firstH2).toBeGreaterThanOrEqual(0);
        expect(audioAt).toBeLessThan(firstH2);
        // The audio now lives in the fixed player bar, before <main> (episode-archive 21.8, 21.12).
        expect(audioAt).toBeLessThan(mainStart);
        expect(firstH2).toBeGreaterThan(mainStart);
        expect(firstH2).toBeLessThan(mainEnd);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
