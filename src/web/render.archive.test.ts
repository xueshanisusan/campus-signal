// Validates: Requirements 7.4, 10.2, 12.2, 12.4, 13.7, 13.8, 13.11, 13.12, 14.4, 14.7, 15.7, 17.1, 17.2, 17.3,
// 21.2, 21.3, 21.5, 21.6, 21.7, 21.8, 21.10, 21.11, 21.12
import { describe, it, expect } from "vitest";
import {
  BRAND_FREQUENCY_FICTIONAL_MARKER,
  BRAND_FREQUENCY_LABEL,
  FICTIONAL_TEAM,
  INTRO_HEAD_VARIANTS,
  NAV_LINKS,
  OUTRO_VARIANTS,
  WEB_CONFIG,
  formatFrequencyDisclaimer,
  formatTransmissionLogNote,
} from "../config/index.js";
import { SEED_STYLE_DIRECTION, SEED_STYLE_ENDING } from "../config/seed-style.js";
import type { EpisodeJson } from "../publish/episode-json.js";
import { renderJoinPanel, renderPage, type ArchiveEntryView, type PageText } from "./render.js";

const EPISODE: EpisodeJson = {
  generatedFor: "2026-01-03",
  selectedItemIds: ["a", "b"],
  stories: [
    { guid: "a", title: "First story", script: "The first script." },
    { guid: "b", title: "Second story", script: "The second script." },
  ],
};

const ENTRIES: ArchiveEntryView[] = [
  { id: "2026-01-03", generatedFor: "2026-01-03", storyTitles: ["First story"], storyCount: 1, durationSeconds: 75, isSelected: true },
  { id: "2026-01-02", generatedFor: "2026-01-02", storyTitles: ["Older story"], storyCount: 1, durationSeconds: 80, isSelected: false },
];

function textWith(listedEpisodes: readonly ArchiveEntryView[], frequencyLabel: string = BRAND_FREQUENCY_LABEL): PageText {
  return {
    brand: { ...WEB_CONFIG.brand, frequencyLabel },
    pageTitle: WEB_CONFIG.pageTitle,
    emptyStateMessage: WEB_CONFIG.emptyStateMessage,
    audioLabel: WEB_CONFIG.audioLabel,
    extraSections: [],
    navLinks: WEB_CONFIG.navLinks,
    team: WEB_CONFIG.team,
    teamNote: WEB_CONFIG.teamNote,
    joinPanelText: WEB_CONFIG.joinPanelText,
    heroTags: WEB_CONFIG.heroTags,
    whyListen: WEB_CONFIG.whyListen,
    bunker: WEB_CONFIG.bunker,
    footerLines: [...WEB_CONFIG.footerLines.filter((l) => !l.startsWith("The frequency ")), formatFrequencyDisclaimer(frequencyLabel)].filter(
      (l) => l !== "",
    ),
    listedEpisodes,
    transmissionLogNote: formatTransmissionLogNote(listedEpisodes.length), notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
  };
}

const full = renderPage({ kind: "published", episode: EPISODE }, textWith(ENTRIES));
const noLog = renderPage({ kind: "published", episode: EPISODE }, textWith([]));
const noFreq = renderPage({ kind: "published", episode: EPISODE }, textWith(ENTRIES, ""));
const empty = renderPage({ kind: "empty" }, textWith(ENTRIES));

const count = (html: string, needle: string): number => html.split(needle).length - 1;
/** Visible text: scripts, SVG artwork and tags removed. */
const textOf = (html: string): string =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const between = (html: string, from: string, to: string): string => {
  const a = html.indexOf(from);
  expect(a).toBeGreaterThanOrEqual(0);
  const b = html.indexOf(to, a + from.length);
  expect(b).toBeGreaterThan(a);
  return html.slice(a, b);
};
const idsOf = (html: string): Set<string> => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1] ?? ""));
const FREQ_SHAPE = `<span class="freq">${BRAND_FREQUENCY_LABEL}</span> <span class="freq-note">${BRAND_FREQUENCY_FICTIONAL_MARKER}</span>`;

