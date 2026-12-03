import { describe, expect, it } from "vitest";
import {
  DATELINE_WORDS,
  INTRO_WORDS,
  LENGTH_BUDGET_WORDS,
  OUTRO_WORDS,
  SHORT_BRIEFING_WORDS,
  STORY_WORDS_PASS_1,
  STORY_WORDS_PASS_2_ONE_STORY,
  STORY_WORDS_PASS_2_TWO_STORIES,
} from "../config/index.js";
import { assembleScript, buildDateline, buildIntro, OUTRO_TEXT } from "./assemble.js";

const words = (s: string): number => s.trim().split(/\s+/).length;

describe("buildIntro", () => {
  it("3 survivors: base intro only, campus name twice, no short-briefing wording", () => {
    const intro = buildIntro({ survivorCount: 3 });
    expect(words(intro)).toBe(INTRO_WORDS);
    expect(intro.startsWith("Attention, City College students! This is Bunker B-12")).toBe(true);
    expect(intro).not.toContain("short briefing today");
  });

  it("2 survivors: short briefing today", () => {
    const intro = buildIntro({ survivorCount: 2 });
    expect(intro).toContain("two stories");
    expect(words(intro)).toBe(INTRO_WORDS + SHORT_BRIEFING_WORDS);
  });

  it("1 survivor: short briefing today", () => {
    const intro = buildIntro({ survivorCount: 1 });
    expect(intro).toContain("one story");
    expect(words(intro)).toBe(INTRO_WORDS + SHORT_BRIEFING_WORDS);
  });

  it("widened: includes covered dates", () => {
    const intro = buildIntro({ survivorCount: 3, coveredDates: ["2026-11-20", "2026-11-23"] });
    expect(intro).toContain("These stories are from November 20 and November 23.");
  });

  it("not widened: no covered-dates sentence", () => {
    expect(buildIntro({ survivorCount: 3, coveredDates: [] })).not.toContain("These stories are from");
  });
});

describe("intro and outro text", () => {
  it("3 unwidened stories: exact intro with no extra sentence", () => {
    expect(buildIntro({ survivorCount: 3 })).toBe(
      "Attention, City College students! This is Bunker B-12, bringing you the latest news from around City College!",
    );
  });

  it("short-briefing sentence follows the intro line", () => {
    const intro = buildIntro({ survivorCount: 2 });
    expect(intro).toMatch(/around City College! It is a short briefing today, with two stories\.$/);
    expect(buildIntro({ survivorCount: 1 })).toMatch(/It is a short briefing today, with one story\.$/);
  });

  it("covered-dates sentence follows the short-briefing sentence when both apply", () => {
    const intro = buildIntro({ survivorCount: 2, coveredDates: ["2026-11-20"] });
    expect(intro).toMatch(/with two stories\. These stories are from November 20\.$/);
  });

  it("names no outlet in intro or outro", () => {
    expect(buildIntro({ survivorCount: 1, coveredDates: ["2026-11-20"] })).not.toMatch(/MIT/);
    expect(OUTRO_TEXT).not.toMatch(/MIT/);
  });

  it("outro text is the Bunker B-12 sign-off", () => {
    expect(OUTRO_TEXT).toBe(
      "Study hard, students. Those sirens are only a drill... probably. This has been Bunker B-12. Stay curious. Stay safe. Stay... underground.",
    );
  });
});

describe("worst-case script totals", () => {
  const cases: Array<[1 | 2 | 3, number]> = [
    [3, STORY_WORDS_PASS_1],
    [2, STORY_WORDS_PASS_2_TWO_STORIES],
    [1, STORY_WORDS_PASS_2_ONE_STORY],
  ];
  it.each(cases)("%i stories: intro + datelines + story targets + outro within budget", (n, target) => {
    const total =
      words(buildIntro({ survivorCount: n })) + n * DATELINE_WORDS + n * target + words(OUTRO_TEXT);
    expect(total).toBeLessThanOrEqual(LENGTH_BUDGET_WORDS[n]);
  });
});

describe("buildDateline", () => {
  it("speaks month and ordinal day in the zone", () => {
    expect(buildDateline("2026-11-26T15:00:00Z")).toBe("November twenty-sixth.");
  });

  it("uses the zoned date near midnight", () => {
    expect(buildDateline("2026-12-01T02:00:00Z")).toBe("November thirtieth.");
  });
});

describe("assembleScript", () => {
  it("orders intro, stories in selection order, outro", () => {
    const script = assembleScript("INTRO", ["A", "B", "C"]);
    expect(script).toBe(`INTRO\n\nA\n\nB\n\nC\n\n${OUTRO_TEXT}`);
  });

  it("outro is OUTRO_WORDS words", () => {
    expect(words(OUTRO_TEXT)).toBe(OUTRO_WORDS);
  });
});
