import { CAMPUS_SHORT_NAME, CAMPUS_TIMEZONE, INTRO_HEAD_VARIANTS, OUTRO_VARIANTS } from "../config/index.js";
import type { StyleReference } from "../types.js";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Default outro Template_Text, 21 words (matches OUTRO_WORDS); the first outro variant. */
export const OUTRO_TEXT: string = OUTRO_VARIANTS[0] ?? "";

const MS_PER_DAY = 86_400_000;

/** Days since 1970-01-01 for a YYYY-MM-DD date, or 0 when malformed (days). */
export function dayIndex(ymd: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return 0;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? 0 : Math.floor(ms / MS_PER_DAY);
}

/** List index for a date: dayIndex modulo length; 0 when ymd is undefined or length < 1. */
export function selectVariantIndex(ymd: string | undefined, length: number): number {
  if (ymd === undefined || length < 1) return 0;
  return ((dayIndex(ymd) % length) + length) % length;
}

export type IntroParams = {
  /** Number of Survivors, 1 to 3. */
  survivorCount: number;
  /** Covered dates (YYYY-MM-DD) from the Selector; non-empty only when it widened. */
  coveredDates?: string[];
  /** Short campus name spoken in the intro; defaults to CAMPUS_SHORT_NAME. */
  campusShortName?: string;
  /** Build date (YYYY-MM-DD) that selects the intro head variant; variant 0 when absent. */
  generatedFor?: string;
};

const DAY_ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
  "twenty-first",
  "twenty-second",
  "twenty-third",
  "twenty-fourth",
  "twenty-fifth",
  "twenty-sixth",
  "twenty-seventh",
  "twenty-eighth",
  "twenty-ninth",
  "thirtieth",
  "thirty-first",
] as const;

/**
 * Spoken Dateline for a story: "<Month> <ordinal word>." from the instant's calendar
 * date in `timeZone`. Returns "" if `pubDate` is not a valid date.
 */
export function buildDateline(pubDate: string, timeZone: string = CAMPUS_TIMEZONE): string {
  const instant = new Date(pubDate);
  if (Number.isNaN(instant.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, month: "long", day: "numeric" }).formatToParts(instant);
  const month = parts.find((p) => p.type === "month")?.value;
  const day = Number(parts.find((p) => p.type === "day")?.value);
  const ordinal = DAY_ORDINALS[day - 1];
  if (month === undefined || ordinal === undefined) return "";
  return `${month} ${ordinal}.`;
}

function spokenCoveredDate(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const month = MONTHS[Number(m[2]) - 1];
  return month === undefined ? ymd : `${month} ${Number(m[3])}`;
}

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

const COUNT_WORDS: Record<number, string> = { 1: "one story", 2: "two stories", 3: "three stories" };

/**
 * Builds the intro Template_Text: the Bunker B-12 announcer line, then the "short
 * briefing today" sentence for 1 or 2 Survivors, then the covered dates when the
 * Selector widened. Without extras it is 17 words (INTRO_WORDS).
 */
function renderIntroHead(generatedFor: string | undefined, campus: string): string {
  const template = INTRO_HEAD_VARIANTS[selectVariantIndex(generatedFor, INTRO_HEAD_VARIANTS.length)] ?? "";
  return template.replaceAll("{campus}", campus);
}

export function buildIntro(params: IntroParams): string {
  const campus = params.campusShortName ?? CAMPUS_SHORT_NAME;
  const head = renderIntroHead(params.generatedFor, campus);
  const short =
    params.survivorCount < 3
      ? ` It is a short briefing today, with ${COUNT_WORDS[params.survivorCount] ?? `${params.survivorCount} stories`}.`
      : "";
  const covered = params.coveredDates ?? [];
  const dates =
    covered.length > 0 ? ` These stories are from ${joinList(covered.map(spokenCoveredDate))}.` : "";
  return `${head}${short}${dates}`;
}

/** Outro Template_Text for a build date; the first variant when the date is absent. */
export function buildOutro(generatedFor?: string): string {
  return OUTRO_VARIANTS[selectVariantIndex(generatedFor, OUTRO_VARIANTS.length)] ?? OUTRO_TEXT;
}

/** Tone reference for the summarizer: the intro head and outro chosen for this build date. */
export function buildStyleReference(generatedFor?: string, campusShortName?: string): StyleReference {
  return {
    intro: renderIntroHead(generatedFor, campusShortName ?? CAMPUS_SHORT_NAME),
    outro: buildOutro(generatedFor),
  };
}

/** Concatenates intro, Story_Scripts in the given (selection) order, and outro (9.1). */
export function assembleScript(intro: string, storyScripts: string[], outro: string = OUTRO_TEXT): string {
  return [intro, ...storyScripts, outro].join("\n\n");
}
