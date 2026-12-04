import { describe, it, expect } from "vitest";
import {
  ARCHIVE_LIST_SIZE,
  BACKFILL_MAX_AGE_DAYS,
  BACKFILL_MAX_DATES_TRIED,
  BRAND_FREQUENCY_FICTIONAL_MARKER,
  BRAND_FREQUENCY_LABEL,
  CAMPUS_NAME,
  CAMPUS_SHORT_NAME,
  EPISODE_LENGTH_CEILING_SECONDS,
  FICTIONAL_TEAM,
  INTRO_HEAD_VARIANTS,
  OUTRO_VARIANTS,
  SEED_COST_PER_EPISODE_MAX_USD,
  SEED_COST_PER_EPISODE_MIN_USD,
  SEED_STYLE_DIRECTION,
  SEED_STYLE_ENDING,
  TEAM_FICTIONAL_NOTE,
} from "./index.js";
import { buildDateline, buildIntro, buildOutro } from "../publish/assemble.js";

describe("archive and brand config values", () => {
  // Requirements 17.12, 21.1
  it("holds the decided constant values", () => {
    expect(ARCHIVE_LIST_SIZE).toBe(5);
    expect(BACKFILL_MAX_AGE_DAYS).toBe(30);
    expect(BACKFILL_MAX_DATES_TRIED).toBe(20);
    expect(SEED_COST_PER_EPISODE_MIN_USD).toBe(0.15);
    expect(SEED_COST_PER_EPISODE_MAX_USD).toBe(0.3);
    expect(EPISODE_LENGTH_CEILING_SECONDS).toBe(120);
  });

  // Requirements 14.3, 21.1
  it("defines the fictional frequency label and a non-empty marker", () => {
    expect(BRAND_FREQUENCY_LABEL).toBe("101.5 FM");
    expect(BRAND_FREQUENCY_FICTIONAL_MARKER.trim().length).toBeGreaterThan(0);
  });
});

describe("audio templates never speak the frequency or a team name", () => {
  const datelines: string[] = [];
  for (let day = 1; day <= 31; day++) {
    for (const month of [1, 3, 5, 7, 8, 10, 12]) {
      const d = buildDateline(`2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T17:00:00Z`);
      if (d !== "") datelines.push(d);
    }
  }
  const intros: string[] = [];
  const outros: string[] = [];
  for (let i = 0; i < 40; i++) {
    const generatedFor = `2026-01-${String((i % 28) + 1).padStart(2, "0")}`;
    for (const survivorCount of [1, 2, 3]) {
      intros.push(buildIntro({ survivorCount, generatedFor, coveredDates: ["2026-01-02"] }));
    }
    outros.push(buildOutro(generatedFor));
  }
  const texts: Record<string, string[]> = {
    intro: [...intros, ...INTRO_HEAD_VARIANTS],
    outro: [...outros, ...OUTRO_VARIANTS],
    dateline: datelines,
    "announcer variants": [...INTRO_HEAD_VARIANTS, ...OUTRO_VARIANTS],
    "seed style direction": [SEED_STYLE_DIRECTION, SEED_STYLE_ENDING],
  };

  it("generates datelines to scan", () => {
    expect(datelines.length).toBeGreaterThan(0);
  });

  // Requirements 14.6, 14.7, 21.4
  for (const [label, list] of Object.entries(texts)) {
    it(`${label} contains no team name`, () => {
      for (const text of list) {
        for (const member of FICTIONAL_TEAM) {
          expect(text.toLowerCase()).not.toContain(member.name.toLowerCase());
        }
      }
    });

    it(`${label} contains neither "${BRAND_FREQUENCY_LABEL}" nor bare "101.5"`, () => {
      const bare = BRAND_FREQUENCY_LABEL.replace(/\s*FM\s*$/i, "");
      expect(bare).toBe("101.5");
      for (const text of list) {
        expect(text).not.toContain(BRAND_FREQUENCY_LABEL);
        expect(text).not.toContain(bare);
      }
    });
  }
});

describe("fictional team text", () => {
  const outletPatterns = [/\bMIT\b/i, /\bCCNY\b/i, /\bCUNY\b/i, /colin powell/i];
  const fields = [...FICTIONAL_TEAM.flatMap((m) => [m.name, m.role, m.bio]), TEAM_FICTIONAL_NOTE];

  // Requirement 14.3
  it("has two members with non-empty fields", () => {
    expect(FICTIONAL_TEAM).toHaveLength(2);
    for (const m of FICTIONAL_TEAM) {
      expect(m.name.trim()).not.toBe("");
      expect(m.role.trim()).not.toBe("");
      expect(m.bio.trim()).not.toBe("");
    }
  });

  // Requirement 14.6
  it("has a non-empty fictional note", () => {
    expect(TEAM_FICTIONAL_NOTE.trim().length).toBeGreaterThan(0);
  });

  // Requirement 14.7
  it("names no outlet in bios or the note", () => {
    for (const text of fields) {
      for (const pattern of outletPatterns) expect(text).not.toMatch(pattern);
      expect(text).not.toContain(CAMPUS_NAME);
      expect(text).not.toContain(CAMPUS_SHORT_NAME);
    }
  });
});
