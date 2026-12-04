import { request } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WEB_CONFIG } from "../../config/index.js";
import { sampleEpisode, startWebTestServer, type WebTestServer } from "../../../test/helpers/web-server.js";

const CSS = Buffer.from("body{color:#fff}\n");
const JS = Buffer.from("console.log('player');\n");

const ROUTES = [
  { path: "/signal.css", file: "signal.css", type: "text/css; charset=utf-8", bytes: CSS },
  { path: "/player.js", file: "player.js", type: "text/javascript; charset=utf-8", bytes: JS },
] as const;

/** Raw request so that dot segments are not normalised by the client. */
function rawGet(baseUrl: string, path: string): Promise<number> {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = request({ host: url.hostname, port: url.port, path, method: "GET" }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("asset routes", () => {
  let s: WebTestServer;
  let assetDir: string;

  beforeEach(async () => {
    assetDir = mkdtempSync(join(tmpdir(), "assets-test-"));
    writeFileSync(join(assetDir, "signal.css"), CSS);
    writeFileSync(join(assetDir, "player.js"), JS);
    s = await startWebTestServer({ episode: sampleEpisode(), config: { ...WEB_CONFIG, assetDir } });
  });

  afterEach(async () => {
    await s.close();
    rmSync(assetDir, { recursive: true, force: true });
  });

  for (const r of ROUTES) {
    describe(r.path, () => {
      it("GET is 200 with content type, ETag, Content-Length, Cache-Control and bytes", async () => {
        const res = await fetch(`${s.baseUrl}${r.path}`);
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toBe(r.type);
        expect(res.headers.get("etag")).toBeTruthy();
        expect(res.headers.get("content-length")).toBe(String(r.bytes.length));
        expect(res.headers.get("cache-control")).toBe(`max-age=${WEB_CONFIG.assetCacheMaxAgeSeconds}`);
        expect(Buffer.from(await res.arrayBuffer()).equals(r.bytes)).toBe(true);
      });

      it("matching If-None-Match is 304 with no body", async () => {
        const first = await fetch(`${s.baseUrl}${r.path}`);
        const etag = first.headers.get("etag")!;
        await first.arrayBuffer();
        const res = await fetch(`${s.baseUrl}${r.path}`, { headers: { "If-None-Match": etag } });
        expect(res.status).toBe(304);
        expect(res.headers.get("etag")).toBe(etag);
        expect(await res.text()).toBe("");
      });

      it("HEAD matches GET headers and has no body", async () => {
        const get = await fetch(`${s.baseUrl}${r.path}`);
        await get.arrayBuffer();
        const head = await fetch(`${s.baseUrl}${r.path}`, { method: "HEAD" });
        expect(head.status).toBe(200);
        for (const h of ["content-type", "content-length", "etag", "cache-control"]) {
          expect(head.headers.get(h)).toBe(get.headers.get(h));
        }
        expect(await head.text()).toBe("");
      });

      it("changed file bytes yield a new ETag", async () => {
        const before = await fetch(`${s.baseUrl}${r.path}`);
        const oldTag = before.headers.get("etag");
        await before.arrayBuffer();
        writeFileSync(join(assetDir, r.file), Buffer.concat([r.bytes, Buffer.from("/* changed */\n")]));
        const after = await fetch(`${s.baseUrl}${r.path}`);
        await after.arrayBuffer();
        expect(after.status).toBe(200);
        expect(after.headers.get("etag")).not.toBe(oldTag);
        const stale = await fetch(`${s.baseUrl}${r.path}`, { headers: { "If-None-Match": oldTag! } });
        expect(stale.status).toBe(200);
        await stale.arrayBuffer();
      });

      it("unreadable asset is 500 while /healthz still works", async () => {
        rmSync(join(assetDir, r.file), { force: true });
        mkdirSync(join(assetDir, r.file)); // reading a directory fails
        const res = await fetch(`${s.baseUrl}${r.path}`);
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: "asset-unreadable" });
        const health = await fetch(`${s.baseUrl}/healthz`);
        expect(health.status).toBe(200);
        expect(await health.json()).toEqual({ status: "ok" });
      });
    });
  }

  it("a missing asset file is 500 and does not affect the other asset", async () => {
    rmSync(join(assetDir, "signal.css"));
    expect((await fetch(`${s.baseUrl}/signal.css`)).status).toBe(500);
    const ok = await fetch(`${s.baseUrl}/player.js`);
    expect(ok.status).toBe(200);
    await ok.arrayBuffer();
  });

  it.each(["/campus-signal/index.html", "/serve.py", "/audio/x.wav"])("%s is 404", async (path) => {
    const res = await fetch(`${s.baseUrl}${path}`);
    expect(res.status).toBe(404);
    await res.arrayBuffer();
  });

  it("/../package.json is 404 (raw path, not normalised)", async () => {
    expect(await rawGet(s.baseUrl, "/../package.json")).toBe(404);
    expect(await rawGet(s.baseUrl, "/%2e%2e/package.json")).toBe(404);
  });
});
