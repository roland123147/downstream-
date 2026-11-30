import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmPublicReport,
  isCommunityVerified,
  isPublicReport,
  relativeTime,
  type PublicReport,
} from "./reports";

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe("local sample confirmations", () => {
  it("counts a device once and updates the saved sample report", async () => {
    const values = new Map<string, string>([
      [
        "downstream.local-preview.reports.v1",
        JSON.stringify([
          {
            id: "SAMPLE-004",
            category: "sewage",
            severity: "serious",
            status: "open",
            title: "Sample report",
            description: "",
            publicZone: "Harare",
            approximateLat: -17.83,
            approximateLng: 31.05,
            confirmationCount: 0,
            createdAt: new Date().toISOString(),
            sampleData: true,
          },
        ]),
      ],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });

    expect(await confirmPublicReport("SAMPLE-004")).toEqual({
      confirmationCount: 1,
      alreadyConfirmed: false,
    });
    expect(await confirmPublicReport("SAMPLE-004")).toEqual({
      confirmationCount: 1,
      alreadyConfirmed: true,
    });
    expect(isPublicReport(JSON.parse(values.get("downstream.local-preview.reports.v1")!)[0])).toBe(
      true,
    );
  });
});
