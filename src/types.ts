/** Success-or-error result used across the pipeline instead of throwing. */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

/** One parsed Feed item. `pubDate` is a date string parseable by `Date.parse`. */
export type FeedItem = { guid: string; title: string; pubDate: string; contentEncoded: string };

/** Tone reference shown to the summarizer: the intro head and outro texts (text, no facts). */
export type StyleReference = { intro: string; outro: string };
