# Requirements Document

## Introduction

The web page currently shows one episode and a reduced version of the `campus-signal/index.html` design. This feature makes the page match that design (the Design_Source) and fills its "Transmission Log" with five real, generated episodes. It is the `episode-archive` spec that `campus-signal-frontend` decision D3 deferred.

The feature has four parts:

1. **Archive.** The publish layer keeps a dated copy of every published episode under `data/episodes/<generatedFor>/` and an index of those copies. The latest pair stays at `data/episode.json` and `data/episode.mp3`.
2. **Backfill.** A new batch script builds past episodes from the older items that the feeds still return, one episode per campus date, with the production engines (Seed Audio TTS through OpenRouter, LLM through the HTTP adapter). Piper is never used for archive episodes.
3. **One page, one player.** The web page lists the archived episodes. Selecting an entry loads that episode's audio and transcript into the single shared player. The page works without JavaScript through plain links, keeps the fixed route table, and never builds a file path from the request URL.
4. **Design parity with true content.** The page reproduces the Design_Source sections and look. Every prototype statement that is not true of this project is rewritten as a true statement from `src/config/`. The two Broadcast Team members stay fictional characters. "Join the Signal" keeps its look but is not functional.

The owner has answered the five product questions (frequency label, testimonial, bottom player, navigation links, archive files in version control). Each answer is recorded as a decision line under "Open questions", and Requirement 21 states the resulting behavior. No product question is open.

This spec amends the `campus-signal-frontend`, `web-player` and `briefing-pipeline` specs. Requirements 18, 19 and 20 list the amended criteria one by one. Requirement 20 also lists proposed steering changes; this spec does not edit the steering files.

The phone webhook stays out of scope.

## Glossary

- **Web_Service**: The Node 22 ESM `node:http` process defined in the `web-player` spec.
- **Frontend**: The page, stylesheet and Player_Script served by the Web_Service, as defined in `campus-signal-frontend`.
- **Design_Source**: The file `campus-signal/index.html`, the reference design. The Design_Source stays in the repository as the visual reference (see Requirement 11).
- **Page_Renderer**: The pure function `renderPage` that turns the page input and Page_Text into an HTML string.
- **Player_Script**: The single script `src/web/assets/player.js` that adds playback controls and animation.
- **Base_Page**: The page as served and rendered with the Player_Script disabled, failed or blocked.
- **Pipeline**: The batch job `scripts/build-briefing.ts` and the modules it runs, as defined in `briefing-pipeline`.
- **Publisher**: The publish-layer code that writes episode files. The Publisher is the only writer of episode files and archive files.
- **Data_Dir**: The directory set by `BRIEFING_DATA_DIR` (default `./data`).
- **Latest_Pair**: The files `episode.json` and `episode.mp3` in the Data_Dir.
- **Archive_Dir**: The directory `episodes/` inside the Data_Dir.
- **Episode_Id**: The string `YYYY-MM-DD` equal to the `generatedFor` field of an archived episode. The Episode_Id is also the name of that episode's directory in the Archive_Dir. One campus date has at most one archived episode.
- **Archive_Index**: The file `index.json` in the Archive_Dir, listing Archive_Entries.
- **Archive_Entry**: One record in the Archive_Index with these fields: `id` (the Episode_Id), `storyCount`, `durationSeconds`, `origin` (`build` or `backfill`), `status` (`approved`, `pending-review` or `rejected`) and, only for `rejected`, `reason`.
- **Archive_Index_Parser** and **Archive_Index_Serializer**: The pure functions `parseArchiveIndex` and `serializeArchiveIndex` for the Archive_Index (Requirement 2).
- **Archive_Copy**: The pair `episode.json` and `episode.mp3` inside `<Archive_Dir>/<Episode_Id>/`.
- **Listed_Episode**: An Archive_Entry with status `approved` whose Archive_Copy loads successfully. The Transmission_Log lists at most `ARCHIVE_LIST_SIZE` Listed_Episodes, newest first.
- **Default_Episode**: The Latest_Pair when it is a Published_Episode. Otherwise the newest Listed_Episode. Otherwise none.
- **Selected_Episode**: The episode the page currently shows in the Shared_Player and Transcript: the Listed_Episode named by a valid `episode` query value, or else the Default_Episode.
- **Published_Episode**: As defined in `web-player`: a parseable Episode_JSON plus a non-empty Episode_MP3.
- **Transmission_Log**: The page section "Transmission Log" that lists the Listed_Episodes as links.
- **Shared_Player**: The one `<audio>` element and its controls on the page.
- **Transcript**: The text of each story's `title` and `script` of the Selected_Episode, in order.
- **Backfill_Script**: The new batch script `scripts/backfill-archive.ts`, started by the npm script `backfill-archive`. It is not part of the cron schedule.
- **Candidate_Date**: A campus date, in `CAMPUS_TIMEZONE`, on which the Backfill_Script may build one archive episode (defined in Requirement 5).
- **Backfill_Plan**: The ordered list of Candidate_Dates, each with its Backfill_Stories, that the Backfill_Script computes before any LLM or TTS call.
- **Backfill_Stories**: For one Candidate_Date, the up to `STORY_COUNT_CAP` newest feed items whose campus date equals that Candidate_Date.
- **Archive_Target**: The named constant `ARCHIVE_LIST_SIZE` (5): the number of episodes the Transmission_Log shows and the Backfill_Script aims for.
- **Fictional_Team**: The two invented Broadcast Team characters, defined in `src/config/`.
- **Join_Panel**: The "Join the Signal" panel of the Design_Source, restored as a non-functional panel (Requirement 14).
- **Footer_Disclaimer**: The footer text stating that the broadcasting outfit, the Bunker B-12 setting and the Fictional_Team are fictional.
- **Page_Text**: Text fields passed to the Page_Renderer, all taken from `src/config/`.
- **Seed_Listen_Check**: The manual listening check required by `product.md` ("Known risk"): the spoken words match the script and no direction is spoken.

## Requirements

### Requirement 1: Archive storage layout

**User Story:** As a maintainer, I want every published episode stored under a dated name with an index, so that past episodes can be listed and replayed without a database.

#### Acceptance Criteria

1. THE Publisher SHALL store each archived episode as an Archive_Copy at `<Data_Dir>/episodes/<Episode_Id>/episode.json` and `<Data_Dir>/episodes/<Episode_Id>/episode.mp3`.
2. THE Publisher SHALL keep the Archive_Index at `<Data_Dir>/episodes/index.json`.
3. THE Publisher SHALL keep the Latest_Pair at `<Data_Dir>/episode.json` and `<Data_Dir>/episode.mp3`, with the format and meaning defined in `briefing-pipeline`.
4. THE Archive_Index SHALL hold at most one Archive_Entry per Episode_Id.
5. THE Archive_Index SHALL list Archive_Entries newest first by `id`.
6. THE Archive_Entry `durationSeconds` SHALL be the duration that `measureMp3DurationSeconds` returned for the Archive_Copy MP3, rounded to whole seconds.
7. THE Archive_Entry `storyCount` SHALL equal the number of stories in the Archive_Copy `episode.json`.
8. WHEN the Publisher writes an Archive_Copy or the Archive_Index, THE Publisher SHALL write each file to a temporary name and rename the file, so that a reader never sees a partial file.
9. WHEN the Publisher writes an Archive_Copy, THE Publisher SHALL write the MP3, then the Episode_JSON, then the Archive_Index entry, so that the Archive_Index never references a missing file.
10. THE Archive_Entry `id` SHALL match the pattern `YYYY-MM-DD` and SHALL be a real calendar date.

