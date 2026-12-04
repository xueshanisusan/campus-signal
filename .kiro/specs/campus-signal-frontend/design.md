# Design Document

## Overview

This feature replaces the placeholder HTML produced by `src/web/render.ts` with a page derived from the Bunker B-12 design in `campus-signal/index.html`, filled with the real Published_Episode. The Web_Service's route table, read-only contract, and layering rules (`web-player` spec) do not change: `GET /` still renders through `loadEpisode` + a pure `renderPage` function, and the only new routes are two fixed Asset_Routes for a stylesheet and a player script.

The Design_Source is treated as a visual reference, not a file to serve. Its markup is rewritten into a template that:
- keeps the Decorative_Layer (windshield scene, instrument cluster, tuner knob, gauges, ticker) as presentational, `aria-hidden` chrome,
- replaces every invented fact (headlines, duration, episode list) with real data from the Episode_JSON or with config-driven Brand_Text, and omits the Design_Source's Broadcast Team, Bunker B-12 specifications and testimonial sections by default, rendering one of them only when it is filled with text from `src/config/` (config-sourced text allowed, nothing invented),
- drops every control that collects data or references a fictional episode catalog (sign-up form, Transmission Log, `.wav` sources); a form or sign-up is never allowed, even when config-sourced,
- works fully as a `<audio controls>` + heading-per-story document with the Player_Script disabled, and is only enhanced, never gated, by the script.

### Decisions adopted for this design (open questions resolved provisionally)

The six open questions in requirements.md are **not** blocking design, per the user's direction. Each is resolved here as an explicit, named, easily reversible decision. "Reversible" means: changing it is a config edit and/or a template edit, not a rearchitecture.

| # | Question | Decision for this design | Reversal path |
|---|---|---|---|
| D1 | Branding | **Decided by the product owner.** Use the existing `CAMPUS_NAME` config (`"City College of New York"`) as `Brand_Text.outletName`, a new `Brand_Text.tagline` constant in `src/config/`, and `Brand_Text.frequencyLabel = ""` (empty, so Requirement 3.5 makes the renderer omit it). This avoids inventing a frequency and avoids the fictional "Campus Public Radio 101.5 FM" string. The tagline may refer to the Bunker B-12 tone and must not name an outlet (Requirement 3.4). Only the tagline wording is still to be supplied by the product owner; it is a content to-do and does not block implementation. Update from `episode-archive` (21.1 to 21.6): `frequencyLabel` is now `BRAND_FREQUENCY_LABEL` ("101.5 FM"), rendered only with a visible "fictional" marker; an empty value still omits it. | Edit the three `Brand_Text` constants in `src/config/index.ts`; no code change. |
| D2 | Transcript visibility | **Decided.** Always visible (not inside `<details>`), per Requirement 2.9 (and 5.2). This is the only option consistent with product.md's "audio and text must independently be sufficient" rule, since a collapsed disclosure would make the text require an extra interaction on top of "no screen needed". | Wrap the story list in `<details open>` in `render.ts`; one template change. |
| D3 | Episode list | **SUPERSEDED by the `episode-archive` spec.** The original decision showed only the single current Published_Episode, with no "Transmission Log" (old Requirement 1.4), and deferred a past-episodes list to `episode-archive`. That spec is now accepted: the page lists the Listed_Episodes in a Transmission_Log, selects one through `?episode=<id>`, and plays it in one Shared_Player (`episode-archive` Requirements 7 to 11 and 18). | Original reversal path, now carried out by `episode-archive`: the publish layer stores dated copies under `data/episodes/<generatedFor>/` with an index, while the latest pair stays as `episode.json` and `episode.mp3`. This design is then amended to add the web list; the renderer contract for the current episode does not change. |
| D4 | File location | Serve Frontend static files from `src/web/assets/` (new directory: `signal.css`, `player.js`), not from `campus-signal/`. Rationale: `campus-signal/` is the Design_Source scratch folder containing `serve.py`, `.wav` placeholders and the archived prototype `index.html`; Requirement 11.2 requires those to not ship. Keeping the real Asset_Dir under `src/web/` keeps it inside the layered `src/` tree (Requirement 11.1) next to the code that serves it, and lets the existing `tsconfig.json` `include` and the import-boundary test (`src/web/read-only.test.ts`) reach it without new config. `campus-signal/` itself is left in place as a historical design reference (not deleted, since it is useful provenance for this spec) but is never read by the Web_Service. | Point `ASSET_DIR` config at a different directory; one constant. |
| D5 | Phone number | **Decided.** Not shown on the page (Requirement 2.8). The phone webhook is out of scope for this spec (requirements.md, Introduction) and no number is decided yet. | Add a `Brand_Text.phoneNumber` field and one line of markup once a number exists. |
| D6 | Removed sections | **Superseded by the `episode-archive` spec** (Requirements 13 to 15 and 21.7): "Why Listen?", "Broadcast Team" (Fictional_Team) and "Bunker B-12" are restored with config text, "Join the Signal" returns as a non-functional Join_Panel with no form or input, and the testimonial stays dropped. Original decision: Drop "Join the Signal" (sign-up form) entirely; Requirement 2.6 forbids any form or personal-data control, config-sourced or not. "Broadcast Team", "Bunker B-12" specifications and the testimonial screen are **omitted by default** and may be rendered only when filled with text from `src/config/` (Requirement 2.2). `WebConfig.extraSections` defaults to an empty list, so no such section appears and no team, spec or testimonial is invented. A section appears only when a maintainer adds a config entry with its text. | Add or remove entries in `WebConfig.extraSections`; each section is an independent template fragment, no code change. |

