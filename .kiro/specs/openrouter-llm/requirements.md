# Requirements Document

## Introduction

The summarize step calls an `LlmAdapter` whose HTTP implementation (`createEnvLlmAdapter`) already reads `LLM_API_KEY`, `LLM_API_URL` and `LLM_MODEL` from the environment. The project already holds an `OPENROUTER_API_KEY` for Seed TTS. This feature routes the HTTP LLM adapter through OpenRouter — the same key, the same endpoint base URL, a cheap or free model — so that no second credential is required and the production demo runs end-to-end with one API key.

It also adds an MIT `LICENSE` file, required by the hackathon submission rules (see `product.md` Submission requirements).

The `kiro-cli` LLM mode remains in the codebase unchanged as a local fallback, but the documented and default production path is `LLM_MODE=http` pointing at OpenRouter.

Out of scope: changing the HTTP adapter's wire format, changing how TTS works, adding a new adapter interface, and removing the kiro-cli adapter.

## Glossary

- **Http_Llm_Adapter**: The existing `createEnvLlmAdapter` in `src/summarize/llm.ts`. Reads `LLM_API_KEY`, `LLM_API_URL` and `LLM_MODEL` from the environment. Unchanged by this feature.
- **LLM_API_KEY**: The environment variable the Http_Llm_Adapter reads for the Bearer token. This feature sets its production value to the same `OPENROUTER_API_KEY` already used by the Seed TTS adapter.
- **LLM_API_URL**: The environment variable for the HTTP endpoint. The OpenRouter chat-completions URL is `https://openrouter.ai/api/v1/chat/completions`.
- **LLM_MODEL**: The environment variable for the model identifier. For OpenRouter, any supported chat model can be named here; the recommended default for this project is a free or low-cost model (e.g. `google/gemini-2.0-flash-exp:free`).
- **OpenRouter_Endpoint**: The OpenAI-compatible chat-completions endpoint at `https://openrouter.ai/api/v1/chat/completions`, which the Http_Llm_Adapter already supports via its POST to `LLM_API_URL` with a JSON body of `{ model, stream: false, messages: [{ role: "user", content: prompt }] }`.
- **Config_Defaults**: Named constant defaults in `src/config/index.ts` for `LLM_API_URL` and `LLM_MODEL`, used only when the corresponding environment variable is unset.
- **MIT_License**: The open-source license text placed in `LICENSE` at the repo root, required by the hackathon submission rules.
- **Env_Example**: The `.env.example` file that documents every environment variable name without revealing secret values.

## Requirements

### Requirement 1: Default the HTTP LLM adapter to the OpenRouter endpoint

**User Story:** As the project owner, I want `LLM_MODE=http` to work against OpenRouter out of the box, so that one API key covers both TTS and summarization and the demo runs from a clean checkout with minimal environment setup.

#### Acceptance Criteria

1. THE Config SHALL export `LLM_API_URL_DEFAULT`, a named constant whose value is `"https://openrouter.ai/api/v1/chat/completions"`, with a JSDoc comment stating the unit is a URL.
2. THE Config SHALL export `LLM_MODEL_DEFAULT`, a named constant whose value is a cheap or free OpenRouter chat model identifier (e.g. `"google/gemini-2.0-flash-exp:free"`), with a JSDoc comment stating the unit is a model identifier.
3. WHEN `LLM_API_URL` is unset in the environment, THE Http_Llm_Adapter SHALL use `LLM_API_URL_DEFAULT` as the endpoint URL, so that no value needs to be set for a standard OpenRouter call.
4. WHEN `LLM_MODEL` is unset in the environment, THE Http_Llm_Adapter SHALL use `LLM_MODEL_DEFAULT` as the model identifier.
5. THE Http_Llm_Adapter SHALL continue to return a `not-configured` error ONLY when `LLM_API_KEY` is unset or empty, since `LLM_API_URL` and `LLM_MODEL` now have defaults.
6. WHEN `LLM_API_KEY` is unset or empty, THE Http_Llm_Adapter SHALL return `{ ok: false, error: { kind: "not-configured", message: "LLM_API_KEY must be set" } }`.
7. WHEN `LLM_API_URL` or `LLM_MODEL` are set explicitly in the environment, THE Http_Llm_Adapter SHALL use the explicit value, overriding the default, so that the caller is never locked in to OpenRouter.

