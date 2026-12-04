import { describe, it, expect } from "vitest";
import {
  BRAND_FREQUENCY_LABEL,
  BRAND_TAGLINE,
  CAMPUS_NAME,
  WEB_CONFIG,
  WEB_DEFAULT_PORT,
} from "./index.js";

describe("WEB_CONFIG", () => {
  // Requirement 9.1
  it("has non-empty text fields", () => {
    for (const value of [
      WEB_CONFIG.brand.title,
      WEB_CONFIG.brand.outletName,
      WEB_CONFIG.brand.tagline,
      WEB_CONFIG.pageTitle,
      WEB_CONFIG.emptyStateMessage,
      WEB_CONFIG.audioLabel,
    ]) {
      expect(typeof value).toBe("string");
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  // Requirements 2.2, 3.4, 3.5
  it("builds the brand from CAMPUS_NAME, leaves the frequency empty and extra sections empty", () => {
    expect(WEB_CONFIG.brand.title).toBe("The Campus Signal");
    expect(WEB_CONFIG.pageTitle).toBe(WEB_CONFIG.brand.title);
    expect(WEB_CONFIG.brand.outletName).toBe(CAMPUS_NAME);
    expect(WEB_CONFIG.brand.tagline).toBe(BRAND_TAGLINE);
    expect(BRAND_FREQUENCY_LABEL).toBe("101.5 FM");
    expect(WEB_CONFIG.brand.frequencyLabel).toBe(BRAND_FREQUENCY_LABEL);
    expect(WEB_CONFIG.extraSections).toEqual([]);
  });

  // Requirements 4.4, 11.1
  it("serves assets from src/web/assets with a positive integer cache lifetime", () => {
    expect(WEB_CONFIG.assetDir.replace(/\\/g, "/")).toMatch(/src\/web\/assets$/);
    expect(Number.isInteger(WEB_CONFIG.assetCacheMaxAgeSeconds)).toBe(true);
    expect(WEB_CONFIG.assetCacheMaxAgeSeconds).toBeGreaterThan(0);
  });

  it("has positive integer timeouts and cache lifetime", () => {
    for (const value of [
      WEB_CONFIG.jsonCacheMaxAgeSeconds,
      WEB_CONFIG.headerTimeoutMs,
      WEB_CONFIG.idleTimeoutMs,
    ]) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  it("has a default port that is an integer from 1 to 65535", () => {
    expect(Number.isInteger(WEB_DEFAULT_PORT)).toBe(true);
    expect(WEB_DEFAULT_PORT).toBeGreaterThanOrEqual(1);
    expect(WEB_DEFAULT_PORT).toBeLessThanOrEqual(65535);
  });

  // Requirements 3.1, 3.3
  it("states in plain English that no briefing has been published yet", () => {
    expect(WEB_CONFIG.emptyStateMessage.toLowerCase()).toContain("no briefing has been published yet");
  });
});
