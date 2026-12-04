// Validates: Requirements 1.6, 1.7
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { PROPERTY_TEST_RUNS } from "../config/index.js";
import {
  buildMp3,
  MPEG1_44K_STEREO,
  MPEG2_22K_MONO,
  DEFAULT_MP3_FORMAT,
  type Mp3Variant,
} from "../../test/helpers/mp3.js";
import { writeArchiveEntry, readArchiveIndex } from "./archive.js";
import { measureMp3DurationSeconds } from "./duration.js";
import type { EpisodeJson } from "./episode-json.js";

const dateArb = fc
  .date({ min: new Date("2000-01-01T00:00:00Z"), max: new Date("2099-12-31T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const storyArb = fc.record({
  guid: fc.string({ minLength: 1, maxLength: 20 }),
  title: fc.string({ maxLength: 40 }),
  script: fc.string({ maxLength: 80 }),
});

const episodeArb: fc.Arbitrary<EpisodeJson> = fc.record({
  generatedFor: dateArb,
  selectedItemIds: fc.array(fc.string({ maxLength: 10 }), { maxLength: 3 }),
  stories: fc.array(storyArb, { minLength: 1, maxLength: 3 }),
});

const variantArb = fc.constantFrom<Mp3Variant>(
  "bare",
  "id3v2",
  "id3v1",
  "id3v2+id3v1",
  "truncated",
  "trailing-garbage",
  "vbr",
);
const formatArb = fc.constantFrom(DEFAULT_MP3_FORMAT, MPEG1_44K_STEREO, MPEG2_22K_MONO);

describe("writeArchiveEntry fields", () => {
  // Feature: episode-archive, Property 13: Duration and story count fields match the archived copy
  it("storyCount and durationSeconds match the episode and the archived MP3", async () => {
    await fc.assert(
      fc.asyncProperty(
        episodeArb,
        variantArb,
        formatArb,
        fc.integer({ min: 5, max: 150 }),
        async (episode, variant, format, seconds) => {
          const dir = mkdtempSync(join(tmpdir(), "archive-prop-"));
          try {
            const mp3 = buildMp3({ variant, format, seconds }).bytes;
            const measured = measureMp3DurationSeconds(mp3);
            expect(measured.ok).toBe(true);
            if (!measured.ok) return;

            const written = await writeArchiveEntry(
              episode,
              mp3,
              dir,
              "build",
              "approved",
              () => ({ ok: true, value: undefined }),
            );
            expect(written.ok).toBe(true);

            const index = readArchiveIndex(dir);
            expect(index.ok).toBe(true);
            if (!index.ok) return;
            const entry = index.value.entries.find((e) => e.id === episode.generatedFor);
            expect(entry).toBeDefined();
            expect(entry?.storyCount).toBe(episode.stories.length);
            expect(entry?.durationSeconds).toBe(Math.round(measured.value));
          } finally {
            rmSync(dir, { recursive: true, force: true });
          }
        },
      ),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
