# Design Document

## Overview

Two changes, both text and selection logic. Language: TypeScript (ESM, Node 22).

1. `buildPrompt` takes an optional `StyleReference` (intro head and outro strings) and shows it to the LLM as tone guidance.
2. The intro head and outro rotate through hand-written variants chosen from the `generatedFor` date.

Grounding (`src/ground/ground.ts`) checks only digit numbers, number words, dates, weekdays, months and capitalized word runs. Lowercase phrasing is not checked. That is why the reference holds template text only: the `docs/prompt.txt` example line has lowercase MIT facts (black hole, analog chips) that would pass grounding if the LLM copied them, so it is excluded.

## Architecture

```
run.ts: gf = generatedFor(now, CAMPUS_TIMEZONE)            (computed once, before summarize)
        ref = buildStyleReference(gf)                      (publish/assemble.ts, pure)
        summarize(source, target, llm, signal, ref) -> buildPrompt(source, target, ref)
        ...
        intro = buildIntro({ survivorCount, coveredDates, generatedFor: gf })
        script = assembleScript(intro, stories, buildOutro(gf))
```

`summarize` stays one LLM call. `run.ts` already imports from both `publish` and `summarize`, so no layer rule is touched; `summarize/prompt.ts` receives plain strings and imports nothing from `publish`.

## Components and Interfaces

### `src/config/announcer-variants.ts` (new; re-exported from `src/config/index.ts`)

```ts
/** Intro head templates; "{campus}" is replaced by the campus short name. 17 words each when the campus name is 2 words (words). */
export const INTRO_HEAD_VARIANTS: readonly string[] = [
  "Attention, {campus} students! This is Bunker B-12, bringing you the latest news from around {campus}!",
  "Good evening, {campus} students! Bunker B-12 is on the air with news from around {campus}!",
  "Stand by, {campus} students! Bunker B-12 is broadcasting the latest news from around {campus}!",
  "Relax, {campus} students! This is Bunker B-12, with perfectly ordinary news from around {campus}!",
];

/** Outro texts, 21 words each (words). Every one ends with "Stay... underground." */
export const OUTRO_VARIANTS: readonly string[] = [
  "Study hard, students. Those sirens are only a drill... probably. This has been Bunker B-12. Stay curious. Stay safe. Stay... underground.",
  "Please remember, students, our shelter is perfectly comfortable. Mostly. Probably. This has been Bunker B-12. Stay alert. Stay calm. Stay... underground.",
  "That is all from Bunker B-12, students. Please enjoy your evening, and ignore any flashing lights outside. Stay calm. Stay... underground.",
];
```

Index 0 of each list equals today's text, so existing tests hold. Word counts (whitespace split, campus "City College" = 2 words): intro variants 17, 17, 17, 17 (13 non-campus words plus two 2-word campus names); outros 21, 21, 21. The variant tests recount them. The lists have 4 and 3 entries, so the intro and outro rotate independently with a 12-day combined cycle. Each intro keeps "from around {campus}", which `product.md` requires. The tone is salesman-calm amid chaos; no facts, dates or outlet names.

### `src/publish/assemble.ts` (pure)

```ts
/** Days since 1970-01-01 for a YYYY-MM-DD date, or 0 when malformed (days). */
export function dayIndex(ymd: string): number   // Date.UTC(y, m-1, d) / 86_400_000, floored

/** List index for a date: dayIndex modulo length; 0 when ymd is undefined. */
export function selectVariantIndex(ymd: string | undefined, length: number): number

export function buildIntro(params: IntroParams): string  // IntroParams gains generatedFor?: string
export function buildOutro(generatedFor?: string): string
export function buildStyleReference(generatedFor?: string, campusShortName?: string): StyleReference
```

- `buildIntro` renders `INTRO_HEAD_VARIANTS[selectVariantIndex(generatedFor, length)]` with the campus, then appends the Honesty_Lines exactly as today.
- `OUTRO_TEXT` stays exported and equals `OUTRO_VARIANTS[0]`. `assembleScript` keeps its default `outro = OUTRO_TEXT`.
- `buildStyleReference` returns `{ intro: <rendered head only>, outro: buildOutro(date) }`. The reference is the variant chosen for this build, so the LLM sees the same lines the listener hears. It is passed as a parameter, so `buildPrompt` stays pure.
- `StyleReference = { intro: string; outro: string }` goes in `src/types.ts`.

