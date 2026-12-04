// Feature: episode-archive, Property 7: Transmission_Log entry count and order
// **Validates: Requirements 10.1, 7.2, 7.4**
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { ARCHIVE_LIST_SIZE, PROPERTY_TEST_RUNS, WEB_CONFIG } from "../config/index.js";

import type { EpisodeJson } from "../publish/episode-json.js";
import { escapeHtml, initialsOf, renderPage, type ArchiveEntryView, type PageText } from "./render.js";

const EPISODE: EpisodeJson = {
  generatedFor: "2026-11-24",
  selectedItemIds: ["a"],
  stories: [{ guid: "a", title: "Title", script: "Script." }],
};

const textWith = (listedEpisodes: readonly ArchiveEntryView[]): PageText => ({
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
  transmissionLogNote: "note", notFoundMessage: WEB_CONFIG.notFoundMessage, notFoundHomeLabel: WEB_CONFIG.notFoundHomeLabel,
});

const dateArb = fc
  .date({ min: new Date("2020-01-01T00:00:00Z"), max: new Date("2030-12-31T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

/** 0 to 12 views with distinct ids, sorted newest first (the order the loader supplies). */
const viewsArb: fc.Arbitrary<ArchiveEntryView[]> = fc
  .uniqueArray(dateArb, { minLength: 0, maxLength: 12 })
  .chain((ids) =>
    fc.tuple(
      ...ids.map((id) =>
        fc
          .record({
            storyTitles: fc.array(fc.string({ maxLength: 10 }), { maxLength: 3 }),
            storyCount: fc.integer({ min: 1, max: 5 }),
            durationSeconds: fc.integer({ min: 60, max: 120 }),
          })
          .map((r): ArchiveEntryView => ({ id, generatedFor: id, isSelected: false, ...r })),
      ),
    ),
  )
  .map((views) => [...views].sort((a, b) => (a.generatedFor < b.generatedFor ? 1 : -1)));

const hrefsOf = (html: string): string[] =>
  [...html.matchAll(/<li class="log-entry"><a class="log-link" href="([^"]*)"/g)].map((m) => m[1] ?? "");

describe("Page_Renderer Transmission_Log", () => {
  it("renders min(ARCHIVE_LIST_SIZE, count) entries newest-first, and no section when empty", () => {
    fc.assert(
      fc.property(viewsArb, (views) => {
        const html = renderPage({ kind: "published", episode: EPISODE }, textWith(views));
        const expected = views.slice(0, ARCHIVE_LIST_SIZE).map((v) => `/episodes/${v.id}/`);

        expect(html.split('class="log-entry"').length - 1).toBe(Math.min(ARCHIVE_LIST_SIZE, views.length));
        expect(hrefsOf(html)).toEqual(expected);

        if (views.length === 0) {
          expect(html).not.toContain('id="episodes"');
          expect(html).not.toContain("<h2>Transmission Log</h2>");
        } else {
          expect(html).toContain('id="episodes"');
          expect(html).toContain("<h2>Transmission Log</h2>");
        }
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

// Feature: episode-archive, Property 8: Transmission_Log selection marking is exclusive
// **Validates: Requirements 10.5**
describe("Page_Renderer Transmission_Log selection marking", () => {
  it("marks aria-current=true on exactly the selected entry's link and no other", () => {
    fc.assert(
      fc.property(viewsArb, fc.nat({ max: 12 }), fc.boolean(), (views, pick, selectOne) => {
        const selectedIndex = selectOne && views.length > 0 ? pick % views.length : -1;
        const marked = views.map((v, i) => ({ ...v, isSelected: i === selectedIndex }));
        const html = renderPage({ kind: "published", episode: EPISODE }, textWith(marked));

        const links = [...html.matchAll(/<li class="log-entry"><a class="log-link"([^>]*)>/g)].map((m) => m[1] ?? "");
        const shown = marked.slice(0, ARCHIVE_LIST_SIZE);
        expect(links).toHaveLength(shown.length);

        links.forEach((attrs, i) => {
          const isCurrent = attrs.includes('aria-current="true"');
          expect(isCurrent).toBe(i === selectedIndex);
          expect(attrs).toContain(`href="/episodes/${shown[i]?.id ?? ""}/"`);
        });
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

// Feature: episode-archive, Property 9: Transmission_Log and Team rendering escape all dynamic text
// **Validates: Requirements 10.7, 13.1**
const SPECIAL = ["<", ">", "&", '"', "'"] as const;

/** Text mixing letters with the five HTML-significant characters. */
const hostileArb = fc
  .array(fc.oneof(fc.constantFrom(...SPECIAL), fc.constantFrom("a", "B", " ", "z", "<b>", "&amp;", "</li>")), {
    minLength: 1,
    maxLength: 12,
  })
  .map((parts) => parts.join(""));

/** Replaces each HTML-significant character with a plain letter, keeping the same shape. */
const neutralize = (s: string): string => s.replace(/[<>&"']/g, "x");

const entryArb: fc.Arbitrary<ArchiveEntryView> = fc.record({
  id: dateArb,
  storyTitles: fc.array(hostileArb, { maxLength: 3 }),
  storyCount: fc.integer({ min: 1, max: 5 }),
  durationSeconds: fc.integer({ min: 60, max: 120 }),
  isSelected: fc.boolean(),
}).map((r): ArchiveEntryView => ({ ...r, generatedFor: r.id }));

const memberArb = fc.record({ name: hostileArb, role: hostileArb, bio: hostileArb });

/** Counts raw special characters left after removing the five valid entities. */
const rawCounts = (html: string): Record<string, number> => {
  const bare = html.replace(/&(?:amp|lt|gt|quot|#39);/g, "");
  return Object.fromEntries(SPECIAL.map((c) => [c, bare.split(c).length - 1]));
};

describe("Page_Renderer escaping of Transmission_Log and Team", () => {
  it("adds no unescaped <, >, &, \" or ' beyond the template's own markup", () => {
    fc.assert(
      fc.property(
        fc.array(entryArb, { minLength: 1, maxLength: 5 }),
        fc.array(memberArb, { minLength: 1, maxLength: 4 }),
        (entries, team) => {
          const render = (e: readonly ArchiveEntryView[], t: PageText["team"]): string =>
            renderPage({ kind: "published", episode: EPISODE }, { ...textWith(e), team: t });

          const html = render(entries, team);
          const baseline = render(
            entries.map((e) => ({ ...e, storyTitles: e.storyTitles.map(neutralize) })),
            team.map((m) => ({ name: neutralize(m.name), role: neutralize(m.role), bio: neutralize(m.bio) })),
          );

          // Same structure with hostile characters made inert: raw counts must be identical.
          expect(rawCounts(html)).toEqual(rawCounts(baseline));

          // Every dynamic value appears in its escaped form.
          for (const e of entries) for (const t of e.storyTitles) expect(html).toContain(escapeHtml(t));
          for (const m of team) {
            expect(html).toContain(escapeHtml(m.name));
            expect(html).toContain(escapeHtml(m.role));
            expect(html).toContain(escapeHtml(m.bio));
          }
        },
      ),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

// Feature: episode-archive, Property 10: Team section member count and initials track config
// **Validates: Requirements 14.8, 14.9**
/** A name of one to three words made of letters, so initials need no escaping. */
const nameArb = fc
  .array(fc.stringMatching(/^[A-Za-z]{1,8}$/), { minLength: 1, maxLength: 3 })
  .map((words) => words.join(" "));

const teamArb = fc.array(
  fc.record({ name: nameArb, role: fc.stringMatching(/^[A-Za-z ]{1,10}$/), bio: fc.stringMatching(/^[A-Za-z ]{1,20}$/) }),
  { minLength: 1, maxLength: 6 },
);

describe("Page_Renderer Team section", () => {
  it("renders one <h3> per member and each member's initials equal initialsOf(name)", () => {
    fc.assert(
      fc.property(teamArb, (team) => {
        const html = renderPage({ kind: "published", episode: EPISODE }, { ...textWith([]), team });
        const start = html.indexOf('<section class="team" id="team">');
        expect(start).toBeGreaterThanOrEqual(0);
        const end = html.indexOf("</section>", start);
        const section = html.slice(start, end);

        expect(section.split("<h3>").length - 1).toBe(team.length);

        const initials = [...section.matchAll(/<span class="avatar" aria-hidden="true">([^<]*)<\/span>/g)].map(
          (m) => m[1] ?? "",
        );
        expect(initials).toEqual(team.map((m) => initialsOf(m.name)));
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