These six rows are the record Requirement 10.2 asks for: each decision is written next to its question, and D1–D6 above are cross-referenced from the components below.

### Amendments by the `episode-archive` spec

The `episode-archive` spec (its Requirement 18) amends this design as follows. Where the text below still describes the single-episode page, these points take precedence.

- The page lists the Listed_Episodes in a Transmission_Log and renders the Selected_Episode's Ticker, Episode_Facts and Transcript. The single `<audio>` `src` is `/episode.mp3` or `/episode.mp3?episode=<id>`.
- The Shared_Player is the fixed bottom player bar (`episode-archive` 21.8 to 21.12). It replaces the earlier inline player placed before the Transcript. The page reserves bottom space equal to the bar height and sets `scroll-padding-bottom`.
- The top bar carries in-page anchor links only (`episode-archive` 21.10 and 21.11). This replaces the earlier rule that the page has no navigation links.
- Heading levels: `<h1>`, section headings at `<h2>`, card, member and Transcript story headings below them without skipping a level. Story headings are counted inside the Transcript region only.
- The route table is unchanged. The `episode` query value is only a lookup key against the Archive_Index (`episode-archive` Requirement 9) and never builds a file path.
- The Player_Script may make one same-origin `GET` of `/episode.json?episode=<id>` besides the audio load (`episode-archive` 11.9) and places the knob and channel lamps from the list (`episode-archive` Requirement 16).
- The Web_Service may import the read-side archive modules (`parseEpisode`, `parseArchiveIndex`, their types and file name constants) and no publish write function (`episode-archive` 17.8).
- The size budget of 150 KB applies to a page with five Listed_Episodes (`episode-archive` 17.6).
- `campus-signal/index.html` stays in the repository as the visual reference; `serve.py`, `audio/` and `.wav` files stay outside the Asset_Dir.

## Architecture

```mermaid
flowchart LR
    subgraph Request
        A[GET /] --> B[root.ts route]
        C[GET /signal.css] --> D[asset route]
        E[GET /player.js] --> D
    end
    B --> F[loadEpisode]
    F --> G[renderPage: pure]
    G --> H[HTML response]
    D --> I[asset-loader: read file + cache ETag]
    I --> J[CSS or JS response]

    subgraph "src/web (unchanged layering)"
        F
        G
        I
    end

    K["src/publish (read-side only)"] --> F
    L["src/config"] --> G
    L --> I
```

