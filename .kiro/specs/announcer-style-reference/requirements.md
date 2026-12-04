# Requirements Document

## Introduction

The Bunker B-12 intro and outro are fixed text, and the summarizer never sees them, so story scripts do not always match the announcer voice. This feature gives the summarizer a tone reference built from the show's intro and outro, and rotates several hand-written intro and outro variants by date so the show does not repeat itself every day. Facts stay grounded: the reference contains template text only.

## Glossary

- **System**: The briefing service as a whole (config, assembler, summarizer prompt and pipeline).
- **Summarizer_Prompt**: The text built by `buildPrompt` in `src/summarize/prompt.ts` for one LLM call per story.
- **Style_Reference**: A pair of strings (intro head, outro) shown to the LLM as tone guidance only.
- **Intro_Head**: The first sentence group of the intro, 17 words (`INTRO_WORDS`) with the campus short name.
- **Intro_Variant**: One configured Intro_Head template with a campus placeholder.
- **Outro_Variant**: One configured outro text, 21 words (`OUTRO_WORDS`).
- **Variant_Selector**: A pure function mapping a `generatedFor` date (YYYY-MM-DD) and a list length to a list index.
- **Assembler**: `buildIntro`, the outro builder and `assembleScript` in `src/publish/assemble.ts`.
- **Pipeline**: `src/pipeline/run.ts`.
- **Honesty_Lines**: The short-briefing sentence and the "These stories are from ..." covered-dates sentence.

## Requirements

### Requirement 1: Tone reference

**User Story:** As a listener, I want story text that sounds like the same announcer as the intro and outro, so that the briefing feels like one show.

#### Acceptance Criteria

1. WHEN a Style_Reference is supplied, THE Summarizer_Prompt SHALL include the intro head text and the outro text of the Style_Reference.
2. WHEN a Style_Reference is supplied, THE Summarizer_Prompt SHALL state that the reference shows tone only and that facts come only from the article.
3. WHEN a Style_Reference is supplied, THE Summarizer_Prompt SHALL instruct the LLM not to repeat or paraphrase the reference lines, not to name the show, and not to present sirens, bunker or war as news.
4. WHERE no Style_Reference is supplied, THE Summarizer_Prompt SHALL be identical to the current prompt.
5. THE Summarizer_Prompt SHALL contain no fact-bearing example text from `docs/prompt.txt`.
6. THE Pipeline SHALL build the Style_Reference from the same Intro_Variant and Outro_Variant chosen for the episode's `generatedFor` date, without the Honesty_Lines.

### Requirement 2: Rotating variants

**User Story:** As a returning listener, I want the intro and outro wording to change from day to day, so that the briefing stays fresh.

#### Acceptance Criteria

1. THE System SHALL provide between 3 and 5 Intro_Variants and between 3 and 5 Outro_Variants as named configuration in `src/config/`.
2. THE System SHALL give every Intro_Variant exactly `INTRO_WORDS` words when rendered with the campus short name.
3. THE System SHALL give every Outro_Variant exactly `OUTRO_WORDS` words.
4. THE System SHALL include "Bunker B-12" and the campus short name in every rendered Intro_Variant, and "Bunker B-12" and the closing "Stay... underground." in every Outro_Variant.
5. THE System SHALL contain no digits other than "B-12", no dates and no outlet name in any variant.
6. WHEN the Assembler is given a `generatedFor` date, THE Variant_Selector SHALL choose the Intro_Variant and the Outro_Variant from that date alone.
7. WHEN two consecutive calendar dates are given, THE Variant_Selector SHALL choose different Intro_Variants and different Outro_Variants.
8. WHERE no date is given, THE Assembler SHALL use the first Intro_Variant and the first Outro_Variant, which equal the current texts.
9. THE Assembler SHALL keep the Honesty_Lines unchanged and independent of the chosen variants.

### Requirement 3: Guard tests

**User Story:** As a maintainer, I want tests that guard the variants, so that a future edit cannot break the length budget.

#### Acceptance Criteria

1. THE test suite SHALL verify word count and required phrases for every variant.
2. THE test suite SHALL verify that selection is deterministic for a date and cycles across consecutive dates.
3. THE test suite SHALL verify that the Summarizer_Prompt contains the reference and the "tone only, article facts only" instruction.
4. THE existing assemble and Length_Budget tests SHALL pass unchanged.
