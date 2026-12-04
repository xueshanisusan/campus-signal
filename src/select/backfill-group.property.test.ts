import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS } from "../config/index.js";
import type { FeedItem } from "../types.js";
import { groupIntoCandidates } from "./backfill-group.js";

const TZ = "America/New_York";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 10, 24, 15, 0, 0);

function localDate(ms: number): string {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const g = (t: string): string => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY;
}

const TODAY = localDate(NOW);

// Offsets in hours before NOW (negative = future), mixing boundaries and random values.
const offsetHours = fc.oneof(
  fc.constantFrom(-30, -1, 0, 1, 15, 16, 24, 39, 40, 24 * 30, 24 * 30 + 15, 24 * 31, 24 * 31 + 20),
  fc.integer({ min: -48, max: 24 * 45 }),
);

const itemArb: fc.Arbitrary<FeedItem> = fc.record({
  guid: fc.integer({ min: 0, max: 40 }).map((n) => `g${n}`),
  title: fc.constant("t"),
  pubDate: fc.oneof(
    { weight: 9, arbitrary: offsetHours.map((h) => new Date(NOW - h * HOUR).toUTCString()) },
    { weight: 1, arbitrary: fc.constant("not a date") },
  ),
  contentEncoded: fc.constant("body"),
});

const archivedDatesArb = fc
  .array(fc.integer({ min: 0, max: 45 }).map((d) => localDate(NOW - d * DAY)), { maxLength: 10 })
  .map((a) => new Set(a));

const excludedGuidsArb = fc
  .array(fc.integer({ min: 0, max: 40 }).map((n) => `g${n}`), { maxLength: 15 })
  .map((a) => new Set(a));

const latestPairArb = fc.option(
  fc.integer({ min: 0, max: 45 }).map((d) => localDate(NOW - d * DAY)),
  { nil: undefined },
);

describe("groupIntoCandidates exclusions and cutoffs", () => {
  // Feature: episode-archive, Property 4: Grouping excludes used guids and respects the age and archived-date cutoffs
  // **Validates: Requirements 5.3, 5.4, 5.5, 5.10**
  it("never returns excluded guids, archived dates, non-past dates, or dates beyond maxAgeDays", () => {
    fc.assert(
      fc.property(
        fc.array(itemArb, { maxLength: 40 }),
        excludedGuidsArb,
        archivedDatesArb,
        latestPairArb,
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 1, max: 6 }),
        (items, excludedGuids, archivedDates, latestPairDate, maxAgeDays, storyCountCap) => {
          const result = groupIntoCandidates({
            items,
            nowMs: NOW,
            campusTimezone: TZ,
            latestPairDate,
            excludedGuids,
            archivedDates,
            maxAgeDays,
            storyCountCap,
          });
          for (const c of result) {
            expect(archivedDates.has(c.date)).toBe(false);
            expect(c.date < TODAY).toBe(true);
            if (latestPairDate !== undefined) expect(c.date < latestPairDate).toBe(true);
            expect(dayNumber(TODAY) - dayNumber(c.date)).toBeLessThanOrEqual(maxAgeDays);
            for (const s of c.stories) expect(excludedGuids.has(s.guid)).toBe(false);
          }
        },
      ),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

describe("groupIntoCandidates story capping and order", () => {
  const DAY_START = Date.UTC(2026, 10, 20, 5, 0, 0); // 2026-11-20 00:00 America/New_York (EST)
  const SAME_DATE = "2026-11-20";

  // Few distinct minute slots so exact pubDate ties are common.
  const sameDayItems = fc
    .uniqueArray(fc.integer({ min: 0, max: 99 }), { minLength: 1, maxLength: 20 })
    .chain((ids) =>
      fc.tuple(
        ...ids.map((n) =>
          fc.integer({ min: 0, max: 5 }).map(
            (slot): FeedItem => ({
              guid: `g${n}`,
              title: "t",
              pubDate: new Date(DAY_START + slot * 4 * HOUR).toUTCString(),
              contentEncoded: "body",
            }),
          ),
        ),
      ),
    );

  // Feature: episode-archive, Property 5: Grouping caps and orders each Candidate's stories
  // **Validates: Requirements 5.6**
  it("caps at storyCountCap, orders newest first with lower guid on ties, all on the candidate date", () => {
    fc.assert(
      fc.property(sameDayItems, fc.integer({ min: 1, max: 8 }), (items, storyCountCap) => {
        const result = groupIntoCandidates({
          items,
          nowMs: NOW,
          campusTimezone: TZ,
          latestPairDate: undefined,
          excludedGuids: new Set(),
          archivedDates: new Set(),
          maxAgeDays: 40,
          storyCountCap,
        });
        expect(result).toHaveLength(1);
        const candidate = result[0]!;
        expect(candidate.date).toBe(SAME_DATE);
        expect(candidate.stories.length).toBe(Math.min(storyCountCap, items.length));
        expect(candidate.stories.length).toBeLessThanOrEqual(storyCountCap);

        const expected = [...items]
          .sort((a, b) => {
            const d = Date.parse(b.pubDate) - Date.parse(a.pubDate);
            if (d !== 0) return d;
            return a.guid < b.guid ? -1 : a.guid > b.guid ? 1 : 0;
          })
          .slice(0, storyCountCap)
          .map((s) => s.guid);
        expect(candidate.stories.map((s) => s.guid)).toEqual(expected);

        for (const s of candidate.stories) expect(localDate(Date.parse(s.pubDate))).toBe(candidate.date);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

describe("groupIntoCandidates date order", () => {
  // Feature: episode-archive, Property 6: Candidate_Dates are listed newest first
  // **Validates: Requirements 5.7, 1.4**
  it("returns dates strictly descending, so sorted newest first with no duplicates", () => {
    fc.assert(
      fc.property(
        fc.array(itemArb, { maxLength: 40 }),
        excludedGuidsArb,
        archivedDatesArb,
        latestPairArb,
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 1, max: 6 }),
        (items, excludedGuids, archivedDates, latestPairDate, maxAgeDays, storyCountCap) => {
          const result = groupIntoCandidates({
            items,
            nowMs: NOW,
            campusTimezone: TZ,
            latestPairDate,
            excludedGuids,
            archivedDates,
            maxAgeDays,
            storyCountCap,
          });
          const dates = result.map((c) => c.date);
          expect(new Set(dates).size).toBe(dates.length);
          for (let i = 1; i < dates.length; i++) {
            expect(dates[i - 1]! > dates[i]!).toBe(true);
          }
        },
      ),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
