import { describe, expect, it } from "vitest";
import { WEB_CONFIG } from "../config/index.js";
import type { EpisodeJson } from "../publish/episode-json.js";
import { renderPage } from "./render.js";

const TEXT = {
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

const EPISODE: EpisodeJson = {
  generatedFor: "2026-11-24",
  selectedItemIds: ["a", "b"],
  stories: [
    { guid: "a", title: "First story", script: "First script body." },
    { guid: "b", title: "Second story", script: "Second script body." },
  ],
};

const published = (episode: EpisodeJson = EPISODE): string =>
  renderPage({ kind: "published", episode }, TEXT);

describe("renderPage published", () => {
  it("renders a <script>alert(1)</script> script body as escaped text, not an element (14.5)", () => {
    const html = published({
      ...EPISODE,
      stories: [{ guid: "x", title: "T", script: "<script>alert(1)</script>" }],
    });
    expect(html.replace('<script defer src="/player.js">', "")).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("puts the audio element in the fixed player bar before the transcript, which is inside <main> (21.8, 21.12)", () => {
    const html = published();
    const mainStart = html.indexOf("<main");
    const mainEnd = html.indexOf("</main>");
    const audio = html.indexOf("<audio");
    const transcript = html.indexOf("<h2>");
    expect(mainStart).toBeGreaterThanOrEqual(0);
    expect(html.indexOf('class="player-bar" id="player"')).toBeLessThan(audio);
    expect(audio).toBeLessThan(mainStart);
    expect(transcript).toBeGreaterThan(audio);
    expect(html.indexOf("</audio>")).toBeLessThan(transcript);
    expect(transcript).toBeLessThan(mainEnd);
    expect(html.lastIndexOf("</p>")).toBeLessThan(mainEnd);
  });

  it('sets preload="metadata" and lang="en" (2.4, 1.3)', () => {
    const html = published();
    expect(html).toContain('preload="metadata"');
    expect(html).toContain('<html lang="en"');
  });

  it("puts a fallback link to the MP3 inside <audio> (2.9)", () => {
    const html = published();
    const open = html.indexOf("<audio");
    const close = html.indexOf("</audio>");
    const link = html.indexOf('<a href="/episode.mp3"');
    expect(link).toBeGreaterThan(open);
    expect(link).toBeLessThan(close);
  });

  it("has no external resource, <style>, <script or tabindex (1.4, 1.5, 1.6, 2.10)", () => {
    const html = published();
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toContain("<style");
    expect(html).not.toMatch(/<script(?![^>]*\ssrc="\/player\.js")/);
    expect(html).not.toContain("tabindex");
  });
});

const PHONE_LIKE = /\d{3}[-. ]\d{3,4}[-. ]\d{4}/;

describe("renderPage forbidden content and accessibility (2.8, 2.9, 13.2, 13.3, 13.6, 6.4, 6.13)", () => {
  it("has no .wav, data-src, <form, http:// or https://", () => {
    for (const html of [published(), renderPage({ kind: "empty" }, TEXT)]) {
      expect(html).not.toContain(".wav");
      expect(html).not.toContain("data-src");
      expect(html).not.toContain("<form");
      expect(html).not.toContain("http://");
      expect(html).not.toContain("https://");
    }
  });

  it("hides the Ticker from assistive technology", () => {
    expect(published()).toMatch(/<div class="ticker"[^>]*aria-hidden="true"/);
  });

  it("hides the Decorative_Layer (scene and dashboard) from assistive technology", () => {
    const html = published();
    expect(html).toMatch(/<div class="scene"[^>]*aria-hidden="true"/);
    expect(html).toMatch(/<div class="dash"[^>]*aria-hidden="true"/);
  });

  it("contains no phone number in the published or empty page", () => {
    for (const html of [published(), renderPage({ kind: "empty" }, TEXT)]) {
      expect(html.toLowerCase()).not.toContain("tel:");
      // Decorative SVG path data is dense with numbers; check everything else.
      expect(html.replace(/<svg[\s\S]*?<\/svg>/g, "")).not.toMatch(PHONE_LIKE);
    }
  });

  it("keeps the Transcript out of <details>, with every story <h2> inside <main>", () => {
    const html = published();
    expect(html).not.toContain("<details");
    const mainStart = html.indexOf("<main");
    const mainEnd = html.indexOf("</main>");
    const h2s = [...html.matchAll(/<h2[ >]/g)].map((m) => m.index ?? -1);
    expect(h2s.length).toBe(EPISODE.stories.length + 1); // plus the Team section heading
    for (const i of h2s) {
      expect(i).toBeGreaterThan(mainStart);
      expect(i).toBeLessThan(mainEnd);
    }
  });
});

describe("renderPage empty", () => {
  it("contains the Empty_State_Message and no <audio> (3.1)", () => {
    const html = renderPage({ kind: "empty" }, TEXT);
    expect(html).toContain(WEB_CONFIG.emptyStateMessage);
    expect(html).not.toContain("<audio");
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toContain("<script");
  });
});

describe("renderPage brand heading", () => {
  const strip = (s: string): string => s.replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, "").replace(/<[^>]+>/g, "");
  it("builds the neon h1 from brand.title; accessible name reads once; campus name in the pill", () => {
    for (const html of [published(), renderPage({ kind: "empty" }, TEXT)]) {
      const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "";
      expect(h1).toContain('<span class="the">The Campus</span>');
      expect(h1).toContain('<span class="lit">Sign</span><span class="al"><span class="al-dark">al</span><span class="al-lit lit" aria-hidden="true">al</span>');
      expect(strip(h1)).toBe("The Campus Signal");
      expect(html).toContain(`<title>The Campus Signal</title>`);
      expect(html).toContain(`<span class="pill">${WEB_CONFIG.brand.outletName} · <span class="freq">`);
      expect(html).toContain("CAMPUS SIGNAL</text>");
    }
  });
  it("falls back to a plain escaped title when the last word is short", () => {
    const html = renderPage({ kind: "empty" }, { ...TEXT, brand: { ...TEXT.brand, title: "A <b>" } });
    expect(html).toContain('<h1 class="title"><span class="sign lit">A &lt;b&gt;</span></h1>');
  });
});
