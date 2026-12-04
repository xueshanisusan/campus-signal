import { mkdirSync, readdirSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildMp3 } from "../../../test/helpers/mp3.js";
import { sampleEpisode, startWebTestServer, type WebTestServer } from "../../../test/helpers/web-server.js";
import {
  ARCHIVE_DIR,
  ARCHIVE_INDEX_FILE,
  type ArchiveEntry,
  type ArchiveStatus,
  serializeArchiveIndex,
} from "../../publish/archive-index.js";
import { serializeEpisode } from "../../publish/episode-json.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE } from "../../publish/publish.js";

const OLD = "2026-11-20";
const PENDING = "2026-11-19";
const REJECTED = "2026-11-18";

function entry(id: string, status: ArchiveStatus): ArchiveEntry {
  const base: ArchiveEntry = { id, storyCount: 1, durationSeconds: 5, origin: "backfill", status };
  return status === "rejected" ? { ...base, reason: "listen-check-failed" } : base;
}

function writeArchive(dir: string, entries: ArchiveEntry[], seconds = 3): Map<string, Buffer> {
  const mp3s = new Map<string, Buffer>();
  mkdirSync(join(dir, ARCHIVE_DIR), { recursive: true });
  writeFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), serializeArchiveIndex({ entries }));
  for (const [i, e] of entries.entries()) {
    const d = join(dir, ARCHIVE_DIR, e.id);
    mkdirSync(d, { recursive: true });
    const mp3 = buildMp3({ seconds: seconds + i }).bytes;
    mp3s.set(e.id, mp3);
    writeFileSync(join(d, EPISODE_JSON_FILE), serializeEpisode(sampleEpisode(e.id, `Title ${e.id}`)));
    writeFileSync(join(d, EPISODE_MP3_FILE), mp3);
  }
  return mp3s;
}

function snapshot(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else out.push(`${p}|${st.size}|${st.mtimeMs}`);
    }
  };
  walk(dir);
  return out;
}

