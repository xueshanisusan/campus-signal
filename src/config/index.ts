import { fileURLToPath } from "node:url";

export { SEED_STYLE_DIRECTION, SEED_STYLE_ENDING } from "./seed-style.js";
export { INTRO_HEAD_VARIANTS, OUTRO_VARIANTS } from "./announcer-variants.js";

/** Campus name used in the spoken intro (text). */
export const CAMPUS_NAME = "City College of New York";

/** RSS feed URLs for the campus (URL strings). */
export const FEED_URLS = [
  "https://www.ccny.cuny.edu/news/feed",
  "https://colinpowellschool.ccny.cuny.edu/feed/",
  "https://www.ccnycampus.org/articles?format=rss",
  "https://ssa.ccny.cuny.edu/feed/",
] as const;

/** Campus timezone used to decide what "today" is (IANA timezone name). */
export const CAMPUS_TIMEZONE = "America/New_York";

/** TTS voice id: the Piper voice name, also the model file's base name (text). */
export const VOICE_ID = "en_US-ryan-high";

/** Pause Piper inserts after each sentence (seconds). Piper default is 0.2; 0.7 sounded too slow. */
export const TTS_SENTENCE_SILENCE_SECONDS = 0.3;

/** ffmpeg audio filter chain (-af) giving the radio-style sound for phone speakers (ffmpeg filtergraph text). */
export const TTS_RADIO_FILTER =
  "highpass=f=300,lowpass=f=3400,acompressor=threshold=-18dB:ratio=4,aecho=0.8:0.5:45:0.25,volume=1.3";

/** Supported TTS engines (text identifiers). */
export type TtsEngine = "piper" | "seed";

/** Selected TTS engine: 'piper' (default; tests and local, no credentials) or 'seed' (production). Read from TTS_ENGINE; unset means piper. Left as text so an unknown value is reported by selectTtsAdapter. */
export const TTS_ENGINE: string = process.env.TTS_ENGINE || "piper";

/** Per-engine ffmpeg -af filter chain (ffmpeg filtergraph text). An empty string means no -af argument. */
export const TTS_ENGINE_FILTERS: Record<TtsEngine, string> = {
  piper: TTS_RADIO_FILTER,
  seed: "",
};

/** OpenRouter model id for Seed TTS (text). Override with SEED_TTS_MODEL. */
export const SEED_TTS_MODEL: string = process.env.SEED_TTS_MODEL || "bytedance-seed/seed-audio-1-0";

/**
 * Seed speaker id (text, provider-specific). OPEN QUESTION in product.md: deliberately NOT guessed.
 * Empty by default, meaning no voice is sent; set SEED_TTS_VOICE after the listening test.
 */
export const SEED_TTS_VOICE: string = process.env.SEED_TTS_VOICE ?? "";

/** Timeout for one Seed TTS request (milliseconds). A 1,778-character script took 67.5 s, so 60 s was too short; two attempts must still fit BUILD_BUDGET_SECONDS. */
export const SEED_TTS_TIMEOUT_MS = 120_000;

/** Piper executable, looked up on PATH (command name or absolute path). */
export const PIPER_BINARY = "piper";

/** ffmpeg executable, looked up on PATH (command name or absolute path). */
export const FFMPEG_BINARY = "ffmpeg";

/** Directory holding Piper voice models; the model is `<dir>/<voice id>.onnx` (directory path). */
export const PIPER_VOICE_MODEL_DIR = "models/piper";

/** Speaking rate used to estimate audio length (words per minute). */
export const SPEAKING_RATE_WPM = 150;

/** Short campus name spoken in the intro (text). */
export const CAMPUS_SHORT_NAME = "City College";

/** Story word target for pass 1, any story count (words). */
export const STORY_WORDS_PASS_1 = 80;

/** Story word target in pass 2 when 2 stories survive (words per story). */
export const STORY_WORDS_PASS_2_TWO_STORIES = 110;

/** Story word target in pass 2 when 1 story survives (words). */
export const STORY_WORDS_PASS_2_ONE_STORY = 150;

/** Fixed intro length, base intro line (words). */
export const INTRO_WORDS = 17;

/** Fixed outro length (words). */
export const OUTRO_WORDS = 21;

/** Length of the short-briefing sentence (words). */
export const SHORT_BRIEFING_WORDS = 9;

