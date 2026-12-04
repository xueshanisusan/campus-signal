# Design Document

## Overview

Production moves to Cloudflare Pages, which serves files and runs no process. The Web_Service (`src/web/server.ts`) renders the page per request and picks an archived episode with `?episode=<id>`. Neither works on a static host. This design adds one build command, `npm run build-static`, that reads the published Data_Dir and writes a deployable directory (`dist/`). It makes no network, LLM or TTS call and does not touch the Pipeline.

The design rests on four decisions, each grounded in the code as it is today:

1. **Reuse the renderer, do not copy it.** `renderPage` in `src/web/render.ts` is already a pure function of `(RenderInput, PageText)`. The builder calls it once per page. The `PageText` object that `src/web/routes/root.ts` assembles inline moves into a shared function (`buildPageText`) that both the Web_Service and the builder call, so the two cannot drift (Requirement 3.1, 3.2).
2. **One URL scheme, path-based.** A static host ignores the query string when it picks a file, so `/?episode=<id>` cannot select an episode. The renderer, the Player_Script and the Web_Service all move to `/episodes/<id>/`, `/episodes/<id>/episode.json` and `/episodes/<id>/episode.mp3`. The Web_Service gains matching routes so local preview keeps working (Requirement 4, 5, 14.7). The old query routes stay in the Web_Service; the static site has no equivalent (Open Question 6).
3. **Pure planner, thin I/O.** A pure function turns "what is published" into a list of planned files (path, and either text or a source path plus size). Limits, path derivation, link resolution, headers rules and the digest are checked on that plan or on pure helpers, so they are property-testable without touching a disk. Only a reader and a writer touch the file system.
4. **Atomic replace with rollback.** The writer builds into a sibling temp directory and swaps it in. The swap is a two-step rename with rollback because `rename` cannot replace a non-empty directory (this matters on the Windows development machine).

The design does not decide any of the seven open questions in `requirements.md`. Where a choice depends on one, the section says so and describes what stays the same whichever way the owner decides. The research found three further issues that the requirements did not anticipate; they are listed as **Design-raised questions** at the end, not decided.

### Research findings that shape the design

