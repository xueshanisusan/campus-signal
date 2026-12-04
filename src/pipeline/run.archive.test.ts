import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPUS_TIMEZONE } from "../config/index.js";
import type { HttpClient } from "../lib/http.js";
import { createLogger } from "../lib/log.js";
import { ARCHIVE_DIR, ARCHIVE_INDEX_FILE, parseArchiveIndex, serializeArchiveIndex } from "../publish/archive-index.js";
import { generatedFor } from "../publish/generated-for.js";
import { EPISODE_JSON_FILE, EPISODE_MP3_FILE, publish } from "../publish/publish.js";
import { FakeLlm } from "../summarize/llm.js";
import { createCountingTtsAdapter } from "../../test/helpers/throwing-adapters.js";
import { runPipeline, type PipelineOutcome } from "./run.js";

// Wrap the real publish so a test can observe the archive state at the moment the Latest_Pair is written.
vi.mock("../publish/publish.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../publish/publish.js")>();
  return { ...actual, publish: vi.fn(actual.publish) };
});

const FIXTURE = readFileSync(join(process.cwd(), "content", "fixtures", "synthetic-3-items.xml"), "utf8");
const NOW = new Date("2026-11-20T18:00:00Z");
const BUILD_DATE = generatedFor(NOW, CAMPUS_TIMEZONE);

// About 60 words: three stories plus intro and outro land inside the length budget.
const STORY =
  "The team built a device that works well in early tests and the group says the results look promising. " +
  "The next step is a longer trial that will show how the design holds up over time. " +
  "The researchers also want to learn what it would cost to make more of them for wider use by the public.";

function feedHttp(xml: string): HttpClient {
  return { request: async () => ({ ok: true, value: { status: 200, body: xml } }) };
}

/** Every file path under `dir`, relative, sorted. */
function listFiles(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === "" ? e.name : `${prefix}/${e.name}`;
    if (e.isDirectory()) out.push(...listFiles(join(dir, e.name), rel));
    else out.push(rel);
  }
  return out.sort();
}

