/**
 * Backfill the episode archive from older feed items. Manual, never on cron.
 *
 * Usage:
 *   npm run backfill-archive -- --dry-run
 *   npm run backfill-archive -- --confirm-spend [--max-tts-calls <n>]
 *   npm run backfill-archive -- --approve <id>
 *   npm run backfill-archive -- --reject <id>
 *
 * Without `--confirm-spend` the script behaves as `--dry-run`: it fetches the feeds, prints
 * the plan, the TTS call cap and the cost range, and makes no LLM call, no TTS call and
 * writes no episode file. (It does hold the shared build lock while it runs.)
 *
 * Environment (process environment only; `.env` is never read):
 *   TTS_ENGINE          must be 'seed'
 *   LLM_MODE            must be 'http'
 *   OPENROUTER_API_KEY  Seed TTS credential (required, never printed)
 *   LLM_API_KEY         LLM credential (required, never printed)
 *   BRIEFING_DATA_DIR   Episode, archive and lock directory (default: ./data)
 *
 * Exit codes: 0 for a dry run, a finished run and skipped-locked; non-zero for a bad
 * environment, bad flags, all feeds failing, or an unreadable archive or Latest_Pair.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  ARCHIVE_LIST_SIZE,
  BACKFILL_MAX_AGE_DAYS,
  BACKFILL_MAX_DATES_TRIED,
  BRIEFING_DEFAULT_DATA_DIR,
  BUILD_BUDGET_SECONDS,
  BUILD_LOCK_GRACE_SECONDS,
  CAMPUS_TIMEZONE,
  MIN_EPISODE_SECONDS,
  VOICE_ID,
  FEED_URLS,
  SEED_COST_PER_EPISODE_MAX_USD,
  SEED_COST_PER_EPISODE_MIN_USD,
  STORY_COUNT_CAP,
} from "../src/config/index.js";
import { fetchFeed } from "../src/ingest/ingest.js";
import { createHttpClient, type HttpClient } from "../src/lib/http.js";
import { createLogger, type Logger } from "../src/lib/log.js";
import { assembleEpisodeScript, prepareCandidates, summarizeSurvivors } from "../src/pipeline/stages.js";
import { buildStyleReference } from "../src/publish/assemble.js";
import { measureMp3DurationSeconds } from "../src/publish/duration.js";
import { setArchiveEntryStatus, writeArchiveEntry, writeRejectedArchiveEntry } from "../src/publish/archive.js";
import { acquireLock, assertOwnsLock, isStale, readLock, reclaimStaleLock, releaseLock } from "../src/pipeline/lock.js";
import { ARCHIVE_DIR, ARCHIVE_INDEX_FILE, type ArchiveIndex } from "../src/publish/archive-index.js";
import { readArchiveIndex } from "../src/publish/archive.js";
import { type EpisodeJson, parseEpisode } from "../src/publish/episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../src/publish/publish.js";
import { type Candidate, groupIntoCandidates } from "../src/select/backfill-group.js";
import { createEnvLlmAdapter, type LlmAdapter } from "../src/summarize/llm.js";
import { createSeedAdapter } from "../src/tts/seed.js";
import type { TtsAdapter } from "../src/tts/tts.js";
import type { FeedItem, Result } from "../src/types.js";

const SCRIPT = "backfill-archive";

/** Injectable collaborators; every field defaults to the real one. Tests override them. */
export interface BackfillDeps {
  env?: Record<string, string | undefined>;
  http?: HttpClient;
  /** Replaces the Seed adapter. Production leaves it unset. */
  tts?: TtsAdapter;
  /** Replaces the HTTP LLM adapter. Production leaves it unset. */
  llm?: LlmAdapter;
  clock?: () => Date;
  /** Data directory. Defaults to BRIEFING_DATA_DIR, then the configured default. */
  dir?: string;
  logger?: Logger;
  stdout?: { write(text: string): unknown };
  stderr?: { write(text: string): unknown };
  /** Defaults to process.argv.slice(2). */
  argv?: string[];
}

export type BackfillArgs = {
  dryRun: boolean;
  confirmSpend: boolean;
  /** Upper bound on TTS calls requested with --max-tts-calls, if given. */
  maxTtsCalls: number | undefined;
  approveId: string | undefined;
  rejectId: string | undefined;
};

