// Feature: campus-signal-frontend, Property 3: Every Episode_JSON and Brand value is escaped and never becomes executable markup
// **Validates: Requirements 2.4, 5.6, 5.7, 13.1**
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";

import type { EpisodeJson } from "../publish/episode-json.js";
import { escapeHtml, renderPage, type ExtraSection, type PageText } from "./render.js";

const FIXED_SCRIPT = '<script defer src="/player.js">';

const hostileStringArb = fc
  .array(
    fc.oneof(
      fc.constantFrom(
        "<",
        ">",
        "&",
        '"',
        "'",
        "<script>",
        "</script>",
        "<SCRIPT src=x>",
        "<script>alert(1)</script>",
        '" onmouseover="alert(1)',
        "' onerror='alert(1)",
        "<img src=x onerror=alert(1)>",
        "onload=",
        " onclick=",
        "&amp;",
        "&lt;script&gt;",
        "<b>",
      ),
      fc.string({ maxLength: 8 }),
    ),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(""));

// Non-empty so frequencyLabel is rendered and every value is observable.
const nonEmptyHostileArb = hostileStringArb.filter((s) => s.length > 0);

const extraSectionArb: fc.Arbitrary<ExtraSection> = fc.record({
  heading: nonEmptyHostileArb,
  paragraphs: fc.array(nonEmptyHostileArb, { maxLength: 3 }),
});

const episodeArb: fc.Arbitrary<EpisodeJson> = fc.record({
  generatedFor: nonEmptyHostileArb,
  selectedItemIds: fc.array(fc.string({ maxLength: 8 }), { maxLength: 3 }),
  stories: fc.array(
    fc.record({ guid: fc.string({ maxLength: 8 }), title: nonEmptyHostileArb, script: nonEmptyHostileArb }),
    { maxLength: 4 },
  ),
});

const textArb: fc.Arbitrary<PageText> = fc.record({
  brand: fc.record({
    title: fc.constant("The Campus Signal"),
    outletName: nonEmptyHostileArb,
    tagline: nonEmptyHostileArb,
    frequencyLabel: nonEmptyHostileArb,
    frequencyFictionalMarker: nonEmptyHostileArb,
  }),
  pageTitle: fc.constant(WEB_CONFIG.pageTitle),
  emptyStateMessage: fc.constant(WEB_CONFIG.emptyStateMessage),
  audioLabel: fc.constant(WEB_CONFIG.audioLabel),
  extraSections: fc.array(extraSectionArb, { maxLength: 2 }),
  navLinks: fc.constant(WEB_CONFIG.navLinks),
  team: fc.constant(WEB_CONFIG.team),
  teamNote: fc.constant(WEB_CONFIG.teamNote),
  joinPanelText: fc.constant(WEB_CONFIG.joinPanelText),
  listedEpisodes: fc.constant([]),
  transmissionLogNote: fc.constant(""), notFoundMessage: fc.constant(WEB_CONFIG.notFoundMessage), notFoundHomeLabel: fc.constant(WEB_CONFIG.notFoundHomeLabel),
});

/** Same shape with every hostile value replaced by a fixed benign word. */
function neutralize(episode: EpisodeJson, text: PageText): { episode: EpisodeJson; text: PageText } {
  return {
    episode: {
      ...episode,
      generatedFor: "x",
      stories: episode.stories.map((s) => ({ ...s, title: "x", script: "x" })),
    },
    text: {
      ...text,
      brand: { title: "The Campus Signal", outletName: "x", tagline: "x", frequencyLabel: "x", frequencyFictionalMarker: "x" },
      extraSections: text.extraSections.map((s) => ({ heading: "x", paragraphs: s.paragraphs.map(() => "x") })),
    },
  };
}

const TITLE_TEXT: PageText = {
  brand: { title: "", outletName: "x", tagline: "x", frequencyLabel: "", frequencyFictionalMarker: "" },
  pageTitle: WEB_CONFIG.pageTitle,
  emptyStateMessage: WEB_CONFIG.emptyStateMessage,
  audioLabel: WEB_CONFIG.audioLabel,
  extraSections: [],
  navLinks: WEB_CONFIG.navLinks, team: WEB_CONFIG.team, teamNote: WEB_CONFIG.teamNote, joinPanelText: WEB_CONFIG.joinPanelText, listedEpisodes: [], transmissionLogNote: "", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
};
const countOf = (html: string, needle: string): number => html.split(needle).length - 1;
const countScripts = (html: string): number => (html.toLowerCase().match(/<script/g) ?? []).length;
const countOnAttrTags = (html: string): number => (html.match(/<[^>]*\son\w+\s*=/gi) ?? []).length;

describe("Page_Renderer escaping of Episode_JSON and Brand values", () => {
  it("escapes every value and never creates script elements or on*= attributes from them", () => {
    fc.assert(
      fc.property(episodeArb, textArb, (episode, text) => {
        const html = renderPage({ kind: "published", episode }, text);
        const base = neutralize(episode, text);
        const baseline = renderPage({ kind: "published", episode: base.episode }, base.text);

        // Every value appears in escaped form.
        expect(html).toContain(escapeHtml(episode.generatedFor));
        for (const story of episode.stories) {
          expect(html).toContain(escapeHtml(story.title));
          expect(html).toContain(escapeHtml(story.script));
        }
        expect(html).toContain(escapeHtml(text.brand.outletName));
        expect(html).toContain(escapeHtml(text.brand.tagline));
        expect(html).toContain(escapeHtml(text.brand.frequencyLabel));
        for (const section of text.extraSections) {
          expect(html).toContain(escapeHtml(section.heading));
          for (const p of section.paragraphs) expect(html).toContain(escapeHtml(p));
        }

        // Only the fixed Player_Script element exists.
        expect(html.toLowerCase().split(FIXED_SCRIPT.toLowerCase()).join("")).not.toContain("<script");
        expect(countScripts(html)).toBe(countScripts(baseline));

        // No new tag or on*= attribute is introduced by the values.
        expect(countOf(html, "<")).toBe(countOf(baseline, "<"));
        expect(countOnAttrTags(html)).toBe(countOnAttrTags(baseline));
      }),
      { numRuns: Math.max(PROPERTY_TEST_RUNS, 100) },
    );
  });
});

describe("Page_Renderer escaping of a hostile brand title", () => {
  it("escapes every piece of a split title and creates no markup from it", () => {
    const title = `<b>x</b> "q" onload=<i> a&b<script>`;
    const text: PageText = { ...TITLE_TEXT, brand: { ...TITLE_TEXT.brand, title } };
    const html = renderPage({ kind: "empty" }, text);
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>\s*<p/.exec(html)?.[1] ?? "";
    expect(h1).toContain(escapeHtml("<b>x</b> \"q\" onload=<i>"));
    expect(h1).toContain(escapeHtml("a&b<scrip"));
    expect(h1).toContain(escapeHtml("t>"));
    expect(html).not.toContain("<b>");
    expect(html.replace(FIXED_SCRIPT, "")).not.toContain("<script");
  });
});
