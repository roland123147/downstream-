import { z } from "zod";
import { organisationRoles } from "./authorization";
import { jsonResponse, isInvalidJson, parseJsonBody } from "../shared/http";
import { organisationReport } from "../shared/model";
import type {
  HttpEvent,
  HttpResponse,
  OrgReportStore,
  ReportStatus,
} from "../shared/model";

const updateOrganisationReportSchema = z
  .object({
    status: z.enum(["open", "acknowledged", "in_progress", "resolved"]).optional(),
    assignedTeam: z.string().trim().min(1).max(100).nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.status !== undefined || value.assignedTeam !== undefined,
    "At least one field must be provided.",
  );

const nextStatus: Partial<Record<ReportStatus, ReportStatus>> = {
  open: "acknowledged",
  acknowledged: "in_progress",
  in_progress: "resolved",
};

interface UpdateOrganisationReportDependencies {
  store: Pick<OrgReportStore, "get" | "update">;
  now?: () => Date;
}

export function updateOrganisationReportHandler({
  store,
  now = () => new Date(),
}: UpdateOrganisationReportDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    const roles = organisationRoles(event);
    if (roles.size === 0) {
      return jsonResponse(403, { message: "Organisation access is required." });
    }

    const reportId = event.pathParameters?.id;
    if (!reportId || !z.string().uuid().safeParse(reportId).success) {
      return jsonResponse(400, { message: "Report ID is invalid." });
    }

    const body = parseJsonBody(event.body, event.isBase64Encoded);
    if (isInvalidJson(body)) {
      return jsonResponse(400, { message: "Request body must be valid JSON." });
    }
    const parsed = updateOrganisationReportSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse(400, { message: "Report update is invalid." });
    }
    if (parsed.data.assignedTeam !== undefined && !roles.has("admin")) {
      return jsonResponse(403, {
        message: "Only administrators can assign teams.",
      });
    }

    try {
      const incident = await store.get(reportId);
      if (!incident) {
        return jsonResponse(404, { message: "Report was not found." });
      }

      const desiredStatus = parsed.data.status ?? incident.status;
      if (
        parsed.data.status !== undefined &&
        parsed.data.status !== incident.status &&
        nextStatus[incident.status] !== parsed.data.status
      ) {
        return jsonResponse(409, {
          message: "Status must advance one step at a time.",
        });
      }
      if (
        desiredStatus === "in_progress" &&
        (parsed.data.assignedTeam === null ||
          (parsed.data.assignedTeam === undefined && !incident.assignedTeam))
      ) {
        return jsonResponse(409, {
          message: "Assign a team before dispatching this report.",
        });
      }
      if (
        incident.status === "resolved" &&
        parsed.data.assignedTeam !== undefined &&
        parsed.data.assignedTeam !== incident.assignedTeam
      ) {
        return jsonResponse(409, {
          message: "Resolved reports cannot be reassigned.",
        });
      }
      if (
        incident.status === "in_progress" &&
        parsed.data.assignedTeam === null
      ) {
        return jsonResponse(409, {
          message: "An in-progress report must remain assigned to a team.",
        });
      }

      const updated = await store.update(
        incident,
        desiredStatus,
        parsed.data.assignedTeam,
        now().toISOString(),
      );
      if (!updated) {
        return jsonResponse(409, {
          message: "Report changed while updating. Refresh and try again.",
        });
      }
      return jsonResponse(200, { report: organisationReport(updated) });
    } catch (error) {
      console.error("Could not update organisation report.", error);
      return jsonResponse(500, {
        message: "Could not update organisation report.",
      });
    }
  };
}
