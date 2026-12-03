# Project Coding Rules (Non-Obvious Only)

- **All network calls via `src/lib/http.ts`** — the one exception is `src/tts/seed.ts` using `@openrouter/sdk`, which must itself supply timeout (`SEED_TTS_TIMEOUT_MS`), retry-on-429/5xx/timeout only, and typed `TtsError` mapping.
- **`Result<T, E>` from `src/types.ts` at every boundary** — never throw across module boundaries; throw only for programmer error (impossible state).
- **Layer import rule is enforced**: `src/web/` must not import from `ingest`, `summarize`, `tts`, `select`, `ground`, `length`, or `pipeline`. Violations caught by `test/web-import-boundary.test.ts`.
- **Tests run with real network blocked** — `test/helpers/no-network.ts` patches `fetch`, `http`, `https`, and `net` globally; pass fake `HttpClient` or `TtsAdapter` via constructor injection, never spy on global fetch.
- **Seed TTS adapter tests inject a fake `SpeechClient`** — never import `@openrouter/sdk` in test files; the real SDK is loaded only by `src/tts/seed.ts`.
- **`src/config/index.ts` is the only place for tunable constants** — every constant needs a JSDoc comment stating its unit (words, seconds, ms, etc.).
- **`LLM_MODE=kiro-cli` runs `kiro-cli` as a subprocess** — this is the one LLM path that doesn't go through `http.ts`; it uses `node:child_process` via `ProcessRunner`, never retries (each run costs credits), and uses `KIRO_CLI_TIMEOUT_MS`.
- **Piper TTS is `'piper'` default** — tests and local runs use it without credentials; never default to `'seed'` or allow tests to reach OpenRouter.
- **MP3s and episode JSON live on local disk under `BRIEFING_DEFAULT_DATA_DIR` (`./data`)** — no object storage, no DB, no bucket in v1.
- After every `.ts` save: run `npm run typecheck` and then `npx vitest --run <that file's test>`.
- Never read `.env` — use `.env.example` to discover env var names.
