# Requirements Document

## Introduction

For the Kiroween (Halloween) focus, the neutral campus briefing is replaced by "Bunker B-12", a 1950s retro-futuristic radio news bulletin heard through a damaged AM radio during a nuclear war. The spoken words stay the grounded news script. The theme comes from three places: fixed intro and outro lines, a spoken date line per story, and (Seed engine only) a sound and voice direction wrapped around the script. The campus is City College of New York, fed by four feeds that include a student magazine.

Decisions recorded here:
- Attribution: the intro says the news is "from around City College" and no template text names an outlet. Stories are not attributed to the college or to any outlet unless the article text itself attributes a specific claim. This keeps student-magazine stories from being presented as college statements.
- Dates: the pipeline, not the LLM, speaks each story's date, as template text.
- Voice: `SEED_TTS_VOICE` stays at its default (empty, no `voice` field sent). The user chose the default voice.

## Glossary

- **Pipeline**: The batch build in `src/pipeline/run.ts`.
- **Assembler**: `src/publish/assemble.ts`, which builds the intro, date lines and outro and joins the script.
- **Story_Script**: The LLM-written, grounded text for one story. Stored in `episode.json` unchanged.
- **Dateline**: Template text "<Month> <ordinal day>." (for example "November twenty-sixth.") spoken before each Story_Script, built from the item's `pubDate` in the campus time zone.
- **Spoken_Script**: The assembled text: intro, then Dateline plus Story_Script for each story, then outro.
- **Style_Direction**: Fixed text describing the Bunker B-12 sound design and announcer voice, stored as named config text.
- **Seed_Adapter**: `createSeedAdapter` in `src/tts/seed.ts`.
- **Piper_Adapter**: The Piper TTS adapter in `src/tts/tts.ts`.
- **Grounding_Check**: `checkGrounding` in `src/ground/ground.ts`. It checks numbers, number words, dates, weekdays, month names and capitalized-word runs in a Story_Script against the source text. It does not check other words.

## Requirements

### Requirement 1: Show intro and outro

**User Story:** As a listener, I want the briefing to open and close as the Bunker B-12 radio show, so that the Halloween theme is clear from the first and last seconds.

#### Acceptance Criteria

1. THE Assembler SHALL build an intro that begins "Attention, City College students! This is Bunker B-12, bringing you the latest news from around City College!"
2. THE Assembler SHALL end the Spoken_Script with the outro "Study hard, students. Those sirens are only a drill... probably. This has been Bunker B-12. Stay curious. Stay safe. Stay... underground."
3. THE Assembler SHALL take the campus short name used in the intro from `src/config/`.
4. THE Assembler SHALL NOT name any outlet in the intro or outro.
5. WHEN fewer than 3 stories survive, THE Assembler SHALL add the sentence "It is a short briefing today, with <one story | two stories>." after the intro line.
6. WHEN the Selector widened the story window, THE Assembler SHALL add the sentence listing the covered dates after the intro line.
7. WHEN 3 stories survive and the window was not widened, THE Assembler SHALL add no sentence after the intro line.

### Requirement 2: Per-story date line

**User Story:** As a listener, I want each story to open with its date, so that I know when it happened without the intro carrying every date.

#### Acceptance Criteria

1. THE Pipeline SHALL place a Dateline before each Story_Script in the Spoken_Script.
2. THE Pipeline SHALL build each Dateline from the item's `pubDate` in `CAMPUS_TIMEZONE`, with the month name and the day spoken as an ordinal word.
3. THE Pipeline SHALL run the Grounding_Check on the Story_Script only, before the Dateline is added.
4. THE Pipeline SHALL store the Story_Script in `episode.json` without the Dateline.

### Requirement 3: Dramatic story phrasing

**User Story:** As a listener, I want punchy, dramatic radio phrasing in each story, so that the stories fit the show.

#### Acceptance Criteria

1. THE summarizer prompt SHALL instruct the LLM to write short, dramatic radio-announcer sentences.
2. THE summarizer prompt SHALL instruct the LLM to use only facts, names, numbers and dates that appear in the supplied article material.
3. THE summarizer prompt SHALL instruct the LLM not to state the date, the outlet name or a lead-in such as "Here is".
4. THE summarizer prompt SHALL instruct the LLM not to add sound effects, stage directions or theme jokes to the story text.
5. THE summarizer prompt text SHALL live in `src/summarize/prompt.ts`.

### Requirement 4: Seed voice direction

**User Story:** As a listener, I want the Seed voice to sound like the damaged AM radio announcer, so that the audio carries the theme.

#### Acceptance Criteria

1. WHEN the Seed_Adapter sends a request, THE Seed_Adapter SHALL set `input` to the Style_Direction, then `Announcer: "<Spoken_Script>"`, then the ending direction line, separated by blank lines.
2. THE Seed_Adapter SHALL collapse the whitespace of the Spoken_Script to single spaces inside the `Announcer:` line and SHALL NOT change any word of it.
3. WHEN the Piper_Adapter synthesizes, THE Piper_Adapter SHALL receive the Spoken_Script only, with no Style_Direction.
4. THE Style_Direction and the ending direction line SHALL be named exports in `src/config/` as text, and SHALL NOT contain announcer words.
5. THE Seed_Adapter SHALL send no `voice` field WHILE `SEED_TTS_VOICE` is empty.

### Requirement 5: Length rules

**User Story:** As the project owner, I want the length rules to keep holding, so that the briefing stays between 60 and 120 seconds.

#### Acceptance Criteria

1. THE Pipeline SHALL count Dateline words, intro words, outro words and Story_Script words in the Spoken_Script length check.
2. THE `src/config/` file SHALL define the intro length, outro length, Dateline length and per-story word targets so that the worst-case Spoken_Script for each story count is at most `LENGTH_BUDGET_WORDS` for that count.
3. THE `LENGTH_BUDGET_WORDS` values SHALL NOT exceed 300 words.
4. WHEN the Spoken_Script has fewer than `MIN_SCRIPT_WORDS` words or more than the budget for its story count, THE Pipeline SHALL publish nothing.

### Requirement 6: Steering files

**User Story:** As the project owner, I want the Halloween focus recorded in the steering files, so that later work follows the theme.

#### Acceptance Criteria

1. THE `product.md` file SHALL replace "neutral tone" with the Bunker B-12 tone.
2. THE `product.md` file SHALL replace the phone-speaker intelligibility rule with a rule that the announcer's voice stays audible over loud background noise.
3. THE `product.md` file SHALL keep the rules on no invented facts, 60 to 120 seconds, and batch-only TTS.
4. THE `product.md` file SHALL state that `SEED_TTS_VOICE` stays at its default by user choice.
5. THE `product.md` file SHALL record the risk that Seed treats the whole input as a generation prompt and may paraphrase the script or read the directions aloud, and SHALL name a manual listen check after each build as the mitigation.
6. THE `tech.md` file SHALL be edited only where it conflicts with the Seed input wrapper or the phone-speaker listening requirement.

### Requirement 7: Tests

**User Story:** As a developer, I want tests that cover the new behavior, so that the theme cannot silently change the spoken words.

#### Acceptance Criteria

1. THE test suite SHALL assert that the Seed_Adapter request `input` contains the Style_Direction and the exact Spoken_Script, using a fake `SpeechClient`.
2. THE test suite SHALL assert that the Piper_Adapter receives no Style_Direction.
3. THE test suite SHALL assert the new intro, outro, Dateline and word-count behavior.
4. THE test suite SHALL make no network call and SHALL NOT import `@openrouter/sdk`.