describe("pipeline archiving (Requirements 3.1, 3.2, 3.4, 3.5, 3.6)", () => {
  let root: string;
  let dir: string;
  let lockPath: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "run-archive-"));
    dir = join(root, "out");
    mkdirSync(dir);
    lockPath = join(root, "build.lock");
  });
  afterEach(() => {
    vi.mocked(publish).mockClear();
    rmSync(root, { recursive: true, force: true });
  });

  function run(llm: FakeLlm, tts: ReturnType<typeof createCountingTtsAdapter>, xml = FIXTURE): Promise<PipelineOutcome> {
    return runPipeline({
      http: feedHttp(xml),
      llm,
      tts,
      clock: () => NOW,
      dir,
      lockPath,
      logger: createLogger({ write: () => undefined }),
    });
  }

  it("writes the archive entry before the Latest_Pair", async () => {
    const real = (await vi.importActual<typeof import("../publish/publish.js")>("../publish/publish.js")).publish;
    let atPublish: { index: string; files: string[]; latestExists: boolean } | undefined;
    vi.mocked(publish).mockImplementationOnce(async (...args) => {
      atPublish = {
        index: readFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), "utf8"),
        files: listFiles(join(dir, ARCHIVE_DIR)),
        latestExists: existsSync(join(dir, EPISODE_JSON_FILE)) || existsSync(join(dir, EPISODE_MP3_FILE)),
      };
      return real(...args);
    });

    const out = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));
    expect(out.status).toBe("published");

    expect(atPublish).toBeDefined();
    expect(atPublish?.latestExists).toBe(false);
    expect(atPublish?.files).toEqual(
      [`${BUILD_DATE}/${EPISODE_JSON_FILE}`, `${BUILD_DATE}/${EPISODE_MP3_FILE}`, ARCHIVE_INDEX_FILE].sort(),
    );
    const index = parseArchiveIndex(atPublish?.index ?? "");
    expect(index.ok).toBe(true);
    if (index.ok) {
      expect(index.value.entries).toMatchObject([{ id: BUILD_DATE, origin: "build", status: "approved" }]);
    }

    // The Latest_Pair now exists and matches the archived copy.
    const copyDir = join(dir, ARCHIVE_DIR, BUILD_DATE);
    expect(readFileSync(join(dir, EPISODE_JSON_FILE)).equals(readFileSync(join(copyDir, EPISODE_JSON_FILE)))).toBe(true);
    expect(readFileSync(join(dir, EPISODE_MP3_FILE)).equals(readFileSync(join(copyDir, EPISODE_MP3_FILE)))).toBe(true);
  });

  it("a failed archive write publishes nothing", async () => {
    // A regular file where the archive directory should be makes the archive write fail.
    writeFileSync(join(dir, ARCHIVE_DIR), "not a directory");

    const out = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));

    expect(out).toMatchObject({ status: "failed", stage: "publish", reason: "io-error" });
    expect(publish).not.toHaveBeenCalled();
    expect(existsSync(join(dir, EPISODE_JSON_FILE))).toBe(false);
    expect(existsSync(join(dir, EPISODE_MP3_FILE))).toBe(false);
  });

  it("an existing backfill entry for the build date fails the build with archive-id-conflict", async () => {
    const archiveRoot = join(dir, ARCHIVE_DIR);
    mkdirSync(archiveRoot);
    const indexText = serializeArchiveIndex({
      entries: [{ id: BUILD_DATE, storyCount: 2, durationSeconds: 70, origin: "backfill", status: "approved" }],
    });
    writeFileSync(join(archiveRoot, ARCHIVE_INDEX_FILE), indexText);

    const out = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));

    expect(out).toEqual({ status: "failed", stage: "publish", reason: "archive-id-conflict" });
    expect(publish).not.toHaveBeenCalled();
    expect(existsSync(join(dir, EPISODE_JSON_FILE))).toBe(false);
    expect(existsSync(join(dir, EPISODE_MP3_FILE))).toBe(false);
    expect(readFileSync(join(archiveRoot, ARCHIVE_INDEX_FILE), "utf8")).toBe(indexText);
    expect(listFiles(archiveRoot)).toEqual([ARCHIVE_INDEX_FILE]);
  });

  it("an unchanged Selected_Set writes no archive file and makes no TTS or LLM call", async () => {
    const first = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));
    expect(first.status).toBe("published");

    const filesBefore = listFiles(dir);
    const indexBefore = readFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE));

    const llm = new FakeLlm(STORY);
    const tts = createCountingTtsAdapter(70);
    const out = await run(llm, tts);

    expect(out).toEqual({ status: "unchanged" });
    expect(tts.calls).toBe(0);
    expect(llm.calls).toHaveLength(0);
    expect(listFiles(dir)).toEqual(filesBefore);
    expect(readFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE)).equals(indexBefore)).toBe(true);
  });

  it("a build that publishes nothing writes no archive file", async () => {
    const tts = createCountingTtsAdapter(70);
    const out = await run(new FakeLlm("The team built a device."), tts);

    expect(out).toEqual({ status: "no-briefing", reason: "script-too-short" });
    expect(tts.calls).toBe(0);
    expect(existsSync(join(dir, ARCHIVE_DIR))).toBe(false);
    expect(listFiles(dir)).toEqual([]);
  });

  it("archiving adds no TTS or LLM call to a published build", async () => {
    const llm = new FakeLlm(STORY);
    const tts = createCountingTtsAdapter(70);
    const out = await run(llm, tts);

    expect(out.status).toBe("published");
    if (out.status !== "published") return;
    // One synthesis call. Pass 1 summarizes each story once; pass 2 runs again only for one or two survivors.
    const n = out.selectedItemIds.length;
    expect(tts.calls).toBe(1);
    expect(llm.calls).toHaveLength(n <= 2 ? 2 * n : n);
    expect(listFiles(join(dir, ARCHIVE_DIR))).toHaveLength(3);
  });

  it("a replacement build of the same date overwrites its own build entry", async () => {
    const first = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));
    expect(first.status).toBe("published");

    // Remove the Latest_Pair so the Selected_Set counts as changed; the archive entry stays.
    rmSync(join(dir, EPISODE_JSON_FILE));
    rmSync(join(dir, EPISODE_MP3_FILE));

    const out = await run(new FakeLlm(STORY), createCountingTtsAdapter(70));
    expect(out.status).toBe("published");
    const index = parseArchiveIndex(readFileSync(join(dir, ARCHIVE_DIR, ARCHIVE_INDEX_FILE), "utf8"));
    expect(index.ok && index.value.entries.filter((e) => e.id === BUILD_DATE)).toHaveLength(1);
  });
});
