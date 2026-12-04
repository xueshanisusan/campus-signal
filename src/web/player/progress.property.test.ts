import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  formatTime,
  formatValueText,
  progressToKnobDegrees,
  progressToNeedleDegrees,
  progressToOdometer,
  seekValueToCurrentTime,
} from './progress.js';

const RUNS = 100;

/** Any double, including out-of-range, infinite and NaN values. */
const anyNumber = fc.oneof(
  fc.double({ noNaN: false }),
  fc.constantFrom(Number.NaN, Infinity, -Infinity, -1, 2, 0, 1),
);

/** Base odometer reading small enough that the 6-digit display never wraps. */
const baseMiles = fc.double({ min: 0, max: 1000, noNaN: true });

describe('Feature: campus-signal-frontend, Property 8: Progress-to-display mappings are total and monotonic', () => {
  /** **Validates: Requirements 7.6, 8.1, 13.7** */
  it('returns defined, finite values for any input and clamps out-of-range input', () => {
    fc.assert(
      fc.property(anyNumber, baseMiles, (progress, base) => {
        const needle = progressToNeedleDegrees(progress);
        const knob = progressToKnobDegrees(progress);
        const odometer = progressToOdometer(progress, base);
        expect(Number.isFinite(needle)).toBe(true);
        expect(Number.isFinite(knob)).toBe(true);
        expect(odometer).toMatch(/^\d{6}$/);

        const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
        expect(needle).toBe(progressToNeedleDegrees(clamped));
        expect(knob).toBe(progressToKnobDegrees(clamped));
        expect(odometer).toBe(progressToOdometer(clamped, base));
      }),
      { numRuns: RUNS },
    );
  });

  /** **Validates: Requirements 7.6, 8.1, 13.7** */
  it('never decreases the odometer as progress increases, and is deterministic', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        baseMiles,
        (a, b, base) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          expect(Number(progressToOdometer(hi, base))).toBeGreaterThanOrEqual(
            Number(progressToOdometer(lo, base)),
          );
          expect(progressToOdometer(lo, base)).toBe(progressToOdometer(lo, base));
          expect(progressToNeedleDegrees(hi)).toBeGreaterThanOrEqual(progressToNeedleDegrees(lo));
          expect(progressToKnobDegrees(hi)).toBeGreaterThanOrEqual(progressToKnobDegrees(lo));
        },
      ),
      { numRuns: RUNS },
    );
  });
});

/**
 * Independent oracle for the spelled-out form of a whole-second duration, taken from the
 * design's documented example ("1 minute 5 seconds of 2 minutes"). Built from the m:ss text
 * that `formatTime` returns, so the two formats are tied to the same minutes and seconds.
 */
function spelledFromFormatTime(seconds: number): string {
  const [m, s] = formatTime(seconds).split(':').map(Number) as [number, number];
  const parts: string[] = [];
  if (m > 0) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  if (s > 0 || m === 0) parts.push(`${s} ${s === 1 ? 'second' : 'seconds'}`);
  return parts.join(' ');
}

describe('Feature: campus-signal-frontend, Property 9: Time formatting and seek mapping round-trip correctly', () => {
  /** **Validates: Requirements 7.3, 7.5, 13.7** */
  it('maps seek values into [0, duration] in proportion to value / max', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100_000, noNaN: true }),
        fc.double({ min: 1e-3, max: 100_000, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (duration, max, fraction) => {
          const value = fraction * max;
          const t = seekValueToCurrentTime(value, max, duration);
          expect(t).toBeGreaterThanOrEqual(0);
          expect(t).toBeLessThanOrEqual(duration);
          expect(t).toBeCloseTo((value / max) * duration, 6);
          expect(seekValueToCurrentTime(0, max, duration)).toBe(0);
          expect(seekValueToCurrentTime(max, max, duration)).toBe(duration);
        },
      ),
      { numRuns: RUNS },
    );
  });

  /** **Validates: Requirements 6.7, 13.7** */
  it('formats formatTime as m:ss and formatValueText as the spelled-out form of the same times', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 36_000 }),
        fc.integer({ min: 0, max: 36_000 }),
        (a, b) => {
          const elapsed = Math.min(a, b);
          const total = Math.max(a, b);
          expect(formatTime(elapsed)).toMatch(/^\d+:\d{2}$/);
          expect(formatTime(total)).toMatch(/^\d+:\d{2}$/);
          expect(formatValueText(elapsed, total)).toBe(
            `${spelledFromFormatTime(elapsed)} of ${spelledFromFormatTime(total)}`,
          );
        },
      ),
      { numRuns: RUNS },
    );
  });
});