### `src/summarize/prompt.ts` and `summarize.ts`

`buildPrompt(sourceText, targetWords, styleReference?)`. When present, a block is added before the article material:

```
TONE REFERENCE (tone only; do not use its words or content):
Intro: <intro>
Outro: <outro>
The reference shows the announcer's tone only. Take every fact from the article material below and nowhere else. Do not repeat or paraphrase the reference lines. Do not name the show. Do not mention sirens, a bunker or war as if they were news.
```

Without a reference the output is byte-identical to today. `summarize(..., signal, styleReference?)` forwards it.

### `src/pipeline/run.ts`

Compute `generatedFor(now, CAMPUS_TIMEZONE)` once before the summarize passes; pass `buildStyleReference(gf)` to `summarize`; pass `generatedFor: gf` to `buildIntro` and `buildOutro(gf)` to `assembleScript`. The existing `generatedFor` field in `episode.json` reuses the same value.

## Data Models

No change to `episode.json`. One new type, `StyleReference`, in `src/types.ts`.

## Error Handling

No new failure modes. A malformed date selects index 0. Length: every variant has the same word count as today, so `INTRO_WORDS`, `OUTRO_WORDS` and `LENGTH_BUDGET_WORDS` stay valid. The prompt grows by roughly 40 words of input only; story word targets are unchanged.

Residual risk: the LLM may still echo a reference phrase. Capitalized phrases such as "Bunker B-12" are caught by grounding, but lowercase echoes are not. The prompt forbids it; the manual listen check in `product.md` covers the rest.

## Open Question (not decided; behavior unchanged)

When the Selector widens the window, the intro says "These stories are from <every date>" and each story also carries its own Dateline, so each date is spoken twice. Options: keep as is (honest, slightly repetitive), drop the covered-dates sentence when Datelines are present, or shorten it to the earliest and latest date. The user has not decided; this spec leaves it unchanged.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Selection is deterministic and in range

For any valid YYYY-MM-DD date and any list length from 1 to 5, `selectVariantIndex` returns the same integer on repeated calls, and the integer is in `[0, length)`.

**Validates: Requirements 2.6**

### Property 2: Consecutive dates choose different variants

For any valid date and any list length from 2 to 5, the indices for that date and the next calendar date differ.

**Validates: Requirements 2.7**

### Property 3: Assembled script stays within budget

For any valid date, any survivor count from 1 to 3, and stories at their pass target word counts, the intro head and outro chosen for that date are members of the configured lists, and the assembled word count is at most `LENGTH_BUDGET_WORDS[count]`.

**Validates: Requirements 2.2, 2.3, 2.9, 3.4**

## Testing Strategy

Vitest with fast-check, `PROPERTY_TEST_RUNS` runs. Properties 1 to 3 carry the tag `Feature: announcer-style-reference, Property N: <title>`; Property 3 is the optional one.

Example tests:
- `announcer-variants.test.ts` (in `src/config/`): list sizes 3 to 5; each rendered intro is `INTRO_WORDS` words and contains "Bunker B-12", the campus name and "from around"; each outro is `OUTRO_WORDS` words, contains "Bunker B-12" and ends with "Stay... underground."; no digit except in "B-12".
- `assemble.test.ts`: no date gives variant 0 (current texts); a fixed date gives a known variant; four consecutive dates give four distinct intros and the fifth repeats the first; Honesty_Lines unchanged under every variant; existing budget tests still pass.
- `prompt.test.ts`: with a reference, the prompt contains both strings and the "tone only" and "article material" instructions and the no-repeat, no-show-name, no-siren instructions; without it, the prompt equals the old output; the prompt contains no text from `docs/prompt.txt`'s example line.
- Pipeline test: the prompt sent to a fake LLM contains the reference for the build's date.

All tests use fakes and never call a network service.
