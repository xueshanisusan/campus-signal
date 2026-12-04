# Design Document

## Overview

`episode-archive` turns the single-episode page into a small archive of up to `ARCHIVE_LIST_SIZE` (5) episodes, built by two batch entry points (the existing cron `scripts/build-briefing.ts` and a new, non-cron `scripts/backfill-archive.ts`), and read by the Web_Service with no new write path at request time.

Three pieces change:

1. **Publish layer.** A new `src/publish/archive.ts` (write side) and `src/publish/archive-index.ts` (read side, pure parse/serialize) add a dated `Archive_Copy` and an `Archive_Index` entry alongside every published episode, before the Latest_Pair is written. `scripts/build-briefing.ts` and `src/pipeline/run.ts` change only to call this in sequence; nothing about Selected_Set comparison, locking, or stage order changes.
2. **Backfill batch script.** `scripts/backfill-archive.ts` is a second, independent entry point, never on cron, gated by explicit flags and environment checks before any network call. It reuses the pipeline's per-item stage functions (`normalize`, `isTooThin`, `summarize`, `checkGrounding`, `assembleScript`/`buildIntro`/`buildOutro`/`buildDateline`, `measureMp3DurationSeconds`, `publishArchiveEntry`) through a new pure grouping module, `src/select/backfill-group.ts`.
3. **Web layer.** `src/web/episode-loader.ts` grows an archive-aware sibling (`loadArchiveIndex`, `loadListedEpisodes`), `root.ts`/`episode-json.ts`/`episode-mp3.ts` accept an `episode` query parameter as a lookup key into that list, `render.ts` grows a Transmission_Log section plus the five owner-decided UI changes (fictional-marked frequency label, no testimonial, fixed bottom player bar, in-page nav links, Join_Panel, Broadcast Team), and `player.js`/`progress.ts` grow pure angle-mapping and client-side episode switching. No new import from `src/web/` crosses into `ingest`, `summarize`, `tts`, `select` (except the read-only grouping-adjacent constant, not imported — see Components), `ground`, `length`, or `pipeline`; the import-boundary test (`test/web-import-boundary.test.ts`) is extended to also allow `archive-index.js` and the two file-name constants it needs.

Layering stays `ingest → summarize → tts → publish → (web reads publish, never the reverse)`. The Backfill_Script sits beside `build-briefing.ts` as a second caller of `pipeline`/`publish`, not a new layer.

## Decisions

All five open product questions are answered in requirements.md Requirement 21 and the "Open questions" section. This table restates each as a design decision with its reversal path, per steering's config-over-code rule.

| # | Decision | Where it lives | Reversal path |
|---|---|---|---|
| D1 | Frequency label "101.5 FM", always shown with a visible "fictional" marker next to it, never spoken. | `BRAND_FREQUENCY_LABEL` and a new `BRAND_FREQUENCY_FICTIONAL_MARKER` constant in `src/config/index.ts`; rendered by one `renderFrequencyLabel` helper in `render.ts` used in all three places (top bar, hero pill, player bar). | Set `BRAND_FREQUENCY_LABEL` to `""`; the helper already omits the label and marker together (Requirement 21.5). |
| D2 | Testimonial/monitor screen dropped entirely; side column holds only the Join_Panel. | No monitor markup is written in `render.ts`; the side-column container renders one child. | Add a monitor fragment back to the side column; one template addition, no data model change. |
| D3 | Fixed bottom player bar, single shared `<audio>`, bottom space reserved. | `.player` CSS moves to `position: fixed; bottom: 0` in `signal.css`; `<body>` gets `padding-bottom` equal to `--player-height` (new CSS custom property) and `scroll-padding-bottom: var(--player-height)`. | Remove the `position: fixed` rule and the body padding; the player returns to its earlier inline position with no markup change. |
| D4 | In-page anchor nav only (`#episodes`, `#team`, `#join`), labels from config, omitted per missing section. | New `WebConfig.navLinks: readonly { label: string; href: string }[]`; `render.ts` renders `<nav>` only when non-empty and only for a link whose `href` target exists in the page. | Set `navLinks` to `[]`; `renderTopbar` already treats an empty list as "no nav". |
| D5 | Commit the five approved archive episodes (index + per-entry JSON/MP3) to version control. | `data/episodes/index.json` and `data/episodes/<id>/{episode.json,episode.mp3}` for `approved` entries are tracked; `.gitignore` keeps ignoring `data/episode.json`, `data/episode.mp3`, and gains `data/.build.lock`. | `git rm -r --cached data/episodes` and add `data/episodes/` to `.gitignore`; no code change, since the Web_Service already tolerates a missing or empty Archive_Index (Requirement 9.9). |

## Architecture