/** Parses the command line. Pure: no I/O. Unknown flags and bad values are errors. */
export function parseBackfillArgs(argv: readonly string[]): Result<BackfillArgs, string> {
  const args: BackfillArgs = {
    dryRun: false,
    confirmSpend: false,
    maxTtsCalls: undefined,
    approveId: undefined,
    rejectId: undefined,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] as string;
    const value = (): string | undefined => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) return undefined;
      i++;
      return v;
    };
    if (flag === "--dry-run") args.dryRun = true;
    else if (flag === "--confirm-spend") args.confirmSpend = true;
    else if (flag === "--max-tts-calls") {
      const v = value();
      if (v === undefined || !/^\d+$/.test(v) || Number(v) < 1) {
        return { ok: false, error: "--max-tts-calls needs a whole number of at least 1" };
      }
      args.maxTtsCalls = Number(v);
    } else if (flag === "--approve" || flag === "--reject") {
      const v = value();
      if (v === undefined) return { ok: false, error: `${flag} needs an episode id` };
      if (flag === "--approve") args.approveId = v;
      else args.rejectId = v;
    } else {
      return { ok: false, error: `unknown argument '${flag}'` };
    }
  }
  if (args.approveId !== undefined && args.rejectId !== undefined) {
    return { ok: false, error: "--approve and --reject cannot be used together" };
  }
  if ((args.approveId !== undefined || args.rejectId !== undefined) && (args.confirmSpend || args.dryRun || args.maxTtsCalls !== undefined)) {
    return { ok: false, error: "--approve and --reject cannot be combined with generation flags" };
  }
  return { ok: true, value: args };
}

type Out = { write(text: string): unknown };

/** Everything a later stage (generation loop, approve/reject) needs, built once in main. */
export type BackfillContext = {
  args: BackfillArgs;
  dir: string;
  lockPath: string;
  buildId: string;
  logger: Logger;
  stdout: Out;
  stderr: Out;
  clock: () => Date;
};

/** Context for a run that may spend: adds the adapters and the computed plan. */
export type GenerationContext = BackfillContext & {
  http: HttpClient;
  tts: TtsAdapter;
  llm: LlmAdapter;
  items: FeedItem[];
  index: ArchiveIndex;
  /** generatedFor of the Latest_Pair, or undefined when there is none. */
  latestPairDate: string | undefined;
  plan: Candidate[];
  /** Hard cap on TTS calls for this run (count). */
  maxTtsCalls: number;
};

/** Checks the environment before any network call. Returns an error message naming the variable. */
function checkEnvironment(env: Record<string, string | undefined>): string | undefined {
  if ((env.TTS_ENGINE ?? "").trim() !== "seed") return "TTS_ENGINE must be 'seed' (Piper is never used for archive episodes)";
  if ((env.LLM_MODE ?? "").trim() !== "http") return "LLM_MODE must be 'http'";
  if ((env.OPENROUTER_API_KEY ?? "").trim() === "") return "OPENROUTER_API_KEY is not set";
  if ((env.LLM_API_KEY ?? "").trim() === "") return "LLM_API_KEY is not set";
  return undefined;
}

/** Reads `<dir>/episode.json`. Absent file is `undefined`; an unreadable or invalid one is an error. */
function readLatestPair(dir: string): Result<{ generatedFor: string; selectedItemIds: string[] } | undefined, string> {
  let text: string;
  try {
    text = readFileSync(join(dir, EPISODE_JSON_FILE), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException | null)?.code === "ENOENT") return { ok: true, value: undefined };
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  const parsed = parseEpisode(text);
  if (!parsed.ok) return { ok: false, error: `${parsed.error.field}: ${parsed.error.message}` };
  return { ok: true, value: { generatedFor: parsed.value.generatedFor, selectedItemIds: parsed.value.selectedItemIds } };
}

/** guids already used by any Archive_Copy on disk. A missing or invalid copy contributes nothing. */
function readArchivedGuids(dir: string, index: ArchiveIndex): Set<string> {
  const guids = new Set<string>();
  for (const entry of index.entries) {
    try {
      const text = readFileSync(join(dir, ARCHIVE_DIR, entry.id, EPISODE_JSON_FILE), "utf8");
      const parsed = parseEpisode(text);
      if (parsed.ok) for (const g of parsed.value.selectedItemIds) guids.add(g);
    } catch {
      // No copy (pending-review not yet written, or rejected): nothing to exclude.
    }
  }
  return guids;
}

function formatUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

function printPlan(ctx: GenerationContext, dryRun: boolean): void {
  const { stdout, plan, maxTtsCalls } = ctx;
  stdout.write(`Backfill plan: ${plan.length} candidate date(s), newest first\n`);
  for (const c of plan) {
    stdout.write(`  ${c.date}\n`);
    for (const s of c.stories) stdout.write(`    - ${s.title} [${s.guid}]\n`);
  }
  const planned = Math.min(maxTtsCalls, plan.length);
  stdout.write(`Maximum TTS calls this run: ${maxTtsCalls}\n`);
  stdout.write(
    `Estimated cost for ${planned} planned TTS call(s): ${formatUsd(planned * SEED_COST_PER_EPISODE_MIN_USD)} to ${formatUsd(
      planned * SEED_COST_PER_EPISODE_MAX_USD,
    )}\n`,
  );
  if (dryRun) stdout.write("Dry run: no LLM call, no TTS call, no episode file written. Pass --confirm-spend to generate.\n");
}

const LISTEN_CHECK_INSTRUCTION =
  "Seed_Listen_Check: listen to the MP3. The spoken words must match the script in episode.json and no style direction may be read aloud. Then run --approve <id> or --reject <id>.";

type NewEntry = { id: string; mp3Path: string; jsonPath: string };

/** Counts approved and pending-review entries (the Archive_Target counts both). */
function countCounted(dir: string): number {
  const index = readArchiveIndex(dir);
  if (!index.ok) return 0;
  return index.value.entries.filter((e) => e.status === "approved" || e.status === "pending-review").length;
}

/** Copies a published, unarchived Latest_Pair into the archive. No network call. */
async function archiveLatestPair(ctx: GenerationContext, owns: () => ReturnType<typeof assertOwnsLock>): Promise<void> {
  const { dir, logger, latestPairDate, index } = ctx;
  if (latestPairDate === undefined || index.entries.some((e) => e.id === latestPairDate)) return;
  let episodeText: string;
  let mp3: Buffer;
  try {
    episodeText = readFileSync(join(dir, EPISODE_JSON_FILE), "utf8");
    mp3 = readFileSync(join(dir, EPISODE_MP3_FILE));
  } catch {
    return; // not a Published_Episode: nothing to copy
  }
  const parsed = parseEpisode(episodeText);
  if (!parsed.ok || mp3.length === 0) return;
  const written = await writeArchiveEntry(parsed.value, mp3, dir, "build", "approved", owns);
  if (written.ok) logger.info("archive-latest-pair", { id: parsed.value.generatedFor });
  else logger.info("archive-latest-pair-failed", { id: parsed.value.generatedFor, errorCode: written.error.kind, message: written.error.message });
}

