import { z } from "zod";
import { encodeGeohash } from "../shared/geohash";
import { isInvalidJson, jsonResponse, parseJsonBody } from "../shared/http";
import type {
  Category,
  HttpEvent,
  HttpResponse,
  IncidentItem,
  PhotoUploadSigner,
  ReportStore,
} from "../shared/model";

const createReportSchema = z
  .object({
    category: z.enum(["flooding_drains", "sewage", "polluted_stream"]),
    description: z.string().trim().max(500).default(""),
    exactLat: z.number().min(-90).max(90),
    exactLng: z.number().min(-180).max(180),
    photoContentType: z.literal("image/jpeg"),
    photoSizeBytes: z.number().int().min(1).max(150 * 1024),
  })
  .strict();

const categoryTitles: Record<Category, string> = {
  flooding_drains: "Flooding & Drains report",
  sewage: "Sewage report",
  polluted_stream: "Polluted Stream report",
};

interface CreateReportDependencies {
  store: Pick<ReportStore, "create">;
  signer: PhotoUploadSigner;
  createId?: () => string;
  now?: () => Date;
}

export function createReportHandler({
  store,
  signer,
  createId = () => crypto.randomUUID(),
  now = () => new Date(),
}: CreateReportDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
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

    const reportId = createId();
    const timestamp = now().toISOString();
    const photoKey = `reports/${reportId}.jpg`;
    const geohash = encodeGeohash(parsed.data.exactLat, parsed.data.exactLng);
    const sortKey = `${timestamp}#${reportId}`;
    const item: IncidentItem = {
      PK: `INCIDENT#${reportId}`,
      SK: "METADATA",
      GSI1PK: "FEED#HARARE",
      GSI1SK: sortKey,
      GSI2PK: "STATUS#open",
      GSI2SK: sortKey,
      GSI3PK: `GEO#${geohash.slice(0, 7)}`,
      GSI3SK: sortKey,
      id: reportId,
      category: parsed.data.category,
      // Initial reports remain neutral until the documented severity rule is added.
      severity: "moderate",
      status: "open",
      exactLat: parsed.data.exactLat,
      exactLng: parsed.data.exactLng,
      geohash,
      publicZone: "Harare (approximate area)",
      title: categoryTitles[parsed.data.category],
      description: parsed.data.description,
      photoKey,
      confirmationCount: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    try {
      const upload = await signer.createPostForm(
        photoKey,
        parsed.data.photoContentType,
      );
      await store.create(item);
      return jsonResponse(201, {
        reportId,
        uploadUrl: upload.url,
        uploadFields: upload.fields,
      });
    } catch (error) {
      console.error("Could not create public report.", error);
      return jsonResponse(500, { message: "Could not create report." });
    }
  };
}