Sources: Cloudflare Pages documentation for [Headers](https://developers.cloudflare.com/pages/configuration/headers/), [Redirects](https://developers.cloudflare.com/pages/configuration/redirects/) and [Serving Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/). Content was rephrased for compliance with licensing restrictions.

| Finding | Effect on the design |
| --- | --- |
| A top-level `404.html` makes Pages return 404 with that page for unmatched paths. Without it, Pages falls back to the root `index.html` with status 200. | The builder always writes `404.html` (Requirement 4.4, 10). |
| `_headers` rules that match one request are all applied. When two rules set the same header, the values are joined with a comma. For `Cache-Control` this gives conflicting directives that nothing reports. The documented fix is to detach (`! Header`) and set again. | The headers file uses patterns that do not overlap for `Cache-Control` and `Content-Type`. A property test checks that no site path receives two values for either header (Requirement 9). |
| `_headers` limits: 100 rules, 2,000 characters per line. | Constants in `src/config/`; a test asserts them (Requirement 6.5). |
| `_redirects` limits: 2,000 static and 100 dynamic rules; redirects run before headers; query-string matching is not supported; only redirect codes and `200` proxying are supported. | The redirects file holds no rule in v1 (comments only). It cannot be used to redirect `/?episode=<id>`, which narrows Open Question 6 to a client-side option. The Requirement 6.6 limit of 100 stays as written, which is stricter than Pages. |
| Pages adds `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Access-Control-Allow-Origin: *` and an ETag by default. Headers in `_headers` override these defaults. | The file sets `Referrer-Policy: no-referrer` to match the Web_Service. The smoke test checks the deployed value. |
| The page for Serving Pages states that Pages returns `200` responses for HTTP range requests. | This contradicts Requirement 8.2 (expects 206). See Design-raised question D1. |
| `index.html` is served at the directory path, and `/about/index.html` redirects to `/about/`. | Episode pages are written as `episodes/<id>/index.html` and linked with a trailing slash. |

## Architecture

### Where the new code sits

The layering rule is `ingest → summarize → tts → publish`, with `src/web/` reading publish only. The builder is a second reader of publish, so it lives in the web layer and in `scripts/`.

```mermaid
flowchart LR
  subgraph Batch["Batch host (unchanged)"]
    P[scripts/build-briefing.ts] -->|writes| D[(data/ Data_Dir)]
  end
  D -->|read only| R[site/read-input.ts]
  subgraph Builder["scripts/build-static-site.ts"]
    R --> PL[site/plan.ts<br/>pure planner]
    PL --> V[site/verify.ts<br/>limits, links, URL rules]
    V --> W[site/write-site.ts<br/>temp dir, digest, swap]
  end
  RN[web/render.ts] --> PL
  PT[web/page-text.ts] --> PL
  A[web/assets/signal.css, player.js] --> PL
  W --> S[(dist/ Site_Dir)]
  S -->|Deploy_Command<br/>Open Question 2| CF[Cloudflare Pages]
  PH[Twilio Phone_Line<br/>Open Question 1] -.->|Stable_Audio_Url| CF
```

The dotted edge is not designed here. The static site already exposes `/episode.mp3`, which is the Stable_Audio_Url, whichever phone option is chosen.

### New and changed files

| Path | Kind | Purpose |
| --- | --- | --- |
| `scripts/build-static-site.ts` | new | Entry point, `npm run build-static`. Reads env, runs the stages, logs, sets the exit code. |
| `src/web/site/plan.ts` | new, pure | `planSite(input, limits)` returns the planned files or a typed error. |
| `src/web/site/headers-file.ts` | new, pure | `renderHeadersFile`, `renderRedirectsFile`. |
| `src/web/site/digest.ts` | new, pure | `siteDigest(entries)` over `(path, bytes)` pairs, and the framing format. |
| `src/web/site/verify.ts` | new, pure | Link resolution, forbidden-URL scan, limit checks on a plan or manifest. |
| `src/web/site/read-input.ts` | new, I/O | Reads the Data_Dir into a `SiteInput`. |
| `src/web/site/write-site.ts` | new, I/O | Materializes a plan, computes the digest, swaps the directory. |
| `src/web/site/site-dir-guard.ts` | new, pure | Refuses unsafe `SITE_OUT_DIR` values (see Error Handling). |
| `src/web/page-text.ts` | new, extracted | `buildPageText(config, basePath, listedViews)`; the block now inline in `routes/root.ts`. |
| `src/web/base-path.ts` | new, extracted | `parseBasePath`; today a private function in `src/web/server.ts`. Both callers use it (Requirement 5.6). |
| `src/web/episode-loader.ts` | changed | Adds `loadDefaultEpisode` (newest-Listed fallback). |
| `src/web/render.ts` | changed | Path-based URLs; new `not-found` render input. |
| `src/web/assets/player.js` | changed | Path-based URLs; base path from `data-base-path` (already so). |
| `src/web/handler.ts`, `routes/*` | changed | Path routes for `/episodes/<id>/...`; default fallback; query routes kept. |
| `src/config/index.ts` | changed | New named constants (Data Models). |
| `.gitignore` | changed | Adds `dist/` and the builder's temp names (Requirement 16.3). |
| `package.json` | changed | Adds the `build-static` script. No dependency. |

`src/web/site/*` imports only `src/config`, `src/lib`, `src/types.ts`, `src/publish/*` and sibling files in `src/web/`. It imports none of `ingest`, `summarize`, `tts`, `select`, `ground`, `length`, `pipeline` (Requirement 3.4). The existing import guard in `src/web/read-only.test.ts` checks a fixed list of files; the new files are added to that list.

### Why `src/web/site/` and not a new top-level `src/site/`

`structure.md` says layers import downward only and shared shapes live in `src/types.ts`. A new top-level directory would need a steering change before the first line of code. The builder reads the same loaders and the same renderer as the web layer, so placing it there needs no change to the layer rule. Requirement 16.2 still asks for a proposed `structure.md` line; this design only proposes it.

### What the Web_Service looks like after the change

The Web_Service stays the local preview (Requirement 14.7, Open Question 7). Its route table grows by pattern routes and keeps every existing route:

| Request path | Handler | Notes |
| --- | --- | --- |
| `/`, `/episode.json`, `/episode.mp3` | unchanged routes | Now answer for `loadDefaultEpisode` (Latest_Pair, else newest Listed_Episode). |
| `/episodes/<id>/` | `root` with a path-selected id | New. `<id>` must match `^\d{4}-\d{2}-\d{2}$` and equal a Listed_Episode id by string equality; the file path is built from the matched id only. |
| `/episodes/<id>/episode.json`, `/episodes/<id>/episode.mp3` | existing `episodeJson`, `episodeMp3` with a path-selected id | New. Same ETag, Range, 304 and HEAD behavior as the query form. |
| `/?episode=<id>`, `/episode.json?episode=<id>`, `/episode.mp3?episode=<id>` | unchanged | Kept for old links and for the existing tests that exercise them. |
| `/healthz`, `/signal.css`, `/player.js` | unchanged | |

`ROUTES` in `src/web/handler.ts` is a fixed `Map` keyed by exact pathname. The episode routes are matched by one anchored regular expression, `/^\/episodes\/(\d{4}-\d{2}-\d{2})\/(episode\.json|episode\.mp3)?$/`. The captured id goes to the route in a new `RouteContext.pathEpisodeId` field and is then compared to the index by string equality, as `findListedEpisode` does today. A path that fails the pattern is a 404 like any unknown path.

This amends `episode-archive` Requirement 9.1 ("the route table ... unchanged"). The amendment is listed in the Spec Amendments section.

## Components and Interfaces

All functions that cross a module boundary return `Result<T, E>` from `src/types.ts`. Named exports only. No `any`.

### `buildPageText` (extracted from `routes/root.ts`)

```ts
export function buildPageText(
  config: WebConfig,
  basePath: string,
  listed: readonly ArchiveEntryView[],
): PageText;
```

It contains the object literal that `root.ts` builds today (brand, nav, team, sections, `formatTransmissionLogNote(listed.length)`). `root.ts` and the planner both call it. This is what makes "the static `index.html` equals the Web_Service `/` page" a structural fact and not a hope.

### Renderer changes (`src/web/render.ts`)

1. `renderLogEntry` builds `href` as `${basePath}/episodes/${encodeURIComponent(e.id)}/` (Requirement 4.1).
2. `RenderInput` gains a third variant, `{ kind: "not-found" }`. It renders the same shell as `empty` with `text.notFoundMessage` as the message and a visible link to `${basePath}/` labelled `text.notFoundHomeLabel`. This keeps Requirement 3.1 (every HTML page comes from `renderPage`) true for `404.html`. The message is real text, so a screen reader or an audio-only user gets it (Requirement 10.2).
3. `PageText` gains `notFoundMessage` and `notFoundHomeLabel` (text). Both come from `WebConfig`.
4. The `published` variant keeps `audioSrc`. Callers pass `${basePath}/episode.mp3` for the root page and `${basePath}/episodes/<id>/episode.mp3` for an episode page (Requirement 4.2, 4.3). Nothing else in the renderer changes; escaping stays in the existing code paths (Requirement 3.3).

### Player_Script changes (`src/web/assets/player.js`)

The script currently holds three string prefixes (`EPISODE_JSON_PATH`, `EPISODE_MP3_PATH`, `PAGE_PATH`) built around `?episode=`, plus `idFromHref`, which reads `?episode=`, and `onPopState`, which reads `location.search`. The change:

| Today | After |
| --- | --- |
| `EPISODE_JSON_PATH + encodeURIComponent(id)` = `/episode.json?episode=<id>` | `base + '/episodes/' + id + '/episode.json'` |
| `EPISODE_MP3_PATH + ...` = `/episode.mp3?episode=<id>` | `base + '/episodes/' + id + '/episode.mp3'` |
| `PAGE_PATH + ...` = `/?episode=<id>` (used for `pushState` and for the fallback `location.assign`) | `base + '/episodes/' + id + '/'` |
| `idFromHref` matches `[?&]episode=` | matches `/episodes/(\d{4}-\d{2}-\d{2})(?:/|$)` anywhere in the path |
| `onPopState` reads `location.search` | reads `location.pathname` through the same matcher |
| `selectedId` fallback reads the `src` attribute with `idFromHref` | same function, which now reads the new `src` form |

The three constants become three small functions of the id. The id is validated by the matcher before it is used, so only the 10-character date form reaches a URL. `base` still comes from `data-base-path` on the `<audio>` element, which `renderPlayerBar` already sets (Requirement 5.3). The fallback on a failed fetch is `location.assign(<Episode_Path>)` (Requirement 5.2). `fetch` stays the only network call (the static test asserts exactly one `fetch(` call site).

On back navigation to a page whose path has no episode id (the site root), `onPopState` already reloads the page; that behavior stays.

### `loadDefaultEpisode` (`src/web/episode-loader.ts`)

```ts
export type DefaultEpisode = {
  episode: EpisodeJson;
  /** Absolute path of the MP3 to serve for this default. */
  mp3Path: string;
  mp3SizeBytes: number;
  /** Absolute path of the episode.json bytes to serve. */
  jsonPath: string;
  /** Archive id when the default came from the newest Listed_Episode; undefined for the Latest_Pair. */
  fallbackId?: string;
};

export function loadDefaultEpisode(
  dataDir: string,
  listed: readonly ListedEpisode[],
): Result<DefaultEpisode, EpisodeLoadError>;
```

It returns the Latest_Pair when `loadEpisode` succeeds. Otherwise it returns the first entry of `listed` (already newest first) with paths built from the matched id. Otherwise it returns the `no-episode` error.

**Existing gap this closes.** `episode-archive` defines the Default_Episode as "the Latest_Pair when it is a Published_Episode, otherwise the newest Listed_Episode" (Glossary, and `web-player` Requirement 3 as amended). The code does not do that: `routes/root.ts` calls `loadEpisode(ctx.dataDir)` only and shows the empty page when the Latest_Pair is missing. A git-connected Cloudflare build is exactly the case where that matters (Requirement 13.3). The design therefore makes the Web_Service `/`, `/episode.json` and `/episode.mp3` use `loadDefaultEpisode`, which brings the code in line with the existing `episode-archive` text and keeps Requirement 3.2 (parity) true for every Data_Dir. This is a bug fix inside an already-approved definition, not a new rule.

### Site input and planner

```ts
export type SiteInput = {
  basePath: string;                       // validated: '' or /seg[/seg]
  config: WebConfig;                      // brand, nav, labels, cache seconds
  defaultEpisode: DefaultEpisode | null;  // null: empty-state site
  listed: readonly ListedEpisode[];       // newest first, at most ARCHIVE_LIST_SIZE
  archiveIndexEntries: readonly ArchiveEntry[]; // the entries for `listed`, same order
  assets: readonly SourceFile[];          // signal.css, player.js
};

export type SourceFile = { name: string; path: string; sizeBytes: number };

export type PlannedFile = {
  /** POSIX path relative to the Site_Dir, no leading slash. */
  path: string;
  content:
    | { kind: "text"; text: string }
    | { kind: "copy"; from: string; sizeBytes: number };
};

export type SitePlan = { files: readonly PlannedFile[] }; // sorted by path

export type SiteLimits = {
  maxFileBytes: number;      // bytes
  maxFileCount: number;      // count
};

export type SitePlanError =
  | { kind: "file-too-large"; path: string; sizeBytes: number }
  | { kind: "too-many-files"; count: number }
  | { kind: "invalid-id"; id: string };

export function planSite(input: SiteInput, limits: SiteLimits): Result<SitePlan, SitePlanError>;
```

`planSite` does no I/O and reads no clock. It produces, in this order:

1. `index.html`: `renderPage` for the default (or `empty`), with `audioSrc = ${basePath}/episode.mp3`, `buildPageText(config, basePath, views)`. `isSelected` is true for the listed entry whose id equals the default's `generatedFor`, as `root.ts` does today (and for `fallbackId`).
2. When a default exists: `episode.json` and `episode.mp3` as `copy` entries from `defaultEpisode.jsonPath` / `mp3Path` (bytes unchanged, Requirement 8.5), then `signal.css` and `player.js` as `copy` entries. With no default, only the assets are copied, and no `episode.json` or `episode.mp3` is planned (Requirement 3.5). The empty page does not reference `player.js`, and the planner still copies it so the file set stays the same shape. (Note: `renderPage` omits the `<script>` tag for the empty page, so this is a harmless extra file.)
3. For each listed episode: `episodes/<id>/index.html`, `episodes/<id>/episode.json`, `episodes/<id>/episode.mp3`. The id is checked against `^\d{4}-\d{2}-\d{2}$` again here and every path is built from that string only (Requirement 4.5). A failing id returns `invalid-id`; with the real loader this cannot happen, because `parseArchiveIndex` already rejects it. The check is the second line of defense at the point where a path is built.
4. `episodes/index.json`: `serializeArchiveIndex({ entries: archiveIndexEntries })`. `reason` text cannot appear because only `approved` entries are listed (Requirement 2.5, 2.7). The entries carry no URL, so a Base_Path adds nothing to this file (Requirement 5.5 "where present").
5. `404.html`: `renderPage({ kind: "not-found" }, text)`.
6. `_headers`: `renderHeadersFile(...)`. `_redirects`: `renderRedirectsFile()`.
7. Limit check over all planned files: any `sizeBytes` or text byte length above `maxFileBytes` returns `file-too-large` naming the path and size; a count above `maxFileCount` returns `too-many-files` (Requirement 6.1, 6.2).

The planner returns files sorted by path (byte order of the UTF-8 path), so everything downstream is order-stable.

### Reader (`src/web/site/read-input.ts`)

```ts
export function readSiteInput(
  dataDir: string,
  assetDir: string,
  config: WebConfig,
  basePath: string,
): Result<SiteInput, SiteReadError>;
```

It calls `loadListedEpisodes(dataDir)` and `loadDefaultEpisode`, and `statSync` on the two assets. It reads the Data_Dir and nothing else, opens no file for writing, and never reads `.env` (Requirement 1.2, 1.7). `loadListedEpisodes` already returns only `approved` entries whose copy parses and whose MP3 is non-empty, at most `ARCHIVE_LIST_SIZE`, and reports skipped entries with `{ id, kind }`. The builder logs each skipped entry with that id and kind (Requirement 4.6). It reads the entries for the index file with `parseArchiveIndex` and keeps the ones whose id is listed.

The reader does not read the MP3 bytes. It uses the size from `statSync` and the source path; the writer copies the bytes. The raw `episode.json` bytes are copied as stored (as `routes/episode-json.ts` serves them), not re-serialized, so the static file equals what the Web_Service sends (Requirement 2.3, 2.4).

### Headers and redirects files (`src/web/site/headers-file.ts`)

Both are pure functions of config constants and return text.

Rules for `_headers` (about ten, against the limit of 100). Patterns are written so that no request path matches two rules that set `Cache-Control` or `Content-Type`. `Cache-Control` values and ages come from config (Requirement 9.5).

| Pattern | Headers |
| --- | --- |
| `/*` | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` |
| `/` | `Cache-Control: max-age=0, must-revalidate` |
| `/episode.json` | `Cache-Control: max-age=0, must-revalidate` |
| `/episode.mp3` | `Content-Type: audio/mpeg`, `Cache-Control: max-age=0, must-revalidate` |
| `/signal.css`, `/player.js` | `Cache-Control: max-age=<assetCacheMaxAgeSeconds>` (one rule each) |
| `/episodes/index.json` | `Cache-Control: max-age=0, must-revalidate` |
| `/episodes/*/` | `Cache-Control: max-age=0, must-revalidate` |
| `/episodes/*/episode.json` | `Cache-Control: max-age=0, must-revalidate` |
| `/episodes/*/episode.mp3` | `Content-Type: audio/mpeg`, `Cache-Control: max-age=<SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS>` |

Pages' own per-header defaults are overridden by these rules, per the Headers documentation. The `/*` rule is the only one that overlaps the others, and it sets headers that no other rule sets. Each pattern has at most one splat, as Pages requires. `renderHeadersFile` asserts at build time that the file has at most `PAGES_MAX_HEADER_RULES` rules and no line over `PAGES_MAX_HEADER_LINE_CHARS` characters, and returns an error otherwise (Requirement 6.5).

`_redirects` holds comment lines only in v1: zero rules, so there is no catch-all rewrite to `/index.html` (Requirement 10.3) and no stray rule. `renderRedirectsFile` asserts at most `PAGES_MAX_REDIRECT_RULES` rules (Requirement 6.6). Open Question 6 may later add a rule or a client-side redirect; this file is where a server-side rule would go, but Pages cannot match a query string, so a server-side rule cannot solve it.

### Digest (`src/web/site/digest.ts`)

```ts
export function siteDigest(entries: readonly { path: string; bytes: Uint8Array }[]): string;
```

SHA-256, hex. Entries are sorted by path (UTF-8 byte order). Each entry is framed as `<path-byte-length>:<path>\n<byte-length>:` followed by the bytes, so that moving bytes between two adjacent files always changes the digest. The writer streams files from the temp directory to compute it (the MP3s are under 1 MB today and the limit is 25 MiB per file). The digest covers file paths and bytes only; it ignores modification times and directory entries (Requirement 12.3, 12.4).

### Verification (`src/web/site/verify.ts`)

Run on the written temp directory before the swap, using the planned files as the file set:

1. **Limits again on actual sizes** (Requirement 6.1, 6.2). The plan already checked declared sizes; this re-checks after the copy in case a file changed between `stat` and `copy`.
2. **Link resolution.** Every `href` and `src` value in every `.html` file that starts with `/` (and, when `basePath` is set, must start with `basePath/`) resolves to a planned file: a path ending in `/` resolves to `<path>index.html`, a path with an extension resolves to that file, and `#fragment` and absolute `https:` URLs are skipped. A dangling link fails the build with the page and the URL (Requirement 15.6).
3. **Forbidden URL scan** (Requirement 5.7). No text file contains `localhost`, `127.0.0.1` or `episode=`. This scan runs over `.html`, `.js`, `.json`, `_headers` and `_redirects`, and not over the MP3s.
4. **No function files** (Requirement 11.1). No path starts with `functions/` and no file is `_worker.js`.

### Writer (`src/web/site/write-site.ts`)

```ts
export function writeSite(
  plan: SitePlan,
  siteDir: string,
  fsOps?: FsOps,            // injectable for failure tests; defaults to node:fs
): Result<WriteReport, SiteWriteError>;

export type WriteReport = { digest: string; manifest: readonly { path: string; sizeBytes: number }[] };
```

Steps:

1. Resolve `siteDir`; reject unsafe values (see Error Handling). Create the parent with `mkdirSync(..., { recursive: true })` (Requirement 7.3).
2. `tmp = <parent>/.<basename>.tmp-<uuid>`; create it.
3. For each planned file in order: create its directory, write `text` or `copyFileSync` the source. Write failures remove `tmp` and return `write-failed`.
4. Run verification on `tmp`; any failure removes `tmp`, leaves `siteDir` untouched and returns the error (Requirement 6.1, 6.2, 7.2).
5. Compute the digest and manifest from `tmp`.
6. Swap: if `siteDir` exists, `rename(siteDir, <parent>/.<basename>.old-<uuid>)`; `rename(tmp, siteDir)`; then remove the `.old-` directory. If the second rename fails, rename the old directory back and return `swap-failed`. Removing the old directory last means the files of the previous build that the new build does not write disappear with it (Requirement 7.4). A failure to remove the `.old-` directory is logged as a warning and does not fail the build, because the new site is already in place.

`writeSite` takes a `FsOps` seam (`mkdir`, `writeFile`, `copyFile`, `rename`, `rm`, `readFile`, `stat`) so that tests can force a failure at any step. This follows the repository pattern of injected collaborators (`BuildBriefingDeps` in `scripts/build-briefing.ts`).

### Entry point (`scripts/build-static-site.ts`)

```ts
export type BuildStaticDeps = {
  env?: Record<string, string | undefined>;
  stderr?: { write(text: string): unknown };
  logger?: Logger;
  fsOps?: FsOps;
};
export async function main(deps?: BuildStaticDeps): Promise<number>;
```

It follows `build-briefing.ts`: `main` is exported and only auto-runs when it is the process entry, so tests import it with no side effects. It reads `BRIEFING_DATA_DIR`, `SITE_OUT_DIR` and `BASE_PATH` from `env` (default `process.env`), resolves defaults from `src/config/`, never reads `.env`, and logs variable names only on invalid config (Requirement 1.7, 5.6).

Stages and the log line for each. `Logger.stageOk` takes the pipeline's `Stage` union, so the builder uses `logger.info("site-stage", { stage, outcome, elapsedMs, ... })` and does not change `src/lib/log.ts`. `briefingId` is added to every line by the logger (Requirement 1.4).

| Stage | Success fields | Failure code |
| --- | --- | --- |
| `config` | `siteDir`, `dataDir`, `basePath` (paths and prefix only, never other env values) | `invalid-config` with `variable` |
| `read` | `listedCount`, `defaultSource` (`latest` / `archive` / `none`), `skipped` count | `read-failed` |
| `plan` | `fileCount` | `file-too-large`, `too-many-files`, `invalid-id` |
| `write` | `fileCount` | `write-failed` |
| `verify` | `largestPath`, `largestBytes`, `fileCount` | `link-dangling`, `forbidden-url`, `file-too-large`, `too-many-files` |
| `swap` | none | `swap-failed` |
| `done` | `digest`, `fileCount`, manifest | none |

Skipped archive entries are logged one line each (`archive-entry-skipped`, `episodeId`, `kind`), the same event name the handler uses. The last stdout line is `digest=<hex>` so a caller can capture it. Exit code 0 on success, 1 on any failure.

### Phone path and Stable_Audio_Url

No telephony code exists in `src/`. This design adds none and does not choose among the options in Open Question 1. The facts that hold under every option: `/episode.mp3` at the site root is always the Default_Episode audio, it is a plain static file, it sends `Content-Type: audio/mpeg` and it revalidates on every request. Whatever Twilio's `<Play>` URL ends up being, it is `https://<site host><BASE_PATH>/episode.mp3`.

### Deploy contract (Open Questions 2 and 3 stay open)

The contract that holds for either deploy form:

1. Run the Pipeline (`npm run build-briefing`). On outcome `unchanged` or `no-briefing`, stop (Requirement 13.2).
2. Run `npm run build-static`. Capture the printed digest.
3. If the digest equals the digest of the last deploy, stop. Otherwise run the Deploy_Command with the Site_Dir as its only content argument (Requirement 12.5).

Where the "last deployed digest" is stored depends on the deploy form (a file next to the Pipeline host's cron job for direct upload; a commit for the git-connected form). The builder only prints the digest. It writes nothing outside the Site_Dir and its temp siblings.

What the design fixes for each form:

| Form | Reads | Consequence |
| --- | --- | --- |
| Direct upload (2a) | The Pipeline host's `data/` directly. | Sees the Latest_Pair and the archive. Needs `wrangler` or an `npx` call (a dependency line in `tech.md` first, Requirement 12.6). Credentials: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` from the environment only. |
| Git-connected (2b) | Only files committed to the repository. | Sees whatever is tracked (see D2). Needs a commit and push after each changed Pipeline build. `NODE_VERSION` must be set in the Pages build settings for Node 22 (not verified against the current Pages build image; confirm when the project is created). |

## Data Models

### Configuration constants (`src/config/index.ts`)

Each is a named export with a JSDoc comment stating the unit, as `AGENTS.md` requires.

| Constant | Value | Unit | Requirement |
| --- | --- | --- | --- |
| `SITE_DEFAULT_OUT_DIR` | `"./dist"` | directory path | 1.1, 14.2 |
| `PAGES_MAX_FILE_BYTES` | `26_214_400` | bytes (25 MiB) | 6.1 |
| `PAGES_MAX_FILE_COUNT` | `20_000` | files | 6.2 |
| `PAGES_MAX_HEADER_RULES` | `100` | rules | 6.5 |
| `PAGES_MAX_HEADER_LINE_CHARS` | `2_000` | characters | 6.5 |
| `PAGES_MAX_REDIRECT_RULES` | `100` | rules (stricter than the Pages limit of 2,100) | 6.6 |
| `SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS` | `3_600` | seconds | 9.4 |
| `SITE_REVALIDATE_CACHE_CONTROL` | `"max-age=0, must-revalidate"` | header value | 9.1, 9.3, 9.4 |

The asset cache age reuses `WEB_CONFIG.assetCacheMaxAgeSeconds` (3,600 s), which already satisfies Requirement 9.2. `WebConfig` gains `notFoundMessage` and `notFoundHomeLabel` (text), set to plain English strings in `WEB_CONFIG`.

### Environment

| Variable | Default | Rule |
| --- | --- | --- |
| `BRIEFING_DATA_DIR` | `./data` (`BRIEFING_DEFAULT_DATA_DIR`) | Read-only here. |
| `SITE_OUT_DIR` | `./dist` | Resolved to an absolute path, then checked by `site-dir-guard.ts`. |
| `BASE_PATH` | empty | Same pattern the Web_Service accepts: empty, or one or more `/[A-Za-z0-9_-]+` segments after trailing slashes are removed. Invalid exits 1 naming `BASE_PATH`. |

### The Static_Site layout

```
dist/
  index.html                 default episode page (or empty-state page)
  episode.json               default episode, bytes as stored       (absent when no default)
  episode.mp3                default episode audio, bytes as stored (absent when no default)
  signal.css
  player.js
  404.html
  _headers
  _redirects
  episodes/
    index.json               listed entries only, canonical serialization
    <YYYY-MM-DD>/
      index.html
      episode.json
      episode.mp3
```

With today's data (four approved archive entries, five MP3 files of 0.46 to 0.68 MB) the site holds about 25 files and about 3 MB. The default's audio is duplicated (once at the root and once under `episodes/<id>/` when it is also listed); that costs about 0.7 MB and keeps both URLs plain static files.

### Page URL rules

| Page | `audio src` | Log link `href` | `data-base-path` |
| --- | --- | --- | --- |
| Root `index.html` | `<base>/episode.mp3` | `<base>/episodes/<id>/` | `<base>` when non-empty |
| `episodes/<id>/index.html` | `<base>/episodes/<id>/episode.mp3` | `<base>/episodes/<id>/` | `<base>` when non-empty |
| `404.html` | none | none (home link `<base>/`) | none |

`<base>` is empty for a root deployment, so URLs start with `/` (Requirement 5.4).

### Build outcome and errors

```ts
export type BuildOutcome =
  | { status: "built"; digest: string; fileCount: number; largest: { path: string; sizeBytes: number } }
  | { status: "failed"; stage: string; code: string };

export type SiteReadError   = { kind: "read-failed"; message: string };
export type SiteWriteError  =
  | { kind: "write-failed"; message: string }
  | { kind: "link-dangling"; page: string; url: string }
  | { kind: "forbidden-url"; path: string; needle: string }
  | { kind: "file-too-large"; path: string; sizeBytes: number }
  | { kind: "too-many-files"; count: number }
  | { kind: "unsafe-site-dir"; reason: string }
  | { kind: "swap-failed"; message: string };
```

Error messages never include environment variable values (Requirement 1.6).

### Test-file updates (Requirement 14.8)

These existing tests assert the old URL form and change with the renderer, the Player_Script or the routes. `tasks.md` must list each one:

| Test file | What changes |
| --- | --- |
| `src/web/render.archive.property.test.ts` | Expected `href` becomes `/episodes/<id>/` (two assertions). |
| `src/web/render.archive.test.ts` | `href="/?episode=2026-01-03"` becomes `href="/episodes/2026-01-03/"`. |
| `src/web/assets/player.static.test.ts` | The check on `var EPISODE_JSON_PATH = '/episode.json?episode='` is replaced by checks on the path builders; the one-`fetch(` check stays. |
| `src/web/assets/player.behavior.test.ts` | Fetch, `src`, `pushState` and `assign` expectations move to the path form; popstate tests set `location.pathname` instead of `location.search`. |
| `src/web/routes/episode-query.archive.test.ts` | The page-level assertion on `/episode.mp3?episode=<id>` in the HTML (line 124) becomes the path form. The query-route tests for `/episode.json?episode=` and `/episode.mp3?episode=` stay, because those routes stay. |
| `src/web/read-only.test.ts` | New files added to the import-guard list. |
| `src/web/routes/root.archive.loopback.test.ts` and `src/web/episode-loader*.test.ts` | Checked during implementation; they change only if they assert a URL or the empty page when only the archive exists. |

New tests are listed in the Testing Strategy.

### Spec amendments (Requirement 16.4)

Statements in earlier specs that this design changes. The implementation records each with its new text; the old specs are not edited by this design.

| Spec and criterion | Old text | New text |
| --- | --- | --- |
| `episode-archive` 9.1 | Route table unchanged: `/`, `/episode.json`, `/episode.mp3`, `/healthz`, `/signal.css`, `/player.js`. | Adds `/episodes/<id>/`, `/episodes/<id>/episode.json`, `/episodes/<id>/episode.mp3`. |
| `episode-archive` 10.2 | Entry link `href` is `/?episode=<id>`. | `href` is `/episodes/<id>/`, prefixed by the Base_Path. |
| `episode-archive` 11.1 | `src` is `/episode.mp3?episode=<id>` for a selected episode. | `src` is `/episodes/<id>/episode.mp3`. |
| `episode-archive` 11.4 | Player sets `src` to `/episode.mp3?episode=<id>` and the address to `/?episode=<id>`. | `src` is `/episodes/<id>/episode.mp3` and the address is `/episodes/<id>/`. |
| `episode-archive` 11.9 | Same-origin `GET /episode.json?episode=<id>`. | Same-origin `GET /episodes/<id>/episode.json`. |
| `web-player` 1.2 | `src` is `/episode.mp3?episode=<id>` for a selected episode. | `src` is `/episodes/<id>/episode.mp3`. |
| `campus-signal-frontend` 2 (as amended by `episode-archive` 18.3) | Names `/episode.mp3?episode=<id>`. | Names `/episodes/<id>/episode.mp3`. |
| `episode-archive`, Out of scope: "The phone webhook stays out of scope" | | Remains true. The phone decision is Open Question 1. |

The query routes in the Web_Service remain as an additional way to reach the same files; no earlier statement forbids that.


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property reflection.** The prework above identified several properties that overlap:

- 2.4 ("three files per listed episode"), 2.6 ("fixed files written"), 2.8 ("no stray files"), 10.4 ("no healthz") and 11.1 ("no functions dir / `_worker.js`") are all instances of one statement: the planned file set is *exactly* the fixed set plus one entry per Listed_Episode. They are merged into **Property 1**.
- 2.7 ("no file for non-approved entries") is the complement of Property 1 restricted to ids absent from the input — merged into **Property 1** rather than kept separate, since Property 1 already states the set is *exactly* the derived set, which excludes anything else.
- 4.1, 4.2 and 4.3 (link `href`, episode-page `src`, root `src`) are three instances of one statement: every emitted URL for a given base path and id follows the fixed path template. Merged into **Property 2**.
- 4.5 ("ids build every path") is implied by Property 1's derivation rule and is not restated separately.
- 3.6, 12.4 and 15.4 (two builds from the same input match byte-for-byte / give the same digest) are one statement, phrased once as **Property 3** (digest) and once as **Property 4** (byte-identical files), since the digest is defined over bytes and a passing Property 4 together with a correct digest function implies Property 3, but the design treats the digest as the operationally-checked form and the byte-identity as the structural cause — both are kept because the digest test exercises the writer's full temp-dir path while the byte-identity test exercises the pure planner, and a bug in the copy step would only be caught by the former.
- 5.5 ("base path prefixes every URL") is subsumed by Property 2, which parameterizes over the base path.
- 15.6 ("every link resolves") and 4.7 ("plain links work") are one statement about the planned output graph — merged into **Property 5**.
- 8.3, 8.4, 9.1, 9.2, 9.3, 9.4 (header-rule lookups for various path classes) are all instances of one statement: the `_headers` rule set assigns the correct `Content-Type` and `Cache-Control` to any given path, with no path receiving two conflicting values. Merged into **Property 6** and **Property 7** (the latter specifically the no-double-value invariant raised by the Cloudflare research finding, which is not implied by Property 6 alone).
- 5.6 ("invalid `BASE_PATH` rejected") and 5.7 ("no forbidden substrings") are kept separate (**Property 8**, **Property 9**): one is about config parsing, the other about scanning rendered output; neither implies the other.
- 6.1, 6.2, 6.7, 15.3 (size/count limits) are one statement about `planSite`'s result being bounded by the given limits — merged into **Property 10**.
- 2.5 and 2.9 (archive index round-trip) are the same statement — merged into **Property 11**.
- 2.3 and 3.2 (parity with `renderPage` / the Web_Service) are one statement about the planner's `index.html` equalling a direct `renderPage` call — **Property 12**.
- 13.3 (fallback to newest Listed_Episode) is its own statement, not implied by anything above — **Property 13**.
- 3.3 (escaping) is already covered by the existing `render.escape.property.test.ts` for `renderPage` itself; routing episode text through the planner adds no new escaping logic, so no new property is written for it, only an example test that confirms the planner does not re-serialize text outside `renderPage`.

### Property 1: Planned file set is exactly the derived set

*For any* `SiteInput` with a set of Listed_Episodes (each with a valid `YYYY-MM-DD` id) and any default-episode presence, the set of paths in `planSite`'s output SHALL equal exactly: the fixed paths (`index.html`, `signal.css`, `player.js`, `404.html`, `_headers`, `_redirects`, `episodes/index.json`, plus `episode.json` and `episode.mp3` only when a default episode is present) union, for each Listed_Episode id, `{episodes/<id>/index.html, episodes/<id>/episode.json, episodes/<id>/episode.mp3}` — and SHALL contain no path for any id not in the Listed_Episodes, no `.build.lock`, no `.*.tmp` name, no `functions/` path and no `_worker.js`.

**Validates: Requirements 2.1, 2.4, 2.5, 2.6, 2.7, 2.8, 3.5, 10.4, 11.1**

### Property 2: Emitted URLs follow the fixed path template

*For any* base path matching `'' | /[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*` and any Listed_Episode id, the planner's output SHALL set: the root page's audio `src` to `<base>/episode.mp3`; each Transmission_Log entry's `href` to `<base>/episodes/<id>/`; each episode page's audio `src` to `<base>/episodes/<id>/episode.mp3`; and every such value SHALL start with `<base>` (or `/` when `<base>` is empty) and contain no `?` character.

**Validates: Requirements 4.1, 4.2, 4.3, 5.4, 5.5**

### Property 3: Repeated builds from unchanged input print the same digest

*For any* `SiteInput`, running `writeSite` twice in succession with no change to the Data_Dir or the config SHALL produce the same digest string both times.

**Validates: Requirements 3.6, 12.3, 12.4, 15.4**

### Property 4: Repeated builds from unchanged input produce byte-identical files

*For any* `SitePlan` produced twice from the same `SiteInput`, for every path present in one output it SHALL be present in the other with identical bytes, and the two path sets SHALL be equal.

**Validates: Requirements 3.6**

### Property 5: Every internal link and `src` resolves to a planned file

*For any* generated `SitePlan` (varying the set of Listed_Episodes and the base path), for every `.html` file in the plan, every `href` or `src` attribute value that is not an absolute `https:` URL and not a bare `#fragment` SHALL name a path present in the same plan (a trailing-slash path resolving to that directory's `index.html`).

**Validates: Requirements 4.7, 15.6**

### Property 6: Headers rules assign the correct Content-Type and Cache-Control

*For any* path drawn from `{/, /episode.json, /episode.mp3, /signal.css, /player.js, /episodes/index.json, /episodes/<id>/, /episodes/<id>/episode.json, /episodes/<id>/episode.mp3}` for an arbitrary valid id, looking up that path against the rendered `_headers` text SHALL yield the `Content-Type` and `Cache-Control` values specified for that path's class in the Components and Interfaces headers table.

**Validates: Requirements 8.3, 8.4, 9.1, 9.2, 9.3, 9.4**

### Property 7: No path receives two conflicting header values

*For any* path in the set of Property 6, the set of `_headers` rules that match it SHALL assign at most one value for `Content-Type` and at most one value for `Cache-Control`.

**Validates: Requirements 9.1**

### Property 8: `BASE_PATH` validation accepts exactly the documented pattern

*For all* strings, `parseBasePath` SHALL return a non-null value if and only if, after trailing slashes are stripped, the string matches `^(/[A-Za-z0-9_-]+)*$`, and for an invalid string the builder SHALL exit non-zero and name the variable `BASE_PATH`.

**Validates: Requirements 5.6**

### Property 9: No planned text file contains a forbidden substring

*For any* `SiteInput` whose episode text contains none of `localhost`, `127.0.0.1` or the literal `episode=` (the feed-text generator excludes these needles, since they are not claims about what the builder must strip from source text), every `.html`, `.js`, `.json`, `_headers` and `_redirects` file in the plan SHALL contain none of those three substrings.

**Validates: Requirements 5.7**

### Property 10: Planned output respects injected size and count limits

*For any* `SiteInput` and any `SiteLimits`, `planSite` SHALL return `ok` only if every file's byte length is at most `limits.maxFileBytes` and the file count is at most `limits.maxFileCount`; otherwise it SHALL return `file-too-large` (naming the offending path and size) or `too-many-files` (naming the count).

**Validates: Requirements 6.1, 6.2, 6.7, 15.3**

### Property 11: Archive index round-trips through the planned `episodes/index.json`

*For all* valid `ArchiveIndex` contents restricted to `approved` entries, parsing the planner's `episodes/index.json` text with `parseArchiveIndex` and re-serializing the result with `serializeArchiveIndex` SHALL reproduce the same text, and the parsed entries SHALL equal the input entries.

**Validates: Requirements 2.5, 2.9**

### Property 12: The planned root page equals a direct render of the same input

*For any* `SiteInput`, the `index.html` text in the planner's output SHALL equal `renderPage(input, buildPageText(config, basePath, views))` called directly with the same default episode, listed views and base path, except that the planner's `audioSrc` SHALL be `<base>/episode.mp3` and the log-entry `href` values SHALL be the Property 2 form.

**Validates: Requirements 2.1, 3.1, 3.2**

### Property 13: Default episode falls back to the newest Listed_Episode

*For any* set of Listed_Episodes (possibly empty) and any Data_Dir where `loadEpisode` fails (no Latest_Pair), `loadDefaultEpisode` SHALL return the first entry of the Listed_Episodes (the newest, since the list is newest-first) when the list is non-empty, and SHALL return the `no-episode` error when it is empty.

**Validates: Requirements 13.3**

## Error Handling

| Failure | Where detected | Behavior |
| --- | --- | --- |
| `BRIEFING_DATA_DIR`, `SITE_OUT_DIR` or `BASE_PATH` invalid | `build-static-site.ts`, stage `config` | Exit 1; log `{ event: "invalid-config", variable }`; no other env values logged (Requirement 1.6, 1.7). |
| `SITE_OUT_DIR` resolves to the Data_Dir, the repository root, or a path outside a safe parent (see `site-dir-guard.ts`) | stage `config` | Exit 1; `unsafe-site-dir` with the reason, never the resolved path if it could leak a username-bearing home directory — only the configured (relative) value is logged. This guards against a misconfigured `SITE_OUT_DIR=.` destroying the repository on swap. |
| Data_Dir unreadable (permissions, not merely missing) | stage `read` | Exit 1; `read-failed`; a missing Data_Dir is not an error — the plan degrades to the empty-state site (Requirement 3.5). |
| Archive_Index present but fails `parseArchiveIndex` | stage `read` | Not fatal: `loadListedEpisodes` already returns an empty list plus `indexError`; the builder logs `archive-index-error` with `kind`/`field` and continues with zero Listed_Episodes, matching the existing Web_Service behavior for the same input (`episode-archive` 9.9). |
| One Archive_Copy missing, unparsable, or empty MP3 | stage `read` | That entry excluded; `archive-entry-skipped` logged with `id` and `kind`; other entries still build (Requirement 4.6). |
| Planned file exceeds `PAGES_MAX_FILE_BYTES`, or total exceeds `PAGES_MAX_FILE_COUNT` | stage `plan` | Exit 1; `file-too-large` (path, size) or `too-many-files` (count); no temp directory is created, so the existing `Site_Dir` is already untouched (Requirement 6.1, 6.2, 7.2). |
| An id read from the archive fails `^\d{4}-\d{2}-\d{2}$` at plan time | stage `plan` | Exit 1; `invalid-id`. Unreachable through `loadListedEpisodes` today; kept as a defensive check at the point paths are built, per `structure.md`'s "adapters at the edges" rule applied to path construction. |
| Write of a planned file fails (disk full, permission) | stage `write` | Temp directory removed; exit 1; `write-failed`; previous `Site_Dir` untouched (Requirement 7.2). |
| Verification finds a dangling link, a forbidden substring, or a file/count breach after copy | stage `verify` | Temp directory removed; exit 1 with the specific code; previous `Site_Dir` untouched. |
| Swap's second `rename` fails (e.g. a concurrent process holds a handle) | stage `swap` | The first rename is undone (old directory restored to its original name); exit 1; `swap-failed`; previous `Site_Dir` is restored, not merely "untouched" — this is the one stage where recovery is active rather than preventive, because the first rename already moved it. |
| Removing the superseded `.old-` directory after a successful swap fails | stage `swap` | Logged as `info` with `event: "stale-temp-dir-left"` and the path; build still exits 0, since the new `Site_Dir` is already live and correct. |
| Two concurrent `build-static` runs | not locked | Unlike the Pipeline, the builder takes no lock (`tech.md` assigns locking only to the batch TTS job). Each run's temp directory has a random suffix, so the two builds cannot collide on the temp name; whichever finishes its swap last wins, and a rename-based swap is atomic at the filesystem level, so no reader ever sees a half-written `Site_Dir`. Running two builds concurrently is a caller error; this is accepted behavior, not a defect, and is noted in the README rather than guarded in code. |
| Headers or redirects file would exceed `PAGES_MAX_HEADER_RULES` / `PAGES_MAX_HEADER_LINE_CHARS` / `PAGES_MAX_REDIRECT_RULES` | `renderHeadersFile` / `renderRedirectsFile`, called during `plan` | Returns an error (surfaced as `plan` stage failure); unreachable today since the fixed rule tables are well under the limits, kept as a guard against a future rule table growing past them. |

## Testing Strategy

**Why PBT applies.** The planner (`planSite`), the headers/redirects renderers, the digest function, `parseBasePath` and the link-resolution check are pure functions over structured input (episode sets, base paths, header rule tables). Property-based testing is the right tool for them, per the pattern already used in `src/web/render.*.property.test.ts` and `src/publish/*.property.test.ts`. Library: **fast-check**, already a dev dependency. Every property test runs a minimum of 100 iterations (`fc.assert(fc.property(...), { numRuns: 100 })` or the project's existing default, whichever is higher) and is tagged with a comment:
**Feature: cloudflare-pages-static-deploy, Property {number}: {property text}**

I/O-bound behavior (the writer's atomic swap, failure injection, the entry point's env handling, byte-for-byte file comparison against the Web_Service) is not a good PBT target — it is cheap to exercise with 2-5 concrete scenarios and expensive to generate meaningfully varied inputs for, so it is covered by unit and integration tests instead.

### Property tests

| # | File | Property |
| --- | --- | --- |
| 1 | `src/web/site/plan.file-set.property.test.ts` | Property 1 |
| 2 | `src/web/site/plan.urls.property.test.ts` | Property 2 |
| 3 | `src/web/site/write-site.digest.property.test.ts` | Property 3 (uses a real temp dir per run; still property-based over generated inputs, kept out of the pure-only set because the digest is computed by the writer) |
| 4 | `src/web/site/plan.repeatable.property.test.ts` | Property 4 |
| 5 | `src/web/site/verify.links.property.test.ts` | Property 5 |
| 6 | `src/web/site/headers-file.rules.property.test.ts` | Property 6 |
| 7 | `src/web/site/headers-file.no-conflict.property.test.ts` | Property 7 |
| 8 | `src/web/base-path.property.test.ts` | Property 8 (extends the existing `parseBasePath` tests now that the function is shared) |
| 9 | `src/web/site/verify.forbidden-url.property.test.ts` | Property 9 |
| 10 | `src/web/site/plan.limits.property.test.ts` | Property 10 |
| 11 | `src/web/site/archive-index-roundtrip.property.test.ts` | Property 11 (thin wrapper: generates `approved`-only indexes and calls the existing `parseArchiveIndex`/`serializeArchiveIndex`, which already have their own round-trip property test in `src/publish/archive-index.property.test.ts` — this test only confirms the planner feeds them the filtered, sorted input it promises) |
| 12 | `src/web/site/plan.parity.property.test.ts` | Property 12 |
| 13 | `src/web/episode-loader.default-fallback.property.test.ts` | Property 13 |

### Unit and integration tests

| File | Covers |
| --- | --- |
| `scripts/build-static-site.test.ts` | End-to-end: temp Data_Dir in, `dist`-equivalent temp Site_Dir out; exit codes 0/1 for each stage's failure mode (Requirements 1.1, 1.5, 1.6); env-only config (1.7); log line shape and `briefingId` presence (1.4); no secret-looking env value appears in any logged line. |
| `src/web/site/write-site.atomic.test.ts` | Temp-dir-then-swap order via injected `FsOps`; failure at each step leaves the previous `Site_Dir` byte-identical (snapshot before/after, reusing the `read-only.test.ts` snapshot helper pattern); missing `Site_Dir` and parents created (7.3); stale files from a previous build removed after swap (7.4); swap-failure recovery restores the old directory. |
| `src/web/site/read-input.test.ts` | Empty Data_Dir, Latest_Pair only, archive only, both; damaged archive entry is skipped and logged (4.6); reader touches only the Data_Dir (reuses the read-only snapshot pattern, Requirement 1.2). |
| `src/web/site/plan.parity.test.ts` | Byte-for-byte comparison of the static `index.html` against a live `startWebTestServer` `GET /` response for 3-4 fixture Data_Dirs (default only, archive only, both, neither) — concrete examples complementing Property 12. |
| `src/web/site/write-site.empty-state.test.ts` | No Published_Episode: `index.html` is the empty-state page, no `episode.json`/`episode.mp3` written, exit 0 (Requirement 3.5). |
| `src/web/site/headers-file.limits.test.ts` | Rule count ≤ 100, line length ≤ 2,000 (6.5); redirects rule count ≤ 100 and holds no `/* ... 200`-style catch-all (6.6, 10.3). |
| `src/web/site/write-site.test.ts` | Digest printed on stdout as `digest=<hex>`; two full builds from the same fixture Data_Dir give the same digest end-to-end (complements Property 3 with the real CLI output format). |
| `src/web/site/import-guard.test.ts` | `src/web/site/*` and `scripts/build-static-site.ts` import none of `ingest`, `summarize`, `tts`, `select`, `ground`, `length`, `pipeline`, and never import `src/web/server.ts` or a route module directly (Requirements 3.4, 11.3, 11.5); extends `src/web/read-only.test.ts`'s existing pattern. |
| `src/web/render.not-found.test.ts` | `renderPage({ kind: "not-found" }, text)` contains the brand, a link to `<base>/`, and the not-found message as visible text (Requirements 10.1, 10.2). |
| `src/web/assets/player.path-urls.test.ts` (extends `player.static.test.ts` and `player.behavior.test.ts`) | Fetch URL, `src`, `pushState`/`location.assign` target and `popstate` handling all use the `/episodes/<id>/...` form; still exactly one `fetch(` call site (Requirements 5.1, 5.2, 5.3). |
| `src/web/handler.episode-path-routes.test.ts` | New `/episodes/<id>/`, `/episodes/<id>/episode.json`, `/episodes/<id>/episode.mp3` routes in the Web_Service behave like the existing query-based routes (ETag, Range, 304, HEAD) for the same Listed_Episode; an id that fails the pattern 404s; the existing query routes still work unchanged (Requirement 14.7). |
| `.gitignore.test.ts` or a plain assertion in `write-site.test.ts` | `dist/` is listed in `.gitignore` (Requirement 16.3). |
| `src/web/site/digest.framing.test.ts` | Two inputs that differ only in where a path boundary falls (e.g. `{"ab","c"}` vs `{"a","bc"}` as path/content pairs) produce different digests, confirming the framing choice in the Data Models section. |

### Manual checks (not automated, per Requirement 15.7, 15.8)

Added to `README.md`: page load, a `Range: bytes=0-99` request to `/episode.mp3` returning 206 (or documenting the D1 finding if it returns 200), an unknown episode path returning 404, audio seek on a phone browser, and the Seed listen check before the first deploy of a Seed-voiced episode.

## Open Questions

Unchanged from `requirements.md`; this design decides none of them and is written so that any resolution only fills in the marked seam:

1. **Phone_Line webhook on a static host.** Not addressed here. The Stable_Audio_Url (`<base>/episode.mp3`) is defined and stable under every option.
2. **Deploy mechanism** (direct upload vs. git-connected). The Deploy_Command stays external to `npm run build-static`; both forms consume the Site_Dir and the printed digest identically (Architecture, "Deploy contract").
3. **Deploy cadence.** Not decided; the 30-minute worst case in `product.md` is a property of whatever schedule calls the Deploy_Command, not of the builder.
4. **Public host name / custom domain.** Not needed by the builder; `BASE_PATH` is the only prefix-shaped input it takes.
5. **Web fallback for the Phone_Line.** Not decided.
6. **Old `/?episode=<id>` links.** The Web_Service keeps the query routes (Architecture table). The static site has no equivalent, since Cloudflare Pages `_redirects` cannot match a query string (research finding). A client-side redirect in `player.js` from `?episode=<id>` to the Episode_Path, if wanted, is a small addition to `setupEpisodes()` and is not included in this design because the requirement leaves the choice open.
7. **Local preview retirement.** Not decided; this design keeps `npm start` (Requirement 14.7).

### Design-raised questions

These surfaced during research and are not in `requirements.md`. They do not block writing tasks, but the owner should see them before implementation finalizes Requirement 8.2 and the git-connected form of Open Question 2.

- **D1 — Range request status code.** Requirement 8.2 expects a `206` with `Content-Range` for a `Range` request to `episode.mp3`. Cloudflare's own Serving Pages documentation states Pages returns `200` for HTTP range requests, which would mean the browser receives the whole file and client-side seeking before full download may not use a true partial response. The manual smoke test (Requirement 15.7) is the only way to confirm the actual behavior for this project's assets, since automated tests make no network call to Cloudflare. If the live behavior is `200`, Requirement 8.2 needs the owner to either accept `200` (seeking still works once enough of the file has downloaded, since the `<audio>` element buffers) or pursue a different hosting path for audio. Nothing in this design depends on which answer is correct; the `_headers` rule for `episode.mp3` does not set `Accept-Ranges` itself, because Pages controls range handling outside the `_headers` mechanism.
- **D2 — What a git-connected build actually sees.** Requirement 13.3 and `tech.md` establish that `data/episode.json`, `data/episode.mp3` and `data/.build.lock` are git-ignored while `data/episodes/` is committed. A git-connected Cloudflare build therefore builds from whatever was last pushed to the archive, which may lag the Pipeline host's `data/episodes/` if nobody commits after a build. This is already implied by Requirement 13.3's text ("the Default_Episode SHALL follow the episode-archive rule for a missing Latest_Pair"), but the design flags it because it means the git-connected form in Open Question 2 is not "automatic" in the way a cron-driven direct upload is — someone or something must commit `data/episodes/` after each approved build or backfill run for the static site to ever show a new episode. This is a consequence of the existing `.gitignore`, not a new rule; it narrows, but does not answer, Open Question 2.