```mermaid
flowchart LR
    subgraph Batch["Batch (spend happens only here)"]
        CRON[scripts/build-briefing.ts] --> RUN[pipeline/run.ts]
        RUN --> PUB1[publish: writeArchiveEntry then publish Latest_Pair]
        BF[scripts/backfill-archive.ts] --> GROUP[select/backfill-group.ts: pure]
        BF --> STAGES[reused stage functions: normalize, select stage fns, summarize, ground, assemble, duration]
        STAGES --> PUB2[publish: writeArchiveEntry]
    end

    PUB1 --> IDX[(data/episodes/index.json)]
    PUB1 --> LATEST[(data/episode.json + .mp3)]
    PUB2 --> IDX
    PUB2 --> COPY[(data/episodes/<id>/episode.json + .mp3)]

    subgraph Request["Web_Service (read-only, no spend)"]
        ROOT[GET /] --> LOADER[episode-loader.ts: loadEpisode + loadListedEpisodes]
        EJSON[GET /episode.json?episode=id] --> LOADER
        EMP3[GET /episode.mp3?episode=id] --> LOADER
    end
    LOADER --> IDX
    LOADER --> LATEST
    LOADER --> COPY
    LOADER --> RENDER[render.ts: pure]
    RENDER --> HTML[HTML response]
```

Request flow for an archive lookup:

```mermaid
sequenceDiagram
    participant Browser
    participant root as root.ts
    participant loader as episode-loader.ts
    participant idx as archive-index.ts (pure)
    Browser->>root: GET /?episode=2026-11-20
    root->>loader: loadListedEpisodes(dataDir)
    loader->>idx: parseArchiveIndex(index.json text)
    idx-->>loader: Archive_Index value or typed error
    loader->>loader: for each approved entry, parseEpisode(archive copy)
    loader-->>root: Listed_Episode[] (approved + loadable only)
    root->>root: match "2026-11-20" by string equality against listed ids
    alt match found
        root->>Browser: 200 page with that episode selected
    else no match
        root->>Browser: 404 {error: "episode-not-found"}
    end
```

## Components and Interfaces

### `src/publish/archive-index.ts` (new, read side, pure)

Parsing and serialization only; no `fs` import. This is the module `src/web/` is allowed to import under Requirement 17.8 / the extended import-boundary test.

```ts
export type ArchiveOrigin = "build" | "backfill";
export type ArchiveStatus = "approved" | "pending-review" | "rejected";

export type ArchiveEntry = {
  id: string; // YYYY-MM-DD, matches EpisodeJson.generatedFor
  storyCount: number;
  durationSeconds: number;
  origin: ArchiveOrigin;
  status: ArchiveStatus;
  /** Present only when status is "rejected". */
  reason?: string;
};

export type ArchiveIndex = { entries: ArchiveEntry[] }; // kept newest-first by id

export type ArchiveIndexParseError = { kind: "invalid-field"; field: string; message: string };

/** Pure. Fixed key order: id, storyCount, durationSeconds, origin, status, reason?. */
export function serializeArchiveIndex(index: ArchiveIndex): string;

/**
 * Pure. Validates id format/realness, status enum, uniqueness of id, and that "reason"
 * appears only with status "rejected". Never touches disk; returning an error means the
 * caller leaves the on-disk file untouched (there is nothing here to touch).
 */
export function parseArchiveIndex(json: string): Result<ArchiveIndex, ArchiveIndexParseError>;

export const ARCHIVE_INDEX_FILE = "index.json";
export const ARCHIVE_DIR = "episodes";
```

### `src/publish/archive.ts` (new, write side)

Mirrors `publish.ts`'s atomic-write pattern; reuses `writeAtomically`-equivalent helpers (extracted from `publish.ts` into a small shared internal helper, or duplicated at the same few lines — this design keeps `publish.ts`'s `writeAtomically` but exports it for reuse, since both modules already share the "temp name + rename + ownership-check" shape).

```ts
export type ArchiveWriteError =
  | { kind: "lock-lost"; message: string }
  | { kind: "io-error"; message: string }
  | { kind: "id-conflict"; message: string }; // Requirement 3.4

/**
 * Writes one Archive_Copy (MP3 then JSON) then updates the Archive_Index (MP3, JSON,
 * index — Requirement 1.9). `checkOwnership` is the same OwnershipCheck used by `publish`.
 * `replace: boolean` controls whether an existing entry with this id and the same origin
 * may be overwritten (Requirement 3.3); replacing an entry of a different origin is
 * always an "id-conflict" error regardless of `replace` (Requirement 3.4).
 */
export async function writeArchiveEntry(
  episode: EpisodeJson,
  mp3: Buffer,
  dir: string,
  origin: ArchiveOrigin,
  status: ArchiveStatus,
  checkOwnership: OwnershipCheck,
  options?: { reason?: string; replace?: boolean },
): Promise<Result<void, ArchiveWriteError>>;

/** Reads and parses the Archive_Index at `<dir>/episodes/index.json`. Missing file is an empty index, not an error. */
export function readArchiveIndex(dir: string): Result<ArchiveIndex, ArchiveIndexParseError | { kind: "io-error"; message: string }>;

/** Sets an existing entry's status (approve/reject flow, Requirement 8.2/8.3). Deletes the Archive_Copy first when moving to "rejected". */
export function setArchiveEntryStatus(
  dir: string,
  id: string,
  status: "approved" | "rejected",
  checkOwnership: OwnershipCheck,
  reason?: string,
): Result<void, ArchiveWriteError | { kind: "not-found" }>;
```

