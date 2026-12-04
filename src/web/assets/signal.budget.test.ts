// Validates: Requirements 6.10, 8.9
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { WEB_CONFIG } from "../../config/index.js";
import type { EpisodeJson } from "../../publish/episode-json.js";
import { renderPage, type PageText } from "../render.js";

const CSS = readFileSync(new URL("./signal.css", import.meta.url), "utf8");
const JS = readFileSync(new URL("./player.js", import.meta.url), "utf8");

/** Minimum WCAG AA contrast ratio for normal text. */
const MIN_CONTRAST = 4.5;
/** Total size budget for HTML + CSS + JS, in bytes. */
const BUDGET_BYTES = 150 * 1024;

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("signal.css contrast", () => {
  const pairs: Array<[string, string, string]> = [
    ["body text on night", "#f1ecdf", "#040605"],
    ["body text on main start", "#f1ecdf", "#0b0e0d"],
    ["ticker on gradient start", "#fff3ee", "#9c1218"],
    ["ticker on gradient end", "#fff3ee", "#6d0a0e"],
  ];

  it("declares every literal used in the checks", () => {
    for (const hex of new Set(pairs.flatMap(([, fg, bg]) => [fg, bg]))) {
      expect(CSS.toLowerCase().includes(hex), hex).toBe(true);
    }
    expect(CSS).toContain("linear-gradient(180deg,#9c1218,#6d0a0e)");
  });

  for (const [name, fg, bg] of pairs) {
    it(`${name} is at least ${MIN_CONTRAST}:1`, () => {
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });
  }
});

describe("page weight", () => {
  it("HTML for a five-story episode + CSS + JS is within 150 KB", () => {
    const paragraph =
      "Researchers at the institute announced a new method for sorting battery materials, " +
      "and the team said early tests ran faster than earlier approaches. ";
    const stories = Array.from({ length: 5 }, (_, i) => ({
      guid: `https://news.mit.edu/2026/story-${i + 1}`,
      title: `Story ${i + 1}: a realistic headline about campus research and people`,
      script: `Dateline: November ${20 + i}. ${paragraph.repeat(3)}`.trim(),
    }));
    const episode: EpisodeJson = {
      generatedFor: "2026-11-24",
      selectedItemIds: stories.map((s) => s.guid),
      stories,
    };
    const text: PageText = {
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
    const html = renderPage({ kind: "published", episode }, text);
    const total = Buffer.byteLength(html) + Buffer.byteLength(CSS) + Buffer.byteLength(JS);
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});
