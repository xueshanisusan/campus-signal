# Implementation Plan: Cloudflare Pages Static Deploy

## Overview

Language: TypeScript on Node 22 (ESM), as in the design. The plan first extracts shared code and moves URLs to the path-based scheme (`/episodes/<id>/...`), then adds the pure site modules (planner, headers, digest, verifier), then the I/O modules (reader, writer, entry point). Open Questions 1 (phone webhook), 2 (deploy mechanism), 3 (cadence), 4 (host name), 5 (web fallback) and 6 (old `?episode=` links) stay open. Tasks that depend on them sit under task 9 and are marked optional and blocked on the owner. Do not start them without an answer.

All tests use a temporary Data_Dir and Site_Dir, make no network call, and never touch the repository `data/` or `dist/` (Requirements 14.5, 14.6). Property tests use fast-check, at least 100 runs, tagged `Feature: cloudflare-pages-static-deploy, Property N: ...`.

## Tasks

- [x] 1. Shared config and extractions
  - [x] 1.1 Add config constants and not-found text
    - In `src/config/index.ts` add `SITE_DEFAULT_OUT_DIR`, `PAGES_MAX_FILE_BYTES`, `PAGES_MAX_FILE_COUNT`, `PAGES_MAX_HEADER_RULES`, `PAGES_MAX_HEADER_LINE_CHARS`, `PAGES_MAX_REDIRECT_RULES`, `SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS`, `SITE_REVALIDATE_CACHE_CONTROL`, each with a JSDoc comment stating the unit
    - Add `notFoundMessage` and `notFoundHomeLabel` to the `WebConfig` type and `WEB_CONFIG`
    - _Requirements: 6.4, 9.5, 10.2, 14.1, 14.2_
  - [x] 1.2 Extract `parseBasePath` into `src/web/base-path.ts`
    - Move the private function out of `src/web/server.ts`, export it by name, and import it in `server.ts`
    - Accept `''` or `/seg[/seg]` with `[A-Za-z0-9_-]` segments, after stripping trailing slashes
    - _Requirements: 5.6_
  - [ ]* 1.3 Write property test for `parseBasePath`
    - **Property 8: `BASE_PATH` validation accepts exactly the documented pattern**
    - File: `src/web/base-path.property.test.ts`
    - **Validates: Requirements 5.6**
  - [x] 1.4 Extract `buildPageText` into `src/web/page-text.ts`
    - Move the inline `PageText` object from `src/web/routes/root.ts` into `buildPageText(config, basePath, listed)`; `root.ts` calls it
    - Include the new `notFoundMessage` and `notFoundHomeLabel` fields
    - Existing root route tests must still pass unchanged
    - _Requirements: 3.1, 3.2_

- [x] 2. Path-based URLs in the renderer and player
  - [x] 2.1 Update `src/web/render.ts`
    - Log entry `href` becomes `${basePath}/episodes/${encodeURIComponent(id)}/`
    - Add the `{ kind: "not-found" }` render input: same shell as the empty page, visible message text and a link to `${basePath}/`
    - Extend `PageText` with the two not-found fields
    - _Requirements: 4.1, 4.2, 4.3, 10.1, 10.2_
  - [x] 2.2 Update `src/web/assets/player.js`
    - Replace the `?episode=` prefixes with functions that build `base + '/episodes/' + id + '/episode.json'`, `.../episode.mp3` and the page path
    - `idFromHref` and `onPopState` match `/episodes/(\d{4}-\d{2}-\d{2})(?:/|$)` against the path; keep `base` from `data-base-path`; keep exactly one `fetch(` call site
    - On fetch failure, `location.assign` the episode page path
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 2.3 Update existing tests that assert the old `/?episode=` URLs
    - `src/web/render.archive.property.test.ts`, `src/web/render.archive.test.ts`, `src/web/assets/player.static.test.ts`, `src/web/assets/player.behavior.test.ts`, `src/web/routes/episode-query.archive.test.ts` (page-level assertion only; query-route tests stay)
    - Check `src/web/routes/root.archive.loopback.test.ts` and `src/web/episode-loader*.test.ts` and change them only if they assert a URL
    - _Requirements: 14.8, 14.7_
  - [ ]* 2.4 Write unit tests for the not-found render and player path URLs
    - `src/web/render.not-found.test.ts`: brand, link to `<base>/`, message as visible text
    - `src/web/assets/player.path-urls.test.ts`: fetch URL, `src`, `pushState`, `assign` and `popstate` use the path form
    - _Requirements: 5.1, 5.2, 10.1, 10.2_

