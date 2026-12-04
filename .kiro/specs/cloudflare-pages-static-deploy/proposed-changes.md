# Proposed Changes (not applied)

This file lists steering and spec changes that the `cloudflare-pages-static-deploy` spec needs. **Nothing here has been applied.** The steering files (`.kiro/steering/*.md`, `AGENTS.md`) and the earlier specs are unchanged. The owner approves each item before anyone edits those files (Requirement 16.1, 16.2).

Items that depend on an Open Question in `requirements.md` are marked **Blocked** and stay wording-only until the owner answers.

## 1. `tech.md` changes (Requirement 16.1)

### 1.1 `Decided` section, storage line

Current text:

> Episode and story metadata as JSON on local disk. MP3s on local disk, served by the same service as the player and the episode JSON. No database, no object storage, no bucket policy in v1.

Proposed text:

> Episode and story metadata as JSON on local disk. MP3s on local disk. In production the player, the episode JSON and the MP3s are served as static files by Cloudflare Pages from a directory built by `npm run build-static`. For local preview, the same service (`npm start`) serves them. No database, no object storage, no bucket policy in v1.

Reason: the current sentence says the player, JSON and MP3 come from one service. On Pages, a static host serves them, and the Node service is only the local preview.

### 1.2 `Decided` section, one new bullet after the Twilio bullet

Proposed new bullet:

> Production hosting: Cloudflare Pages, static files only. `scripts/build-static-site.ts` (`npm run build-static`) reads the Data_Dir and writes `dist/`; it makes no network, LLM or TTS call and runs no Pages Function. The batch job `scripts/build-briefing.ts` never runs inside a Cloudflare build. The Web_Service (`npm start`) remains for local preview.

### 1.3 `Decided` section, "One deployable service" line

Current text:

> One deployable service; one cron entry point (`scripts/build-briefing.ts`).

Proposed text:

> One deployable (the static site on Cloudflare Pages in production, the Node service for local preview); one cron entry point (`scripts/build-briefing.ts`).

**Blocked** on Open Question 1 (phone webhook). If the owner picks a separate webhook host (option b), "One deployable" needs a different edit. Apply 1.3 only after that answer, or apply it as written if the phone line is dropped or uses a Twilio-hosted TwiML response (options c, d).

### 1.4 `Why` section, one new bullet

Proposed new bullet:

> - **Static export over a server on Pages.** Pages runs no process, and the player needs only five small files per episode. A build step that turns the published files into `dist/` keeps the "no request-time work" rule: no TTS or LLM call, no Pages Function.

### 1.5 `Forbidden` section

No change proposed. `dist/` contains no Pages Function, so "No queue or broker" and "No audio streaming" still hold.

### 1.6 Deploy dependency line

**Blocked** on Open Question 2. If the owner picks direct upload with `wrangler`, `tech.md` needs a line saying why the existing stack cannot upload to Pages (Requirement 12.6), added before `wrangler` goes into `package.json`. No line is proposed now, since no dependency is decided.

## 2. `structure.md` changes (Requirement 16.2)

### 2.1 `Shape` section

Current text:

> ingest → summarize → tts → publish → (telephony reads publish, never the reverse)

Proposed addition after that line:

> The web layer (`src/web/`) and the static site builder (`src/web/site/`, run by `scripts/build-static-site.ts`) are readers of publish. Neither imports ingest, summarize, tts, select, ground, length or pipeline.

### 2.2 Layout and rules

Proposed new rule bullets under `## Rules`:

> - **Static site builder.** `src/web/site/` holds the planner, headers renderer, digest, verifier, reader and writer. `scripts/build-static-site.ts` is its entry point (`npm run build-static`). Pure modules (`plan.ts`, `headers-file.ts`, `digest.ts`, `verify.ts`, `site-dir-guard.ts`) do no I/O; only `read-input.ts` and `write-site.ts` touch the disk.
> - **Build output.** `dist/` (or `SITE_OUT_DIR`) is generated output, git-ignored, and never edited by hand. Do not read `data/` or `dist/` in tests; use temporary directories.

### 2.3 `Pure cores` line

Optional. The current line names `summarize/length.ts`, `summarize/select.ts` and `ingest/normalize.ts`. Proposed addition: "`web/site/plan.ts`, `web/site/headers-file.ts` and `web/site/digest.ts` are pure too, and are property-test targets." The owner may skip this one.

## 3. Other steering files (flagged, not part of Requirement 16)

These statements also mention the single service. They are listed so the owner can decide; the spec does not require them.

| File | Text | Suggested change |
| --- | --- | --- |
| `product.md`, "Delivery surfaces (decided)" | "Both read the same MP3 and episode JSON from one service." | "Both read the same MP3 and episode JSON. In production they come from the Pages static site; the phone path depends on Open Question 1." **Blocked** on Open Question 1 and 5. |
| `AGENTS.md`, Commands | Lists `npm start` only. | Add `npm run build-static   # write dist/ for Cloudflare Pages`. |
| `AGENTS.md`, Hard rules | "phone path and web player only serve the published file" | No change; still true. |

## 4. Repository change that needs no approval (Requirement 16.3)

Add `dist/`, `.dist.tmp-*` and `.dist.old-*` to `.gitignore`. This is task 8.1 and is not a steering change.

## 5. Spec amendments (Requirement 16.4)

The earlier specs are not edited by this proposal. This table records each criterion whose text changes, with the new text. A line number refers to the file as it is today.

