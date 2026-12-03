# Implementation Plan: Bunker B-12 Style

## Overview

Replace the neutral briefing with the Bunker B-12 show: config text and word constants first, then the Seed wrapper, assembler and pipeline, then the prompt, steering and tests. Language: TypeScript.

## Tasks

- [x] 1. Add config for the theme and recompute word constants
  - Add `CAMPUS_SHORT_NAME`, `SHORT_BRIEFING_WORDS`, `DATELINE_WORDS`; set `INTRO_WORDS = 17`, `OUTRO_WORDS = 21`, targets 80 / 110 / 150, keep `LENGTH_BUDGET_WORDS`; unit comment on each
  - Create `src/config/seed-style.ts` with `SEED_STYLE_DIRECTION` and `SEED_STYLE_ENDING` (text from `docs/prompt.txt`, no announcer words) and re-export from `src/config/index.ts`
  - Remove `GREETING_TEXT` after grep confirms no other use
  - _Requirements: 1.3, 4.4, 5.2, 5.3_

- [ ] 2. Implement the Seed style wrapper
  - [-] 2.1 Create `src/tts/seed-style.ts` with pure `wrapSeedInput`; add the optional `style` option to `createSeedAdapter` (default `wrapSeedInput`) and send `input: style(script)`
    - Piper code is not touched; `SEED_TTS_VOICE` handling is unchanged
    - Check `SEED_TTS_TIMEOUT_MS` against `BUILD_BUDGET_SECONDS` for the longer input
    - _Requirements: 4.1, 4.2, 4.3, 4.5_

  - [~] 2.2 Write property test for the Seed wrapper
    - **Property 3: Seed wrapper preserves the spoken words**
    - **Validates: Requirements 4.1, 4.2**

  - [~] 2.3 Write example tests for Seed and Piper input
    - `seed.test.ts`: fake `SpeechClient` request `input` contains the direction, the exact script and the ending
    - `tts.test.ts`: Piper fake runner stdin equals the plain script
    - _Requirements: 4.1, 4.3, 7.1, 7.2, 7.4_

- [ ] 3. Implement intro, outro and Dateline
  - [-] 3.1 Update `src/publish/assemble.ts`
    - New intro and `OUTRO_TEXT`; keep short-briefing and covered-dates sentences; add `buildDateline` with the ordinal table; drop unused greeting/date intro params
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 2.2_

  - [~] 3.2 Write property test for `buildDateline`
    - **Property 1: Dateline matches the zoned publication date**
    - **Validates: Requirements 2.2, 5.1**

  - [~] 3.3 Update `assemble.test.ts`
    - New intro and outro text, sentence rules, `INTRO_WORDS` and `OUTRO_WORDS` counts, worst-case totals within `LENGTH_BUDGET_WORDS` for 1, 2 and 3 stories
    - _Requirements: 1.1, 1.2, 1.5, 1.6, 1.7, 5.2, 5.3, 7.3_

- [ ] 4. Wire datelines into the pipeline
  - [~] 4.1 Update `src/pipeline/run.ts` to pass `${buildDateline(item.pubDate)} ${script}` per story to `assembleScript`; grounding and `episode.json` keep the raw script
    - Update the `buildIntro` call to the new params
    - _Requirements: 2.1, 2.3, 2.4, 5.1, 5.4_

  - [~] 4.2 Write property test for Dateline ordering
    - **Property 2: Every story is preceded by its own Dateline in order**
    - **Validates: Requirements 2.1**

  - [~] 4.3 Update pipeline tests
    - Replace targets 85/165 and "short briefing today" assertions; add a case where the pubDate month is absent from the article text and the story survives, with the stored script lacking the Dateline
    - _Requirements: 2.3, 2.4, 5.4, 7.3_

- [ ] 5. Rewrite the summarizer prompt
  - [-] 5.1 Update `buildPrompt` in `src/summarize/prompt.ts` per the design (dramatic phrasing, source-only facts, no date/outlet/lead-in/stage directions, no unsourced capitalized words)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [~] 5.2 Write prompt example test
    - Assert the key instructions are present and the target word count is interpolated
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [~] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. Update steering files
  - [~] 7.1 Edit `.kiro/steering/product.md`
    - Replace "neutral tone" with the Bunker B-12 tone; replace the phone-speaker intelligibility wording with "announcer audible over loud background noise"; state default `SEED_TTS_VOICE` by user choice and close that open question; record the Seed paraphrase/read-aloud risk and the manual listen check; keep no-invented-facts, 60 to 120 s and batch-only TTS
    - Edit `.kiro/steering/tech.md` only where it conflicts (phone-speaker listen line, Seed input description, speaker-id open question)
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [~] 8. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Attribution decision: intro says "from around City College", no template names an outlet
- Stories never carry a spoken date from the LLM; the pipeline adds the Dateline after grounding
- Manual listen check after each Seed build is the only guard against Seed paraphrasing the script

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "5.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.1", "5.2"] },
    { "id": 3, "tasks": ["4.2", "4.3"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7.1"] },
    { "id": 6, "tasks": ["8"] }
  ]
}
```
