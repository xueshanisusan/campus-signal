# Implementation Plan: campus-signal-frontend

## Overview

Implementation language is TypeScript (Node 22, ESM), as used in the design. The plan replaces the placeholder page in `src/web/render.ts` with the Bunker B-12 design, adds two fixed Asset_Routes (`/signal.css`, `/player.js`), and ships a hand-written `player.js` whose numeric logic is mirrored from a tested pure module (`src/web/player/progress.ts`). No runtime dependency is added. Design decisions D1 to D6 are treated as adopted.

## Tasks

- [x] 1. Extend Web_Config with Brand_Text and asset settings
  - In `src/config/index.ts`, add the `Brand` type and the named constants `BRAND_TAGLINE` and `BRAND_FREQUENCY_LABEL = ""`, each with a JSDoc comment stating its unit.
  - `BRAND_TAGLINE` holds placeholder text with a comment marking it as awaiting product-owner wording (it may refer to the Bunker B-12 tone and must not name an outlet). `Brand.frequencyLabel` defaults to the empty string from `BRAND_FREQUENCY_LABEL`.
  - Add the `ExtraSection` type (`heading: string`, `paragraphs: readonly string[]`, plain text only, never a form).
  - Extend `WebConfig` / `WEB_CONFIG` with `brand`, `extraSections` (empty list by default, so no Broadcast Team, specs or testimonial section appears), `assetDir` (default `src/web/assets`, overridable for tests like `dataDir`) and `assetCacheMaxAgeSeconds`; build `brand.outletName` from `CAMPUS_NAME`.
  - Update `src/config/web-config.test.ts` for the new fields, including `extraSections` defaulting to an empty list.
  - _Requirements: 2.2, 3.1, 3.4, 3.5, 4.4, 11.1_

- [x] 2. Implement the pure player math module
  - [x] 2.1 Create `src/web/player/progress.ts`
    - Export `progressToNeedleDegrees`, `progressToKnobDegrees`, `progressToOdometer`, `formatTime`, `formatValueText`, `seekValueToCurrentTime`.
    - All functions total, clamping out-of-range and non-finite input; no I/O, no DOM, no clock, named exports only.
    - _Requirements: 6.7, 7.3, 7.5, 7.6, 11.3, 11.8_

  - [x] 2.2 Write property test for progress mappings
    - Create `src/web/player/progress.property.test.ts`, at least 100 runs.
    - **Property 8: Progress-to-display mappings are total and monotonic**
    - **Validates: Requirements 7.6, 8.1, 13.7**

  - [x] 2.3 Write property test for time formatting and seek mapping
    - Add to `src/web/player/progress.property.test.ts`, at least 100 runs.
    - **Property 9: Time formatting and seek mapping round-trip correctly**
    - **Validates: Requirements 6.7, 7.3, 7.5, 13.7**

