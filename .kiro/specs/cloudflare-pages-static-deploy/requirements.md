# Requirements Document

## Introduction

Production will be hosted as a static site on Cloudflare Pages. Today the Web_Service (`npm start`, `src/web/server.ts`) renders the page on each request, answers `/episode.json` and `/episode.mp3` from the Data_Dir, and selects an archived episode through the query string (`/?episode=<id>`). A static host has no process to do that work, so this feature adds a build step that turns the already-published files into a deployable directory.

Findings from the repository that shape this spec:

- The page is server-rendered by `renderPage` from `src/web/render.ts`, with `src/web/routes/root.ts` choosing the episode from `?episode=`. A static host ignores query strings when it picks a file, so `/?episode=<id>` would always return the same page. Episode selection therefore needs a path per episode (Requirement 4).
- `src/web/assets/player.js` fetches `/episode.json?episode=<id>` and `/episode.mp3?episode=<id>` and navigates to `/?episode=<id>`. These URLs need static equivalents (Requirement 5).
- The data files are small: the five current MP3s are 0.46 to 0.68 MB, far below the 25 MiB Cloudflare Pages per-file limit. The file count is also far below the 20,000-file limit. The size and count checks are still required so that growth fails at build time and not at deploy time.
- `data/episode.json`, `data/episode.mp3` and `data/.build.lock` are git-ignored (see `.gitignore`). Only `data/episodes/` is committed. A git-connected Cloudflare build therefore sees the archive but not the Latest_Pair. The Default_Episode rule in `episode-archive` already covers this: the newest Listed_Episode is used when no Latest_Pair exists.
- The batch job needs `piper`, `ffmpeg` or paid TTS credentials, and it spends money. It must never run inside a Cloudflare build.
- No telephony code exists in `src/` yet. `tech.md` describes a Twilio webhook that returns TwiML with `<Play>` of a public MP3 URL. A static site cannot answer a webhook, so the phone line needs a separate decision (Open Question 1).
- Cloudflare Pages serves `index.html` for unknown paths when the site has no `404.html` (single-page-app behavior). The site must carry its own `404.html` so that unknown episode ids return a real 404.

This spec adds a static export and the deploy contract. It does not change how episodes are generated, selected, summarized, voiced or published.

Proposed steering changes are listed in Requirement 16. This spec does not edit the steering files.

## Glossary

- **Web_Service**: The Node 22 `node:http` process defined in the `web-player` spec, started by `npm start`.
- **Pipeline**: The batch job `scripts/build-briefing.ts` and the modules it runs, as defined in `briefing-pipeline`.
- **Data_Dir**: The directory set by `BRIEFING_DATA_DIR` (default `./data`) that the Publisher writes.
- **Latest_Pair**: The files `episode.json` and `episode.mp3` in the Data_Dir.
- **Archive_Index**: The file `episodes/index.json` in the Data_Dir, as defined in `episode-archive`.
- **Listed_Episode**: An approved Archive_Entry whose Archive_Copy loads successfully, as defined in `episode-archive`. At most `ARCHIVE_LIST_SIZE` are listed, newest first.
- **Default_Episode**: The Latest_Pair when it is a Published_Episode; otherwise the newest Listed_Episode; otherwise none, as defined in `episode-archive`.
- **Episode_Id**: The string `YYYY-MM-DD` that names a Listed_Episode, as defined in `episode-archive`.
- **Page_Renderer**: The pure function `renderPage` that turns the page input and Page_Text into an HTML string.
- **Player_Script**: The script `src/web/assets/player.js`.
- **Static_Site**: The directory tree of files produced by the Site_Builder and uploaded to the Pages_Host.
- **Site_Dir**: The directory the Site_Builder writes the Static_Site into. The default is `./dist`, overridden by `SITE_OUT_DIR`. The default value is a named constant in `src/config/`.
- **Site_Builder**: The new command `scripts/build-static-site.ts`, started by the npm script `build-static`. It reads the Data_Dir and writes the Site_Dir.
- **Pages_Host**: Cloudflare Pages, the static hosting service that serves the Static_Site.
- **Pages_Limits**: The Pages_Host limits for one deployment: 25 MiB (26,214,400 bytes) per file and 20,000 files. Source: the Cloudflare Pages limits documentation. Both values are named constants in `src/config/`.
- **Site_Headers_File**: The file `_headers` in the Site_Dir root, read by the Pages_Host to set response headers.
- **Site_Redirects_File**: The file `_redirects` in the Site_Dir root, read by the Pages_Host to set redirects and rewrites.
- **Not_Found_Page**: The file `404.html` in the Site_Dir root.
- **Episode_Path**: The URL path `/episodes/<Episode_Id>/` of the page for one Listed_Episode.
- **Base_Path**: The URL path prefix the site is mounted under, from `BASE_PATH` as defined in `web-player`. The empty string means the site root.
- **Site_Manifest**: The list of every file in the Static_Site with its relative path and byte size, written to the build log and not into the Site_Dir.
- **Deploy_Command**: The command or CI step that uploads the Site_Dir to the Pages_Host. Its form is Open Question 2.
- **Phone_Line**: The Twilio voice number described in `tech.md`.
- **Stable_Audio_Url**: The absolute URL `https://<site host>/episode.mp3` of the Default_Episode audio, usable as a Twilio `<Play>` target.

