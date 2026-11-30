import { z } from "zod";
import { hasOrganisationAccess } from "./authorization";
import { decodeOrgCursor, encodeOrgCursor, InvalidCursorError } from "./cursor";
import { jsonResponse } from "../shared/http";
import { organisationReport } from "../shared/model";
import type {
  HttpEvent,
  HttpResponse,
  OrgReportStore,
} from "../shared/model";

const listOrganisationReportsSchema = z
  .object({
    category: z.enum(["flooding_drains", "sewage", "polluted_stream"]).optional(),
    severity: z.enum(["critical", "serious", "moderate"]).optional(),
    status: z.enum(["open", "acknowledged", "in_progress", "resolved"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().max(2_048).optional(),
  })
  .strict();

interface ListOrganisationReportsDependencies {
  store: Pick<OrgReportStore, "list">;
}

export function listOrganisationReportsHandler({
  store,
}: ListOrganisationReportsDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    if (!hasOrganisationAccess(event)) {
      return jsonResponse(403, { message: "Organisation access is required." });
    }

    const parsed = listOrganisationReportsSchema.safeParse(
      event.queryStringParameters ?? {},
    );
    if (!parsed.success) {
      return jsonResponse(400, { message: "Report filters are invalid." });
    }

    let cursor: Record<string, string> | undefined;
    try {
      cursor = decodeOrgCursor(parsed.data.cursor);
    } catch (error) {
      if (error instanceof InvalidCursorError) {
        return jsonResponse(400, { message: "Report cursor is invalid." });
      }
      throw error;
    }

    try {
      const page = await store.list({
        category: parsed.data.category,
        severity: parsed.data.severity,
        status: parsed.data.status,
        limit: parsed.data.limit,
        cursor,
      });
      const nextCursor = encodeOrgCursor(page.nextCursor);
      return jsonResponse(200, {
        reports: page.items.map(organisationReport),
        ...(nextCursor ? { nextCursor } : {}),
      });
    } catch (error) {
      console.error("Could not list organisation reports.", error);
      return jsonResponse(500, {
        message: "Could not load organisation reports.",
      });
    }
  };
}
