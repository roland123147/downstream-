import { describe, expect, it } from "vitest";
import {
  isCommunityVerified,
  isPublicReport,
  relativeTime,
  type PublicReport,
} from "./reports";

describe("community confirmation label", () => {
  it("requires at least two confirmations", () => {
    expect(isCommunityVerified(0)).toBe(false);
    expect(isCommunityVerified(1)).toBe(false);
    expect(isCommunityVerified(2)).toBe(true);
  });
});

describe("relativeTime", () => {
  it("formats recent report ages", () => {
    expect(relativeTime(new Date(Date.now() - 10_000).toISOString())).toBe("Just now");
    expect(relativeTime(new Date(Date.now() - 12 * 60_000).toISOString())).toBe(
      "12m ago",
    );
  });
});

describe("public report response validation", () => {
  const report: PublicReport = {
    id: "sample-1",
    category: "flooding_drains",
    severity: "moderate",
    status: "open",
    title: "Sample report",
    description: "Sample description",
    publicZone: "Harare",
    approximateLat: -17.83,
    approximateLng: 31.05,
    confirmationCount: 1,
    createdAt: new Date().toISOString(),
    sampleData: true,
  };

  it("accepts approximate public report data", () => {
    expect(isPublicReport(report)).toBe(true);
  });

  it("rejects extra fields that could expose exact location or photo data", () => {
    expect(isPublicReport({ ...report, exactLat: -17.8317 })).toBe(false);
    expect(isPublicReport({ ...report, photoUrl: "https://example.test/photo" })).toBe(
      false,
    );
  });
});
