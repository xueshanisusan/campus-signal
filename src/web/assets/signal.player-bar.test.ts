// Validates: Requirements 17.4, 21.8, 21.9, 21.12
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { WEB_CONFIG } from "../../config/index.js";
import type { EpisodeJson } from "../../publish/episode-json.js";
import { renderPage, type ArchiveEntryView, type PageText } from "../render.js";

const CSS = readFileSync(new URL("./signal.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

interface Rule {
  selector: string;
  body: string;
  /** Media query text, or "" for a top-level rule. */
  media: string;
}

/** Minimal parser: top-level rules plus rules inside one level of `@media`. Skips `@keyframes`. */
function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  const walk = (src: string, media: string): void => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) break;
      const head = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      const inner = src.slice(open + 1, j - 1);
      if (head.startsWith("@media")) walk(inner, head.slice("@media".length).trim());
      else if (!head.startsWith("@")) rules.push({ selector: head, body: inner, media });
      i = j;
    }
  };
  walk(css, "");
  return rules;
}

const RULES = parseRules(CSS);
const norm = (s: string): string => s.replace(/\s+/g, "");
const decl = (r: Rule, prop: string): string | undefined => {
  const m = new RegExp(`(?:^|[;{\\s])${prop}\\s*:\\s*([^;]+)`).exec(r.body);
  return m?.[1]?.trim();
};
const selectors = (r: Rule): string[] => r.selector.split(",").map((s) => s.trim());
const isBar = (r: Rule): boolean => selectors(r).every((s) => /^\.player-bar\b/.test(s));
const barRules = RULES.filter((r) => selectors(r).includes(".player-bar"));
const mediaRules = RULES.filter((r) => r.media !== "");

describe("fixed player bar stylesheet", () => {
  it("defines --player-height in :root as a positive pixel length", () => {
    const root = RULES.find((r) => r.selector === ":root" && r.media === "");
    expect(root).toBeDefined();
    const value = decl(root!, "--player-height");
    expect(value).toMatch(/^[1-9]\d*px$/);
  });

  it("makes .player-bar position: fixed at the bottom", () => {
    const base = barRules.find((r) => r.media === "");
    expect(base).toBeDefined();
    expect(decl(base!, "position")).toBe("fixed");
    expect(decl(base!, "bottom")).toBe("0");
  });

  it("reserves the bar height on body as padding-bottom and scroll-padding-bottom", () => {
    const body = RULES.find((r) => r.selector === "body" && r.media === "");
    expect(body).toBeDefined();
    expect(norm(decl(body!, "padding-bottom") ?? "")).toBe("var(--player-height)");
    expect(norm(decl(body!, "scroll-padding-bottom") ?? "")).toBe("var(--player-height)");
  });

  it("has the 900px, 640px and reduced-motion media blocks", () => {
    const queries = new Set(mediaRules.map((r) => norm(r.media)));
    expect(queries).toContain("(max-width:900px)");
    expect(queries).toContain("(max-width:640px)");
    expect(queries).toContain("(prefers-reduced-motion:reduce)");
  });

  it("no media rule removes the body padding, scroll padding or the bar's fixed positioning", () => {
    for (const r of mediaRules) {
      if (selectors(r).some((s) => s === "body" || s === "html" || s === "*")) {
        for (const prop of ["padding-bottom", "scroll-padding-bottom", "padding", "scroll-padding"]) {
          const v = decl(r, prop);
          if (v !== undefined) expect(norm(v), `${r.media} ${r.selector} ${prop}`).toContain("var(--player-height)");
        }
      }
      if (isBar(r)) {
        const pos = decl(r, "position");
        if (pos !== undefined) expect(pos, `${r.media} ${r.selector}`).toBe("fixed");
        const bottom = decl(r, "bottom");
        if (bottom !== undefined) expect(bottom, `${r.media} ${r.selector}`).toBe("0");
        expect(decl(r, "display"), `${r.media} ${r.selector}`).not.toBe("none");
      }
      // --player-height may change per breakpoint, but never to zero or a non-length.
      const h = decl(r, "--player-height");
      if (h !== undefined) expect(h, r.media).toMatch(/^[1-9]\d*px$/);
    }
  });

  it("gives no content section position: fixed or a z-index above the bar", () => {
    const barZ = Number(decl(barRules.find((r) => r.media === "")!, "z-index"));
    expect(Number.isFinite(barZ)).toBe(true);
    for (const r of RULES) {
      if (isBar(r)) continue;
      expect(decl(r, "position"), `${r.selector}`).not.toBe("fixed");
      const z = decl(r, "z-index");
      if (z !== undefined) expect(Number(z), `${r.selector} z-index`).toBeLessThanOrEqual(barZ);
    }
    // Strictly below, so the bar always wins a tie-free comparison.
    for (const r of RULES) {
      if (isBar(r)) continue;
      const z = decl(r, "z-index");
      if (z !== undefined) expect(Number(z)).toBeLessThan(barZ);
    }
  });
});

describe("rendered page order", () => {
  it("places the footer after the Transcript and the Transmission_Log", () => {
    const stories = [1, 2].map((n) => ({ guid: `g${n}`, title: `Story ${n}`, script: `Script ${n}.` }));
    const episode: EpisodeJson = { generatedFor: "2026-01-03", selectedItemIds: ["g1", "g2"], stories };
    const entries: ArchiveEntryView[] = [
      { id: "2026-01-03", generatedFor: "2026-01-03", storyTitles: ["Story 1"], storyCount: 1, durationSeconds: 75, isSelected: true },
    ];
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
      whyListen: WEB_CONFIG.whyListen,
      bunker: WEB_CONFIG.bunker,
      footerLines: WEB_CONFIG.footerLines,
      listedEpisodes: entries,
      transmissionLogNote: "note", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
    };
    const html = renderPage({ kind: "published", episode }, text);
    const transcript = html.indexOf('id="transcript"');
    const log = html.indexOf('id="episodes"');
    const footer = html.indexOf("<footer");
    expect(transcript).toBeGreaterThanOrEqual(0);
    expect(log).toBeGreaterThanOrEqual(0);
    expect(footer).toBeGreaterThan(transcript);
    expect(footer).toBeGreaterThan(log);
    expect(html.indexOf("</footer>")).toBeGreaterThan(footer);
  });
});
