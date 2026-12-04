# Requirements Document

## Introduction

The `campus-signal/` folder holds a finished visual design for the web player: a Bunker B-12 car-dashboard page with a windshield scene, an instrument cluster (channel dial, TUNE knob, gauges, odometer), a headline ticker and a sticky bottom player. It is a static prototype. It contains five hard-coded episodes, `.wav` files, invented headlines, a fake testimonial, a sign-up form without a backend, a fake team and a `serve.py` preview server.

This feature replaces the placeholder page produced by `src/web/render.ts` with that design, filled with the real published briefing. The Web_Service keeps its fixed route table and its rule that no part of a request URL becomes a file path. The Web_Service still reads only what the Pipeline published (`episode.mp3` and `episode.json`) and still adds no runtime dependency.

The prototype must be adapted, not copied. The product allows one briefing per campus per day, no invented facts, no outlet named in templates, no accounts or sign-up, and audio plus text that carry the full content without the decorative layer. Every prototype section that conflicts with these rules is removed or replaced by config-driven or real content.

This spec amends the `web-player` spec (requirements 1.4, 1.5, 1.6, 2.2, 2.3, 12.6 and the tests in section 14). The amendments are listed in Requirement 12. This spec is in turn amended by the `episode-archive` spec (its Requirement 18).

The phone webhook is out of scope. A past-episodes list was first deferred to a separate spec named `episode-archive` (see Open question 3). That spec now exists and supersedes this spec's single-episode rule; its Requirement 18 lists the amendments applied below. Terms that this document uses after those amendments (Transmission_Log, Listed_Episodes, Selected_Episode, Shared_Player, Join_Panel, Archive_Entry) are defined in the `episode-archive` spec.

## Glossary

- **Web_Service**: The Node 22 ESM TypeScript `node:http` process defined in the `web-player` spec.
- **Frontend**: The page, stylesheet and player script that the Web_Service serves at `/`, derived from the `campus-signal/` design.
- **Design_Source**: The folder `campus-signal/` (`index.html`, `serve.py`, `audio/`) as delivered, before adaptation.
- **Page_Renderer**: The pure function `renderPage` that turns a Published_Episode (or its absence) and Page_Text into an HTML string.
- **Published_Episode**: As defined in the `web-player` spec: a parseable Episode_JSON plus a non-empty Episode_MP3.
- **Episode_JSON**: The file `episode.json` with fields `generatedFor`, `selectedItemIds` and `stories` (each story has `guid`, `title`, `script`).
- **Asset_Route**: One fixed route that serves one fixed static Frontend file (stylesheet or player script).
- **Asset_Dir**: The directory holding the Frontend static files, resolved at start-up from a fixed location, never from a request.
- **Player_Script**: The single JavaScript file served by an Asset_Route that adds playback controls and animation to the page.
- **Decorative_Layer**: The SVG windshield scene, instrument cluster, knob, gauges, odometer and animations. It carries no information that is not also present as text.
- **Base_Page**: The page as served and rendered with the Player_Script disabled, failed or blocked.
- **Ticker**: The scrolling headline strip, built from the real story titles of the Published_Episode.
- **Transcript**: The text of each story's `title` and `script`, from the Episode_JSON, in order.
- **Episode_Facts**: Text stating the outlet name and the `generatedFor` date.
- **Empty_State_Message**: The text shown when no Published_Episode exists, defined in `src/config/`.
- **Brand_Text**: The brand title, outlet name, tagline and frequency label shown by the Frontend, defined in `src/config/`. The brand title is `BRAND_TITLE` ("The Campus Signal"), the station name used for the `<h1>` and the `<title>`; it is not a news outlet. The outlet name is the existing `CAMPUS_NAME` value, the tagline is a new config value, and the frequency label is `BRAND_FREQUENCY_LABEL`, which `episode-archive` Requirement 21.1 sets to the fictional-marked value "101.5 FM".
- **Playback_Progress**: The fraction `currentTime / duration` of the `<audio>` element, from 0 to 1.
- **Reduced_Motion**: The user setting reported by the media query `prefers-reduced-motion: reduce`.
- **Web_Config**: Named constants for the Web_Service in `src/config/`, as defined in the `web-player` spec.