No new layer is introduced. `render.ts` remains the single pure template function; two new pure helpers are added beside it (`ticker.ts` has no I/O need, so the ticker is inlined into `render.ts`) and one new route module (`assets.ts`) joins the existing `routes/` folder, following the same `RouteContext -> RouteResult` shape as `episode-json.ts` / `episode-mp3.ts`.

The Player_Script (`player.js`) is a static asset, not a TypeScript module compiled by the build: it ships as plain, hand-written, dependency-free JavaScript (Requirement 11.6 forbids a new bundler). Its pure numeric helpers (time formatting, progress → needle/knob/odometer mapping, seek ↔ `currentTime` mapping) are developed and tested as a TypeScript module under `src/web/player/`, then that module's logic is mirrored by hand into the shipped `player.js`(see "Testing Strategy" for how the pure logic stays covered by Vitest while the shipped file stays framework-free). This mirrors how `tech.md` already treats Piper/ffmpeg as external, hand-integrated pieces rather than npm dependencies.

## Components and Interfaces

### `src/web/render.ts` (changed)

```ts
export type Brand = {
  title: string; // BRAND_TITLE, the h1 and <title>
  outletName: string; // campus name, shown in the pill
  tagline: string;
  /**
   * Empty string removes the frequency element AND its container from the DOM
   * (no empty or hidden placeholder is emitted) (Requirement 3.5).
   */
  frequencyLabel: string;
};

/** Config-sourced text block for a retained Design_Source section (Requirement 2.2). Plain text only; never a form. */
export type ExtraSection = {
  /** Heading text (text). Rendered as an `<h2>`. */
  heading: string;
  /** Body paragraphs (text), escaped on output. */
  paragraphs: readonly string[];
};

export type PageText = {
  brand: Brand;
  pageTitle: string;
  emptyStateMessage: string;
  audioLabel: string;
  /** Empty by default: Broadcast Team, Bunker B-12 specs and testimonial are omitted unless config supplies them. */
  extraSections: readonly ExtraSection[];
};

export type RenderInput =
  | { kind: "published"; episode: EpisodeJson }
  | { kind: "empty" };

export function escapeHtml(value: string): string; // unchanged
export function renderPage(input: RenderInput, text: PageText): string; // rewritten body
```

`renderPage` keeps its signature shape (still two arguments, still pure, still a single string return) but its output changes:
- One `<main>` containing the Transmission_Log, then one heading + `<p>` per story (Transcript) of the Selected_Episode, with the Shared_Player (fixed bottom bar) before the Transcript in document order, matching Requirement 6.3 as amended by `episode-archive` 18.24.
- A Decorative_Layer block (windshield SVG, instrument cluster SVG, tuner) copied from the Design_Source as **static, fixed markup** (no per-request data), wrapped in `aria-hidden="true"` (Requirement 6.4), placed before `<main>` in document order but excluded from the reading order by the `aria-hidden` wrapper, satisfying Requirement 6.3's "before" constraint (6.3 only constrains the audio/Transcript relative order and both being inside one `<main>`; the decorative wrapper sits outside `<main>` and is hidden).
- A Ticker built from `episode.stories.map(s => s.title)`, `aria-hidden="true"` (Requirement 6.13), with no duplicated marquee copy needed since the stylesheet, not inline duplicated markup, drives any scrolling CSS animation and `prefers-reduced-motion` turns it off (Requirement 8.1).
- Native `<audio controls preload="metadata" aria-label=... src="/episode.mp3">` exactly once (Requirement 1.2, 5.1).
- Episode_Facts paragraph: `${brand.outletName}, ${escaped generatedFor}` (Requirement 2.4).
- No `<form>` and no sign-up, ever. Broadcast Team, Bunker B-12 specs and testimonial sections are omitted by default; one is rendered (as an escaped `<h2>` plus paragraphs, after the Transcript inside `<main>`) only for each `PageText.extraSections` entry filled with `src/config/` text (D6, Requirement 2.2).
- Frequency label: when `brand.frequencyLabel` is `""`, neither the frequency element nor its container is emitted, and no empty or hidden placeholder stands in for it (Requirement 3.5).
- `<title>`, `lang="en"`, one `<h1>` built from `brand.title` (root.ts passes `brand.title` as `pageTitle`, so `<title>` is the brand title). The last word splits into a lit stem and a two-letter flickering `.al` with an aria-hidden copy; a last word under 4 letters renders the plain escaped title. `brand.outletName` shows in a `.pill` above the `<h1>` (Requirement 6.1, 6.2).

