import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildMp3 } from "../../test/helpers/mp3.js";
import { ARCHIVE_LIST_SIZE } from "../config/index.js";
import {
  ARCHIVE_DIR,
  ARCHIVE_INDEX_FILE,
  type ArchiveEntry,
  type ArchiveStatus,
  serializeArchiveIndex,
} from "../publish/archive-index.js";
import { type EpisodeJson, serializeEpisode } from "../publish/episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../publish/publish.js";
import { findListedEpisode, loadListedEpisodes } from "./episode-loader.js";

function episode(id: string): EpisodeJson {
  return {
    generatedFor: id,
    selectedItemIds: [`g-${id}`],
    stories: [{ guid: `g-${id}`, title: `Title ${id}`, script: `Script ${id}.` }],
  };
}

function entry(id: string, status: ArchiveStatus = "approved"): ArchiveEntry {
  const base: ArchiveEntry = { id, storyCount: 1, durationSeconds: 40, origin: "backfill", status };
  return status === "rejected" ? { ...base, reason: "listen-check-failed" } : base;
}

describe("loadListedEpisodes (archive)", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "loader-archive-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function writeIndexText(text: string): void {
    mkdirSync(join(dir, ARCHIVE_DIR), { recursive: true });
    writeFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), text);
  }

  function writeIndex(entries: ArchiveEntry[]): void {
    writeIndexText(serializeArchiveIndex({ entries }));
  }

  function writeCopy(id: string): void {
    const d = join(dir, ARCHIVE_DIR, id);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, EPISODE_JSON_FILE), serializeEpisode(episode(id)));
    writeFileSync(join(d, EPISODE_MP3_FILE), buildMp3({ seconds: 2 }).bytes);
  }

  it("returns an empty list without error when the index is missing", () => {
    expect(loadListedEpisodes(dir)).toEqual({ episodes: [], skipped: [] });
  });

  it("returns an empty list when the data dir itself is missing", () => {
    expect(loadListedEpisodes(join(dir, "nope"))).toEqual({ episodes: [], skipped: [] });
  });

  it.each([
    ["not JSON", "{ nope"],
    ["wrong shape", JSON.stringify({ entries: "x" })],
    ["bad status", JSON.stringify({ entries: [{ ...entry("2026-01-02"), status: "live" }] })],
  ])("tolerates a corrupt index (%s) without throwing", (_name, text) => {
    writeIndexText(text);
    const r = loadListedEpisodes(dir);
    expect(r.episodes).toEqual([]);
    expect(r.indexError).toBeDefined();
  });

  it("lists approved entries in index order with index metadata", () => {
    writeIndex([entry("2026-01-03"), entry("2026-01-02")]);
    writeCopy("2026-01-03");
    writeCopy("2026-01-02");
    const r = loadListedEpisodes(dir);
    expect(r.indexError).toBeUndefined();
    expect(r.episodes.map((e) => e.id)).toEqual(["2026-01-03", "2026-01-02"]);
    expect(r.episodes[0]).toMatchObject({ durationSeconds: 40, storyCount: 1 });
    expect(r.episodes[0]?.episode).toEqual(episode("2026-01-03"));
  });

  it("excludes one bad entry and keeps the others", () => {
    writeIndex([entry("2026-01-04"), entry("2026-01-03"), entry("2026-01-02")]);
    writeCopy("2026-01-04");
    // 2026-01-03: no copy at all
    writeCopy("2026-01-02");
    const r = loadListedEpisodes(dir);
    expect(r.episodes.map((e) => e.id)).toEqual(["2026-01-04", "2026-01-02"]);
    expect(r.skipped).toEqual([{ id: "2026-01-03", kind: "missing-copy" }]);
  });

  it("excludes entries with a corrupt episode.json or an empty MP3", () => {
    writeIndex([entry("2026-01-04"), entry("2026-01-03"), entry("2026-01-02")]);
    writeCopy("2026-01-04");
    writeFileSync(join(dir, ARCHIVE_DIR, "2026-01-04", EPISODE_JSON_FILE), "{ corrupt");
    writeCopy("2026-01-03");
    writeFileSync(join(dir, ARCHIVE_DIR, "2026-01-03", EPISODE_MP3_FILE), Buffer.alloc(0));
    writeCopy("2026-01-02");
    const r = loadListedEpisodes(dir);
    expect(r.episodes.map((e) => e.id)).toEqual(["2026-01-02"]);
    expect(r.skipped).toEqual([
      { id: "2026-01-04", kind: "invalid-copy" },
      { id: "2026-01-03", kind: "empty-mp3" },
    ]);
  });

  it("never lists or serves pending-review and rejected entries, even with valid copies", () => {
    writeIndex([
      entry("2026-01-05", "pending-review"),
      entry("2026-01-04", "rejected"),
      entry("2026-01-03", "approved"),
    ]);
    for (const id of ["2026-01-05", "2026-01-04", "2026-01-03"]) writeCopy(id);
    const r = loadListedEpisodes(dir);
    expect(r.episodes.map((e) => e.id)).toEqual(["2026-01-03"]);
    expect(r.skipped).toEqual([]);
    expect(findListedEpisode(r.episodes, "2026-01-05")).toBeUndefined();
    expect(findListedEpisode(r.episodes, "2026-01-04")).toBeUndefined();
    expect(findListedEpisode(r.episodes, "2026-01-03")?.id).toBe("2026-01-03");
  });

  it("lists nothing when no entry is approved", () => {
    writeIndex([entry("2026-01-05", "pending-review"), entry("2026-01-04", "rejected")]);
    writeCopy("2026-01-05");
    writeCopy("2026-01-04");
    expect(loadListedEpisodes(dir)).toEqual({ episodes: [], skipped: [] });
  });

  it("lists at most ARCHIVE_LIST_SIZE approved entries", () => {
    const ids = Array.from({ length: ARCHIVE_LIST_SIZE + 2 }, (_, i) => `2026-02-${String(20 - i).padStart(2, "0")}`);
    writeIndex(ids.map((id) => entry(id)));
    for (const id of ids) writeCopy(id);
    const r = loadListedEpisodes(dir);
    expect(r.episodes.map((e) => e.id)).toEqual(ids.slice(0, ARCHIVE_LIST_SIZE));
  });

  it("findListedEpisode matches ids by exact equality only", () => {
    writeIndex([entry("2026-01-03")]);
    writeCopy("2026-01-03");
    const { episodes } = loadListedEpisodes(dir);
    expect(findListedEpisode(episodes, "2026-01-03 ")).toBeUndefined();
    expect(findListedEpisode(episodes, "../2026-01-03")).toBeUndefined();
    expect(findListedEpisode(episodes, "")).toBeUndefined();
  });
});