- [x] 3. Create the static Frontend files in `src/web/assets/`
  - [x] 3.1 Write `src/web/assets/signal.css`
    - Trim the `<style>` block of `campus-signal/index.html`: keep color tokens, dashboard, ticker and player styling; delete sign-up and episode-list selectors. Leave the team, testimonial and specs selectors removed; style config-filled `extraSections` with one generic section class (heading and paragraphs) instead.
    - System font stacks only, no `@font-face`, no external `url()`; visible focus style on every focusable element; no horizontal scroll at 320 px.
    - `prefers-reduced-motion: reduce` stops ticker scrolling and removes needle and knob transitions.
    - Ticker and body text colors keep a contrast ratio of at least 4.5:1.
    - _Requirements: 2.2, 6.9, 6.10, 6.12, 8.1, 8.5, 8.6, 8.9_

  - [x] 3.2 Write `src/web/assets/player.js`
    - Plain dependency-free JavaScript in one IIFE (no globals). Do nothing if the page has no `<audio>`.
    - Build native `<button>` and `<input type="range">` controls with accessible names; update `aria-label` or `aria-pressed` on play or pause; set `aria-valuetext` from elapsed and total time.
    - Hide the native `controls` only after set-up succeeds; restore them if set-up throws. If `play()` rejects, show a text message in the player area and keep the native controls available; the message stays until the next user action (for example activating the play control again) and is never cleared by a timer or timeout. Never start audio without a user action.
    - Mirror the logic of `src/web/player/progress.ts` for needle, knob, odometer and time display. Handle `loadedmetadata`, `timeupdate`, `ended` and seek input.
    - Run `requestAnimationFrame` only while the page is visible and the audio is playing; pause decorative animation off-screen with `IntersectionObserver`; react to `matchMedia('(prefers-reduced-motion: reduce)')` changes.
    - No `eval`, `new Function`, `document.write`, `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, or `innerHTML` assignment from episode data.
    - _Requirements: 5.3, 5.4, 5.5, 6.5, 6.6, 6.7, 7.1 to 7.11, 8.2, 8.3, 8.4_

- [x] 4. Rewrite the page renderer
  - [x] 4.1 Rewrite `renderPage` in `src/web/render.ts`
    - Add `Brand`, `ExtraSection`, `PageText` (including `extraSections`), `RenderInput` types; `renderPage(input, text)` stays pure and returns a string. Template text and Brand_Text arrive as arguments, with no campus-specific literal in the source.
    - Published page: `lang="en"`, non-empty `<title>`, one `<h1>` (outlet name), `aria-hidden` Decorative_Layer outside `<main>`, `aria-hidden` Ticker with one entry per story title, then inside one `<main>` the single `<audio controls preload="metadata" aria-label src="/episode.mp3">`, Episode_Facts with `generatedFor`, and one `<h2>` plus script paragraph per story. Link `/signal.css` and `/player.js`.
    - When `frequencyLabel` is empty, omit the frequency element AND its container from the DOM; emit no empty or hidden placeholder in their place.
    - Render each `PageText.extraSections` entry (escaped `<h2>` plus paragraphs, generic section markup, never a form) after the Transcript, inside `<main>`. With the default empty list, no such section is emitted.
    - Render no phone number anywhere on the page, and render the Transcript as always-visible text, never inside a `<details>` or other disclosure element.
    - Empty state: Brand_Text, Empty_State_Message and an idle Decorative_Layer; no `<audio>`, controls, Ticker or Transcript.
    - Escape every Episode_JSON and Brand_Text value; no `<form>`, no inline event handlers, no `.wav`, no `data-src`, no external URL, no inline script from episode data.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1 to 2.4, 2.6 to 2.9, 3.2, 3.3, 3.4, 3.5, 5.1, 5.2, 5.6, 5.7, 6.1 to 6.4, 6.13, 9.1 to 9.3, 11.3_

  - [x] 4.2 Update `src/web/routes/root.ts` to build `PageText` from `ctx.config.brand` and `ctx.config.extraSections`
    - Keep load failures mapped to the empty state, set `Content-Length`, keep `HEAD` handling, and re-read the episode on every request.
    - _Requirements: 1.5, 1.6, 9.1, 9.4, 9.5_

  - [x] 4.3 Update and extend `src/web/render.test.ts` and `src/web/render.property.test.ts` for the new output
    - Fix existing assertions that depend on the placeholder markup.
    - Add examples: `<script>alert(1)</script>` in a script yields no executable script element; page has no `.wav`, `data-src`, `<form`, `http://` or `https://`; empty state has the Empty_State_Message and no `<audio>`; Ticker is `aria-hidden`; Decorative_Layer is `aria-hidden`.
    - Add assertions that the rendered page (published and empty state) contains no phone number (no `tel:` link and no phone-number-like digit pattern such as `\d{3}[-. ]\d{3,4}[-. ]\d{4}`), and that the Transcript is not inside a `<details>` element (no `<details` in the page and every story `<h2>` is a descendant of `<main>` only).
    - Update `src/web/handler.test.ts` if it asserts the old page.
    - _Requirements: 2.8, 2.9, 13.2, 13.3, 13.6, 6.4, 6.13_

  - [x] 4.4 Write property test for published page structure
    - New file `src/web/render.structure.property.test.ts`, at least 100 runs.
    - **Property 1: Published page has fixed structural shape regardless of episode content**
    - **Validates: Requirements 1.2, 1.4, 2.3, 6.2, 13.1**

  - [x] 4.5 Write property test for absence of fictional assets
    - New file `src/web/render.assets.property.test.ts`, at least 100 runs.
    - **Property 2: Rendered output contains no reference to the Design_Source's fictional assets**
    - **Validates: Requirements 1.3, 2.6, 13.3**

  - [x] 4.6 Write property test for escaping
    - New file `src/web/render.escape.property.test.ts`, at least 100 runs, using hostile strings.
    - **Property 3: Every Episode_JSON and Brand value is escaped and never becomes executable markup**
    - **Validates: Requirements 2.4, 5.6, 5.7, 13.1**

  - [x] 4.7 Write property test for document order
    - New file `src/web/render.order.property.test.ts`, at least 100 runs.
    - **Property 4: Audio precedes the Transcript inside one `<main>`**
    - **Validates: Requirements 6.3**

  - [x] 4.8 Write property test for the frequency label
    - New file `src/web/render.brand.property.test.ts`, at least 100 runs.
    - Empty label: assert no frequency element, no frequency container, and no empty or hidden placeholder remains. Non-empty label: assert the escaped value appears exactly once, inside the frequency container.
    - **Property 5: Empty frequency label removes the frequency element and its container**
    - **Validates: Requirements 3.5**

  - [x] 4.9 Write property test for the empty state
    - New file `src/web/render.empty.property.test.ts`, at least 100 runs.
    - **Property 6: Empty state keeps Brand_Text and omits playable content**
    - **Validates: Requirements 9.2, 9.3**