## Requirements

### Requirement 1: Serve the design with the real episode

**User Story:** As a student, I want the page to look like the Bunker B-12 radio and play today's real briefing, so that the product is both memorable and true to its content.

#### Acceptance Criteria

1. WHEN a client sends `GET /` and a Published_Episode exists, THE Web_Service SHALL respond with status 200 and a page built from the Design_Source markup containing the Decorative_Layer, the Transmission_Log, the Ticker, one player and the Transcript. *(Amended by `episode-archive` 18.2.)*
2. THE Page_Renderer SHALL contain exactly one `<audio>` element, and its `src` SHALL be one of the values defined in Requirement 11.1 of the `episode-archive` spec (`/episode.mp3` for the Default_Episode, `/episode.mp3?episode=<id>` for a Listed_Episode selected by id). *(Amended by `episode-archive` 18.3.)*
3. THE Page_Renderer SHALL output no reference to `audio/`, no `.wav` file, no `data-src` attribute, and no episode other than the Listed_Episodes. *(Amended by `episode-archive` 18.4.)*
4. *(Replaced by `episode-archive` Requirements 7 and 10, per its 18.5.)* The single-episode, no-list rule no longer applies. The Transmission_Log lists the Listed_Episodes as defined in those requirements, and the page shows one Selected_Episode in the one Shared_Player.
5. WHEN a client sends `HEAD /`, THE Web_Service SHALL respond with the same status and headers as `GET /` and no body.
6. THE Web_Service SHALL set the `Content-Length` header of the HTML page, so that the page is not sent with chunked encoding.

### Requirement 2: Content comes from the episode and config only

**User Story:** As a product owner, I want every word on the page to come from the published episode or from config, so that the page never states an invented fact.

#### Acceptance Criteria

1. THE Frontend SHALL contain no headline, episode title, duration, listener count, testimonial, team member, biography, specification or statistic that comes from the Design_Source and is not derived from the Episode_JSON, from the Archive_Index or from `src/config/`. *(Amended by `episode-archive` 18.6: text from `src/config/` and from the Archive_Index is allowed in the sections defined by its Requirements 10, 13, 14 and 15.)*
2. *(Replaced by `episode-archive` Requirements 12, 13, 14 and 15, per its 18.7.)* The sections "03 Broadcast Team" (Fictional_Team), "04 Bunker B-12", "02 Why Listen?" and the Join_Panel are rendered as those requirements define, with text from `src/config/`. The monitor and testimonial screen are dropped (`episode-archive` 21.7).
3. THE Ticker SHALL contain one entry per story of the Selected_Episode, and each entry text SHALL equal that story's `title`. *(Amended by `episode-archive` 18.8.)*
4. THE Frontend SHALL show the Episode_Facts with the date taken from `generatedFor` of the Selected_Episode. *(Amended by `episode-archive` 18.8.)*
5. THE Frontend SHALL show the duration of the player only from the `duration` metadata of the `<audio>` element, and SHALL show no player duration before that metadata loads. THE Frontend MAY show, in each Transmission_Log entry, the duration taken from the Archive_Entry `durationSeconds`. *(Amended by `episode-archive` 18.9.)*
6. THE Frontend SHALL contain no sign-up form, no email field, no `<form>` element, no input field and no control that collects personal data. THE Frontend MAY show the non-interactive Join_Panel of `episode-archive` Requirement 15. *(Amended by `episode-archive` 18.10.)*
7. THE Frontend SHALL name no news outlet in any template text, and SHALL name a story source only through the story `title` and `script` text of the Episode_JSON.
8. THE Frontend SHALL show no phone number, because the phone path is a separate spec.
9. THE Frontend SHALL show the Transcript as always-visible text and SHALL NOT place the Transcript inside a `<details>` element or any other disclosure control.

### Requirement 3: Brand text from config

**User Story:** As a maintainer adding a campus, I want the branding in config, so that another campus needs no module edit.

#### Acceptance Criteria

