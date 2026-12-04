import type { RouteContext } from './route-types.js';

/** Outcome of reading one query parameter that must appear at most once. */
export type SingleQueryValue =
  | { kind: 'absent' }
  | { kind: 'value'; value: string }
  | { kind: 'invalid' };

/**
 * Pure. `absent` when the parameter is missing, `value` when it appears exactly once with a
 * non-empty value, `invalid` when it is repeated or empty.
 */
export function singleQueryValue(url: URL, name: string): SingleQueryValue {
  const all = url.searchParams.getAll(name);
  if (all.length === 0) return { kind: 'absent' };
  const only = all[0];
  if (all.length > 1 || only === undefined || only === '') return { kind: 'invalid' };
  return { kind: 'value', value: only };
}

/** The episode a request selects: the path id when present (it wins), else the `episode` query value. */
export function selectedEpisodeParam(ctx: RouteContext): SingleQueryValue {
  if (ctx.pathEpisodeId !== undefined) return { kind: 'value', value: ctx.pathEpisodeId };
  return singleQueryValue(ctx.url, 'episode');
}
