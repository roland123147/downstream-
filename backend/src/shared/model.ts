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
  requestFingerprint: string;
  repeatReportCount: number;
  assignedTeam?: string;
  confirmationCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConfirmationItem {
  PK: string;
  SK: `CONFIRMATION#${string}`;
  createdAt: string;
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
  create(item: IncidentItem, nearbyRepeats?: IncidentItem[]): Promise<IncidentItem>;
  get(id: string): Promise<IncidentItem | null>;
  list(filters: ReportFilters): Promise<IncidentItem[]>;
  nearby(latitude: number, longitude: number): Promise<IncidentItem[]>;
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
  pathParameters?: Record<string, string | undefined> | null;
  headers?: Record<string, string | undefined> | null;
  requestContext?: {
    http?: {
      sourceIp?: string;
    };
    authorizer?: {
      jwt?: {
        claims?: Record<string, unknown>;
      };
    };
  };
}

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface RateLimitStore {
  consume(
    subjectHash: string,
    windowStart: number,
    expiresAt: number,
    limit: number,
  ): Promise<boolean>;
}

export interface ConfirmationStore {
  getIncident(id: string): Promise<IncidentItem | null>;
  addConfirmation(
    incident: IncidentItem,
    deviceHash: string,
    createdAt: string,
    severity: Severity,
  ): Promise<"created" | "duplicate" | "retry" | "not_found">;
}

export interface NearbyReport {
  id: string;
  category: Category;
  severity: Severity;
  status: ReportStatus;
  publicZone: string;
  distanceMeters: number;
}

export interface NearbyReportCandidate extends Omit<NearbyReport, "distanceMeters"> {
  exactLat: number;
  exactLng: number;
}

export interface NearbyReportStore {
  nearby(
    latitude: number,
    longitude: number,
  ): Promise<NearbyReportCandidate[]>;
}

export interface OrgReportFilters extends ReportFilters {
  status?: ReportStatus;
  limit: number;
  cursor?: Record<string, string>;
}

export interface OrgReportItem {
  id: string;
  category: Category;
  severity: Severity;
  status: ReportStatus;
  title: string;
  description: string;
  publicZone: string;
  exactLat: number;
  exactLng: number;
  confirmationCount: number;
  assignedTeam?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrgReportPage {
  items: IncidentItem[];
  nextCursor?: Record<string, string>;
}

export interface OrgReportStore {
  list(filters: OrgReportFilters): Promise<OrgReportPage>;
  get(id: string): Promise<IncidentItem | null>;
  update(
    incident: IncidentItem,
    status: ReportStatus,
    assignedTeam: string | null | undefined,
    updatedAt: string,
  ): Promise<IncidentItem | null>;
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

export function organisationReport(item: IncidentItem): OrgReportItem {
  return {
    id: item.id,
    category: item.category,
    severity: item.severity,
    status: item.status,
    title: item.title,
    description: item.description,
    publicZone: item.publicZone,
    exactLat: item.exactLat,
    exactLng: item.exactLng,
    confirmationCount: item.confirmationCount,
    ...(item.assignedTeam ? { assignedTeam: item.assignedTeam } : {}),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
