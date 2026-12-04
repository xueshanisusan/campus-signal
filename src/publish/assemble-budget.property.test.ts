// Validates: Requirements 2.2, 2.3, 2.9, 3.4
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  CAMPUS_SHORT_NAME,
  INTRO_HEAD_VARIANTS,
  LENGTH_BUDGET_WORDS,
  OUTRO_VARIANTS,
  PROPERTY_TEST_RUNS,
  STORY_WORDS_PASS_1,
  STORY_WORDS_PASS_2_ONE_STORY,
  STORY_WORDS_PASS_2_TWO_STORIES,
} from "../config/index.js";
import { assembleScript, buildDateline, buildIntro, buildOutro, buildStyleReference } from "./assemble.js";

const TARGETS = {
  1: STORY_WORDS_PASS_2_ONE_STORY,
  2: STORY_WORDS_PASS_2_TWO_STORIES,
  3: STORY_WORDS_PASS_1,
} as const;

const words = (text: string): number => text.trim().split(/\s+/).filter((w) => w.length > 0).length;

const instantArb = fc.date({
  min: new Date("2000-01-01T00:00:00Z"),
  max: new Date("2099-12-31T23:59:59Z"),
  noInvalidDate: true,
});

describe("assembled script budget properties", () => {
  // Feature: announcer-style-reference, Property 3: Assembled script stays within budget
  it("Property 3: Assembled script stays within budget", () => {
    fc.assert(
      fc.property(
        instantArb,
        fc.constantFrom(1, 2, 3 as const),
        fc.array(instantArb, { minLength: 3, maxLength: 3 }),
        (build, count, pubDates) => {
          const generatedFor = build.toISOString().slice(0, 10);
          const n = count as 1 | 2 | 3;

          const style = buildStyleReference(generatedFor);
          const heads = INTRO_HEAD_VARIANTS.map((h) => h.replaceAll("{campus}", CAMPUS_SHORT_NAME));
          expect(heads).toContain(style.intro);
          expect(OUTRO_VARIANTS).toContain(style.outro);

          const intro = buildIntro({ survivorCount: n, generatedFor });
          const outro = buildOutro(generatedFor);
          expect(intro.startsWith(style.intro)).toBe(true);
          expect(outro).toBe(style.outro);

          const stories = pubDates.slice(0, n).map((d) => {
            const body = Array.from({ length: TARGETS[n] }, () => "word").join(" ");
            return `${buildDateline(d.toISOString())} ${body}`;
          });
          const script = assembleScript(intro, stories, outro);

          expect(words(script)).toBeLessThanOrEqual(LENGTH_BUDGET_WORDS[n]);
        },
      ),
      { numRuns: PROPERTY_TEST_RUNS },
    );
  });
});
