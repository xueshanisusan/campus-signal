# Implementation Plan: episode-archive

## Overview

The plan builds the archive bottom-up in TypeScript (Node 22, ESM, Vitest, fast-check). Config constants come first. Then the pure modules (archive index parser/serializer, backfill grouping) with their property tests. Then the publish-layer archive writer and the one change in `run.ts`. Then the web loader and routes with the `episode` lookup. Then the renderer sections, `signal.css` parity, and `player.js` episode switching. Then `scripts/backfill-archive.ts` with its spend guards. Then amendments to the sibling specs, README and existing tests. Then the import-boundary and dependency tests.

No task makes a real network call. Tests inject fakes for TTS, LLM and HTTP, and use `test/helpers/no-network.ts`. Steering files (`product.md`, `tech.md`, `structure.md`, `AGENTS.md`) are not edited by any task (Requirement 20.1). Operator-only steps that spend money or need human listening are in the final section "Manual / operator steps" and are not agent tasks.

## Tasks

- [x] 1. Config constants and page text
  - [x] 1.1 Add archive, backfill, brand, nav, team and join constants to `src/config/index.ts`
    - Add `ARCHIVE_LIST_SIZE` (5), `BACKFILL_MAX_AGE_DAYS` (30), `BACKFILL_MAX_DATES_TRIED` (20), `SEED_COST_PER_EPISODE_MIN_USD` (0.15), `SEED_COST_PER_EPISODE_MAX_USD` (0.30), `EPISODE_LENGTH_CEILING_SECONDS` (120), each with a JSDoc comment stating its unit
    - Add `BRAND_FREQUENCY_LABEL` ("101.5 FM", the only place the frequency is defined), `BRAND_FREQUENCY_FICTIONAL_MARKER` ("fictional"), `NAV_LINKS` (Episodes, Team, Join anchors), `FICTIONAL_TEAM` (two members: name, role, Bunker B-12 bio, no outlet names), `TEAM_FICTIONAL_NOTE`, `JOIN_PANEL_TEXT` (heading, body, "Not active yet: season 2")
    - Named exports only, no `any`
    - _Requirements: 4.6, 5.11, 8.7, 14.2, 15.3, 17.12, 21.1, 21.2, 21.5, 21.10_
  - [x] 1.2 Add page text constants for "Why Listen?", "Bunker B-12", hero, tags, side-column notes and footer
    - Three "Why Listen?" cards with reasons from `product.md` (audio alone is enough, 60 to 120 seconds, every sentence traceable and ungroundable stories dropped)
    - Bunker B-12 lead paragraph describing how a briefing is made, and spec rows built by formatting `FEED_URLS.length`, `MIN_EPISODE_SECONDS`, `EPISODE_LENGTH_CEILING_SECONDS`, `STORY_COUNT_CAP` and the TTS engine name, with no literal numbers
    - Hero tags stating only true facts (for example "No ads", "No sign-up needed"), no schedule claims
    - Footer disclaimer (outfit, Bunker B-12 setting, Fictional_Team and the frequency label are fictional, so the footer states that "101.5 FM" is fictional; news is summarized from real campus feeds; project is open source) and the Transmission_Log note formatted from the Listed_Episode count
    - Use "from around City College" built from `CAMPUS_SHORT_NAME`; name no outlet
    - _Requirements: 7.3, 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10, 14.5, 21.3_
  - [x] 1.3 Write unit tests for the new config and the audio-template scans (required: guards recorded owner decisions)
    - Assert each new constant value and that `ARCHIVE_LIST_SIZE` is 5; assert `BRAND_FREQUENCY_LABEL` is "101.5 FM" and `BRAND_FREQUENCY_FICTIONAL_MARKER` is non-empty
    - Scan intro, outro, Dateline, announcer variants and Seed style direction for each `FICTIONAL_TEAM` name and for `BRAND_FREQUENCY_LABEL` (the string "101.5 FM" and the bare "101.5"), and fail on any match, so the frequency is never spoken in the audio
    - Assert `FICTIONAL_TEAM` bios and `TEAM_FICTIONAL_NOTE` name no outlet and `TEAM_FICTIONAL_NOTE` is non-empty
    - _Requirements: 14.3, 14.6, 14.7, 17.12, 21.1, 21.4_

