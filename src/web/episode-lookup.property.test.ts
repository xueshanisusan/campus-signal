import { join } from "node:path";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type ListedEpisode, findListedEpisode } from "./episode-loader.js";

const DATA_DIR = join("data-root");

const idArb = fc
  .date({ min: new Date("2020-01-01T00:00:00Z"), max: new Date("2035-12-31T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const listedArb: fc.Arbitrary<ListedEpisode[]> = fc.uniqueArray(idArb, { maxLength: 8 }).map((ids) =>
  ids.map((id) => ({
    id,
    episode: { generatedFor: id, selectedItemIds: [], stories: [] },
    durationSeconds: 90,
    storyCount: 0,
  })),
);

const hostileArb = fc.oneof(
  fc.constantFrom(
    "..",
    "../",
    "../..",
    "../../etc/passwd",
    "..\\..\\secret",
    "%2e%2e",
    "%2e%2e%2f",
    "2026-01-01/../2026-01-02",
    "/",
    "",
    " ",
    "\0",
    "2026-01-01\0",
    "\n",
  ),
  fc.string({ maxLength: 20 }),
  fc.stringMatching(/^[./\\%0-9a-fA-F\s\0-]{0,24}$/),
);

describe("findListedEpisode (episode-archive)", () => {
  // Feature: episode-archive, Property 12: Episode lookup by id is exact-match and path-safe
  // **Validates: Requirements 9.4, 9.5**
  it("returns a result iff the query equals a listed id, and paths derive only from known ids", () => {
    fc.assert(
      fc.property(
        listedArb,
        fc.nat(),
        hostileArb,
        fc.constantFrom("exact", "upper", "pad-left", "pad-right", "suffix-null", "traversal", "raw"),
        (listed, pick, raw, mode) => {
          const base = listed.length > 0 ? listed[pick % listed.length]!.id : "2026-01-01";
          const query =
            mode === "exact" ? base
            : mode === "upper" ? `${base}T`.toUpperCase()
            : mode === "pad-left" ? ` ${base}`
            : mode === "pad-right" ? `${base}\t`
            : mode === "suffix-null" ? `${base}\0`
            : mode === "traversal" ? `../${base}`
            : raw;

          const found = findListedEpisode(listed, query);
          const isListed = listed.some((e) => e.id === query);

          expect(found !== undefined).toBe(isListed);
          if (found) {
            expect(found.id).toBe(query);
            const known = listed.map((e) => join(DATA_DIR, "episodes", e.id, "episode.mp3"));
            const path = join(DATA_DIR, "episodes", found.id, "episode.mp3");
            expect(known).toContain(path);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("matches only byte-for-byte; case, whitespace and traversal variants miss", () => {
    const listed: ListedEpisode[] = [
      { id: "2026-11-24", episode: { generatedFor: "2026-11-24", selectedItemIds: [], stories: [] }, durationSeconds: 90, storyCount: 0 },
    ];
    expect(findListedEpisode(listed, "2026-11-24")?.id).toBe("2026-11-24");
    for (const q of [" 2026-11-24", "2026-11-24 ", "../2026-11-24", "2026-11-24/..", "%32026-11-24", "2026-11-24\0", ""]) {
      expect(findListedEpisode(listed, q)).toBeUndefined();
    }
  });
});
