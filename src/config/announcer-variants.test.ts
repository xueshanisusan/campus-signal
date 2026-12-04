import { describe, expect, it } from "vitest";
import {
  CAMPUS_SHORT_NAME,
  INTRO_HEAD_VARIANTS,
  INTRO_WORDS,
  OUTRO_VARIANTS,
  OUTRO_WORDS,
} from "./index.js";

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
const render = (template: string): string => template.replaceAll("{campus}", CAMPUS_SHORT_NAME);

describe("announcer variants", () => {
  it("has 3 to 5 intro variants and 3 to 5 outro variants", () => {
    expect(INTRO_HEAD_VARIANTS.length).toBeGreaterThanOrEqual(3);
    expect(INTRO_HEAD_VARIANTS.length).toBeLessThanOrEqual(5);
    expect(OUTRO_VARIANTS.length).toBeGreaterThanOrEqual(3);
    expect(OUTRO_VARIANTS.length).toBeLessThanOrEqual(5);
  });

  it.each(INTRO_HEAD_VARIANTS.map((v) => [v]))("intro %s has INTRO_WORDS words when rendered", (variant) => {
    expect(words(render(variant))).toBe(INTRO_WORDS);
  });

  it.each(OUTRO_VARIANTS.map((v) => [v]))("outro %s has OUTRO_WORDS words", (variant) => {
    expect(words(variant)).toBe(OUTRO_WORDS);
  });

  it.each(INTRO_HEAD_VARIANTS.map((v) => [v]))("intro %s names Bunker B-12, the campus and 'from around'", (variant) => {
    const rendered = render(variant);
    expect(rendered).toContain("Bunker B-12");
    expect(rendered).toContain(CAMPUS_SHORT_NAME);
    expect(rendered).toContain("from around");
  });

  it.each(OUTRO_VARIANTS.map((v) => [v]))("outro %s names Bunker B-12 and ends with the closing", (variant) => {
    expect(variant).toContain("Bunker B-12");
    expect(variant.endsWith("Stay... underground.")).toBe(true);
  });

  it.each([...INTRO_HEAD_VARIANTS, ...OUTRO_VARIANTS].map((v) => [v]))("variant %s has no digits other than B-12", (variant) => {
    expect(render(variant).replaceAll("B-12", "")).not.toMatch(/\d/);
  });
});
