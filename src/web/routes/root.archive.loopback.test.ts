import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMp3 } from "../../../test/helpers/mp3.js";
import { sampleEpisode, startWebTestServer, type WebTestServer } from "../../../test/helpers/web-server.js";
import { ARCHIVE_DIR, ARCHIVE_INDEX_FILE, serializeArchiveIndex } from "../../publish/archive-index.js";
import { serializeEpisode } from "../../publish/episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../../publish/publish.js";

const reads: string[] = [];

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: ((...args: Parameters<typeof actual.readFileSync>) => {
      reads.push(String(args[0]));
      return actual.readFileSync(...args);
    }) as typeof actual.readFileSync,
  };
});

const IDS = ["2026-11-20", "2026-11-19", "2026-11-18", "2026-11-17", "2026-11-16"];

describe("GET / with five Listed_Episodes (loopback)", () => {
  let s: WebTestServer;

  beforeEach(async () => {
    s = await startWebTestServer({ episode: sampleEpisode("2026-11-24", "Default story") });
    mkdirSync(join(s.dataDir, ARCHIVE_DIR), { recursive: true });
    writeFileSync(
      join(s.dataDir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE),
      serializeArchiveIndex({
        entries: IDS.map((id) => ({
          id,
          storyCount: 1,
          durationSeconds: 5,
          origin: "backfill" as const,
          status: "approved" as const,
        })),
      }),
    );
    for (const id of IDS) {
      const d = join(s.dataDir, ARCHIVE_DIR, id);
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, EPISODE_JSON_FILE), serializeEpisode(sampleEpisode(id, `Title ${id}`)));
      writeFileSync(join(d, EPISODE_MP3_FILE), buildMp3({ seconds: 2 }).bytes);
    }
  });

  afterEach(async () => {
    await s.close();
  });

  it("reads the index once, at most five archive episode.json files, first byte under 200 ms", async () => {
    reads.length = 0;
    const t0 = performance.now();
    const res = await fetch(`${s.baseUrl}/`);
    const reader = res.body!.getReader();
    const first = await reader.read();
    const firstByteMs = performance.now() - t0;
    await reader.cancel();

    expect(res.status).toBe(200);
    expect(first.value?.length ?? 0).toBeGreaterThan(0);
    expect(firstByteMs).toBeLessThan(200);

    const indexReads = reads.filter((p) => p.endsWith(ARCHIVE_INDEX_FILE));
    const archiveJsonReads = reads.filter(
      (p) => p.endsWith(EPISODE_JSON_FILE) && p.includes(ARCHIVE_DIR),
    );
    expect(indexReads).toHaveLength(1);
    expect(archiveJsonReads.length).toBeLessThanOrEqual(5);
  });
});
