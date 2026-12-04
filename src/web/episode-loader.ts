import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ARCHIVE_LIST_SIZE } from "../config/index.js";
import { ARCHIVE_DIR, ARCHIVE_INDEX_FILE, parseArchiveIndex } from "../publish/archive-index.js";
import { type EpisodeJson, parseEpisode } from "../publish/episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../publish/publish.js";
import type { Result } from "../types.js";

export type PublishedEpisode = {
  episode: EpisodeJson;
  mp3Path: string;
  /** Size of episode.mp3 in bytes (always > 0). */
  mp3SizeBytes: number;
};

export type EpisodeLoadError =
  | { kind: "no-episode" }
  | { kind: "invalid-field"; field: string; message: string }
  | { kind: "empty-mp3" };

/**
 * Reads the published Episode_JSON and stats the Episode_MP3 in `dataDir`.
 * One readFileSync and one statSync per call. Read-only; never throws for
 * missing, unreadable, corrupt or empty files.
 */
export function loadEpisode(dataDir: string): Result<PublishedEpisode, EpisodeLoadError> {
  let text: string;
  try {
    text = readFileSync(join(dataDir, EPISODE_JSON_FILE), "utf8");
  } catch {
    return { ok: false, error: { kind: "no-episode" } };
  }

  const parsed = parseEpisode(text);
  if (!parsed.ok) {
    return {
      ok: false,
      error: { kind: "invalid-field", field: parsed.error.field, message: parsed.error.message },
    };
  }

  const mp3Path = join(dataDir, EPISODE_MP3_FILE);
  let size: number;
  try {
    const st = statSync(mp3Path);
    if (!st.isFile()) return { ok: false, error: { kind: "empty-mp3" } };
    size = st.size;
  } catch {
    return { ok: false, error: { kind: "empty-mp3" } };
  }
  if (size === 0) return { ok: false, error: { kind: "empty-mp3" } };

  return { ok: true, value: { episode: parsed.value, mp3Path, mp3SizeBytes: size } };
}

export type ListedEpisode = {
  /** Archive_Entry.id (YYYY-MM-DD). */
  id: string;
  episode: EpisodeJson;
  durationSeconds: number;
  storyCount: number;
};

export type ArchiveLoadError = { kind: string; field?: string };

export type ListedEpisodesResult = {
  episodes: ListedEpisode[];
  indexError?: ArchiveLoadError;
  skipped: { id: string; kind: string }[];
};

/**
 * Reads the Archive_Index and, for each approved entry, its Archive_Copy. Entries whose
 * copy is missing, unparsable or has an empty MP3 are skipped. Never throws. Returns at
 * most ARCHIVE_LIST_SIZE episodes in index order (newest first). A missing index is an
 * empty list without an error.
 */
export function loadListedEpisodes(dataDir: string): ListedEpisodesResult {
  const result: ListedEpisodesResult = { episodes: [], skipped: [] };
  try {
    let text: string;
    try {
      text = readFileSync(join(dataDir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return result;
      result.indexError = { kind: "io-error" };
      return result;
    }
    const index = parseArchiveIndex(text);
    if (!index.ok) {
      result.indexError = { kind: index.error.kind, field: index.error.field };
      return result;
    }
    for (const entry of index.value.entries) {
      if (entry.status !== "approved") continue;
      if (result.episodes.length >= ARCHIVE_LIST_SIZE) break;
      const loaded = loadArchiveCopy(dataDir, entry.id);
      if (!loaded.ok) {
        result.skipped.push({ id: entry.id, kind: loaded.error });
        continue;
      }
      result.episodes.push({
        id: entry.id,
        episode: loaded.value,
        durationSeconds: entry.durationSeconds,
        storyCount: entry.storyCount,
      });
    }
  } catch {
    result.indexError = { kind: "io-error" };
  }
  return result;
}

function loadArchiveCopy(dataDir: string, id: string): Result<EpisodeJson, string> {
  // `id` came from a parsed index (validated YYYY-MM-DD), never from a request.
  const dir = join(dataDir, ARCHIVE_DIR, id);
  let text: string;
  try {
    text = readFileSync(join(dir, EPISODE_JSON_FILE), "utf8");
  } catch {
    return { ok: false, error: "missing-copy" };
  }
  const parsed = parseEpisode(text);
  if (!parsed.ok) return { ok: false, error: "invalid-copy" };
  try {
    const st = statSync(join(dir, EPISODE_MP3_FILE));
    if (!st.isFile() || st.size === 0) return { ok: false, error: "empty-mp3" };
  } catch {
    return { ok: false, error: "empty-mp3" };
  }
  return { ok: true, value: parsed.value };
}

export type DefaultEpisode = {
  episode: EpisodeJson;
  /** Absolute path of the MP3 to serve for this default. */
  mp3Path: string;
  /** Size of the MP3 in bytes (always > 0). */
  mp3SizeBytes: number;
  /** Absolute path of the episode.json to serve for this default. */
  jsonPath: string;
  /** Archive id when the default is the newest Listed_Episode; undefined for the Latest_Pair. */
  fallbackId?: string;
};

/**
 * The Default_Episode: the Latest_Pair when it loads, otherwise the newest Listed_Episode
 * (`listed` is newest first), otherwise the Latest_Pair's load error (`no-episode` when the
 * pair is simply missing). Read-only; never throws. Archive paths are built from the id of
 * the listed entry, never from request text.
 */
export function loadDefaultEpisode(
  dataDir: string,
  listed: readonly ListedEpisode[],
): Result<DefaultEpisode, EpisodeLoadError> {
  const latest = loadEpisode(dataDir);
  if (latest.ok) {
    return {
      ok: true,
      value: {
        episode: latest.value.episode,
        mp3Path: latest.value.mp3Path,
        mp3SizeBytes: latest.value.mp3SizeBytes,
        jsonPath: join(dataDir, EPISODE_JSON_FILE),
      },
    };
  }
  const newest = listed[0];
  if (newest === undefined) return latest;
  const dir = join(dataDir, ARCHIVE_DIR, newest.id);
  const mp3Path = join(dir, EPISODE_MP3_FILE);
  let size: number;
  try {
    const st = statSync(mp3Path);
    if (!st.isFile() || st.size === 0) return latest;
    size = st.size;
  } catch {
    return latest;
  }
  return {
    ok: true,
    value: {
      episode: newest.episode,
      mp3Path,
      mp3SizeBytes: size,
      jsonPath: join(dir, EPISODE_JSON_FILE),
      fallbackId: newest.id,
    },
  };
}

/** Exact string-equality lookup by id; never builds a path from `id`. */
export function findListedEpisode(listed: readonly ListedEpisode[], id: string): ListedEpisode | undefined {
  return listed.find((e) => e.id === id);
}