import { describe, expect, it, vi } from "vitest";
import { createReportHandler } from "../src/reports/create-handler";
import { confirmReportHandler } from "../src/reports/confirm-handler";
import { listReportsHandler } from "../src/reports/list-handler";
import { nearbyReportsHandler } from "../src/reports/nearby-handler";
import type { IncidentItem } from "../src/shared/model";

const validReportRequest = {
  clientRequestId: "123e4567-e89b-42d3-a456-426614174000",
  category: "sewage",
  description: "Water is flowing from a damaged manhole.",
  exactLat: -17.8317,
  exactLng: 31.0481,
  photoContentType: "image/jpeg",
  photoSizeBytes: 120_000,
  photoSha256: "a".repeat(64),
};

function incidentItem(): IncidentItem {
  const timestamp = "2026-11-29T10:00:00.000Z";
  return {
    PK: "INCIDENT#report-1",
    SK: "METADATA",
    GSI1PK: "FEED#HARARE",
    GSI1SK: `${timestamp}#report-1`,
    GSI2PK: "STATUS#open",
    GSI2SK: `${timestamp}#report-1`,
    GSI3PK: "GEO#kysvpb1",
    GSI3SK: `${timestamp}#report-1`,
    id: "report-1",
    category: "sewage",
    severity: "moderate",
    status: "open",
    exactLat: -17.8317,
    exactLng: 31.0481,
    geohash: "kysvpb1abc",
    publicZone: "Harare (approximate area)",
    title: "Sewage report",
    description: "Sample description.",
    photoKey: "reports/report-1.jpg",
    requestFingerprint: "a".repeat(64),
    repeatReportCount: 0,
    confirmationCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe("POST /reports", () => {
  it("stores exact coordinates privately and returns a short-lived upload URL", async () => {
    const create = vi.fn(async (item: IncidentItem) => item);
    const get = vi.fn(async () => null);
    const nearby = vi.fn(async () => []);
    const photoKey = `reports/${validReportRequest.clientRequestId}.jpg`;
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: photoKey, "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create, get, nearby },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: { createPostForm },
      now: () => new Date("2026-11-29T10:00:00.000Z"),
    });

    const response = await handler({
      body: JSON.stringify(validReportRequest),
      headers: { "x-device-id": "test-device" },
      requestContext: { http: { sourceIp: "192.0.2.1" } },
    });
    const body = JSON.parse(response.body) as Record<string, unknown>;

    expect(response.statusCode).toBe(201);
    expect(body).toEqual({
      reportId: validReportRequest.clientRequestId,
      uploadUrl: "https://photos.example.test/signed",
      uploadFields: {
        key: photoKey,
        "Content-Type": "image/jpeg",
      },
      report: expect.objectContaining({
        id: validReportRequest.clientRequestId,
        approximateLat: expect.any(Number),
        approximateLng: expect.any(Number),
      }),
    });
    expect(body.report).not.toHaveProperty("exactLat");
    expect(body.report).not.toHaveProperty("exactLng");
    expect(createPostForm).toHaveBeenCalledWith(
      `reports/${validReportRequest.clientRequestId}.jpg`,
      "image/jpeg",
    );
    expect(create).toHaveBeenCalledOnce();
    const stored = create.mock.calls[0]?.[0];
    expect(stored).toMatchObject({
      exactLat: validReportRequest.exactLat,
      exactLng: validReportRequest.exactLng,
      photoKey: `reports/${validReportRequest.clientRequestId}.jpg`,
      severity: "serious",
      repeatReportCount: 0,
      GSI1PK: "FEED#HARARE",
      GSI2PK: "STATUS#open",
      GSI3PK: expect.stringMatching(/^GEO#/),
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ id: validReportRequest.clientRequestId }),
      [],
    );
  });

  it("rejects unsupported category and photo type without writing", async () => {
    const create = vi.fn(async (item: IncidentItem) => item);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report-1.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create, get: vi.fn(async () => null), nearby: vi.fn(async () => []) },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: { createPostForm },
    });

    const response = await handler({
      body: JSON.stringify({
        ...validReportRequest,
        category: "other",
        photoContentType: "image/png",
      }),
      headers: { "x-device-id": "test-device" },
    });

    expect(response.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(createPostForm).not.toHaveBeenCalled();
  });

  it("rejects photos larger than the client compression limit", async () => {
    const create = vi.fn(async (item: IncidentItem) => item);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report-1.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create, get: vi.fn(async () => null), nearby: vi.fn(async () => []) },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: { createPostForm },
    });

    const response = await handler({
      body: JSON.stringify({
        ...validReportRequest,
        photoSizeBytes: 150 * 1024 + 1,
      }),
      headers: { "x-device-id": "test-device" },
    });

    expect(response.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(createPostForm).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const handler = createReportHandler({
      store: {
        create: vi.fn(async (item: IncidentItem) => item),
        get: vi.fn(async () => null),
        nearby: vi.fn(async () => []),
      },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: {
        createPostForm: vi.fn(async () => ({
          url: "https://photos.example.test/signed",
          fields: {},
        })),
      },
    });

    expect(
      await handler({ body: "{", headers: { "x-device-id": "test-device" } }),
    ).toMatchObject({ statusCode: 400 });
  });

  it("uses nearby exact matches to raise severity without exposing those coordinates", async () => {
    const create = vi.fn(async (item: IncidentItem) => item);
    const nearby = vi.fn(async () => [
      { ...incidentItem(), exactLat: -17.83175, exactLng: 31.0481 },
    ]);
    const handler = createReportHandler({
      store: {
        create,
        get: vi.fn(async () => null),
        nearby,
      },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: {
        createPostForm: vi.fn(async () => ({ url: "https://example.test", fields: {} })),
      },
    });

    await handler({
      body: JSON.stringify(validReportRequest),
      headers: { "x-device-id": "test-device" },
    });

    expect(create.mock.calls[0]?.[0]).toMatchObject({
      repeatReportCount: 1,
      severity: "critical",
    });
    expect(create.mock.calls[0]?.[1]).toHaveLength(1);
  });

  it("returns 429 when the hourly device or IP allowance is exhausted", async () => {
    const create = vi.fn(async (item: IncidentItem) => item);
    const handler = createReportHandler({
      store: {
        create,
        get: vi.fn(async () => null),
        nearby: vi.fn(async () => []),
      },
      rateLimits: { consume: vi.fn(async () => false) },
      now: () => new Date("2026-11-29T10:00:00.000Z"),
      signer: {
        createPostForm: vi.fn(async () => ({ url: "https://example.test", fields: {} })),
      },
    });

    const response = await handler({
      body: JSON.stringify(validReportRequest),
      headers: { "x-device-id": "test-device" },
      requestContext: { http: { sourceIp: "192.0.2.1" } },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("3600");
    expect(create).not.toHaveBeenCalled();
  });

  it("reuses an existing report for an identical offline retry", async () => {
    let stored: IncidentItem | null = null;
    const create = vi.fn(async (item: IncidentItem) => {
      stored = item;
      return item;
    });
    const nearby = vi.fn(async () => []);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: {
        create,
        get: vi.fn(async () => stored),
        nearby,
      },
      rateLimits: { consume: vi.fn(async () => true) },
      signer: { createPostForm },
    });
    const event = {
      body: JSON.stringify(validReportRequest),
      headers: { "x-device-id": "test-device" },
    };

    expect((await handler(event)).statusCode).toBe(201);
    expect((await handler(event)).statusCode).toBe(201);
    expect(create).toHaveBeenCalledOnce();
    expect(nearby).toHaveBeenCalledOnce();
    expect(createPostForm).toHaveBeenCalledTimes(2);
  });
});