/** The confirmed generation loop. Owns every LLM and TTS call of the script. */
async function runGeneration(ctx: GenerationContext): Promise<number> {
  const { dir, logger, stdout, stderr, clock, plan, maxTtsCalls } = ctx;
  const nowMs = (): number => clock().getTime();
  const owns = (): ReturnType<typeof assertOwnsLock> => assertOwnsLock(ctx.lockPath, ctx.buildId);
  const created: NewEntry[] = [];
  let ttsCalls = 0;
  let tried = 0;
  let exit = 0;

  await archiveLatestPair(ctx, owns);

  for (const candidate of plan) {
    if (countCounted(dir) >= ARCHIVE_LIST_SIZE) break;
    if (ttsCalls >= maxTtsCalls || tried >= BACKFILL_MAX_DATES_TRIED) break;
    tried++;
    const date = candidate.date;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BUILD_BUDGET_SECONDS * 1000);
    try {
      const candidates = prepareCandidates(candidate.stories, logger);
      const summarized = await summarizeSurvivors({
        candidates,
        llm: ctx.llm,
        signal: controller.signal,
        styleReference: buildStyleReference(date),
        logger,
        nowMs,
      });
      if (summarized.aborted) {
        logger.info("date-skipped", { date, reason: "deadline-exceeded" });
        continue;
      }
      const survivors = summarized.survivors;
      if (survivors.length === 0) {
        logger.info("date-skipped", { date, reason: "no-survivors" });
        continue;
      }
      const assembled = assembleEpisodeScript(survivors, date, []);
      if (assembled.rejection !== undefined) {
        logger.info("date-skipped", { date, reason: assembled.rejection, words: assembled.words, storyCount: assembled.storyCount });
        continue;
      }

      const t = nowMs();
      ttsCalls++;
      const audio = await ctx.tts.synthesize(assembled.script, VOICE_ID, controller.signal);
      if (!audio.ok) {
        logger.stageFailed("tts", nowMs() - t, audio.error.kind, { date, message: audio.error.message });
        stderr.write(`${SCRIPT}: TTS failed for ${date} (${audio.error.kind}); run stopped, no entry written\n`);
        exit = 1;
        break;
      }
      logger.stageOk("tts", nowMs() - t, { date, bytes: audio.value.length });

      const dur = measureMp3DurationSeconds(audio.value);
      const rejectReason = !dur.ok ? "duration-unmeasurable" : dur.value < MIN_EPISODE_SECONDS ? "duration-below-minimum" : undefined;
      if (rejectReason !== undefined) {
        logger.info("date-rejected", { date, reason: rejectReason, seconds: dur.ok ? dur.value : null, minimum: MIN_EPISODE_SECONDS });
        const rec = writeRejectedArchiveEntry(
          dir,
          { id: date, storyCount: survivors.length, durationSeconds: dur.ok ? dur.value : 0, origin: "backfill", reason: rejectReason },
          owns,
        );
        if (!rec.ok) {
          logger.stageFailed("publish", 0, rec.error.kind, { date, message: rec.error.message });
          stderr.write(`${SCRIPT}: could not record rejected entry for ${date}: ${rec.error.message}\n`);
          exit = 1;
          break;
        }
        continue;
      }

      const episode: EpisodeJson = {
        generatedFor: date,
        selectedItemIds: candidate.stories.map((s) => s.guid),
        stories: survivors.map((s) => ({ guid: s.item.guid, title: s.item.title, script: s.script })),
      };
      const w = await writeArchiveEntry(episode, audio.value, dir, "backfill", "pending-review", owns);
      if (!w.ok) {
        logger.stageFailed("publish", nowMs() - t, w.error.kind, { date, message: w.error.message });
        stderr.write(`${SCRIPT}: could not write archive entry for ${date}: ${w.error.message}\n`);
        exit = 1;
        break;
      }
      logger.stageOk("publish", nowMs() - t, { date, status: "pending-review" });
      const copyDir = join(dir, ARCHIVE_DIR, date);
      created.push({ id: date, mp3Path: join(copyDir, EPISODE_MP3_FILE), jsonPath: join(copyDir, EPISODE_JSON_FILE) });
    } finally {
      clearTimeout(timer);
    }
  }

  for (const e of created) {
    stdout.write(`New pending-review episode ${e.id}\n  MP3:  ${e.mp3Path}\n  JSON: ${e.jsonPath}\n  ${LISTEN_CHECK_INSTRUCTION.replace("<id>", e.id).replace("<id>", e.id)}\n`);
  }
  logger.info("backfill-end", { ttsCalls, newEntries: created.length, datesTried: tried });
  stdout.write(`TTS calls made: ${ttsCalls}\n`);

  const have = countCounted(dir);
  if (exit === 0 && have < ARCHIVE_LIST_SIZE) {
    logger.info("archive-short", { target: ARCHIVE_LIST_SIZE, entries: have, datesProcessed: tried });
    stdout.write(
      `Archive is short: ${have} of ${ARCHIVE_LIST_SIZE} approved or pending-review episodes. Only ${tried} candidate date(s) were processed; consider widening BACKFILL_MAX_AGE_DAYS.\n`,
    );
  }
  return exit;
}
/** Reason recorded when the operator rejects a pending-review entry after the listen check. */
const LISTEN_CHECK_FAILED_REASON = "listen-check-failed";

/** Path as the operator would pass it to `git add`: relative to the working directory, forward slashes. */
function repoPath(...parts: string[]): string {
  const abs = join(...parts);
  const rel = relative(process.cwd(), abs);
  const shown = rel === "" || rel.startsWith("..") || isAbsolute(rel) ? abs : rel;
  return shown.split(sep).join("/");
}

/**
 * `--approve` / `--reject`. The caller holds the build lock. No network, LLM, TTS or git call.
 * An unknown id or an entry that is not `pending-review` changes nothing and exits non-zero.
 */
