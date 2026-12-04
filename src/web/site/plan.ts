import type { WebConfig } from "../../config/index.js";
import { serializeArchiveIndex, type ArchiveEntry } from "../../publish/archive-index.js";
import type { Result } from "../../types.js";
import type { DefaultEpisode, ListedEpisode } from "../episode-loader.js";
import { buildPageText } from "../page-text.js";
import { renderPage, type ArchiveEntryView, type RenderInput } from "../render.js";
import { renderHeadersFile, renderRedirectsFile, type SiteFileError } from "./headers-file.js";

/** A file on disk that the writer copies into the Site_Dir unchanged. */
export type SourceFile = {
  /** File name in the Site_Dir, for example `signal.css` (text). */
  name: string;
  /** Absolute source path. */
  path: string;
  /** Size in bytes. */
  sizeBytes: number;
};

/** A Listed_Episode with the two source files the planner copies for it. */
export type SiteListedEpisode = ListedEpisode & {
  jsonFile: SourceFile;
  mp3File: SourceFile;
};

export type SiteInput = {
  /** Validated mount prefix: '' or one or more `/seg` segments. */
  basePath: string;
  config: WebConfig;
  /** The Default_Episode, or null for the empty-state site. */
  defaultEpisode: DefaultEpisode | null;
  /** Size in bytes of the default episode's `episode.json` (0 when there is no default). */
  defaultJsonSizeBytes: number;
  /** Listed_Episodes, newest first. */
  listed: readonly SiteListedEpisode[];
  /** Archive_Index entries; only approved entries whose id is listed are written. */
  archiveIndexEntries: readonly ArchiveEntry[];
  /** `signal.css` and `player.js`. */
  assets: readonly SourceFile[];
};

export type PlannedFile = {
  /** POSIX path relative to the Site_Dir, no leading slash. */
  path: string;
  content:
    | { kind: "text"; text: string }
    | { kind: "copy"; from: string; sizeBytes: number };
};

export type SitePlan = { files: readonly PlannedFile[] };

export type SiteLimits = {
  /** Largest allowed file (bytes). */
  maxFileBytes: number;
  /** Largest allowed file count (files). */
  maxFileCount: number;
};

export type SitePlanError =
  | { kind: "file-too-large"; path: string; sizeBytes: number }
  | { kind: "too-many-files"; count: number }
  | { kind: "invalid-id"; id: string }
  | { kind: "site-file"; error: SiteFileError };

const EPISODE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function textFile(path: string, text: string): PlannedFile {
  return { path, content: { kind: "text", text } };
}

function copyFile(path: string, file: { path: string; sizeBytes: number }): PlannedFile {
  return { path, content: { kind: "copy", from: file.path, sizeBytes: file.sizeBytes } };
}

function sizeOf(file: PlannedFile): number {
  return file.content.kind === "text" ? Buffer.byteLength(file.content.text, "utf8") : file.content.sizeBytes;
}

function viewsOf(listed: readonly SiteListedEpisode[], selectedId: string | undefined): ArchiveEntryView[] {
  return listed.map((e) => ({
    id: e.id,
    generatedFor: e.episode.generatedFor,
    storyTitles: e.episode.stories.map((s) => s.title),
    storyCount: e.storyCount,
    durationSeconds: e.durationSeconds,
    isSelected: e.id === selectedId,
  }));
}

/**
 * Plans every file of the Static_Site. Pure: no I/O, no clock. Pages come from `renderPage`
 * and `buildPageText`, the same code the Web_Service uses. Files are sorted by path.
 */
export function planSite(input: SiteInput, limits: SiteLimits): Result<SitePlan, SitePlanError> {
  const { basePath, config, defaultEpisode, listed } = input;

  for (const e of listed) {
    if (!EPISODE_ID_PATTERN.test(e.id)) return { ok: false, error: { kind: "invalid-id", id: e.id } };
  }

  const headers = renderHeadersFile();
  if (!headers.ok) return { ok: false, error: { kind: "site-file", error: headers.error } };
  const redirects = renderRedirectsFile();
  if (!redirects.ok) return { ok: false, error: { kind: "site-file", error: redirects.error } };

  const files: PlannedFile[] = [];

  // Root page: the Default_Episode, or the empty-state page.
  if (defaultEpisode !== null) {
    const selectedId =
      defaultEpisode.fallbackId ?? listed.find((e) => e.id === defaultEpisode.episode.generatedFor)?.id;
    const rootInput: RenderInput = {
      kind: "published",
      episode: defaultEpisode.episode,
      audioSrc: `${basePath}/episode.mp3`,
    };
    files.push(
      textFile("index.html", renderPage(rootInput, buildPageText(config, basePath, viewsOf(listed, selectedId)))),
    );
    files.push(copyFile("episode.json", { path: defaultEpisode.jsonPath, sizeBytes: input.defaultJsonSizeBytes }));
    files.push(copyFile("episode.mp3", { path: defaultEpisode.mp3Path, sizeBytes: defaultEpisode.mp3SizeBytes }));
  } else {
    files.push(textFile("index.html", renderPage({ kind: "empty" }, buildPageText(config, basePath, []))));
  }

  for (const asset of input.assets) files.push(copyFile(asset.name, asset));

  // Per-episode pages and files. Every path is built from the validated id only.
  for (const e of listed) {
    const dir = `episodes/${e.id}`;
    const pageInput: RenderInput = {
      kind: "published",
      episode: e.episode,
      audioSrc: `${basePath}/episodes/${e.id}/episode.mp3`,
    };
    files.push(textFile(`${dir}/index.html`, renderPage(pageInput, buildPageText(config, basePath, viewsOf(listed, e.id)))));
    files.push(copyFile(`${dir}/episode.json`, e.jsonFile));
    files.push(copyFile(`${dir}/episode.mp3`, e.mp3File));
  }

  const listedIds = new Set(listed.map((e) => e.id));
  const indexEntries = input.archiveIndexEntries.filter((e) => e.status === "approved" && listedIds.has(e.id));
  files.push(textFile("episodes/index.json", serializeArchiveIndex({ entries: indexEntries })));

  files.push(textFile("404.html", renderPage({ kind: "not-found" }, buildPageText(config, basePath, []))));
  files.push(textFile("_headers", headers.value));
  files.push(textFile("_redirects", redirects.value));

  for (const f of files) {
    const size = sizeOf(f);
    if (size > limits.maxFileBytes) {
      return { ok: false, error: { kind: "file-too-large", path: f.path, sizeBytes: size } };
    }
  }
  if (files.length > limits.maxFileCount) {
    return { ok: false, error: { kind: "too-many-files", count: files.length } };
  }

  files.sort((a, b) => Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8")));
  return { ok: true, value: { files } };
}
