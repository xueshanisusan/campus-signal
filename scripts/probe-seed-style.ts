/**
 * MANUAL TOOL. Not part of the pipeline or the test suite; `npm test` never runs it.
 *
 * Probes how Seed Audio 1.0 handles a style prompt (docs/prompt.txt): does it treat the
 * voice and sound-design description as direction, or read it aloud, and does it keep the
 * announcer's words exactly? Writes MP3s to samples/ (git-ignored) for listening.
 *
 * Variants:
 *   full   docs/prompt.txt sent verbatim.
 *   real   the same direction text, but the announcer line is replaced by a short script
 *          built from the first story in data/episode.json, to test real grounded text.
 *
 * Bills per call through OPENROUTER_API_KEY (about $0.15 per minute of audio).
 * The key and response bodies are never printed.
 *
 * Usage: node --env-file=<your env file> --import tsx scripts/probe-seed-style.ts [full|real]
 *        (no argument runs both)
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { measureMp3DurationSeconds } from "../src/publish/duration.js";
import { createSeedAdapter } from "../src/tts/seed.js";

const PROMPT_FILE = "docs/prompt.txt";
const EPISODE_FILE = "data/episode.json";
const OUTPUT_DIR = "samples";

type Parts = { direction: string; announcer: string; ending: string };

function splitPrompt(text: string): Parts {
  const m = /^([\s\S]*?)Announcer:\s*"([\s\S]*)"\s*([\s\S]*)$/.exec(text.trim());
  if (m === null) throw new Error(`${PROMPT_FILE} has no Announcer: "..." line`);
  return { direction: m[1]!.trim(), announcer: m[2]!.trim(), ending: m[3]!.trim() };
}

async function realAnnouncer(): Promise<string> {
  const episode = JSON.parse(await readFile(EPISODE_FILE, "utf8")) as { stories: { script: string }[] };
  const story = episode.stories[0];
  if (story === undefined) throw new Error(`${EPISODE_FILE} has no stories`);
  return [
    "Attention, M.I.T. students! This is Bunker B-12, bringing you the latest news over here at M.I.T.!",
    story.script,
    "This has been Bunker B-12. Stay curious. Stay safe. Stay... underground.",
  ].join(" ");
}

async function run(label: string, input: string, spoken: string): Promise<void> {
  console.log(`\n[${label}] sending ${input.length} chars. Words the announcer should say:\n${spoken}\n`);
  const adapter = createSeedAdapter({ env: process.env });
  const started = Date.now();
  const result = await adapter.synthesize(input, "", new AbortController().signal);
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  if (!result.ok) {
    console.log(`[${label}] failed after ${secs}s: ${result.error.kind}: ${result.error.message} (attempts: ${result.error.attempts})`);
    return;
  }
  await mkdir(OUTPUT_DIR, { recursive: true });
  const dest = path.join(OUTPUT_DIR, `style-probe-${label}.mp3`);
  await writeFile(dest, result.value);
  const duration = measureMp3DurationSeconds(result.value);
  console.log(`[${label}] wrote ${dest} in ${secs}s (${duration.ok ? `${duration.value.toFixed(1)} s of audio` : "duration unmeasurable"})`);
}

async function main(): Promise<void> {
  if ((process.env.OPENROUTER_API_KEY ?? "").trim() === "") {
    throw new Error("OPENROUTER_API_KEY is not set. This tool bills per call.");
  }
  const which = process.argv[2];
  if (which !== undefined && which !== "full" && which !== "real") throw new Error("argument must be full or real");
  const raw = await readFile(PROMPT_FILE, "utf8");
  const parts = splitPrompt(raw);
  if (which === undefined || which === "full") await run("full", raw.trim(), parts.announcer);
  if (which === undefined || which === "real") {
    const announcer = await realAnnouncer();
    await run("real", `${parts.direction}\n\nAnnouncer: "${announcer}"\n\n${parts.ending}`, announcer);
  }
}

main().catch((err: unknown) => {
  console.error(`probe-seed-style: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
