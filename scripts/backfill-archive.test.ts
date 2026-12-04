import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORY_WORDS_PASS_1, STORY_WORDS_PASS_2_ONE_STORY } from "../src/config/index.js";
import type { HttpClient } from "../src/lib/http.js";
import { createLogger } from "../src/lib/log.js";
import { parseArchiveIndex, type ArchiveIndex } from "../src/publish/archive-index.js";
import { serializeEpisode } from "../src/publish/episode-json.js";
import { FakeLlm, type LlmError, type LlmRequest } from "../src/summarize/llm.js";
import type { TtsAdapter, TtsError } from "../src/tts/tts.js";
import type { Result } from "../src/types.js";
import { buildDefaultFakeTtsMp3 } from "../test/helpers/mp3.js";

// Records every file the script (and this test) reads, to prove `.env` is never read.
const reads = vi.hoisted(() => [] as string[]);
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const readFileSync = ((p: unknown, ...rest: unknown[]) => {
    reads.push(String(p));
    return (actual.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
  }) as typeof actual.readFileSync;
  return { ...actual, readFileSync };
});

import { main } from "./backfill-archive.js";

const FIXTURE = readFileSync(join(process.cwd(), "content", "fixtures", "synthetic-3-items.xml"), "utf8");
const NOW = new Date("2026-11-24T17:00:00Z");
const EARLY = new Date("2026-11-10T17:00:00Z"); // every fixture item is in the future: empty plan
const OR_KEY = "sk-or-SECRET-openrouter-1234";
const LLM_KEY = "sk-llm-SECRET-llm-5678";
const GOOD_ENV = { TTS_ENGINE: "seed", LLM_MODE: "http", OPENROUTER_API_KEY: OR_KEY, LLM_API_KEY: LLM_KEY };
const DATES = ["2026-11-16", "2026-11-18", "2026-11-20"];

const LEADS: Record<string, string> = {
  Quartzfield: "The Quartzfield Institute built a floating buoy that turns ocean waves into fresh drinking water.",
  Eastbrook: "The Eastbrook Learning Lab followed 2,400 undergraduates and found regular sleepers remember more.",
  Northgate: "The Northgate Sound Library digitized 1,200 magnetic tapes of Arctic birdsong.",
};
const FILLER = "The team shares the results and keeps working on the project with partners and the public".split(" ");

function story(lead: string, n: number): string {
  const words = lead.split(" ");
  for (let i = 0; words.length < n; i++) words.push(FILLER[i % FILLER.length]!);
  const out = words.slice(0, n).join(" ");
  return out.endsWith(".") ? out : `${out}.`;
}

function makeLlm(words: Record<number, number> = { [STORY_WORDS_PASS_1]: 70, 110: 100, [STORY_WORDS_PASS_2_ONE_STORY]: 125 }): FakeLlm {
  return new FakeLlm((req: LlmRequest): Result<string, LlmError> => {
    const name = Object.keys(LEADS).find((k) => req.prompt.includes(k))!;
    const target = Number(/about (\d+) words/.exec(req.prompt)![1]);
    return { ok: true, value: story(LEADS[name]!, words[target] ?? 20) };
  });
}

type SpyTts = TtsAdapter & { calls: number };
function spyTts(seconds = 61): SpyTts {
  const spy: SpyTts = {
    calls: 0,
    async synthesize() {
      spy.calls++;
      return { ok: true, value: buildDefaultFakeTtsMp3(seconds).bytes };
    },
  };
  return spy;
}