## Requirements

### Requirement 1: Static site build command

**User Story:** As a maintainer, I want one command that turns the published episode files into a deployable directory, so that Cloudflare Pages can host the player without any server process.

#### Acceptance Criteria

1. WHEN the npm script `build-static` runs, THE Site_Builder SHALL write the Static_Site into the Site_Dir.
2. WHILE the Site_Builder runs, THE Site_Builder SHALL read the Data_Dir only and SHALL leave every file in the Data_Dir unchanged.
3. THE Site_Builder SHALL make no network call, no LLM call and no TTS call.
4. THE Site_Builder SHALL emit one JSON log line per stage, with the `briefingId` field on every line, in the format used by `src/lib/log.ts`.
5. WHEN the build succeeds, THE Site_Builder SHALL exit with code 0 and print the Site_Manifest to the log.
6. IF the build fails, THEN THE Site_Builder SHALL exit with a non-zero code and print the failing stage and a reason code, without printing environment variable values.
7. THE Site_Builder SHALL read `BRIEFING_DATA_DIR`, `SITE_OUT_DIR` and `BASE_PATH` from the process environment and SHALL NOT read the `.env` file.

### Requirement 2: Static site contents

**User Story:** As a listener, I want the static site to hold the same page, transcript and audio that the Web_Service serves, so that production behaves as the player does today.

#### Acceptance Criteria

1. THE Site_Builder SHALL write `index.html` at the Site_Dir root with the page for the Default_Episode.
2. THE Site_Builder SHALL write `signal.css` and `player.js` at the Site_Dir root with the same bytes as the files in `src/web/assets/`.
3. THE Site_Builder SHALL write `episode.json` and `episode.mp3` at the Site_Dir root with the bytes of the Default_Episode.
4. FOR EACH Listed_Episode, THE Site_Builder SHALL write `episodes/<Episode_Id>/index.html`, `episodes/<Episode_Id>/episode.json` and `episodes/<Episode_Id>/episode.mp3`.
5. THE Site_Builder SHALL write `episodes/index.json` containing only the Listed_Episodes, serialized with the Archive_Index_Serializer from `episode-archive`.
6. THE Site_Builder SHALL write the Not_Found_Page, the Site_Headers_File and the Site_Redirects_File at the Site_Dir root.
7. THE Site_Builder SHALL NOT write any file for an Archive_Entry whose status is `pending-review` or `rejected`, nor any `reason` text from the Archive_Index.
8. THE Site_Builder SHALL NOT copy `.build.lock`, temporary files named `.*.tmp`, or any file of the Data_Dir that is not named in criteria 3 to 5.
9. FOR ALL valid Archive_Index contents, parsing `episodes/index.json` with the Archive_Index_Parser and serializing the result SHALL reproduce the same text (round-trip property).

### Requirement 3: Parity with the Web_Service

**User Story:** As a maintainer, I want the static page to be the same page the Web_Service renders, so that the design and tests stay valid and the two paths cannot drift.

#### Acceptance Criteria

