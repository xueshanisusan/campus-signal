import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WEB_CONFIG } from "../../config/index.js";
import type { EpisodeJson } from "../../publish/episode-json.js";
import { renderPage } from "../render.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLAYER_JS = readFileSync(join(HERE, "player.js"), "utf8");
const SIGNAL_CSS = readFileSync(join(HERE, "signal.css"), "utf8");

const TEXT = {
  brand: WEB_CONFIG.brand,
  pageTitle: WEB_CONFIG.pageTitle,
  emptyStateMessage: WEB_CONFIG.emptyStateMessage,
  audioLabel: WEB_CONFIG.audioLabel,
  extraSections: WEB_CONFIG.extraSections,
};

const EPISODE: EpisodeJson = {
  generatedFor: "2026-11-24",
  selectedItemIds: ["a", "b"],
  stories: [
    { guid: "a", title: "First story", script: "First script body." },
    { guid: "b", title: "Second story", script: "Second script body." },
  ],
};

const PAGES: ReadonlyArray<readonly [string, string]> = [
  ["published page", renderPage({ kind: "published", episode: EPISODE }, TEXT)],
  ["empty page", renderPage({ kind: "empty" }, TEXT)],
];

const stripJsComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("player.js static scan (5.5, 7.9, 7.11)", () => {
  const code = stripJsComments(PLAYER_JS);

  it.each([
    "eval(",
    "new Function(",
    "document.write(",
    "fetch(",
    "XMLHttpRequest",
    "WebSocket",
    "sendBeacon",
  ])("does not contain %s", (needle) => {
    expect(code).not.toContain(needle);
  });

  it("never assigns innerHTML", () => {
    expect(code).not.toMatch(/innerHTML\s*=/);
  });

  it("has no top-level declaration outside the single IIFE", () => {
    const lines = code.split("\n").filter((line) => line.trim() !== "");
    const topLevel = lines.filter((line) => !/^\s/.test(line));
    expect(topLevel).toEqual(["(function () {", "})();"]);
  });
});

describe("signal.css static scan (8.5, 8.6)", () => {
  it("has no @font-face", () => {
    expect(SIGNAL_CSS).not.toContain("@font-face");
  });

  it("has no external url()", () => {
    for (const match of SIGNAL_CSS.matchAll(/url\(\s*([^)]*)\)/gi)) {
      const target = (match[1] ?? "").replace(/^["']|["']$/g, "").trim();
      expect(target.startsWith("#") || target.startsWith("data:")).toBe(true);
    }
  });

  it("has no http:// or https://", () => {
    expect(SIGNAL_CSS).not.toMatch(/https?:\/\//);
  });
});

describe.each(PAGES)("%s static scan (6.8, 8.5, 8.6)", (_name, html) => {
  it("has no @font-face, external url(), http:// or https://", () => {
    expect(html).not.toContain("@font-face");
    expect(html).not.toMatch(/url\(\s*["']?(?:https?:)?\/\//i);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("has no tabindex above 0", () => {
    for (const match of html.matchAll(/tabindex\s*=\s*["']?(-?\d+)/gi)) {
      expect(Number(match[1])).toBeLessThanOrEqual(0);
    }
  });
});