describe("episode query routes", () => {
  let s: WebTestServer;
  let mp3s: Map<string, Buffer>;

  beforeEach(async () => {
    s = await startWebTestServer({ episode: sampleEpisode("2026-11-24", "Default story") });
    mp3s = writeArchive(s.dataDir, [
      entry(OLD, "approved"),
      entry(PENDING, "pending-review"),
      entry(REJECTED, "rejected"),
    ]);
  });

  afterEach(async () => {
    await s.close();
  });

  it("serves the matching Archive_Copy MP3 with range, ETag, 304 and HEAD", async () => {
    const bytes = mp3s.get(OLD)!;
    const url = `${s.baseUrl}/episode.mp3?episode=${OLD}`;

    const full = await fetch(url);
    expect(full.status).toBe(200);
    expect(full.headers.get("accept-ranges")).toBe("bytes");
    expect(Buffer.from(await full.arrayBuffer()).equals(bytes)).toBe(true);
    const etag = full.headers.get("etag");
    expect(etag).toBeTruthy();

    const ranged = await fetch(url, { headers: { Range: "bytes=10-19" } });
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get("content-range")).toBe(`bytes 10-19/${bytes.length}`);
    expect(Buffer.from(await ranged.arrayBuffer()).equals(bytes.subarray(10, 20))).toBe(true);

    const bad = await fetch(url, { headers: { Range: `bytes=${bytes.length + 5}-` } });
    expect(bad.status).toBe(416);

    const cached = await fetch(url, { headers: { "If-None-Match": etag! } });
    expect(cached.status).toBe(304);
    expect(await cached.text()).toBe("");

    const head = await fetch(url, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe(String(bytes.length));
    expect(head.headers.get("etag")).toBe(etag);
    expect(await head.text()).toBe("");

    // The default MP3 is a different file with a different ETag.
    const def = await fetch(`${s.baseUrl}/episode.mp3`);
    expect(def.headers.get("etag")).not.toBe(etag);
    await def.arrayBuffer();
  });

  it("serves the matching episode.json with ETag, 304 and HEAD", async () => {
    const url = `${s.baseUrl}/episode.json?episode=${OLD}`;
    const res = await fetch(url);
    expect(res.status).toBe(200);
    const stored = readFileSync(join(s.dataDir, ARCHIVE_DIR, OLD, EPISODE_JSON_FILE), "utf8");
    expect(await res.text()).toBe(stored);
    const etag = res.headers.get("etag")!;
    expect((await fetch(url, { headers: { "If-None-Match": etag } })).status).toBe(304);
    const head = await fetch(url, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("GET /?episode=<id> selects that copy and logs episodeId", async () => {
    const res = await fetch(`${s.baseUrl}/?episode=${OLD}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`Title ${OLD}`);
    expect(html).toContain(`/episode.mp3?episode=${OLD}`);
    await new Promise((r) => setTimeout(r, 30));
    const line = s.logLines().find((l) => l["event"] === "request" && l["route"] === "/");
    expect(line?.["episodeId"]).toBe(OLD);
  });

  const BAD_QUERIES: [string, string][] = [
    ["repeated", `episode=${OLD}&episode=${OLD}`],
    ["empty", "episode="],
    ["unknown", "episode=2000-01-01"],
    ["traversal", "episode=..%2F..%2Fepisode"],
    ["pending-review", `episode=${PENDING}`],
    ["rejected", `episode=${REJECTED}`],
  ];

  for (const path of ["/", "/episode.json", "/episode.mp3"]) {
    for (const [name, qs] of BAD_QUERIES) {
      it(`${path}?${name} is 404 episode-not-found`, async () => {
        const res = await fetch(`${s.baseUrl}${path}?${qs}`);
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ error: "episode-not-found" });
        const head = await fetch(`${s.baseUrl}${path}?${qs}`, { method: "HEAD" });
        expect(head.status).toBe(404);
      });
    }
  }

  it("serves the Default_Episode unchanged without the parameter", async () => {
    const page = await fetch(`${s.baseUrl}/`);
    const html = await page.text();
    expect(html).toContain("Default story");
    expect(html).toContain('src="/episode.mp3"');
    const json = await fetch(`${s.baseUrl}/episode.json`);
    expect(JSON.parse(await json.text()).generatedFor).toBe("2026-11-24");
    const mp3 = await fetch(`${s.baseUrl}/episode.mp3`);
    expect(Buffer.from(await mp3.arrayBuffer()).length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 30));
    for (const l of s.logLines().filter((x) => x["event"] === "request")) {
      expect(l).not.toHaveProperty("episodeId");
    }
  });

  it("writes no file for any episode request", async () => {
    const before = snapshot(s.dataDir);
    for (const qs of [`episode=${OLD}`, "episode=", "episode=nope", `episode=${PENDING}`]) {
      for (const p of ["/", "/episode.json", "/episode.mp3"]) {
        await (await fetch(`${s.baseUrl}${p}?${qs}`)).arrayBuffer();
      }
    }
    expect(snapshot(s.dataDir)).toEqual(before);
  });

  it("makes no outbound call (external fetch is blocked in this suite)", async () => {
    // The no-network setup throws on non-loopback access; loopback requests above succeed.
    await expect(fetch("http://example.com/")).rejects.toBeDefined();
  });
});

describe("archive problem logging", () => {
  let s: WebTestServer;

  beforeEach(async () => {
    s = await startWebTestServer({ episode: sampleEpisode("2026-11-24", "Default story") });
  });

  afterEach(async () => {
    await s.close();
  });

  async function logsAfter(path: string): Promise<Record<string, unknown>[]> {
    const res = await fetch(`${s.baseUrl}${path}`);
    const status = res.status;
    await res.arrayBuffer();
    expect([200, 404]).toContain(status);
    await new Promise((r) => setTimeout(r, 30));
    return s.logLines();
  }

  it("logs the Episode_Id and error kind of a skipped entry without changing the response", async () => {
    writeArchive(s.dataDir, [entry(OLD, "approved"), entry("2026-11-17", "approved")]);
    writeFileSync(join(s.dataDir, ARCHIVE_DIR, "2026-11-17", EPISODE_JSON_FILE), "{ corrupt");
    const res = await fetch(`${s.baseUrl}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Default story");
    await new Promise((r) => setTimeout(r, 30));
    const skipped = s.logLines().filter((l) => l["event"] === "archive-entry-skipped");
    expect(skipped).toHaveLength(1);
    expect(skipped[0]).toMatchObject({ episodeId: "2026-11-17", kind: "invalid-copy", route: "/" });
  });

  it("logs one line with kind and field for an index error; the page still renders", async () => {
    mkdirSync(join(s.dataDir, ARCHIVE_DIR), { recursive: true });
    writeFileSync(
      join(s.dataDir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE),
      JSON.stringify({ entries: [{ ...entry(OLD, "approved"), status: "live" }] }),
    );
    const lines = await logsAfter("/");
    const errs = lines.filter((l) => l["event"] === "archive-index-error");
    expect(errs).toHaveLength(1);
    expect(typeof errs[0]?.["kind"]).toBe("string");
    expect(errs[0]).toHaveProperty("field");
    expect(JSON.stringify(errs[0])).not.toContain("live");
  });

  it("logs a skipped entry on an unmatched episode lookup too, still 404", async () => {
    writeArchive(s.dataDir, [entry(OLD, "approved")]);
    writeFileSync(join(s.dataDir, ARCHIVE_DIR, OLD, EPISODE_MP3_FILE), Buffer.alloc(0));
    const res = await fetch(`${s.baseUrl}/episode.mp3?episode=${OLD}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "episode-not-found" });
    await new Promise((r) => setTimeout(r, 30));
    expect(
      s.logLines().find((l) => l["event"] === "archive-entry-skipped"),
    ).toMatchObject({ episodeId: OLD, kind: "empty-mp3" });
  });

  it("logs nothing extra for a missing index", async () => {
    const lines = await logsAfter("/");
    expect(lines.some((l) => String(l["event"]).startsWith("archive-"))).toBe(false);
  });
});
