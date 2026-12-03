import { describe, expect, it } from "vitest";
import { INTRO_WORDS, OUTRO_WORDS, SHORT_BRIEFING_WORDS } from "../config/index.js";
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
