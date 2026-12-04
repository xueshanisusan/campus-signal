import { existsSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { Result } from "../types.js";
import {
  ARCHIVE_DIR,
  ARCHIVE_INDEX_FILE,
  type ArchiveEntry,
  type ArchiveIndex,
  type ArchiveIndexParseError,
  type ArchiveOrigin,
  type ArchiveStatus,
  parseArchiveIndex,
  serializeArchiveIndex,
} from "./archive-index.js";
import { measureMp3DurationSeconds } from "./duration.js";
import { type EpisodeJson, serializeEpisode } from "./episode-json.js";
import {
  EPISODE_JSON_FILE,
  EPISODE_MP3_FILE,
  type OwnershipCheck,
  writeAtomically,
} from "./publish.js";

export type ArchiveWriteError =
  | { kind: "lock-lost"; message: string }
  | { kind: "io-error"; message: string }
  | { kind: "id-conflict"; message: string };

type IoError = { kind: "io-error"; message: string };

function toIoError(e: unknown): IoError {
  return { kind: "io-error", message: e instanceof Error ? e.message : String(e) };
}

function archiveRoot(dir: string): string {
  return join(dir, ARCHIVE_DIR);
}

/** Reads and parses the Archive_Index. A missing file is an empty index. */
export function readArchiveIndex(
  dir: string,
): Result<ArchiveIndex, ArchiveIndexParseError | IoError> {
  const path = join(archiveRoot(dir), ARCHIVE_INDEX_FILE);
  if (!existsSync(path)) return { ok: true, value: { entries: [] } };
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    return { ok: false, error: toIoError(e) };
  }
  return parseArchiveIndex(text);
}

function sortNewestFirst(entries: ArchiveEntry[]): ArchiveEntry[] {
  return [...entries].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

function writeIndex(
  dir: string,
  index: ArchiveIndex,
  checkOwnership: OwnershipCheck,
): Result<void, ArchiveWriteError> {
  return writeAtomically(
    archiveRoot(dir),
    ARCHIVE_INDEX_FILE,
    serializeArchiveIndex({ entries: sortNewestFirst(index.entries) }),
    checkOwnership,
  );
}

/**
 * Writes one Archive_Copy: MP3, then episode.json, then the index entry, so the index
 * never references a missing file. Each file uses temp name + rename with an ownership check.
 */
export async function writeArchiveEntry(
  episode: EpisodeJson,
  mp3: Buffer,
  dir: string,
  origin: ArchiveOrigin,
  status: ArchiveStatus,
  checkOwnership: OwnershipCheck,
  options?: { reason?: string; replace?: boolean },
): Promise<Result<void, ArchiveWriteError>> {
  const id = episode.generatedFor;

  const duration = measureMp3DurationSeconds(mp3);
  if (!duration.ok) {
    return { ok: false, error: { kind: "io-error", message: `duration: ${duration.error.message}` } };
  }

  const current = readArchiveIndex(dir);
  if (!current.ok) {
    return { ok: false, error: { kind: "io-error", message: `archive index unreadable: ${current.error.message}` } };
  }
  const existing = current.value.entries.find((e) => e.id === id);
  if (existing !== undefined) {
    if (existing.origin !== origin) {
      return { ok: false, error: { kind: "id-conflict", message: `entry ${id} exists with origin ${existing.origin}` } };
    }
    if (options?.replace !== true) {
      return { ok: false, error: { kind: "id-conflict", message: `entry ${id} already exists` } };
    }
  }

  const copyDir = join(archiveRoot(dir), id);
  try {
    mkdirSync(copyDir, { recursive: true });
  } catch (e) {
    return { ok: false, error: toIoError(e) };
  }

  const mp3Result = writeAtomically(copyDir, EPISODE_MP3_FILE, mp3, checkOwnership);
  if (!mp3Result.ok) return mp3Result;
  const jsonResult = writeAtomically(copyDir, EPISODE_JSON_FILE, serializeEpisode(episode), checkOwnership);
  if (!jsonResult.ok) return jsonResult;

  const entry: ArchiveEntry = {
    id,
    storyCount: episode.stories.length,
    durationSeconds: Math.round(duration.value),
    origin,
    status,
  };
  if (status === "rejected" && options?.reason !== undefined) entry.reason = options.reason;

  const entries = current.value.entries.filter((e) => e.id !== id);
  entries.push(entry);
  return writeIndex(dir, { entries }, checkOwnership);
}

/**
 * Approves or rejects a pending-review entry. Rejecting deletes the Archive_Copy first,
 * then records the reason in the index.
 */
export function setArchiveEntryStatus(
  dir: string,
  id: string,
  status: "approved" | "rejected",
  checkOwnership: OwnershipCheck,
  reason?: string,
): Result<void, ArchiveWriteError | { kind: "not-found" }> {
  const current = readArchiveIndex(dir);
  if (!current.ok) {
    return { ok: false, error: { kind: "io-error", message: `archive index unreadable: ${current.error.message}` } };
  }
  const existing = current.value.entries.find((e) => e.id === id);
  if (existing === undefined || existing.status !== "pending-review") {
    return { ok: false, error: { kind: "not-found" } };
  }

  if (status === "rejected") {
    if (!checkOwnership().ok) {
      return { ok: false, error: { kind: "lock-lost", message: `lock ownership lost before rejecting ${id}` } };
    }
    const copyDir = join(archiveRoot(dir), id);
    for (const name of [EPISODE_MP3_FILE, EPISODE_JSON_FILE]) {
      try {
        unlinkSync(join(copyDir, name));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") return { ok: false, error: toIoError(e) };
      }
    }
  }

  const updated: ArchiveEntry = { ...existing, status };
  delete updated.reason;
  if (status === "rejected" && reason !== undefined) updated.reason = reason;

  const entries = current.value.entries.map((e) => (e.id === id ? updated : e));
  return writeIndex(dir, { entries }, checkOwnership);
}

/**
 * Records a `rejected` Archive_Entry for a date whose audio failed the duration gate.
 * Writes no Archive_Copy, only the index entry. Refuses to touch an existing entry.
 */
export function writeRejectedArchiveEntry(
  dir: string,
  entry: { id: string; storyCount: number; durationSeconds: number; origin: ArchiveOrigin; reason: string },
  checkOwnership: OwnershipCheck,
): Result<void, ArchiveWriteError> {
  const current = readArchiveIndex(dir);
  if (!current.ok) {
    return { ok: false, error: { kind: "io-error", message: `archive index unreadable: ${current.error.message}` } };
  }
  if (current.value.entries.some((e) => e.id === entry.id)) {
    return { ok: false, error: { kind: "id-conflict", message: `entry ${entry.id} already exists` } };
  }
  try {
    mkdirSync(archiveRoot(dir), { recursive: true });
  } catch (e) {
    return { ok: false, error: toIoError(e) };
  }
  const rejected: ArchiveEntry = { ...entry, durationSeconds: Math.round(entry.durationSeconds), status: "rejected" };
  return writeIndex(dir, { entries: [...current.value.entries, rejected] }, checkOwnership);
}
