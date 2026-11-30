import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  beginOrganisationSignIn,
  clearOrganisationSession,
  completeOrganisationSignIn,
  getOrganisationGroups,
  getOrganisationReports,
  getOrganisationSession,
  organisationLogoutUrl,
  updateOrganisationReport,
  type OrganisationReport,
  type OrganisationSession,
} from "./lib/organisation";
import {
  CATEGORY_LABELS,
  type Category,
  type ReportStatus,
  type Severity,
} from "./lib/reports";

const OrganisationMap = lazy(() => import("./components/OrganisationMap"));

type DashboardView = "queue" | "map";

const categoryOptions: Array<{ value: Category | "all"; label: string }> = [
  { value: "all", label: "All categories" },
  { value: "flooding_drains", label: CATEGORY_LABELS.flooding_drains },
  { value: "sewage", label: CATEGORY_LABELS.sewage },
  { value: "polluted_stream", label: CATEGORY_LABELS.polluted_stream },
];

const severityOptions: Array<{ value: Severity | "all"; label: string }> = [
  { value: "all", label: "All severity" },
  { value: "critical", label: "Critical" },
  { value: "serious", label: "Serious" },
  { value: "moderate", label: "Moderate" },
];

const statusOptions: Array<{ value: ReportStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "open", label: "Open" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
];

const nextStatus: Partial<Record<ReportStatus, ReportStatus>> = {
  open: "acknowledged",
  acknowledged: "in_progress",
  in_progress: "resolved",
};

