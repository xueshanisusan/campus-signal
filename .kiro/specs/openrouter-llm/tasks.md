# Implementation Plan: openrouter-llm

## Overview

Wire the existing HTTP LLM adapter to OpenRouter by adding two config defaults (`LLM_API_URL_DEFAULT`, `LLM_MODEL_DEFAULT`) and relaxing the `not-configured` guard to require only `LLM_API_KEY`. Add the MIT LICENSE file. Update README, `.env.example` and `tech.md`.

Rules that apply to every task:
- NEVER read, print, grep, list or copy `.env`. Use `.env.example` if a variable name is needed.
- No new runtime dependency — no npm install in this spec.
- Named exports only, no default exports, no `any`, named constants with unit comments in `src/config/`.
- No test makes a real network call — `test/helpers/no-network.ts` already blocks all external access.
- The kiro-cli adapter and selector are untouched. The import-boundary test must still pass.

## Tasks

- [x] 1. Add config defaults for LLM URL and model
  - **Intent**: Give `LLM_API_URL` and `LLM_MODEL` fall-through defaults in `src/config/index.ts` so the adapter works with only `LLM_API_KEY` set.
  - **Expected Outcomes**: `LLM_API_URL_DEFAULT` and `LLM_MODEL_DEFAULT` are exported named constants; `npm run typecheck` passes.
  - [x] 1.1 Add `LLM_API_URL_DEFAULT` and `LLM_MODEL_DEFAULT` to `src/config/index.ts`
    - Add below the existing `LLM_MODE` constant:
      ```ts
      /** OpenRouter chat-completions URL used as the default LLM endpoint (URL). Override with LLM_API_URL. */
      export const LLM_API_URL_DEFAULT = "https://openrouter.ai/api/v1/chat/completions";

      /** Default OpenRouter model for summarization (model identifier). Override with LLM_MODEL. */
      export const LLM_MODEL_DEFAULT = "google/gemini-2.0-flash-exp:free";
      ```
    - _Requirements: 1.1, 1.2_
  - [x] 1.2 Add or extend config tests in `src/config/kiro-cli.test.ts` (or create `src/config/llm.test.ts`)
    - Assert `LLM_API_URL_DEFAULT` starts with `"https://"` and is non-empty.
    - Assert `LLM_MODEL_DEFAULT` is a non-empty string.
    - _Requirements: 1.1, 1.2_
  - **Relevant Context**: `src/config/index.ts:147–148` (existing `LLM_MODE` constant for style reference).

- [x] 2. Relax the `not-configured` guard in `createEnvLlmAdapter`
  - **Intent**: Change the guard from "fail if URL or model is missing" to "fall back to defaults"; keep failing only if `LLM_API_KEY` is absent. This is the only code change to production logic.
  - **Expected Outcomes**: `createEnvLlmAdapter` POSTs to `LLM_API_URL_DEFAULT` with `LLM_MODEL_DEFAULT` when only `LLM_API_KEY` is provided; missing URL/model no longer returns `not-configured`; missing key still does.
  - [x] 2.1 Update `createEnvLlmAdapter` in `src/summarize/llm.ts`
    - Import `LLM_API_URL_DEFAULT` and `LLM_MODEL_DEFAULT` from `src/config/index.js`.
    - Change the guard:
      ```ts
      const apiKey = env.LLM_API_KEY;
      const url = env.LLM_API_URL ?? LLM_API_URL_DEFAULT;
      const model = env.LLM_MODEL ?? LLM_MODEL_DEFAULT;
      if (!apiKey) {
        return { ok: false, error: { kind: "not-configured", message: "LLM_API_KEY must be set" } };
      }
      ```
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 1.7_
  - [x] 2.2 Update unit tests for `createEnvLlmAdapter`
    - Locate the existing tests (likely `src/summarize/llm.test.ts`).
    - Update or add tests:
      - With only `LLM_API_KEY` set: adapter calls the fake HttpClient at `LLM_API_URL_DEFAULT` with body containing `LLM_MODEL_DEFAULT`.
      - With `LLM_API_URL` set explicitly: adapter calls the explicit URL.
      - With `LLM_MODEL` set explicitly: adapter sends the explicit model.
      - With `LLM_API_KEY` missing: returns `{ ok: false, error: { kind: "not-configured", message: "LLM_API_KEY must be set" } }`.
      - Remove or update any test that previously asserted `not-configured` for a missing `LLM_API_URL` or `LLM_MODEL` — those now fall back to defaults instead.
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 5.1, 5.2_
  - **Relevant Context**: `src/summarize/llm.ts:39–75` (full `createEnvLlmAdapter`); `src/config/index.ts:147` (style of TTS_ENGINE for the `??` default pattern).