1. THE Web_Config SHALL define the Brand_Text as named constants in `src/config/`, each with a comment stating its unit, where the outlet name SHALL be the existing `CAMPUS_NAME` constant, the tagline SHALL be a new constant, and the frequency label SHALL be `BRAND_FREQUENCY_LABEL`. THE Frontend MAY show that label only as the fictional-marked label of `episode-archive` Requirements 21.1 and 21.2, and SHALL show no other frequency number. *(Amended by `episode-archive` 18.11.)*
2. THE Page_Renderer SHALL receive the Brand_Text through Page_Text and SHALL NOT contain the literal strings "The Campus Signal", "Campus Public Radio" or "101.5" in its source; the frequency label reaches the page only through Page_Text from `BRAND_FREQUENCY_LABEL`. The `<h1>` is built from `brand.title` (neon heading, last two letters of the last word flicker, accessible name read once), the `<title>` is `brand.title`, the outlet name shows in the pill above the `<h1>`, and the decorative cluster SVG carries the chrome "CAMPUS SIGNAL" lettering inside the aria-hidden layer.
3. THE Frontend template and static files SHALL contain no campus-specific string other than text that a Page_Text field replaces.
4. THE tagline constant MAY refer to the Bunker B-12 tone and SHALL NOT name a news outlet.
5. WHERE the frequency label is an empty string in config, THE Page_Renderer SHALL omit every occurrence of the frequency label, its fictional marker and its container from the DOM entirely, and SHALL emit no empty or hidden placeholder element in their place (`episode-archive` 21.5).

### Requirement 4: Fixed asset routes and file safety

**User Story:** As an operator, I want the static files served from a fixed list, so that serving a stylesheet and a script cannot leak other files.

#### Acceptance Criteria

1. THE Web_Service SHALL serve the stylesheet and the Player_Script each from one Asset_Route with a fixed path, and SHALL map each Asset_Route to one fixed file in the Asset_Dir, not to a path built from the request URL.
2. WHEN a client sends `GET` for an Asset_Route, THE Web_Service SHALL respond with status 200, the content type `text/css; charset=utf-8` for the stylesheet or `text/javascript; charset=utf-8` for the Player_Script, a `Content-Length` header and a strong `ETag` header.
3. WHEN the request for an Asset_Route carries a matching `If-None-Match` header, THE Web_Service SHALL respond with status 304 and no body.
4. WHEN a client sends `GET` or `HEAD` for an Asset_Route, THE Web_Service SHALL include a `Cache-Control` header whose `max-age` is a Web_Config asset cache lifetime (seconds).
5. IF a request targets a path that is not `/`, `/episode.json`, `/episode.mp3`, `/healthz` or one of the Asset_Routes, THEN THE Web_Service SHALL respond with status 404 and a JSON body containing an `error` field with a stable code.
6. IF an Asset_Route file cannot be read, THEN THE Web_Service SHALL respond with status 500 and a JSON body containing an `error` field with a stable code, and SHALL keep serving other routes.
7. THE Web_Service SHALL ignore the query string when routing, SHALL use the `episode` query value only as a lookup key under Requirement 9 of the `episode-archive` spec, and SHALL NOT use any part of the request URL to build a file system path. *(Amended by `episode-archive` 18.12.)*
8. THE Web_Service SHALL NOT serve `serve.py`, any `.wav` file or the `audio/` folder of the Design_Source.
9. WHEN the Frontend files are changed on disk and the Web_Service restarts, THE Web_Service SHALL serve the new bytes with a new `ETag`.

### Requirement 5: Base_Page works without the script

**User Story:** As a screen-reader user, I want the page to play and read without any JavaScript, so that the decoration can never block the briefing.

#### Acceptance Criteria