function Dashboard() {
  const [session, setSession] = useState<OrganisationSession | null>(
    () => getOrganisationSession(),
  );
  const [callbackBusy, setCallbackBusy] = useState(
    () => window.location.pathname === "/org/callback",
  );
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<OrganisationReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [category, setCategory] = useState<Category | "all">("all");
  const [severity, setSeverity] = useState<Severity | "all">("all");
  const [status, setStatus] = useState<ReportStatus | "all">("all");
  const [view, setView] = useState<DashboardView>("queue");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");

  const accessToken = session?.accessToken ?? "";
  const groups = useMemo(
    () => (accessToken ? getOrganisationGroups(accessToken) : new Set<string>()),
    [accessToken],
  );
  const isAdmin = groups.has("admin");
  const selectedReport = reports.find((report) => report.id === selectedId);
  const selectMapReport = useCallback((report: OrganisationReport) => {
    setSelectedId(report.id);
    setTeamName(report.assignedTeam ?? "");
  }, []);

  const loadReports = useCallback(
    async (cursor?: string) => {
      if (!session) return;
      setBusy(true);
      setError("");
      try {
        const page = await getOrganisationReports(session.accessToken, {
          ...(category !== "all" ? { category } : {}),
          ...(severity !== "all" ? { severity } : {}),
          ...(status !== "all" ? { status } : {}),
          ...(cursor ? { cursor } : {}),
        });
        setReports((current) =>
          cursor ? [...current, ...page.reports] : page.reports,
        );
        setNextCursor(page.nextCursor);
      } catch (loadError) {
        if (!getOrganisationSession()) setSession(null);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load organisation reports.",
        );
      } finally {
        setBusy(false);
      }
    },
    [category, severity, session, status],
  );

  useEffect(() => {
    if (window.location.pathname !== "/org/callback") return;
    let active = true;
    void completeOrganisationSignIn(window.location.search)
      .then(() => {
        if (!active) return;
        window.history.replaceState(null, "", "/org");
        setSession(getOrganisationSession());
      })
      .catch((callbackError: unknown) => {
        if (!active) return;
        setError(
          callbackError instanceof Error
            ? callbackError.message
            : "Could not finish organisation sign-in.",
        );
      })
      .finally(() => {
        if (active) setCallbackBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (theme === "system") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  useEffect(() => {
    if (session) void loadReports();
  }, [session, loadReports]);

  const signIn = async () => {
    setError("");
    try {
      await beginOrganisationSignIn();
    } catch (signInError) {
      setError(
        signInError instanceof Error
          ? signInError.message
          : "Could not start organisation sign-in.",
      );
    }
  };

  const signOut = () => {
    clearOrganisationSession();
    setSession(null);
    try {
      window.location.assign(organisationLogoutUrl());
    } catch (logoutError) {
      setError(
        logoutError instanceof Error
          ? logoutError.message
          : "Could not sign out.",
      );
    }
  };

  const saveUpdate = async (
    report: OrganisationReport,
    update: { status?: ReportStatus; assignedTeam?: string | null },
    successText: string,
  ) => {
    if (!session) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await updateOrganisationReport(
        session.accessToken,
        report.id,
        update,
      );
      setReports((current) =>
        current
          .map((item) => (item.id === updated.id ? updated : item))
          .filter((item) => status === "all" || item.status === status),
      );
      setNotice(successText);
      if (update.assignedTeam !== undefined) setTeamName("");
    } catch (updateError) {
      if (!getOrganisationSession()) setSession(null);
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Could not update the report.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (callbackBusy) {
    return (
      <main className="org-auth-shell">
        <section className="org-auth-card">
          <p className="eyebrow">ORGANISATION ACCESS</p>
          <h1>Signing you in</h1>
          <p>Completing secure sign-in with the configured identity provider.</p>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="org-auth-shell">
        <section className="org-auth-card">
          <a className="brand" href="/">
            <span>Downstream</span>
          </a>
          <p className="eyebrow">HARARE ORGANISATION WORKSPACE</p>
          <h1>Sign in to triage reports</h1>
          <p>
            Organisation access is restricted to authorised users. Responders
            can view exact report locations and advance statuses. Administrators
            can also assign teams.
          </p>
          {error && <div className="inline-alert error" role="alert">{error}</div>}
          <button className="button primary" type="button" onClick={() => void signIn()}>
            Continue to sign in
          </button>
          <a className="org-back-link" href="/">Return to public reports</a>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell org-shell">
      <header className="topbar org-topbar">
        <a className="brand" href="/org">
          <span>Downstream</span>
          <span className="org-brand-label">Organisation workspace</span>
        </a>
        <div className="org-nav">
          <span className="view-tab active">Triage queue</span>
          <span className="org-nav-disabled" title="Available in a later phase">
            Summary export
          </span>
        </div>
        <div className="org-account">
          <span className="environment-badge">
            {isAdmin ? "Administrator" : groups.has("responder") ? "Responder" : "Organisation user"}
          </span>
          <label className="theme-control">
            <span className="sr-only">Colour theme</span>
            <select
              aria-label="Colour theme"
              value={theme}
              onChange={(event) =>
                setTheme(event.target.value as "light" | "dark" | "system")
              }
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button className="button secondary org-signout" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="main-content org-content">
        <section className="page-heading">
          <div>
            <p className="eyebrow">PRIVATE ORGANISATION DASHBOARD</p>
            <h1>Report triage</h1>
            <p className="heading-description">
              Exact locations are visible only to authenticated organisation users.
            </p>
          </div>
          <span className="environment-badge">Live API data</span>
        </section>

        <div className="org-access-note">
          Original photos and photo URLs are intentionally unavailable until
          server-side EXIF removal is implemented.
        </div>

        <section className="content-card" aria-label="Organisation report queue">
          <div className="org-filters">
            <div className="view-tabs" role="tablist" aria-label="Organisation report view">
              <button
                className={`view-tab${view === "queue" ? " active" : ""}`}
                role="tab"
                aria-selected={view === "queue"}
                onClick={() => setView("queue")}
              >
                Triage queue
              </button>
              <button
                className={`view-tab${view === "map" ? " active" : ""}`}
                role="tab"
                aria-selected={view === "map"}
                onClick={() => setView("map")}
              >
                Exact location map
              </button>
            </div>
            <label>
              <span className="filter-label">Category</span>
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as Category | "all");
                  setSelectedId(null);
                }}
              >
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="filter-label">Severity</span>
              <select
                value={severity}
                onChange={(event) => {
                  setSeverity(event.target.value as Severity | "all");
                  setSelectedId(null);
                }}
              >
                {severityOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="filter-label">Status</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as ReportStatus | "all");
                  setSelectedId(null);
                }}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <div className="inline-alert error org-alert" role="alert">
              {error}
              <button className="text-button" onClick={() => void loadReports()}>
                Try again
              </button>
            </div>
          )}
          {notice && (
            <div className="inline-alert success org-alert" role="status">
              {notice}
              <button className="text-button" onClick={() => setNotice("")}>Dismiss</button>
            </div>
          )}
          {busy && <p className="empty-state org-loading">Loading or saving report data…</p>}
          {!busy && reports.length === 0 && !error && (
            <p className="empty-state">No reports match these filters.</p>
          )}
          {view === "queue" && reports.length > 0 && (
            <div className="org-table-wrap">
              <table className="org-table">
                <thead>
                  <tr>
                    <th>Report</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Zone</th>
                    <th>Exact coordinates</th>
                    <th>Assigned team</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <tr
                      key={report.id}
                      className={selectedId === report.id ? "selected" : ""}
                      onClick={() => {
                        setSelectedId(report.id);
                        setTeamName(report.assignedTeam ?? "");
                      }}
                    >
                      <td>
                        <button className="org-report-link" type="button">
                          {report.title}
                        </button>
                        <span className="org-report-category">
                          {CATEGORY_LABELS[report.category]}
                        </span>
                      </td>
                      <td><span className={`severity-pill ${report.severity}`}>{report.severity}</span></td>
                      <td><span className="status-pill">{report.status.replace("_", " ")}</span></td>
                      <td>{report.publicZone}</td>
                      <td className="mono org-coordinates">
                        {report.exactLat.toFixed(5)}, {report.exactLng.toFixed(5)}
                      </td>
                      <td>{report.assignedTeam ?? "Unassigned"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {view === "map" && (
            <div className="org-map-view">
              <Suspense fallback={<p className="empty-state">Loading exact-location map…</p>}>
                <OrganisationMap
                  reports={reports}
                  selectedReport={selectedId}
                  onSelect={selectMapReport}
                />
              </Suspense>
              <p className="map-caption">
                Exact incident coordinates are visible only in this authenticated workspace.
                Map tiles provided by OpenStreetMap.
              </p>
            </div>
          )}
          {nextCursor && (
            <div className="org-pagination">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => void loadReports(nextCursor)}
              >
                Load more reports
              </button>
            </div>
          )}
        </section>

        {selectedReport && (
          <section className="content-card org-detail">
            <div className="org-detail-heading">
              <div>
                <p className="eyebrow">REPORT DETAILS</p>
                <h2>{selectedReport.title}</h2>
              </div>
              <button
                className="icon-button"
                aria-label="Close report details"
                onClick={() => setSelectedId(null)}
              >
                ×
              </button>
            </div>
            <p>{selectedReport.description || "No description provided."}</p>
            <div className="org-detail-grid">
              <span>Report ID <strong className="mono">{selectedReport.id}</strong></span>
              <span>Zone <strong>{selectedReport.publicZone}</strong></span>
              <span>Exact latitude <strong className="mono">{selectedReport.exactLat.toFixed(6)}</strong></span>
              <span>Exact longitude <strong className="mono">{selectedReport.exactLng.toFixed(6)}</strong></span>
              <span>Confirmations <strong>{selectedReport.confirmationCount}</strong></span>
              <span>Assigned team <strong>{selectedReport.assignedTeam ?? "Unassigned"}</strong></span>
            </div>
            {isAdmin && selectedReport.status !== "resolved" && (
              <form
                className="org-assignment"
                onSubmit={(event) => {
                  event.preventDefault();
                  const trimmedTeam = teamName.trim();
                  if (trimmedTeam) {
                    void saveUpdate(
                      selectedReport,
                      { assignedTeam: trimmedTeam },
                      "Team assignment saved.",
                    );
                  }
                }}
              >
                <label className="form-field">
                  <span>Assign team</span>
                  <input
                    value={teamName}
                    maxLength={100}
                    onChange={(event) => setTeamName(event.target.value)}
                    placeholder="Team name"
                  />
                </label>
                <button className="button secondary" type="submit" disabled={busy || !teamName.trim()}>
                  Save assignment
                </button>
              </form>
            )}
            {nextStatus[selectedReport.status] && (
              <button
                className="button primary org-status-action"
                disabled={
                  busy ||
                  (nextStatus[selectedReport.status] === "in_progress" &&
                    !selectedReport.assignedTeam)
                }
                onClick={() => {
                  const statusToSet = nextStatus[selectedReport.status];
                  if (statusToSet) {
                    void saveUpdate(
                      selectedReport,
                      { status: statusToSet },
                      `Report status changed to ${statusToSet.replace("_", " ")}.`,
                    );
                  }
                }}
              >
                {selectedReport.status === "open"
                  ? "Acknowledge report"
                  : selectedReport.status === "acknowledged"
                    ? "Dispatch report"
                    : "Mark resolved"}
              </button>
            )}
            {selectedReport.status === "acknowledged" &&
              !selectedReport.assignedTeam && (
                <p className="field-hint">
                  An administrator must assign a team before this report can be dispatched.
                </p>
              )}
          </section>
        )}

        <footer className="page-footer">
          <span>Downstream · Harare organisation workspace</span>
          <span>Exact location access is authenticated</span>
        </footer>
      </main>
    </div>
  );
}

export default function OrganisationApp() {
  return <Dashboard />;
}