### Requirement 2: Archive index parsing and serialization

**User Story:** As a developer, I want the Archive_Index to be parsed and printed by one pair of pure functions, so that the web layer and the Publisher agree on the format.

#### Acceptance Criteria

1. THE Archive_Index_Parser SHALL be a pure function from a JSON string to either an Archive_Index value or a typed error naming the invalid field.
2. THE Archive_Index_Serializer SHALL be a pure function from an Archive_Index value to a JSON string with a fixed key order.
3. IF an Archive_Entry has a `status` other than `approved`, `pending-review` or `rejected`, THEN THE Archive_Index_Parser SHALL return a typed error naming the field.
4. IF an Archive_Entry has an `id` that does not match `YYYY-MM-DD` or is not a real calendar date, THEN THE Archive_Index_Parser SHALL return a typed error naming the field.
5. IF the Archive_Index holds two Archive_Entries with the same `id`, THEN THE Archive_Index_Parser SHALL return a typed error naming the duplicate `id`.
6. IF the Archive_Index_Parser receives invalid JSON, THEN THE Archive_Index_Parser SHALL return a typed error and SHALL leave the file on disk unchanged.
7. FOR ALL valid Archive_Index values, serializing then parsing then serializing SHALL produce an equivalent value (round-trip property).
8. THE Archive_Index_Parser and the Archive_Index_Serializer SHALL live in a read-side publish module that imports no write function, so that the Web_Service can import the module under Requirement 17.

### Requirement 3: The Pipeline archives each build

**User Story:** As a maintainer, I want the normal cron build to add its episode to the archive, so that the archive grows without extra work.

#### Acceptance Criteria

1. WHEN the Pipeline publishes a new episode, THE Publisher SHALL write the Archive_Copy and its Archive_Entry (`status` `approved`, `origin` `build`) before the Publisher writes the Latest_Pair.
2. IF the Publisher fails to write the Archive_Copy or the Archive_Index, THEN THE Pipeline SHALL publish nothing, SHALL leave the Latest_Pair unchanged and SHALL log the failure with the stage `publish`.
3. WHEN the Pipeline publishes an episode whose `generatedFor` equals the `id` of an existing Archive_Entry with `origin` `build`, THE Publisher SHALL replace that Archive_Copy and that Archive_Entry.
4. IF the Pipeline publishes an episode whose `generatedFor` equals the `id` of an existing Archive_Entry with `origin` `backfill`, THEN THE Publisher SHALL leave that Archive_Entry unchanged and SHALL fail the build at stage `publish` with the reason code `archive-id-conflict`.
5. WHEN the Selected_Set is unchanged or the Pipeline publishes nothing, THE Pipeline SHALL make no TTS call and SHALL write no archive file.
6. THE Pipeline SHALL make one synthesis call per build, plus at most `HTTP_RETRY_COUNT` retries, and archiving SHALL add no TTS call and no LLM call.

### Requirement 4: Backfill preconditions and spend controls

**User Story:** As the owner paying for production TTS, I want the backfill to refuse to run with the wrong engines and to show its cost before it spends, so that no episode is generated by accident or with Piper.

#### Acceptance Criteria

1. WHEN the Backfill_Script starts, THE Backfill_Script SHALL read `TTS_ENGINE`, `LLM_MODE`, `OPENROUTER_API_KEY`, `LLM_API_KEY` and `BRIEFING_DATA_DIR` from the process environment only and SHALL NOT read the `.env` file.
2. IF `TTS_ENGINE` is not `seed`, THEN THE Backfill_Script SHALL exit with a non-zero code before any network call and SHALL write a message that names `TTS_ENGINE`.
3. IF `LLM_MODE` is not `http`, THEN THE Backfill_Script SHALL exit with a non-zero code before any network call and SHALL write a message that names `LLM_MODE`.
4. IF a required credential is missing, THEN THE Backfill_Script SHALL exit with a non-zero code before any LLM or TTS call and SHALL name the missing variable without printing any secret.
5. WHERE the flag `--dry-run` is given, THE Backfill_Script SHALL fetch the feeds, print the Backfill_Plan (each Candidate_Date, its story titles and guids), print the maximum number of TTS calls and the estimated cost range, make no LLM call and no TTS call, and write no file.
6. THE Backfill_Script SHALL compute the estimated cost range as the number of planned TTS calls times the Seed cost per episode, taken from the named constants `SEED_COST_PER_EPISODE_MIN_USD` (0.15) and `SEED_COST_PER_EPISODE_MAX_USD` (0.30) in `src/config/`, in US dollars.
7. UNLESS the flag `--confirm-spend` is given, THE Backfill_Script SHALL behave as if `--dry-run` were given.
8. THE Backfill_Script SHALL make at most `ARCHIVE_LIST_SIZE` TTS calls in one run, and WHERE the flag `--max-tts-calls <n>` is given with `n` smaller, THE Backfill_Script SHALL make at most `n` TTS calls.
9. THE Backfill_Script SHALL hold the same build lock file as the Pipeline for the whole run, so that the Backfill_Script and a cron build never run at the same time.
10. IF the lock is held by a running build, THEN THE Backfill_Script SHALL exit with code 0 after logging `skipped-locked`, and SHALL make no LLM call and no TTS call.
11. THE Backfill_Script SHALL write one structured JSON log line per stage with a `briefingId` on every line, using the existing logger, and SHALL log no API key.
12. THE Backfill_Script SHALL make every network call through the existing HTTP client or the Seed adapter, and SHALL make no TTS call in any other code path.

### Requirement 5: Grouping feed items into dated episodes

**User Story:** As the owner, I want the older feed items grouped into one episode per campus date, so that each past episode matches a real day of campus news.

#### Acceptance Criteria