async function runStatusChange(ctx: BackfillContext): Promise<number> {
  const { args, dir, lockPath, buildId, logger, stdout, stderr } = ctx;
  const approving = args.approveId !== undefined;
  const id = (approving ? args.approveId : args.rejectId) as string;
  const status = approving ? "approved" : "rejected";
  const owns = (): ReturnType<typeof assertOwnsLock> => assertOwnsLock(lockPath, buildId);

  const result = setArchiveEntryStatus(dir, id, status, owns, approving ? undefined : LISTEN_CHECK_FAILED_REASON);
  if (!result.ok) {
    if (result.error.kind === "not-found") {
      logger.info("status-change-refused", { id, requested: status });
      stderr.write(`${SCRIPT}: no pending-review episode with id '${id}'; nothing changed\n`);
    } else {
      logger.info("status-change-failed", { id, requested: status, errorCode: result.error.kind, message: result.error.message });
      stderr.write(`${SCRIPT}: could not mark '${id}' ${status}: ${result.error.message}\n`);
    }
    return 1;
  }
  logger.info("status-changed", { id, status });

  if (!approving) {
    stdout.write(`Rejected episode ${id} (${LISTEN_CHECK_FAILED_REASON}). Its Archive_Copy was deleted and the date will not be regenerated.\n`);
    return 0;
  }
  stdout.write(
    `Approved episode ${id}. Commit exactly these paths (no git command was run):\n` +
      `  ${repoPath(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE)}\n` +
      `  ${repoPath(dir, ARCHIVE_DIR, id, EPISODE_JSON_FILE)}\n` +
      `  ${repoPath(dir, ARCHIVE_DIR, id, EPISODE_MP3_FILE)}\n`,
  );
  return 0;
}

/** Fetches every feed like the pipeline: merge, dedupe by guid, skip failed feeds. */
async function fetchAllFeeds(ctx: BackfillContext, http: HttpClient): Promise<Result<FeedItem[], string>> {
  const { logger, clock } = ctx;
  const t = clock().getTime();
  const merged = new Map<string, FeedItem>();
  let lastError: { kind: string; message: string } | undefined;
  let feedsOk = 0;
  for (const url of FEED_URLS) {
    const one = await fetchFeed(url, http);
    if (!one.ok) {
      lastError = one.error;
      logger.info("feed-failed", { feedUrl: url, errorCode: one.error.kind, message: one.error.message });
      continue;
    }
    feedsOk++;
    for (const s of one.value.skipped) logger.info("item-skipped", { title: s.title, reason: s.reason });
    for (const item of one.value.items) if (!merged.has(item.guid)) merged.set(item.guid, item);
  }
  if (feedsOk === 0 && lastError !== undefined) {
    logger.stageFailed("ingest", clock().getTime() - t, lastError.kind, { message: lastError.message });
    return { ok: false, error: `every feed failed (${lastError.kind})` };
  }
  logger.stageOk("ingest", clock().getTime() - t, { items: merged.size, feeds: feedsOk });
  return { ok: true, value: [...merged.values()] };
}

/** Holds the lock. Returns the buildId, or an exit code when the run must end now. */
function takeLock(lockPath: string, logger: Logger, clock: () => Date): { buildId: string } | { exit: number } {
  const startedAtMs = clock().getTime();
  const acquired = acquireLock(lockPath, startedAtMs);
  if (acquired.ok) return { buildId: acquired.value.buildId };
  if (acquired.error.kind !== "held") {
    const message = "message" in acquired.error ? acquired.error.message : acquired.error.kind;
    logger.info("build-failed", { stage: "lock", message });
    return { exit: 1 };
  }
  const existing = readLock(lockPath);
  if (!existing.ok || existing.value === null) {
    logger.info("skipped-locked", { reason: "lock-unreadable" });
    return { exit: 0 };
  }
  if (!isStale(existing.value, startedAtMs, BUILD_BUDGET_SECONDS, BUILD_LOCK_GRACE_SECONDS)) {
    logger.info("skipped-locked", { reason: "lock-held", heldBuildId: existing.value.buildId });
    return { exit: 0 };
  }
  const reclaimed = reclaimStaleLock(lockPath, existing.value, startedAtMs);
  if (!reclaimed.ok) {
    logger.info("skipped-locked", { reason: "lock-reclaim-failed", error: reclaimed.error.kind });
    return { exit: 0 };
  }
  logger.info("lock-reclaimed", {
    oldBuildId: reclaimed.value.reclaimed.oldBuildId,
    ageMs: reclaimed.value.reclaimed.ageMs,
  });
  return { buildId: reclaimed.value.buildId };
}

