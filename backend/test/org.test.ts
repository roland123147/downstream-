import { describe, expect, it, vi } from "vitest";
import { decodeOrgCursor, encodeOrgCursor } from "../src/org/cursor";
import { listOrganisationReportsHandler } from "../src/org/list-handler";
import { updateOrganisationReportHandler } from "../src/org/update-handler";
import type { IncidentItem } from "../src/shared/model";

const reportId = "123e4567-e89b-42d3-a456-426614174000";

function incident(): IncidentItem {
  const timestamp = "2026-11-29T10:00:00.000Z";
  return {
    PK: `INCIDENT#${reportId}`,
    SK: "METADATA",
    GSI1PK: "FEED#HARARE",
    GSI1SK: `${timestamp}#${reportId}`,
    GSI2PK: "STATUS#open",
    GSI2SK: `${timestamp}#${reportId}`,
    GSI3PK: "GEO#kysvpb1",
    GSI3SK: `${timestamp}#${reportId}`,
    id: reportId,
    category: "sewage",
    severity: "moderate",
    status: "open",
    exactLat: -17.8317,
    exactLng: 31.0481,
    geohash: "kysvpb1abc",
    publicZone: "Harare",
    title: "Sewage report",
    description: "Sample description.",
    photoKey: "reports/private-photo.jpg",
    requestFingerprint: "a".repeat(64),
    repeatReportCount: 0,
    confirmationCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function event(
  group: string,
  options: {
    body?: string;
    queryStringParameters?: Record<string, string>;
  } = {},
) {
  return {
    ...options,
    pathParameters: { id: reportId },
    requestContext: {
      authorizer: {
        jwt: { claims: { "cognito:groups": [group] } },
      },
    },
  };
}

describe("organisation reports", () => {
  it("allows responders to list exact report data without photo keys", async () => {
    const report = incident();
    const list = vi.fn(async () => ({ items: [report] }));
    const handler = listOrganisationReportsHandler({ store: { list } });

    const response = await handler(
      event("responder", {
        queryStringParameters: { status: "open", limit: "10" },
      }),
    );

    expect(response.statusCode).toBe(200);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ status: "open", limit: 10 }),
    );
    const body = JSON.parse(response.body) as { reports: Record<string, unknown>[] };
    expect(body.reports[0]).toMatchObject({
      exactLat: report.exactLat,
      exactLng: report.exactLng,
    });
    expect(body.reports[0]).not.toHaveProperty("photoKey");
  });

  it("rejects users without an organisation role", async () => {
    const list = vi.fn(async () => ({ items: [] }));
    const handler = listOrganisationReportsHandler({ store: { list } });
    const response = await handler({
      queryStringParameters: {},
      requestContext: {
        authorizer: { jwt: { claims: { "cognito:groups": ["citizen"] } } },
      },
    });
    expect(response.statusCode).toBe(403);
    expect(list).not.toHaveBeenCalled();
  });

  it("allows a responder to advance one valid status transition", async () => {
    const current = incident();
    const update = vi.fn(async (_item, status, assignedTeam, updatedAt) => ({
      ...current,
      status,
      assignedTeam: assignedTeam ?? current.assignedTeam,
      updatedAt,
    }));
    const handler = updateOrganisationReportHandler({
      store: { get: vi.fn(async () => current), update },
      now: () => new Date("2026-11-29T11:00:00.000Z"),
    });

    const response = await handler(
      event("responder", { body: JSON.stringify({ status: "acknowledged" }) }),
    );

    expect(response.statusCode).toBe(200);
    expect(update).toHaveBeenCalledWith(
      current,
      "acknowledged",
      undefined,
      "2026-11-29T11:00:00.000Z",
    );
  });

  it("rejects skipped transitions and responder assignment", async () => {
    const current = incident();
    const update = vi.fn(async () => current);
    const handler = updateOrganisationReportHandler({
      store: { get: vi.fn(async () => current), update },
    });

    const skipped = await handler(
      event("responder", { body: JSON.stringify({ status: "in_progress" }) }),
    );
    const assignment = await handler(
      event(
        "responder",
        { body: JSON.stringify({ assignedTeam: "Drainage team" }) },
      ),
    );

    expect(skipped.statusCode).toBe(409);
    expect(assignment.statusCode).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("requires a team before dispatch and permits an admin to assign while dispatching", async () => {
    const current = { ...incident(), status: "acknowledged" as const };
    const update = vi.fn(async (_item, status, assignedTeam, updatedAt) => ({
      ...current,
      status,
      assignedTeam: assignedTeam ?? current.assignedTeam,
      updatedAt,
    }));
    const handler = updateOrganisationReportHandler({
      store: { get: vi.fn(async () => current), update },
    });

    const missingTeam = await handler(
      event("responder", { body: JSON.stringify({ status: "in_progress" }) }),
    );
    const assigned = await handler(
      event(
        "admin",
        {
          body: JSON.stringify({
            status: "in_progress",
            assignedTeam: "Drainage team",
          }),
        },
      ),
    );

    expect(missingTeam.statusCode).toBe(409);
    expect(assigned.statusCode).toBe(200);
    expect(update).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith(
      current,
      "in_progress",
      "Drainage team",
      expect.any(String),
    );
  });

  it("encodes and validates pagination cursors", () => {
    const cursor = {
      PK: `INCIDENT#${reportId}`,
      SK: "METADATA",
      GSI1PK: "FEED#HARARE",
      GSI1SK: "2026-11-29T10:00:00.000Z#report",
    };
    const encoded = encodeOrgCursor(cursor);
    expect(decodeOrgCursor(encoded)).toEqual(cursor);
    expect(() => decodeOrgCursor("not-a-valid-cursor")).toThrow();
    expect(() =>
      decodeOrgCursor(
        Buffer.from(JSON.stringify({ ...cursor, exactLat: -17 })).toString(
          "base64url",
        ),
      ),
    ).toThrow();
  });
});