/** Length of one spoken Dateline, for example "November twenty-sixth." (words per story). */
export const DATELINE_WORDS = 2;

/** Length_Budget: maximum total script words, keyed by final story count (words). */
export const LENGTH_BUDGET_WORDS = { 3: 290, 2: 275, 1: 200 } as const;

/** Minimum total script words for a script to be accepted (words). */
export const MIN_SCRIPT_WORDS = 150;

/** Minimum Source_Text length for an item to be usable (characters). */
export const TOO_THIN_THRESHOLD = 500;

/** Maximum number of stories in one episode (count). */
export const STORY_COUNT_CAP = 3;

/** Number of runs per property-based test (count). */
export const PROPERTY_TEST_RUNS = 100;

/** Retries for each outbound HTTP call after the first attempt (count). */
export const HTTP_RETRY_COUNT = 1;

/** Minimum duration of a published episode's audio (seconds). */
export const MIN_EPISODE_SECONDS = 60;

/** Total time allowed for one build (seconds). Must be at most 600. */
export const BUILD_BUDGET_SECONDS = 300;

/** Grace added to BUILD_BUDGET_SECONDS before a held build lock is stale (seconds). */
export const BUILD_LOCK_GRACE_SECONDS = 60;

/** Interval between cron invocations (seconds). */
export const CRON_INTERVAL_SECONDS = 1200;

/** Timeout for one voice model download by scripts/fetch-voice.ts (milliseconds). The high-quality model is about 120 MB. */
export const VOICE_DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;

/** Hugging Face base URL of the Piper voices repository (URL, no trailing slash). */
export const PIPER_VOICES_BASE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main";

/** Default directory for episode files and the build lock (directory path). Overridden by BRIEFING_DATA_DIR; shared by the build script and the web server. */
export const BRIEFING_DEFAULT_DATA_DIR = "./data";

/**
 * Short descriptive line under the page title (text).
 * PLACEHOLDER: awaiting product-owner wording. May refer to the Bunker B-12 tone; must not name an outlet.
 */
export const BRAND_TAGLINE = "Bulletins from the bunker, in about two minutes.";

/** Frequency label shown with a fictional marker in the top bar, hero pill and player bar (text, e.g. "101.5 FM"). Empty omits both. The only definition; never spoken in audio. */
export const BRAND_FREQUENCY_LABEL = "101.5 FM";

/** Marker text shown next to the frequency label (text, e.g. "fictional"). */
export const BRAND_FREQUENCY_FICTIONAL_MARKER = "fictional";

/** Number of episodes the Transmission_Log shows and the Backfill_Script aims for (count). */
export const ARCHIVE_LIST_SIZE = 5;

/** How far back the Backfill_Script will look for a Candidate_Date (days). */
export const BACKFILL_MAX_AGE_DAYS = 30;

/** Safety cap on Candidate_Dates processed in one Backfill_Script run (count). */
export const BACKFILL_MAX_DATES_TRIED = 20;

/** Low end of the per-episode Seed TTS cost estimate (US dollars). */
export const SEED_COST_PER_EPISODE_MIN_USD = 0.15;

/** High end of the per-episode Seed TTS cost estimate (US dollars). */
export const SEED_COST_PER_EPISODE_MAX_USD = 0.3;

/** Product ceiling on episode length, independent of the Length_Budget word caps (seconds). */
export const EPISODE_LENGTH_CEILING_SECONDS = 120;

/** In-page navigation links, label plus in-page href; empty renders no nav (text pairs). */
export const NAV_LINKS: readonly { label: string; href: string }[] = [
  { label: "Episodes", href: "#episodes" },
  { label: "Team", href: "#team" },
  { label: "Join", href: "#join" },
];

/** The two Fictional_Team members: name, role and a Bunker B-12-toned biography (text). Names no outlet. */
export const FICTIONAL_TEAM: readonly { name: string; role: string; bio: string }[] = [
  {
    name: "Harlan Voss",
    role: "Chief Announcer",
    bio: "Harlan has read the bulletins since the lights went out. Every night he sits down before the microphone, steadies the dial, and reads what the bunker needs to hear.",
  },
  {
    name: "Dr. Edda Marlowe",
    role: "Signal Engineer",
    bio: "Edda keeps the transmitter alive with solder, patience and spare tubes. If the static thins and the voice comes through, that is her work.",
  },
];