export async function main(deps: BackfillDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  const clock = deps.clock ?? ((): Date => new Date());

  const parsed = parseBackfillArgs(deps.argv ?? process.argv.slice(2));
  if (!parsed.ok) {
    stderr.write(`${SCRIPT}: ${parsed.error}\n`);
    return 1;
  }
  const args = parsed.value;
  const statusChange = args.approveId !== undefined || args.rejectId !== undefined;

  // Environment checks run before any network call. Approve/reject spend nothing, so they
  // need only the data directory.
  if (!statusChange) {
    const problem = checkEnvironment(env);
    if (problem !== undefined) {
      stderr.write(`${SCRIPT}: ${problem}\n`);
      return 1;
    }
  }

  const secrets = [env.OPENROUTER_API_KEY, env.LLM_API_KEY].filter((s): s is string => typeof s === "string" && s !== "");
  const logger = deps.logger ?? createLogger({ secrets });
  const dir = resolve(deps.dir ?? env.BRIEFING_DATA_DIR ?? BRIEFING_DEFAULT_DATA_DIR);
  const lockPath = join(dir, ".build.lock");
  mkdirSync(dir, { recursive: true });

  const lock = takeLock(lockPath, logger, clock);
  if ("exit" in lock) return lock.exit;
  const base: BackfillContext = { args, dir, lockPath, buildId: lock.buildId, logger, stdout, stderr, clock };

  try {
    if (statusChange) return await runStatusChange(base);

    const http = deps.http ?? createHttpClient();
    const ctxFeeds = await fetchAllFeeds(base, http);
    if (!ctxFeeds.ok) {
      stderr.write(`${SCRIPT}: ${ctxFeeds.error}\n`);
      return 1;
    }

    const index = readArchiveIndex(dir);
    if (!index.ok) {
      logger.info("build-failed", { stage: "select", errorCode: "archive-index-unreadable", message: index.error.message });
      stderr.write(`${SCRIPT}: archive index unreadable: ${index.error.message}\n`);
      return 1;
    }
    const latest = readLatestPair(dir);
    if (!latest.ok) {
      logger.info("build-failed", { stage: "select", errorCode: "stored-episode-unreadable", message: latest.error });
      stderr.write(`${SCRIPT}: latest episode unreadable: ${latest.error}\n`);
      return 1;
    }

    const t = clock().getTime();
    const excludedGuids = readArchivedGuids(dir, index.value);
    for (const g of latest.value?.selectedItemIds ?? []) excludedGuids.add(g);
    const plan = groupIntoCandidates({
      items: ctxFeeds.value,
      nowMs: clock().getTime(),
      campusTimezone: CAMPUS_TIMEZONE,
      latestPairDate: latest.value?.generatedFor,
      excludedGuids,
      archivedDates: new Set(index.value.entries.map((e) => e.id)),
      maxAgeDays: BACKFILL_MAX_AGE_DAYS,
      storyCountCap: STORY_COUNT_CAP,
    });
    logger.stageOk("select", clock().getTime() - t, { candidates: plan.length, maxDatesTried: BACKFILL_MAX_DATES_TRIED });

    const maxTtsCalls = Math.min(ARCHIVE_LIST_SIZE, args.maxTtsCalls ?? ARCHIVE_LIST_SIZE);
    const ctx: GenerationContext = {
      ...base,
      http,
      tts: deps.tts ?? createSeedAdapter({ env }),
      llm: deps.llm ?? createEnvLlmAdapter(http, env),
      items: ctxFeeds.value,
      index: index.value,
      latestPairDate: latest.value?.generatedFor,
      plan,
      maxTtsCalls,
    };

    // Dry run is the default: spending needs --confirm-spend, and --dry-run always wins.
    const dryRun = args.dryRun || !args.confirmSpend;
    printPlan(ctx, dryRun);
    if (dryRun) return 0;
    return await runGeneration(ctx);
  } finally {
    releaseLock(lockPath, base.buildId);
  }
}

// Run only when executed directly, so tests can import `main` without side effects.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      // Message only: never dump the error object, which could carry request headers.
      process.stderr.write(`${SCRIPT} crashed: ${e instanceof Error ? e.message : "unknown error"}\n`);
      process.exitCode = 1;
    },
  );
}