describe("backfill-archive main", () => {
  let dir: string;
  let out: string;
  let err: string;
  let logLines: string[];
  let httpCalls: number;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "backfill-"));
    out = "";
    err = "";
    logLines = [];
    httpCalls = 0;
    reads.length = 0;
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const http: HttpClient = {
    request: async () => {
      httpCalls++;
      return { ok: true, value: { status: 200, body: FIXTURE } };
    },
  };

  function run(
    argv: string[],
    over: { env?: Record<string, string>; llm?: FakeLlm; tts?: TtsAdapter; now?: Date } = {},
  ): Promise<number> {
    const env = over.env ?? GOOD_ENV;
    return main({
      argv,
      env,
      http,
      llm: over.llm ?? makeLlm(),
      tts: over.tts ?? spyTts(),
      clock: () => over.now ?? NOW,
      dir,
      logger: createLogger({ write: (l) => logLines.push(l), secrets: [OR_KEY, LLM_KEY] }),
      stdout: { write: (t) => (out += t) },
      stderr: { write: (t) => (err += t) },
    });
  }

  const indexPath = (): string => join(dir, "episodes", "index.json");
  const readIndex = (): ArchiveIndex => {
    if (!existsSync(indexPath())) return { entries: [] };
    const parsed = parseArchiveIndex(readFileSync(indexPath(), "utf8"));
    if (!parsed.ok) throw new Error("bad index");
    return parsed.value;
  };

  describe("environment checks (4.1-4.3)", () => {
    const cases: Array<[string, Record<string, string | undefined>, string]> = [
      ["TTS_ENGINE missing", { ...GOOD_ENV, TTS_ENGINE: undefined }, "TTS_ENGINE"],
      ["TTS_ENGINE piper", { ...GOOD_ENV, TTS_ENGINE: "piper" }, "TTS_ENGINE"],
      ["LLM_MODE missing", { ...GOOD_ENV, LLM_MODE: undefined }, "LLM_MODE"],
      ["LLM_MODE kiro-cli", { ...GOOD_ENV, LLM_MODE: "kiro-cli" }, "LLM_MODE"],
      ["OPENROUTER_API_KEY missing", { ...GOOD_ENV, OPENROUTER_API_KEY: undefined }, "OPENROUTER_API_KEY"],
      ["LLM_API_KEY empty", { ...GOOD_ENV, LLM_API_KEY: "" }, "LLM_API_KEY"],
    ];
    it.each(cases)("%s exits non-zero before any call", async (_name, env, variable) => {
      const llm = makeLlm();
      const tts = spyTts();
      const code = await run(["--confirm-spend"], { env: env as Record<string, string>, llm, tts });
      expect(code).not.toBe(0);
      expect(err).toContain(variable);
      expect(httpCalls).toBe(0);
      expect(llm.calls).toHaveLength(0);
      expect(tts.calls).toBe(0);
      expect(existsSync(join(dir, "episodes"))).toBe(false);
    });
  });

  describe("dry run and spend guards (4.4, 4.5, 4.7, 5.2)", () => {
    it("dry run is the default: plan printed, no LLM, TTS or file", async () => {
      const llm = makeLlm();
      const tts = spyTts();
      expect(await run([], { llm, tts })).toBe(0);
      expect(httpCalls).toBeGreaterThan(0);
      for (const d of DATES) expect(out).toContain(d);
      expect(out).toContain("Maximum TTS calls this run: 5");
      expect(out).toContain("Estimated cost");
      expect(out).toContain("Dry run");
      expect(llm.calls).toHaveLength(0);
      expect(tts.calls).toBe(0);
      expect(existsSync(indexPath())).toBe(false);
    });

    it("--dry-run wins over --confirm-spend", async () => {
      const tts = spyTts();
      expect(await run(["--dry-run", "--confirm-spend"], { tts })).toBe(0);
      expect(tts.calls).toBe(0);
    });

    it("--confirm-spend generates one pending-review entry per date and lists them for listening", async () => {
      const tts = spyTts();
      expect(await run(["--confirm-spend"], { tts })).toBe(0);
      expect(tts.calls).toBe(3);
      const entries = readIndex().entries;
      expect(entries.map((e) => e.id).sort()).toEqual(DATES);
      for (const e of entries) {
        expect(e).toMatchObject({ status: "pending-review", origin: "backfill" });
        expect(existsSync(join(dir, "episodes", e.id, "episode.mp3"))).toBe(true);
        expect(out).toContain(`New pending-review episode ${e.id}`);
      }
      expect(out).toContain("Seed_Listen_Check");
      expect(out).toContain("TTS calls made: 3");
    });

    it("--max-tts-calls caps the TTS calls", async () => {
      const tts = spyTts();
      expect(await run(["--confirm-spend", "--max-tts-calls", "2"], { tts })).toBe(0);
      expect(tts.calls).toBe(2);
      expect(readIndex().entries).toHaveLength(2);
      expect(out).toContain("Maximum TTS calls this run: 2");
    });

    it.each([["0"], ["abc"]])("--max-tts-calls %s is refused", async (v) => {
      expect(await run(["--confirm-spend", "--max-tts-calls", v])).not.toBe(0);
      expect(httpCalls).toBe(0);
    });
  });

  describe("lock, .env and secrets (4.9, 4.10)", () => {
    it("skips with exit 0 when a live build holds the lock", async () => {
      const lock = JSON.stringify({ pid: 1, startedAtMs: NOW.getTime() - 1000, buildId: "other" });
      writeFileSync(join(dir, ".build.lock"), lock);
      const tts = spyTts();
      expect(await run(["--confirm-spend"], { tts })).toBe(0);
      expect(httpCalls).toBe(0);
      expect(tts.calls).toBe(0);
      expect(readFileSync(join(dir, ".build.lock"), "utf8")).toBe(lock);
      expect(logLines.some((l) => l.includes("skipped-locked"))).toBe(true);
    });

    it("releases the lock after a run", async () => {
      await run(["--confirm-spend"]);
      expect(existsSync(join(dir, ".build.lock"))).toBe(false);
    });

    it("never reads a .env file", async () => {
      await run(["--confirm-spend"]);
      await run(["--approve", "2026-11-16"]);
      expect(reads.length).toBeGreaterThan(0);
      expect(reads.filter((p) => /(^|[\\/])\.env($|\.)/.test(p))).toEqual([]);
    });

    it("prints no secret to stdout, stderr or the log", async () => {
      const failing: TtsAdapter = {
        async synthesize() {
          const error: TtsError = { kind: "unauthorized", message: `bad key ${OR_KEY}`, attempts: 1 };
          return { ok: false, error };
        },
      };
      await run(["--confirm-spend"], { tts: failing });
      await run(["--confirm-spend"], { env: { ...GOOD_ENV, TTS_ENGINE: "piper" } });
      const all = out + err + logLines.join("\n");
      expect(all).not.toContain(OR_KEY);
      expect(all).not.toContain(LLM_KEY);
      expect(all.length).toBeGreaterThan(0);
    });
  });

  describe("generation outcomes (6.4, 6.6, 6.7, 6.11)", () => {
    it("a TTS error stops the run with non-zero exit and writes no entry", async () => {
      let calls = 0;
      const failing: TtsAdapter = {
        async synthesize() {
          calls++;
          return { ok: false, error: { kind: "server-error", message: "502", attempts: 2 } };
        },
      };
      expect(await run(["--confirm-spend"], { tts: failing })).not.toBe(0);
      expect(calls).toBe(1);
      expect(readIndex().entries).toEqual([]);
      expect(existsSync(join(dir, "episodes", DATES[2]!))).toBe(false);
      expect(err).toContain("server-error");
    });

    it("a duration below the minimum is recorded as rejected and the run continues", async () => {
      const tts = spyTts(30);
      expect(await run(["--confirm-spend"], { tts })).toBe(0);
      expect(tts.calls).toBe(3);
      const entries = readIndex().entries;
      expect(entries).toHaveLength(3);
      for (const e of entries) {
        expect(e).toMatchObject({ status: "rejected", reason: "duration-below-minimum" });
        expect(existsSync(join(dir, "episodes", e.id, "episode.mp3"))).toBe(false);
      }
      // A rejected date is never regenerated.
      const again = spyTts(61);
      await run(["--confirm-spend"], { tts: again });
      expect(again.calls).toBe(0);
    });

    it("a script under the minimum word count makes no TTS call and writes no file", async () => {
      const tts = spyTts();
      const llm = makeLlm({ [STORY_WORDS_PASS_1]: 20, 110: 20, [STORY_WORDS_PASS_2_ONE_STORY]: 20 });
      expect(await run(["--confirm-spend"], { tts, llm })).toBe(0);
      expect(llm.calls.length).toBeGreaterThan(0);
      expect(tts.calls).toBe(0);
      expect(readIndex().entries).toEqual([]);
    });

    it("copies an unarchived Latest_Pair with no LLM or TTS call", async () => {
      const mp3 = buildDefaultFakeTtsMp3(61).bytes;
      writeFileSync(join(dir, "episode.mp3"), mp3);
      writeFileSync(
        join(dir, "episode.json"),
        serializeEpisode({
          generatedFor: "2026-11-09",
          selectedItemIds: ["https://example.test/latest"],
          stories: [{ guid: "https://example.test/latest", title: "Latest", script: "Latest story." }],
        }),
      );
      const llm = makeLlm();
      const tts = spyTts();
      expect(await run(["--confirm-spend"], { tts, llm, now: EARLY })).toBe(0);
      expect(llm.calls).toHaveLength(0);
      expect(tts.calls).toBe(0);
      const entries = readIndex().entries;
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ id: "2026-11-09", status: "approved", origin: "build" });
      expect(readFileSync(join(dir, "episodes", "2026-11-09", "episode.mp3")).equals(mp3)).toBe(true);
    });

    it("a second run makes no LLM or TTS call", async () => {
      await run(["--confirm-spend"]);
      const llm = makeLlm();
      const tts = spyTts();
      expect(await run(["--confirm-spend"], { llm, tts })).toBe(0);
      expect(llm.calls).toHaveLength(0);
      expect(tts.calls).toBe(0);
      expect(readIndex().entries).toHaveLength(3);
    });

    it("prints a shortfall message when fewer than the target exist", async () => {
      await run(["--confirm-spend"]);
      expect(out).toContain("Archive is short: 3 of 5");
      expect(out).toContain("BACKFILL_MAX_AGE_DAYS");
      expect(logLines.some((l) => l.includes("archive-short"))).toBe(true);
    });
  });

  describe("approve and reject (8.2-8.4)", () => {
    beforeEach(async () => {
      await run(["--confirm-spend"]);
      out = "";
      err = "";
      httpCalls = 0;
    });

    it("--approve marks the entry approved, prints the paths to commit and calls nothing", async () => {
      const llm = makeLlm();
      const tts = spyTts();
      expect(await run(["--approve", "2026-11-18"], { env: {}, llm, tts })).toBe(0);
      expect(readIndex().entries.find((e) => e.id === "2026-11-18")!.status).toBe("approved");
      expect(out).toContain("episodes/index.json");
      expect(out).toContain("episodes/2026-11-18/episode.json");
      expect(out).toContain("episodes/2026-11-18/episode.mp3");
      expect(httpCalls).toBe(0);
      expect(llm.calls).toHaveLength(0);
      expect(tts.calls).toBe(0);
    });

    it("--reject records listen-check-failed and deletes the copy", async () => {
      expect(await run(["--reject", "2026-11-18"], { env: {} })).toBe(0);
      expect(readIndex().entries.find((e) => e.id === "2026-11-18")).toMatchObject({
        status: "rejected",
        reason: "listen-check-failed",
      });
      expect(existsSync(join(dir, "episodes", "2026-11-18", "episode.mp3"))).toBe(false);
      expect(httpCalls).toBe(0);
    });

    it("an unknown id changes nothing and exits non-zero", async () => {
      const before = readFileSync(indexPath(), "utf8");
      expect(await run(["--approve", "2020-01-01"], { env: {} })).not.toBe(0);
      expect(err).toContain("2020-01-01");
      expect(readFileSync(indexPath(), "utf8")).toBe(before);
    });

    it("an entry that is not pending-review changes nothing and exits non-zero", async () => {
      await run(["--approve", "2026-11-18"], { env: {} });
      const before = readFileSync(indexPath(), "utf8");
      expect(await run(["--reject", "2026-11-18"], { env: {} })).not.toBe(0);
      expect(readFileSync(indexPath(), "utf8")).toBe(before);
    });
  });
});
