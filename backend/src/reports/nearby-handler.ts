import { z } from "zod";
import { distanceInMeters } from "../shared/geohash";
import { jsonResponse } from "../shared/http";
import type {
  HttpEvent,
  HttpResponse,
  NearbyReportStore,
} from "../shared/model";

const nearbySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  })
  .strict();

interface NearbyReportsDependencies {
  store: NearbyReportStore;
}

export function nearbyReportsHandler({ store }: NearbyReportsDependencies) {
  return async (event: HttpEvent): Promise<HttpResponse> => {
    const parsed = nearbySchema.safeParse(event.queryStringParameters ?? {});
    if (!parsed.success) {
      return jsonResponse(400, { message: "Coordinates are invalid." });
    }

    try {
      const reports = await store.nearby(parsed.data.lat, parsed.data.lng);
      return jsonResponse(200, {
        reports: reports
          .map((report) => {
            const distanceMeters = distanceInMeters(
              { latitude: parsed.data.lat, longitude: parsed.data.lng },
              { latitude: report.exactLat, longitude: report.exactLng },
            );
            return {
              id: report.id,
              category: report.category,
              severity: report.severity,
              status: report.status,
              publicZone: report.publicZone,
              distanceMeters,
            };
          })
          .filter((report) => report.distanceMeters <= 50)
          .sort((first, second) => first.distanceMeters - second.distanceMeters)
          .map((report) => ({
            ...report,
            distanceMeters: Math.round(report.distanceMeters),
          })),
      });
    } catch (error) {
      console.error("Could not find nearby reports.", error);
      return jsonResponse(500, { message: "Could not check nearby reports." });
    }
  };
}
