import { z } from "zod";
import { jsonResponse } from "../shared/http";
import { checkRateLimits, rateLimitRetryAfter } from "../shared/rate-limits";
import { severityForIncident } from "../shared/severity";
import type {
  ConfirmationStore,
  HttpEvent,
  HttpResponse,
  RateLimitStore,
} from "../shared/model";

const confirmationPathSchema = z
  .object({ id: z.string().uuid() })
  .strict();

interface ConfirmReportDependencies {
  store: ConfirmationStore;
  rateLimits: RateLimitStore;
  now?: () => Date;
}

export function confirmReportHandler({
  store,
  rateLimits,
  now = () => new Date(),
}: ConfirmReportDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    const parsedPath = confirmationPathSchema.safeParse(event.pathParameters ?? {});
    if (!parsedPath.success) {
      return jsonResponse(400, { message: "Report ID is invalid." });
    }

    const timestamp = now();
    try {
      const rateLimit = await checkRateLimits(
        rateLimits,
        event,
        "confirmation",
        timestamp,
      );
      if (!rateLimit.allowed) {
        return rateLimit.reason === "missing-device"
          ? jsonResponse(400, { message: "A valid X-Device-Id header is required." })
          : jsonResponse(
              429,
              { message: "Confirmation rate limit reached. Try again later." },
              { "retry-after": String(rateLimitRetryAfter(timestamp)) },
            );
      }

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const incident = await store.getIncident(parsedPath.data.id);
        if (!incident) {
          return jsonResponse(404, { message: "Report was not found." });
        }
        const nextCount = incident.confirmationCount + 1;
        const severity = severityForIncident(
          incident.category,
          nextCount,
          incident.repeatReportCount > 0,
        );
        const result = await store.addConfirmation(
          incident,
          rateLimit.deviceHash,
          timestamp.toISOString(),
          severity,
        );
        if (result === "duplicate") {
          const current = (await store.getIncident(parsedPath.data.id)) ?? incident;
          return jsonResponse(200, {
            confirmationCount: current.confirmationCount,
            severity: current.severity,
            alreadyConfirmed: true,
            communityVerified: current.confirmationCount >= 2,
          });
        }
        if (result === "not_found") {
          return jsonResponse(404, { message: "Report was not found." });
        }
        if (result === "created") {
          const current = (await store.getIncident(parsedPath.data.id)) ?? incident;
          return jsonResponse(201, {
            confirmationCount: current.confirmationCount,
            severity: current.severity,
            communityVerified: current.confirmationCount >= 2,
          });
        }
      }
      return jsonResponse(409, {
        message: "Report changed while confirming. Please try again.",
      });
    } catch (error) {
      console.error("Could not confirm public report.", error);
      return jsonResponse(500, { message: "Could not confirm report." });
    }
  };
}
