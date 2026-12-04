// Validates: Requirements 2.7
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS } from "../config/index.js";

import { isRealDate } from "./date.js";
import {
  parseArchiveIndex,
  serializeArchiveIndex,
  type ArchiveEntry,
  type ArchiveIndex,
} from "./archive-index.js";

const idArb = fc
  .date({ min: new Date("1000-01-01T00:00:00Z"), max: new Date("9999-12-31T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const entryArb: fc.Arbitrary<ArchiveEntry> = fc
  .record({
    id: idArb,
    storyCount: fc.nat({ max: 10 }),
    durationSeconds: fc.nat({ max: 10_000 }),
    origin: fc.constantFrom("build" as const, "backfill" as const),
    status: fc.constantFrom("approved" as const, "pending-review" as const, "rejected" as const),
    reason: fc.option(fc.string({ unit: "binary" }), { nil: undefined }),
  })
  .map(({ reason, ...rest }) => (rest.status === "rejected" && reason !== undefined ? { ...rest, reason } : rest));

// Unique ids, listed newest first (the order the Publisher writes).
const indexArb: fc.Arbitrary<ArchiveIndex> = fc
  .uniqueArray(entryArb, { selector: (e) => e.id, maxLength: 8 })
  .map((entries) => ({ entries: [...entries].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)) }));

describe("Archive_Index codec", () => {
  // Feature: episode-archive, Property 1: Archive_Index round trip
  it("round-trips through serialize, parse and serialize", () => {
    fc.assert(
      fc.property(indexArb, (index) => {
        const text = serializeArchiveIndex(index);
        const parsed = parseArchiveIndex(text);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
          expect(parsed.value).toEqual(index);
          expect(serializeArchiveIndex(parsed.value)).toBe(text);
        }
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

// Validates: Requirements 2.3, 2.4, 2.5, 1.10
type RawIndex = { entries: Record<string, unknown>[] };

const nonEmptyIndexArb = indexArb.filter((i) => i.entries.length >= 1);
const multiIndexArb = indexArb.filter((i) => i.entries.length >= 2);

const toRaw = (index: ArchiveIndex): RawIndex => JSON.parse(serializeArchiveIndex(index)) as RawIndex;

const badStatusArb = fc
  .string()
  .filter((s) => s !== "approved" && s !== "pending-review" && s !== "rejected");

const badIdArb = fc.oneof(
  fc.string().filter((s) => !(/^\d{4}-\d{2}-\d{2}$/.test(s) && isRealDate(s))),
  fc.constantFrom("2026-02-30", "2026-13-01", "2026-00-10", "2025-02-29", "2026-04-31", "0000-00-00"),
);

describe("Archive_Index validation", () => {
  // Feature: episode-archive, Property 2: Archive_Index rejects invalid status, malformed id, and duplicate id
  it("rejects an entry whose status is outside the allowed set", () => {
    fc.assert(
      fc.property(nonEmptyIndexArb, fc.nat(), badStatusArb, (index, pick, status) => {
        const raw = toRaw(index);
        const i = pick % raw.entries.length;
        raw.entries[i]!.status = status;
        const parsed = parseArchiveIndex(JSON.stringify(raw));
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.error.field).toBe(`entries[${i}].status`);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  // Feature: episode-archive, Property 2: Archive_Index rejects invalid status, malformed id, and duplicate id
  it("rejects an entry whose id is malformed or not a real calendar date", () => {
    fc.assert(
      fc.property(nonEmptyIndexArb, fc.nat(), badIdArb, (index, pick, id) => {
        const raw = toRaw(index);
        const i = pick % raw.entries.length;
        raw.entries[i]!.id = id;
        const parsed = parseArchiveIndex(JSON.stringify(raw));
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.error.field).toBe(`entries[${i}].id`);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });

  // Feature: episode-archive, Property 2: Archive_Index rejects invalid status, malformed id, and duplicate id
  it("rejects a duplicated id and names the later entry", () => {
    fc.assert(
      fc.property(multiIndexArb, fc.nat(), fc.nat(), (index, a, b) => {
        const raw = toRaw(index);
        const n = raw.entries.length;
        const i = a % n;
        const j = (i + 1 + (b % (n - 1))) % n; // j !== i
        raw.entries[i]!.id = raw.entries[j]!.id;
        const parsed = parseArchiveIndex(JSON.stringify(raw));
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.error.field).toBe(`entries[${Math.max(i, j)}].id`);
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});

// Validates: Requirements 2.6
const isInvalidJson = (s: string): boolean => {
  try {
    JSON.parse(s);
    return false;
  } catch {
    return true;
  }
};

// Arbitrary text that is not JSON, plus valid index text cut short so it stays close to real input.
const invalidJsonArb = fc.oneof(
  fc.string().filter(isInvalidJson),
  fc
    .tuple(indexArb, fc.nat())
    .map(([index, cut]) => {
      const text = serializeArchiveIndex(index);
      return text.slice(0, cut % text.length);
    })
    .filter(isInvalidJson),
);

describe("Archive_Index invalid JSON", () => {
  // Feature: episode-archive, Property 3: Archive_Index parser never partially succeeds on invalid JSON
  it("returns an error and no value for any string that is not valid JSON", () => {
    fc.assert(
      fc.property(invalidJsonArb, (text) => {
        const parsed = parseArchiveIndex(text);
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.error.kind).toBe("invalid-field");
      }),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
