import { describe, expect, it, vi } from "vitest";
import { checkRateLimits } from "../src/shared/rate-limits";

describe("per-device and per-IP rate limits", () => {
  it("hashes device and IP identities before storing counters", async () => {
    const consume = vi.fn(async () => true);

    const result = await checkRateLimits(
      { consume },
      {
        headers: { "X-Device-Id": "browser-device-123" },
        requestContext: { http: { sourceIp: "192.0.2.10" } },
      },
      "report",
      new Date("2026-11-29T10:00:00.000Z"),
    );

    expect(result.allowed).toBe(true);
    expect(consume).toHaveBeenCalledTimes(2);
    expect(consume).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      1_795_946_400,
      1_795_953_600,
      5,
    );
    expect(consume).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      1_795_946_400,
      1_795_953_600,
      20,
    );
    expect(JSON.stringify(consume.mock.calls)).not.toContain("browser-device-123");
    expect(JSON.stringify(consume.mock.calls)).not.toContain("192.0.2.10");
  });

  it("rejects requests without a device identifier", async () => {
    const consume = vi.fn(async () => true);

    const result = await checkRateLimits(
      { consume },
      {},
      "confirmation",
      new Date(),
    );

    expect(result).toEqual({ allowed: false, reason: "missing-device" });
    expect(consume).not.toHaveBeenCalled();
  });
});