### `src/pipeline/run.ts` (changed)

After step 14 (duration check) and before step 15 (`publish`), insert step 14.5: call `writeArchiveEntry(episode, audio.value, ctx.dir, "build", "approved", ownershipCheck, { replace: true })`. On failure, return `failed(ctx, "publish", t, archiveResult.error.kind, ...)` without calling `publish` (Requirement 3.2: nothing is published, Latest_Pair unchanged). On an `"id-conflict"` error (Requirement 3.4), fail with reason code `archive-id-conflict`. This is the only change to `run.ts`'s control flow; stage order, lock ownership, and the Selected_Set short-circuit (`sameSet`) are untouched, so Requirement 3.5/3.6 (no extra TTS/LLM call, no archive write when unchanged) hold automatically — the new call sits strictly after the existing "unchanged" early return.

### `scripts/backfill-archive.ts` (new)

```ts
export type BackfillDeps = {
  env?: Record<string, string | undefined>;
  http?: HttpClient;
  tts?: TtsAdapter; // must resolve via selectTtsAdapter('seed') only
  llm?: LlmAdapter; // must resolve via selectLlmAdapter('http') only
  clock?: () => Date;
  dir?: string;
  logger?: Logger;
  stdout?: { write(text: string): unknown };
  stderr?: { write(text: string): unknown };
  argv?: string[]; // --dry-run, --confirm-spend, --max-tts-calls <n>, --approve <id>, --reject <id>
};

export async function main(deps?: BackfillDeps): Promise<number>;
```

Internal shape, reusing existing modules with no duplication of their logic:

1. Parse flags (pure helper `parseBackfillArgs(argv): Result<BackfillArgs, string>` in the same file or a tiny sibling `scripts/backfill-args.ts`, since it is CLI-only and not part of `src/`).
2. Environment/credential checks (Requirement 4.1–4.4) — same shape as `build-briefing.ts`'s existing `selectLlmAdapter`/`selectTtsAdapter` checks, but requiring `'http'`/`'seed'` specifically and failing fast otherwise.
3. Acquire the same lock file (`<dir>/.build.lock`) via `acquireLock`/`isStale`/`readLock` from `src/pipeline/lock.ts`; on `held` and not stale, log `skipped-locked` and exit 0 (Requirement 4.10). This is the same lock the cron build uses, so the two never run concurrently.
4. Fetch feeds via the existing `fetchFeed` per `FEED_URLS` (same merge/dedupe-by-guid as `run.ts`).
5. Read the Archive_Index (`readArchiveIndex`) and the Latest_Pair's `generatedFor`/`selectedItemIds` (via `loadEpisode`-equivalent read, reusing `parseEpisode`).
6. Call the new pure `groupIntoCandidates` (see below) to build the `Backfill_Plan`.
7. Print the plan and cost estimate; if not `--confirm-spend`, stop here with exit 0 (dry-run behavior applies by default, Requirement 4.5/4.7).
8. For each `Candidate_Date` in plan order, up to the TTS-call cap (`ARCHIVE_LIST_SIZE` or `--max-tts-calls`) and up to `BACKFILL_MAX_DATES_TRIED`, run the same per-item stages `run.ts` uses (`normalize`, `isTooThin`, `summarize` pass 1 then conditional pass 2, `checkGrounding`, `assembleScript`/`buildIntro`/`buildOutro`/`buildDateline`, length check, `tts.synthesize`, `measureMp3DurationSeconds`), then `writeArchiveEntry(..., "backfill", "pending-review")` or a `"rejected"` entry on a duration failure, or stop the whole run on a TTS adapter error (Requirement 6.7).
9. If the Latest_Pair exists, is a Published_Episode, and its date is not yet archived, copy it into the archive as `origin: "build"`, `status: "approved"` with no network call, counted toward the target (Requirement 5.9), before step 8's backfill episodes so it does not displace target slots needlessly — order is: copy Latest_Pair first (free), then spend on Candidate_Dates until the target or the caps are hit.
10. Handle `--approve <id>` / `--reject <id>` as early, lock-protected, no-network branches that call `setArchiveEntryStatus` and exit (Requirement 8.2–8.4).
11. Print the listen-check summary (Requirement 6.10) and the shortfall message (Requirement 7.5) at the end.

### `src/select/backfill-group.ts` (new, pure)