1. THE Base_Page SHALL contain one native `<audio>` element with the `controls` attribute and an `aria-label`, and the user SHALL be able to play the briefing with that element alone.
2. THE Base_Page SHALL contain the Episode_Facts and the Transcript of the Selected_Episode as visible text, with one heading per story containing the story `title` followed by that story's `script`.
3. IF the Player_Script fails to load or throws, THEN THE Base_Page SHALL remain readable and playable with the native audio control.
4. THE Frontend SHALL hide the native `controls` of the `<audio>` element only after the Player_Script has built its own controls, and SHALL show the native controls again if the Player_Script throws during set-up.
5. THE Player_Script SHALL contain no `eval`, no `new Function`, no `document.write` and no `innerHTML` assignment of a value taken from the Episode_JSON.
6. THE Page_Renderer SHALL escape every Episode_JSON value and every Brand_Text value for HTML text and attribute context before inserting the value into the page.
7. THE Page_Renderer SHALL emit no executable `<script>` element whose text comes from the Episode_JSON, and SHALL emit no inline event-handler attribute.

### Requirement 6: Document structure and accessibility

**User Story:** As a screen-reader user, I want the page to be a linear, labelled document, so that I can reach the audio and the text without the decoration.

#### Acceptance Criteria

1. THE Page_Renderer SHALL output `lang="en"` on the `<html>` element and a non-empty `<title>`.
2. THE Page_Renderer SHALL output exactly one `<h1>`, and heading levels below it SHALL not skip a level, with section headings at level 2 and card and member headings at level 3. *(Amended by `episode-archive` 18.14.)*
3. THE Page_Renderer SHALL place the Shared_Player before the Transcript in document order, and SHALL place the Transmission_Log and the Transcript inside one `<main>` element. The Shared_Player is the fixed bottom player bar of `episode-archive` Requirements 21.8 to 21.12, which replaces the earlier inline player placed before the Transcript. The top-bar navigation is in-page anchor links only (`episode-archive` 21.10 and 21.11), which replaces the earlier rule that the page carries no navigation links. *(Replaced by `episode-archive` 18.24.)*
4. THE Decorative_Layer SHALL carry `aria-hidden="true"`, and each decorative SVG SHALL carry no `<title>` text that a screen reader reads.
5. THE Player_Script controls (play or pause, seek) SHALL be native `<button>` and `<input type="range">` elements, each with an accessible name.
6. WHEN the audio plays or pauses, THE Player_Script SHALL update the `aria-label` or `aria-pressed` state of the play button to match.
7. THE seek control SHALL expose its position as text through `aria-valuetext` in the form of elapsed time and total time.
8. THE Frontend SHALL be operable with the keyboard alone, using only native focusable elements and no `tabindex` value greater than 0.
9. THE Frontend SHALL show a visible focus indicator on every focusable element.
10. THE Frontend SHALL give body text a contrast ratio of at least 4.5:1 against its background, and the Ticker text a ratio of at least 4.5:1 against the Ticker background.
11. THE Frontend SHALL NOT present any information only through color, images, icons or visual position.
12. WHERE the viewport is 320 CSS pixels wide, THE Frontend SHALL show the player and the Transcript without horizontal scrolling.
13. THE Frontend SHALL mark the Ticker `aria-hidden="true"`, because the same story titles appear as Transcript headings.

### Requirement 7: Player script behavior

**User Story:** As a student, I want simple play, pause and seek controls and a dial that follows the briefing, so that the page feels like a radio.

#### Acceptance Criteria

1. WHEN the user activates the play control, THE Player_Script SHALL call `play()` on the single `<audio>` element, and WHEN the user activates it again while playing, THE Player_Script SHALL call `pause()`.
2. IF `play()` is rejected, THEN THE Player_Script SHALL show a text message in the player area, SHALL leave the native controls available, and SHALL keep the message visible until the user takes another action (for example activating the play control again), without clearing it on a timeout.
3. WHEN the `<audio>` element reports `loadedmetadata`, THE Player_Script SHALL set the seek control maximum to the audio duration in seconds.
4. WHILE the audio is playing, THE Player_Script SHALL update the elapsed time text and the seek control at least once per second.
5. WHEN the user changes the seek control, THE Player_Script SHALL set `currentTime` of the `<audio>` element to the chosen position.
6. *(Replaced by `episode-archive` Requirement 16, per its 18.15.)* The Player_Script maps the Playback_Progress to the needle position and odometer value, and places the knob and the channel lamps from the list of Listed_Episodes, with no fixed count of channels.
7. WHEN the audio ends, THE Player_Script SHALL return the play control to its paused state and SHALL set the Playback_Progress display to its end position.
8. THE Player_Script SHALL support exactly one `<audio>` element and SHALL do nothing if the page has none (the empty state).
9. THE Player_Script SHALL make no network request except the audio element load and the same-origin `GET` allowed by Requirement 11.9 of the `episode-archive` spec, and SHALL use no `XMLHttpRequest`, `WebSocket` or `sendBeacon`. *(Amended by `episode-archive` 18.16.)*
10. THE Player_Script SHALL start no audio without a user action; selecting an episode is a user action that may start playback. *(Amended by `episode-archive` 18.17.)*
11. THE Player_Script SHALL define no global variable.