/** Visible note shown under the Team section heading (text). */
export const TEAM_FICTIONAL_NOTE = "These hosts are fictional characters created for this project.";

/** Join_Panel text (text). The panel is decoration only; it is not active yet. */
export const JOIN_PANEL_TEXT: { heading: string; body: string; inactiveNote: string } = {
  heading: "Join the Signal",
  body: "Soon you will be able to send word to the bunker and join the broadcast crew.",
  inactiveNote: "Not active yet: season 2",
};

/** Source phrase used in page text wherever the news origin is mentioned (text). Built from CAMPUS_SHORT_NAME; names no outlet. */
export const NEWS_SOURCE_PHRASE = `from around ${CAMPUS_SHORT_NAME}`;

/** One card of the "Why Listen?" section (text). */
export type WhyListenCard = { title: string; body: string };

/** Heading of the "Why Listen?" section (text). */
export const WHY_LISTEN_HEADING = "Why Listen?";

/**
 * The three "Why Listen?" cards (text), from product.md: audio alone is enough, the length, and traceability.
 * Numbers are formatted from MIN_EPISODE_SECONDS and EPISODE_LENGTH_CEILING_SECONDS (seconds).
 */
export const WHY_LISTEN_CARDS: readonly WhyListenCard[] = [
  {
    title: "Audio alone is enough",
    body: "Every briefing is made to be heard. No screen is needed, so your hands and eyes stay free.",
  },
  {
    title: `${MIN_EPISODE_SECONDS} to ${EPISODE_LENGTH_CEILING_SECONDS} seconds`,
    body: `One short briefing of the news ${NEWS_SOURCE_PHRASE}, about ${MIN_EPISODE_SECONDS} to ${EPISODE_LENGTH_CEILING_SECONDS} seconds long, in one continuous recording.`,
  },
  {
    title: "Every sentence traceable",
    body: "Every sentence traces back to the source text. A story that cannot be grounded in that text is dropped.",
  },
];

/** Heading of the "Bunker B-12" section (text). */
export const BUNKER_HEADING = "Bunker B-12";

/** Lead paragraph of the "Bunker B-12" section: how a briefing is made (text). Names no outlet. */
export const BUNKER_LEAD =
  `Feeds are read for the news ${NEWS_SOURCE_PHRASE}. Each story is summarized and checked against its source text. ` +
  "One MP3 is then synthesized and published, and the web page and the phone line play that same file.";

/** One specification row of the "Bunker B-12" section (text). */
export type SpecRow = { label: string; value: string };

/** Display names of TTS engines for the voice row (text), keyed by engine identifier. */
export const TTS_ENGINE_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  piper: "Piper",
  seed: "Seed Audio",
};

/**
 * Builds the "Bunker B-12" specification rows (text). Every number is formatted from a named constant.
 * @param feedCount number of campus feeds (count)
 * @param ttsEngine TTS engine identifier (text); unknown identifiers are shown as given
 */
export function formatBunkerSpecRows(
  feedCount: number = FEED_URLS.length,
  ttsEngine: string = TTS_ENGINE,
): readonly SpecRow[] {
  const engineName = TTS_ENGINE_DISPLAY_NAMES[ttsEngine] ?? ttsEngine;
  return [
    { label: "Campus feeds", value: `${feedCount} ${feedCount === 1 ? "feed" : "feeds"}` },
    { label: "Length", value: `${MIN_EPISODE_SECONDS} to ${EPISODE_LENGTH_CEILING_SECONDS} seconds` },
    { label: "Stories", value: `Up to ${STORY_COUNT_CAP}` },
    { label: "Voice", value: `Synthetic speech (${engineName})` },
  ];
}

/** Hero tags (text). Only facts true of this project; no publishing schedule. */
export const HERO_TAGS: readonly string[] = ["No ads", "No sign-up needed", "Audio only"];

/**
 * Footer disclaimer sentences (text): outfit, Bunker B-12 setting and Fictional_Team are fictional,
 * the news is summarized from real campus feeds, and the project is open source.
 */
export const FOOTER_DISCLAIMER_LINES: readonly string[] = [
  "The broadcasting outfit, the Bunker B-12 setting and the hosts are fictional.",
  `The news itself is summarized from real campus feeds ${NEWS_SOURCE_PHRASE}.`,
  "This project is open source.",
];