- [x] 3. Default episode fallback and path routes in the Web_Service
  - [x] 3.1 Add `loadDefaultEpisode` and use it in the default routes
    - In `src/web/episode-loader.ts` return the Latest_Pair when `loadEpisode` succeeds, else the newest Listed_Episode (with `fallbackId`), else the `no-episode` error
    - Use it in `routes/root.ts`, `routes/episode-json.ts` and `routes/episode-mp3.ts` when no `?episode=` is given
    - _Requirements: 13.3, 3.2, 3.5_
  - [ ]* 3.2 Write property test for the default fallback
    - **Property 13: Default episode falls back to the newest Listed_Episode**
    - File: `src/web/episode-loader.default-fallback.property.test.ts`
    - **Validates: Requirements 13.3**
  - [x] 3.3 Add `/episodes/<id>/` routes to the Web_Service
    - In `src/web/handler.ts` match `/^\/episodes\/(\d{4}-\d{2}-\d{2})\/(episode\.json|episode\.mp3)?$/`; pass the id in a new `RouteContext.pathEpisodeId`; compare by string equality to the index; non-matching paths return 404
    - Reuse the existing root, `episode-json` and `episode-mp3` routes so ETag, Range, 304 and HEAD behave the same; keep every query route and the existing route table
    - _Requirements: 4.4, 4.5, 14.7_
  - [ ]* 3.4 Write tests for the path routes
    - `src/web/handler.episode-path-routes.test.ts`: parity with the query routes, bad id returns 404, query routes still work
    - _Requirements: 4.4, 4.5, 14.7_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Pure site modules
  - [x] 5.1 Implement `src/web/site/headers-file.ts`
    - `renderHeadersFile` with the non-overlapping rule table from the design; `renderRedirectsFile` with comments only
    - Return an error if rule count or line length exceeds the config limits
    - _Requirements: 6.5, 6.6, 8.3, 8.4, 9.1, 9.2, 9.3, 9.4, 9.5, 10.3_
  - [x] 5.2 Implement `src/web/site/digest.ts`
    - `siteDigest(entries)`: SHA-256 hex over entries sorted by UTF-8 path, with length-prefixed framing of path and bytes
    - _Requirements: 12.3, 12.4_
  - [x] 5.3 Implement `src/web/site/site-dir-guard.ts`
    - Reject a `SITE_OUT_DIR` that resolves to the Data_Dir, the repository root, a parent of either, or a filesystem root
    - _Requirements: 1.6, 7.2_
  - [x] 5.4 Implement `src/web/site/plan.ts`
    - Define `SiteInput`, `SourceFile`, `PlannedFile`, `SitePlan`, `SiteLimits`, `SitePlanError`
    - `planSite` returns files sorted by path: `index.html`, root `episode.json`/`episode.mp3` only with a default, assets, per-episode files, `episodes/index.json`, `404.html`, `_headers`, `_redirects`; re-checks each id against `^\d{4}-\d{2}-\d{2}$`; enforces size and count limits
    - Call `renderPage` and `buildPageText`; do not copy the page template
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.5, 4.5, 5.4, 5.5, 6.1, 6.2, 10.4, 11.1_
  - [ ]* 5.5 Write property test for header rules
    - **Property 6: Headers rules assign the correct Content-Type and Cache-Control**
    - File: `src/web/site/headers-file.rules.property.test.ts`
    - **Validates: Requirements 8.3, 8.4, 9.1, 9.2, 9.3, 9.4**
  - [ ]* 5.6 Write property test for header conflicts
    - **Property 7: No path receives two conflicting header values**
    - File: `src/web/site/headers-file.no-conflict.property.test.ts`
    - **Validates: Requirements 9.1**
  - [ ]* 5.7 Write unit test for headers and redirects limits
    - `src/web/site/headers-file.limits.test.ts`: at most 100 header rules, lines at most 2,000 characters, at most 100 redirect rules, no catch-all rewrite
    - _Requirements: 6.5, 6.6, 10.3, 15.5_
  - [ ]* 5.8 Write unit test for digest framing
    - `src/web/site/digest.framing.test.ts`: inputs that differ only in where the path/content boundary falls give different digests
    - _Requirements: 12.3_
  - [x] 5.9 Implement `src/web/site/verify.ts`
    - Link and `src` resolution over planned HTML (trailing slash resolves to `index.html`; skip `#fragment` and `https:`); forbidden-substring scan (`localhost`, `127.0.0.1`, `episode=`) over text files; no `functions/` or `_worker.js`; size and count re-check on a manifest
    - _Requirements: 4.7, 5.7, 6.1, 6.2, 11.1, 15.6_
  - [ ]* 5.10 Write property test for the planned file set
    - **Property 1: Planned file set is exactly the derived set**
    - File: `src/web/site/plan.file-set.property.test.ts`; include mixed-status archive entries so non-approved ids never appear
    - **Validates: Requirements 2.1, 2.4, 2.5, 2.6, 2.7, 2.8, 3.5, 10.4, 11.1, 15.1, 15.2**
  - [ ]* 5.11 Write property test for URL templates
    - **Property 2: Emitted URLs follow the fixed path template**
    - File: `src/web/site/plan.urls.property.test.ts`
    - **Validates: Requirements 4.1, 4.2, 4.3, 5.4, 5.5**
  - [ ]* 5.12 Write property test for repeatable plans
    - **Property 4: Repeated builds from unchanged input produce byte-identical files**
    - File: `src/web/site/plan.repeatable.property.test.ts`
    - **Validates: Requirements 3.6**
  - [ ]* 5.13 Write property test for limits
    - **Property 10: Planned output respects injected size and count limits**
    - File: `src/web/site/plan.limits.property.test.ts`
    - **Validates: Requirements 6.1, 6.2, 6.7, 15.3**
  - [ ]* 5.14 Write property test for the archive index
    - **Property 11: Archive index round-trips through the planned `episodes/index.json`**
    - File: `src/web/site/archive-index-roundtrip.property.test.ts`
    - **Validates: Requirements 2.5, 2.9**
  - [ ]* 5.15 Write property test for page parity
    - **Property 12: The planned root page equals a direct render of the same input**
    - File: `src/web/site/plan.parity.property.test.ts`
    - **Validates: Requirements 2.1, 3.1, 3.2**
  - [ ]* 5.16 Write property test for link resolution
    - **Property 5: Every internal link and `src` resolves to a planned file**
    - File: `src/web/site/verify.links.property.test.ts`; run for an empty base path and sub-paths
    - **Validates: Requirements 4.7, 15.6**
  - [ ]* 5.17 Write property test for forbidden substrings
    - **Property 9: No planned text file contains a forbidden substring**
    - File: `src/web/site/verify.forbidden-url.property.test.ts`
    - **Validates: Requirements 5.7**