### Requirement 8: Motion and performance

**User Story:** As a user who is sensitive to motion, I want animation turned off when I ask for it, so that the page is comfortable to use.

#### Acceptance Criteria

1. WHILE Reduced_Motion is set, THE Frontend SHALL show the Ticker without scrolling and SHALL show the needle and knob in the position of the current Playback_Progress without animated transitions.
2. WHEN the Reduced_Motion setting changes while the page is open, THE Player_Script SHALL apply the new setting without a reload.
3. WHILE the page is hidden or the audio is paused, THE Player_Script SHALL run no `requestAnimationFrame` loop.
4. WHEN a decorative element is outside the viewport, THE Player_Script SHALL pause that element's animation.
5. THE Frontend SHALL use no external resources: no third-party script, font, image, stylesheet, analytics or CDN, so that every byte comes from the Web_Service.
6. THE Frontend SHALL use system font stacks only.
7. THE Web_Player SHALL be ready to play within 1 second of the page response, measured by the audio element reporting `loadedmetadata` on the reference demo host.
8. WHEN a client sends `GET /` for a Published_Episode, THE Web_Service SHALL send the first byte within 200 ms on the reference demo host.
9. THE total size of the HTML page, the stylesheet and the Player_Script for a page with five Listed_Episodes and a five-story Transcript SHALL be at most 150 KB before compression (`episode-archive` 17.6). *(Amended by `episode-archive` 18.18.)*

### Requirement 9: Empty state

**User Story:** As a visitor, I want a clear message when no briefing exists, so that the page still makes sense.

#### Acceptance Criteria

1. IF no Published_Episode exists, THEN WHEN a client sends `GET /`, THE Web_Service SHALL respond with status 200 and a page that contains the Empty_State_Message as visible text.
2. IF no Published_Episode exists, THEN THE Page_Renderer SHALL omit the `<audio>` element, the player controls, the Ticker and the Transcript, and SHALL omit the Transmission_Log when no Listed_Episode exists. *(Amended by `episode-archive` 18.19.)*
3. IF no Published_Episode exists, THEN THE Page_Renderer SHALL keep the Brand_Text and MAY keep the Decorative_Layer in an idle state.
4. IF the Episode_JSON fails `parseEpisode` or the Episode_MP3 is missing or empty, THEN THE Web_Service SHALL serve the same empty-state page as when no episode exists.
5. WHEN the Pipeline publishes an episode while the Web_Service is running, THE Web_Service SHALL show that episode on the next `GET /` without a restart.

### Requirement 10: Decisions required before design

**User Story:** As a product owner, I want the open choices recorded, so that no one decides them silently.

#### Acceptance Criteria

1. THE design phase SHALL NOT start until the product owner has recorded, in this document, an answer to each open question listed under "Open questions" below.
2. WHEN a question is answered, THE answer SHALL be written next to its question as a decision line, and the affected requirements SHALL be updated.
3. WHEN all six open questions carry a decision line, THE gate in criterion 1 SHALL be satisfied, and the pending tagline wording SHALL remain a content to-do that does not block the design phase.

Status: all six decision lines are recorded, so the gate in criterion 1 is satisfied.

### Requirement 11: Source layout and layering

**User Story:** As a maintainer, I want the Frontend files in a predictable place and the layer rules intact, so that the architecture holds.

#### Acceptance Criteria