describe("heading and audio structure", () => {
  it("has one h1, no skipped heading level, one audio (17.1, 11.1)", () => {
    for (const html of [full, noLog, noFreq, empty]) {
      expect(count(html, "<h1")).toBe(1);
      const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
      expect(levels[0]).toBe(1);
      levels.forEach((lv, i) => {
        if (i > 0) expect(lv).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1);
      });
    }
    expect(count(full, "<audio")).toBe(1);
  });

  it("uses h2 for each section and h3 for cards, members and the Join_Panel (17.1)", () => {
    const h2 = [...full.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
    for (const heading of ["Transmission Log", WEB_CONFIG.whyListen.heading, "Broadcast Team", WEB_CONFIG.bunker.heading]) {
      expect(h2).toContain(heading);
    }
    expect(count(full, "<h3>")).toBe(WEB_CONFIG.whyListen.cards.length + WEB_CONFIG.team.length + 1);
  });
});

describe("section order and decorative artwork", () => {
  it("renders sections in Design_Source order (12.2)", () => {
    const marks = ['class="topbar"', 'id="hero"', 'id="ticker"', 'id="episodes"', 'id="why"', 'id="team"', 'id="bunker"', 'class="foot"'];
    const positions = marks.map((m) => full.indexOf(m));
    positions.forEach((p) => expect(p).toBeGreaterThanOrEqual(0));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("puts every <svg> inside an aria-hidden container (12.4, 17.3)", () => {
    const voids = new Set(["meta", "link", "br", "img", "input", "hr"]);
    const stack: boolean[] = [];
    let svgCount = 0;
    for (const m of full.matchAll(/<(\/?)([A-Za-z][\w-]*)([^>]*)>/g)) {
      const [, close, name = "", attrs = ""] = m;
      if (close === "/") {
        stack.pop();
        continue;
      }
      const hidden = /aria-hidden="true"/.test(attrs);
      if (name === "svg") {
        svgCount += 1;
        expect(hidden || stack.some(Boolean)).toBe(true);
      }
      if (voids.has(name.toLowerCase()) || attrs.endsWith("/")) continue;
      stack.push(hidden);
    }
    expect(svgCount).toBeGreaterThan(0);
    for (const area of ['class="bunker-art" aria-hidden="true"', 'class="foot-art" aria-hidden="true"', 'class="join-field" aria-hidden="true"']) {
      expect(full).toContain(area);
    }
  });
});

describe("no form, input or mail handling (15.7)", () => {
  it.each(["<form", "<input", 'type="email"', "mailto:", "autocomplete", "<button", "<textarea", "<select", "tabindex"])(
    "contains no %s",
    (needle) => {
      for (const html of [full, noLog, empty]) expect(html.toLowerCase()).not.toContain(needle);
    },
  );
});

describe("Design_Source text that Requirements 13 to 15 replace (13.11, 13.12)", () => {
  const REPLACED = [
    "Campus Public Radio",
    "All the news that's fit to survive.",
    "Your campus, sealed for your protection.",
    "New every Tuesday",
    "No ads · No brakes",
    "Five most recent broadcasts",
    "tap to listen",
    "Please stand by",
    "The only news source I trust while queued for rations.",
    "The Lower Deck Gazette",
    "One transmission each Tuesday, the moment the sirens stop. No spam. No surface mail.",
    "Campus email",
    "Transmit",
    "We will never share your frequency. Unsubscribe by filing form 12-B.",
    "Sanctioned by the Office of Student Morale",
    "Fact-checked",
    "Every claim verified by two editors and one very tired owl.",
    "Sealed &amp; sanitary",
    "Recorded in a sealed studio. No outside air, no outside opinions.",
    "Free forever",
    "No paywall, no sponsor reads, no rations required. Ever.",
    "Two voices, one front seat",
    "Tina Vance",
    "Gus Holt",
    "Editor-in-Chief",
    "Has read every issue since 2077. Will correct your grammar mid-sentence.",
    "Knows where the bodies are buried.",
    "Our studio · Sub-Level 3",
    "Forty feet beneath the Student Union",
    "Our signal reaches every dorm, lab, and unauthorized rooftop.",
    "1 reactor + 2 hamsters",
    "Please don't",
    "a student production of the Campus Broadcasting Division",
    "not liable for spontaneous mutation",
    "Audience discretion advised: contains news.",
    "© 2077 Campus Broadcasting",
    "All frequencies reserved",
    "Dean approves wrist-radio charging stations",
    "Soda fountain reopens",
    "Squirrel population",
    "Select a transmission",
    "Play Episode 12",
  ];

  it.each(REPLACED)("page does not contain %j", (sentence) => {
    for (const html of [full, noLog, noFreq, empty]) expect(html).not.toContain(sentence);
  });
});

describe("no outlet name and no unsupported claims (13.7, 13.8)", () => {
  const visible = textOf(full) + " " + textOf(empty);

  it("names no outlet", () => {
    expect(visible).not.toMatch(/\bMIT\b|news\.mit|MIT News|Lower Deck|Gazette/i);
  });

  it("makes no claim about editors, listeners, ratings, awards, locations, schedule or price", () => {
    const banned = [
      /\beditors?\b/i,
      /fact-?check/i,
      /\blisteners?\b/i,
      /\bratings?\b|\bstars?\b|★/i,
      /\bawards?\b|award-winning/i,
      /\breactor\b|\bpower source\b|\bhamsters?\b/i,
      /\d+\s*mi\b|\bmiles?\b|\brange\b/i,
      /every (monday|tuesday|wednesday|thursday|friday|saturday|sunday|day|week|morning)/i,
      /free forever/i,
      /student production/i,
      /beneath the|sub-level/i,
    ];
    for (const re of banned) expect(visible).not.toMatch(re);
  });

  it("refers to the news source only as 'from around <short name>'", () => {
    expect(visible).toContain("from around");
  });
});

describe("frequency label (21.2, 21.3, 21.5, 21.6)", () => {
  it("shows the label with a visible marker in the top bar, hero pill and player bar", () => {
    const topbar = between(full, '<header class="topbar">', "</header>");
    const pill = between(full, '<span class="pill">', "<h1");
    const bar = between(full, '<div class="player-bar"', "<audio");
    for (const region of [topbar, pill, bar]) expect(region).toContain(FREQ_SHAPE);
    expect(count(full, 'class="freq-note"')).toBe(3);
    expect(count(full, BRAND_FREQUENCY_LABEL)).toBe(4); // three labels plus the footer sentence
  });

  it("omits the label and its marker everywhere when the label is empty", () => {
    expect(noFreq).not.toContain('class="freq"');
    expect(noFreq).not.toContain('class="freq-note"');
    expect(noFreq).not.toContain("101.5");
    expect(noFreq).not.toMatch(/\bFM\b/);
    expect(noFreq).not.toContain("The frequency");
  });

  it("shows no other frequency number or range", () => {
    for (const html of [full, noLog, empty]) {
      const text = textOf(html);
      const numbers = [...text.matchAll(/\b\d{2,3}\.\d\b/g)].map((m) => m[0]);
      expect(numbers.every((n) => n === "101.5")).toBe(true);
      expect(text).not.toMatch(/\b12\s*mi\b/);
      expect(text).not.toMatch(/\b\d+(\.\d+)?\s*(MHz|kHz)\b/i);
    }
    expect(count(textOf(noLog), "FM")).toBe(4);
  });

  it("states in the footer that the frequency is fictional", () => {
    const foot = between(full, '<footer class="foot">', "</footer>");
    expect(foot).toContain(formatFrequencyDisclaimer());
    expect(foot).toContain("fictional");
  });
});

describe("testimonial dropped (21.7)", () => {
  it("has no monitor frame, quote, attribution or star rating", () => {
    for (const html of [full, noLog, empty]) {
      expect(html).not.toMatch(/monitor|blockquote|<cite|standby|stand by|rations|Lower Deck Gazette|★|stars?\b/i);
    }
  });

  it("keeps only the Join_Panel in the side column", () => {
    const open = '<div class="log-side" id="log-side">';
    const close = "</div></div></div></section>";
    const start = full.indexOf(open) + open.length;
    const inner = full.slice(start, full.indexOf(close, start) + "</div>".length - "</div>".length);
    expect(inner).toBe(renderJoinPanel(WEB_CONFIG.joinPanelText));
  });
});

describe("navigation (21.10, 21.11)", () => {
  const navOf = (html: string): { label: string; href: string }[] =>
    [...between(html, '<nav class="nav"', "</nav>").matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)].map((m) => ({
      href: m[1] ?? "",
      label: m[2] ?? "",
    }));

  it("has anchors to existing ids with the config labels", () => {
    const links = navOf(full);
    expect(links).toEqual(NAV_LINKS.map((l) => ({ href: l.href, label: l.label })));
    const ids = idsOf(full);
    for (const l of links) {
      expect(l.href.startsWith("#")).toBe(true);
      expect(ids.has(l.href.slice(1))).toBe(true);
    }
  });

  it("omits the link whose section is omitted", () => {
    const ids = idsOf(noLog);
    expect(ids.has("episodes")).toBe(false);
    const hrefs = navOf(noLog).map((l) => l.href);
    expect(hrefs).not.toContain("#episodes");
    expect(hrefs).not.toContain("#join");
    expect(hrefs).toContain("#team");
    for (const h of hrefs) expect(ids.has(h.slice(1))).toBe(true);
  });

  it("has no top-bar link to another page, another origin or /episode.json", () => {
    for (const html of [full, noLog, noFreq]) {
      const topbar = between(html, '<header class="topbar">', "</header>");
      const hrefs = [...topbar.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1] ?? "");
      for (const h of hrefs) {
        expect(h.startsWith("#")).toBe(true);
        expect(h).not.toMatch(/^[a-z]+:|\/\/|episode\.json/i);
      }
    }
  });
});