- [x] 2. Pure modules: archive index and backfill grouping
  - [x] 2.1 Create `src/publish/date.ts` and `src/publish/archive-index.ts`
    - Extract the real-calendar-date check from `episode-json.ts` into `date.ts` and reuse it from both modules
    - Implement `ArchiveEntry`, `ArchiveIndex`, `ArchiveIndexParseError`, `serializeArchiveIndex` (fixed key order), `parseArchiveIndex`, `ARCHIVE_INDEX_FILE`, `ARCHIVE_DIR`
    - Parser rejects invalid JSON, bad status, bad or non-real id, duplicate id, and `reason` on a non-rejected entry; returns a typed error naming the field; no `fs` import and no write function
    - _Requirements: 1.4, 1.5, 1.10, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.8_
  - [x] 2.2 Write property test for the archive index round trip
    - **Property 1: Archive_Index round trip**
    - In `src/publish/archive-index.property.test.ts`, at least 100 runs, tag `// Feature: episode-archive, Property 1: Archive_Index round trip`
    - **Validates: Requirements 2.7**
  - [x] 2.3 Write property test for index validation errors
    - **Property 2: Archive_Index rejects invalid status, malformed id, and duplicate id**
    - Same file, tag `// Feature: episode-archive, Property 2: ...`
    - **Validates: Requirements 2.3, 2.4, 2.5, 1.10**
  - [x] 2.4 Write property test for invalid JSON
    - **Property 3: Archive_Index parser never partially succeeds on invalid JSON**
    - Same file, tag `// Feature: episode-archive, Property 3: ...`
    - **Validates: Requirements 2.6**
  - [x] 2.5 Create `src/select/backfill-group.ts`
    - Implement `groupIntoCandidates(GroupingInput): Candidate[]` as a pure function: bucket by campus-local date, ignore unparsable or future `pubDate`, exclude used guids, dates not strictly before today and `latestPairDate`, archived dates, dates older than `maxAgeDays`, empty dates; cap each date at `storyCountCap`; order stories newest first with lower `guid` on ties; return dates newest first
    - No clock, no I/O, no randomness
    - _Requirements: 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [x] 2.6 Write property test for grouping exclusions and cutoffs
    - **Property 4: Grouping excludes used guids and respects the age and archived-date cutoffs**
    - In `src/select/backfill-group.property.test.ts`, tag `// Feature: episode-archive, Property 4: ...`
    - **Validates: Requirements 5.3, 5.4, 5.5, 5.10**
  - [x] 2.7 Write property test for story capping and order
    - **Property 5: Grouping caps and orders each Candidate's stories**
    - Same file, tag `// Feature: episode-archive, Property 5: ...`
    - **Validates: Requirements 5.6**
  - [x] 2.8 Write property test for candidate date order
    - **Property 6: Candidate_Dates are listed newest first**
    - Same file, tag `// Feature: episode-archive, Property 6: ...`
    - **Validates: Requirements 5.7, 1.4**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Publish-layer archive writer and pipeline change
  - [x] 4.1 Create `src/publish/archive.ts`
    - Export `writeAtomically` from `publish.ts` for reuse (no behavior change)
    - Implement `writeArchiveEntry` (write MP3, then `episode.json`, then the index entry; temp name plus rename; re-sort the index newest first; `durationSeconds` from `measureMp3DurationSeconds` rounded; `storyCount` from the episode; same-origin replace allowed with `replace: true`; different-origin overwrite returns `id-conflict`; ownership check before each write)
    - Implement `readArchiveIndex` (missing file is an empty index) and `setArchiveEntryStatus` (approve; reject deletes the copy first and records `reason`; `not-found` when no `pending-review` entry)
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 3.3, 3.4, 8.2, 8.3, 8.4_
  - [x] 4.2 Write property test for duration and story count fields
    - **Property 13: Duration and story count fields match the archived copy**
    - In `src/publish/archive.property.test.ts`, using the test MP3 builder, tag `// Feature: episode-archive, Property 13: ...`
    - **Validates: Requirements 1.6, 1.7**
  - [x] 4.3 Write unit tests for the archive writer
    - Write order (MP3, JSON, index) with a simulated failure between steps so the index never references a missing file
    - Same-origin replace, cross-origin `id-conflict`, approve, reject with copy deletion, `not-found`
    - _Requirements: 1.8, 1.9, 3.3, 3.4, 8.2, 8.3, 8.4_
  - [x] 4.4 Call `writeArchiveEntry` from `src/pipeline/run.ts`
    - Insert a step after the duration check and before `publish`: write the entry with origin `build`, status `approved`, `replace: true`
    - On failure return `failed(..., "publish", ...)` without publishing the Latest_Pair; map `id-conflict` to reason code `archive-id-conflict`
    - Leave the unchanged-Selected_Set early return, lock handling and the Latest_Pair file names and format untouched, so no archive write and no extra TTS/LLM call happens in those cases
    - The Pipeline entry carries status `approved` because the Latest_Pair is served without an approval step (the manual Seed_Listen_Check after each build stays an operator step)
    - _Requirements: 1.3, 3.1, 3.2, 3.4, 3.5, 3.6, 8.7_
  - [x] 4.5 Write pipeline tests for archiving
    - In `src/pipeline/run.archive.test.ts`: archive entry written before the Latest_Pair, failed archive write blocks publish, unchanged set writes nothing, TTS and LLM call counts unchanged by archiving, `archive-id-conflict` case
    - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6_

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Web loader and routes with `?episode` lookup
  - [x] 6.1 Extend `src/web/episode-loader.ts`
    - Add `ListedEpisode`, `loadListedEpisodes(dataDir)` (approved entries only, skip entries whose copy is missing, unparsable or has an empty MP3, report `indexError` and `skipped`, never throw, at most `ARCHIVE_LIST_SIZE`) and `findListedEpisode(listed, id)` (exact string equality)
    - Import only read-side publish items (`parseArchiveIndex`, `parseEpisode`, file name constants)
    - _Requirements: 8.1, 9.5, 9.8, 9.9, 9.10, 17.8_
  - [x] 6.2 Write property test for exact-match, path-safe lookup
    - **Property 12: Episode lookup by id is exact-match and path-safe**
    - In `src/web/episode-lookup.property.test.ts`, tag `// Feature: episode-archive, Property 12: ...`
    - **Validates: Requirements 9.4, 9.5**
  - [x] 6.3 Add the `episode` query handling to routes
    - Add `url: URL` to `RouteContext` (parsed once in `handler.ts`) and a pure `singleQueryValue` helper (absent, single non-empty value, or invalid for repeated or empty)
    - Update `root.ts`, `episode-json.ts` and `episode-mp3.ts`: invalid or unmatched or non-approved id gives 404 `{ "error": "episode-not-found" }`; a match serves the Archive_Copy through the existing range, ETag, 304 and HEAD code, with the path built only from the matched index `id`; no parameter serves the Default_Episode
    - Add `episodeId` to the request log line only for a matched id; log no other query data; no file writes
    - Pass `listedEpisodes` and the Selected_Episode into the page input and set the audio `src` per Requirement 11.1
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.11, 9.12, 9.13, 11.1_
  - [x] 6.4 Write loader tests
    - In `src/web/episode-loader.archive.test.ts`: missing or corrupt index tolerated, one bad entry excluded, only `approved` entries listed, `pending-review` and `rejected` never served
    - _Requirements: 8.1, 9.8, 9.9, 9.10_
  - [x] 6.5 Write route tests for the `episode` query
    - In `src/web/routes/*.archive.test.ts`: matching id serves that copy with correct range, ETag, 304 and HEAD behavior; repeated, empty, unknown and non-approved ids give 404; no-parameter behavior unchanged; no file written; no outbound call
    - Add a loopback sanity test that `GET /` with five fixture Listed_Episodes reads the index once and at most five `episode.json` files and returns its first byte in under 200 ms (the 200 ms target on the reference demo host is also a manual step)
    - _Requirements: 9.2, 9.3, 9.4, 9.6, 9.7, 9.11, 9.12, 9.13, 17.7_

