import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { WebConfig } from "../../config/index.js";
import { ARCHIVE_DIR, ARCHIVE_INDEX_FILE, parseArchiveIndex, type ArchiveEntry } from "../../publish/archive-index.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../../publish/publish.js";
import type { Result } from "../../types.js";
import { loadDefaultEpisode, loadListedEpisodes, type ArchiveLoadError } from "../episode-loader.js";
import type { SiteInput, SiteListedEpisode, SourceFile } from "./plan.js";

/** Names of the two static assets the site copies from the asset directory. */
const ASSET_NAMES: readonly string[] = ["signal.css", "player.js"];

export type SiteReadError = { kind: "read-failed"; message: string };

/** An archive entry the reader left out, with the loader's reason (for example `missing-copy`). */
export type SkippedEntry = { id: string; kind: string };

export type SiteReadValue = {
  input: SiteInput;
  /** Archive entries that were not listed because their copy is damaged. The caller logs them. */
  skipped: readonly SkippedEntry[];
  /** Set when the Archive_Index itself could not be read or parsed; the site then has no archive. */
  indexError?: ArchiveLoadError;
};

function fileSize(path: string): number | null {
  try {
    const st = statSync(path);
    return st.isFile() ? st.size : null;
  } catch {
    return null;
  }
}

/**
 * Reads the Data_Dir and the two assets into a SiteInput. Read-only: it opens no file for
 * writing, reads no MP3 bytes (sizes come from `statSync`) and never reads `.env`. The raw
 * `episode.json` files are not read here; the writer copies them as stored.
 */
export function readSiteInput(
  dataDir: string,
  assetDir: string,
  config: WebConfig,
  basePath: string,
): Result<SiteReadValue, SiteReadError> {
  const assets: SourceFile[] = [];
  for (const name of ASSET_NAMES) {
    const path = join(assetDir, name);
    const sizeBytes = fileSize(path);
    if (sizeBytes === null) {
      return { ok: false, error: { kind: "read-failed", message: `asset not readable: ${name}` } };
    }
    assets.push({ name, path, sizeBytes });
  }

  const loaded = loadListedEpisodes(dataDir);

  const listed: SiteListedEpisode[] = [];
  for (const e of loaded.episodes) {
    const dir = join(dataDir, ARCHIVE_DIR, e.id);
    const jsonPath = join(dir, EPISODE_JSON_FILE);
    const mp3Path = join(dir, EPISODE_MP3_FILE);
    const jsonSize = fileSize(jsonPath);
    const mp3Size = fileSize(mp3Path);
    if (jsonSize === null || mp3Size === null || mp3Size === 0) {
      return { ok: false, error: { kind: "read-failed", message: `archive files changed while reading: ${e.id}` } };
    }
    listed.push({
      ...e,
      jsonFile: { name: EPISODE_JSON_FILE, path: jsonPath, sizeBytes: jsonSize },
      mp3File: { name: EPISODE_MP3_FILE, path: mp3Path, sizeBytes: mp3Size },
    });
  }

  const def = loadDefaultEpisode(dataDir, loaded.episodes);
  const defaultEpisode = def.ok ? def.value : null;
  let defaultJsonSizeBytes = 0;
  if (defaultEpisode !== null) {
    const size = fileSize(defaultEpisode.jsonPath);
    if (size === null) {
      return { ok: false, error: { kind: "read-failed", message: "default episode.json not readable" } };
    }
    defaultJsonSizeBytes = size;
  }

  let archiveIndexEntries: ArchiveEntry[] = [];
  if (listed.length > 0) {
    try {
      const text = readFileSync(join(dataDir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), "utf8");
      const parsed = parseArchiveIndex(text);
      if (!parsed.ok) {
        return { ok: false, error: { kind: "read-failed", message: "archive index not parsable" } };
      }
      const ids = new Set(listed.map((e) => e.id));
      archiveIndexEntries = parsed.value.entries.filter((e) => e.status === "approved" && ids.has(e.id));
    } catch {
      return { ok: false, error: { kind: "read-failed", message: "archive index not readable" } };
    }
  }

  const value: SiteReadValue = {
    input: { basePath, config, defaultEpisode, defaultJsonSizeBytes, listed, archiveIndexEntries, assets },
    skipped: loaded.skipped,
  };
  if (loaded.indexError !== undefined) value.indexError = loaded.indexError;
  return { ok: true, value };
}
