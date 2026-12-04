import { WEB_DEFAULT_BASE_PATH } from '../config/index.js';

/** '' or '/segment[/segment]' with any trailing slash removed; null when invalid. */
export function parseBasePath(raw: string | undefined): string | null {
  if (raw === undefined || raw === '') return WEB_DEFAULT_BASE_PATH;
  const trimmed = raw.replace(/\/+$/, '');
  return /^(\/[A-Za-z0-9_-]+)*$/.test(trimmed) ? trimmed : null;
}
