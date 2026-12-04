import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guards Requirements 17.10 and 17.11 of the episode-archive spec.
// Reads package.json and source files only. Never reads .env.

const ROOT = process.cwd();

const ALLOWED_RUNTIME_DEPENDENCIES = ['@openrouter/sdk', 'rss-parser'];

const SCAN_DIRS = ['src/web', 'src/publish', 'src/select', 'src/config'];
const EXTRA_FILES = ['scripts/backfill-archive.ts'];
const KEBAB_FILE = /^[a-z0-9]+(?:[.-][a-z0-9]+)*\.(?:ts|js|css)$/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const sourceFiles = [
  ...SCAN_DIRS.flatMap((d) => walk(resolve(ROOT, d))),
  ...EXTRA_FILES.map((f) => resolve(ROOT, f)),
].filter((f) => /\.(ts|js)$/.test(f) && !/\.test\.ts$/.test(f));

const rel = (f: string): string => relative(ROOT, f).replace(/\\/g, '/');

// Strip comments and string/template contents roughly so prose does not trigger scans.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function bareSpecifiers(text: string): string[] {
  const specs: string[] = [];
  const re = /(?:from\s+|import\s*\(\s*|import\s+|require\(\s*)["']([^"']+)["']/g;
  for (const m of stripComments(text).matchAll(re)) specs.push(m[1] as string);
  return specs.filter((s) => !s.startsWith('.') && !s.startsWith('node:') && !s.startsWith('/'));
}

describe('dependency guard (Requirement 17.10)', () => {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
  };

  it('keeps the runtime dependency set unchanged', () => {
    expect(Object.keys(pkg.dependencies ?? {}).sort()).toEqual(ALLOWED_RUNTIME_DEPENDENCIES);
  });

  it('pins @openrouter/sdk exactly', () => {
    expect(pkg.dependencies?.['@openrouter/sdk']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('scans a non-trivial set of files', () => {
    expect(sourceFiles.length).toBeGreaterThan(20);
    expect(sourceFiles.map(rel)).toContain('scripts/backfill-archive.ts');
    expect(sourceFiles.map(rel)).toContain('src/web/assets/player.js');
  });

  it('imports no package other than the allowed runtime dependencies', () => {
    const offenders: string[] = [];
    for (const f of sourceFiles) {
      for (const spec of bareSpecifiers(readFileSync(f, 'utf8'))) {
        const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
        if (!ALLOWED_RUNTIME_DEPENDENCIES.includes(name as string)) offenders.push(`${rel(f)} -> ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('player script imports nothing at all', () => {
    const text = stripComments(readFileSync(resolve(ROOT, 'src/web/assets/player.js'), 'utf8'));
    expect(text).not.toMatch(/\bimport\b\s*(?:[\w{*"']|\()/);
    expect(text).not.toMatch(/\brequire\s*\(/);
  });

  it('web modules import no package at all', () => {
    const offenders: string[] = [];
    for (const f of sourceFiles.filter((p) => rel(p).startsWith('src/web/'))) {
      for (const spec of bareSpecifiers(readFileSync(f, 'utf8'))) offenders.push(`${rel(f)} -> ${spec}`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('style guard (Requirement 17.11)', () => {
  it('uses kebab-case file names', () => {
    const bad = sourceFiles.map(rel).filter((f) => !KEBAB_FILE.test(f.split('/').pop() as string));
    expect(bad).toEqual([]);
  });

  it('uses no default exports', () => {
    const bad = sourceFiles
      .filter((f) => /^\s*export\s+default\b/m.test(stripComments(readFileSync(f, 'utf8'))))
      .map(rel);
    expect(bad).toEqual([]);
  });

  it('uses no `any` type', () => {
    const re = /:\s*any\b|<\s*any\s*>|\bas\s+any\b|\bany\[\]|\bArray<any>|,\s*any\s*[,>)]/;
    const bad = sourceFiles
      .filter((f) => f.endsWith('.ts'))
      .filter((f) => re.test(stripComments(readFileSync(f, 'utf8'))))
      .map(rel);
    expect(bad).toEqual([]);
  });

  it('never references the steering files or AGENTS.md from the new code', () => {
    const bad = sourceFiles
      .filter((f) => /\.kiro[\\/]steering|AGENTS\.md/.test(stripComments(readFileSync(f, 'utf8'))))
      .map(rel);
    expect(bad).toEqual([]);
  });
});
