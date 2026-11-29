export type Category =
  | "flooding_drains"
  | "sewage"
  | "polluted_stream";

export type Severity = "critical" | "serious" | "moderate";

export type ReportStatus =
  | "open"
  | "acknowledged"
  | "in_progress"
  | "resolved";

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
  sampleData?: boolean;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  flooding_drains: "Flooding & Drains",
  sewage: "Sewage",
  polluted_stream: "Polluted Stream",
};

const STORAGE_KEY = "downstream.local-preview.reports.v1";
const PUBLIC_REPORT_FIELDS = new Set([
  "id",
  "category",
  "severity",
  "status",
  "title",
  "description",
  "publicZone",
  "approximateLat",
  "approximateLng",
  "confirmationCount",
  "createdAt",
  "sampleData",
]);

const sampleReports: PublicReport[] = [
  {
    id: "SAMPLE-001",
    category: "flooding_drains",
    severity: "critical",
    status: "open",
    title: "Roadway flooding near the city centre",
    description: "Standing water is affecting part of the roadway.",
    publicZone: "Central Harare",
    approximateLat: -17.83,
    approximateLng: 31.05,
    confirmationCount: 4,
    createdAt: new Date(Date.now() - 34 * 60_000).toISOString(),
    sampleData: true,
  },
  {
    id: "SAMPLE-002",
    category: "sewage",
    severity: "serious",
    status: "open",
    title: "Sewage overflow reported near a road",
    description: "A manhole overflow has been reported in this area.",
    publicZone: "Central Harare",
    approximateLat: -17.827,
    approximateLng: 31.054,
    confirmationCount: 2,
    createdAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
    sampleData: true,
  },
  {
    id: "SAMPLE-003",
    category: "polluted_stream",
    severity: "moderate",
    status: "open",
    title: "Discoloured water entering a stream",
    description: "Water appears discoloured where a channel meets the stream.",
    publicZone: "Mukuvisi area",
    approximateLat: -17.834,
    approximateLng: 31.113,
    confirmationCount: 1,
    createdAt: new Date(Date.now() - 5 * 60 * 60_000).toISOString(),
    sampleData: true,
  },
];

export function isPublicReport(value: unknown): value is PublicReport {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const report = value as Partial<PublicReport>;
  return (
    Object.keys(report).every((key) => PUBLIC_REPORT_FIELDS.has(key)) &&
    typeof report.id === "string" &&
    (report.category === "flooding_drains" ||
      report.category === "sewage" ||
      report.category === "polluted_stream") &&
    (report.severity === "critical" ||
      report.severity === "serious" ||
      report.severity === "moderate") &&
    typeof report.title === "string" &&
    typeof report.publicZone === "string" &&
    typeof report.approximateLat === "number" &&
    typeof report.approximateLng === "number" &&
    typeof report.confirmationCount === "number" &&
    typeof report.createdAt === "string" &&
    (report.sampleData === undefined || typeof report.sampleData === "boolean")
  );
}

function loadLocalReports(): PublicReport[] {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return sampleReports;

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isPublicReport)) {
    throw new Error("Saved local preview reports have an invalid format.");
  }
  return parsed;
}

function saveLocalReports(reports: PublicReport[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
}

function apiBaseUrl(): string | undefined {
  const url = import.meta.env.VITE_API_BASE_URL?.trim();
  return url || undefined;
}

export async function getPublicReports(): Promise<PublicReport[]> {
  const baseUrl = apiBaseUrl();
  if (!baseUrl) return loadLocalReports();

  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/reports`);
  if (!response.ok) {
    throw new Error(`Could not load reports (HTTP ${response.status}).`);
  }
  const result: unknown = await response.json();
  const reports = Array.isArray(result)
    ? result
    : result &&
        typeof result === "object" &&
        "reports" in result &&
        Array.isArray(result.reports)
      ? result.reports
      : null;
  if (!reports || !reports.every(isPublicReport)) {
    throw new Error("The reports API returned data in an unexpected format.");
  }
  return reports;
}

export interface CreatePublicReport {
  category: Category;
  description: string;
  photo: Blob;
  latitude: number;
  longitude: number;
}

export async function createPublicReport(
  input: CreatePublicReport,
): Promise<PublicReport> {
  const baseUrl = apiBaseUrl();
  if (baseUrl) {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/reports`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        category: input.category,
        description: input.description,
        exactLat: input.latitude,
        exactLng: input.longitude,
        photoContentType: input.photo.type,
        photoSizeBytes: input.photo.size,
      }),
    });
    if (!response.ok) {
      throw new Error(`Could not submit report (HTTP ${response.status}).`);
    }
    const result: unknown = await response.json();
    if (!result || typeof result !== "object") {
      throw new Error("The reports API returned an unexpected upload response.");
    }
    const body = result as Record<string, unknown>;
    const reportId =
      typeof body.reportId === "string"
        ? body.reportId
        : typeof body.id === "string"
          ? body.id
          : null;
    if (
      typeof body.uploadUrl !== "string" ||
      !reportId ||
      !body.uploadFields ||
      typeof body.uploadFields !== "object" ||
      Array.isArray(body.uploadFields) ||
      !Object.values(body.uploadFields).every(
        (value) => typeof value === "string",
      )
    ) {
      throw new Error(
        "The reports API must return a report ID and a presigned photo upload form.",
      );
    }

    const formData = new FormData();
    for (const [key, value] of Object.entries(body.uploadFields)) {
      formData.append(key, value);
    }
    formData.append("file", input.photo, "report.jpg");
    const upload = await fetch(body.uploadUrl, { method: "POST", body: formData });
    if (!upload.ok) {
      throw new Error(`Photo upload failed (HTTP ${upload.status}).`);
    }

    if ("report" in body && isPublicReport(body.report)) return body.report;
    const created = (await getPublicReports()).find((report) => report.id === reportId);
    if (!created) {
      throw new Error(
        "Photo uploaded, but the new report was not returned by the public reports API.",
      );
    }
    return created;
  }

  const roundedLat = Math.round(input.latitude * 1_000) / 1_000;
  const roundedLng = Math.round(input.longitude * 1_000) / 1_000;
  const report: PublicReport = {
    id: `LOCAL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    category: input.category,
    severity: "moderate",
    status: "open",
    title: `${CATEGORY_LABELS[input.category]} report`,
    description: input.description.trim(),
    publicZone: "Approximate Harare area",
    approximateLat: roundedLat,
    approximateLng: roundedLng,
    confirmationCount: 1,
    createdAt: new Date().toISOString(),
    sampleData: true,
  };
  const reports = loadLocalReports();
  saveLocalReports([report, ...reports]);
  return report;
}

export function relativeTime(createdAt: string): string {
  const ageInMinutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000),
  );
  if (ageInMinutes < 1) return "Just now";
  if (ageInMinutes < 60) return `${ageInMinutes}m ago`;
  const hours = Math.floor(ageInMinutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function isCommunityVerified(confirmationCount: number): boolean {
  return confirmationCount >= 2;
}

