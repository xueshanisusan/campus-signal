import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BRIEFING_DEFAULT_DATA_DIR,
  PAGES_MAX_FILE_BYTES,
  PAGES_MAX_FILE_COUNT,
  SITE_DEFAULT_OUT_DIR,
  WEB_CONFIG,
} from "../src/config/index.js";
import { createLogger, type Logger } from "../src/lib/log.js";
import { parseBasePath } from "../src/web/base-path.js";
import { planSite } from "../src/web/site/plan.js";
import { readSiteInput } from "../src/web/site/read-input.js";
import { checkSiteDir } from "../src/web/site/site-dir-guard.js";
import { NODE_FS_OPS, writeSite, type FsOps, type SiteWriteError } from "../src/web/site/write-site.js";

export type BuildStaticDeps = {
  /** Environment to read configuration from. Default: process.env. */
  env?: Record<string, string | undefined>;
  /** Sink for the final `digest=<hex>` line. Default: process.stdout. */
  stdout?: { write(text: string): unknown };
  /** Sink for failure messages. Default: process.stderr. */
  stderr?: { write(text: string): unknown };
  logger?: Logger;
  fsOps?: FsOps;
  /** Repository root, used to refuse an unsafe SITE_OUT_DIR. Default: the parent of scripts/. */
  repoRoot?: string;
};

type Failure = { stage: string; code: string; fields?: Record<string, unknown> };

/** The stage a writer error belongs to. */
function stageOfWriteError(e: SiteWriteError): string {
  switch (e.kind) {
    case "swap-failed":
      return "swap";
    case "write-failed":
    case "unsafe-site-dir":
      return "write";
    default:
      return "verify";
  }
}

/**
 * Builds the static site from the published Data_Dir. Reads BRIEFING_DATA_DIR, SITE_OUT_DIR and
 * BASE_PATH from `env` (never `.env`). Returns the process exit code: 0 on success, 1 on failure.
 */
export async function main(deps: BuildStaticDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  const logger = deps.logger ?? createLogger();
  const repoRoot = deps.repoRoot ?? fileURLToPath(new URL("..", import.meta.url));
  let stageStart = Date.now();

  const ok = (stage: string, fields: Record<string, unknown> = {}): void => {
    logger.info("site-stage", { stage, outcome: "ok", elapsedMs: Date.now() - stageStart, ...fields });
    stageStart = Date.now();
  };
  const fail = (f: Failure): number => {
    logger.info("site-stage", {
      stage: f.stage,
      outcome: "failed",
      elapsedMs: Date.now() - stageStart,
      errorCode: f.code,
      ...f.fields,
    });
    stderr.write(`build-static failed at stage ${f.stage}: ${f.code}\n`);
    return 1;
  };

  // config
  const basePath = parseBasePath(env["BASE_PATH"]);
  if (basePath === null) return fail({ stage: "config", code: "invalid-config", fields: { variable: "BASE_PATH" } });
  const dataDirRaw = env["BRIEFING_DATA_DIR"];
  const dataDir = resolve(dataDirRaw === undefined || dataDirRaw === "" ? BRIEFING_DEFAULT_DATA_DIR : dataDirRaw);
  const siteDirRaw = env["SITE_OUT_DIR"];
  const guard = checkSiteDir({
    siteDir: siteDirRaw === undefined || siteDirRaw === "" ? SITE_DEFAULT_OUT_DIR : siteDirRaw,
    dataDir,
    repoRoot,
  });
  if (!guard.ok) {
    return fail({
      stage: "config",
      code: "invalid-config",
      fields: { variable: "SITE_OUT_DIR", reason: guard.error.reason },
    });
  }
  const siteDir = guard.value;
  ok("config", { siteDir, dataDir, basePath });

  // read
  let read: ReturnType<typeof readSiteInput>;
  try {
    read = readSiteInput(dataDir, WEB_CONFIG.assetDir, WEB_CONFIG, basePath);
  } catch {
    return fail({ stage: "read", code: "read-failed" });
  }
  if (!read.ok) return fail({ stage: "read", code: read.error.kind, fields: { message: read.error.message } });
  const { input, skipped, indexError } = read.value;
  for (const s of skipped) logger.info("archive-entry-skipped", { episodeId: s.id, kind: s.kind });
  if (indexError !== undefined) logger.info("archive-index-unreadable", { kind: indexError.kind });
  const defaultSource =
    input.defaultEpisode === null ? "none" : input.defaultEpisode.fallbackId === undefined ? "latest" : "archive";
  ok("read", { listedCount: input.listed.length, defaultSource, skipped: skipped.length });

  // plan
  const planned = planSite(input, { maxFileBytes: PAGES_MAX_FILE_BYTES, maxFileCount: PAGES_MAX_FILE_COUNT });
  if (!planned.ok) {
    const e = planned.error;
    return fail({
      stage: "plan",
      code: e.kind,
      fields: e.kind === "file-too-large" ? { path: e.path, sizeBytes: e.sizeBytes } : e.kind === "too-many-files" ? { count: e.count } : {},
    });
  }
  ok("plan", { fileCount: planned.value.files.length });

  // write, verify and swap run inside writeSite; report each stage after it returns.
  const written = writeSite(planned.value, siteDir, deps.fsOps ?? NODE_FS_OPS, { basePath });
  if (!written.ok) {
    const e = written.error;
    const fields: Record<string, unknown> = {};
    if (e.kind === "file-too-large") Object.assign(fields, { path: e.path, sizeBytes: e.sizeBytes });
    else if (e.kind === "too-many-files") fields["count"] = e.count;
    else if (e.kind === "link-dangling") Object.assign(fields, { page: e.page, url: e.url });
    else if (e.kind === "forbidden-url") Object.assign(fields, { path: e.path, needle: e.needle });
    else if (e.kind === "function-file") fields["path"] = e.path;
    return fail({ stage: stageOfWriteError(e), code: e.kind, fields });
  }
  const { digest, manifest, warnings } = written.value;
  for (const w of warnings) logger.info("site-warning", { warning: w });
  let largestPath = "";
  let largestBytes = 0;
  for (const f of manifest) {
    if (f.sizeBytes > largestBytes) {
      largestBytes = f.sizeBytes;
      largestPath = f.path;
    }
  }
  ok("write", { fileCount: manifest.length });
  ok("verify", { largestPath, largestBytes, fileCount: manifest.length });
  ok("swap");
  ok("done", { digest, fileCount: manifest.length, manifest });
  stdout.write(`digest=${digest}\n`);
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stderr.write("build-static failed: unexpected-error\n");
      process.exitCode = 1;
    },
  );
}