describe("player bar and document order (21.8, 21.12)", () => {
  it("holds the single audio inside .player-bar", () => {
    const bar = between(full, '<div class="player-bar"', 'id="announcer"');
    expect(count(bar, "<audio")).toBe(1);
    expect(count(full, "<audio")).toBe(1);
  });

  it("orders nav, player bar, Transmission_Log links and Transcript", () => {
    const nav = full.indexOf('<nav class="nav"');
    const bar = full.indexOf('class="player-bar"');
    const audio = full.indexOf("<audio");
    const log = full.indexOf('id="episodes"');
    const firstLink = full.indexOf('class="log-link"');
    const transcript = full.indexOf('id="transcript"');
    expect(nav).toBeGreaterThanOrEqual(0);
    expect(nav).toBeLessThan(bar);
    expect(bar).toBeLessThan(audio);
    expect(audio).toBeLessThan(log);
    expect(audio).toBeLessThan(firstLink);
    expect(audio).toBeLessThan(transcript);
  });

  it("renders the log links as native links, no button, data-src or .wav (10.2)", () => {
    expect(full).toContain('href="/episodes/2026-01-03/"');
    expect(full).not.toMatch(/data-src|\.wav|<button/);
  });
});

describe("Team section and empty state (14.4, 14.7, 7.4)", () => {
  it("shows the visible fictional-characters note inside the Team section", () => {
    const team = between(full, '<section class="team" id="team">', "</section>");
    expect(team).toContain(`<p class="team-note">${WEB_CONFIG.teamNote}</p>`);
    expect(team).toMatch(/fictional/i);
    for (const m of FICTIONAL_TEAM) expect(team).toContain(m.name);
  });

  it("omits the log and its heading when no episode is listed", () => {
    for (const html of [noLog, empty]) {
      expect(html).not.toContain('id="episodes"');
      expect(html).not.toContain("Transmission Log");
      expect(html).not.toContain('class="log-link"');
    }
  });

  it("keeps Fictional_Team names out of the spoken templates", () => {
    const templates = [...INTRO_HEAD_VARIANTS, ...OUTRO_VARIANTS, SEED_STYLE_DIRECTION, SEED_STYLE_ENDING];
    for (const t of templates) {
      for (const m of FICTIONAL_TEAM) {
        expect(t.toLowerCase()).not.toContain(m.name.toLowerCase());
        for (const part of m.name.split(/\s+/).filter((p) => p.length > 3)) expect(t.toLowerCase()).not.toContain(part.toLowerCase());
      }
    }
  });
});