describe("GET /reports", () => {
  it("serializes only public fields and supports category and severity filters", async () => {
    const list = vi.fn(async () => [incidentItem()]);
    const handler = listReportsHandler({ store: { list } });

    const response = await handler({
      queryStringParameters: { category: "sewage", severity: "moderate" },
    });
    const body = JSON.parse(response.body) as {
      reports: Array<Record<string, unknown>>;
    };
    const report = body.reports[0];

    expect(response.statusCode).toBe(200);
    expect(list).toHaveBeenCalledWith({
      category: "sewage",
      severity: "moderate",
    });
    expect(report).toMatchObject({
      id: "report-1",
      approximateLat: expect.any(Number),
      approximateLng: expect.any(Number),
    });
    expect(report).not.toHaveProperty("exactLat");
    expect(report).not.toHaveProperty("exactLng");
    expect(report).not.toHaveProperty("photoKey");
    expect(report).not.toHaveProperty("geohash");
    expect(report).not.toHaveProperty("PK");
    expect(report.approximateLat).not.toBe(incidentItem().exactLat);
    expect(report.approximateLng).not.toBe(incidentItem().exactLng);
  });

  it("rejects unknown query filters", async () => {
    const list = vi.fn(async () => [incidentItem()]);
    const handler = listReportsHandler({ store: { list } });

    const response = await handler({
      queryStringParameters: { category: "other" },
    });

    expect(response.statusCode).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });
});

