import { describe, expect, it, vi } from "vitest";
import { createReportHandler } from "../src/reports/create-handler";
import { listReportsHandler } from "../src/reports/list-handler";
import type { IncidentItem } from "../src/shared/model";

const validReportRequest = {
  category: "sewage",
  description: "Water is flowing from a damaged manhole.",
  exactLat: -17.8317,
  exactLng: 31.0481,
  photoContentType: "image/jpeg",
  photoSizeBytes: 120_000,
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
    confirmationCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe("POST /reports", () => {
  it("stores exact coordinates privately and returns a short-lived upload URL", async () => {
    const create = vi.fn(async () => undefined);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report-1.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create },
      signer: { createPostForm },
      createId: () => "report-1",
      now: () => new Date("2026-11-29T10:00:00.000Z"),
    });

    const response = await handler({
      body: JSON.stringify(validReportRequest),
    });
    const body = JSON.parse(response.body) as Record<string, unknown>;

    expect(response.statusCode).toBe(201);
    expect(body).toEqual({
      reportId: "report-1",
      uploadUrl: "https://photos.example.test/signed",
      uploadFields: {
        key: "reports/report-1.jpg",
        "Content-Type": "image/jpeg",
      },
    });
    expect(createPostForm).toHaveBeenCalledWith(
      "reports/report-1.jpg",
      "image/jpeg",
    );
    expect(create).toHaveBeenCalledOnce();
    const stored = create.mock.calls[0]?.[0];
    expect(stored).toMatchObject({
      exactLat: validReportRequest.exactLat,
      exactLng: validReportRequest.exactLng,
      photoKey: "reports/report-1.jpg",
      GSI1PK: "FEED#HARARE",
      GSI2PK: "STATUS#open",
      GSI3PK: expect.stringMatching(/^GEO#/),
    });
  });

  it("rejects unsupported category and photo type without writing", async () => {
    const create = vi.fn(async () => undefined);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report-1.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create },
      signer: { createPostForm },
    });

    const response = await handler({
      body: JSON.stringify({
        ...validReportRequest,
        category: "other",
        photoContentType: "image/png",
      }),
    });

    expect(response.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(createPostForm).not.toHaveBeenCalled();
  });

  it("rejects photos larger than the client compression limit", async () => {
    const create = vi.fn(async () => undefined);
    const createPostForm = vi.fn(async () => ({
      url: "https://photos.example.test/signed",
      fields: { key: "reports/report-1.jpg", "Content-Type": "image/jpeg" },
    }));
    const handler = createReportHandler({
      store: { create },
      signer: { createPostForm },
    });

    const response = await handler({
      body: JSON.stringify({
        ...validReportRequest,
        photoSizeBytes: 150 * 1024 + 1,
      }),
    });

    expect(response.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(createPostForm).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const handler = createReportHandler({
      store: { create: vi.fn(async () => undefined) },
      signer: {
        createPostForm: vi.fn(async () => ({
          url: "https://photos.example.test/signed",
          fields: {},
        })),
      },
    });

    expect(await handler({ body: "{" })).toMatchObject({ statusCode: 400 });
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
