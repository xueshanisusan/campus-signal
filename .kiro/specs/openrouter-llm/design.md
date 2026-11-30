# Design Document

## Overview

The Http_Llm_Adapter (`createEnvLlmAdapter`, `src/summarize/llm.ts`) already posts to `LLM_API_URL` with model `LLM_MODEL` and key `LLM_API_KEY`. It was written to be endpoint-agnostic; OpenRouter's chat-completions endpoint is fully OpenAI-compatible, so the wire format requires zero changes.

This design adds two named defaults in `src/config/index.ts` (`LLM_API_URL_DEFAULT`, `LLM_MODEL_DEFAULT`), tightens the `not-configured` guard in `createEnvLlmAdapter` to check only `LLM_API_KEY` (URL and model fall back to defaults when unset), writes the MIT LICENSE file, and updates README, `.env.example` and `tech.md` to describe the new one-key setup.

The kiro-cli adapter and selector are untouched. No new runtime dependency is added.

## Architecture

No new module. All changes are within two existing files plus documentation:

```
src/config/index.ts
  + LLM_API_URL_DEFAULT = "https://openrouter.ai/api/v1/chat/completions"
  + LLM_MODEL_DEFAULT   = "google/gemini-2.0-flash-exp:free"

src/summarize/llm.ts   (createEnvLlmAdapter — minimal change to not-configured guard)
  BEFORE: error if apiKey OR url OR model is missing
  AFTER:  error only if apiKey is missing; url and model fall back to Config defaults

LICENSE                (new file, MIT text)
README.md              (updated: configuration section, license line)
.env.example           (updated: LLM_API_KEY note, LLM_API_URL, LLM_MODEL)
.kiro/steering/tech.md (updated: LLM section default values)
```

The call path is unchanged at runtime:

```
scripts/build-briefing.ts
  → selectLlmAdapter(LLM_MODE)
      → createEnvLlmAdapter(http, process.env)
            LLM_API_KEY  = env.LLM_API_KEY            (required; error if missing)
            LLM_API_URL  = env.LLM_API_URL  ?? LLM_API_URL_DEFAULT
            LLM_MODEL    = env.LLM_MODEL    ?? LLM_MODEL_DEFAULT
          → http.request(POST LLM_API_URL, Bearer LLM_API_KEY, body { model, messages })
```

## Components

### `src/config/index.ts` additions

```ts
/** OpenRouter chat-completions URL used as the default LLM endpoint (URL). Override with LLM_API_URL. */
export const LLM_API_URL_DEFAULT = "https://openrouter.ai/api/v1/chat/completions";

/** Default OpenRouter model for summarization (model identifier). Override with LLM_MODEL. */
export const LLM_MODEL_DEFAULT = "google/gemini-2.0-flash-exp:free";
```

Both are named exports with JSDoc unit comments, following the convention of every other constant in the file. Neither reads from `process.env`; they are pure compile-time defaults. The caller (`createEnvLlmAdapter`) combines them with `env.LLM_API_URL ?? LLM_API_URL_DEFAULT`.

### `src/summarize/llm.ts` — `createEnvLlmAdapter` guard change

The only code change:

```ts
// BEFORE
const apiKey = env.LLM_API_KEY;
const url = env.LLM_API_URL;
const model = env.LLM_MODEL;
if (!apiKey || !url || !model) {
  return { ok: false, error: { kind: "not-configured", message: "LLM_API_KEY, LLM_API_URL and LLM_MODEL must be set" } };
}

// AFTER
const apiKey = env.LLM_API_KEY;
const url = env.LLM_API_URL ?? LLM_API_URL_DEFAULT;
const model = env.LLM_MODEL ?? LLM_MODEL_DEFAULT;
if (!apiKey) {
  return { ok: false, error: { kind: "not-configured", message: "LLM_API_KEY must be set" } };
}
```

The rest of the function (`http.request`, response parsing) is unchanged. No other file imports `createEnvLlmAdapter`'s internal logic.

### `LICENSE`

Standard MIT License text. Copyright line: `Copyright (c) 2026 Kiroween Contributors`. Year 2026 matches the hackathon year from `product.md`. SPDX identifier: `MIT`.

## Data Models

No new types. `LlmError`, `LlmRequest`, `LlmAdapter` and `FakeLlm` are unchanged.

```ts
// src/config/index.ts — two new exports only
export const LLM_API_URL_DEFAULT: string;
export const LLM_MODEL_DEFAULT: string;
```

## Correctness Properties

This feature has no new pure function and no new property-based test target. The only logic change is a two-line guard simplification in `createEnvLlmAdapter`, fully covered by the updated unit tests described below.

## Error Handling

- Missing `LLM_API_KEY` → `not-configured` with the message `"LLM_API_KEY must be set"`.
- `LLM_API_URL` or `LLM_MODEL` missing → no error; defaults are used silently.
- If `LLM_API_KEY` is set but the OpenRouter call fails (e.g. 401, 429, network error) → the Http_Llm_Adapter already returns `request-failed` or `aborted` through `src/lib/http.ts`; no change needed.
- If the model returns a 402 (insufficient credits) or 404 (model not found), `http.ts` returns a non-2xx `request-failed` error with the HTTP status in the message; the caller treats it as a failed story, same as today.

## Testing Strategy

**Updated unit tests** (`src/summarize/llm.test.ts` or wherever `createEnvLlmAdapter` is tested):

- With only `LLM_API_KEY` set (no `LLM_API_URL`, no `LLM_MODEL`): the adapter makes an HTTP call to `LLM_API_URL_DEFAULT` with model `LLM_MODEL_DEFAULT`, using the fake HttpClient already in the test suite.
- With `LLM_API_URL` set explicitly: the adapter calls the explicit URL, not the default.
- With `LLM_MODEL` set explicitly: the adapter sends the explicit model, not the default.
- With `LLM_API_KEY` missing: returns `{ ok: false, error: { kind: "not-configured" } }`.
- Tests that previously asserted `not-configured` for a missing URL or model: updated to expect a successful HTTP call to the default endpoint/model instead.

No new property-based tests; the input space is a small finite set of env-variable combinations fully covered by examples.

**Config tests** (`src/config/kiro-cli.test.ts` or a new `src/config/llm.test.ts`):
- `LLM_API_URL_DEFAULT` is a non-empty string starting with `https://`.
- `LLM_MODEL_DEFAULT` is a non-empty string.

No integration tests that call the real OpenRouter endpoint; `test/helpers/no-network.ts` already blocks all external calls.