- [x] 7. Renderer sections
  - [x] 7.1 Extend `PageText`/`RenderInput` and render the top bar and hero
    - Add `navLinks`, `team`, `teamNote`, `joinPanelText`, `listedEpisodes`, `transmissionLogNote`, `Brand.frequencyFictionalMarker`
    - Implement `renderFrequencyLabel` (one helper used by top bar, hero pill and player bar; empty label omits label and marker) and `renderNav` (empty for no links, omits a link whose target section is absent)
    - `renderFrequencyLabel` shows "101.5 FM" from `BRAND_FREQUENCY_LABEL` together with the visible "fictional" marker in the top bar, the hero pill and the player bar label, and renders no other frequency number (no per-episode frequency, no range)
    - `renderNav` outputs only in-page anchors: each `href` is `#` plus the `id` of a section present on the page ("Episodes", "Team", "Join" labels from `NAV_LINKS`), and no link to another page, another origin or `/episode.json`
    - Render sections in the Design_Source order (top bar, hero, ticker, Transmission Log, Why Listen?, Broadcast Team, Bunker B-12, footer) with the Design_Source decorative SVG artwork inside `aria-hidden` containers
    - Escape every dynamic value with `escapeHtml`
    - _Requirements: 12.2, 12.4, 21.1, 21.2, 21.5, 21.6, 21.10, 21.11_
  - [x] 7.2 Render the Transmission Log section
    - Add `renderTransmissionLog` (`<section id="episodes">`, `<h2>`, native `<a href="/?episode=<id>">` per entry, date, story titles, story count, duration, bezel from day of month, `aria-current` on the selected entry, no `<button>`, `data-src` or `.wav`); omit the section when empty
    - Add `formatMinutesSeconds` as a re-export of `formatTime` in `src/web/player/progress.ts` so one implementation exists
    - _Requirements: 7.2, 7.3, 7.4, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 17.1_
  - [x] 7.3 Write property test for Transmission_Log count and order
    - **Property 7: Transmission_Log entry count and order**
    - In `src/web/render.archive.property.test.ts`, tag `// Feature: episode-archive, Property 7: ...`
    - **Validates: Requirements 10.1, 7.2, 7.4**
  - [x] 7.4 Write property test for exclusive selection marking
    - **Property 8: Transmission_Log selection marking is exclusive**
    - Same file, tag `// Feature: episode-archive, Property 8: ...`
    - **Validates: Requirements 10.5**
  - [x] 7.5 Render Team, Join panel, Why Listen, Bunker B-12, side column and footer
    - `renderTeam` (`<section id="team">`, one `<h3>` per member from config, `initialsOf(name)`, visible "fictional characters" note from `TEAM_FICTIONAL_NOTE` shown in the Team section), `renderJoinPanel` (`id="join"`, heading, body, "Not active yet: season 2", field and button look as `aria-hidden` decoration, no form, input, button, `mailto:`, `tabindex`)
    - "Why Listen?" and "Bunker B-12" sections from `PageText` only; side column holds only the Join_Panel; write no monitor, testimonial screen, quote, attribution or star markup; footer disclaimer
    - _Requirements: 12.2, 13.1, 13.2, 13.3, 13.4, 13.9, 14.1, 14.4, 14.5, 14.8, 14.9, 15.1, 15.2, 15.3, 15.4, 17.1, 17.3, 21.3, 21.7_
  - [x] 7.6 Write property test for escaping in Transmission_Log and Team
    - **Property 9: Transmission_Log and Team rendering escape all dynamic text**
    - Same property file as 7.3, tag `// Feature: episode-archive, Property 9: ...`
    - **Validates: Requirements 10.7, 13.1**
  - [x] 7.7 Write property test for Team count and initials
    - **Property 10: Team section member count and initials track config**
    - Same file, tag `// Feature: episode-archive, Property 10: ...`
    - **Validates: Requirements 14.8, 14.9**
  - [x] 7.8 Render the fixed bottom player bar and data-driven lamps
    - Move the single `<audio>` and its controls into `<div class="player-bar" id="player">`, (the fixed bottom bar), placed after the top-bar nav and before the Transmission_Log links and the Transcript in document order, so keyboard order is nav, player bar controls, Transmission_Log links; hero play control comes from the Player_Script only
    - Render one channel lamp and one tuner-ring dot per Listed_Episode with `data-episode-id`; no fixed count, no per-episode frequency
    - Add the `aria-live="polite"` announcer element
    - _Requirements: 11.1, 11.12, 16.1, 16.4, 17.2, 21.8, 21.12_
  - [x] 7.9 Write renderer structural and content tests (required: guards recorded owner decisions)
    - In `src/web/render.archive.test.ts`: exactly one `<h1>`, no skipped heading level, exactly one `<audio>`; sections appear in the Design_Source order; decorative SVG artwork sits in `aria-hidden` containers; no `<form`, `<input`, `type="email"`, `mailto:`, `autocomplete`; no Design_Source replaced sentences (list kept in the test); no outlet name and no claim about editors, listener counts, ratings, awards, locations or schedule; no Design_Source text that Requirements 13 to 15 do not retain
    - Frequency (21.1, 21.2, 21.5, 21.6): "101.5 FM" appears with the visible "fictional" marker in the top bar, the hero pill and the player bar; the label and marker are both omitted when `BRAND_FREQUENCY_LABEL` is empty; the page contains no other frequency number (no per-episode frequency, no "12 mi" range); the footer states the frequency is fictional
    - Testimonial dropped (21.7): the page markup contains no monitor frame, no testimonial quote text ("rations"), no attribution ("Lower Deck Gazette") and no star rating; the side column of the Transmission_Log section holds only the Join_Panel
    - Navigation (21.10, 21.11): every nav `href` starts with `#` and equals `#` plus an `id` that exists in the same page; labels equal the config labels; a link whose section is omitted (for example no Listed_Episodes, so no `#episodes`) is omitted; no `<a>` in the top bar points to another page, another origin or `/episode.json`
    - Player bar (21.8, 21.12): the single `<audio>` sits inside `.player-bar`; in document order the top-bar nav links come before the player bar controls, and the player bar controls come before the Transmission_Log links and the Transcript
    - Fictional note (14.4): the Team section contains the visible fictional-characters note; empty-state omits the log; Fictional_Team names absent from templates
    - _Requirements: 7.4, 10.2, 12.2, 12.4, 13.7, 13.8, 13.11, 13.12, 14.4, 14.7, 15.7, 17.1, 17.2, 17.3, 21.2, 21.3, 21.5, 21.6, 21.7, 21.8, 21.10, 21.11, 21.12_