| Spec and criterion | Old text | New text |
| --- | --- | --- |
| `episode-archive` requirements 9.1 (line 191) | THE Web_Service SHALL keep the route table of `campus-signal-frontend` unchanged: `/`, `/episode.json`, `/episode.mp3`, `/healthz`, `/signal.css` and `/player.js`. | THE Web_Service SHALL keep the routes of `campus-signal-frontend`: `/`, `/episode.json`, `/episode.mp3`, `/healthz`, `/signal.css` and `/player.js`, and SHALL add `/episodes/<id>/`, `/episodes/<id>/episode.json` and `/episodes/<id>/episode.mp3`, where `<id>` matches `YYYY-MM-DD` and equals the `id` of a Listed_Episode. The `?episode=<id>` query routes remain. |
| `episode-archive` requirements 10.2 (line 212) | ... whose `href` is `/?episode=<id>` with the Episode_Id ... | ... whose `href` is `/episodes/<id>/` with the Episode_Id, prefixed by the Base_Path ... |
| `episode-archive` requirements 11.1 (line 228) | ... its `src` SHALL be `/episode.mp3` for the Default_Episode and `/episode.mp3?episode=<id>` for a Listed_Episode selected by id. | ... its `src` SHALL be `<Base_Path>/episode.mp3` for the page at the site root and `<Base_Path>/episodes/<id>/episode.mp3` for the page of a Listed_Episode. |
| `episode-archive` requirements 11.4 (line 231) | ... set the audio source to `/episode.mp3?episode=<id>` ... update the browser address to `/?episode=<id>` ... | ... set the audio source to `<Base_Path>/episodes/<id>/episode.mp3` ... update the browser address to `<Base_Path>/episodes/<id>/` ... |
| `episode-archive` requirements 11.9 (line 236) | ... a same-origin `GET` of `/episode.json?episode=<id>` for an id taken from a link on the page. | ... a same-origin `GET` of `<Base_Path>/episodes/<id>/episode.json` for an id taken from a link on the page. |
| `episode-archive` design (route table and URL statements) | Route table unchanged; `episode` query value is the lookup key. | The path form `/episodes/<id>/...` is the primary form, with the id still used only as a lookup key against the Archive_Index and never to build a path from request text. The query form stays as an additional way to reach the same files. |
| `episode-archive` tasks 7.2 and 9.3 (lines 128 and 187) | Describe `<a href="/?episode=<id>">` and `audio.src` `/episode.mp3?episode=<id>`. | Describe the `/episodes/<id>/` and `/episodes/<id>/episode.mp3` forms. These are completed tasks; record the change in the new spec only. |
| `web-player` requirements 1.2 (line 36) | ... `/episode.mp3` for the Default_Episode, or `/episode.mp3?episode=<id>` for a Listed_Episode selected by id. | ... `<Base_Path>/episode.mp3` for the page at the site root, or `<Base_Path>/episodes/<id>/episode.mp3` for a Listed_Episode page. |
| `web-player` design (line 15) | The `<audio>` `src` is `/episode.mp3` for the Default_Episode and `/episode.mp3?episode=<id>` for a Listed_Episode. | The `<audio>` `src` is `<Base_Path>/episode.mp3` at the site root and `<Base_Path>/episodes/<id>/episode.mp3` for a Listed_Episode page. |
| `campus-signal-frontend` requirements 2 (line 46, as amended by `episode-archive` 18.3) | ... one of the values defined in Requirement 11.1 of the `episode-archive` spec (`/episode.mp3` ..., `/episode.mp3?episode=<id>` ...). | ... one of the values defined in Requirement 11.1 of the `episode-archive` spec as amended: `<Base_Path>/episode.mp3` or `<Base_Path>/episodes/<id>/episode.mp3`. |
| `campus-signal-frontend` design (lines 32, 37, 230) | The single `<audio>` `src` is `/episode.mp3` or `/episode.mp3?episode=<id>`; the Player_Script may make a same-origin `GET` of `/episode.json?episode=<id>`; Property 1 names the `?episode=` form. | Use the path forms above. Property 1 allows `/episode.mp3` or `/episodes/<id>/episode.mp3` (with Base_Path). The route table line (32 or 37, "The route table is unchanged") is amended as for `episode-archive` 9.1. |
| `web-player` requirements 3 and `episode-archive` Glossary (Default_Episode) | Default_Episode is the Latest_Pair, else the newest Listed_Episode. | No text change. The Web_Service code did not follow this text for `/`, `/episode.json` and `/episode.mp3` (it used the Latest_Pair only). Task 3.1 aligns the code with the existing text. |

### Statement that remains true (Requirement 16.5)

`episode-archive` requirements, Introduction: "The phone webhook stays out of scope." **This remains true for `cloudflare-pages-static-deploy`.** The spec adds no telephony code and does not choose among the options in Open Question 1. The static site only guarantees that `<Base_Path>/episode.mp3` is always the Default_Episode audio, which is the Stable_Audio_Url that any option can use.

## 6. Approval checklist

| # | Item | Depends on | Status |
| --- | --- | --- | --- |
| 1.1 | `tech.md` storage line | none | Awaiting owner |
| 1.2 | `tech.md` production hosting bullet | none | Awaiting owner |
| 1.3 | `tech.md` "One deployable" line | Open Question 1 | Blocked |
| 1.4 | `tech.md` Why bullet | none | Awaiting owner |
| 1.6 | `tech.md` deploy dependency line | Open Question 2 | Blocked |
| 2.1 to 2.3 | `structure.md` lines | none | Awaiting owner |
| 3 | `product.md` and `AGENTS.md` mentions | Open Questions 1, 5 | Optional, awaiting owner |
| 5 | Spec amendments | none | Recorded here; earlier specs not edited |
