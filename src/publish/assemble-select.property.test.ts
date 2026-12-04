// Feature: announcer-style-reference
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS } from "../config/index.js";

import { selectVariantIndex } from "./assemble.js";

const MS_PER_DAY = 86_400_000;

/** Valid YYYY-MM-DD from a day offset since 1970-01-01 (UTC). */
function ymdOf(days: number): string {
  return new Date(days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Days from 1970-01-01 to 2100-12-31 (days). */
const dayArb = fc.integer({ min: 0, max: 47_481 });

describe("selectVariantIndex properties", () => {
  it("Feature: announcer-style-reference, Property 1: Selection is deterministic and in range", () => {
    /** **Validates: Requirements 2.6** */
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 1, max: 5 }), (day, length) => {
        const ymd = ymdOf(day);
        const first = selectVariantIndex(ymd, length);
        expect(selectVariantIndex(ymd, length)).toBe(first);
        expect(Number.isInteger(first)).toBe(true);
        expect(first).toBeGreaterThanOrEqual(0);
        expect(first).toBeLessThan(length);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  it("Feature: announcer-style-reference, Property 2: Consecutive dates choose different variants", () => {
    /** **Validates: Requirements 2.7** */
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 2, max: 5 }), (day, length) => {
        expect(selectVariantIndex(ymdOf(day), length)).not.toBe(selectVariantIndex(ymdOf(day + 1), length));
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