1. THE Backfill_Script SHALL read every URL in `FEED_URLS`, merge the items and de-duplicate them by `guid`, with the same behavior as the Pipeline ingest stage, and SHALL skip a failed feed after logging it.
2. IF every feed fails, THEN THE Backfill_Script SHALL exit with a non-zero code and SHALL make no LLM call and no TTS call.
3. THE Backfill_Script SHALL assign each item to the campus date of its `pubDate` in `CAMPUS_TIMEZONE`, and SHALL ignore an item whose `pubDate` cannot be parsed or lies after the current instant.
4. THE Backfill_Script SHALL treat a campus date as a Candidate_Date only WHEN all of these hold: the date is earlier than the current campus date; the date is earlier than the `generatedFor` of the Latest_Pair when the Latest_Pair exists; the date is no more than `BACKFILL_MAX_AGE_DAYS` before the current campus date; the Archive_Index holds no Archive_Entry (in any status) for the date; and at least one item remains for the date after the exclusion in criterion 5.
5. THE Backfill_Script SHALL exclude from every Candidate_Date each item whose `guid` appears in the `selectedItemIds` of the Latest_Pair or of any Archive_Copy, so that no story appears in two episodes.
6. THE Backfill_Script SHALL form the Backfill_Stories of a Candidate_Date from the items of that date only, newest first by `pubDate`, with the lower `guid` first on equal `pubDate`, up to `STORY_COUNT_CAP` items, and SHALL NOT widen the window to other dates.
7. THE Backfill_Plan SHALL list Candidate_Dates newest first.
8. THE grouping function SHALL be pure: it SHALL take the items, the current instant, the timezone, the Latest_Pair date, the excluded guids and the dates already in the Archive_Index, and SHALL read no clock and no file.
9. WHEN the Backfill_Script has not yet archived the Latest_Pair and the Latest_Pair is a Published_Episode, THE Backfill_Script SHALL copy the Latest_Pair into the archive as an Archive_Entry (`status` `approved`, `origin` `build`) without any LLM or TTS call, and SHALL count that entry toward the Archive_Target.
10. THE Backfill_Script SHALL stop adding episodes WHEN the number of Archive_Entries with status `approved` or `pending-review` reaches the Archive_Target, WHEN the Backfill_Plan holds no further Candidate_Date, or WHEN `BACKFILL_MAX_DATES_TRIED` Candidate_Dates have been processed, whichever comes first.
11. THE Backfill_Script SHALL take `BACKFILL_MAX_AGE_DAYS` and `BACKFILL_MAX_DATES_TRIED` from `src/config/`, each with a comment stating its unit.

### Requirement 6: Quality gates and spend rules for each backfilled episode

**User Story:** As the owner, I want each backfilled episode to pass the same rules as a cron episode and never to be paid for twice, so that archive episodes are as trustworthy as today's.

#### Acceptance Criteria

1. WHEN the Backfill_Script processes a Candidate_Date, THE Backfill_Script SHALL apply, in this order, the same normalize, too-thin, summarize (pass 1, and pass 2 for one or two survivors), grounding, assemble, length-budget, synthesize and duration stages as the Pipeline, using the same stage functions.
2. THE Backfill_Script SHALL set the `generatedFor` of a backfilled episode to its Candidate_Date, and SHALL build the intro, the Datelines and the outro from that date.
3. IF a Backfill_Story is too thin, fails summarization or fails the grounding check, THEN THE Backfill_Script SHALL drop that story and log the guid and the reason, with the same reason codes as the Pipeline.
4. IF no story of a Candidate_Date survives, or the final script has fewer than `MIN_SCRIPT_WORDS` words, or the final script exceeds the Length_Budget for its story count, THEN THE Backfill_Script SHALL make no TTS call for that date, SHALL write no file for that date, and SHALL continue with the next Candidate_Date.
5. THE Backfill_Script SHALL make no LLM call and no TTS call for a Candidate_Date that has an Archive_Entry in any status.
6. WHEN the TTS adapter returns audio for a Candidate_Date and the measured duration is below `MIN_EPISODE_SECONDS` or cannot be measured, THE Backfill_Script SHALL write no Archive_Copy, SHALL record an Archive_Entry with status `rejected` and a `reason` code (`duration-below-minimum` or `duration-unmeasurable`), and SHALL continue with the next Candidate_Date.
7. IF the TTS adapter returns an error for a Candidate_Date, THEN THE Backfill_Script SHALL stop the run, SHALL write no Archive_Entry for that date, and SHALL exit with a non-zero code naming the error kind.
8. WHEN the TTS adapter returns valid audio for a Candidate_Date, THE Backfill_Script SHALL write the Archive_Copy and an Archive_Entry with `origin` `backfill` and status `pending-review`.
9. THE Backfill_Script SHALL make exactly one synthesis call per Candidate_Date, plus at most `HTTP_RETRY_COUNT` retries inside the adapter, and no other TTS call.
10. WHEN the Backfill_Script ends, THE Backfill_Script SHALL print, for each new `pending-review` entry, the Episode_Id, the path of the MP3, the path of the `episode.json` and the Seed_Listen_Check instruction, and SHALL log the number of TTS calls made.
11. WHEN the Backfill_Script is run again after a complete run, THE Backfill_Script SHALL make no LLM call and no TTS call (idempotence).
12. THE Backfill_Script SHALL exit with code 0 when it ends normally, including when it adds fewer than the Archive_Target episodes, and SHALL exit with a non-zero code only for the failures named in this requirement and in Requirements 4 and 5.

### Requirement 7: Fewer than five qualifying dates

**User Story:** As the owner, I want the page to stay honest when the feeds hold fewer than five usable dates, so that the archive is never padded with fake or low-quality episodes.

#### Acceptance Criteria

1. IF the Backfill_Plan holds fewer Candidate_Dates than the number of episodes still needed to reach the Archive_Target, THEN THE Backfill_Script SHALL process all of them and SHALL log `archive-short` with the Archive_Target, the number of Archive_Entries and the number of Candidate_Dates processed.
2. IF the Archive_Index ends with fewer `approved` entries than the Archive_Target, THEN THE Transmission_Log SHALL list only the `approved` Listed_Episodes and SHALL show no placeholder entry, no fixture episode, no Piper episode and no repeated episode.
3. THE Transmission_Log note text SHALL state the number of listed episodes from the count of Listed_Episodes, and SHALL contain no fixed number word taken from the Design_Source ("Five most recent broadcasts").
4. WHERE the Transmission_Log lists no episode, THE Page_Renderer SHALL omit the Transmission_Log section and its heading.
5. WHEN the Backfill_Script ends with fewer `pending-review` plus `approved` entries than the Archive_Target, THE Backfill_Script SHALL print a message stating the shortfall, so that the owner can decide whether to widen `BACKFILL_MAX_AGE_DAYS`.

### Requirement 8: Seed listen check and approval

**User Story:** As the owner, I want no backfilled episode listed until I have listened to it, so that a paraphrased script or a spoken direction never reaches the public page.

#### Acceptance Criteria

1. THE Web_Service SHALL list no Archive_Entry with status `pending-review` or `rejected`, and SHALL serve no Archive_Copy of such an entry.
2. WHERE the flag `--approve <Episode_Id>` is given, THE Backfill_Script SHALL change the status of that Archive_Entry from `pending-review` to `approved`, SHALL make no LLM call and no TTS call, and SHALL exit with code 0.
3. WHERE the flag `--reject <Episode_Id>` is given, THE Backfill_Script SHALL delete that Archive_Copy, SHALL set the status of the Archive_Entry to `rejected` with `reason` `listen-check-failed`, SHALL make no LLM call and no TTS call, and SHALL exit with code 0.
4. IF `--approve` or `--reject` names an Episode_Id that has no Archive_Entry with status `pending-review`, THEN THE Backfill_Script SHALL change nothing and SHALL exit with a non-zero code.
5. THE Backfill_Script SHALL treat an Archive_Entry with status `rejected` as already processed (Requirement 5.4), so that a rejected date is never paid for again.
6. THE README SHALL describe the backfill steps in order: dry run, confirmed run, listen to each MP3, approve or reject each date.
7. THE Archive_Entry written by the Pipeline (`origin` `build`) SHALL have status `approved`, because the Pipeline already serves its Latest_Pair without an approval step; the manual Seed_Listen_Check after each build stays as `product.md` states.

