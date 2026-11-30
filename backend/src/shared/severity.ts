import type { Category, Severity } from "./model";

const severityRank: Record<Severity, number> = {
  moderate: 0,
  serious: 1,
  critical: 2,
};
const severityByRank: Severity[] = ["moderate", "serious", "critical"];
const baseSeverity: Record<Category, Severity> = {
  flooding_drains: "serious",
  sewage: "serious",
  polluted_stream: "moderate",
};

export function severityForIncident(
  category: Category,
  confirmationCount: number,
  hasNearbyRepeat: boolean,
): Severity {
  const escalation =
    (confirmationCount >= 3 ? 1 : 0) + (hasNearbyRepeat ? 1 : 0);
  return severityByRank[
    Math.min(2, severityRank[baseSeverity[category]] + escalation)
  ]!;
}
