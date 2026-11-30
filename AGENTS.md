# AGENTS.md

This file provides guidance to agents when working with code in this repository.

Detail: .kiro/steering/{product,tech,structure}.md

Campus news → 60–120 s audio briefing, heard over a phone call.

## Commands

```
npm test                              # run all tests (vitest --run)
npx vitest --run src/ingest/ingest.test.ts   # run a single test file
npm run typecheck                     # tsc --noEmit
npm run build-briefing                # batch TTS + publish (tsx scripts/build-briefing.ts)
npm start                             # web server (tsx src/web/server.ts)
```

## Hard rules

MUST
- Script 150–300 English words (60–120 s @150wpm). Longer is a defect.
- Never invent facts; every sentence traceable to source text.
- Audio must be self-sufficient; nothing visual-only.
- Pre-generate MP3 in batch; phone path and web player only serve the published file. No TTS or LLM call at request time. TTS spend only in scripts/build-briefing.ts, never when the story set is unchanged or nothing is published.
- TTS engine is chosen by TTS_ENGINE in src/config/ ('piper' default for tests/local; 'seed' for production). Credentials come from environment variables only; tests never call a real TTS service. Seed uses the official `@openrouter/sdk` (exact version pinned), imported only in src/tts/seed.ts; tests inject a fake client and never import it.
- Campus-specific values live in src/config/ only.

MUST NOT
- No call-in / recording / moderation in v1.
- No vector DB, embeddings, RAG, queue, ORM, auth, accounts.
- No new runtime dependency without a line in tech.md. The only one allowed so far is `@openrouter/sdk` (Seed TTS).
- Every network call goes through src/lib/http.ts, except the Seed adapter's SDK call, which must provide its own timeout, retry-only-on-429/5xx/timeout and typed TtsError mapping.

ASK, DON'T DECIDE: campus+feed URL, phone number owner, web fallback, Seed speaker id / SEED_TTS_VOICE (TTS is decided: Piper for tests/local, Seed Audio via OpenRouter for production; key in OPENROUTER_API_KEY, env only).

## Code style

- Named exports only — no default exports.
- No `any`.
- `Result<T, E>` (from `src/types.ts`) at module boundaries; `throw` only for programmer error.
- Layers import downward only: `ingest → summarize → tts → publish`; `src/web/` reads publish only, never imports ingest/summarize/tts/select/ground/length/pipeline.
- Shared types in `src/types.ts` only.
- kebab-case filenames, one responsibility per file.
- All tunable constants (word budgets, timeouts, URLs, voice ids) are named exports in `src/config/index.ts` with a JSDoc comment stating the unit.
- Tests co-located with source (`*.test.ts` sibling) or under `test/`; both locations are picked up by vitest.
- Tests must never make real network calls — `test/helpers/no-network.ts` is a vitest setup file that blocks all external network access (loopback 127.0.0.1 is allowed).
- Never read `.env`; use `.env.example` to discover variable names.
- Property-based tests use `fast-check`; modules meant as pure-function targets are `ingest/normalize.ts`, `select/select.ts`, `length/length.ts`.
- Prompt text lives in `summarize/prompt.ts`, never inline in a function body.
