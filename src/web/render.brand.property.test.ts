// Validates: Requirements 3.5
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";
import type { EpisodeJson } from "../publish/episode-json.js";
import { escapeHtml, renderPage, type PageText, type RenderInput } from "./render.js";

const countOf = (html: string, needle: string): number => html.split(needle).length - 1;

// Brand strings biased toward markup characters.
const textArb = fc
  .array(
    fc.oneof(
      fc.constantFrom("<", ">", "&", '"', "'", "<b>", "&amp;", "<script>"),
      fc.string({ maxLength: 8 }),
    ),
    { maxLength: 6 },
  )
  .map((parts) => parts.join(""));

const episode: EpisodeJson = {
  generatedFor: "2026-11-24",
  selectedItemIds: ["a"],
  stories: [{ guid: "a", title: "Title", script: "Script." }],
};

const inputArb: fc.Arbitrary<RenderInput> = fc.oneof(
  fc.constant<RenderInput>({ kind: "published", episode }),
  fc.constant<RenderInput>({ kind: "empty" }),
);

const textFor = (outletName: string, tagline: string, frequencyLabel: string): PageText => ({
  brand: { title: "The Campus Signal", outletName, tagline, frequencyLabel, frequencyFictionalMarker: "fictional" },
  pageTitle: WEB_CONFIG.pageTitle,
  emptyStateMessage: WEB_CONFIG.emptyStateMessage,
  audioLabel: WEB_CONFIG.audioLabel,
  extraSections: [],
  navLinks: [], // the Team section now exists, so config nav links would add a nav to the top bar
  team: WEB_CONFIG.team,
  teamNote: WEB_CONFIG.teamNote,
  joinPanelText: WEB_CONFIG.joinPanelText,
  listedEpisodes: [],
  transmissionLogNote: "", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
});

describe("Page_Renderer frequency label", () => {
  // Feature: campus-signal-frontend, Property 5: Empty frequency label removes the frequency element and its container
  it("omits the frequency element and container when the label is empty", () => {
    fc.assert(
      fc.property(inputArb, textArb, textArb, (input, outletName, tagline) => {
        const html = renderPage(input, textFor(outletName, tagline, ""));
        expect(html).not.toContain('class="freq"');
        expect(html).not.toContain('class="topbar"');
        expect(html).not.toContain("freq");
        expect(html).not.toContain("topbar");
        expect(html).not.toContain("<span></span>");
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  // Feature: campus-signal-frontend, Property 5: Empty frequency label removes the frequency element and its container
  it("renders a non-empty label escaped in the top bar, hero pill and (published only) player bar", () => {
    fc.assert(
      fc.property(inputArb, textArb, (input, body) => {
        const label = `ZZFREQ${body}`;
        const html = renderPage(input, textFor("Outlet", "Tagline", label));
        const escaped = escapeHtml(label);
        expect(countOf(html, escaped)).toBe(input.kind === "published" ? 3 : 2);
        expect(html).toContain(`<header class="topbar"><div class="wrap"><span class="freq">${escaped}</span> <span class="freq-note">fictional</span>`);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
