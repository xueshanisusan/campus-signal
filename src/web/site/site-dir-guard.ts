import { isAbsolute, parse, relative, resolve, sep } from "node:path";
import type { Result } from "../../types.js";

/** Returned when a configured Site_Dir could destroy data on the directory swap. */
export type SiteDirGuardError = { kind: "unsafe-site-dir"; reason: string };

export type SiteDirGuardInput = {
  /** Configured SITE_OUT_DIR, relative or absolute. Relative values resolve against the current directory. */
  siteDir: string;
  /** Data_Dir (BRIEFING_DATA_DIR), relative or absolute. */
  dataDir: string;
  /** Repository root, relative or absolute. */
  repoRoot: string;
};

/** True when `ancestor` is the same directory as `path` or contains it. Pure string comparison. */
function isSameOrAncestor(ancestor: string, path: string): boolean {
  const rel = relative(ancestor, path);
  if (rel === "") return true;
  if (isAbsolute(rel)) return false; // different drive or root
  return rel !== ".." && !rel.startsWith(`..${sep}`);
}

/**
 * Refuse a Site_Dir that the builder's directory swap could destroy: the Data_Dir,
 * the repository root, a parent of either, or a filesystem root. Pure: no I/O.
 * The reason never contains a resolved path, so no home directory leaks into logs.
 * On success returns the resolved absolute Site_Dir.
 */
export function checkSiteDir(input: SiteDirGuardInput): Result<string, SiteDirGuardError> {
  const siteDir = resolve(input.siteDir);
  const dataDir = resolve(input.dataDir);
  const repoRoot = resolve(input.repoRoot);

  if (parse(siteDir).root === siteDir) {
    return { ok: false, error: { kind: "unsafe-site-dir", reason: "site dir is a filesystem root" } };
  }
  if (isSameOrAncestor(siteDir, dataDir)) {
    return {
      ok: false,
      error: { kind: "unsafe-site-dir", reason: "site dir is the data dir or a parent of it" },
    };
  }
  if (isSameOrAncestor(siteDir, repoRoot)) {
    return {
      ok: false,
      error: { kind: "unsafe-site-dir", reason: "site dir is the repository root or a parent of it" },
    };
  }
  return { ok: true, value: siteDir };
}