- [x] 8. Stylesheet parity with the Design_Source
  - [x] 8.1 Update `src/web/assets/signal.css`
    - Reproduce the Design_Source `:root` custom properties with identical names and values, add `--player-height`
    - Reproduce the 900px and 640px breakpoints and `prefers-reduced-motion` rules, the Transmission_Log, Team, Join_Panel and spec-row styles, 44px-high log links with a visible focus indicator
    - Make `.player-bar` `position: fixed; bottom: 0`; set `body` `padding-bottom: var(--player-height)` and `scroll-padding-bottom: var(--player-height)`; keep 320px reflow and contrast rules
    - _Requirements: 12.1, 12.3, 12.4, 17.4, 17.5, 21.8, 21.9, 21.12_
  - [x] 8.2 Write stylesheet parity tests
    - Diff `:root` properties against `campus-signal/index.html` and fail on any difference; assert the `max-width:900px`, `max-width:640px` and `prefers-reduced-motion:reduce` blocks, `position: fixed` bar, body padding and `scroll-padding-bottom`; assert page plus CSS plus script is at most 150 KB for five Listed_Episodes and a five-story Transcript
    - _Requirements: 12.6, 12.7, 17.6, 21.9, 21.12_
  - [x] 8.3 Write fixed player bar layout tests (required: guards recorded owner decision)
    - In `src/web/assets/signal.player-bar.test.ts`: `--player-height` is defined in `:root`; `.player-bar` is `position: fixed` at the bottom; `body` has `padding-bottom: var(--player-height)` and `scroll-padding-bottom: var(--player-height)`; no rule inside the 900px, 640px or reduced-motion media blocks removes that padding or the fixed positioning, so the reserved space also holds at 320 CSS pixels and at 200 percent zoom (equal to a 640 px layout viewport); no content section is given `position: fixed` or a `z-index` above the bar
    - Assert in the rendered page that the footer comes after the Transcript and the Transmission_Log in document order, so scrolling to the end reveals them above the reserved space
    - _Requirements: 17.4, 21.8, 21.9, 21.12_