1. THE Site_Builder SHALL produce every HTML page by calling the Page_Renderer, and SHALL NOT keep a second copy of the page template.
2. FOR ALL Data_Dir contents with a Default_Episode, the `index.html` written by the Site_Builder SHALL equal the Page_Renderer output for the same inputs, except for the URLs listed in Requirements 4 and 5.
3. FOR ALL episode pages, THE Site_Builder SHALL escape text with the same Page_Renderer code that the Web_Service uses, so that no feed text reaches the HTML unescaped.
4. THE Site_Builder SHALL read episodes through the existing publish-layer loaders and parsers, and SHALL NOT import `ingest`, `summarize`, `tts`, `select`, `ground`, `length` or `pipeline` modules.
5. WHEN the Data_Dir holds no Published_Episode, THE Site_Builder SHALL write `index.html` using the empty-state page defined in `web-player`, write no `episode.json` and no `episode.mp3`, and exit with code 0.
6. WHEN the Site_Builder writes the Site_Dir twice from unchanged inputs, THE Site_Builder SHALL produce byte-identical files.

### Requirement 4: Episode selection without a server

**User Story:** As a listener on a static host, I want each past episode to have its own address, so that a link to an episode opens that episode.

#### Acceptance Criteria

1. THE Page_Renderer SHALL link each Transmission_Log entry to its Episode_Path, prefixed by the Base_Path.
2. THE Page_Renderer SHALL set the audio source of each episode page to the Episode_Path followed by `episode.mp3`, prefixed by the Base_Path.
3. THE Page_Renderer SHALL set the audio source of the page at the site root to `/episode.mp3`, prefixed by the Base_Path.
4. WHEN a request names an Episode_Id that is not a Listed_Episode, THE Pages_Host SHALL answer with status 404 and the Not_Found_Page.
5. THE Site_Builder SHALL accept an Episode_Id only when it matches `YYYY-MM-DD` and equals the `id` of a Listed_Episode, and SHALL build every output path from that `id` and not from any other text.
6. IF the Site_Builder meets an Archive_Entry whose Archive_Copy is missing or invalid, THEN THE Site_Builder SHALL leave that entry out of the Static_Site and log the entry id and a reason code.
7. WHILE the Player_Script is disabled or fails, THE Static_Site SHALL still let a listener open every Listed_Episode through plain links (Base_Page behavior defined in `episode-archive`).

### Requirement 5: Player script and URL handling

**User Story:** As a listener, I want switching episodes to keep working on the static site, so that the player behaves as it does on the Web_Service.

#### Acceptance Criteria

1. WHEN a listener selects an entry in the Transmission_Log, THE Player_Script SHALL load that episode's JSON from `<Base_Path>/episodes/<Episode_Id>/episode.json` and its audio from `<Base_Path>/episodes/<Episode_Id>/episode.mp3`.
2. WHEN a fetch for an episode fails, THE Player_Script SHALL navigate to that episode's Episode_Path as a normal page load.
3. THE Player_Script SHALL take the Base_Path from the `data-base-path` attribute that the Page_Renderer sets, as it does today.
4. WHEN the Base_Path is the empty string, THE Static_Site SHALL use root-relative URLs that start with `/`.
5. WHEN `BASE_PATH` names a sub-path, THE Site_Builder SHALL prefix every internal URL it writes, including the URLs in `episodes/index.json` where present, with that Base_Path.
6. IF `BASE_PATH` does not match the pattern the Web_Service accepts (an empty string, or one or more segments of `/[A-Za-z0-9_-]+`), THEN THE Site_Builder SHALL exit with a non-zero code and name the variable `BASE_PATH`.
7. THE Static_Site SHALL contain no URL that refers to `localhost`, to `127.0.0.1` or to a query string named `episode`.

### Requirement 6: Cloudflare Pages limits

**User Story:** As a maintainer, I want the build to fail on a limit breach, so that a bad deploy is caught on my machine and not by the Pages_Host.

#### Acceptance Criteria

1. IF any file in the Static_Site is larger than 26,214,400 bytes, THEN THE Site_Builder SHALL exit with a non-zero code, name the file path and its size, and leave any earlier Site_Dir untouched.
2. IF the Static_Site holds more than 20,000 files, THEN THE Site_Builder SHALL exit with a non-zero code, report the count, and leave any earlier Site_Dir untouched.
3. THE Site_Builder SHALL log the largest file path and size and the total file count on every successful build.
4. THE Site_Builder SHALL read the two limit values from named exports in `src/config/` with a JSDoc comment stating the unit.
5. THE Site_Headers_File SHALL hold no more than 100 rules, and each rule line SHALL be no longer than 2,000 characters.
6. THE Site_Redirects_File SHALL hold no more than 100 rules.
7. FOR ALL Data_Dir contents, THE Site_Builder SHALL emit a Static_Site that passes criteria 1 and 2, or exit with a non-zero code (invariant property).