1. THE Frontend static files SHALL live in one Asset_Dir inside the repository, and the Asset_Dir SHALL be `src/web/assets/`.
2. THE Design_Source `campus-signal/index.html` SHALL stay in the repository as the visual reference, and `serve.py`, the `audio/` folder and any `.wav` file SHALL remain outside the served Asset_Dir and SHALL NOT ship in the Frontend. *(Amended by `episode-archive` 18.20.)*
3. THE Page_Renderer SHALL stay a pure function, with no I/O, no clock and no randomness.
4. THE Web_Service SHALL read the Asset_Dir files through one loader module that returns `Result<T, E>` values, and the Page_Renderer SHALL receive the template text as an argument.
5. THE Web_Service SHALL import from the publish layer only the read-side items, including the read-side archive modules named in Requirement 17.8 of the `episode-archive` spec (`parseEpisode`, `parseArchiveIndex`, their types and the file name constants; no publish write function), and SHALL NOT import any module from `src/ingest/`, `src/summarize/`, `src/tts/`, `src/select/`, `src/ground/`, `src/length/` or `src/pipeline/`.
6. THE Web_Service SHALL use `node:http` and Node built-in modules only, and SHALL add no runtime dependency and no build tool or bundler to `package.json`.
7. THE Web_Service SHALL make no TTS call, no LLM call and no outbound network call while handling any request.
8. THE new and changed modules SHALL use named exports only, no default exports and no `any`, and SHALL use kebab-case file names.
9. THE Web_Service SHALL read and not write any file in the Data_Dir and the Asset_Dir.

### Requirement 12: Amendments to the web-player spec

**User Story:** As a maintainer, I want the older spec to match the new frontend, so that tests and requirements do not contradict each other.

#### Acceptance Criteria

1. WHEN this spec is accepted, THE `web-player` requirement 1.4 SHALL read that the Base_Page plays the briefing without client-side JavaScript, and SHALL allow a progressive-enhancement Player_Script.
2. WHEN this spec is accepted, THE `web-player` requirement 1.5 SHALL read that no third-party resource is used, and SHALL allow first-party stylesheet and script files served by Asset_Routes.
3. WHEN this spec is accepted, THE `web-player` requirement 1.6 SHALL be replaced by a rule that the stylesheet is a first-party file served by an Asset_Route.
4. WHEN this spec is accepted, THE `web-player` requirement 8.1 SHALL list the Asset_Routes among the fixed routes.
5. WHEN this spec is accepted, THE `web-player` requirement 2.3 SHALL allow the Decorative_Layer and the Ticker to appear before the audio control in document order only if they are `aria-hidden`.
6. WHEN this spec is accepted, THE `web-player` requirement 12.6 SHALL read that a rendered page has exactly one `<h1>`, one `<audio controls>` element and one story heading per story, which this spec's Requirement 5 and 6 preserve.
7. THE `web-player` requirements 2.1, 2.2, 2.4 to 2.10, 3, 4, 5, 6, 7.1 to 7.3, 7.5, 8.2 to 8.8, 9, 10, 11 and 13 SHALL remain in force.

### Requirement 13: Tests

**User Story:** As a maintainer, I want the new frontend tested without a network, so that a clean checkout verifies it.

#### Acceptance Criteria

1. THE test suite SHALL include fast-check property tests of at least 100 runs for the Page_Renderer showing that, for all Episode_JSON values, every `title` and `script` appears as escaped text, the page has exactly one `<h1>` and one `<audio>` element, the Transcript region has one story heading per story (story headings are counted inside the Transcript region only, because the Transmission_Log and other sections carry their own headings), the Ticker has one entry per story, and the page contains no raw `<` from an Episode_JSON value as markup.
2. THE test suite SHALL include an example test that a page rendered from a `script` of `<script>alert(1)</script>` contains no executable script element from that value.
3. THE test suite SHALL include a test that the rendered page contains no `.wav`, no `data-src`, no `<form`, no `https://` and no `http://` reference to an external host.
4. THE test suite SHALL include route tests on an ephemeral port for each Asset_Route (200, content type, `ETag`, 304, `HEAD`) and for 404 on a path such as `/campus-signal/index.html` and `/../package.json`, and route tests for the `episode` query value (a valid id, no value, a repeated, empty or unknown value, and a path-traversal value) as defined in Requirement 9 of the `episode-archive` spec. *(Amended by `episode-archive` 18.22.)*
5. THE test suite SHALL include the existing import-boundary test and extend it to cover the new web modules.
6. THE test suite SHALL include an empty-state test showing no `<audio>` element and the Empty_State_Message.
7. THE test suite SHALL test the pure part of the Player_Script (progress to needle angle, knob angle, odometer value and time formatting) with property tests of at least 100 runs, where those functions are exported from a module that does not touch the DOM.
8. THE test suite SHALL make no real network call and SHALL use the existing test MP3 builder helper.