- [x] 9. Player script episode switching
  - [x] 9.1 Add `knobAngleForSelection` to `src/web/player/progress.ts`
    - Pure and DOM-free: evenly spaced angles from -80 to 80 in list order, 0 for a single item, `KNOB_START_DEGREES` when `count` is 0 or no selection
    - _Requirements: 16.2, 16.7_
  - [x] 9.2 Write property test for knob angle mapping
    - **Property 11: Knob angle mapping is bounded and monotonic, with the single- and zero-item special cases**
    - In `src/web/player/progress.knob.property.test.ts`, tag `// Feature: episode-archive, Property 11: ...`
    - **Validates: Requirements 16.2**
  - [x] 9.3 Update `src/web/assets/player.js`
    - Mirror `knobAngleForSelection` by hand; intercept unmodified clicks on Transmission_Log links and lamp/ring-dot elements; set `audio.src` to `/episode.mp3?episode=<id>`, update transcript, facts and ticker via `textContent` only, update `aria-current`, `history.pushState` and popstate sync, start playback, announce "Loaded episode" and the date in the live region, keep focus on the link
    - Light only the selected lamp and ring dot; knob click selects the next episode, stays `aria-hidden` and non-focusable; reduced motion skips transitions
    - Fall back to normal navigation on any failure; hero play control toggles the Shared_Player; only same-origin `GET /episode.json?episode=<id>` allowed; no `innerHTML` of episode values, no Join_Panel reference, no submit listener
    - _Requirements: 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 15.5, 15.6, 16.3, 16.5, 16.6_
  - [x] 9.4 Extend `player.behavior.test.ts`
    - Click-to-switch, back and forward sync, focus retention, live-region announcement, `textContent`-only writes, fallback to navigation on failure, no autoplay, one `<audio>`, modifier-key clicks not intercepted
    - _Requirements: 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.10_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Backfill script with spend guards
  - [x] 11.1 Create `scripts/backfill-archive.ts` flags, environment checks, lock and dry run
    - `main(deps)` with injectable env, http, tts, llm, clock, dir, logger, stdout, stderr, argv; `parseBackfillArgs` for `--dry-run`, `--confirm-spend`, `--max-tts-calls <n>`, `--approve <id>`, `--reject <id>`
    - Read `TTS_ENGINE`, `LLM_MODE`, `OPENROUTER_API_KEY`, `LLM_API_KEY`, `BRIEFING_DATA_DIR` from the environment only (never `.env`); require `seed` and `http` and exit non-zero naming the variable before any network call; never print secrets
    - Acquire the shared `<dir>/.build.lock`; log `skipped-locked` and exit 0 if held by a live build
    - Fetch feeds like the pipeline (merge, dedupe, skip failed feeds, non-zero exit if all fail), read the index and Latest_Pair, call `groupIntoCandidates`, print the plan, TTS cap and cost range from the config constants; without `--confirm-spend` behave as `--dry-run` (no LLM, TTS or file write)
    - JSON log line per stage with `briefingId`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.9, 4.10, 4.11, 4.12, 5.1, 5.2_
  - [x] 11.2 Add the confirmed generation loop to `scripts/backfill-archive.ts`
    - Copy a published, unarchived Latest_Pair into the archive as `build`/`approved` with no network call, counted toward the target
    - For each Candidate_Date up to the cap (`ARCHIVE_LIST_SIZE` or `--max-tts-calls`) and `BACKFILL_MAX_DATES_TRIED`: run the same normalize, too-thin, summarize, grounding, assemble, length and synthesize stages with the pipeline's functions, `generatedFor` set to the date; drop failed stories with pipeline reason codes; skip dates with no survivors or a short or over-budget script without any TTS call or file; record `rejected` entries (`duration-below-minimum`, `duration-unmeasurable`) and continue; stop with non-zero exit on a TTS adapter error and write no entry; write `backfill`/`pending-review` entries otherwise
    - Print the listen-check summary per new entry (id, MP3 path, JSON path, instruction), log the TTS call count, log `archive-short` and print the shortfall when fewer than the target; exit 0 on normal end; a second run makes no LLM or TTS call
    - _Requirements: 3.6, 4.8, 5.9, 5.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 7.1, 7.5_
  - [x] 11.3 Add `--approve` and `--reject` branches
    - Lock-protected, no-network branches calling `setArchiveEntryStatus`; reject sets `reason` `listen-check-failed`; unknown or non-`pending-review` id changes nothing and exits non-zero; a `rejected` date is never regenerated
    - After a successful `--approve`, print the exact repository paths the operator should commit (`data/episodes/index.json`, `data/episodes/<id>/episode.json`, `data/episodes/<id>/episode.mp3`); run no `git` command (the commit itself stays a manual step)
    - _Requirements: 8.2, 8.3, 8.4, 8.5, 21.13_
  - [x] 11.4 Add the `backfill-archive` npm script and make `.gitignore` allow approved archive files
    - `package.json` script `backfill-archive` (`tsx scripts/backfill-archive.ts`), no new dependency
    - `.gitignore`: add `data/episode.json`, `data/episode.mp3` (the Latest_Pair; the current `.gitignore` does not list them yet), `data/.build.lock` and `data/**/.*.tmp` (the temporary names `writeAtomically` uses)
    - Do not add any pattern that ignores `data/episodes/`, `data/episodes/index.json` or `data/episodes/<id>/episode.json|mp3`, so the Archive_Index and the approved Archive_Copies can be committed; non-approved copies are not excluded by pattern, because status lives in the index: the operator stages only the paths that `--approve` prints (task 11.3)
    - _Requirements: 17.10, 21.13, 21.14_
  - [x] 11.5 Write backfill script tests
    - In `scripts/backfill-archive.test.ts` with fake TTS, LLM and HTTP and `test/helpers/mp3.ts`: wrong or missing `TTS_ENGINE`, `LLM_MODE` and credentials exit before any call; dry run is the default; `--confirm-spend`; `--max-tts-calls`; lock-held skip; `.env` never read; no secret printed; TTS error stops the run and writes no entry; duration below minimum recorded as `rejected` and run continues; short script makes no TTS call; Latest_Pair copied without network; second run makes no calls; shortfall message; approve, reject and not-found
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 4.10, 5.2, 5.9, 6.4, 6.6, 6.7, 6.11, 7.1, 7.5, 8.2, 8.3, 8.4_
  - [x] 11.6 Write a `.gitignore` test for committable archive files (required: guards recorded owner decision)
    - In `test/gitignore-archive.test.ts`: read the repository `.gitignore` as text only; assert it lists `data/episode.json`, `data/episode.mp3`, `data/.build.lock` and `data/**/.*.tmp`; assert no line ignores `data/`, `data/episodes`, `data/episodes/`, `data/episodes/index.json`, `data/episodes/**`, `*.mp3` or `*.json` (simple pattern check against the paths `data/episodes/index.json`, `data/episodes/2026-01-01/episode.json` and `data/episodes/2026-01-01/episode.mp3`)
    - The actual commit of approved episodes is a manual operator step (see the manual section)
    - _Requirements: 21.13, 21.14_

