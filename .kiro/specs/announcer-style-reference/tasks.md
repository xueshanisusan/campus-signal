# Implementation Plan: announcer-style-reference

## Overview

Add variant config, date-based selection in the assembler, an optional tone reference in the summarizer prompt, and wire both through the pipeline. Index 0 of each list equals today's text, so existing tests keep passing at every step.

## Tasks

- [ ] 1. Variant config
  - [ ] 1.1 Add variant config and the StyleReference type
    - Create `src/config/announcer-variants.ts` with `INTRO_HEAD_VARIANTS` (4) and `OUTRO_VARIANTS` (3) using the texts in design.md, with unit comments; re-export from `src/config/index.ts`
    - Add `StyleReference = { intro: string; outro: string }` to `src/types.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [ ]* 1.2 Write unit tests for the variants
    - Sizes 3 to 5, exact word counts, required phrases, no digits other than "B-12"
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1_

- [ ] 2. Date-based selection in the assembler
  - [ ] 2.1 Implement selection in `src/publish/assemble.ts`
    - Add `dayIndex`, `selectVariantIndex`, `buildOutro`, `buildStyleReference`; add `generatedFor?` to `IntroParams`; render the chosen intro head; set `OUTRO_TEXT` to `OUTRO_VARIANTS[0]`; leave the Honesty_Lines untouched
    - _Requirements: 1.6, 2.6, 2.7, 2.8, 2.9_

  - [ ]* 2.2 Write property tests for selection
    - **Property 1: Selection is deterministic and in range**
    - **Property 2: Consecutive dates choose different variants**
    - **Validates: Requirements 2.6, 2.7**

  - [ ]* 2.3 Write property test for the budget
    - **Property 3: Assembled script stays within budget**
    - **Validates: Requirements 2.2, 2.3, 2.9, 3.4**

  - [ ]* 2.4 Write unit tests in `assemble.test.ts`
    - No-date default equals current text; fixed-date example; four-date cycle; Honesty_Lines unchanged; existing tests still pass
    - _Requirements: 2.6, 2.7, 2.8, 2.9, 3.2, 3.4_

- [ ] 3. Tone reference in the summarizer prompt
  - [ ] 3.1 Add the reference to `buildPrompt` and `summarize`
    - `buildPrompt` gains optional `styleReference`; add the reference block and instructions from design.md in `src/summarize/prompt.ts`; `summarize` forwards the optional parameter; output without a reference is unchanged
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [ ]* 3.2 Write unit tests in `prompt.test.ts`
    - Reference and instructions present; unchanged output without a reference; no `docs/prompt.txt` example text
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.3_

- [ ] 4. Pipeline wiring
  - [ ] 4.1 Wire `src/pipeline/run.ts`
    - Compute `generatedFor` once before summarizing; pass `buildStyleReference` to `summarize`, and `generatedFor` plus `buildOutro` to the assemble step
    - _Requirements: 1.6, 2.6_

  - [ ]* 4.2 Write a pipeline test
    - Fake LLM receives a prompt containing the reference for the build date; the assembled script uses the same variants
    - _Requirements: 1.6, 2.6_

- [ ] 5. Final checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run typecheck`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- The covered-dates repetition is an open question in design.md; no behavior change here

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "2.4", "3.2", "4.1"] },
    { "id": 3, "tasks": ["2.3", "4.2"] },
    { "id": 4, "tasks": ["5"] }
  ]
}
```