- [x] 3. Checkpoint — config and adapter changes
  - Run `npm run typecheck` and `npm test`. Ensure all tests pass, including the unchanged kiro-cli tests, before proceeding.

- [x] 4. Add MIT LICENSE file
  - **Intent**: Satisfy the hackathon submission requirement for an open-source license file at the repo root.
  - **Expected Outcomes**: `LICENSE` exists at the repo root with valid MIT text; README references it.
  - [x] 4.1 Create `LICENSE` at the repo root
    - Use the standard SPDX MIT text. Copyright line: `Copyright (c) 2026 Kiroween Contributors`. Full text:
      ```
      MIT License

      Copyright (c) 2026 Kiroween Contributors

      Permission is hereby granted, free of charge, to any person obtaining a copy
      of this software and associated documentation files (the "Software"), to deal
      in the Software without restriction, including without limitation the rights
      to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
      copies of the Software, and to permit persons to whom the Software is
      furnished to do so, subject to the following conditions:

      The above copyright notice and this permission notice shall be included in all
      copies or substantial portions of the Software.

      THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
      IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
      FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
      AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
      LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
      OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
      SOFTWARE.
      ```
    - _Requirements: 4.1, 4.2, 4.4_
  - **Relevant Context**: `product.md:88–94` (submission requirements).

- [x] 5. Update documentation
  - **Intent**: Ensure README, `.env.example` and `tech.md` all reflect the new one-key OpenRouter setup and the license.
  - **Expected Outcomes**: A contributor can configure the full pipeline from README alone; `.env.example` has the four LLM variables; `tech.md` LLM section names the defaults.
  - [x] 5.1 Update `README.md`
    - Add or update a "Configuration" section that covers:
      - `LLM_MODE` — `http` (default) or `kiro-cli`; for production use `http`.
      - `LLM_API_KEY` — required for `http` mode; set to your OpenRouter API key.
      - `LLM_API_URL` — optional; defaults to `https://openrouter.ai/api/v1/chat/completions`; can point at any OpenAI-compatible endpoint.
      - `LLM_MODEL` — optional; defaults to `google/gemini-2.0-flash-exp:free`; can be any model the endpoint supports.
      - Note that `LLM_API_KEY` and `OPENROUTER_API_KEY` take the same value when using OpenRouter for both LLM and TTS.
    - Add a license line, e.g. "MIT License — see [LICENSE](LICENSE)".
    - Do not read `.env`.
    - _Requirements: 2.4, 3.1, 3.2, 3.3, 4.3_
  - [x] 5.2 Update `.env.example`
    - Add or update the LLM block:
      ```
      # LLM adapter (http mode — OpenRouter or any OpenAI-compatible endpoint)
      # LLM_MODE=http                              # 'http' (default) or 'kiro-cli'
      # LLM_API_KEY=                               # Required for http mode; same value as OPENROUTER_API_KEY when using OpenRouter
      # LLM_API_URL=                               # Default: https://openrouter.ai/api/v1/chat/completions
      # LLM_MODEL=                                 # Default: google/gemini-2.0-flash-exp:free
      ```
    - Do not read `.env`.
    - _Requirements: 2.2, 3.4, 9.3 (kiro-cli spec), 5.6_
  - [x] 5.3 Update `.kiro/steering/tech.md`
    - In the LLM section, note that `LLM_API_URL` defaults to the OpenRouter chat-completions URL and `LLM_MODEL` defaults to `google/gemini-2.0-flash-exp:free`; that `LLM_API_KEY` takes the same value as `OPENROUTER_API_KEY` for the OpenRouter setup; and that overriding either variable points the adapter at a different endpoint or model.
    - _Requirements: 3.5_

- [x] 6. Final checkpoint — all tests pass
  - Run `npm run typecheck` and `npm test`. Confirm all tests pass, including import-boundary, kiro-cli property tests, and updated `createEnvLlmAdapter` tests.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["3"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["5.1", "5.2", "5.3"] },
    { "id": 6, "tasks": ["6"] }
  ]
}
```