- [x] 12. Spec amendments, README and existing tests
  - [x] 12.1 Amend the `campus-signal-frontend` spec documents
    - Edit `.kiro/specs/campus-signal-frontend/requirements.md` and `design.md` for each item in Requirement 18 (introduction, 1.1 to 1.4, 2.1 to 2.6, 3.1/3.2/3.5, 4.7, 5.2, 6.2, 7.6, 7.9, 7.10, 8.9, 9.2, 11.2, 11.5, 13.1/13.4, open questions 3 and 6, inline-player and no-nav criteria); mark D3 superseded; leave the criteria listed in 18.25 untouched; validate format after editing
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 18.9, 18.10, 18.11, 18.12, 18.13, 18.14, 18.15, 18.16, 18.17, 18.18, 18.19, 18.20, 18.21, 18.22, 18.23, 18.24, 18.25_
  - [x] 12.2 Amend the `web-player` and `briefing-pipeline` spec documents
    - Edit `web-player` requirements 1.2, 2.5, 2.6, 3, 4, 5, 6.1, 8.1, 8.5, 10.2, 11.1, 12.6, 14.2, 14.4, 14.6 and `briefing-pipeline` requirements 10.4, 10.5, 17 as listed in Requirement 19; leave 19.13 items untouched; validate format after editing
    - _Requirements: 19.1, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.8, 19.9, 19.10, 19.11, 19.12, 19.13_
  - [x] 12.3 Update `README.md`
    - Document `npm run backfill-archive`, its flags, the cost estimate, the ordered steps (dry run, confirmed run, listen to each MP3, approve or reject), which archive files are committed, and that later archive writes by the cron build must be committed or copied by the operator
    - Add a section for the manual side-by-side comparison results to be filled in by the operator
    - _Requirements: 8.6, 12.8, 20.7, 21.13, 21.15_
  - [x] 12.4 Update existing tests that contradict the amended behavior
    - Adjust existing frontend and web-player tests that assert a single episode with no list, no navigation links, an inline player, or a fixed channel count so they match Requirements 10, 11, 16 and 21; keep every still-in-force assertion
    - _Requirements: 18.3, 18.4, 18.5, 18.15, 18.24, 19.9_