## Open questions

These are for the product owner. Each needs a decision line before design starts (Requirement 10).

1. **Branding.** Keep "The Campus Signal", "Campus Public Radio" and "101.5 FM", or use the existing `CAMPUS_NAME` outlet config with a new tagline? Note: "101.5 FM" is an invented frequency, and the intro rule says no outlet is named. Decision: decided; the title part is superseded: "The Campus Signal" returns as `BRAND_TITLE` (the `<h1>`, `<title>` and dashboard lettering), while "Campus Public Radio" and "101.5 FM" stay unused. Use the existing `CAMPUS_NAME` as the outlet name (shown in the pill) plus a new tagline constant in `src/config/`. The frequency label stays empty by default (Requirement 3.5 omits it from the DOM). "Campus Public Radio" and "101.5 FM" are not used. The tagline may refer to the Bunker B-12 tone and must not name an outlet. Content to-do: the product owner still supplies the real tagline wording; this does not block design. Update: the frequency-label part is changed by the `episode-archive` open question 1 (Requirement 21.1 to 21.6): the label "101.5 FM" is shown with a visible "fictional" marker, taken from `BRAND_FREQUENCY_LABEL`, and an empty value still omits it.
2. **Transcript visibility.** Always visible, or inside a native `<details>` disclosure? Always visible is safer for the "audio and text must be sufficient" rule. Decision: decided. The Transcript is always visible and is not placed inside a disclosure (Requirements 2.9 and 5.2).
3. **Episode list.** Show only the single current episode (assumed in Requirement 1.4), or add a past-episodes list later? Past episodes need stored history that does not exist today. Decision: decided. This spec shows the single current episode only (Requirement 1.4). A past-episodes list is deferred to a separate future spec named `episode-archive`, in which the publish layer stores dated copies at `data/episodes/<generatedFor>/` with an index, while the latest pair stays as `episode.json` and `episode.mp3`. The web list is then added by amending this spec. **Superseded by the `episode-archive` spec** (Requirements 1, 7, 10 and 18): the page now lists the Listed_Episodes in a Transmission_Log and plays the Selected_Episode in one Shared_Player.
4. **File location.** Serve from `src/web/assets/`, or keep the files in `campus-signal/` and point the Asset_Dir there? Decision: decided, serve from `src/web/assets/` (see Requirement 11.1).
5. **Phone number.** Show the phone number on the page, with the number coming from config? The phone path is a separate spec and no number is decided. Decision: decided. The page shows no phone number (Requirement 2.8). A config-supplied number can be added when the phone spec lands.
6. **Removed sections.** Confirm that "Join the Signal", "Broadcast Team", "Bunker B-12" specs and the testimonial are dropped, or name which to keep as config-driven text. Decision: decided, consistent with Requirement 2.2: "Broadcast Team", "Bunker B-12" specifications and the testimonial appear only when filled with text from `src/config/`, and otherwise stay omitted. "Join the Signal" stays dropped, because Requirement 2.6 forbids any form or personal-data control. **Superseded by the `episode-archive` spec** (Requirements 13, 14, 15, 18 and 21.7): "Why Listen?", "Broadcast Team" (Fictional_Team) and "Bunker B-12" are restored with true or clearly fictional config text, "Join the Signal" returns as the non-functional Join_Panel with no form or input, and the testimonial and monitor stay dropped.
