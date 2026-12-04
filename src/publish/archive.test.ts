import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildMp3 } from "../../test/helpers/mp3.js";
import { readArchiveIndex, setArchiveEntryStatus, writeArchiveEntry } from "./archive.js";
import type { EpisodeJson } from "./episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE, type OwnershipCheck } from "./publish.js";

const owned: OwnershipCheck = () => ({ ok: true, value: undefined });

/** Ownership check that passes the first `okCalls` calls, then reports loss. */
function failingAfter(okCalls: number): OwnershipCheck {
  let calls = 0;
  return () =>
    ++calls <= okCalls ? { ok: true, value: undefined } : { ok: false, error: { kind: "not-owner" } };
}

function episodeFor(id: string, title = "T"): EpisodeJson {
  return { generatedFor: id, selectedItemIds: ["a"], stories: [{ guid: "a", title, script: "S" }] };
}

const mp3 = buildMp3({ seconds: 35 }).bytes;
const ID = "2026-11-20";

let dir: string;
const copyPath = (id: string, name: string): string => join(dir, "episodes", id, name);
const indexPath = (): string => join(dir, "episodes", "index.json");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "archive-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("writeArchiveEntry write order", () => {
  it("writes MP3, then JSON, then index, and the index lists the entry", async () => {
    const seen: boolean[][] = [];
    const res = await writeArchiveEntry(episodeFor(ID), mp3, dir, "backfill", "pending-review", () => {
      seen.push([
        existsSync(copyPath(ID, EPISODE_MP3_FILE)),
        existsSync(copyPath(ID, EPISODE_JSON_FILE)),
        existsSync(indexPath()),
      ]);
      return { ok: true, value: undefined };
    });
    expect(res.ok).toBe(true);
    // Checks run just before each rename: nothing visible, then MP3 only, then MP3+JSON.
    expect(seen).toEqual([
      [false, false, false],
      [true, false, false],
      [true, true, false],
    ]);
    const index = readArchiveIndex(dir);
    expect(index.ok && index.value.entries).toEqual([
      { id: ID, storyCount: 1, durationSeconds: 35, origin: "backfill", status: "pending-review" },
    ]);
    expect(readFileSync(copyPath(ID, EPISODE_MP3_FILE))).toEqual(mp3);
  });

  it("leaves no index when the failure comes after the MP3 (before JSON)", async () => {
    const res = await writeArchiveEntry(episodeFor(ID), mp3, dir, "build", "approved", failingAfter(1));
    expect(res).toEqual({ ok: false, error: expect.objectContaining({ kind: "lock-lost" }) });
    expect(existsSync(copyPath(ID, EPISODE_MP3_FILE))).toBe(true);
    expect(existsSync(copyPath(ID, EPISODE_JSON_FILE))).toBe(false);
    expect(existsSync(indexPath())).toBe(false);
  });

  it("leaves no index when the failure comes after the JSON (before index)", async () => {
    const res = await writeArchiveEntry(episodeFor(ID), mp3, dir, "build", "approved", failingAfter(2));
    expect(res.ok).toBe(false);
    expect(existsSync(copyPath(ID, EPISODE_JSON_FILE))).toBe(true);
    expect(existsSync(indexPath())).toBe(false);
  });

  it("keeps an existing index unchanged when a later write fails, and it never lists a missing file", async () => {
    await writeArchiveEntry(episodeFor("2026-11-10"), mp3, dir, "build", "approved", owned);
    const before = readFileSync(indexPath(), "utf8");
    const res = await writeArchiveEntry(episodeFor(ID), mp3, dir, "build", "approved", failingAfter(2));
    expect(res.ok).toBe(false);
    expect(readFileSync(indexPath(), "utf8")).toBe(before);
    const index = readArchiveIndex(dir);
    if (!index.ok) throw new Error("index");
    for (const e of index.value.entries) {
      expect(existsSync(copyPath(e.id, EPISODE_MP3_FILE))).toBe(true);
      expect(existsSync(copyPath(e.id, EPISODE_JSON_FILE))).toBe(true);
    }
  });
});

