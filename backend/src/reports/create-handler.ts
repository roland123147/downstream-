import { createHash } from "node:crypto";
import { z } from "zod";
import { distanceInMeters, encodeGeohash } from "../shared/geohash";
import { isInvalidJson, jsonResponse, parseJsonBody } from "../shared/http";
import { checkRateLimits, rateLimitRetryAfter } from "../shared/rate-limits";
import { severityForIncident } from "../shared/severity";
import type {
  Category,
  HttpEvent,
  HttpResponse,
  IncidentItem,
  PhotoUploadSigner,
  RateLimitStore,
  ReportStore,
} from "../shared/model";
import { publicReport } from "../shared/model";

const createReportSchema = z
  .object({
    clientRequestId: z.string().uuid(),
    category: z.enum(["flooding_drains", "sewage", "polluted_stream"]),
    description: z.string().trim().max(500).default(""),
    exactLat: z.number().min(-90).max(90),
    exactLng: z.number().min(-180).max(180),
    photoContentType: z.literal("image/jpeg"),
    photoSizeBytes: z.number().int().min(1).max(150 * 1024),
    photoSha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

const categoryTitles: Record<Category, string> = {
  flooding_drains: "Flooding & Drains report",
  sewage: "Sewage report",
  polluted_stream: "Polluted Stream report",
};

interface CreateReportDependencies {
  store: Pick<ReportStore, "create" | "get" | "nearby">;
  signer: PhotoUploadSigner;
  rateLimits: RateLimitStore;
  now?: () => Date;
}

export function createReportHandler({
  store,
  signer,
  rateLimits,
  now = () => new Date(),
}: CreateReportDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    const requestTime = now();
    try {
      const rateLimit = await checkRateLimits(
        rateLimits,
        event,
        "report",
        requestTime,
      );
      if (!rateLimit.allowed) {
        return rateLimit.reason === "missing-device"
          ? jsonResponse(400, { message: "A valid X-Device-Id header is required." })
          : jsonResponse(
              429,
              { message: "Report rate limit reached. Try again later." },
              { "retry-after": String(rateLimitRetryAfter(requestTime)) },
            );
      }
    } catch (error) {
      console.error("Could not check report rate limit.", error);
      return jsonResponse(500, { message: "Could not submit report." });
    }

    const body = parseJsonBody(event.body, event.isBase64Encoded);
    if (isInvalidJson(body)) {
      return jsonResponse(400, { message: "Request body must be valid JSON." });
    }

    const parsed = createReportSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse(400, {
        message: "Report fields are invalid.",
        issues: parsed.error.issues.map(({ path, code }) => ({
          field: path.join("."),
          code,
        })),
      });
    }

    const reportId = parsed.data.clientRequestId;
    const timestamp = requestTime.toISOString();
    const photoKey = `reports/${reportId}.jpg`;
    const geohash = encodeGeohash(parsed.data.exactLat, parsed.data.exactLng);
    const sortKey = `${timestamp}#${reportId}`;
    const requestFingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          category: parsed.data.category,
          description: parsed.data.description,
          exactLat: parsed.data.exactLat,
          exactLng: parsed.data.exactLng,
          photoContentType: parsed.data.photoContentType,
          photoSizeBytes: parsed.data.photoSizeBytes,
          photoSha256: parsed.data.photoSha256,
        }),
      )
      .digest("hex");

    try {
      const existing = await store.get(reportId);
      if (existing && existing.requestFingerprint !== requestFingerprint) {
        return jsonResponse(409, {
          message: "This report request ID was already used for different data.",
        });
      }

      const nearby = existing
        ? []
        : await store.nearby(parsed.data.exactLat, parsed.data.exactLng);
      const nearbyRepeats = nearby.filter(
        (candidate) =>
          candidate.id !== reportId &&
          distanceInMeters(
            { latitude: parsed.data.exactLat, longitude: parsed.data.exactLng },
            { latitude: candidate.exactLat, longitude: candidate.exactLng },
          ) <= 50,
      ).slice(0, 99);
      const repeatReportCount = nearbyRepeats.length;
      const item: IncidentItem = existing ?? {
        PK: `INCIDENT#${reportId}`,
        SK: "METADATA",
        GSI1PK: "FEED#HARARE",
        GSI1SK: sortKey,
        GSI2PK: "STATUS#open",
        GSI2SK: sortKey,
        GSI3PK: `GEO#${geohash.slice(0, 7)}`,
        GSI3SK: sortKey,
        id: reportId,
        requestFingerprint,
        category: parsed.data.category,
        severity: severityForIncident(
          parsed.data.category,
          0,
          repeatReportCount > 0,
        ),
        status: "open",
        exactLat: parsed.data.exactLat,
        exactLng: parsed.data.exactLng,
        geohash,
        publicZone: "Harare (approximate area)",
        title: categoryTitles[parsed.data.category],
        description: parsed.data.description,
        photoKey,
        repeatReportCount,
        confirmationCount: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      const upload = await signer.createPostForm(
        item.photoKey,
        parsed.data.photoContentType,
      );
      const stored = existing ?? (await store.create(item, nearbyRepeats));
      return jsonResponse(201, {
        reportId: stored.id,
        uploadUrl: upload.url,
        uploadFields: upload.fields,
        report: publicReport(stored),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "IdempotencyConflict") {
        return jsonResponse(409, {
          message: "This report request ID was already used for different data.",
        });
      }
      console.error("Could not create public report.", error);
      return jsonResponse(500, { message: "Could not create report." });
    }
  };
}