- [x] 13. Import-boundary and dependency tests
  - [x] 13.1 Extend `test/web-import-boundary.test.ts`
    - Allow `archive-index.js` and the two file-name constants from `src/publish/`; still forbid every publish write function and every import from `ingest`, `summarize`, `tts`, `select`, `ground`, `length` and `pipeline`; assert the same for the new web modules
    - _Requirements: 17.8, 17.9, 19.8, 19.9_
  - [x] 13.2 Add a dependency and style guard test
    - Assert `package.json` runtime dependencies are unchanged (only `@openrouter/sdk` and the existing set), the new modules use named exports only, no `any`, kebab-case names, and the web player script and backfill script import no new package
    - _Requirements: 17.10, 17.11_

- [x] 14. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional example and unit test sub-tasks and can be skipped for a faster MVP. All 13 property-test sub-tasks are required (no `*`), as are the sub-tasks that guard recorded owner decisions (1.3, 7.9, 8.3, 11.6). Each property test is one sub-task with one fast-check test of at least 100 runs, tagged `// Feature: episode-archive, Property N: <title>`.
- Tests never call a real service. TTS, LLM and HTTP are fakes; `test/helpers/no-network.ts` stays active.
- Steering proposals from Requirement 20 stay notes only. Do not edit `.kiro/steering/*` or `AGENTS.md` in any task. The proposals are: `product.md` (five-episode archive with one shared player, dated copies, fictional team and setting, inactive Join_Panel, the Requirement 21 decisions), `tech.md` (`scripts/backfill-archive.ts` as a second non-cron TTS-spending entry point, `data/episodes/`, `episode` is a lookup key and never a path), `structure.md` (new publish archive modules, `src/select/backfill-group.ts`, the script, `data/episodes/`), `AGENTS.md` (both scripts may spend TTS, the `backfill-archive` command).

