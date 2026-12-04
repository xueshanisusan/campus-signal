import type { Result } from "../types.js";
import { isRealDate } from "./date.js";

/** File name of the Archive_Index inside the archive directory. */
export const ARCHIVE_INDEX_FILE = "index.json";

/** Directory name, under the data directory, that holds the archive. */
export const ARCHIVE_DIR = "episodes";

export type ArchiveOrigin = "build" | "backfill";
export type ArchiveStatus = "approved" | "pending-review" | "rejected";

export type ArchiveEntry = {
  /** YYYY-MM-DD, matches EpisodeJson.generatedFor. */
  id: string;
  storyCount: number;
  /** Episode length in seconds. */
  durationSeconds: number;
  origin: ArchiveOrigin;
  status: ArchiveStatus;
  /** Present only when status is "rejected". */
  reason?: string;
};

export type ArchiveIndex = { entries: ArchiveEntry[] };

export type ArchiveIndexParseError = { kind: "invalid-field"; field: string; message: string };

const ORIGINS: readonly string[] = ["build", "backfill"];
const STATUSES: readonly string[] = ["approved", "pending-review", "rejected"];

/** Serializes with a fixed key order: id, storyCount, durationSeconds, origin, status, reason?. */
export function serializeArchiveIndex(index: ArchiveIndex): string {
  return JSON.stringify({
    entries: index.entries.map((e) => {
      const base = {
        id: e.id,
        storyCount: e.storyCount,
        durationSeconds: e.durationSeconds,
        origin: e.origin,
        status: e.status,
      };
      return e.reason === undefined ? base : { ...base, reason: e.reason };
    }),
  });
}

function fail(field: string, message: string): Result<ArchiveIndex, ArchiveIndexParseError> {
  return { ok: false, error: { kind: "invalid-field", field, message } };
}

export function parseArchiveIndex(json: string): Result<ArchiveIndex, ArchiveIndexParseError> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    return fail("$", `invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return fail("$", "expected a JSON object");
  }
  const entries = (raw as Record<string, unknown>).entries;
  if (!Array.isArray(entries)) return fail("entries", "must be an array");

  const out: ArchiveEntry[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i++) {
    const p = `entries[${i}]`;
    const e: unknown = entries[i];
    if (typeof e !== "object" || e === null || Array.isArray(e)) {
      return fail(p, "must be an object");
    }
    const o = e as Record<string, unknown>;

    if (typeof o.id !== "string") return fail(`${p}.id`, "must be a string");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.id)) return fail(`${p}.id`, "must match YYYY-MM-DD");
    if (!isRealDate(o.id)) return fail(`${p}.id`, "must be a real calendar date");
    if (seen.has(o.id)) return fail(`${p}.id`, "must be unique");
    seen.add(o.id);

    if (typeof o.storyCount !== "number" || !Number.isInteger(o.storyCount) || o.storyCount < 0) {
      return fail(`${p}.storyCount`, "must be a non-negative integer");
    }
    if (
      typeof o.durationSeconds !== "number" ||
      !Number.isFinite(o.durationSeconds) ||
      o.durationSeconds < 0
    ) {
      return fail(`${p}.durationSeconds`, "must be a non-negative number");
    }
    if (typeof o.origin !== "string" || !ORIGINS.includes(o.origin)) {
      return fail(`${p}.origin`, "must be one of build, backfill");
    }
    if (typeof o.status !== "string" || !STATUSES.includes(o.status)) {
      return fail(`${p}.status`, "must be one of approved, pending-review, rejected");
    }

    const entry: ArchiveEntry = {
      id: o.id,
      storyCount: o.storyCount,
      durationSeconds: o.durationSeconds,
      origin: o.origin as ArchiveOrigin,
      status: o.status as ArchiveStatus,
    };
    if ("reason" in o) {
      if (o.status !== "rejected") return fail(`${p}.reason`, 'allowed only when status is "rejected"');
      if (typeof o.reason !== "string") return fail(`${p}.reason`, "must be a string");
      entry.reason = o.reason;
    }
    out.push(entry);
  }
  return { ok: true, value: { entries: out } };
}