describe("POST /reports/{id}/confirm", () => {
  it("adds a distinct confirmation and returns the new count", async () => {
    const incident = incidentItem();
    const updatedIncident = {
      ...incident,
      confirmationCount: 1,
      severity: "serious" as const,
    };
    const addConfirmation = vi.fn(async () => "created" as const);
    const handler = confirmReportHandler({
      store: {
        getIncident: vi
          .fn()
          .mockResolvedValueOnce(incident)
          .mockResolvedValueOnce(updatedIncident),
        addConfirmation,
      },
      rateLimits: { consume: vi.fn(async () => true) },
    });

    const response = await handler({
      pathParameters: { id: validReportRequest.clientRequestId },
      headers: { "x-device-id": "test-device" },
      requestContext: { http: { sourceIp: "192.0.2.1" } },
    });

    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.body)).toEqual({
      confirmationCount: 1,
      severity: "serious",
      communityVerified: false,
    });
    expect(addConfirmation).toHaveBeenCalledWith(
      incident,
      expect.any(String),
      expect.any(String),
      "serious",
    );
  });

  it("does not increment a duplicate device confirmation", async () => {
    const incident = incidentItem();
    const handler = confirmReportHandler({
      store: {
        getIncident: vi.fn(async () => incident),
        addConfirmation: vi.fn(async () => "duplicate" as const),
      },
      rateLimits: { consume: vi.fn(async () => true) },
    });

    const response = await handler({
      pathParameters: { id: validReportRequest.clientRequestId },
      headers: { "x-device-id": "test-device" },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      confirmationCount: 0,
      alreadyConfirmed: true,
      communityVerified: false,
    });
  });
});

describe("GET /reports/nearby", () => {
  it("returns only reports within 50m and omits exact coordinates", async () => {
    const handler = nearbyReportsHandler({
      store: {
        nearby: vi.fn(async () => [
          {
            ...incidentItem(),
            exactLat: -17.8302,
            exactLng: 31.05,
          },
          {
            ...incidentItem(),
            id: "another-report",
            exactLat: -17.832,
            exactLng: 31.05,
          },
          {
            ...incidentItem(),
            id: "just-outside-50m",
            exactLat: -17.829546,
            exactLng: 31.05,
          },
        ]),
      },
    });

    const response = await handler({
      queryStringParameters: { lat: "-17.83", lng: "31.05" },
    });
    const body = JSON.parse(response.body) as {
      reports: Array<Record<string, unknown>>;
    };

    expect(response.statusCode).toBe(200);
    expect(body.reports).toHaveLength(1);
    expect(body.reports[0]).toMatchObject({
      id: "report-1",
      distanceMeters: expect.any(Number),
    });
    expect(body.reports[0]).not.toHaveProperty("exactLat");
    expect(body.reports[0]).not.toHaveProperty("exactLng");
  });
});
