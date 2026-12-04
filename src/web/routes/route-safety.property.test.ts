import { request } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, it } from "vitest";
import { WEB_CONFIG } from "../../config/index.js";
import {
  sampleEpisode,
  startWebTestServer,
  type WebTestServer,
} from "../../../test/helpers/web-server.js";

/**
 * Feature: campus-signal-frontend, Property 7: Unknown and traversal-like request
 * paths never escape the fixed route table.
 *
 * **Validates: Requirements 4.5, 4.7, 4.8**
 */

const FIXED_ROUTES = ["/", "/episode.json", "/episode.mp3", "/signal.css", "/player.js", "/healthz"];
const CANARY = "CANARY-OUTSIDE-ASSET-DIR";

type Raw = { status: number; body: Buffer };

/** Send the path exactly as generated (fetch would normalize `..` before sending). */
function rawGet(baseUrl: string, path: string): Promise<Raw> {
  const { port } = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: Number(port), method: "GET", path }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

const segment = fc.oneof(
  fc.constantFrom(
    "..",
    ".",
    "%2e%2e",
    "%2E%2E",
    "%2e",
    "%2f",
    "%5c",
    "..%2f",
    "%2e%2e%2f",
    "..%5c",
    "%00",
    "episode.json",
    "episode.mp3",
    "signal.css",
    "player.js",
    "healthz",
    "index.html",
    "package.json",
    "secret.txt",
    "campus-signal",
  ),
  fc.stringMatching(/^[A-Za-z0-9._~%-]{0,12}$/),
);

const query = fc.oneof(
  fc.constant(""),
  fc.stringMatching(/^[A-Za-z0-9=&%._/~-]{0,24}$/).map((q) => `?${q}`),
  fc.constantFrom("?", "?../../secret.txt", "?path=/etc/passwd", "?%2e%2e/%2e%2e/x"),
);

const requestPath = fc
  .tuple(
    fc.oneof(fc.constant(""), fc.constantFrom(...FIXED_ROUTES.map((r) => r.slice(1)))),
    fc.array(segment, { maxLength: 6 }),
    query,
  )
  .map(([known, segs, q]) => `/${[known, ...segs].filter((s) => s !== "").join("/")}${q}`);

describe("Property 7: request paths never escape the fixed route table", () => {
  let s: WebTestServer;
  let root: string;
  const bodies = new Map<string, Buffer>();

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "route-safety-"));
    const assetDir = join(root, "assets");
    mkdirSync(assetDir);
    // Files outside assetDir/dataDir that no route may ever return.
    writeFileSync(join(root, "secret.txt"), CANARY);
    writeFileSync(join(root, "package.json"), CANARY);
    writeFileSync(join(root, "index.html"), CANARY);
    writeFileSync(join(assetDir, "signal.css"), "body{}");
    writeFileSync(join(assetDir, "player.js"), "(function(){})();");
    s = await startWebTestServer({ config: { ...WEB_CONFIG, assetDir } });
    s.publish(sampleEpisode());
    for (const r of FIXED_ROUTES) bodies.set(r, (await rawGet(s.baseUrl, r)).body);
  });

  afterAll(async () => {
    await s.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("returns an exact fixed-route result or a 404 {error: 'not-found'}", async () => {
    await fc.assert(
      fc.asyncProperty(requestPath, async (path) => {
        const res = await rawGet(s.baseUrl, path);
        const text = res.body.toString("utf8");
        if (text.includes(CANARY)) return false;

        // Route key = path after dot-segment resolution, query dropped.
        const pathname = new URL(path, "http://x").pathname;
        if (FIXED_ROUTES.includes(pathname)) {
          return res.status === 200 && res.body.equals(bodies.get(pathname) as Buffer);
        }
        if (res.status !== 404) return false;
        const json = JSON.parse(text) as { error?: unknown };
        return json.error === "not-found";
      }),
      { numRuns: 150 },
    );
  });

  it("ignores any query string on a fixed route", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...FIXED_ROUTES), query, async (route, q) => {
        const res = await rawGet(s.baseUrl, `${route}${q}`);
        return res.status === 200 && res.body.equals(bodies.get(route) as Buffer);
      }),
      { numRuns: 100 },
    );
  });
});
