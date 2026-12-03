import { describe, expect, it } from "vitest";
import { buildPrompt } from "./prompt.js";

const SOURCE = "Researchers built a new battery. It lasts twice as long. Tests ran for a year. It could cut costs.";

describe("buildPrompt style instructions", () => {
  const prompt = buildPrompt(SOURCE, 180);

  it("asks for dramatic radio-announcer sentences", () => {
    expect(prompt).toContain("dramatic radio-announcer sentences");
  });

  it("restricts facts to the material", () => {
    expect(prompt).toContain("Use only facts, names, numbers and dates that appear in the material below");
  });

  it("forbids date, outlet name and lead-in", () => {
    expect(prompt).toContain("Do not state the date or the outlet name");
    expect(prompt).toContain("Do not open with a lead-in");
  });

  it("forbids sound effects and stage directions", () => {
    expect(prompt).toContain("Do not add sound effects, stage directions");
  });

  it("forbids capitalized words not in the material", () => {
    expect(prompt).toContain("Do not capitalize any word, name or title that does not appear capitalized in the material");
  });

  it("interpolates the target word count", () => {
    expect(buildPrompt(SOURCE, 123)).toContain("about 123 words");
    expect(buildPrompt(SOURCE, 250)).toContain("about 250 words");
  });
});
