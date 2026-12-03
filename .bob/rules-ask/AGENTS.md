# Project Documentation Rules (Non-Obvious Only)

- **Canonical specs** live in `.kiro/steering/product.md`, `.kiro/steering/tech.md`, `.kiro/steering/structure.md` — read these before answering architecture questions; they are the source of truth.
- **LLM adapter is dual-mode**: `LLM_MODE=http` (default) POSTs via `src/lib/http.ts`; `LLM_MODE=kiro-cli` runs `kiro-cli chat --no-interactive` as a subprocess that spends Kiro CLI credits — no project credential required.
- **TTS adapter is dual-engine**: `TTS_ENGINE=piper` (default) runs the `piper` binary + `ffmpeg` locally; `TTS_ENGINE=seed` calls ByteDance Seed Audio 1.0 via OpenRouter SDK. Voice quality, not API surface, is why Seed exists.
- **`src/web/` is the HTTP web player server** — it only reads published episode files from disk; it never triggers builds or calls the pipeline.
- **`scripts/build-briefing.ts`** is the only entry point that may call TTS or LLM — no synthesis happens at request time.
- **`content/fixtures/`** holds a fixture copy of the RSS XML for local testing without hitting the feed.
- **`SEED_TTS_VOICE` is an open question** — do not guess a value; it must be chosen by a listening test (`scripts/synthesize-seed-sample.ts`).
- **`piper` and `ffmpeg` are system prerequisites**, not npm packages — they must be on `PATH`; `kiro-cli` is similarly a system prerequisite for `LLM_MODE=kiro-cli`.
- **Phone path uses Twilio `<Play>` TwiML** — the MP3 is pre-generated; Twilio never calls a live TTS endpoint. This is intentional (cold TTS call = silence in caller's ear).