### Requirement 9: Select an episode by id, read-only

**User Story:** As a student, I want each past episode to have its own address on the same page, so that I can open or share one without JavaScript.

#### Acceptance Criteria

1. THE Web_Service SHALL keep the route table of `campus-signal-frontend` unchanged: `/`, `/episode.json`, `/episode.mp3`, `/healthz`, `/signal.css` and `/player.js`.
2. WHEN a `GET` or `HEAD` request for `/`, `/episode.json` or `/episode.mp3` carries exactly one `episode` query parameter whose value equals the `id` of a Listed_Episode, THE Web_Service SHALL answer for that Listed_Episode.
3. WHEN a request for `/`, `/episode.json` or `/episode.mp3` carries no `episode` query parameter, THE Web_Service SHALL answer for the Default_Episode.
4. IF a request for `/`, `/episode.json` or `/episode.mp3` carries an `episode` parameter that is repeated, empty, not an exact `id` of a Listed_Episode, or the id of an entry whose status is not `approved`, THEN THE Web_Service SHALL respond with status 404 and a JSON body whose `error` field is `episode-not-found`.
5. THE Web_Service SHALL compare the `episode` value to the `id` values read from the Archive_Index by string equality only, and SHALL build the Archive_Copy path only from the matched `id` value read from the Archive_Index, never from the request.
6. THE Web_Service SHALL apply to an Archive_Copy MP3 the same range handling, `Content-Length`, `Accept-Ranges`, strong `ETag`, conditional `304` and `HEAD` behavior as `web-player` requirement 5 defines for `episode.mp3`.
7. THE Web_Service SHALL apply to an Archive_Copy `episode.json` the same content type, `Cache-Control`, strong `ETag` and `304` behavior as `web-player` requirement 4 defines.
8. WHEN the Web_Service builds the response for `GET /`, THE Web_Service SHALL read the Archive_Index and the `episode.json` of each Listed_Episode within the same request.
9. IF the Archive_Index is missing or fails the Archive_Index_Parser, THEN THE Web_Service SHALL list no episode, SHALL serve the Default_Episode when it is the Latest_Pair, and SHALL log one line with the error kind and field name.
10. IF the Archive_Copy of an `approved` entry is missing, fails `parseEpisode` or has an empty MP3, THEN THE Web_Service SHALL treat the entry as not listed, SHALL log the Episode_Id and the error kind, and SHALL keep serving other episodes.
11. THE Web_Service SHALL leave the Request_Log_Line `route` values as the fixed route names, SHALL add an `episodeId` field only when the id matched a Listed_Episode, and SHALL log no other part of the query string.
12. THE Web_Service SHALL create, modify, rename and delete no file in the Data_Dir.
13. THE Web_Service SHALL make no TTS call, no LLM call and no outbound network call while handling any request.

### Requirement 10: The Transmission Log

**User Story:** As a student, I want a list of recent episodes with their dates and stories, so that I can pick one to hear.

#### Acceptance Criteria

1. WHERE at least one Listed_Episode exists, THE Page_Renderer SHALL render the Transmission_Log as an `<h2>` section inside `<main>` with a list of at most `ARCHIVE_LIST_SIZE` entries, newest first.
2. THE Page_Renderer SHALL render each entry as a native link (`<a href>`) whose `href` is `/?episode=<id>` with the Episode_Id, and SHALL render no `<button>`, no `data-src` attribute and no `.wav` reference for an entry.
3. THE Page_Renderer SHALL show in each entry the episode date taken from `generatedFor`, the story titles of that episode in order, the story count and the duration from the Archive_Entry `durationSeconds` formatted as minutes and seconds.
4. THE Page_Renderer SHALL show in each entry no title, category, episode number, frequency or "New" flag that is not derived from the Episode_JSON or the Archive_Entry.
5. THE Page_Renderer SHALL set `aria-current="true"` on the entry of the Selected_Episode and `aria-current="false"` or no attribute on the others.
6. WHERE the Selected_Episode is the Latest_Pair and a Listed_Episode has the same Episode_Id, THE Page_Renderer SHALL mark that entry as the Selected_Episode.
7. THE Page_Renderer SHALL escape every Episode_JSON value and every Archive_Entry value for HTML text and attribute context.
8. THE Page_Renderer SHALL show the bezel in each entry with text derived only from the day of the month of `generatedFor`.
9. THE Page_Renderer SHALL render the ticker, the Episode_Facts and the Transcript from the Selected_Episode.
10. THE Page_Renderer SHALL keep the Transmission_Log text complete without the Decorative_Layer: each entry SHALL carry all of its information as text.

### Requirement 11: One shared player and progressive enhancement

**User Story:** As a student, I want selecting an episode to load it into the one player on the page, so that I never leave the page and never see two players.

#### Acceptance Criteria

1. THE Page_Renderer SHALL contain exactly one `<audio>` element, and its `src` SHALL be `/episode.mp3` for the Default_Episode and `/episode.mp3?episode=<id>` for a Listed_Episode selected by id.
2. WHEN the Player_Script is not running, THE Base_Page SHALL let the user select an episode by following its link, which loads a full page for that Selected_Episode with its own audio source and Transcript.
3. WHEN the user activates an entry link without a modifier key and the Player_Script is running, THE Player_Script SHALL cancel the navigation and load the audio source, the Transcript, the Episode_Facts and the ticker of that episode into the existing page elements.
4. WHEN the Player_Script loads an episode, THE Player_Script SHALL set the audio source to `/episode.mp3?episode=<id>`, update `aria-current` on the entries, update the browser address to `/?episode=<id>` and keep the address in step with the Selected_Episode on back and forward navigation.
5. WHEN the user activates an entry link and the Player_Script has loaded the episode, THE Player_Script SHALL start playback, because the activation is a user action.
6. IF the Player_Script cannot load the selected episode, THEN THE Player_Script SHALL follow the entry link by normal navigation, so that the result equals the Base_Page behavior.
7. WHEN the Player_Script loads an episode, THE Player_Script SHALL announce "Loaded episode" and the date through a polite live region and SHALL keep keyboard focus on the activated link.
8. THE Player_Script SHALL write Episode_JSON values into the page only through `textContent`, and SHALL contain no `innerHTML` assignment of such a value.
9. THE Player_Script SHALL make no network request except the load of the audio element source and, if the design needs episode text, a same-origin `GET` of `/episode.json?episode=<id>` for an id taken from a link on the page.
10. THE Player_Script SHALL start no audio without a user action, and SHALL keep one `<audio>` element and no second player.
11. WHEN the user activates the hero play control, THE Player_Script SHALL play or pause the Shared_Player on the Default_Episode.
12. THE Page_Renderer SHALL render the hero play control only through the Player_Script, so that the Base_Page contains no control that does nothing.

