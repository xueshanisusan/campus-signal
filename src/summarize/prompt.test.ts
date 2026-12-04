import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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

describe("buildPrompt style reference", () => {
  const reference = { intro: "INTRO-MARKER-ALPHA", outro: "OUTRO-MARKER-OMEGA" };

  it("includes both reference strings and the tone-only / article-facts-only instruction", () => {
    const prompt = buildPrompt(SOURCE, 180, reference);
    expect(prompt).toContain("INTRO-MARKER-ALPHA");
    expect(prompt).toContain("OUTRO-MARKER-OMEGA");
    expect(prompt).toContain("tone only");
    expect(prompt).toContain("Take every fact from the article material below and nowhere else");
  });

  it("forbids repeating, naming the show, and treating sirens as news", () => {
    const prompt = buildPrompt(SOURCE, 180, reference);
    expect(prompt).toContain("Do not repeat or paraphrase the reference lines");
    expect(prompt).toContain("Do not name the show");
    expect(prompt).toContain("Do not mention sirens");
  });

  it("is unchanged when no reference is given", () => {
    const prompt = buildPrompt(SOURCE, 180);
    expect(prompt).not.toContain("TONE REFERENCE");
    expect(prompt).not.toContain("tone only");
    expect(prompt).toBe(buildPrompt(SOURCE, 180, undefined));
    expect(prompt).toBe(
      [
        "Write a spoken news story of about 180 words for a dramatic radio-announcer campus briefing.",
        "Write short, dramatic radio-announcer sentences.",
        "Use one short sentence for what happened, using the opening of the article below. Then say why it matters, using the impact sentence.",
        "Use only facts, names, numbers and dates that appear in the material below. Do not add anything else.",
        "Do not state the date or the outlet name; the briefing adds those. Name a source only when attributing a specific claim.",
        "Do not add sound effects, stage directions or theme jokes to the story text.",
        "Do not capitalize any word, name or title that does not appear capitalized in the material below.",
        "Write plain spoken prose: no headings, lists or markup.",
        "Reply with the story text only. Do not open with a lead-in such as \"Here is\" or \"Sure\", and add nothing after the story.",
        "",
        "OPENING OF THE ARTICLE:",
        "Researchers built a new battery. It lasts twice as long. Tests ran for a year.",
        "",
        "IMPACT SENTENCE:",
        "It could cut costs.",
      ].join("\n"),
    );
  });

  it("contains no text from the docs/prompt.txt example line", () => {
    const doc = readFileSync(new URL("../../docs/prompt.txt", import.meta.url), "utf8");
    const line = doc.split(/\r?\n/).find((l) => l.startsWith("Announcer:")) ?? "";
    expect(line.length).toBeGreaterThan(0);
    const words = line.split(/\s+/).filter((w) => w.length > 0);
    const prompts = [buildPrompt(SOURCE, 180), buildPrompt(SOURCE, 180, reference)];
    for (const prompt of prompts) {
      for (let i = 0; i + 5 <= words.length; i++) {
        expect(prompt).not.toContain(words.slice(i, i + 5).join(" "));
      }
      expect(prompt).not.toContain("Stay underground");
      expect(prompt).not.toContain("Attention, M.I.T.");
    }
  });
});