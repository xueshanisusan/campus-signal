/**
 * Pure playback-progress math for the player script. No I/O, DOM, clock or
 * randomness. Every function is total: non-finite input is treated as 0 and
 * out-of-range input is clamped.
 */

/** Needle rotation at progress 0, in degrees (first entry of the Design_Source ANG table). */
const NEEDLE_START_DEGREES = -74.17;

/** Needle rotation at progress 1, in degrees (mirror of the start angle). */
const NEEDLE_END_DEGREES = 74.17;

/** Knob rotation at progress 0, in degrees (the Design_Source's "no channel" rest angle). */
const KNOB_START_DEGREES = -120;

/** Knob rotation at progress 1, in degrees (the Design_Source's last channel angle). */
const KNOB_END_DEGREES = 80;

/** Distance the odometer advances over a full playback, in miles. */
const ODOMETER_SPAN_MILES = 10;

/** Number of digits shown by the odometer; the last digit is tenths of a mile. */
const ODOMETER_DIGITS = 6;

/** Returns `value` when finite, otherwise 0. */
function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Clamps a progress fraction to 0..1; non-finite input becomes 0. */
function clampProgress(progress: number): number {
  return Math.min(1, Math.max(0, finiteOrZero(progress)));
}

/** Returns a non-negative whole number of seconds; non-finite or negative input becomes 0. */
function wholeSeconds(seconds: number): number {
  return Math.floor(Math.max(0, finiteOrZero(seconds)));
}

/**
 * Maps playback progress to a needle rotation, as a continuous function
 * (no fixed channel list).
 * @param progress Playback fraction, unitless, 0..1 (clamped).
 * @returns Rotation in degrees, from -74.17 to 74.17.
 */
export function progressToNeedleDegrees(progress: number): number {
  const p = clampProgress(progress);
  return NEEDLE_START_DEGREES + (NEEDLE_END_DEGREES - NEEDLE_START_DEGREES) * p;
}

/**
 * Maps playback progress to the tuner knob rotation.
 * @param progress Playback fraction, unitless, 0..1 (clamped).
 * @returns Rotation in degrees, from -120 to 80.
 */
export function progressToKnobDegrees(progress: number): number {
  const p = clampProgress(progress);
  return KNOB_START_DEGREES + (KNOB_END_DEGREES - KNOB_START_DEGREES) * p;
}

/** Knob rotation for the first listed episode, in degrees. */
const KNOB_FIRST_ITEM_DEGREES = -80;

/** Knob rotation for the last listed episode, in degrees. */
const KNOB_LAST_ITEM_DEGREES = 80;

/**
 * Maps the selected episode's position in the list to a knob rotation.
 * @param count Number of listed episodes, unitless (non-integer or non-finite is treated as 0).
 * @param selectedIndex Zero-based index of the selected episode in list order, or undefined for none.
 * @returns Degrees: evenly spaced from -80 to 80 in list order, 0 for a single item,
 *   and the "no channel" rest angle (-120) when the list is empty or nothing valid is selected.
 */
export function knobAngleForSelection(count: number, selectedIndex: number | undefined): number {
  if (!Number.isInteger(count) || count <= 0) return KNOB_START_DEGREES;
  if (selectedIndex === undefined || !Number.isInteger(selectedIndex)) return KNOB_START_DEGREES;
  if (selectedIndex < 0 || selectedIndex >= count) return KNOB_START_DEGREES;
  if (count === 1) return 0;
  return (
    KNOB_FIRST_ITEM_DEGREES +
    ((KNOB_LAST_ITEM_DEGREES - KNOB_FIRST_ITEM_DEGREES) * selectedIndex) / (count - 1)
  );
}

/**
 * Maps playback progress to a fixed-width odometer string.
 * @param progress Playback fraction, unitless, 0..1 (clamped).
 * @param baseMiles Odometer reading at progress 0, in miles (negative or non-finite becomes 0).
 * @returns Six decimal digits (last digit is tenths of a mile), zero-padded.
 */
export function progressToOdometer(progress: number, baseMiles: number): string {
  const p = clampProgress(progress);
  const base = Math.max(0, finiteOrZero(baseMiles));
  const tenths = Math.floor((base + p * ODOMETER_SPAN_MILES) * 10);
  const modulus = 10 ** ODOMETER_DIGITS;
  const wrapped = Number.isFinite(tenths) ? tenths % modulus : 0;
  return String(wrapped).padStart(ODOMETER_DIGITS, '0');
}

/**
 * Formats a time as "m:ss".
 * @param seconds Time in seconds (negative or non-finite becomes 0; fractions are floored).
 * @returns Text such as "0:00" or "12:05".
 */
export function formatTime(seconds: number): string {
  const total = wholeSeconds(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** Duration as minutes and seconds ("m:ss"); the same implementation as `formatTime`. */
export { formatTime as formatMinutesSeconds };

/** Spells a whole number of seconds as words, e.g. "1 minute 5 seconds". */
function spellDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  if (seconds > 0 || minutes === 0) parts.push(`${seconds} ${seconds === 1 ? 'second' : 'seconds'}`);
  return parts.join(' ');
}

/**
 * Formats elapsed and total time as the seek control's `aria-valuetext`.
 * @param elapsedSeconds Elapsed time in seconds (negative or non-finite becomes 0; clamped to the total).
 * @param totalSeconds Total duration in seconds (negative or non-finite becomes 0).
 * @returns Text such as "1 minute 5 seconds of 2 minutes".
 */
export function formatValueText(elapsedSeconds: number, totalSeconds: number): string {
  const total = wholeSeconds(totalSeconds);
  const elapsed = Math.min(wholeSeconds(elapsedSeconds), total);
  return `${spellDuration(elapsed)} of ${spellDuration(total)}`;
}

/**
 * Maps a seek control value to the audio position to set.
 * @param value Raw seek control value, in the control's own units (0..max, clamped).
 * @param max Seek control maximum, in the control's own units (non-positive or non-finite gives 0).
 * @param durationSeconds Audio duration in seconds (negative or non-finite becomes 0).
 * @returns Position in seconds, from 0 to the duration.
 */
export function seekValueToCurrentTime(value: number, max: number, durationSeconds: number): number {
  const m = finiteOrZero(max);
  if (m <= 0) return 0;
  const duration = Math.max(0, finiteOrZero(durationSeconds));
  const fraction = Math.min(1, Math.max(0, finiteOrZero(value) / m));
  return fraction * duration;
}