```ts
export type FeedItemDate = { item: FeedItem; campusDate: string }; // campusDate: YYYY-MM-DD

export type Candidate = { date: string; stories: FeedItem[] }; // stories: newest-first, capped at STORY_COUNT_CAP

export type GroupingInput = {
  items: readonly FeedItem[];
  nowMs: number;
  campusTimezone: string;
  /** generatedFor of the Latest_Pair, or undefined when it does not exist. */
  latestPairDate: string | undefined;
  /** guids already used by the Latest_Pair or any Archive_Copy. */
  excludedGuids: ReadonlySet<string>;
  /** every id present in the Archive_Index, any status. */
  archivedDates: ReadonlySet<string>;
  maxAgeDays: number; // BACKFILL_MAX_AGE_DAYS
  storyCountCap: number; // STORY_COUNT_CAP
};

/**
 * Pure (Requirement 5.8): no clock, no file read. Buckets items by campus-local pubDate,
 * excludes used guids, excludes dates that are not strictly earlier than both "today" and
 * latestPairDate, excludes dates already in archivedDates or older than maxAgeDays, excludes
 * dates with zero remaining items, caps each date's stories, and returns Candidate_Dates
 * newest-first.
 */
export function groupIntoCandidates(input: GroupingInput): Candidate[];
```

### `src/web/episode-loader.ts` (extended)

```ts
export type ListedEpisode = {
  id: string; // Archive_Entry.id
  episode: EpisodeJson;
  durationSeconds: number;
  storyCount: number;
};

export type ArchiveLoadError = { kind: string; field?: string };

/**
 * Reads the Archive_Index and, for each "approved" entry, its Archive_Copy. An entry whose
 * copy is missing, fails parseEpisode, or has an empty MP3 is skipped (logged by the caller),
 * never throws (Requirement 9.9, 9.10). Returns at most ARCHIVE_LIST_SIZE entries, newest
 * first (the index is already kept in that order; this re-asserts it defensively).
 */
export function loadListedEpisodes(
  dataDir: string,
): { episodes: ListedEpisode[]; indexError?: ArchiveLoadError; skipped: { id: string; kind: string }[] };

/** Exact string-equality lookup against loadListedEpisodes' ids; never builds a path from `id`. */
export function findListedEpisode(listed: ListedEpisode[], id: string): ListedEpisode | undefined;
```

### `src/web/routes/root.ts`, `episode-json.ts`, `episode-mp3.ts` (changed)

Each route gains the same four-line prelude:

```ts
const episodeParam = singleQueryValue(ctx.url, "episode"); // undefined, or the one value, or "invalid" sentinel for repeated/empty
const listed = loadListedEpisodes(ctx.dataDir);
const selected = episodeParam === undefined
  ? undefined // Default_Episode path, existing behavior
  : findListedEpisode(listed.episodes, episodeParam); // undefined on no match -> 404
if (episodeParam !== undefined && selected === undefined) return notFoundEpisode(ctx); // Requirement 9.4
```

`singleQueryValue` is a new tiny pure helper in `route-types.ts` (or a new `query.ts` beside it): returns `undefined` when the parameter is absent, the single string value when present exactly once and non-empty, and a dedicated `"invalid"` result (triggering the same 404) when repeated or empty — this directly satisfies Requirement 9.4's four rejection cases with one code path. `episode-mp3.ts`/`episode-json.ts` then serve the `ListedEpisode`'s own `episode.mp3`/`episode.json` path (`join(dataDir, "episodes", selected.id, "episode.mp3")`) through the same `fileEtag`/`parseRange`/`matchesIfNoneMatch` logic already in those files — no new byte-serving code, just a different source path chosen from `selected`.

`RouteContext` gains a `url: URL` field (parsed once in `handler.ts`, replacing the ad-hoc `pathnameOf`) so every route can read `searchParams` without re-parsing.

### `src/web/render.ts` (changed)

```ts
export type ArchiveEntryView = {
  id: string;
  generatedFor: string;
  storyTitles: readonly string[];
  storyCount: number;
  durationSeconds: number;
  isSelected: boolean;
};

export type TeamMember = { name: string; role: string; bio: string };

export type PageText = {
  brand: Brand; // Brand.frequencyLabel unchanged; new Brand.frequencyFictionalMarker: string
  pageTitle: string;
  emptyStateMessage: string;
  audioLabel: string;
  extraSections: readonly ExtraSection[]; // unchanged shape, still config-sourced
  navLinks: readonly { label: string; href: string }[]; // D4
  team: readonly TeamMember[]; // Requirement 14
  teamNote: string; // "These hosts are fictional characters." from config
  joinPanelText: { heading: string; body: string; inactiveNote: string }; // Requirement 15
  listedEpisodes: readonly ArchiveEntryView[]; // Requirement 10
  transmissionLogNote: string; // formatted with listedEpisodes.length, Requirement 7.3
};

export type RenderInput =
  | { kind: "published"; episode: EpisodeJson }
  | { kind: "empty" };

export function renderPage(input: RenderInput, text: PageText): string; // same signature shape, larger body
```

New private render helpers, each pure and each escaping every dynamic value through the existing `escapeHtml`:

