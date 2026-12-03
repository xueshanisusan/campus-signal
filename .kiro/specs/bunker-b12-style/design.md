# Design Document

## Overview

Bunker B-12 changes four things and leaves the pipeline's shape alone: the intro/outro templates, a per-story Dateline added by the pipeline, the summarizer prompt, and a Seed-only wrapper around the script. Language: TypeScript (ESM, Node 22).

What the grounding check actually does (read from `src/ground/ground.ts`): it extracts digit numbers, number words (`NUMBER_LEXICON`), month+day dates, weekdays, month names and runs of capitalized words (sentence starters in `SENTENCE_STARTER_STOPLIST` are skipped), and requires each to appear in the source text. Ordinary lowercase words are not checked. So announcer phrasing is safe unless it adds a capitalized mid-sentence word, a number word, or a month name. A spoken date written by the LLM ("November twenty-sixth") adds a month token and the number word "twenty", and fails when the article body does not contain them. The pipeline therefore adds the date after grounding, as template text. The prompt also tells the LLM to avoid capitalized words that are not in the article (for example "Here", "Previously").

## Architecture

```
run.ts: summarize -> ground(Story_Script only) -> survivors
        assembleScript(intro, survivors.map(dateline + " " + script), outro)
        -> tts.synthesize(Spoken_Script)
                 |- Piper: Spoken_Script as is
                 `- Seed:  wrapSeedInput(Spoken_Script)   (inside the Seed adapter)