- [x] 6. I/O modules and entry point
  - [x] 6.1 Implement `src/web/site/read-input.ts`
    - `readSiteInput(dataDir, assetDir, config, basePath)` using `loadListedEpisodes`, `loadDefaultEpisode`, `parseArchiveIndex` and `statSync` on assets; reads the Data_Dir only; reports skipped entries with id and kind
    - Copy the raw `episode.json` bytes as stored; do not read MP3 bytes
    - _Requirements: 1.2, 1.3, 1.7, 3.4, 4.6_
  - [x] 6.2 Implement `src/web/site/write-site.ts`
    - `writeSite(plan, siteDir, fsOps?)` with an injectable `FsOps`: temp sibling dir, write or copy each file, run `verify`, compute digest and manifest, swap by two renames with rollback, remove the old dir last (a failure there is only a warning)
    - Create missing parents; remove the temp dir on any failure
    - _Requirements: 1.5, 6.1, 6.2, 6.3, 7.1, 7.2, 7.3, 7.4, 8.5, 12.3_
  - [x] 6.3 Implement `scripts/build-static-site.ts` and the `build-static` npm script
    - Export `main(deps)` and run it only when the file is the process entry, like `build-briefing.ts`
    - Read `BRIEFING_DATA_DIR`, `SITE_OUT_DIR`, `BASE_PATH` from env, never `.env`; run the stages `config`, `read`, `plan`, `write`, `verify`, `swap`, `done` with one JSON log line each carrying `briefingId`; print `digest=<hex>` last; exit 0 or 1; never print env values
    - Add `"build-static": "tsx scripts/build-static-site.ts"` to `package.json`; add no dependency
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 1.7, 5.6, 11.3, 11.5, 12.3, 12.4, 14.3, 14.4_
  - [ ]* 6.4 Write tests for the reader
    - `src/web/site/read-input.test.ts`: empty Data_Dir, Latest_Pair only, archive only, both; damaged entry skipped and logged; Data_Dir unchanged afterwards
    - _Requirements: 1.2, 4.6_
  - [ ]* 6.5 Write tests for atomic writing
    - `src/web/site/write-site.atomic.test.ts`: failure injected at each step leaves the previous Site_Dir byte-identical; missing parents created; stale files removed; swap failure restores the old directory; oversize file test leaves the old Site_Dir untouched
    - _Requirements: 6.1, 6.2, 7.1, 7.2, 7.3, 7.4, 15.3_
  - [ ]* 6.6 Write property test for the digest
    - **Property 3: Repeated builds from unchanged input print the same digest**
    - File: `src/web/site/write-site.digest.property.test.ts`; uses a temp dir per run
    - **Validates: Requirements 3.6, 12.3, 12.4, 15.4**
  - [ ]* 6.7 Write integration tests for the entry point
    - `scripts/build-static-site.test.ts`: exit codes per failing stage, invalid `BASE_PATH` names the variable, log shape with `briefingId`, no env values in logs, `digest=<hex>` printed, empty-state site with exit 0, byte comparison of `index.html` with a `GET /` from the Web_Service for four fixture Data_Dirs (default only, archive only, both, neither)
    - _Requirements: 1.4, 1.5, 1.6, 1.7, 3.2, 3.5, 5.6, 12.4_
  - [ ]* 6.8 Write import-guard tests
    - Add the new files to the list in `src/web/read-only.test.ts`; add `src/web/site/import-guard.test.ts`: no import of `ingest`, `summarize`, `tts`, `select`, `ground`, `length`, `pipeline`, `server.ts` or a route module
    - _Requirements: 3.4, 11.3, 11.5_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Repository hygiene and documentation
  - [x] 8.1 Add `dist/` and the builder's temp names to `.gitignore`
    - Ignore `dist/`, `.dist.tmp-*` and `.dist.old-*`
    - _Requirements: 16.3_
  - [x] 8.2 Document build and deploy flow in `README.md`
    - Ordered steps: Pipeline, `npm run build-static`, Deploy_Command; skip deploy on `unchanged` or `no-briefing` or an equal digest; env variable names only; note that two builds must not run at once and that the Data_Dir must reach the builder host
    - Manual smoke test: page loads, `Range: bytes=0-99` on `/episode.mp3` (record design question D1: Pages may answer 200), unknown episode path gives 404, audio plays and seeks on a phone; the Seed listen check before the first Seed deploy
    - State which deploy form applies as "to be decided by the owner" until Open Question 2 is answered
    - _Requirements: 12.1, 12.2, 13.1, 13.2, 13.4, 13.5, 15.7, 15.8_
  - [x] 8.3 Write `.kiro/specs/cloudflare-pages-static-deploy/proposed-changes.md`
    - Proposed, not applied: `tech.md` changes, a `structure.md` line for `src/web/site/`, `scripts/build-static-site.ts` and `dist/`
    - Spec amendments table from the design, with new text for each amended `episode-archive`, `web-player` and `campus-signal-frontend` criterion, and the note that "The phone webhook stays out of scope" remains true
    - Do not edit the steering files
    - _Requirements: 16.1, 16.2, 16.4, 16.5_