- `renderTransmissionLog(entries: readonly ArchiveEntryView[]): string` — `<section id="episodes">` with one `<a href="/?episode=<id>">` per entry (Requirement 10.1/10.2), `aria-current` per Requirement 10.5, duration via a new pure `formatMinutesSeconds(seconds: number): string` shared with `progress.ts`'s `formatTime` (same formula, re-exported from `progress.ts` so there is exactly one implementation), omitted entirely when `entries.length === 0` (Requirement 7.4).
- `renderTeam(team, note): string` — `<section id="team">`, one `<h3>` per member with initials derived by a pure `initialsOf(name: string): string` (Requirement 14.9), count driven by `team.length` (Requirement 14.8), plus the visible fictional-note paragraph (Requirement 14.4).
- `renderJoinPanel(text): string` — heading, body, and the "Not active yet: season 2" note, wrapped so the field/button look is `aria-hidden="true"` decoration with no interactive element (Requirement 15.1/15.2).
- `renderNav(links): string` — empty string when `links.length === 0` (D4); otherwise one `<a href="#...">` per link.
- `renderFrequencyLabel(label, marker): string` — single helper used by the top bar, hero pill, and player bar; returns `""` when `label === ""` (D1, Requirement 21.5).
- Player markup moves into the new fixed bottom bar container (`<div class="player-bar" id="player">`), still exactly one `<audio>` (Requirement 11.1), still placed before `<section id="transcript">` in document order (Requirement 17.2) — "before" here means earlier in the DOM/tab order, which combined with `position: fixed` in CSS still visually pins it to the bottom; tab order and visual position are independent.
- Knob/lamp markup in the instrument cluster becomes data-driven: one `<circle class="chan">`/one tuner-ring dot per `listedEpisodes` entry instead of the Design_Source's fixed set (Requirement 16.1), with `data-episode-id` attributes the Player_Script reads.

### `src/web/player/progress.ts` and `player.js` (extended)

```ts
/**
 * Places `count` items at evenly spaced angles from -80 to 80 degrees; `count === 1` places
 * that item at 0; `count === 0` or `selectedIndex === undefined` returns KNOB_START_DEGREES
 * (the existing "no channel" rest angle), reused unchanged (Requirement 16.2).
 */
export function knobAngleForSelection(count: number, selectedIndex: number | undefined): number;

/** Re-exports formatTime for render.ts's duration display, so there is one implementation (Requirement 16.7-adjacent DRY, not a new requirement). */
export { formatTime as formatMinutesSeconds } from "./progress.js";
```

`player.js` mirrors `knobAngleForSelection` by hand (same convention as the existing mirrored functions) and adds the progressive-enhancement episode-switch behavior: intercepting unmodified clicks on `.transmission-log a` and `.chan`/ring-dot elements, swapping `audio.src`, `history.pushState`, updating `aria-current`, announcing via a new `aria-live="polite"` `#announcer` element, and falling back to normal navigation on any failure (Requirement 11.2–11.10). This is DOM-only logic with no new pure math beyond `knobAngleForSelection`, so it is covered by the existing `player.behavior.test.ts` DOM-harness pattern, not by property tests.

### `src/config/index.ts` (additions)

```ts
/** Number of episodes the Transmission_Log shows and the Backfill_Script aims for (count). */
export const ARCHIVE_LIST_SIZE = 5;

/** How far back the Backfill_Script will look for a Candidate_Date (days). */
export const BACKFILL_MAX_AGE_DAYS = 30;

/** Safety cap on Candidate_Dates processed in one Backfill_Script run (count). */
export const BACKFILL_MAX_DATES_TRIED = 20;

/** Low end of the per-episode Seed TTS cost estimate (US dollars). */
export const SEED_COST_PER_EPISODE_MIN_USD = 0.15;

/** High end of the per-episode Seed TTS cost estimate (US dollars). */
export const SEED_COST_PER_EPISODE_MAX_USD = 0.30;

/** Product ceiling on episode length, independent of the Length_Budget word caps (seconds). */
export const EPISODE_LENGTH_CEILING_SECONDS = 120;

/** Frequency label shown with a fictional marker in the top bar, hero pill and player bar (text, e.g. "101.5 FM"). Empty omits both. */
export const BRAND_FREQUENCY_LABEL = "101.5 FM";

/** Marker text shown next to the frequency label (text, e.g. "fictional"). */
export const BRAND_FREQUENCY_FICTIONAL_MARKER = "fictional";

/** In-page navigation links, label plus in-page href; empty renders no <nav> (text pairs). */
export const NAV_LINKS: readonly { label: string; href: string }[] = [
  { label: "Episodes", href: "#episodes" },
  { label: "Team", href: "#team" },
  { label: "Join", href: "#join" },
];

/** The two Fictional_Team members: name, role and a Bunker B-12-toned biography (text). */
export const FICTIONAL_TEAM: readonly { name: string; role: string; bio: string }[] = [ /* ... */ ];

/** Visible note shown under the Team section heading (text). */
export const TEAM_FICTIONAL_NOTE = "These hosts are fictional characters created for this project.";

/** Join_Panel body copy (text). */
export const JOIN_PANEL_TEXT = { heading: "Join the Signal", body: "…", inactiveNote: "Not active yet: season 2" };
```