### Requirement 12: Design parity with the Design_Source

**User Story:** As the owner, I want the page to look exactly like the artifact design, so that the demo shows the finished look.

#### Acceptance Criteria

1. THE Frontend stylesheet SHALL define the same `:root` custom properties, with the same names and values, as the Design_Source.
2. THE Frontend SHALL reproduce the Design_Source sections in this order: top bar, hero (windshield, dashboard with instrument cluster, tuner, copy and call-to-action), ticker, "01 Transmission Log" with its side column, "02 Why Listen?", "03 Broadcast Team", "04 Bunker B-12", footer, subject to the decisions in Requirement 21 (no testimonial screen; a fixed bottom player bar; in-page navigation links).
3. THE Frontend stylesheet SHALL reproduce the Design_Source layout rules at the breakpoints 900 CSS pixels and 640 CSS pixels and the `prefers-reduced-motion` rules.
4. THE Frontend SHALL reproduce the Design_Source decorative SVG artwork (scene, instrument cluster, gauges, hatch, fan) inside `aria-hidden` containers.
5. THE Frontend SHALL differ from the Design_Source only in these respects: text replaced under Requirements 13, 14 and 15; the Transmission_Log entries built from Listed_Episodes under Requirement 10; the Transcript region and the facts line added under `campus-signal-frontend`; the removal of the sign-up form; the removal of the testimonial screen (Requirement 21.7); the fictional marker beside the frequency label (Requirement 21.2); and the navigation link labels (Requirement 21.10).
6. THE test suite SHALL compare the `:root` custom properties of the stylesheet and of the Design_Source and SHALL fail on any difference.
7. THE test suite SHALL check that the stylesheet contains the Design_Source `@media` breakpoints (`max-width:900px`, `max-width:640px`, `prefers-reduced-motion:reduce`).
8. THE task list of this spec SHALL include a manual side-by-side comparison of the page and the Design_Source at viewport widths 1440, 900 and 390 CSS pixels, recorded in the README or the spec folder, with each remaining difference listed against criterion 5.

### Requirement 13: True content in the prototype sections

**User Story:** As a reader, I want every statement on the page to be true of this project, so that the design adds personality without inventing facts.

#### Acceptance Criteria

1. THE Page_Renderer SHALL receive all text of the sections "Why Listen?", "Bunker B-12", the hero copy, the hero tags, the side-column notes and the footer through Page_Text from `src/config/`, and SHALL contain none of that text as a literal.
2. THE "Why Listen?" section SHALL show three cards whose text states reasons from `product.md`: audio alone is enough and no screen is needed; each briefing is 60 to 120 seconds; every sentence is traceable to source text and a story that cannot be grounded is dropped.
3. THE "Bunker B-12" section SHALL replace the Design_Source specification rows with rows that state facts of this project: the number of campus feeds (formatted from `FEED_URLS.length`), the target length (formatted from `MIN_EPISODE_SECONDS` and the product ceiling constant `EPISODE_LENGTH_CEILING_SECONDS`, 120 seconds), the maximum number of stories (formatted from `STORY_COUNT_CAP`) and the voice (synthetic speech, with the engine name taken from config).
4. THE "Bunker B-12" lead paragraph SHALL describe how a briefing is made: feeds are read, stories are summarized and checked against the source text, one MP3 is synthesized and published.
5. THE Page_Renderer SHALL output no number in the specification rows that is not formatted from a named constant in `src/config/`.
6. THE hero tags SHALL state only facts about this project (for example "No ads" and "No sign-up needed"), and SHALL NOT state a publishing schedule such as "New every Tuesday".
7. THE page text SHALL contain no claim about editors, fact-checking by people, listener counts, ratings, awards, locations, power sources, signal range, "free forever", or a "student production".
8. THE page text SHALL name no news outlet, and WHERE the text refers to the source of the news, THE text SHALL use the phrase "from around City College" built from `CAMPUS_SHORT_NAME`.
9. THE Footer_Disclaimer SHALL state that the broadcasting outfit, the Bunker B-12 setting and the Fictional_Team are fictional, and SHALL state that the news itself is summarized from real campus feeds.
10. THE footer copyright line SHALL contain no year or organization that is not true of this project, and SHALL state that the project is open source.
11. THE Frontend SHALL contain no text of the Design_Source that Requirement 13, 14 or 15 does not retain.
12. THE test suite SHALL fail IF the rendered page contains any of the Design_Source sentences that this requirement replaces (a list of the replaced sentences kept in the test).

### Requirement 14: The Fictional_Team

**User Story:** As the owner, I want the two fictional hosts to stay on the page for the Bunker B-12 character, without anyone mistaking them for real people or hearing them in the audio.

#### Acceptance Criteria

1. THE Frontend SHALL render the section "03 Broadcast Team" with the Fictional_Team members, each with a name, a role and a short biography written in the Bunker B-12 tone.
2. THE names, roles and biographies of the Fictional_Team SHALL live in `src/config/`, in one named constant with a comment, and in no other file.
3. THE Fictional_Team biographies SHALL name no news outlet, SHALL state no fact about a real person, and SHALL make no claim about this project's real operation.
4. THE Page_Renderer SHALL show a visible note in the Team section stating that the team members are fictional characters.
5. THE Footer_Disclaimer SHALL cover the Fictional_Team (Requirement 13.9).
6. THE Pipeline templates (intro, outro, Dateline), the announcer variants, the Seed style direction and every script SHALL contain no name from the Fictional_Team, so that no Fictional_Team member is spoken in the audio.
7. THE test suite SHALL scan the intro, outro, Dateline, announcer-variant and Seed style-direction templates for each Fictional_Team name and SHALL fail on any match.
8. THE Page_Renderer SHALL render the Team section from the config constant with no member count fixed in the renderer.
9. THE team member initials in the bezel SHALL be derived from the member name in config.

### Requirement 15: The Join_Panel is not functional

**User Story:** As a product owner, I want the "Join the Signal" panel to look like the design while collecting nothing, so that the page keeps its look and honors the no-accounts rule.

#### Acceptance Criteria

1. THE Page_Renderer SHALL render the Join_Panel with the Design_Source look: heading "Join the Signal", short text, a field-shaped box and a button-shaped box.
2. THE Page_Renderer SHALL render the field-shaped box and the button-shaped box as non-interactive decoration inside `aria-hidden="true"` containers, with no `<form>`, `<input>`, `<textarea>`, `<select>`, `<button>`, `mailto:` link or `tabindex` in the Join_Panel.
3. THE Join_Panel SHALL show visible text stating that sign-up is not active, with the wording "Not active yet: season 2" taken from `src/config/`.
4. THE Join_Panel SHALL contain no text that promises a transmission schedule, a newsletter, a form number or the handling of a mail address.
5. THE Player_Script SHALL contain no reference to the Join_Panel, no email validation and no event listener for a submit event.
6. THE Frontend SHALL make no network request, store no data and set no cookie or storage entry because of the Join_Panel.
7. THE test suite SHALL fail IF the rendered page contains `<form`, `<input`, `type="email"`, `mailto:` or `autocomplete`.

