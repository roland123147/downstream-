import type { HttpEvent } from "../shared/model";

export type OrganisationRole = "admin" | "responder";

export function organisationRoles(event: HttpEvent): Set<OrganisationRole> {
  const rawGroups =
    event.requestContext?.authorizer?.jwt?.claims?.["cognito:groups"];
  let groups: unknown = rawGroups;
  if (typeof rawGroups === "string") {
    try {
      groups = JSON.parse(rawGroups);
    } catch {
      groups = [rawGroups];
    }
  }
  if (!Array.isArray(groups)) return new Set();
  return new Set(
    groups.filter(
      (group): group is OrganisationRole =>
        group === "admin" || group === "responder",
    ),
  );
}

export function hasOrganisationAccess(event: HttpEvent): boolean {
  return organisationRoles(event).size > 0;
}
