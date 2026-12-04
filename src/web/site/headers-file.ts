import {
  PAGES_MAX_HEADER_LINE_CHARS,
  PAGES_MAX_HEADER_RULES,
  PAGES_MAX_REDIRECT_RULES,
  SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS,
  SITE_REVALIDATE_CACHE_CONTROL,
  WEB_CONFIG,
} from "../../config/index.js";
import type { Result } from "../../types.js";

/** Values the headers file depends on. Defaults come from `src/config/`. */
export type HeadersFileOptions = {
  /** Cache-Control max-age for signal.css and player.js (seconds). */
  assetCacheMaxAgeSeconds: number;
  /** Cache-Control max-age for archived episode audio (seconds). */
  archiveAudioMaxAgeSeconds: number;
  /** Cache-Control value for files whose bytes change between builds (header value). */
  revalidateCacheControl: string;
  /** Maximum number of rules (rules). */
  maxRules: number;
  /** Maximum length of one line (characters). */
  maxLineChars: number;
};

export type RedirectsFileOptions = {
  /** Maximum number of rules (rules). */
  maxRules: number;
};

export type SiteFileError =
  | { kind: "too-many-rules"; file: "_headers" | "_redirects"; count: number; max: number }
  | { kind: "line-too-long"; file: "_headers"; length: number; max: number };

export const DEFAULT_HEADERS_FILE_OPTIONS: HeadersFileOptions = {
  assetCacheMaxAgeSeconds: WEB_CONFIG.assetCacheMaxAgeSeconds,
  archiveAudioMaxAgeSeconds: SITE_ARCHIVE_AUDIO_MAX_AGE_SECONDS,
  revalidateCacheControl: SITE_REVALIDATE_CACHE_CONTROL,
  maxRules: PAGES_MAX_HEADER_RULES,
  maxLineChars: PAGES_MAX_HEADER_LINE_CHARS,
};

type HeaderRule = { pattern: string; headers: readonly (readonly [string, string])[] };

function buildRules(o: HeadersFileOptions): HeaderRule[] {
  const revalidate: [string, string] = ["Cache-Control", o.revalidateCacheControl];
  const mp3Type: [string, string] = ["Content-Type", "audio/mpeg"];
  const assetCache: [string, string] = ["Cache-Control", `max-age=${o.assetCacheMaxAgeSeconds}`];
  return [
    // Only rule that overlaps the others; it sets headers no other rule sets.
    {
      pattern: "/*",
      headers: [
        ["X-Content-Type-Options", "nosniff"],
        ["Referrer-Policy", "no-referrer"],
      ],
    },
    { pattern: "/", headers: [revalidate] },
    { pattern: "/episode.json", headers: [revalidate] },
    { pattern: "/episode.mp3", headers: [mp3Type, revalidate] },
    { pattern: "/signal.css", headers: [assetCache] },
    { pattern: "/player.js", headers: [assetCache] },
    { pattern: "/episodes/index.json", headers: [revalidate] },
    { pattern: "/episodes/*/", headers: [revalidate] },
    { pattern: "/episodes/*/episode.json", headers: [revalidate] },
    {
      pattern: "/episodes/*/episode.mp3",
      headers: [mp3Type, ["Cache-Control", `max-age=${o.archiveAudioMaxAgeSeconds}`]],
    },
  ];
}

/** Renders the Cloudflare Pages `_headers` file. Fails when a documented limit is exceeded. */
export function renderHeadersFile(
  options: HeadersFileOptions = DEFAULT_HEADERS_FILE_OPTIONS,
): Result<string, SiteFileError> {
  const rules = buildRules(options);
  if (rules.length > options.maxRules) {
    return {
      ok: false,
      error: { kind: "too-many-rules", file: "_headers", count: rules.length, max: options.maxRules },
    };
  }
  const lines: string[] = [];
  for (const rule of rules) {
    lines.push(rule.pattern);
    for (const [name, value] of rule.headers) lines.push(`  ${name}: ${value}`);
  }
  for (const line of lines) {
    if (line.length > options.maxLineChars) {
      return {
        ok: false,
        error: { kind: "line-too-long", file: "_headers", length: line.length, max: options.maxLineChars },
      };
    }
  }
  return { ok: true, value: `${lines.join("\n")}\n` };
}

/**
 * Renders the Cloudflare Pages `_redirects` file. v1 holds comments only: no rules,
 * and no catch-all rewrite to /index.html.
 */
export function renderRedirectsFile(
  options: RedirectsFileOptions = { maxRules: PAGES_MAX_REDIRECT_RULES },
): Result<string, SiteFileError> {
  const lines = [
    "# No redirect rules in v1.",
    "# Unknown paths fall through to 404.html; do not add a catch-all rewrite.",
  ];
  const count = lines.filter((l) => l.trim() !== "" && !l.trimStart().startsWith("#")).length;
  if (count > options.maxRules) {
    return {
      ok: false,
      error: { kind: "too-many-rules", file: "_redirects", count, max: options.maxRules },
    };
  }
  return { ok: true, value: `${lines.join("\n")}\n` };
}
