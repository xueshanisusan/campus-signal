import {
  CAMPUS_TIMEZONE,
  MIN_SCRIPT_WORDS,
  STORY_WORDS_PASS_1,
  STORY_WORDS_PASS_2_ONE_STORY,
  STORY_WORDS_PASS_2_TWO_STORIES,
} from "../config/index.js";
import { checkGrounding } from "../ground/ground.js";
import { normalize } from "../ingest/normalize.js";
import { isAcceptableLength, wordCount } from "../length/length.js";
import type { Logger } from "../lib/log.js";
import { assembleScript, buildDateline, buildIntro, buildOutro } from "../publish/assemble.js";
import { isTooThin } from "../select/too-thin.js";
import type { LlmAdapter } from "../summarize/llm.js";
import { summarize } from "../summarize/summarize.js";
import type { FeedItem, StyleReference } from "../types.js";

/** A story that passed summarization and grounding. */
export type Survivor = { item: FeedItem; sourceText: string; script: string };
export type SourceCandidate = { item: FeedItem; sourceText: string };

function weekdayOf(pubDate: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: CAMPUS_TIMEZONE, weekday: "long" }).format(new Date(pubDate));
}

function logNormalizeReport(logger: Logger, guid: string, r: ReturnType<typeof normalize>): void {
  const unknownTags = [...new Set(r.unknownTagNames)];
  if (unknownTags.length > 0) logger.info("unknown-tags", { guid, names: unknownTags });
  for (const u of r.unclosedElements) logger.info("unclosed-element", { guid, element: u.name, offset: u.offset });
  const entities = [...new Set(r.unrecognisedEntities)];
  if (entities.length > 0) logger.info("unrecognised-entities", { guid, names: entities });
  const numeric = [...new Set(r.invalidNumericRefs)];
  if (numeric.length > 0) logger.info("invalid-numeric-refs", { guid, refs: numeric });
}

/** Normalizes each item and drops too-thin ones (logged as `story-dropped`). */
export function prepareCandidates(items: readonly FeedItem[], logger: Logger): SourceCandidate[] {
  const candidates: SourceCandidate[] = [];
  for (const item of items) {
    const report = normalize(item.contentEncoded);
    logNormalizeReport(logger, item.guid, report);
    if (isTooThin(report.sourceText)) {
      logger.info("story-dropped", { guid: item.guid, reason: "too-thin" });
    } else {
      candidates.push({ item, sourceText: report.sourceText });
    }
  }
  return candidates;
}

export type SummarizeStageArgs = {
  candidates: SourceCandidate[];
  llm: LlmAdapter;
  signal: AbortSignal;
  styleReference: StyleReference;
  logger: Logger;
  /** Current time in ms since epoch. */
  nowMs: () => number;
};

/**
 * Summarize pass 1 plus grounding, then pass 2 for one or two survivors.
 * `aborted` is true when the signal fired; the caller decides what that means.
 */
export async function summarizeSurvivors(
  args: SummarizeStageArgs,
): Promise<{ aborted: true } | { aborted: false; survivors: Survivor[] }> {
  const { llm, signal, styleReference, logger, nowMs } = args;
  const pass = async (inputs: SourceCandidate[], target: number): Promise<Survivor[] | "aborted"> => {
    const out: Survivor[] = [];
    for (const c of inputs) {
      const started = nowMs();
      const res = await summarize(c.sourceText, target, llm, signal, styleReference);
      if (!res.ok) {
        if (signal.aborted) return "aborted";
        logger.info("story-dropped", { guid: c.item.guid, reason: "summarize-failed", message: res.error.message });
        continue;
      }
      const g = checkGrounding(res.value, c.sourceText, weekdayOf(c.item.pubDate));
      if (!g.passed) {
        logger.info("story-dropped", { guid: c.item.guid, reason: "grounding-failed", missing: g.missing });
        continue;
      }
      logger.stageOk("summarize", nowMs() - started, { guid: c.item.guid, targetWords: target });
      out.push({ item: c.item, sourceText: c.sourceText, script: res.value });
    }
    return out;
  };

  let survivors: Survivor[];
  const p1 = await pass(args.candidates, STORY_WORDS_PASS_1);
  if (p1 === "aborted") return { aborted: true };
  survivors = p1;
  if (survivors.length === 1 || survivors.length === 2) {
    const target = survivors.length === 1 ? STORY_WORDS_PASS_2_ONE_STORY : STORY_WORDS_PASS_2_TWO_STORIES;
    const p2 = await pass(survivors, target);
    if (p2 === "aborted") return { aborted: true };
    survivors = p2;
  }
  if (signal.aborted) return { aborted: true };
  return { aborted: false, survivors };
}

export type AssembledScript = {
  script: string;
  words: number;
  storyCount: 1 | 2 | 3;
  /** Undefined when the script is within the length budget. */
  rejection: "script-too-short" | "length-exceeded" | undefined;
};

/** Builds intro, Datelines and outro for `date`, joins the survivors and checks the length budget. Needs 1 to 3 survivors. */
export function assembleEpisodeScript(
  survivors: Survivor[],
  date: string,
  coveredDates: readonly string[],
): AssembledScript {
  const count = survivors.length as 1 | 2 | 3;
  const intro = buildIntro({ survivorCount: count, generatedFor: date, coveredDates: [...coveredDates] });
  const script = assembleScript(
    intro,
    survivors.map((s) => `${buildDateline(s.item.pubDate)} ${s.script}`),
    buildOutro(date),
  );
  const words = wordCount(script);
  const rejection = isAcceptableLength(words, count) ? undefined : words < MIN_SCRIPT_WORDS ? "script-too-short" : "length-exceeded";
  return { script, words, storyCount: count, rejection };
}