### Requirement 16: Dial, knob and channel lamps follow the list

**User Story:** As a student, I want the radio dial to move when I pick an episode, so that the page keeps its radio feel with the real archive.

#### Acceptance Criteria

1. THE Page_Renderer SHALL render one channel lamp in the instrument cluster and one tuner-ring dot for each Listed_Episode, with no fixed count of five in the renderer.
2. THE Player_Script SHALL compute the knob angle for the Selected_Episode with a pure function that places the Listed_Episodes at evenly spaced angles from -80 to 80 degrees in list order, places a single Listed_Episode at 0 degrees, and returns the rest angle when no episode is selected.
3. THE Player_Script SHALL light the channel lamp and the ring dot of the Selected_Episode and no other.
4. THE dial, knob and lamps SHALL show no per-episode frequency number, no episode number and no channel label that is not derived from the list; the only frequency on the page is the single fictional-marked label of Requirement 21.1 and 21.2.
5. WHILE Reduced_Motion is set, THE Player_Script SHALL move the knob and needle to their target positions without an animated transition.
6. WHERE the user clicks the knob with a pointer, THE Player_Script SHALL select the next Listed_Episode, and THE knob SHALL stay non-focusable and `aria-hidden`, because the Transmission_Log links already give keyboard and screen-reader access to every episode.
7. THE pure functions for knob angle and lamp mapping SHALL be exported from a module that does not touch the DOM.

### Requirement 17: Structure, accessibility, layering and weight

**User Story:** As a screen-reader user and as a maintainer, I want the new sections to follow the page's accessibility rules and the layer rules, so that the full design adds no barrier and breaks no boundary.

#### Acceptance Criteria

1. THE Page_Renderer SHALL render each content section ("Transmission Log", "Why Listen?", "Broadcast Team", "Bunker B-12") with an `<h2>` and each card or member with an `<h3>`, and SHALL render exactly one `<h1>` with no skipped heading level.
2. THE Page_Renderer SHALL place the Shared_Player (the bottom player bar of Requirement 21.8) before the Transcript in document order, so that keyboard order follows Requirement 21.12, and SHALL place the Transmission_Log and the Transcript inside the same `<main>` element.
3. THE Page_Renderer SHALL mark the Join_Panel decoration, the hatch and the fan artwork `aria-hidden="true"`, with no information carried only by them.
4. THE Frontend SHALL keep the contrast, focus-indicator, keyboard, 320-pixel reflow and reduced-motion rules of `campus-signal-frontend` requirements 6 and 8 for every new element.
5. THE Frontend SHALL give each Transmission_Log link a visible focus indicator and a touch target of at least 44 CSS pixels in height.
6. THE total size of the HTML page, the stylesheet and the Player_Script for a page with five Listed_Episodes and a five-story Transcript SHALL be at most 150 KB before compression.
7. THE Web_Service SHALL send the first byte of `GET /` within 200 ms on the reference demo host with five Listed_Episodes.
8. THE Web_Service SHALL import from the publish layer only read-side modules (`parseEpisode`, `parseArchiveIndex`, their types and the file name constants), and SHALL import no module from `src/ingest/`, `src/summarize/`, `src/tts/`, `src/select/`, `src/ground/`, `src/length/`, `src/pipeline/` and no publish write function.
9. THE new archive write code SHALL live in the publish layer, and THE pure grouping function SHALL live in a pure module without I/O.
10. THE Web_Service SHALL add no runtime dependency, and THE Backfill_Script SHALL add no runtime dependency.
11. THE new and changed modules SHALL use named exports only, no default exports and no `any`, and kebab-case file names.
12. THE tunable values `ARCHIVE_LIST_SIZE`, `BACKFILL_MAX_AGE_DAYS`, `BACKFILL_MAX_DATES_TRIED`, `SEED_COST_PER_EPISODE_MIN_USD`, `SEED_COST_PER_EPISODE_MAX_USD` and `EPISODE_LENGTH_CEILING_SECONDS` SHALL be named exports in `src/config/index.ts`, each with a comment stating its unit.

### Requirement 18: Amendments to campus-signal-frontend

**User Story:** As a maintainer, I want the frontend spec to match this spec, so that tests and requirements do not contradict each other.

#### Acceptance Criteria

1. WHEN this spec is accepted, THE `campus-signal-frontend` Introduction SHALL no longer state that a past-episodes list is out of scope, and decision D3 in its `design.md` SHALL be marked as superseded by this spec.
2. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 1.1 SHALL read that the page contains the Transmission_Log in addition to the Decorative_Layer, the Ticker, one player and the Transcript.
3. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 1.2 SHALL keep the rule of exactly one `<audio>` element and SHALL allow the `src` values defined in Requirement 11.1 of this spec.
4. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 1.3 SHALL keep the bans on `audio/` references, `.wav` files and `data-src`, and SHALL replace "no episode other than the published one" with "no episode other than the Listed_Episodes".
5. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 1.4 (single episode, no list) SHALL be replaced by Requirements 7 and 10 of this spec.
6. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 2.1 SHALL allow text from `src/config/` and from the Archive_Index in the sections defined by Requirements 10, 13, 14 and 15 of this spec.
7. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 2.2 (omitted sections) SHALL be replaced by Requirements 12, 13, 14 and 15 of this spec, with the monitor and testimonial screen dropped (Requirement 21.7).
8. WHEN this spec is accepted, THE `campus-signal-frontend` requirements 2.3 and 2.4 SHALL refer to the Selected_Episode instead of the Published_Episode.
9. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 2.5 SHALL allow the list duration taken from the Archive_Entry `durationSeconds` and SHALL keep the player duration taken from the audio metadata.
10. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 2.6 (no sign-up form, no email field, no `<form>`) SHALL keep the bans on `<form>`, input fields and any control that collects personal data, and SHALL allow the non-interactive Join_Panel of Requirement 15.
11. WHEN this spec is accepted, THE `campus-signal-frontend` requirements 3.1, 3.2 and 3.5 SHALL allow the fictional-marked frequency label of Requirement 21.1 and 21.2 and no other frequency number.
12. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 4.7 SHALL read that the Web_Service ignores the query string when routing and uses the `episode` query value only as a lookup key under Requirement 9 of this spec.
13. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 5.2 SHALL refer to the Transcript of the Selected_Episode.
14. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 6.2 SHALL read that heading levels below the `<h1>` SHALL not skip a level, with section headings at level 2 and card and member headings at level 3.
15. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 7.6 ("no fixed list of channels") SHALL be replaced by Requirement 16 of this spec.
16. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 7.9 SHALL read that the Player_Script makes no network request except the audio element load and the same-origin `GET` allowed by Requirement 11.9 of this spec, and still uses no `XMLHttpRequest`, `WebSocket` or `sendBeacon`.
17. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 7.10 SHALL read that selecting an episode is a user action that may start playback.
18. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 8.9 SHALL read that the 150 KB limit applies to a page with five Listed_Episodes (Requirement 17.6 of this spec).
19. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 9.2 SHALL read that the empty-state page omits the Transmission_Log when no Listed_Episode exists.
20. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 11.2 SHALL read that the Design_Source `campus-signal/index.html` stays in the repository as the visual reference, and that `serve.py`, the `audio/` folder and any `.wav` file remain outside the served Asset_Dir.
21. WHEN this spec is accepted, THE `campus-signal-frontend` requirement 11.5 SHALL allow the read-side archive modules named in Requirement 17.8 of this spec.
22. WHEN this spec is accepted, THE `campus-signal-frontend` requirements 13.1 and 13.4 SHALL count story headings inside the Transcript region only, and SHALL add route tests for the `episode` query value.
23. WHEN this spec is accepted, THE `campus-signal-frontend` open question 3 (episode list) and open question 6 (removed sections) SHALL be marked as superseded by this spec, and open questions 1, 2, 4 and 5 SHALL keep their decisions unless an open question in this spec says otherwise.
24. THE `campus-signal-frontend` requirement or criterion that places the player inline before the Transcript SHALL be replaced by Requirement 21.8 to 21.12 of this spec, and the criterion that forbids navigation links SHALL be replaced by Requirement 21.10.
25. THE `campus-signal-frontend` requirements 1.5, 1.6, 4.1 to 4.4, 4.6, 4.8, 4.9, 5.1, 5.3 to 5.7, 6.1, 6.4 to 6.13, 7.1 to 7.5, 7.7, 7.8, 7.11, 8.1 to 8.8, 9.1, 9.3 to 9.5, 11.1, 11.3, 11.4, 11.6 to 11.9, 13.2, 13.3 and 13.5 to 13.8 SHALL remain in force.