### Requirement 7: Atomic output

**User Story:** As a maintainer, I want a failed build to leave the last good output in place, so that a half-written site never gets deployed.

#### Acceptance Criteria

1. THE Site_Builder SHALL write the new Static_Site into a temporary directory beside the Site_Dir and replace the Site_Dir only after every file is written and every check passes.
2. IF any stage fails, THEN THE Site_Builder SHALL remove the temporary directory and leave the previous Site_Dir unchanged.
3. IF the Site_Dir does not exist, THEN THE Site_Builder SHALL create it, including missing parent directories.
4. WHEN a previous Site_Dir exists, THE Site_Builder SHALL remove files of the previous build that the new build does not write.

### Requirement 8: Audio delivery and Range requests

**User Story:** As a listener on a phone, I want to seek inside the briefing, so that I can skip or replay without downloading the whole file again.

#### Acceptance Criteria

1. THE Static_Site SHALL serve each `episode.mp3` as a plain static file, with no Pages Function in the path.
2. WHEN a client sends a `Range` request for an `episode.mp3`, THE Pages_Host SHALL answer with status 206 and a `Content-Range` header. This criterion is checked by the manual smoke test in Requirement 15, since automated tests make no network call.
3. THE Site_Headers_File SHALL set `Content-Type: audio/mpeg` for every path ending in `/episode.mp3` and for `/episode.mp3`.
4. THE Site_Headers_File SHALL set `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` for all paths, matching the headers the Web_Service sets.
5. THE Site_Builder SHALL keep the sizes of the MP3 files unchanged from the Data_Dir, with no re-encoding and no compression.

### Requirement 9: Caching and freshness

**User Story:** As a listener, I want a new story to appear promptly and unchanged audio to load from cache, so that the page is both current and fast.

#### Acceptance Criteria

1. THE Site_Headers_File SHALL set a `Cache-Control` value of `max-age=0, must-revalidate` for `index.html`, for every episode page and for `/episode.json`.
2. THE Site_Headers_File SHALL set a `Cache-Control` value with a `max-age` no greater than `assetCacheMaxAgeSeconds` (3,600 seconds) for `signal.css` and `player.js`.
3. THE Site_Headers_File SHALL set a `Cache-Control` value of `max-age=0, must-revalidate` for `/episode.mp3` at the site root, because its bytes change when a new episode becomes the Default_Episode.
4. THE Site_Headers_File SHALL set a `Cache-Control` value with `max-age` of at least 3,600 seconds for `/episodes/*/episode.mp3`, and a `Cache-Control` of `max-age=0, must-revalidate` for `/episodes/*/index.html`, `/episodes/*/episode.json` and `/episodes/index.json`.
5. THE named constants for the cache durations in criteria 2 and 4 SHALL live in `src/config/` with a JSDoc comment stating seconds.
6. WHEN the Selected_Set changes and the Deploy_Command completes, THE Pages_Host SHALL serve the new page within 30 minutes of the Pipeline publishing, as required by `product.md`. The deploy cadence that meets this is Open Question 3.

### Requirement 10: Not-found handling

**User Story:** As a listener who follows a stale link, I want a clear not-found page, so that I am not shown the wrong episode.

#### Acceptance Criteria

1. THE Site_Builder SHALL write the Not_Found_Page as a static page with the site brand and a link to the site root.
2. THE Not_Found_Page SHALL state in text that the requested briefing was not found, so that the information is available to audio-only users and screen readers.
3. THE Site_Redirects_File SHALL NOT contain a catch-all rule that rewrites unknown paths to `/index.html`.
4. THE Site_Builder SHALL write no `/healthz` file, because the Pages_Host provides the availability signal.

### Requirement 11: No request-time work

**User Story:** As a maintainer, I want the production site to do no computation per request, so that the existing spend and latency rules still hold.

#### Acceptance Criteria