- [ ] 9. Blocked on owner decisions (optional, do not start without an answer)
  - [ ]* 9.1 Deploy command script (blocked on Open Questions 2, 3 and 4)
    - Only after the owner picks direct upload or git-connected, the cadence and the project name; add a `tech.md` line before any new dependency
    - Read credentials from env only; take the Site_Dir as the only content argument; skip when the digest equals the last deployed digest
    - _Requirements: 12.2, 12.5, 12.6, 13.3_
  - [ ]* 9.2 Phone webhook on a static host (blocked on Open Questions 1 and 5)
    - Only after the owner picks an option and names the Twilio number owner; the Stable_Audio_Url is `<base>/episode.mp3`
    - _Requirements: 11.1_
  - [ ]* 9.3 Client-side redirect for old `?episode=<id>` links (blocked on Open Question 6)
    - Only if the owner wants it; small addition to `setupEpisodes()` in `player.js` that redirects to the Episode_Path
    - _Requirements: 5.1_

- [x] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Tasks under 9 are also blocked on the owner and must not be started without an answer.
- Each task references specific requirements for traceability.
- The design proposes no change to `src/lib/log.ts`; the builder logs through `logger.info("site-stage", ...)`.
- Requirement 8.2 (206 on Range requests) can only be checked by the manual smoke test; see design question D1.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "8.1"] },
    { "id": 1, "tasks": ["1.2", "1.4", "2.2"] },
    { "id": 2, "tasks": ["1.3", "2.1", "3.1"] },
    { "id": 3, "tasks": ["2.3", "2.4", "3.2", "3.3"] },
    { "id": 4, "tasks": ["3.4"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1", "5.2", "5.3"] },
    { "id": 7, "tasks": ["5.4", "5.5", "5.6", "5.7", "5.8"] },
    { "id": 8, "tasks": ["5.9", "5.10", "5.11", "5.12", "5.13", "5.14", "5.15"] },
    { "id": 9, "tasks": ["5.16", "5.17", "6.1", "6.2"] },
    { "id": 10, "tasks": ["6.3", "6.4", "6.5", "6.6"] },
    { "id": 11, "tasks": ["6.7", "6.8", "8.2", "8.3"] },
    { "id": 12, "tasks": ["7"] },
    { "id": 13, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 14, "tasks": ["10"] }
  ]
}
```
