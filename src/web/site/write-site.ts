import { randomUUID } from "node:crypto";
import * as nodeFs from "node:fs";
import { basename, dirname, join, parse, resolve } from "node:path";
import { PAGES_MAX_FILE_BYTES, PAGES_MAX_FILE_COUNT } from "../../config/index.js";
import type { Result } from "../../types.js";
import { siteDigest, type DigestEntry } from "./digest.js";
import type { SitePlan } from "./plan.js";
import { verifySite, type VerifyFile, type VerifyLimits } from "./verify.js";

/** File-system operations the writer uses. Injectable so tests can force a failure at any step. */
export type FsOps = {
  mkdir(path: string, options: { recursive: true }): void;
  writeFile(path: string, data: string): void;
  copyFile(from: string, to: string): void;
  rename(from: string, to: string): void;
  rm(path: string, options: { recursive: true; force: true }): void;
  readFile(path: string): Uint8Array;
  stat(path: string): { size: number };
  exists(path: string): boolean;
};

/** Default `FsOps` backed by `node:fs`. */
export const NODE_FS_OPS: FsOps = {
  mkdir: (path, options) => {
    nodeFs.mkdirSync(path, options);
  },
  writeFile: (path, data) => nodeFs.writeFileSync(path, data, "utf8"),
  copyFile: (from, to) => nodeFs.copyFileSync(from, to),
  rename: (from, to) => nodeFs.renameSync(from, to),
  rm: (path, options) => nodeFs.rmSync(path, options),
  readFile: (path) => nodeFs.readFileSync(path),
  stat: (path) => nodeFs.statSync(path),
  exists: (path) => nodeFs.existsSync(path),
};

export type SiteWriteError =
  | { kind: "write-failed"; message: string }
  | { kind: "link-dangling"; page: string; url: string }
  | { kind: "forbidden-url"; path: string; needle: string }
  | { kind: "function-file"; path: string }
  | { kind: "file-too-large"; path: string; sizeBytes: number }
  | { kind: "too-many-files"; count: number }
  | { kind: "unsafe-site-dir"; reason: string }
  | { kind: "swap-failed"; message: string };

export type WriteReport = {
  /** SHA-256 hex digest over the written files. */
  digest: string;
  manifest: readonly { path: string; sizeBytes: number }[];
  /** Non-fatal problems, for example a superseded directory that could not be removed. */
  warnings: readonly string[];
};

export type WriteSiteOptions = {
  /** Mount prefix used when resolving links during verification. Default: '' (root). */
  basePath?: string;
  /** Size and count limits (bytes, files). Default: the Pages limits from config. */
  limits?: VerifyLimits;
};

const TEXT_PATH = /(\.(html|js|json)|^_headers|^_redirects)$/;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

/**
 * Materializes a plan into `siteDir`. Writes into a sibling temp directory, verifies it,
 * then swaps it in by two renames with rollback. The superseded directory is removed last;
 * a failure there is a warning. On any failure the temp directory is removed and the
 * previous `siteDir` is left as it was.
 */
export function writeSite(
  plan: SitePlan,
  siteDir: string,
  fsOps: FsOps = NODE_FS_OPS,
  options: WriteSiteOptions = {},
): Result<WriteReport, SiteWriteError> {
  const target = resolve(siteDir);
  if (parse(target).root === target) {
    return { ok: false, error: { kind: "unsafe-site-dir", reason: "site dir is a filesystem root" } };
  }

  const parent = dirname(target);
  const name = basename(target);
  const suffix = randomUUID();
  const tmp = join(parent, `.${name}.tmp-${suffix}`);
  const old = join(parent, `.${name}.old-${suffix}`);
  const limits = options.limits ?? { maxFileBytes: PAGES_MAX_FILE_BYTES, maxFileCount: PAGES_MAX_FILE_COUNT };
  const warnings: string[] = [];

  const cleanupTmp = (): void => {
    try {
      fsOps.rm(tmp, { recursive: true, force: true });
    } catch {
      // Best effort: the original failure is the one worth reporting.
    }
  };

  // Steps 1-3: create parents and the temp directory, write or copy every file.
  try {
    fsOps.mkdir(parent, { recursive: true });
    fsOps.mkdir(tmp, { recursive: true });
    for (const file of plan.files) {
      const dest = join(tmp, ...file.path.split("/"));
      fsOps.mkdir(dirname(dest), { recursive: true });
      if (file.content.kind === "text") fsOps.writeFile(dest, file.content.text);
      else fsOps.copyFile(file.content.from, dest);
    }
  } catch (error) {
    cleanupTmp();
    return { ok: false, error: { kind: "write-failed", message: messageOf(error) } };
  }

  // Steps 4-5: verify actual sizes and contents, then compute manifest and digest.
  const verifyFiles: VerifyFile[] = [];
  const entries: DigestEntry[] = [];
  try {
    for (const file of plan.files) {
      const dest = join(tmp, ...file.path.split("/"));
      const bytes = fsOps.readFile(dest);
      const sizeBytes = fsOps.stat(dest).size;
      entries.push({ path: file.path, bytes });
      verifyFiles.push(
        TEXT_PATH.test(file.path)
          ? { path: file.path, sizeBytes, text: Buffer.from(bytes).toString("utf8") }
          : { path: file.path, sizeBytes },
      );
    }
  } catch (error) {
    cleanupTmp();
    return { ok: false, error: { kind: "write-failed", message: messageOf(error) } };
  }

  const verified = verifySite(verifyFiles, options.basePath ?? "", limits);
  if (!verified.ok) {
    cleanupTmp();
    const e = verified.error;
    switch (e.kind) {
      case "forbidden-url":
        return { ok: false, error: { kind: "forbidden-url", path: e.path, needle: e.substring } };
      case "link-dangling":
      case "function-file":
      case "file-too-large":
      case "too-many-files":
        return { ok: false, error: e };
    }
  }

  const digest = siteDigest(entries);
  const manifest = verifyFiles
    .map((f) => ({ path: f.path, sizeBytes: f.sizeBytes }))
    .sort((a, b) => Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8")));

  // Step 6: swap by two renames; roll back if the second fails.
  let movedOld = false;
  try {
    if (fsOps.exists(target)) {
      fsOps.rename(target, old);
      movedOld = true;
    }
    fsOps.rename(tmp, target);
  } catch (error) {
    let message = messageOf(error);
    if (movedOld) {
      try {
        fsOps.rename(old, target);
      } catch (restoreError) {
        message = `${message}; restore failed: ${messageOf(restoreError)}`;
      }
    }
    cleanupTmp();
    return { ok: false, error: { kind: "swap-failed", message } };
  }

  if (movedOld) {
    try {
      fsOps.rm(old, { recursive: true, force: true });
    } catch (error) {
      warnings.push(`stale-temp-dir-left: ${basename(old)}: ${messageOf(error)}`);
    }
  }

  return { ok: true, value: { digest, manifest, warnings } };
}