```

The Seed wrapper lives inside the Seed adapter so the pipeline, `episode.json` and Piper never see the direction text. Layer rules hold: `config` has the texts, `publish/assemble.ts` stays pure, `tts` imports only `config`.

## Components and Interfaces

### `src/config/index.ts` (unit comments on each)

- `CAMPUS_SHORT_NAME = "City College"` (text, spoken in the intro).
- Remove `GREETING_TEXT` (no remaining use; check with grep before deleting).
- Recomputed word constants. Whitespace-split counts: intro line 17, outro 21, short-briefing sentence 9, Dateline 2 (for example "November twenty-sixth.").
  - `INTRO_WORDS = 17` (base intro line), `OUTRO_WORDS = 21`, `SHORT_BRIEFING_WORDS = 9`, `DATELINE_WORDS = 2`.
  - Suggested targets: `STORY_WORDS_PASS_1 = 80`, `STORY_WORDS_PASS_2_TWO_STORIES = 110`, `STORY_WORDS_PASS_2_ONE_STORY = 150`.
  - Worst cases: 3 stories 17+21+3×2+3×80 = 284 ≤ 290; 2 stories 17+9+21+2×2+2×110 = 271 ≤ 275; 1 story 17+9+21+2+150 = 199 ≤ 200. `LENGTH_BUDGET_WORDS` stays `{3: 290, 2: 275, 1: 200}` (all ≤ 300 words = 120 s at 150 wpm). The covered-dates sentence is widened-window only and, as before, is not in these worst cases; the length check still rejects an overrun.
  - LLM output can overshoot its target by a few words, which the final length check handles by publishing nothing, as today.

### `src/config/seed-style.ts` (new, text only)

- `SEED_STYLE_DIRECTION`: the first two paragraphs of `docs/prompt.txt` (sound design, then announcer voice), without the `Announcer:` line.
- `SEED_STYLE_ENDING`: "End with a massive explosion, a screech of static, a fading signal, then silence."
- Re-exported from `src/config/index.ts`. `docs/prompt.txt` stays the human reference; its M.I.T. line is example content.

### `src/tts/seed-style.ts` (new, pure)

```ts
export function wrapSeedInput(script: string, direction = SEED_STYLE_DIRECTION, ending = SEED_STYLE_ENDING): string {
  const spoken = script.replace(/\s+/g, " ").trim();
  return `${direction}\n\nAnnouncer: "${spoken}"\n\n${ending}`;
}
```

`createSeedAdapter` gains an optional `style?: (script: string) => string` option, defaulting to `wrapSeedInput`, and sends `input: style(script)`. Same format as `scripts/probe-seed-style.ts`, which the user approved by ear. The probe script may import `wrapSeedInput` later; not required here.

### `src/publish/assemble.ts`

- `buildIntro`: `"Attention, ${campusShortName} students! This is Bunker B-12, bringing you the latest news from around ${campusShortName}!"`, then, unchanged in behavior, the short-briefing sentence for 1 or 2 stories and the covered-dates sentence when widened. The date and `greeting` params are removed from the intro (datelines carry dates). `IntroParams.now` is removed if unused.
- `OUTRO_TEXT`: the fixed Bunker B-12 outro (21 words).
- New pure `buildDateline(pubDate: string, timeZone?: string): string` returning "<Month> <ordinal word>." using a day-ordinal table 1 to 31 ("first" … "thirty-first"). `spokenCoveredDate` keeps its numeric form for the covered-dates sentence.
- `assembleScript(intro, storyScripts, outro)` is unchanged; the pipeline passes `buildDateline(pubDate) + " " + script` per story.

### `src/pipeline/run.ts`

Only the assemble call changes: story entries become `${buildDateline(s.item.pubDate)} ${s.script}`. Grounding and `episode.stories[].script` still use the raw Story_Script. `wordCount` runs on the assembled Spoken_Script, so datelines count.

### `src/summarize/prompt.ts`

`buildPrompt` text changes to: dramatic, punchy radio-announcer sentences; one short sentence for what happened, then why it matters; only facts, names, numbers and dates from the material; no date, outlet name or lead-in; no sound effects or stage directions; do not capitalize any word, name or title that is not in the material. The existing source selection (`openingParagraphs`, `impactSentence`) is unchanged. Targets come from the new config values.

## Data Models

No change to `episode.json` or `src/types.ts`.

## Error Handling

- Seed wrapper adds roughly 1,000 characters to the request. The last measured Seed call took 67.5 s for 1,778 characters, so the implementer checks `SEED_TTS_TIMEOUT_MS` against `BUILD_BUDGET_SECONDS` (two attempts must fit) and raises it only if needed.
- Risk (recorded in `product.md`): Seed takes the whole input as a generation prompt and may paraphrase the script, read directions aloud, or drop a sentence. There is no automated speech-to-text check; mitigation is a manual listen after each build before the demo.
- Double quotes inside a Story_Script sit inside the `Announcer: "..."` line unescaped, as in the approved probe. Accepted.
- A stale `docs/prompt.txt` can drift from `SEED_STYLE_DIRECTION`; the config file is the source of truth.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Dateline matches the zoned publication date

For any valid ISO `pubDate` instant and any IANA time zone, `buildDateline` returns "<Month> <ordinal>." where the month and day equal that instant's calendar month and day in the zone, and the result is exactly `DATELINE_WORDS` words.

**Validates: Requirements 2.2, 5.1**

### Property 2: Every story is preceded by its own Dateline in order

For any non-empty list of (pubDate, Story_Script) pairs, the Spoken_Script built by the pipeline's assemble step contains, in input order, each Dateline immediately followed by its Story_Script, after the intro and before the outro.

**Validates: Requirements 2.1**

### Property 3: Seed wrapper preserves the spoken words

For any script, `wrapSeedInput(script)` contains `SEED_STYLE_DIRECTION` first and `SEED_STYLE_ENDING` last, and the whitespace-split words inside the `Announcer: "..."` line equal the whitespace-split words of the script.

**Validates: Requirements 4.1, 4.2**

## Testing Strategy

Vitest with fast-check, 100 runs (`PROPERTY_TEST_RUNS`). Properties 1 to 3 are property tests; each carries the tag `Feature: bunker-b12-style, Property N: <title>`. Property 1 and 2 go in `src/publish/assemble.property.test.ts`, Property 3 in `src/tts/seed-style.property.test.ts`.

Example tests:
- `assemble.test.ts`: new intro and outro text, short-briefing and covered-dates sentences, no sentence for 3 stories, word counts equal `INTRO_WORDS`, `OUTRO_WORDS`; worst-case totals per story count are within `LENGTH_BUDGET_WORDS`.
- `seed.test.ts`: fake `SpeechClient` captures the request; `input` contains the direction, the exact collapsed script and the ending.
- `tts.test.ts`: Piper fake runner receives the plain script on stdin, with no direction text.
- Pipeline tests (`run.full-build.test.ts` and siblings): update the hard-coded targets 85/165, the "short briefing today" assertions, and add one case where a story's `pubDate` month is absent from the article text and the story still survives grounding, with `episode.json` holding the script without the Dateline.
- `prompt` test: the prompt contains the no-date, no-outlet, no-lead-in and no-stage-direction instructions.

All tests use fakes; none call a network service or import `@openrouter/sdk`.
