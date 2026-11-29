import { decodeGeohashCenter } from "./geohash";

export const CATEGORIES = [
  "flooding_drains",
  "sewage",
  "polluted_stream",
] as const;

export const SEVERITIES = ["critical", "serious", "moderate"] as const;
export const STATUSES = ["open", "acknowledged", "in_progress", "resolved"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Severity = (typeof SEVERITIES)[number];
export type ReportStatus = (typeof STATUSES)[number];

export interface IncidentItem {
  PK: string;
  SK: "METADATA";
  GSI1PK: "FEED#HARARE";
  GSI1SK: string;
  GSI2PK: `STATUS#${ReportStatus}`;
  GSI2SK: string;
  GSI3PK: string;
  GSI3SK: string;
  id: string;
  category: Category;
  severity: Severity;
  status: ReportStatus;
  exactLat: number;
  exactLng: number;
  geohash: string;
  publicZone: string;
  title: string;
  description: string;
  photoKey: string;
  confirmationCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicReport {
  id: string;
  category: Category;
  severity: Severity;
  status: ReportStatus;
  title: string;
  description: string;
  publicZone: string;
  approximateLat: number;
  approximateLng: number;
  confirmationCount: number;
  createdAt: string;
}

export interface ReportFilters {
  category?: Category;
  severity?: Severity;
}

export interface ReportStore {
  create(item: IncidentItem): Promise<void>;
  list(filters: ReportFilters): Promise<IncidentItem[]>;
}

export interface PhotoUploadSigner {
  createPostForm(
    key: string,
    contentType: string,
  ): Promise<{ url: string; fields: Record<string, string> }>;
}

export interface HttpEvent {
  body?: string;
  isBase64Encoded?: boolean;
  queryStringParameters?: Record<string, string | undefined> | null;
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function publicReport(item: IncidentItem): PublicReport {
  const approximateLocation = decodeGeohashCenter(item.geohash.slice(0, 7));
  return {
    id: item.id,
    category: item.category,
    severity: item.severity,
    status: item.status,
    title: item.title,
    description: item.description,
    publicZone: item.publicZone,
    approximateLat: approximateLocation.latitude,
    approximateLng: approximateLocation.longitude,
    confirmationCount: item.confirmationCount,
    createdAt: item.createdAt,
  };
}