describe("writeArchiveEntry replace and conflict", () => {
  it("replaces a same-origin entry when replace is true", async () => {
    await writeArchiveEntry(episodeFor(ID, "old"), mp3, dir, "build", "approved", owned);
    const res = await writeArchiveEntry(episodeFor(ID, "new"), mp3, dir, "build", "approved", owned, {
      replace: true,
    });
    expect(res.ok).toBe(true);
    const index = readArchiveIndex(dir);
    expect(index.ok && index.value.entries).toHaveLength(1);
    expect(readFileSync(copyPath(ID, EPISODE_JSON_FILE), "utf8")).toContain("new");
  });

  it("returns id-conflict for a same-origin entry without replace", async () => {
    await writeArchiveEntry(episodeFor(ID), mp3, dir, "build", "approved", owned);
    const res = await writeArchiveEntry(episodeFor(ID), mp3, dir, "build", "approved", owned);
    expect(res).toEqual({ ok: false, error: expect.objectContaining({ kind: "id-conflict" }) });
  });

  it("returns id-conflict across origins even with replace, and changes nothing", async () => {
    await writeArchiveEntry(episodeFor(ID, "old"), mp3, dir, "backfill", "pending-review", owned);
    const before = readFileSync(indexPath(), "utf8");
    const res = await writeArchiveEntry(episodeFor(ID, "new"), mp3, dir, "build", "approved", owned, {
      replace: true,
    });
    expect(res).toEqual({ ok: false, error: expect.objectContaining({ kind: "id-conflict" }) });
    expect(readFileSync(indexPath(), "utf8")).toBe(before);
    expect(readFileSync(copyPath(ID, EPISODE_JSON_FILE), "utf8")).toContain("old");
  });
});

describe("setArchiveEntryStatus", () => {
  beforeEach(async () => {
    await writeArchiveEntry(episodeFor(ID), mp3, dir, "backfill", "pending-review", owned);
  });

  it("approves a pending-review entry and keeps its files", () => {
    const res = setArchiveEntryStatus(dir, ID, "approved", owned);
    expect(res.ok).toBe(true);
    const index = readArchiveIndex(dir);
    expect(index.ok && index.value.entries[0]?.status).toBe("approved");
    expect(existsSync(copyPath(ID, EPISODE_MP3_FILE))).toBe(true);
    expect(existsSync(copyPath(ID, EPISODE_JSON_FILE))).toBe(true);
  });

  it("rejects with a reason and deletes the Archive_Copy files", () => {
    const res = setArchiveEntryStatus(dir, ID, "rejected", owned, "bad-audio");
    expect(res.ok).toBe(true);
    const index = readArchiveIndex(dir);
    expect(index.ok && index.value.entries[0]).toMatchObject({ id: ID, status: "rejected", reason: "bad-audio" });
    expect(existsSync(copyPath(ID, EPISODE_MP3_FILE))).toBe(false);
    expect(existsSync(copyPath(ID, EPISODE_JSON_FILE))).toBe(false);
  });

  it("returns not-found for an unknown id and changes nothing", () => {
    const before = readFileSync(indexPath(), "utf8");
    const res = setArchiveEntryStatus(dir, "2026-01-01", "approved", owned);
    expect(res).toEqual({ ok: false, error: { kind: "not-found" } });
    expect(readFileSync(indexPath(), "utf8")).toBe(before);
  });

  it("returns not-found for an entry that is not pending-review", () => {
    setArchiveEntryStatus(dir, ID, "approved", owned);
    const res = setArchiveEntryStatus(dir, ID, "rejected", owned, "late");
    expect(res).toEqual({ ok: false, error: { kind: "not-found" } });
    expect(existsSync(copyPath(ID, EPISODE_MP3_FILE))).toBe(true);
  });

  it("deletes nothing when ownership is lost before rejecting", () => {
    const res = setArchiveEntryStatus(dir, ID, "rejected", failingAfter(0), "x");
    expect(res).toEqual({ ok: false, error: expect.objectContaining({ kind: "lock-lost" }) });
    expect(existsSync(copyPath(ID, EPISODE_MP3_FILE))).toBe(true);
  });
});
