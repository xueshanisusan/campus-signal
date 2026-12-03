import { SEED_STYLE_DIRECTION, SEED_STYLE_ENDING } from "../config/index.js";

/**
 * Wraps a script in the Seed style direction and ending. Pure: no I/O, no clock.
 * The script is whitespace-collapsed and trimmed so it cannot add line breaks of its own.
 */
export function wrapSeedInput(
  script: string,
  direction: string = SEED_STYLE_DIRECTION,
  ending: string = SEED_STYLE_ENDING,
): string {
  const collapsed = script.replace(/\s+/g, " ").trim();
  return `${direction}\n\nAnnouncer: "${collapsed}"\n\n${ending}`;
}
