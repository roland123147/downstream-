import { describe, expect, it } from "vitest";
import {
  decodeGeohashCenter,
  distanceInMeters,
  encodeGeohash,
  neighboringGeohashes,
} from "../src/shared/geohash";

describe("encodeGeohash", () => {
  it("creates a 7-character query cell and a more precise stored hash", () => {
    const coarse = encodeGeohash(-17.8317, 31.0481, 7);
    const precise = encodeGeohash(-17.8317, 31.0481, 9);

    expect(coarse).toHaveLength(7);
    expect(precise).toHaveLength(9);
    expect(precise.startsWith(coarse)).toBe(true);
  });

  it("rejects invalid coordinates and precision", () => {
    expect(() => encodeGeohash(91, 31)).toThrow(RangeError);
    expect(() => encodeGeohash(-17, 31, 0)).toThrow(RangeError);
  });

  it("returns an approximate center rather than the precise input coordinate", () => {
    const exact = { latitude: -17.8317, longitude: 31.0481 };
    const center = decodeGeohashCenter(
      encodeGeohash(exact.latitude, exact.longitude, 7),
    );

    expect(center.latitude).not.toBe(exact.latitude);
    expect(center.longitude).not.toBe(exact.longitude);
    expect(Math.abs(center.latitude - exact.latitude)).toBeLessThan(0.001);
    expect(Math.abs(center.longitude - exact.longitude)).toBeLessThan(0.001);
  });

  it("includes adjacent cells for near-boundary lookups", () => {
    const cells = neighboringGeohashes(-17.8317, 31.0481);

    expect(cells).toContain(encodeGeohash(-17.8317, 31.0481, 7));
    expect(cells).toContain(
      encodeGeohash(-17.8317 + 0.0014, 31.0481, 7),
    );
    expect(cells).toContain(
      encodeGeohash(-17.8317 - 0.0014, 31.0481, 7),
    );
    expect(new Set(cells).size).toBeGreaterThan(1);
    expect(cells.length).toBeLessThanOrEqual(9);
  });

  it("measures local distances in meters", () => {
    expect(
      distanceInMeters(
        { latitude: -17.83, longitude: 31.05 },
        { latitude: -17.8301, longitude: 31.05 },
      ),
    ).toBeGreaterThan(10);
    expect(
      distanceInMeters(
        { latitude: -17.83, longitude: 31.05 },
        { latitude: -17.8301, longitude: 31.05 },
      ),
    ).toBeLessThan(15);
  });
});