1. THE Static_Site SHALL contain no `functions/` directory and no `_worker.js` file.
2. THE Static_Site SHALL cause no LLM call and no TTS call when a client requests any of its files.
3. THE Site_Builder, THE Static_Site and THE Deploy_Command SHALL NOT start the Pipeline or the Backfill_Script.
4. IF the Site_Builder is run inside a Cloudflare build environment, THEN THE Site_Builder SHALL require no `piper`, no `ffmpeg` and no credential for TTS or LLM.
5. THE Site_Builder SHALL NOT call `src/web/server.ts` or any other Web_Service route.

### Requirement 12: Deploy contract

**User Story:** As a maintainer, I want the deploy step to be small, repeatable and safe to run on a schedule, so that a new episode reaches the site without manual work and without wasted deploys.

#### Acceptance Criteria

1. THE repository SHALL document, in `README.md`, the Pages project name setting, the Site_Dir value to upload, and the environment variables the Deploy_Command needs, by name only.
2. WHERE a credential is needed to deploy, THE Deploy_Command SHALL read it from an environment variable and SHALL NOT read it from a file in the repository.
3. THE Site_Builder SHALL print a content digest of the Static_Site, computed over the relative paths and bytes of all files in path order, so that a caller can skip a deploy when the digest equals the digest of the last deploy.
4. WHEN the Site_Builder runs twice on unchanged inputs, THE Site_Builder SHALL print the same digest both times.
5. THE Deploy_Command SHALL be runnable after `npm run build-static` with the Site_Dir as its only content argument.
6. IF the deploy form chosen in Open Question 2 adds an npm dependency, THEN THE implementation SHALL add a line to `tech.md` stating why the existing stack cannot do the same work, before adding the dependency to `package.json`.

### Requirement 13: Data flow from the Pipeline to the Pages_Host

**User Story:** As a maintainer, I want one defined route from a finished build to the hosted site, so that the published episode and the hosted episode cannot differ unnoticed.

#### Acceptance Criteria

1. THE repository SHALL document, in `README.md`, the ordered steps: run the Pipeline, run `npm run build-static`, run the Deploy_Command.
2. WHEN the Pipeline outcome is `unchanged` or `no-briefing`, THE documented flow SHALL make no deploy, using the digest from Requirement 12.
3. WHERE the Static_Site is built by a git-connected Cloudflare build, THE Site_Builder SHALL use only files committed to the repository, and THE Default_Episode SHALL follow the `episode-archive` rule for a missing Latest_Pair.
4. THE README SHALL state that the Pipeline host needs the Data_Dir contents to reach the Site_Builder host, and SHALL name which of the two forms in Open Question 2 applies.
5. WHERE the Pipeline runs on one host and the Site_Builder on another, THE documented flow SHALL copy the Data_Dir files before the Site_Builder starts.

### Requirement 14: Preserved constraints

**User Story:** As the project owner, I want the static deploy to keep every existing rule, so that moving the host does not weaken the product.

#### Acceptance Criteria

1. THE Site_Builder SHALL read campus name, brand text, navigation text and every other campus-specific value from `src/config/`.
2. THE Site_Builder SHALL read the Pages_Limits, the default Site_Dir and the cache durations from named exports in `src/config/` with a JSDoc comment stating the unit.
3. THE implementation SHALL add no runtime dependency to `package.json` without a line in `tech.md`.
4. THE implementation SHALL use named exports only, no `any`, and `Result<T, E>` from `src/types.ts` at module boundaries.
5. THE tests for the Site_Builder SHALL make no network call and SHALL pass with `test/helpers/no-network.ts` active.
6. THE tests for the Site_Builder SHALL use a temporary Data_Dir and a temporary Site_Dir, and SHALL NOT read or write the repository `data/` or `dist/` directories.
7. THE Site_Builder SHALL leave the Web_Service, `npm start` and the existing route table working for local preview.
8. WHEN the Player_Script or the Page_Renderer changes for Requirements 4 and 5, THE implementation SHALL update the existing tests that assert the old `/?episode=` URLs, and SHALL list each updated test file in `tasks.md`.

### Requirement 15: Verification

**User Story:** As a maintainer, I want automated checks for the build and a short manual check for the host, so that I trust both before the demo.

#### Acceptance Criteria

