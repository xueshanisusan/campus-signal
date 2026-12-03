// Validates: Requirements 2.1, 2.2, 5.1
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { DATELINE_WORDS, PROPERTY_TEST_RUNS } from "../config/index.js";

import { OUTRO_TEXT, assembleScript, buildDateline, buildIntro } from "./assemble.js";

const ZONES = [
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Tokyo",
  "Asia/Kathmandu",
  "Australia/Sydney",
  "Pacific/Auckland",
  "Pacific/Kiritimati",
  "Pacific/Pago_Pago",
] as const;

const UNITS = [
  "", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth",
  "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth",
  "seventeenth", "eighteenth", "nineteenth",
];

/** Independent ordinal word for day 1..31. */
function ordinalWord(day: number): string {
  if (day < 20) return UNITS[day] ?? "";
  if (day === 20) return "twentieth";
  if (day === 30) return "thirtieth";
  const tens = day < 30 ? "twenty" : "thirty";
  return `${tens}-${UNITS[day % 10]}`;
}

/** Expected month name and day number of an instant in a zone, via Intl only. */
function zonedMonthAndDay(instant: Date, timeZone: string): { month: string; day: number } {
  const month = new Intl.DateTimeFormat("en-US", { timeZone, month: "long" }).format(instant);
  const day = Number(new Intl.DateTimeFormat("en-US", { timeZone, day: "numeric" }).format(instant));
  return { month, day };
}

const instantArb = fc.date({
  min: new Date("2000-01-01T00:00:00Z"),
  max: new Date("2099-12-31T23:59:59Z"),
  noInvalidDate: true,
});

describe("buildDateline properties", () => {
  // Feature: bunker-b12-style, Property 1: Dateline matches the zoned publication date
  it("Property 1: Dateline matches the zoned publication date", () => {
    fc.assert(
      fc.property(instantArb, fc.constantFrom(...ZONES), (instant, zone) => {
        const dateline = buildDateline(instant.toISOString(), zone);
        const { month, day } = zonedMonthAndDay(instant, zone);

        expect(dateline).toBe(`${month} ${ordinalWord(day)}.`);
        expect(dateline.trim().split(/\s+/).length).toBe(DATELINE_WORDS);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

describe("dateline ordering properties", () => {
  // Feature: bunker-b12-style, Property 2: Every story is preceded by its own Dateline in order
  it("Property 2: Every story is preceded by its own Dateline in order", () => {
    const scriptArb = fc
      .array(fc.string({ minLength: 1, maxLength: 12 }).filter((w) => w.trim().length > 0), {
        minLength: 1,
        maxLength: 20,
      })
      .map((words) => words.map((w) => w.trim()).join(" "));
    const storyArb = fc.record({ pubDate: instantArb.map((d) => d.toISOString()), script: scriptArb });

    fc.assert(
      fc.property(fc.array(storyArb, { minLength: 1, maxLength: 3 }), (stories) => {
        const intro = buildIntro({ survivorCount: stories.length as 1 | 2 | 3, coveredDates: [] });
        const script = assembleScript(
          intro,
          stories.map((s) => `${buildDateline(s.pubDate)} ${s.script}`),
          OUTRO_TEXT,
        );

        let cursor = script.indexOf(intro);
        expect(cursor).toBe(0);
        cursor += intro.length;
        for (const s of stories) {
          const expected = `${buildDateline(s.pubDate)} ${s.script}`;
          expect(script.startsWith(`\n\n${expected}`, cursor)).toBe(true);
          cursor += 2 + expected.length;
        }
        expect(script.slice(cursor)).toBe(`\n\n${OUTRO_TEXT}`);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});