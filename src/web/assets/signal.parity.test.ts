// Validates: Requirements 12.6, 12.7, 17.6, 21.9, 21.12
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { WEB_CONFIG, formatTransmissionLogNote } from "../../config/index.js";
import type { EpisodeJson } from "../../publish/episode-json.js";
import { renderPage, type ArchiveEntryView, type PageText } from "../render.js";

const CSS = readFileSync(new URL("./signal.css", import.meta.url), "utf8");
const JS = readFileSync(new URL("./player.js", import.meta.url), "utf8");
const DESIGN = readFileSync(new URL("../../../campus-signal/index.html", import.meta.url), "utf8");

/** Total size budget for page + CSS + script, in bytes. */
const BUDGET_BYTES = 150 * 1024;
/** The only custom property the page adds to the Design_Source `:root`. */
const ADDED_PROPERTY = "--player-height";

/** Returns the body between the braces that open at `open` (index of "{"). */
function blockBody(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error("unbalanced braces");
}

/** Bodies of every block whose selector or at-rule prelude matches `re` (whitespace-insensitive). */
function blocksMatching(text: string, re: RegExp): string[] {
  const out: string[] = [];
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  for (const m of text.matchAll(g)) {
    const open = text.indexOf("{", m.index);
    if (open >= 0) out.push(blockBody(text, open));
  }
  return out;
}

/** The first top-level `:root{...}` block as a name -> value map. */
function rootProps(text: string): Map<string, string> {
  const open = text.indexOf(":root{");
  expect(open, ":root block present").toBeGreaterThanOrEqual(0);
  const body = blockBody(text, open + ":root".length).replace(/\/\*[\s\S]*?\*\//g, "");
  const props = new Map<string, string>();
  for (const decl of body.split(/;(?![^(]*\))/)) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const name = decl.slice(0, i).trim();
    if (name.startsWith("--")) props.set(name, decl.slice(i + 1).trim());
  }
  return props;
}

const compact = (s: string): string => s.replace(/\s+/g, "");

describe(":root parity with the Design_Source", () => {
  const design = rootProps(DESIGN);
  const ours = rootProps(CSS);

  it("every Design_Source property is present with an identical value", () => {
    for (const [name, value] of design) {
      expect(ours.get(name), name).toBe(value);
    }
  });

  it("adds only --player-height", () => {
    const extra = [...ours.keys()].filter((k) => !design.has(k));
    expect(extra).toEqual([ADDED_PROPERTY]);
  });
});

describe("responsive and motion blocks", () => {
  it("has a max-width:900px block", () => {
    expect(blocksMatching(CSS, /@media\s*\(\s*max-width\s*:\s*900px\s*\)/).length).toBeGreaterThan(0);
  });

  it("has a max-width:640px block", () => {
    expect(blocksMatching(CSS, /@media\s*\(\s*max-width\s*:\s*640px\s*\)/).length).toBeGreaterThan(0);
  });

  it("has a prefers-reduced-motion:reduce block", () => {
    expect(blocksMatching(CSS, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/).length).toBeGreaterThan(0);
  });

  it("640px block keeps the Design_Source --pad and --sec values", () => {
    const [block] = blocksMatching(CSS, /@media\s*\(\s*max-width\s*:\s*640px\s*\)/);
    expect(compact(block!)).toContain("--pad:20px");
    expect(compact(block!)).toContain("--sec:70px");
  });
});

describe("fixed player bar", () => {
  it(".player-bar is position:fixed", () => {
    const rules = blocksMatching(CSS, /(^|[}/])\s*\.player-bar\s*(?=\{)/);
    expect(rules.some((r) => compact(r).includes("position:fixed"))).toBe(true);
  });

  it("body reserves padding-bottom and scroll-padding-bottom of --player-height", () => {
    const [rule] = blocksMatching(CSS, /(^|\})\s*body\s*(?=\{)/);
    expect(compact(rule!)).toContain("padding-bottom:var(--player-height)");
    expect(compact(rule!)).toContain("scroll-padding-bottom:var(--player-height)");
  });
});

describe("page weight with Listed_Episodes", () => {
  it("page + CSS + script is within 150 KB for five Listed_Episodes and a five-story Transcript", () => {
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
    const listedEpisodes: ArchiveEntryView[] = Array.from({ length: 5 }, (_, i) => ({
      id: `2026-11-${24 - i}`,
      generatedFor: `2026-11-${24 - i}`,
      storyTitles: stories.map((s) => s.title),
      storyCount: 5,
      durationSeconds: 110,
      isSelected: i === 0,
    }));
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
      listedEpisodes,
      transmissionLogNote: formatTransmissionLogNote(5), notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
    };
    const html = renderPage({ kind: "published", episode }, text);
    expect(html).toContain("2026-11-20");
    const total = Buffer.byteLength(html) + Buffer.byteLength(CSS) + Buffer.byteLength(JS);
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});