The empty-state branch keeps Brand_Text and the idle Decorative_Layer, omits `<audio>`, the Ticker, and the Transcript (Requirement 9.2, 9.3).

### `src/web/routes/root.ts` (small change)

Builds `PageText` from `ctx.config.brand` instead of three flat fields; otherwise unchanged (still maps `loadEpisode` failures to `{ kind: "empty" }` plus a logged `loadError`, per the existing pattern in the file read above).

### `src/web/routes/assets.ts` (new)

One route function per Asset_Route, following the existing `episode-mp3.ts` pattern (open file, stat, `fileEtag`, `matchesIfNoneMatch`, `Cache-Control`):

```ts
export type AssetRoute = { routePath: string; filePath: string; contentType: string };

export function asset(route: AssetRoute): (ctx: RouteContext) => Promise<RouteResult>;
```

`handler.ts`'s fixed `ROUTES` map gains two entries built from `WEB_CONFIG.assetDir`:

```ts
['/signal.css', asset({ routePath: '/signal.css', filePath: join(assetDir, 'signal.css'), contentType: 'text/css; charset=utf-8' })],
['/player.js', asset({ routePath: '/player.js', filePath: join(assetDir, 'player.js'), contentType: 'text/javascript; charset=utf-8' })],
```

Both paths are literal, fixed strings baked into the route table at startup (Requirement 4.1, 4.7); the request URL is still only ever looked up in the `Map`, never concatenated into a path. A failed `open`/`stat` returns a 500 JSON error (`{ error: 'asset-unreadable' }`) without throwing, so other routes keep working (Requirement 4.6), mirroring the `try { open } catch { return 404 }` / `finally { close }` shape already in `episode-mp3.ts`.

### `src/web/player/progress.ts` (new, pure)

Extracted so the dial/needle/odometer/time-formatting math is unit- and property-testable without a DOM, and so the shipped `player.js` has one unambiguous source of truth to mirror:

```ts
/** Clamps and maps playback progress (0..1) to a needle rotation in degrees, matching the Design_Source's ANG table shape but as a continuous function (Requirement 7.6: "no fixed list of channels"). */
export function progressToNeedleDegrees(progress: number): number;

/** Maps progress (0..1) to the tuner knob rotation in degrees. */
export function progressToKnobDegrees(progress: number): number;

/** Maps progress (0..1) to an odometer display string of fixed width. */
export function progressToOdometer(progress: number, baseMiles: number): string;

/** Formats seconds as "m:ss", clamping negative/non-finite input to 0. */
export function formatTime(seconds: number): string;

/** Formats elapsed/total seconds as the seek control's aria-valuetext, e.g. "1 minute 5 seconds of 2 minutes". */
export function formatValueText(elapsedSeconds: number, totalSeconds: number): string;

/** Maps a seek control's raw value (0..max) and duration to the audio currentTime to set. */
export function seekValueToCurrentTime(value: number, max: number, durationSeconds: number): number;
```

All six functions are total (defined for every finite number, including out-of-range input via clamping) and have no I/O, no clock, no randomness — the property-testing targets for this feature, alongside `render.ts`.

### `src/web/assets/player.js` (new, static, hand-written)