### Requirement 19: Amendments to web-player and briefing-pipeline

**User Story:** As a maintainer, I want the older web and pipeline specs to name the archive behavior, so that no requirement is silently overridden.

#### Acceptance Criteria

1. WHEN this spec is accepted, THE `web-player` requirement 1.2 SHALL allow the audio `src` values of Requirement 11.1 of this spec.
2. WHEN this spec is accepted, THE `web-player` requirements 2.5 and 2.6 SHALL refer to the Selected_Episode.
3. WHEN this spec is accepted, THE `web-player` requirement 3 (no published episode) SHALL use the Default_Episode: the empty-state page is served only WHEN no Default_Episode exists, and criteria 3.4 and 3.5 SHALL apply to the Latest_Pair.
4. WHEN this spec is accepted, THE `web-player` requirements 4 and 5 SHALL apply equally to an Archive_Copy selected by the `episode` query value (Requirement 9.6 and 9.7 of this spec).
5. WHEN this spec is accepted, THE `web-player` requirement 6.1 SHALL read that the Episode_Loader reads the Archive_Index and the Archive_Copies of the Listed_Episodes in the same request, and requirement 6.4 (read-only) SHALL remain in force.
6. WHEN this spec is accepted, THE `web-player` requirement 8.1 SHALL keep the fixed route set and SHALL state that `/`, `/episode.json` and `/episode.mp3` accept the `episode` query parameter, and requirement 8.5 SHALL allow the `episode` value as a lookup key only.
7. WHEN this spec is accepted, THE `web-player` requirement 10.2 SHALL allow the `episodeId` field in the Request_Log_Line (Requirement 9.11 of this spec).
8. WHEN this spec is accepted, THE `web-player` requirement 11.1 SHALL allow the read-side archive items named in Requirement 17.8 of this spec.
9. WHEN this spec is accepted, THE `web-player` requirement 12.6 SHALL count story headings inside the Transcript region only, and requirements 14.2, 14.4 and 14.6 SHALL extend to the archive routes and the new read-side modules.
10. WHEN this spec is accepted, THE `briefing-pipeline` requirement 10.4 SHALL read that the Publisher writes the Archive_Copy and its Archive_Index entry before the Latest_Pair, and each of the two groups MP3 first, then JSON.
11. WHEN this spec is accepted, THE `briefing-pipeline` requirement 10.5 SHALL read that the Publisher is the only component that writes episode files and archive files, and that the Backfill_Script writes them through the Publisher.
12. WHEN this spec is accepted, THE `briefing-pipeline` requirement 17 SHALL name the Backfill_Script as a second batch entry point that may spend TTS, under the rules of Requirements 4 and 6 of this spec, and SHALL keep the rule that no request handler spends.
13. THE `briefing-pipeline` requirements 9.8 to 9.10, 11.3 and 17.5 to 17.7 SHALL remain in force and SHALL apply to the Backfill_Script stages that this spec reuses.

### Requirement 20: Proposed steering changes (notes only)

**User Story:** As the owner, I want the steering changes this spec implies listed in one place, so that I can approve and apply them myself.

#### Acceptance Criteria

1. THE implementation of this spec SHALL NOT edit `.kiro/steering/product.md`, `.kiro/steering/tech.md`, `.kiro/steering/structure.md` or `AGENTS.md`.
2. THE proposal for `product.md` SHALL be: in "Delivery surfaces", state that the web page lists the five most recent archived episodes with one shared player; in "Core loop", state that the page keeps archived dated copies; in "Positioning", note that the Fictional_Team and the Bunker B-12 setting are fictional by design; in "Non-goals", keep call-in, sign-up and accounts excluded and note that the Join_Panel is inactive.
3. THE proposal for `tech.md` SHALL be: change "TTS spend happens only in the batch job `scripts/build-briefing.ts`" to name `scripts/backfill-archive.ts` as a second batch entry point that is not on cron; change "Episode and story metadata as JSON on local disk" to include `data/episodes/`; add that the `episode` query parameter is a lookup key and never a path.
4. THE proposal for `structure.md` SHALL be: add `src/publish` archive modules, `src/select` grouping module, `scripts/backfill-archive.ts` and `data/episodes/` to the layout; keep "layers import downward only".
5. THE proposal for `AGENTS.md` SHALL be: change "TTS spend only in scripts/build-briefing.ts" to name both scripts; add the `backfill-archive` command; keep "src/web/ reads publish only".
6. THE proposal SHALL list the decisions of Requirement 21 as inputs to `product.md` (the fictional frequency label, the dropped testimonial screen, the bottom player bar, the in-page navigation, the committed archive files).
7. THE README SHALL state the `backfill-archive` command, its flags, the cost estimate and the listen-check steps (Requirement 8.6), and SHALL state which archive files are committed (Requirement 21.13) and that later archive writes by the cron build are committed or copied by the operator.

### Requirement 21: Recorded owner decisions

**User Story:** As the owner, I want my five product decisions recorded as requirements, so that the design and the code follow them and no one reverses them silently.