/**
 * Footer sentence stating the frequency label is fictional (text). Empty when the label is empty,
 * so no frequency is mentioned when it is omitted elsewhere.
 * @param label frequency label (text)
 */
export function formatFrequencyDisclaimer(label: string = BRAND_FREQUENCY_LABEL): string {
  return label === "" ? "" : `The frequency ${label} is ${BRAND_FREQUENCY_FICTIONAL_MARKER}.`;
}

/**
 * Transmission_Log note (text), formatted from the number of Listed_Episodes. No fixed number word.
 * @param count number of Listed_Episodes (count)
 */
export function formatTransmissionLogNote(count: number): string {
  return `${count} most recent ${count === 1 ? "broadcast" : "broadcasts"}, newest first.`;
}

/** Station brand name shown as the page heading and browser tab title (display text; a station brand, not a campus or news outlet name). */
export const BRAND_TITLE = "The Campus Signal";
/** Brand text shown on the page. */
export type Brand = {
  /** Station brand title shown as the page heading (display text). */
  title: string;
  /** Campus name shown in the pill above the heading (text). */
  outletName: string;
  /** Short descriptive line under the title (text). */
  tagline: string;
  /** Frequency label (text). Empty string omits the element and its container. */
  frequencyLabel: string;
  /** Marker shown next to the frequency label (text, e.g. "fictional"). Omitted together with an empty label. */
  frequencyFictionalMarker: string;
};

/** Config-sourced text block for an optional page section. Plain text only; never a form. */
export type ExtraSection = {
  /** Heading text (text). */
  heading: string;
  /** Body paragraphs (text). */
  paragraphs: readonly string[];
};

/** Web player settings (Requirement 9.1). */
export type WebConfig = {
  /** Brand text (text). */
  brand: Brand;
  /** Optional config-sourced sections; empty by default, so none is rendered. */
  extraSections: readonly ExtraSection[];
  /** In-page navigation links (label plus `#id` href); empty renders no nav. */
  navLinks: readonly { label: string; href: string }[];
  /** Fictional_Team members (text). */
  team: readonly { name: string; role: string; bio: string }[];
  /** Visible note stating the team is fictional (text). */
  teamNote: string;
  /** Join_Panel text (text). */
  joinPanelText: { heading: string; body: string; inactiveNote: string };
  /** Hero tags (text). */
  heroTags: readonly string[];
  /** "Why Listen?" section text (text). */
  whyListen: { heading: string; cards: readonly WhyListenCard[] };
  /** "Bunker B-12" section text (text). */
  bunker: { heading: string; lead: string; rows: readonly SpecRow[] };
  /** Footer disclaimer lines, including the frequency disclaimer when a label is set (text). */
  footerLines: readonly string[];
  /** Directory holding signal.css and player.js (directory path). */
  assetDir: string;
  /** Cache-Control max-age for the stylesheet and player script (seconds). */
  assetCacheMaxAgeSeconds: number;
  /** Page title (text). */
  pageTitle: string;
  /** Message shown when no briefing is published (text). */
  emptyStateMessage: string;
  /** Message shown on the not-found page when a briefing does not exist (text). */
  notFoundMessage: string;
  /** Label of the link from the not-found page back to the site root (text). */
  notFoundHomeLabel: string;
  /** Accessible label of the audio control (text). */
  audioLabel: string;
  /** Cache-Control max-age for episode JSON (seconds). */
  jsonCacheMaxAgeSeconds: number;
  /** Time allowed to receive request headers (milliseconds). */
  headerTimeoutMs: number;
  /** Idle socket timeout (milliseconds). */
  idleTimeoutMs: number;
};