- [x] 5. Add fixed Asset_Routes
  - [x] 5.1 Create `src/web/routes/assets.ts` and register the routes in `src/web/handler.ts`
    - `asset(route)` follows the `episode-mp3.ts` pattern: fixed file path from `WEB_CONFIG.assetDir`, 200 with `Content-Type`, `Content-Length`, strong `ETag`, `Cache-Control: max-age` from `assetCacheMaxAgeSeconds`, 304 on matching `If-None-Match`, `HEAD` without body.
    - Read files through one loader returning `Result`; an unreadable or missing file returns 500 `{ error: 'asset-unreadable' }` and does not affect other routes. Register `/signal.css` and `/player.js` as literal keys; the request URL is never used to build a path.
    - Read only; no writes to the Data_Dir or Asset_Dir.
    - _Requirements: 4.1 to 4.9, 11.4, 11.6, 11.9_

  - [x] 5.2 Write route tests in `src/web/routes/assets.test.ts`
    - Ephemeral port: each Asset_Route for 200, content type, `ETag`, `Content-Length`, 304, `HEAD`; 404 for `/campus-signal/index.html`, `/../package.json`, `/serve.py`, `/audio/x.wav`; 500 on a simulated unreadable asset while `/healthz` still works; changed file bytes yield a new `ETag`.
    - No real network; use the existing test MP3 builder helper where an episode is needed.
    - _Requirements: 4.2 to 4.9, 13.4, 13.8_

  - [x] 5.3 Write property test for route safety
    - New file `src/web/routes/route-safety.property.test.ts`, at least 100 runs, over generated paths with `..`, encoded segments and query strings.
    - **Property 7: Unknown and traversal-like request paths never escape the fixed route table**
    - **Validates: Requirements 4.5, 4.7, 4.8**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Verify static assets and the player script
  - [x] 7.1 Add `src/web/assets/player.static.test.ts`
    - Scan `player.js` text: none of `eval(`, `new Function(`, `document.write(`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `innerHTML =`; no top-level declaration outside the IIFE.
    - Scan `signal.css` and the rendered page for `@font-face`, external `url(`, `http://`, `https://`; assert no `tabindex` above 0.
    - _Requirements: 5.5, 7.9, 7.11, 8.5, 8.6, 6.8_

  - [x] 7.2 Add a contrast and size-budget test in `src/web/assets/signal.budget.test.ts`
    - Compute WCAG contrast for the body-text and Ticker color pairs from the literal hex values in `signal.css` (at least 4.5:1).
    - Render a five-story episode from fixture-like text and assert HTML + `signal.css` + `player.js` total at most 150 KB.
    - _Requirements: 6.10, 8.9_

  - [x] 7.3 Add behavior tests for `player.js` in `src/web/assets/player.behavior.test.ts`
    - Use a stub `<audio>` and a DOM environment (adding `jsdom` as a devDependency only, and only if the user accepts it; otherwise implement with a minimal hand-written DOM stub).
    - Cover play/pause toggle, rejected `play()` (message shown, native controls remain), a fake-timer test that the rejected-`play()` message is still visible after advancing timers well past any timeout and clears only on the next user action, `ended` reset, no-op without `<audio>`, native controls restored when set-up throws, reduced-motion change, no `requestAnimationFrame` while hidden or paused, no `play()` before a click.
    - _Requirements: 5.4, 7.1, 7.2, 7.7, 7.8, 7.10, 8.2, 8.3, 8.4_

- [x] 8. Extend the import-boundary test
  - Update `src/web/read-only.test.ts` to cover `routes/assets.ts`, `player/progress.ts` and `render.ts`: none import from `src/ingest`, `src/summarize`, `src/tts`, `src/select`, `src/ground`, `src/length`, `src/pipeline`; confirm `package.json` gains no runtime dependency.
  - _Requirements: 11.5, 11.6, 11.7, 13.5_

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Requirement 12 (amending the `web-player` spec) and Requirement 10 (decisions D1 to D6 recorded in the design) are document changes, so they have no coding task here. Update the `web-player` spec by hand.
- Requirements 6.9, 6.11, 6.12, 8.7 and 8.8 need a real browser and are left to manual checks.
- `campus-signal/` stays in place as a design reference and is never served (design D4). Requirement 11.2 asks for it to be removed or archived outside the Asset_Dir, so decide on that separately.
- Property tests validate universal correctness properties; unit tests validate examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "4.1", "5.1"] },
    { "id": 3, "tasks": ["2.3", "4.2", "4.3", "5.2", "5.3"] },
    { "id": 4, "tasks": ["4.4", "4.5", "4.6", "4.7", "4.8", "4.9"] },
    { "id": 5, "tasks": ["6"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3", "8"] },
    { "id": 7, "tasks": ["9"] }
  ]
}
```
