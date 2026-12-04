// Feature: campus-signal-frontend, Property 6: Empty state keeps Brand_Text and omits playable content
// **Validates: Requirements 9.2, 9.3**
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";

import { escapeHtml, renderPage, type ExtraSection, type PageText } from "./render.js";

const textValueArb = fc.string({ maxLength: 20 });
const nonEmptyArb = fc.string({ minLength: 1, maxLength: 20 });

const extraSectionArb: fc.Arbitrary<ExtraSection> = fc.record({
  heading: textValueArb,
  paragraphs: fc.array(textValueArb, { maxLength: 3 }),
});

const textArb: fc.Arbitrary<PageText> = fc.record({
  brand: fc.record({
    title: nonEmptyArb,
    outletName: nonEmptyArb,
    tagline: textValueArb,
    frequencyLabel: textValueArb,
    frequencyFictionalMarker: textValueArb,
  }),
  pageTitle: textValueArb,
  emptyStateMessage: nonEmptyArb,
  audioLabel: textValueArb,
  extraSections: fc.array(extraSectionArb, { maxLength: 2 }),
  navLinks: fc.constant(WEB_CONFIG.navLinks),
  team: fc.constant(WEB_CONFIG.team),
  teamNote: fc.constant(WEB_CONFIG.teamNote),
  joinPanelText: fc.constant(WEB_CONFIG.joinPanelText),
  listedEpisodes: fc.constant([]),
  transmissionLogNote: fc.constant(""), notFoundMessage: fc.constant(WEB_CONFIG.notFoundMessage), notFoundHomeLabel: fc.constant(WEB_CONFIG.notFoundHomeLabel),
});

const countOf = (html: string, needle: string): number => html.split(needle).length - 1;

describe("Page_Renderer empty state", () => {
  it("keeps escaped Brand_Text and message, and omits audio, Ticker and story headings", () => {
    fc.assert(
      fc.property(textArb, (text) => {
        const html = renderPage({ kind: "empty" }, text);

        // The <h1> is built from brand.title; the escaped outletName appears in the pill.
        const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html);
        expect(countOf(html, "<h1")).toBe(1);
        expect(h1).not.toBeNull();
        expect(h1?.[1]).toContain("<span");
        expect(html).toContain(escapeHtml(text.brand.outletName));

        // Escaped empty-state message is present.
        expect(html).toContain(escapeHtml(text.emptyStateMessage));

        // No playable content.
        expect(html.toLowerCase()).not.toContain("<audio");

        // No Ticker markup.
        expect(html).not.toContain("ticker");

        // No story heading: the only <h2> elements come from extra sections.
        expect(html).not.toContain('class="story');
        expect(html).not.toContain("<article");
        expect(countOf(html, "<h2")).toBe(text.extraSections.length + 1); // plus the Team section heading
      }),
      { numRuns: Math.max(PROPERTY_TEST_RUNS, 100) },
    );
  });
});
