import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads .gitignore as text only. Never reads .env.
const gitignoreText = readFileSync(resolve(process.cwd(), '.gitignore'), 'utf8');

const lines = gitignoreText
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'));

const ignoreLines = lines.filter((line) => !line.startsWith('!'));

const ARCHIVE_PATHS = [
  'data/episodes/index.json',
  'data/episodes/2026-01-01/episode.json',
  'data/episodes/2026-01-01/episode.mp3',
];

const FORBIDDEN_LINES = [
  'data/',
  'data',
  '/data/',
  '/data',
  'data/episodes',
  'data/episodes/',
  'data/episodes/index.json',
  'data/episodes/**',
  '*.mp3',
  '*.json',
];

function globToRegExp(glob: string): RegExp {
  let source = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i] as string;
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          source += '(?:.*/)?';
          i += 2;
        } else {
          source += '.*';
          i += 1;
        }
      } else {
        source += '[^/]*';
      }
    } else if (ch === '?') {
      source += '[^/]';
    } else {
      source += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

/** Simple check: does one ignore line match the path or one of its parent directories? */
function lineIgnores(line: string, path: string): boolean {
  const dirOnly = line.endsWith('/');
  let pattern = dirOnly ? line.slice(0, -1) : line;
  const anchored = pattern.startsWith('/') || pattern.includes('/');
  pattern = pattern.replace(/^\//, '');
  const regex = globToRegExp(anchored ? pattern : `**/${pattern}`);
  const segments = path.split('/');
  for (let n = 1; n <= segments.length; n++) {
    const isFile = n === segments.length;
    if (dirOnly && isFile) continue;
    if (regex.test(segments.slice(0, n).join('/'))) return true;
  }
  return false;
}

describe('.gitignore archive rules', () => {
  it('lists the Latest_Pair, lock file and temporary file patterns', () => {
    for (const required of [
      'data/episode.json',
      'data/episode.mp3',
      'data/.build.lock',
      'data/**/.*.tmp',
    ]) {
      expect(lines, required).toContain(required);
    }
  });

  it('has no line that is one of the forbidden archive patterns', () => {
    for (const forbidden of FORBIDDEN_LINES) {
      expect(ignoreLines, forbidden).not.toContain(forbidden);
    }
  });

  it('has no line that ignores the committable archive paths', () => {
    for (const path of ARCHIVE_PATHS) {
      const hits = ignoreLines.filter((line) => lineIgnores(line, path));
      expect(hits, path).toEqual([]);
    }
  });

  it('still ignores the Latest_Pair, lock file and temp files by pattern check', () => {
    expect(ignoreLines.some((l) => lineIgnores(l, 'data/episode.json'))).toBe(true);
    expect(ignoreLines.some((l) => lineIgnores(l, 'data/episode.mp3'))).toBe(true);
    expect(ignoreLines.some((l) => lineIgnores(l, 'data/.build.lock'))).toBe(true);
    expect(ignoreLines.some((l) => lineIgnores(l, 'data/episodes/2026-01-01/.episode.mp3.tmp'))).toBe(true);
  });
});
