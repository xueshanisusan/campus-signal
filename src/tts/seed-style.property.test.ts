// Feature: bunker-b12-style, Property 3: Seed wrapper preserves the spoken words
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS, SEED_STYLE_DIRECTION, SEED_STYLE_ENDING } from "../config/index.js";

import { wrapSeedInput } from "./seed-style.js";

const words = (text: string): string[] => text.split(/\s+/).filter((w) => w.length > 0);

const scriptArb = fc.array(
  fc.tuple(
    fc.string({ unit: "grapheme-ascii", minLength: 0, maxLength: 12 }),
    fc.constantFrom(" ", "  ", "\n", "\t", "\r\n", " \n "),
  ),
  { maxLength: 40 },
).map((parts) => parts.map(([w, sep]) => w + sep).join(""));

describe("Feature: bunker-b12-style, Property 3: Seed wrapper preserves the spoken words", () => {
  /** **Validates: Requirements 4.1, 4.2** */
  it("starts with the direction, ends with the ending, and keeps the script words in the Announcer line", () => {
    fc.assert(
      fc.property(scriptArb, (script) => {
        const wrapped = wrapSeedInput(script);
        expect(wrapped.startsWith(SEED_STYLE_DIRECTION)).toBe(true);
        expect(wrapped.endsWith(SEED_STYLE_ENDING)).toBe(true);

        const open = '\n\nAnnouncer: "';
        const close = `"\n\n${SEED_STYLE_ENDING}`;
        const start = wrapped.indexOf(open, SEED_STYLE_DIRECTION.length - 2);
        expect(start).toBeGreaterThanOrEqual(0);
        const end = wrapped.length - close.length;
        expect(wrapped.slice(end)).toBe(close);
        const inside = wrapped.slice(start + open.length, end);
        expect(words(inside)).toEqual(words(script));
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
