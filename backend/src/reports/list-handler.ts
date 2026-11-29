import { z } from "zod";
import { jsonResponse } from "../shared/http";
import { publicReport } from "../shared/model";
import type {
  HttpEvent,
  HttpResponse,
  ReportStore,
} from "../shared/model";

const listReportsSchema = z
  .object({
    category: z.enum(["flooding_drains", "sewage", "polluted_stream"]).optional(),
    severity: z.enum(["critical", "serious", "moderate"]).optional(),
  })
  .strict();

interface ListReportsDependencies {
  store: Pick<ReportStore, "list">;
}

export function listReportsHandler({ store }: ListReportsDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    const parsed = listReportsSchema.safeParse(event.queryStringParameters ?? {});
    if (!parsed.success) {
      return jsonResponse(400, {
        message: "Report filters are invalid.",
        issues: parsed.error.issues.map(({ path, code }) => ({
          field: path.join("."),
          code,
        })),
      });
    }

    try {
      const reports = await store.list(parsed.data);
      return jsonResponse(200, {
        reports: reports.map(publicReport),
      });
    } catch (error) {
      console.error("Could not list public reports.", error);
      return jsonResponse(500, { message: "Could not load reports." });
    }
  };
}
