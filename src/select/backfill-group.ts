import type { FeedItem } from "../types.js";

export type Candidate = { date: string; stories: FeedItem[] };

export type GroupingInput = {
  items: readonly FeedItem[];
  /** Current instant, ms since epoch. */
  nowMs: number;
  campusTimezone: string;
  /** generatedFor of the Latest_Pair, or undefined when it does not exist. */
  latestPairDate: string | undefined;
  /** guids already used by the Latest_Pair or any Archive_Copy. */
  excludedGuids: ReadonlySet<string>;
  /** Every id present in the Archive_Index, any status (YYYY-MM-DD). */
  archivedDates: ReadonlySet<string>;
  /** Maximum age of a Candidate_Date in days before the current campus date. */
  maxAgeDays: number;
  /** Maximum stories per Candidate. */
  storyCountCap: number;
};

function campusDate(timeMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timeMs));
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}

type Dated = { item: FeedItem; time: number };

/**
 * Pure: buckets items by campus-local pubDate and returns Candidate_Dates newest first.
 * No clock, no I/O, no randomness.
 */
export function groupIntoCandidates(input: GroupingInput): Candidate[] {
  const { items, nowMs, campusTimezone, latestPairDate, excludedGuids, archivedDates, maxAgeDays, storyCountCap } =
    input;
  const today = campusDate(nowMs, campusTimezone);
  const todayNumber = dayNumber(today);
  const buckets = new Map<string, Dated[]>();

  for (const item of items) {
    if (excludedGuids.has(item.guid)) continue;
    const time = Date.parse(item.pubDate);
    if (Number.isNaN(time) || time > nowMs) continue;
    const date = campusDate(time, campusTimezone);
    if (date >= today) continue;
    if (latestPairDate !== undefined && date >= latestPairDate) continue;
    if (archivedDates.has(date)) continue;
    if (todayNumber - dayNumber(date) > maxAgeDays) continue;
    const bucket = buckets.get(date);
    if (bucket) bucket.push({ item, time });
    else buckets.set(date, [{ item, time }]);
  }

  const candidates: Candidate[] = [];
  for (const [date, dated] of buckets) {
    const stories = [...dated]
      .sort((a, b) => b.time - a.time || (a.item.guid < b.item.guid ? -1 : a.item.guid > b.item.guid ? 1 : 0))
      .slice(0, Math.max(0, storyCountCap))
      .map((d) => d.item);
    if (stories.length > 0) candidates.push({ date, stories });
  }
  return candidates.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
