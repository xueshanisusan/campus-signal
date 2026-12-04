import { describe, expect, it } from "vitest";
import { verifySite, type VerifyFile } from "./verify.js";

const limits = { maxFileBytes: 1000, maxFileCount: 10 };

function html(path: string, body: string): VerifyFile {
  return { path, sizeBytes: body.length, text: body };
}

describe("verifySite", () => {
  const base: VerifyFile[] = [
    html("index.html", '<a href="/episodes/2026-01-01/">x</a><link href="/signal.css"><a href="#a"><a href="https://example.org/">e</a>'),
    html("episodes/2026-01-01/index.html", '<audio src="/episodes/2026-01-01/episode.mp3"></audio>'),
    { path: "episodes/2026-01-01/episode.mp3", sizeBytes: 5 },
    { path: "signal.css", sizeBytes: 3 },
  ];

  it("accepts resolvable links and skips fragments and https URLs", () => {
    expect(verifySite(base, "", limits).ok).toBe(true);
  });

  it("resolves links under a base path", () => {
    const files = [
      html("index.html", '<a href="/x/episodes/2026-01-01/">a</a><a href="/x/">h</a>'),
      html("episodes/2026-01-01/index.html", ""),
    ];
    expect(verifySite(files, "/x", limits).ok).toBe(true);
    expect(verifySite(files, "", limits).ok).toBe(false);
  });

  it("reports a dangling link", () => {
    const r = verifySite([html("index.html", '<a href="/episodes/2026-02-02/">a</a>')], "", limits);
    expect(r).toEqual({ ok: false, error: { kind: "link-dangling", page: "index.html", url: "/episodes/2026-02-02/" } });
  });

  it("rejects forbidden substrings, function files and limit breaches", () => {
    const bad = verifySite([...base, html("player.js", "fetch('?episode=1')")], "", limits);
    expect(bad.ok === false && bad.error.kind).toBe("forbidden-url");
    const fn = verifySite([{ path: "_worker.js", sizeBytes: 1 }], "", limits);
    expect(fn.ok === false && fn.error.kind).toBe("function-file");
    const big = verifySite([{ path: "a.mp3", sizeBytes: 1001 }], "", limits);
    expect(big.ok === false && big.error.kind).toBe("file-too-large");
    const many = verifySite(Array.from({ length: 11 }, (_, i) => ({ path: `f${i}`, sizeBytes: 1 })), "", limits);
    expect(many.ok === false && many.error.kind).toBe("too-many-files");
  });
});
