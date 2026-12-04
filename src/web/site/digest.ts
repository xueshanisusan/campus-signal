import { createHash } from "node:crypto";

/** One file of the Static_Site: POSIX path relative to the Site_Dir, and its bytes. */
export type DigestEntry = { path: string; bytes: Uint8Array };

/**
 * SHA-256 hex digest of a Static_Site, computed over the relative paths and
 * bytes of all files in UTF-8 path order. Each entry is framed as
 * `<path-byte-length>:<path>\n<byte-length>:` followed by the bytes, so moving
 * bytes between two adjacent files, or between a path and its content, always
 * changes the digest. Input order does not matter; the input is not modified.
 */
export function siteDigest(entries: readonly DigestEntry[]): string {
  const keyed = entries.map((entry) => ({
    pathBytes: Buffer.from(entry.path, "utf8"),
    bytes: entry.bytes,
  }));
  keyed.sort((a, b) => Buffer.compare(a.pathBytes, b.pathBytes));

  const hash = createHash("sha256");
  for (const { pathBytes, bytes } of keyed) {
    hash.update(`${pathBytes.length}:`);
    hash.update(pathBytes);
    hash.update(`\n${bytes.byteLength}:`);
    hash.update(bytes);
  }
  return hash.digest("hex");
}
