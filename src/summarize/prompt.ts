import type { StyleReference } from "../types.js";

/** All prompt text for the summarizer lives in this file. */

/** Number of opening sentences included verbatim in the prompt (count). */
export const OPENING_SENTENCE_COUNT = 3;

const IMPACT_CUES =
  /\b(could|will|would|enable[sd]?|improv\w*|reduc\w*|increas\w*|impact|help\w*|allow\w*|new|first|percent|%|million|billion)\b/i;

/** Splits normalized Source_Text into sentences (single-line text, so no paragraph marks remain). */
export function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

/** The opening of the article: its first sentences, standing in for the opening paragraphs. */
export function openingParagraphs(sourceText: string): string {
  return splitSentences(sourceText).slice(0, OPENING_SENTENCE_COUNT).join(" ");
}

/**
 * One impact sentence from the body (after the opening): the first sentence with an impact
 * cue, else the last body sentence. Empty string when the article has no body past the opening.
 */
export function impactSentence(sourceText: string): string {
  const body = splitSentences(sourceText).slice(OPENING_SENTENCE_COUNT);
  if (body.length === 0) return "";
  return body.find((s) => IMPACT_CUES.test(s)) ?? body[body.length - 1]!;
}

/** Builds the single prompt for one item and one pass. */
export function buildPrompt(
  sourceText: string,
  targetWords: number,
  styleReference?: StyleReference,
): string {
  const opening = openingParagraphs(sourceText);
  const impact = impactSentence(sourceText);
  const toneBlock: string[] = styleReference
    ? [
        "TONE REFERENCE (tone only; do not use its words or content):",
        `Intro: ${styleReference.intro}`,
        `Outro: ${styleReference.outro}`,
        "The reference shows the announcer's tone only. Take every fact from the article material below and nowhere else. Do not repeat or paraphrase the reference lines. Do not name the show. Do not mention sirens, a bunker or war as if they were news.",
        "",
      ]
    : [];
  return [
    `Write a spoken news story of about ${targetWords} words for a dramatic radio-announcer campus briefing.`,
    "Write short, dramatic radio-announcer sentences.",
    "Use one short sentence for what happened, using the opening of the article below. Then say why it matters, using the impact sentence.",
    "Use only facts, names, numbers and dates that appear in the material below. Do not add anything else.",
    "Do not state the date or the outlet name; the briefing adds those. Name a source only when attributing a specific claim.",
    "Do not add sound effects, stage directions or theme jokes to the story text.",
    "Do not capitalize any word, name or title that does not appear capitalized in the material below.",
    "Write plain spoken prose: no headings, lists or markup.",
    "Reply with the story text only. Do not open with a lead-in such as \"Here is\" or \"Sure\", and add nothing after the story.",
    "",
    ...toneBlock,
    "OPENING OF THE ARTICLE:",
    opening,
    "",
    "IMPACT SENTENCE:",
    impact || "(none)",
  ].join("\n");
}
