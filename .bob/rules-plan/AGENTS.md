# Project Architecture Rules (Non-Obvious Only)

- **Layer order is a hard invariant**: `ingest → summarize → tts → publish`; telephony and web are read-only consumers of `publish`. This is verified by `test/web-import-boundary.test.ts`.
- **Pure-core modules are intentional**: `ingest/normalize.ts`, `select/select.ts`, `length/length.ts` have no I/O, no clock, no randomness — they exist as property-based testing targets. Do not add side effects.
- **No new runtime dependency without tech.md entry** — the only allowed runtime dependency added so far is `@openrouter/sdk`; `piper`, `ffmpeg`, `kiro-cli` are system prerequisites.
- **TTS spend is batch-only** — the build skips TTS if the selected story set is unchanged or nothing is published; the web server and phone webhook are purely static file servers.
- **Script word budget is load-bearing** — the LLM is prompted with specific per-story word targets (`STORY_WORDS_PASS_*` in config) derived from `MIN_SCRIPT_WORDS`/`LENGTH_BUDGET_WORDS`; changing these requires re-testing the full ingest→publish pipeline.
- **Build lock prevents concurrent runs** — `src/pipeline/lock.ts` uses a JSON lock file under `BRIEFING_DEFAULT_DATA_DIR`; the lock has a grace-period deadline (`BUILD_LOCK_GRACE_SECONDS`) so a crashed build doesn't block forever.
- **No audio streaming** — both Piper and Seed adapters produce a complete `Buffer`/file before the caller sees any output. The `@openrouter/sdk` stream is drained into one Buffer in the Seed adapter.
- **Config is campus-agnostic by design** — adding a new campus means only changing `src/config/index.ts` values; no module logic should encode "MIT" or any campus-specific string.
- **`Result<T, E>` over exceptions at boundaries** — plan error flows as typed discriminated unions, not try/catch chains; `throw` only for state that should never occur.
- **Kiro CLI adapter never retries** — each subprocess run costs credits; design tasks involving it to be idempotent at the pipeline level, not by retrying the subprocess.
