import type { Category, ReportStatus, Severity } from "./reports";

export interface OrganisationReport {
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

export interface OrganisationSession {
  accessToken: string;
  expiresAt: number;
}

interface AuthConfiguration {
  domain: URL;
  clientId: string;
  callbackUri: string;
  apiBaseUrl: string;
}

const SESSION_KEY = "downstream.org.session.v1";
const TRANSACTION_KEY = "downstream.org.auth-transaction.v1";
const reportFields = new Set([
  "id",
  "category",
  "severity",
  "status",
  "title",
  "description",
  "publicZone",
  "exactLat",
  "exactLng",
  "confirmationCount",
  "assignedTeam",
  "createdAt",
  "updatedAt",
]);

function configuration(): AuthConfiguration {
  const domainValue = import.meta.env.VITE_COGNITO_DOMAIN?.trim();
  const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID?.trim();
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!domainValue || !clientId || !apiBaseUrl) {
    throw new Error(
      "Organisation sign-in requires VITE_COGNITO_DOMAIN, VITE_COGNITO_CLIENT_ID, and VITE_API_BASE_URL.",
    );
  }
  const domain = new URL(domainValue);
  if (domain.protocol !== "https:") {
    throw new Error("The organisation sign-in domain must use HTTPS.");
  }
  return {
    domain,
    clientId,
    callbackUri: `${window.location.origin}/org/callback`,
    apiBaseUrl: apiBaseUrl.replace(/\/$/, ""),
  };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function parseSession(value: unknown): OrganisationSession | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("accessToken" in value) ||
    typeof value.accessToken !== "string" ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "number" ||
    value.expiresAt <= Date.now()
  ) {
    return null;
  }
  return { accessToken: value.accessToken, expiresAt: value.expiresAt };
}

export function getOrganisationSession(): OrganisationSession | null {
  const stored = sessionStorage.getItem(SESSION_KEY);
  if (!stored) return null;
  try {
    const session = parseSession(JSON.parse(stored) as unknown);
    if (session) return session;
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
  sessionStorage.removeItem(SESSION_KEY);
  return null;
}

export function clearOrganisationSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

export async function beginOrganisationSignIn(): Promise<void> {
  const config = configuration();
  const state = randomToken();
  const verifier = randomToken();
  const challenge = base64Url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  sessionStorage.setItem(
    TRANSACTION_KEY,
    JSON.stringify({ state, verifier, createdAt: Date.now() }),
  );
  const authorizeUrl = new URL("/oauth2/authorize", config.domain);
  authorizeUrl.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    scope: "openid email profile",
    redirect_uri: config.callbackUri,
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
  }).toString();
  window.location.assign(authorizeUrl);
}

export async function completeOrganisationSignIn(
  search: string,
): Promise<void> {
  const config = configuration();
  const params = new URLSearchParams(search);
  const code = params.get("code");
  const returnedState = params.get("state");
  if (params.has("error")) {
    throw new Error(
      params.get("error_description") || "Organisation sign-in was not completed.",
    );
  }
  const transactionValue = sessionStorage.getItem(TRANSACTION_KEY);
  sessionStorage.removeItem(TRANSACTION_KEY);
  if (!transactionValue || !code || !returnedState) {
    throw new Error("The organisation sign-in response is incomplete.");
  }

  let transaction: unknown;
  try {
    transaction = JSON.parse(transactionValue) as unknown;
  } catch {
    throw new Error("The organisation sign-in session is invalid.");
  }
  if (
    !transaction ||
    typeof transaction !== "object" ||
    !("state" in transaction) ||
    transaction.state !== returnedState ||
    !("verifier" in transaction) ||
    typeof transaction.verifier !== "string" ||
    !("createdAt" in transaction) ||
    typeof transaction.createdAt !== "number" ||
    Date.now() - transaction.createdAt > 10 * 60_000
  ) {
    throw new Error("The organisation sign-in session expired or did not match.");
  }

  const tokenUrl = new URL("/oauth2/token", config.domain);
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      code,
      redirect_uri: config.callbackUri,
      code_verifier: transaction.verifier,
    }),
  });
  if (!response.ok) {
    throw new Error(`Could not complete organisation sign-in (HTTP ${response.status}).`);
  }
  const tokenResponse: unknown = await response.json();
  if (
    !tokenResponse ||
    typeof tokenResponse !== "object" ||
    !("access_token" in tokenResponse) ||
    typeof tokenResponse.access_token !== "string" ||
    !("expires_in" in tokenResponse) ||
    typeof tokenResponse.expires_in !== "number"
  ) {
    throw new Error("The sign-in service returned an invalid token response.");
  }
  const session: OrganisationSession = {
    accessToken: tokenResponse.access_token,
    expiresAt: Date.now() + tokenResponse.expires_in * 1000,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function getOrganisationGroups(accessToken: string): Set<string> {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return new Set();
    const encodedPayload = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(
      atob(encodedPayload.padEnd(Math.ceil(encodedPayload.length / 4) * 4, "=")),
    );
    if (
      !claims ||
      typeof claims !== "object" ||
      !("cognito:groups" in claims) ||
      !Array.isArray(claims["cognito:groups"])
    ) {
      return new Set();
    }
    return new Set(
      claims["cognito:groups"].filter(
        (group): group is string => typeof group === "string",
      ),
    );
  } catch {
    return new Set();
  }
}