## Manual / operator steps (not agent tasks)

These steps spend money, need a human listener or need a human eye. An agent must not run them. They are not part of the task dependency graph.

- Run `npm run backfill-archive` as a dry run with real feed access and review the printed plan and cost range.
- Run the confirmed backfill with `--confirm-spend` against OpenRouter, with `TTS_ENGINE=seed`, `LLM_MODE=http` and credentials in the environment (about $0.15 to $0.30 per episode).
- Perform the Seed_Listen_Check on each new MP3: the spoken words match the script and no direction is read aloud.
- Run `--approve <id>` or `--reject <id>` for each `pending-review` episode.
- Commit `data/episodes/index.json` and each approved Archive_Copy (Requirement 21.13) using the paths `--approve` prints; do not commit the Latest_Pair, the lock file, temporary files or non-approved copies (Requirement 21.14). Later archive writes by the cron build are committed or copied by the operator (Requirement 21.15).
- Check on the reference demo host that `GET /` sends its first byte within 200 ms with five Listed_Episodes (Requirement 17.7).
- Check once by keyboard and zoom that the fixed bottom player bar never hides the Transcript, Transmission_Log or footer at 320 CSS pixels and 200 percent zoom (Requirement 21.9).
- Compare the page with `campus-signal/index.html` side by side at 1440, 900 and 390 CSS pixels, and record each remaining difference against Requirement 12.5 in the README or the spec folder (Requirement 12.8).
- Review and apply the steering proposals from Requirement 20 yourself if you accept them.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "2.5"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.6"] },
    { "id": 2, "tasks": ["1.3", "2.3", "2.7"] },
    { "id": 3, "tasks": ["2.4", "2.8"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4.1"] },
    { "id": 6, "tasks": ["4.2", "4.3", "4.4"] },
    { "id": 7, "tasks": ["4.5"] },
    { "id": 8, "tasks": ["5"] },
    { "id": 9, "tasks": ["6.1"] },
    { "id": 10, "tasks": ["6.2", "6.3", "6.4"] },
    { "id": 11, "tasks": ["6.5"] },
    { "id": 12, "tasks": ["7.1"] },
    { "id": 13, "tasks": ["7.2"] },
    { "id": 14, "tasks": ["7.3", "7.5"] },
    { "id": 15, "tasks": ["7.4", "7.8"] },
    { "id": 16, "tasks": ["7.6", "7.9"] },
    { "id": 17, "tasks": ["7.7"] },
    { "id": 18, "tasks": ["8.1"] },
    { "id": 19, "tasks": ["8.2", "8.3"] },
    { "id": 20, "tasks": ["9.1"] },
    { "id": 21, "tasks": ["9.2", "9.3"] },
    { "id": 22, "tasks": ["9.4"] },
    { "id": 23, "tasks": ["10"] },
    { "id": 24, "tasks": ["11.1", "12.1", "12.2", "12.4"] },
    { "id": 25, "tasks": ["11.2"] },
    { "id": 26, "tasks": ["11.3"] },
    { "id": 27, "tasks": ["11.4", "11.5"] },
    { "id": 28, "tasks": ["11.6", "12.3", "13.1", "13.2"] },
    { "id": 29, "tasks": ["14"] }
  ]
}
```