### Requirement 2: Share the OpenRouter API key between TTS and LLM

**User Story:** As the project owner, I want one API key to serve both the Seed TTS adapter and the HTTP LLM adapter, so that the production demo needs only one secret.

#### Acceptance Criteria

1. THE Http_Llm_Adapter SHALL read the Bearer token from `LLM_API_KEY` in the environment (unchanged behavior).
2. THE `.env.example` SHALL document that `LLM_API_KEY` can be set to the same value as `OPENROUTER_API_KEY`, with a comment explaining that OpenRouter uses one key for both TTS and LLM.
3. THE Config SHALL NOT merge `LLM_API_KEY` and `OPENROUTER_API_KEY` into one variable — they remain separate names, allowing a future operator to use different keys for each service.
4. THE README SHALL state clearly that for the OpenRouter setup, `LLM_API_KEY` and `OPENROUTER_API_KEY` take the same value.

### Requirement 3: Document the OpenRouter LLM setup

**User Story:** As a new contributor, I want clear documentation on how to configure the LLM for the production demo, so that I can run the full pipeline from a clean checkout.

#### Acceptance Criteria

1. THE README SHALL include a "Configuration" section (or update the existing one) listing `LLM_MODE`, `LLM_API_KEY`, `LLM_API_URL` and `LLM_MODEL`, each with its default and an explanation of what it controls.
2. THE README SHALL state that for the OpenRouter path, `LLM_API_KEY` takes the OpenRouter key, `LLM_API_URL` defaults to the OpenRouter chat endpoint, and `LLM_MODEL` defaults to `LLM_MODEL_DEFAULT`.
3. THE README SHALL state that `LLM_API_URL` and `LLM_MODEL` can be overridden to point at any OpenAI-compatible endpoint, so that the HTTP adapter is not silently tied to OpenRouter.
4. THE `.env.example` SHALL list `LLM_MODE=`, `LLM_API_KEY=`, `LLM_API_URL=` and `LLM_MODEL=` with no secret values, each with a brief comment that names its default and allowed values.
5. THE `.kiro/steering/tech.md` SHALL note that `LLM_API_URL` defaults to the OpenRouter chat-completions URL and `LLM_MODEL` defaults to `LLM_MODEL_DEFAULT`, so that the steering file stays current with Config.
6. THE documentation changes SHALL be made without reading or printing `.env`.

### Requirement 4: Add an open-source LICENSE file

**User Story:** As the project owner, I want an MIT LICENSE file at the repo root, so that the hackathon submission satisfies the "open source license file" requirement.

#### Acceptance Criteria

1. A file named `LICENSE` SHALL exist at the repository root.
2. THE `LICENSE` file SHALL contain the MIT License text, with the copyright year and holder filled in.
3. THE `README.md` SHALL reference the license (e.g. "MIT License — see LICENSE").
4. THE `LICENSE` file SHALL use the standard SPDX MIT text so that tools that inspect licenses recognize it without ambiguity.

### Requirement 5: Preserve existing behavior and tests

**User Story:** As a maintainer, I want all existing tests to pass unmodified, so that this feature introduces no regression.

#### Acceptance Criteria

1. WHEN `LLM_MODE` is unset or `'http'`, THE build script SHALL use the Http_Llm_Adapter exactly as before, with only the `not-configured` guard changed to check `LLM_API_KEY` alone (since URL and model now have defaults).
2. THE existing `createEnvLlmAdapter` unit tests SHALL pass without modification, except tests that assert a `not-configured` error for a missing URL or model, which SHALL be updated to reflect that those fields now fall back to defaults rather than triggering an error.
3. WHEN `LLM_MODE=kiro-cli`, THE build script SHALL behave exactly as before this feature.
4. THE import-boundary test (`test/web-import-boundary.test.ts`) SHALL continue to pass without modification.
5. All property-based tests for `cleanKiroCliOutput` and `selectLlmAdapter` SHALL continue to pass without modification.