## Data Models

### Archive_Index file (`data/episodes/index.json`)

```json
{
  "entries": [
    {
      "id": "2026-11-24",
      "storyCount": 3,
      "durationSeconds": 92,
      "origin": "build",
      "status": "approved"
    },
    {
      "id": "2026-11-20",
      "storyCount": 2,
      "durationSeconds": 78,
      "origin": "backfill",
      "status": "rejected",
      "reason": "duration-below-minimum"
    }
  ]
}
```

Invariants enforced by `parseArchiveIndex` (and therefore true of every value `serializeArchiveIndex` can round-trip): `id` matches `^\d{4}-\d{2}-\d{2}$` and is a real calendar date (reusing the same real-date check as `episode-json.ts`'s `isRealDate`, extracted to a tiny shared `src/publish/date.ts` so there is one implementation); `id` values are unique; `status` is one of the three literals; `reason` is present if and only if `status === "rejected"`. Entries are kept sorted newest-first by `id` on write (`writeArchiveEntry` re-sorts before serializing); the parser does not reject an out-of-order file (defensive reading), but `loadListedEpisodes` on the web side does not re-sort — it trusts the writer, matching Requirement 1.5.

### Archive_Copy layout

```
data/episodes/
  index.json
  2026-11-24/
    episode.json   # EpisodeJson, same shape as data/episode.json
    episode.mp3
  2026-11-20/
    episode.json
    episode.mp3
```

An entry whose `status` is not `approved` may still have files on disk (`pending-review`) or may have had its files deleted (`rejected`, per `setArchiveEntryStatus`); the Web_Service only ever reads an entry's files when `status === "approved"` (Requirement 8.1).

### `ListedEpisode` (web, in-memory only)

As defined under Components above — the join of one `approved` `ArchiveEntry` with its parsed `EpisodeJson`, computed fresh on every request (Requirement 9.8), never cached across requests (Requirement 9.9/9.10 already force per-request error tolerance, which a cross-request cache would complicate for no stated benefit).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Archive_Index round trip

For any valid `ArchiveIndex` value, `parseArchiveIndex(serializeArchiveIndex(index))` produces an equivalent value (same entries, same fields, in the same order), and serializing that result again produces the same text.

**Validates: Requirements 2.7**

### Property 2: Archive_Index rejects invalid status, malformed id, and duplicate id

For any valid `ArchiveIndex` JSON text perturbed by (a) replacing one entry's `status` with a string outside `{approved, pending-review, rejected}`, or (b) replacing one entry's `id` with a string that does not match `YYYY-MM-DD` or is not a real calendar date, or (c) duplicating one entry's `id` onto a second entry, `parseArchiveIndex` returns an error naming the offending field, and never returns `ok: true`.

**Validates: Requirements 2.3, 2.4, 2.5, 1.10**

### Property 3: Archive_Index parser never partially succeeds on invalid JSON

For any string that is not valid JSON, `parseArchiveIndex` returns an error and performs no file write (trivially true since the function takes no path argument and never calls `fs`, but stated to pin the "leaves the file unchanged" requirement to the parser's purity).

**Validates: Requirements 2.6**

### Property 4: Grouping excludes used guids and respects the age and archived-date cutoffs

For any generated list of feed items (varying `guid`, `pubDate`, and campus date), any set of excluded guids, and any set of already-archived dates, `groupIntoCandidates` never returns a `Candidate` whose `stories` contains an item whose `guid` is in `excludedGuids`, never returns a `Candidate` whose `date` is in `archivedDates`, never returns a `Candidate` whose `date` is on or after the current campus date or on or after `latestPairDate`, and never returns a `Candidate` whose `date` is more than `maxAgeDays` before the current campus date.

**Validates: Requirements 5.3, 5.4, 5.5, 5.10**

### Property 5: Grouping caps and orders each Candidate's stories

For any generated list of feed items sharing the same campus date, the `Candidate` for that date has at most `storyCountCap` stories, ordered newest-first by `pubDate` with the lexicographically lower `guid` first on an exact `pubDate` tie, and every story in it has that campus date.

**Validates: Requirements 5.6**

### Property 6: Candidate_Dates are listed newest first

For any generated list of feed items, the `Candidate[]` returned by `groupIntoCandidates` is sorted by `date` descending with no duplicate dates.

**Validates: Requirements 5.7, 1.4**

### Property 7: Transmission_Log entry count and order

For any generated list of 0 to 12 `ArchiveEntryView` values with distinct ids, `renderPage` renders exactly `min(ARCHIVE_LIST_SIZE, count)` Transmission_Log entries, newest-first by `generatedFor`, and omits the Transmission_Log section and heading entirely when the list is empty.

**Validates: Requirements 10.1, 7.2, 7.4**

### Property 8: Transmission_Log selection marking is exclusive

For any generated list of `ArchiveEntryView` values with at most one marked `isSelected`, the rendered HTML contains `aria-current="true"` on exactly that entry's link (or on none, when none is selected) and no other entry's link carries `aria-current="true"`.

**Validates: Requirements 10.5**

### Property 9: Transmission_Log and Team rendering escape all dynamic text

For any generated `ArchiveEntryView[]` and `TeamMember[]` containing HTML-significant characters (`<`, `>`, `&`, `"`, `'`) in titles, names, roles, and bios, the rendered page contains none of those characters unescaped inside the Transmission_Log or Team sections (every occurrence is escaped exactly as `escapeHtml` would escape it).

**Validates: Requirements 10.7, 13.1**

### Property 10: Team section member count and initials track config

For any generated list of 1 to 6 `TeamMember` values, the rendered Team section contains exactly that many `<h3>` elements, and each member's rendered initials equal `initialsOf(member.name)`.

**Validates: Requirements 14.8, 14.9**

### Property 11: Knob angle mapping is bounded and monotonic, with the single- and zero-item special cases

For any `count` from 0 to 12 and any `selectedIndex` from 0 to `count - 1` (when `count > 0`), `knobAngleForSelection(count, selectedIndex)` returns a value in `[-80, 80]` that is non-decreasing as `selectedIndex` increases; `knobAngleForSelection(1, 0)` equals `0`; `knobAngleForSelection(0, undefined)` and `knobAngleForSelection(count, undefined)` for any `count` equal the existing `KNOB_START_DEGREES` rest angle.

**Validates: Requirements 16.2**

### Property 12: Episode lookup by id is exact-match and path-safe

For any generated list of `ListedEpisode` ids and any query string value (including values containing `/`, `..`, `%2e%2e`, null bytes as a literal substring, or whitespace), `findListedEpisode` returns a defined result if and only if the query string is byte-for-byte equal to one of the listed ids, and the Archive_Copy path the caller then builds from that result is always `join(dataDir, "episodes", <one of the known ids>, ...)` — never a path derived from the raw query string.

**Validates: Requirements 9.4, 9.5**

### Property 13: Duration and story count fields match the archived copy

For any generated `EpisodeJson` (1 to 3 stories) and any valid MP3 byte buffer built by the test MP3 builder, the `Archive_Entry` written by `writeArchiveEntry` has `storyCount` equal to `episode.stories.length` and `durationSeconds` equal to `Math.round(measureMp3DurationSeconds(mp3).value)`.

**Validates: Requirements 1.6, 1.7**

## Property Reflection

- Properties 7 and 8 both exercise Transmission_Log rendering over a generated list; they are kept separate because they check independent invariants (count/order vs. exclusive selection marking) that a single property would conflate into a harder-to-diagnose failure.
- A candidate "grouping never widens beyond the window" property was folded into Property 4 (the cutoff and exclusion checks already imply no out-of-window date is ever a `Candidate`, since `maxAgeDays` is one of the listed exclusions) rather than written separately.
- A candidate "Backfill_Plan dry-run never calls the network" property was dropped from this list: it is a call-count assertion against injected fakes, not a property over varying input shape, and is better served by one integration test (Requirement 4.5/4.7 are covered under Testing Strategy as integration tests instead).
- Round-trip Property 1 subsumes a weaker "serialize then parse preserves entry count" property that would otherwise have been redundant.
- Property 9 generalizes what would otherwise be two near-identical escaping properties (one for Transmission_Log, one for Team) into one, since both reuse the same `escapeHtml` function and the same generation strategy.

## Error Handling

| Failure | Where caught | Behavior |
|---|---|---|
| `writeArchiveEntry` fails (disk full, lock lost) during a cron build | `run.ts`, new step 14.5 | Build fails at stage `publish`; Latest_Pair is not written; same `Fail` shape as existing publish failures (Requirement 3.2). |
| Backfilled date's `generatedFor` collides with an existing `backfill`-origin entry id | `writeArchiveEntry` (`replace: false` path) | Returns `id-conflict`; the cron build never reaches this case because `run.ts` always passes `replace: true` for its own `generatedFor`, and Requirement 3.4 only forbids a *build* publish from overwriting a *backfill* entry — the reverse (backfill never touches an id a build already has, by construction of `groupIntoCandidates` excluding `archivedDates`) cannot occur. |
| Archive_Index missing or fails `parseArchiveIndex` | `loadListedEpisodes` | Returns an empty list plus an `indexError`; caller logs `kind`/`field` only (never the message) and the page serves the Default_Episode when it is the Latest_Pair, with no Transmission_Log (Requirement 9.9). |
| One `approved` entry's Archive_Copy is missing, unparsable, or has an empty MP3 | `loadListedEpisodes` | That entry is excluded from the returned list; caller logs the id and error kind; other entries still load (Requirement 9.10). |
| `episode` query parameter is repeated, empty, or does not match any listed id | `singleQueryValue` + route handlers | 404 with `{ error: "episode-not-found" }` for `/`, `/episode.json`, `/episode.mp3` (Requirement 9.4). |
| Feed fetch fails for every URL during backfill | `backfill-archive.ts` step 4 | Exit non-zero before any LLM/TTS call (Requirement 5.2). |
| Required env var or credential missing for backfill | `backfill-archive.ts` step 2 | Exit non-zero before any network call, naming the missing variable, never a secret value (Requirement 4.4). |
| TTS adapter errors mid-run during backfill | `backfill-archive.ts` step 8 | Stop the whole run immediately, write no entry for that date, exit non-zero naming the error kind (Requirement 6.7) — unlike a duration-below-minimum result, which is recorded as `rejected` and the run continues (Requirement 6.6). |
| Lock already held by a live cron build when backfill starts | `backfill-archive.ts` step 3 | Log `skipped-locked`, exit 0, no network call (Requirement 4.10). |
| `--approve`/`--reject` names an id with no `pending-review` entry | `setArchiveEntryStatus` | Returns `not-found`; script exits non-zero, changes nothing (Requirement 8.4). |
| Player_Script cannot load the selected episode client-side (e.g. `fetch`/audio error) | `player.js` click handler | Falls back to normal link navigation, so the result equals the Base_Page behavior (Requirement 11.6). |

## Testing Strategy

**Unit and integration tests** (concrete examples, edge cases, sequencing, and anything touching real I/O or mocked network/process calls):

- `src/publish/archive.test.ts`: atomic write order (mp3, then json, then index — simulate a crash between each step and assert the index never references a missing file), replace-same-origin vs. conflict-different-origin (Property-adjacent but finite case split), `setArchiveEntryStatus` approve/reject including the "delete copy on reject" step.
- `src/pipeline/run.archive.test.ts` (or extend `run.full-build.test.ts`): a build publishes its own archive entry before the Latest_Pair; a failed archive write blocks publish entirely; an unchanged Selected_Set makes no archive write and no extra TTS/LLM call (mock call-count assertions).
- `scripts/backfill-archive.test.ts`: every flag/env-check branch (missing `TTS_ENGINE`/`LLM_MODE`/credential, `--dry-run` default, `--confirm-spend`, `--max-tts-calls`, lock-held skip, `--approve`/`--reject` happy and not-found paths, idempotent re-run makes no further call, TTS-error stops the run, duration-below-minimum is recorded as `rejected` and the run continues, shortfall message when fewer than `ARCHIVE_LIST_SIZE` dates qualify) using the existing `test/helpers/throwing-adapters.ts`-style fakes and `test/helpers/mp3.ts`.
- `src/web/episode-loader.archive.test.ts`: missing/corrupt index tolerated, one bad entry excluded without affecting others, exactly `approved` entries listed, `pending-review`/`rejected` never served.
- `src/web/routes/*.archive.test.ts`: `episode` query selects the matching archive copy with correct range/etag/caching behavior reusing the existing range and etag test helpers; repeated/empty/unknown/non-approved `episode` value gives 404.
- `src/web/assets/player.behavior.test.ts` (extended): click-to-switch-episode, back/forward sync, focus retention, live-region announcement, `textContent`-only writes, fallback-to-navigation on failure.
- `test/web-import-boundary.test.ts` (extended): allow `archive-index.js` and its exports from `src/publish/`, still forbid every write-side publish export and every forbidden directory.
- Structural/design-parity tests extending the existing pattern in `campus-signal-frontend` (`:root` custom property diff, `@media` breakpoints, decorative `aria-hidden` wrappers, 150 KB budget, heading-level scan, `<form>`/`mailto:`/`autocomplete` absence scan, Fictional_Team-name-not-in-templates scan).

**Property-based tests** (fast-check, ≥100 runs each, tagged with the design property they implement):

- `src/publish/archive-index.property.test.ts` — Properties 1, 2, 3.
- `src/select/backfill-group.property.test.ts` — Properties 4, 5, 6.
- `src/web/render.archive.property.test.ts` — Properties 7, 8, 9, 10.
- `src/web/player/progress.knob.property.test.ts` — Property 11.
- `src/web/episode-lookup.property.test.ts` — Property 12.
- `src/publish/archive.property.test.ts` — Property 13.

Each property test is tagged in a leading comment, e.g.:

```ts
// Feature: episode-archive, Property 1: Archive_Index round trip
```

**Why PBT applies here:** the new pure modules (`archive-index.ts`'s parse/serialize pair, `backfill-group.ts`'s grouping function, the render helpers' list-to-HTML mapping, `knobAngleForSelection`, and the id-lookup function) are exactly the kind of input-varying, side-effect-free logic the existing codebase already property-tests (`select.property.test.ts`, `normalize.property.test.ts`, `progress.property.test.ts`). The CLI/process/network-sequencing behavior of `backfill-archive.ts` and the atomic multi-file write order in `archive.ts` are not: they are finite branch/sequencing checks against mocked collaborators, matching the existing `run.*.test.ts` and `lock.test.ts` style, so they stay as unit/integration tests per the "When NOT to Use Property-Based Testing" guidance.
