import type { Result } from "../../types.js";
import type { SitePlan } from "./plan.js";

/** One file of the Static_Site as the verifier sees it. */
export type VerifyFile = {
  /** POSIX path relative to the Site_Dir, no leading slash. */
  path: string;
  /** Size in bytes. */
  sizeBytes: number;
  /** File text; present for text files (HTML, JS, JSON, `_headers`, `_redirects`), absent for binaries. */
  text?: string;
};

export type VerifyLimits = {
  /** Largest allowed file (bytes). */
  maxFileBytes: number;
  /** Largest allowed file count (files). */
  maxFileCount: number;
};

export type VerifyError =
  | { kind: "file-too-large"; path: string; sizeBytes: number }
  | { kind: "too-many-files"; count: number }
  | { kind: "link-dangling"; page: string; url: string }
  | { kind: "forbidden-url"; path: string; substring: string }
  | { kind: "function-file"; path: string };

/** Substrings no text file of the Static_Site may contain (Requirement 5.7). */
export const FORBIDDEN_SUBSTRINGS: readonly string[] = ["localhost", "127.0.0.1", "episode="];

const SCANNED_TEXT_PATHS = /(\.(html|js|json)|^_headers|^_redirects)$/;
const SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const URL_ATTRIBUTE = /\b(?:href|src)="([^"]*)"/g;

function unescapeAttribute(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/g, "&");
}

function safeDecode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * Resolves one URL found in `page` to a site file path, or returns null when it is skipped
 * (fragment-only, or an absolute URL with a scheme or `//` host). A trailing slash resolves to
 * `index.html`. Returns `undefined` when the URL is internal but cannot be mapped (outside the
 * Base_Path or escaping the root).
 */
function resolveInternal(page: string, rawUrl: string, basePath: string): string | null | undefined {
  const url = unescapeAttribute(rawUrl);
  if (url === "" || url.startsWith("#")) return null;
  if (SCHEME_PATTERN.test(url) || url.startsWith("//")) return null;

  const pathOnly = url.split("#")[0]!.split("?")[0]!;
  let sitePath: string;
  if (pathOnly.startsWith("/")) {
    if (basePath !== "") {
      if (pathOnly !== basePath && !pathOnly.startsWith(`${basePath}/`)) return undefined;
      sitePath = pathOnly.slice(basePath.length);
    } else {
      sitePath = pathOnly;
    }
    if (sitePath === "") sitePath = "/";
  } else {
    const dir = page.includes("/") ? page.slice(0, page.lastIndexOf("/") + 1) : "";
    sitePath = `/${dir}${pathOnly}`;
  }

  const segments: string[] = [];
  const parts = safeDecode(sitePath).split("/").slice(1);
  const isDirectory = parts[parts.length - 1] === "" || parts[parts.length - 1] === "." || parts[parts.length - 1] === "..";
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (segments.length === 0) return undefined;
      segments.pop();
      continue;
    }
    segments.push(part);
  }
  if (isDirectory || segments.length === 0) segments.push("index.html");
  return segments.join("/");
}

/**
 * Checks a Static_Site file set. Pure: no I/O. Order of checks: function files, size and count,
 * forbidden substrings, then link resolution.
 */
export function verifySite(
  files: readonly VerifyFile[],
  basePath: string,
  limits: VerifyLimits,
): Result<void, VerifyError> {
  for (const f of files) {
    if (f.path.startsWith("functions/") || f.path === "_worker.js") {
      return { ok: false, error: { kind: "function-file", path: f.path } };
    }
  }

  for (const f of files) {
    if (f.sizeBytes > limits.maxFileBytes) {
      return { ok: false, error: { kind: "file-too-large", path: f.path, sizeBytes: f.sizeBytes } };
    }
  }
  if (files.length > limits.maxFileCount) {
    return { ok: false, error: { kind: "too-many-files", count: files.length } };
  }

  for (const f of files) {
    if (f.text === undefined || !SCANNED_TEXT_PATHS.test(f.path)) continue;
    for (const substring of FORBIDDEN_SUBSTRINGS) {
      if (f.text.includes(substring)) {
        return { ok: false, error: { kind: "forbidden-url", path: f.path, substring } };
      }
    }
  }

  const known = new Set(files.map((f) => f.path));
  for (const f of files) {
    if (f.text === undefined || !f.path.endsWith(".html")) continue;
    for (const match of f.text.matchAll(URL_ATTRIBUTE)) {
      const raw = match[1]!;
      const target = resolveInternal(f.path, raw, basePath);
      if (target === null) continue;
      if (target === undefined || !known.has(target)) {
        return { ok: false, error: { kind: "link-dangling", page: f.path, url: unescapeAttribute(raw) } };
      }
    }
  }

  return { ok: true, value: undefined };
}

/**
 * Builds the verifier's file list from a plan. Copied files named in `textPaths` (for example
 * `player.js`) get their text from `readCopyText`; other copied files carry size only.
 */
export function planToVerifyFiles(
  plan: SitePlan,
  readCopyText: (from: string) => string,
): VerifyFile[] {
  return plan.files.map((f) => {
    if (f.content.kind === "text") {
      return { path: f.path, sizeBytes: Buffer.byteLength(f.content.text, "utf8"), text: f.content.text };
    }
    const textual = SCANNED_TEXT_PATHS.test(f.path);
    return textual
      ? { path: f.path, sizeBytes: f.content.sizeBytes, text: readCopyText(f.content.from) }
      : { path: f.path, sizeBytes: f.content.sizeBytes };
  });
}