export function organisationLogoutUrl(): string {
  const config = configuration();
  const logoutUrl = new URL("/logout", config.domain);
  logoutUrl.search = new URLSearchParams({
    client_id: config.clientId,
    logout_uri: `${window.location.origin}/org`,
  }).toString();
  return logoutUrl.toString();
}

function isOrganisationReport(value: unknown): value is OrganisationReport {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const report = value as Partial<OrganisationReport>;
  return (
    Object.keys(report).every((key) => reportFields.has(key)) &&
    typeof report.id === "string" &&
    (report.category === "flooding_drains" ||
      report.category === "sewage" ||
      report.category === "polluted_stream") &&
    (report.severity === "critical" ||
      report.severity === "serious" ||
      report.severity === "moderate") &&
    (report.status === "open" ||
      report.status === "acknowledged" ||
      report.status === "in_progress" ||
      report.status === "resolved") &&
    typeof report.title === "string" &&
    typeof report.description === "string" &&
    typeof report.publicZone === "string" &&
    typeof report.exactLat === "number" &&
    typeof report.exactLng === "number" &&
    typeof report.confirmationCount === "number" &&
    (report.assignedTeam === undefined ||
      typeof report.assignedTeam === "string") &&
    typeof report.createdAt === "string" &&
    typeof report.updatedAt === "string"
  );
}

async function organisationRequest(
  path: string,
  accessToken: string,
  init?: RequestInit,
): Promise<unknown> {
  const { apiBaseUrl } = configuration();
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (response.status === 401) {
    clearOrganisationSession();
  }
  if (!response.ok) {
    throw new Error(`Organisation request failed (HTTP ${response.status}).`);
  }
  return response.json() as Promise<unknown>;
}

export async function getOrganisationReports(
  accessToken: string,
  filters: {
    category?: Category;
    severity?: Severity;
    status?: ReportStatus;
    cursor?: string;
  } = {},
): Promise<{ reports: OrganisationReport[]; nextCursor?: string }> {
  const params = new URLSearchParams({ limit: "50" });
  if (filters.category) params.set("category", filters.category);
  if (filters.severity) params.set("severity", filters.severity);
  if (filters.status) params.set("status", filters.status);
  if (filters.cursor) params.set("cursor", filters.cursor);
  const result = await organisationRequest(
    `/org/reports?${params.toString()}`,
    accessToken,
  );
  if (
    !result ||
    typeof result !== "object" ||
    !("reports" in result) ||
    !Array.isArray(result.reports) ||
    !result.reports.every(isOrganisationReport) ||
    ("nextCursor" in result && typeof result.nextCursor !== "string")
  ) {
    throw new Error("The organisation API returned invalid report data.");
  }
  const pageCursor =
    "nextCursor" in result && typeof result.nextCursor === "string"
      ? result.nextCursor
      : undefined;
  return {
    reports: result.reports,
    ...(pageCursor ? { nextCursor: pageCursor } : {}),
  };
}

export async function updateOrganisationReport(
  accessToken: string,
  reportId: string,
  update: { status?: ReportStatus; assignedTeam?: string | null },
): Promise<OrganisationReport> {
  const result = await organisationRequest(
    `/org/reports/${encodeURIComponent(reportId)}`,
    accessToken,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
    },
  );
  if (
    !result ||
    typeof result !== "object" ||
    !("report" in result) ||
    !isOrganisationReport(result.report)
  ) {
    throw new Error("The organisation API returned an invalid updated report.");
  }
  return result.report;
}
