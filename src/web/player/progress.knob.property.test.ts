import { describe, it, expect } from "vitest";
import fc from "fast-check";

import { PROPERTY_TEST_RUNS } from "../../config/index.js";
import { knobAngleForSelection } from "./progress.js";

/** The "no channel" rest angle (KNOB_START_DEGREES in progress.ts, not exported), in degrees. */
const KNOB_REST_DEGREES = -120;

describe("knobAngleForSelection", () => {
  // Feature: episode-archive, Property 11: Knob angle mapping is bounded and monotonic, with the single- and zero-item special cases
  it("is bounded to [-80, 80] and non-decreasing in selectedIndex for any list of 1..12", () => {
    // **Validates: Requirements 16.2**
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), (count) => {
        let previous = -Infinity;
        for (let index = 0; index < count; index += 1) {
          const angle = knobAngleForSelection(count, index);
          expect(angle).toBeGreaterThanOrEqual(-80);
          expect(angle).toBeLessThanOrEqual(80);
          expect(angle).toBeGreaterThanOrEqual(previous);
          previous = angle;
        }
        if (count > 1) {
          expect(knobAngleForSelection(count, 0)).toBe(-80);
          expect(knobAngleForSelection(count, count - 1)).toBe(80);
        }
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  // Feature: episode-archive, Property 11: single-item and zero-item special cases
  it("returns 0 for a single item and the rest angle when nothing is selected or the list is empty", () => {
    // **Validates: Requirements 16.2**
    expect(knobAngleForSelection(1, 0)).toBe(0);
    expect(knobAngleForSelection(0, undefined)).toBe(KNOB_REST_DEGREES);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 12 }), (count) => {
        expect(knobAngleForSelection(count, undefined)).toBe(KNOB_REST_DEGREES);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