#### Acceptance Criteria

1. THE Frontend SHALL show the frequency label "101.5 FM" in the top bar, the hero pill and the player bar label, with the label text taken from `BRAND_FREQUENCY_LABEL` in `src/config/` (value "101.5 FM").
2. THE Page_Renderer SHALL render every occurrence of the frequency label through one helper that outputs the label together with a visible marker whose text is "fictional", the marker text taken from `src/config/`.
3. THE Footer_Disclaimer SHALL state that the frequency is fictional.
4. THE Pipeline templates (intro, outro, Dateline), the announcer variants, the Seed style direction and every script SHALL contain no frequency label, so that the frequency is never spoken in the audio, and THE test suite SHALL scan those templates for the configured label and fail on any match.
5. WHERE `BRAND_FREQUENCY_LABEL` is an empty string, THE Page_Renderer SHALL omit every occurrence of the label and its marker.
6. THE Frontend SHALL show no frequency number other than the configured label (no per-episode frequency, no "12 mi" range).
7. THE Frontend SHALL omit the testimonial screen, the monitor frame and the star rating, and THE side column of the Transmission_Log section SHALL hold only the Join_Panel.
8. THE Frontend SHALL present the Shared_Player as a bar fixed to the bottom of the viewport, as in the Design_Source, and THE Page_Renderer SHALL render exactly one `<audio>` element inside that bar.
9. THE Frontend SHALL reserve space at the bottom of the page equal to the height of the player bar, so that the Transcript, the Transmission_Log and the footer stay fully visible and reachable by scrolling at a viewport width of 320 CSS pixels and at 200 percent zoom.
10. THE Page_Renderer SHALL render the top-bar navigation as in-page anchor links only, each `href` equal to `#` plus the `id` of a section present on the same page ("Episodes" for the Transmission_Log, "Team" for the Broadcast Team, "Join" for the Join_Panel), with the labels taken from `src/config/`, and SHALL omit the link whose section is omitted.
11. THE Frontend SHALL contain no navigation link to another page, to another origin or to `/episode.json`.
12. THE Frontend SHALL keep the player bar controls reachable by keyboard in document order after the top-bar navigation and before the Transmission_Log links, and SHALL set `scroll-padding-bottom` equal to the player bar height so that a focused element is never hidden behind the bar.
13. THE repository SHALL commit the Archive_Index (`data/episodes/index.json`) and, for each `approved` entry, its Archive_Copy (`data/episodes/<Episode_Id>/episode.json` and `episode.mp3`), so that a clean checkout shows a full Transmission_Log of the five approved episodes.
14. THE repository SHALL NOT commit the Latest_Pair (`data/episode.json`, `data/episode.mp3`), the build lock, temporary files or the Archive_Copy of an entry whose status is not `approved`, and THE `.gitignore` SHALL list those paths.
15. WHEN the cron build or the Backfill_Script writes archive files after the five approved episodes are committed, THE operator SHALL commit or copy those files, and THE README SHALL state this.

## Open questions

All five questions are answered. Each lists the options considered and the owner's decision line (Requirement 21). The "default until answered" text is kept for history and no longer applies.

1. **Frequency label ("101.5 FM").** The Design_Source shows "101.5 FM" in the pill, the top bar ("Bunker B-12 · 101.5 FM"), the player label, the "Signal" spec row ("101.5 FM · 12 mi") and per-episode frequencies (89.3 to 101.5). No such frequency exists. Options: (a) drop it everywhere, so the dial shows no numbers (nothing invented, the design loses a small detail); (b) keep it but mark it fictional on the page, for example "101.5 FM (fictional)" next to the Footer_Disclaimer (keeps the look, adds a disclaimed invented number); (c) keep it as in the Design_Source (conflicts with the "no invented facts" rule, not recommended). Default until answered: (a). **Decision (owner): option (b).** Show "101.5 FM" as in the Design_Source, clearly labelled fictional (visible "fictional" marker beside it), plus the footer disclaimer. Never spoken in the audio. Value lives in `src/config/`. See Requirement 21.1 to 21.6.
2. **Testimonial screen.** The Design_Source monitor shows "The only news source I trust while queued for rations." attributed to "The Lower Deck Gazette" with five stars. This is invented, and the attribution names an outlet. Options: (a) drop the monitor and its column slot (the side column then holds only the Join_Panel); (b) keep the monitor frame as pure decoration showing a true status line from config (for example "Please stand by" and the date of the Selected_Episode) with no quote and no stars; (c) use a real quote that the owner supplies in writing: quote text, who said it, and permission to show it. Default until answered: the monitor is omitted. **Decision (owner): dropped** (option (a)). See Requirement 21.7.
3. **Fixed bottom player.** The Design_Source pins the player to the bottom of the viewport. `campus-signal-frontend` moved the player inline before the Transcript so that it cannot cover text. Options: (a) keep the inline player (cannot cover the Transcript, matches the linear reading order, differs from the design); (b) restore the fixed bottom bar with bottom padding on the page, a `scroll-padding-bottom` so that focused elements are not hidden, and a layout that does not cover the Transcript at 320 CSS pixels and 200% zoom (matches the design, adds an accessibility test burden); (c) both: an inline player in the Base_Page and the fixed bar added by the Player_Script. If the answer is (b) or (c), the same single `<audio>` element must serve both (no second player). Default until answered: (a). **Decision (owner): option (b).** The fixed bottom player bar returns. It must not cover content: the page reserves bottom space equal to the bar height so the Transcript, the Transmission_Log and the footer stay fully visible and reachable at 320 px and at 200% zoom; it stays keyboard reachable in a sensible order; still exactly one `<audio>`. See Requirement 21.8, 21.9 and 21.12.
4. **Navigation links.** The Design_Source top bar links to "#episodes", "#team" and "#subscribe". Options: (a) in-page anchors only, each pointing to a section that exists on the page (no external link, no network); the "Subscribe" label then needs a true wording because the Join_Panel is inactive; (b) no navigation links; (c) in-page anchors plus a link to `/episode.json` for developers. Default until answered: no navigation links. **Decision (owner): option (a), in-page anchor links only**, to sections on the page, as in the Design_Source. See Requirement 21.10 and 21.11.
5. **Archive files in version control.** The `data/` directory is not in `.gitignore`, and the README says the published `data/` files must be present on the host. Five Seed MP3 files add several megabytes to the repository. Options: (a) commit `data/episodes/` so a clean checkout deploys with the demo archive; (b) ignore it and copy it to the host by hand; (c) commit only the five MP3 files that pass the listen check. Default until answered: nothing is staged or committed. **Decision (owner): commit the five approved archive episodes** (Archive_Dir JSON, MP3 and index) so a clean checkout shows a full Transmission_Log. Current state: `.gitignore` ignores only `data/episode.json` and `data/episode.mp3`, so `data/episodes/` is not ignored; the build lock `data/.build.lock` is not ignored and is added. The cron build's later writes are the operator's to commit. See Requirement 21.13 to 21.15.
