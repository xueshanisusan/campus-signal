import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  sampleEpisode,
  startWebTestServer,
  type WebTestServer,
} from "../../test/helpers/web-server.js";

type FileRecord = { size: number; mtimeMs: number; sha256: string };

function snapshot(dir: string): Record<string, FileRecord> {
  const out: Record<string, FileRecord> = {};
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const st = statSync(path);
    out[name] = {
      size: st.size,
      mtimeMs: st.mtimeMs,
      sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
    };
  }
  return out;
}

const WEB_DIR = dirname(fileURLToPath(import.meta.url));
const FORBIDDEN_LAYERS = [
  "ingest",
  "summarize",
  "tts",
  "select",
  "ground",
  "length",
  "pipeline",
];

function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) specs.push(m[1] as string);
  }
  return specs;
}

describe("new web modules stay on the read side", () => {
  const files = [
    "routes/assets.ts",
    "player/progress.ts",
    "render.ts",
    "decorative-layer.ts",
  ];

  for (const file of files) {
    it(`${file} imports none of the build-side layers`, () => {
      const source = readFileSync(join(WEB_DIR, file), "utf8");
      const fileDir = dirname(join(WEB_DIR, file));
      for (const spec of importSpecifiers(source)) {
        if (!spec.startsWith(".")) continue;
        const target = relative(join(WEB_DIR, ".."), resolve(fileDir, spec))
          .split(sep)
          .join("/");
        const layer = target.split("/")[0] as string;
        expect(FORBIDDEN_LAYERS, `${file} imports ${spec}`).not.toContain(layer);
      }
    });
  }

  it("package.json runtime dependencies are exactly the allowed set", () => {
    const pkg = JSON.parse(
      readFileSync(join(WEB_DIR, "..", "..", "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {}).sort()).toEqual([
      "@openrouter/sdk",
      "rss-parser",
    ]);
  });
});

describe("web service is read-only", () => {
  let s: WebTestServer;

  beforeEach(async () => {
    s = await startWebTestServer({ episode: sampleEpisode() });
  });

  afterEach(async () => {
    await s.close();
  });

  it("leaves the Data_Dir file set, sizes, mtimes and contents unchanged", async () => {
    const before = snapshot(s.dataDir);
    expect(Object.keys(before).length).toBeGreaterThan(0);

    const requests: Array<[string, RequestInit | undefined]> = [
      ["/", undefined],
      ["/episode.json", undefined],
      ["/episode.mp3", undefined],
      ["/episode.mp3", { headers: { Range: "bytes=0-9" } }],
      ["/", { method: "HEAD" }],
      ["/does-not-exist", undefined],
      ["/", { method: "POST" }],
    ];
    const statuses: number[] = [];
    for (const [path, init] of requests) {
      const res = await fetch(`${s.baseUrl}${path}`, init);
      await res.arrayBuffer();
      statuses.push(res.status);
    }
    expect(statuses).toEqual([200, 200, 200, 206, 200, 404, 405]);

    expect(snapshot(s.dataDir)).toEqual(before);
  });
});