Progressive-enhancement script matching the Design_Source's IIFE structure, trimmed to:
- find the single `<audio>` (no-op if absent — Requirement 7.8),
- wire play/pause to native `<button>` + `<input type="range">` controls it creates itself, hiding the native `controls` attribute only after successful setup (Requirement 5.4),
- call the pure functions above for all numeric display logic,
- use no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `eval`, `new Function`, `document.write`, or `innerHTML` assignment from episode data (Requirement 5.5, 7.9),
- declare everything inside one IIFE so it defines no global (Requirement 7.11),
- run `requestAnimationFrame` only while visible and playing (`document.visibilityState` + `audio.paused` + an `IntersectionObserver` on the dashboard, matching the Design_Source's `heroVisible` pattern) (Requirement 8.3, 8.4),
- read `matchMedia('(prefers-reduced-motion: reduce)')` and skip the animation branch, applying final values immediately instead (Requirement 8.1, 8.2).

### `src/web/assets/signal.css` (new, static)

A trimmed copy of the Design_Source's `<style>` block: keeps the color tokens, dashboard/ticker/player visual language, system font stacks only (Requirement 8.6), no `@font-face`, no external `url()`. Sign-up, team, testimonial, and specs selectors are deleted along with their markup. Contrast-relevant color pairs (body text `--cream` on `--night`/`main` background, ticker text `#fff3ee` on the red ticker background) are kept at ratios already ≥ 4.5:1 in the source palette; Requirement 6.10 is checked once as a fixed calculation (see Testing Strategy), not re-derived per request.

### `src/config/index.ts` (changed)

```ts
export type Brand = {
  title: string; // BRAND_TITLE, the h1 and <title>
  outletName: string; // campus name, shown in the pill
  /** Short descriptive line under the title (text). */
  tagline: string;
  /** Frequency label, e.g. "101.5 FM"; empty string removes the element and its container from the DOM, leaving no placeholder (Requirement 3.5). D1: left empty by default. */
  frequencyLabel: string;
};

export type WebConfig = {
  brand: Brand;
  /** Config-sourced text sections (list of heading plus paragraphs). D6: empty by default. */
  extraSections: readonly ExtraSection[];
  pageTitle: string;
  emptyStateMessage: string;
  audioLabel: string;
  /** Directory holding signal.css and player.js (directory path). D4: defaults to src/web/assets. */
  assetDir: string;
  /** Cache-Control max-age for the stylesheet and player script (seconds). */
  assetCacheMaxAgeSeconds: number;
  jsonCacheMaxAgeSeconds: number;
  headerTimeoutMs: number;
  idleTimeoutMs: number;
};
```

`WEB_CONFIG.brand` is built from `CAMPUS_NAME` plus two new named constants (`BRAND_TAGLINE`, `BRAND_FREQUENCY_LABEL = ""`), each with a unit comment as `structure.md` requires. `assetDir` defaults to a path resolved relative to the module (`src/web/assets`), overridable the same way `dataDir` is today, for test isolation.

## Data Models

No new persisted data model. `EpisodeJson` (`src/publish/episode-json.ts`) is unchanged and remains the only per-request input besides `PageText`/`Brand`. `RenderInput` and `PageText` (above) are the only new in-memory shapes, both pure value types with no behavior.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Published page has fixed structural shape regardless of episode content

For any `EpisodeJson` value and any `PageText` value, `renderPage({ kind: "published", episode }, text)` contains exactly one `<h1>`, exactly one `<audio controls` element whose `src` is `/episode.mp3` or `/episode.mp3?episode=<id>`, exactly one story heading per story in `episode.stories` counted inside the Transcript region only, exactly one Ticker entry per story, and no skipped heading level (amended by `episode-archive` 18.14 and 18.22).

**Validates: Requirements 1.2, 2.3, 6.2, 9.2**

### Property 2: Rendered output contains no reference to the Design_Source's fictional assets

For any `EpisodeJson` and `PageText` value, the rendered page (published or empty) contains no occurrence of `.wav`, `data-src`, `<form`, or any literal episode id/title string from the Design_Source's hard-coded episode list.

**Validates: Requirements 1.3, 2.6**

### Property 3: Every Episode_JSON and Brand value is escaped and never becomes executable markup

For any `EpisodeJson` value (including adversarial strings containing `<script>`, quotes, and ampersands) and any `Brand`/`PageText` value, every `title`, `script`, `generatedFor`, `outletName`, `tagline` and `frequencyLabel` value appears in the output only in its HTML-escaped form, the output contains no `<script` substring originating from those values, and the output contains no `on\w+=` attribute whose value originates from those fields.

**Validates: Requirements 5.6, 5.7, 2.4**

### Property 4: The Shared_Player precedes the Transcript in document order

For any published `EpisodeJson`, the index of the single `<audio` tag is lower than the index of the first story heading in the Transcript region, and the Transmission_Log and every story heading/`<p>` pair appear between the page's `<main>` and `</main>` tags (amended by `episode-archive` 18.24: the player is the fixed bottom bar, which precedes the Transcript in document order but is not required to sit inside `<main>`).

**Validates: Requirements 6.3**

### Property 5: Empty frequency label removes the frequency element and its container

For any `Brand` value, if `frequencyLabel` is the empty string then the rendered page (published or empty) contains no frequency-label element, no fictional marker, no frequency container, and no empty or hidden placeholder in their place; if `frequencyLabel` is non-empty, the rendered page contains that escaped value only in frequency containers, each with the fictional marker (amended by `episode-archive` 18.11 and 21.2: the label appears in the top bar, the hero pill and the player bar label, so "exactly once" no longer applies).

**Validates: Requirements 3.5**

### Property 6: Empty state keeps Brand_Text and omits playable content

For any `PageText` value, `renderPage({ kind: "empty" }, text)` contains the escaped `outletName` in the pill, an `<h1>` built from `brand.title`, contains the escaped `emptyStateMessage`, and contains no `<audio`, no Ticker markup, and no story heading.

**Validates: Requirements 9.2, 9.3**

### Property 7: Unknown and traversal-like request paths never escape the fixed route table

For any request path string (including `..`-segments, encoded slashes, and query strings appended to known or unknown paths), routing by that path either matches one of the five fixed routes (`/`, `/episode.json`, `/episode.mp3`, `/signal.css`, `/player.js`, `/healthz`) exactly and ignores any query string, or the handler responds with status 404 and a JSON body containing a stable `error` code, and no file outside `dataDir`/`assetDir`'s two fixed files is ever opened.

**Validates: Requirements 4.5, 4.7, 4.8**

### Property 8: Progress-to-display mappings are total and monotonic

For any progress value clamped to `[0, 1]`, `progressToNeedleDegrees`, `progressToKnobDegrees` and `progressToOdometer` return a defined, finite value; increasing progress never decreases the odometer value; and the same numeric result is returned regardless of whether the reduced-motion branch or the animated branch calls the function (the functions take no motion-preference input, so Requirement 8.1's "no animated transition" is purely a CSS/scheduling concern layered on top of this identical numeric result).

**Validates: Requirements 7.6, 8.1**

### Property 9: Time formatting and seek mapping round-trip correctly

For any non-negative `durationSeconds` and any `value` in `[0, max]`, `seekValueToCurrentTime(value, max, durationSeconds)` returns a number in `[0, durationSeconds]` proportional to `value / max`; and for any non-negative `elapsedSeconds <= totalSeconds`, `formatValueText(elapsedSeconds, totalSeconds)` contains both `formatTime(elapsedSeconds)` and `formatTime(totalSeconds)` as substrings.

**Validates: Requirements 6.7, 7.3, 7.5**

## Property Reflection

- Properties 1 and 6 both constrain structural shape (published vs. empty); kept separate because they assert different, non-overlapping element sets rather than the same invariant on different inputs — merging would require a branch inside the property body, which the "for all" statement is meant to avoid.
- Property 1 already subsumes the narrower "exactly one `<audio>`" (1.2) and "one ticker entry per story" (2.3) claims, so no separate properties were written for those criteria.
- Property 3 subsumes the escaping half of 2.4 (`generatedFor` appears escaped); Property 1 and the route/empty-state tests cover the rest of 2.4 (that it is shown at all), so 2.4 is not a fourth standalone property.
- Property 7 merges Requirements 4.5, 4.7 and 4.8: "unknown path → 404" (4.5), "query string ignored / URL never becomes a file path" (4.7), and "the Design_Source's fictional files are never served" (4.8, used as seed/example cases of "unknown path") are the same underlying claim about the fixed route table, generalized over the input path string.
- Property 8 folds Requirement 8.1's "no animated transition" claim into the same mapping-function property as 7.6, since both requirements are satisfied by the same pure functions being total and motion-preference-independent; the CSS transition itself is not something this test suite can observe, so no second property was written for it.
- Property 9 merges 6.7 (aria-valuetext text), 7.3 (seek max from duration) and 7.5 (seek → currentTime) because all three are different views of one time/position conversion; testing the underlying pure functions once covers all three acceptance criteria.
- Requirement 5.2 (Episode_Facts + Transcript heading/script text) is covered by Properties 1 and 3 together (structural heading count plus escaped content presence) and was not given its own property.
- Requirement 6.13 (Ticker `aria-hidden`) is a constant attribute on fixed wrapper markup, independent of any generated input; it is checked once in an example test rather than folded into a property, since asserting a constant across 100 random inputs adds no coverage beyond one run.

## Error Handling

- **Episode load failure** (`loadEpisode` returns `no-episode` / `invalid-field` / `empty-mp3`): unchanged from the current `root.ts` — serve the empty-state page with status 200 and log `kind`/`field` only, never the parse message (Requirement 9.4).
- **Asset read failure** (`assets.ts` route): `open`/`stat` failure other than "file does not exist" returns `{ status: 500, body: { error: 'asset-unreadable' } }`; a genuinely missing asset file is a deployment error, not a user-facing 404, so it also maps to 500 rather than 404, keeping the fixed-route/unknown-path distinction in Property 7 clean (a *known* route whose file is missing is a 500, an *unknown* route is a 404). Other routes are unaffected since each route function is independent and `handler.ts`'s try/catch around route dispatch already isolates failures per request.
- **Unknown or malformed path** (including traversal attempts, encoded characters, extra query strings): falls through the fixed `ROUTES` lookup to the existing `notFound` route, status 404, stable `{ error: 'not-found' }` body — no new error path, just a larger fixed route table (two more entries) to miss against.
- **Player_Script runtime errors**: caught at the script's own top-level setup (`try { enhance() } catch { /* leave native controls visible */ }`), per Requirement 5.3/5.4; no server involvement, so no `Result` type crosses this boundary — it is a browser-only concern.
- **`play()` promise rejection**: handled inside `player.js` by catching the rejected promise and rendering a text message in the player area, per Requirement 7.2; again browser-only. The message persists until the user takes another action (for example activating the play control again); no timer or timeout clears it. The native `<audio controls>` stay available throughout.

## Testing Strategy

**Unit tests** (new or extended, Vitest):
- `render.test.ts`: extend existing example tests for the new Decorative_Layer/Ticker/Brand_Text markup, the XSS example from Requirement 13.2 (`<script>alert(1)</script>` story script never becomes an executable script element), and the fixed deny-list check from Requirement 13.3 (no `.wav`, `data-src`, `<form`, no `http://`/`https://` reference to an external host).
- `routes/assets.test.ts`: one example test per Asset_Route for 200 + content type + `ETag` + `Content-Length`, 304 on matching `If-None-Match`, `HEAD` with no body, 404 for `/campus-signal/index.html` and `/../package.json`-style paths, and a simulated read failure returning 500 (Requirement 13.4, 4.6).
- `read-only.test.ts` (existing import-boundary test): extend its module list to include `routes/assets.ts` and `player/progress.ts`, asserting they still import nothing from `src/ingest`, `src/summarize`, `src/tts`, `src/select`, `src/ground`, `src/length`, `src/pipeline` (Requirement 13.5, 11.5).
- A fixed-value accessibility check: compute the WCAG contrast ratio for the two color pairs named in the design (body text vs. background, ticker text vs. ticker background) using the literal hex values in `signal.css`, asserting each is ≥ 4.5:1 (Requirement 6.10). This is one calculation over fixed constants, not a generator-based property, since the colors are config/CSS values, not request input.
- A static source-text scan test over `src/web/assets/player.js`: asserts the file's text contains none of `eval(`, `new Function(`, `document.write(`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, and contains no bare top-level `var`/`let`/`const` outside the wrapping IIFE (Requirement 5.5, 7.9, 7.11).
- A handful of scripted-behavior example tests for `player.js` using `jsdom` + a stub `<audio>` element: play/pause toggling (7.1), rejected `play()` promise (7.2: message stays after fake timers advance well past any timeout, native controls remain, message clears only on the next user action), `ended` event resets state (7.7), no-op with zero `<audio>` elements (7.8), reduced-motion branch applied without reload (8.2), no `requestAnimationFrame` scheduled while hidden or paused (8.3), decorative element pause via a mocked `IntersectionObserver` (8.4), and that `play()` is never called before a user click (7.10).
- A byte-budget example test: render one representative five-story episode (realistic title/script lengths drawn from `content/fixtures/`) plus the actual `signal.css` and `player.js` file sizes, and assert the combined size is at most 150 KB before compression (Requirement 8.9).

**Property tests** (fast-check, `src/web/*.property.test.ts`, minimum 100 runs each, tagged with the property number and text from this document):
- Extend `render.property.test.ts` for Properties 1, 2, 3, 4, 5, 6 above, generating `EpisodeJson` (reusing the existing hostile-string arbitraries) and `Brand`/`PageText` values (including empty and non-empty `frequencyLabel`).
- New `routes/route-safety.property.test.ts` for Property 7, generating path strings (mixing the five known routes, `..`/`%2e%2e` segments, arbitrary query strings, and random unknown paths) and asserting the handler never reads a file outside the two fixed asset files or `dataDir`'s two fixed files, always returning either an exact-route result or a 404 with a stable error code.
- New `player/progress.property.test.ts` for Properties 8 and 9, exercising `progressToNeedleDegrees`, `progressToKnobDegrees`, `progressToOdometer`, `formatTime`, `formatValueText`, and `seekValueToCurrentTime` with `fc.float`/`fc.integer` generators across their documented domains (including out-of-range inputs, to confirm clamping).

**Not property-tested** (per the PBT applicability assessment above): Requirements 2.1/2.2/2.7 (fixed deny-list/removed-section checks — example tests), 3.1–3.3 (config/source-text structure — example/static checks), 4.1–4.4/4.9 (fixed, small route set — example tests mirroring the existing `episode-mp3`/`episode-json` route tests), 5.3–5.5 (script failure/static-scan — example tests), 6.1/6.4–6.6/6.8/6.13 (fixed markup/attributes — example tests), 7.1/7.2/7.4/7.7–7.11 (small finite state machines or static scans — example tests with mocks/fake timers), 8.2–8.6/8.9 (scripted scenarios, static scans, or one fixed-size budget check — example tests), 9.1/9.4/9.5 (small number of load-error/route scenarios already mirrored by `handler.test.ts`'s existing pattern — example tests), 6.9/6.11/6.12/8.7/8.8 (require real browser layout, timing, or visual judgment — out of scope for this automated suite; left as manual/listen-and-look checks per product.md's existing listen-check precedent), 10.*/11.*/12.* (process, architecture and documentation requirements — enforced by code review and the existing import-boundary test, not by new tests).

All new and existing tests continue to run with no real network access (`test/helpers/no-network.ts`) and reuse the existing test MP3 builder helper for any route test that needs a Published_Episode on disk (Requirement 13.8).