1. THE test suite SHALL include a property test showing that, for all generated sets of Listed_Episodes, every file path in the Static_Site is derived from an `id` that matches `YYYY-MM-DD`.
2. THE test suite SHALL include a property test showing that, for all generated Archive_Index contents with mixed statuses, the Static_Site contains no file for a `pending-review` or `rejected` entry.
3. THE test suite SHALL include a test that a file larger than 26,214,400 bytes makes the build fail and leaves the previous Site_Dir unchanged.
4. THE test suite SHALL include a test that two builds from unchanged inputs give the same digest.
5. THE test suite SHALL include a test that the Site_Headers_File and the Site_Redirects_File stay within the rule limits of Requirement 6.
6. THE test suite SHALL include a test that every internal link and every `src` in each built HTML page resolves to a file in the Static_Site, for an empty Base_Path and for one sample sub-path.
7. THE `README.md` SHALL include a manual smoke test with these checks, to run against the deployed URL: the page loads; one `Range: bytes=0-99` request to `/episode.mp3` returns 206; an unknown episode path returns 404; the audio plays and seeks on a phone browser.
8. THE `README.md` SHALL include the listen check from `product.md` as a step before the first deploy of a Seed-voiced episode.

### Requirement 16: Steering and spec amendments

**User Story:** As a maintainer, I want every steering and spec statement that this feature changes to be listed, so that the documents stay consistent.

#### Acceptance Criteria

1. THE implementation SHALL propose, and not apply without the owner's approval, these `tech.md` changes: production serves the Static_Site from the Pages_Host; the Web_Service remains for local preview; the `Decided` line "served by the same service as the player and the episode JSON" changes to cover the static host.
2. THE implementation SHALL propose, and not apply without the owner's approval, a `structure.md` line for the Site_Builder location and for the `dist/` directory.
3. THE implementation SHALL add `dist/` to `.gitignore`.
4. THE implementation SHALL list each amended criterion of `episode-archive` and `campus-signal-frontend` that mentions `/?episode=<id>` or `/episode.json?episode=`, with the new text.
5. THE implementation SHALL record that the `episode-archive` statement "The phone webhook stays out of scope" remains true for this spec, with the phone decision held in Open Question 1.

## Open Questions

These items depend on a decision that the steering files reserve for the project owner. If a task depends on one of them, stop and ask. None is decided by this spec.

1. **Phone_Line webhook on a static host.** Twilio needs a responder for an incoming call. `src/` contains no telephony code yet, so nothing exists to migrate. The options are: (a) a Pages Function that returns TwiML (adds request-time code to the Pages_Host and conflicts with Requirement 11 unless that requirement is relaxed for this one path); (b) a separate small host for the webhook (a second deployable, against `tech.md` "One deployable service"); (c) a Twilio-hosted static TwiML response that holds the fixed `<Play>` URL, so no host of ours answers the call; (d) drop the Phone_Line from the static deploy for now. Whichever is chosen, the Static_Site already serves the Stable_Audio_Url. Also decide who owns the Twilio number (listed under "ASK, DON'T DECIDE" in `AGENTS.md`).
2. **Deploy mechanism.** (a) Direct upload with `wrangler pages deploy <Site_Dir>`, run from the Pipeline host after each changed build (needs `wrangler` as a dev dependency or an `npx` call, and `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment); or (b) a git-connected Cloudflare build that runs `npm run build-static` from committed files (the Latest_Pair is git-ignored, so only committed archive copies are visible, and the Pipeline's new episodes need a commit and push before each deploy). Git-connected builds are limited in number per month on the free plan, which a 20-minute cadence would exceed; Requirement 12 skips deploys when nothing changed, which reduces this.
3. **Deploy cadence.** The `product.md` worst case is 30 minutes from story change to audible. Confirm whether the deploy runs on every changed Pipeline build, or on a slower schedule that relaxes that target for the web page.
4. **Public host name.** Which Pages project name and which custom domain, if any, are the working app URL for the submission. This sets the Stable_Audio_Url and whether `BASE_PATH` stays empty.
5. **Web fallback.** `AGENTS.md` lists "web fallback" under "ASK, DON'T DECIDE". Confirm whether the Static_Site is that fallback for the Phone_Line, or a separate surface.
6. **Old `/?episode=<id>` links.** Static hosts cannot route by query string, so links already shared in that form open the default page. Decide whether to accept this, or to add a small client-side redirect in the Player_Script from `?episode=<id>` to the Episode_Path.
7. **Local preview.** Confirm whether `npm start` stays as the local preview server, or the Web_Service is retired once the static deploy is live. This spec keeps it (Requirement 14, criterion 7).