export const WEB_CONFIG: WebConfig = {
  brand: {
    title: BRAND_TITLE,
    outletName: CAMPUS_NAME,
    tagline: BRAND_TAGLINE,
    frequencyLabel: BRAND_FREQUENCY_LABEL,
    frequencyFictionalMarker: BRAND_FREQUENCY_FICTIONAL_MARKER,
  },
  extraSections: [],
  navLinks: NAV_LINKS,
  team: FICTIONAL_TEAM,
  teamNote: TEAM_FICTIONAL_NOTE,
  joinPanelText: JOIN_PANEL_TEXT,
  heroTags: HERO_TAGS,
  whyListen: { heading: WHY_LISTEN_HEADING, cards: WHY_LISTEN_CARDS },
  bunker: { heading: BUNKER_HEADING, lead: BUNKER_LEAD, rows: formatBunkerSpecRows() },
  footerLines: [...FOOTER_DISCLAIMER_LINES, formatFrequencyDisclaimer()].filter((l) => l !== ""),
  assetDir: fileURLToPath(new URL("../web/assets", import.meta.url)),
  assetCacheMaxAgeSeconds: 3600, // seconds
  pageTitle: BRAND_TITLE,
  emptyStateMessage: "No briefing has been published yet. Check back soon.",
  notFoundMessage: "The briefing you asked for was not found.",
  notFoundHomeLabel: "Back to the latest briefing",
  audioLabel: `Play today's ${CAMPUS_NAME} briefing`,
  jsonCacheMaxAgeSeconds: 60, // seconds: short, since a new build can publish any time
  headerTimeoutMs: 10_000, // milliseconds
  idleTimeoutMs: 30_000, // milliseconds
};

/** Default web server port (number, 1-65535), overridden by PORT. */
export const WEB_DEFAULT_PORT = 8787;

/** Default URL path prefix the web service is mounted under (path; '' means the site root), overridden by BASE_PATH. */
export const WEB_DEFAULT_BASE_PATH = "";

/** Default directory the static site builder writes (directory path). Overridden by SITE_OUT_DIR. */
export const SITE_DEFAULT_OUT_DIR = "./dist";

/** Cloudflare Pages limit on the size of one file in a deployment (bytes; 25 MiB). */
export const PAGES_MAX_FILE_BYTES = 26_214_400;

/** Cloudflare Pages limit on the number of files in a deployment (files). */
export const PAGES_MAX_FILE_COUNT = 20_000;

/** Cloudflare Pages limit on the number of rules in the _headers file (rules). */
export const PAGES_MAX_HEADER_RULES = 100;

/** Cloudflare Pages limit on the length of one line in the _headers file (characters). */
export const PAGES_MAX_HEADER_LINE_CHARS = 2_000;

/** Upper bound on the number of rules in the _redirects file (rules); stricter than the Pages limit. */
export const PAGES_MAX_REDIRECT_RULES = 100;

/** Cache-Control max-age for archived episode audio on the static site (seconds). */
export const SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS = 3_600;

/** Cache-Control value for static files whose bytes can change between builds (header value). */
export const SITE_REVALIDATE_CACHE_CONTROL = "max-age=0, must-revalidate";

/** Default web server bind host (IPv4 address), overridden by HOST. */
export const WEB_DEFAULT_HOST = "0.0.0.0";

/** Selected summarizer LLM mode: 'http' (default; the HTTP LLM adapter) or 'kiro-cli' (runs the kiro-cli executable as a subprocess). Read from LLM_MODE; unset means http. Left as text so an unknown value is reported by selectLlmAdapter. */
export const LLM_MODE: string = process.env.LLM_MODE || "http";

/** OpenRouter chat-completions URL used as the default LLM endpoint (URL). Override with LLM_API_URL. */
export const LLM_API_URL_DEFAULT = "https://openrouter.ai/api/v1/chat/completions";

/** Default OpenRouter model for summarization (model identifier). Override with LLM_MODEL. */
export const LLM_MODEL_DEFAULT = "google/gemini-2.0-flash-exp:free";

/** kiro-cli executable, looked up on PATH (command name or absolute path). */
export const KIRO_CLI_BINARY = "kiro-cli";

/** Timeout for one Kiro CLI run (milliseconds). */
export const KIRO_CLI_TIMEOUT_MS = 120_000;

/** Max captured stdout for one Kiro CLI run, before cleaning (bytes). */
export const KIRO_CLI_STDOUT_LIMIT_BYTES = 200_000;

/** Length of the stderr excerpt included in a Kiro CLI error message (characters). */
export const KIRO_CLI_STDERR_EXCERPT_CHARS = 300;

/**
 * Lower-case substrings matched case-insensitively against Kiro CLI stderr to detect "not logged in" (text).
 * UNVERIFIED: the real stderr text was not confirmed against an unauthenticated kiro-cli run (see design.md,
 * "Open items"). A non-zero exit matching none of these is reported as non-zero-exit instead.
 */
export const KIRO_CLI_NOT_LOGGED_IN_HINTS: readonly string[] = [
  "not logged in",
  "not authenticated",
  "please log in",
  "login",
];
