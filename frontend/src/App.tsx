import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  CATEGORY_LABELS,
  confirmPublicReport,
  createPublicReport,
  getNearbyPublicReports,
  getPendingReportCount,
  getPublicReports,
  isCommunityVerified,
  isRetryableReportError,
  queuePublicReport,
  relativeTime,
  syncQueuedReports,
  type Category,
  type NearbyPublicReport,
  type PublicReport,
  type Severity,
} from "./lib/reports";
import { compressPhoto } from "./lib/image";
import OrganisationApp from "./OrganisationApp";

const ZoneMap = lazy(() => import("./components/ZoneMap"));

type View = "feed" | "map";
type SeverityFilter = "all" | Severity;

const categories: Array<{ value: Category | "all"; label: string }> = [
  { value: "all", label: "All categories" },
  { value: "flooding_drains", label: "Flooding & Drains" },
  { value: "sewage", label: "Sewage" },
  { value: "polluted_stream", label: "Polluted Stream" },
];

const severityFilters: Array<{ value: SeverityFilter; label: string }> = [
  { value: "all", label: "All severity" },
  { value: "critical", label: "Critical" },
  { value: "serious", label: "Serious" },
  { value: "moderate", label: "Moderate" },
];

function LogoMark() {
  return (
    <svg
      aria-hidden="true"
      className="logo-mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M3 5c6 0 6 7 9 7M21 5c-6 0-6 7-9 7M12 12v8" />
    </svg>
  );
}

function formatStatus(status: PublicReport["status"]): string {
  return status.replace("_", " ");
}

function ReportCard({
  report,
  onSelect,
  onConfirm,
  isConfirming,
  isConfirmed,
}: {
  report: PublicReport;
  onSelect?: (report: PublicReport) => void;
  onConfirm?: (report: PublicReport) => void;
  isConfirming?: boolean;
  isConfirmed?: boolean;
}) {
  return (
    <article
      className={`report-card${onSelect ? " report-card-clickable" : ""}`}
      onClick={onSelect ? () => onSelect(report) : undefined}
    >
      <div className="report-card-top">
        <span className={`severity-pill ${report.severity}`}>
          {report.severity}
        </span>
        {report.sampleData && <span className="status-pill">Sample data</span>}
        <span className="status-pill">{formatStatus(report.status)}</span>
        <span className="report-time mono">{relativeTime(report.createdAt)}</span>
      </div>
      <h2>{report.title}</h2>
      <p className="report-description">{report.description}</p>
      <div className="report-meta">
        <span>{report.publicZone}</span>
        <span className="location-privacy">Approximate area</span>
      </div>
      <div className="report-card-bottom">
        <span className="confirmation">
          {report.confirmationCount}{" "}
          {report.confirmationCount === 1 ? "confirmation" : "confirmations"}
        </span>
        {isCommunityVerified(report.confirmationCount) && (
          <span className="verified-badge">Community Verified</span>
        )}
        {onConfirm && (
          <button
            className="text-button confirm-button"
            type="button"
            disabled={isConfirming || isConfirmed}
            onClick={(event) => {
              event.stopPropagation();
              onConfirm(report);
            }}
          >
            {isConfirming ? "Confirming…" : isConfirmed ? "Confirmed" : "Confirm report"}
          </button>
        )}
        {onSelect && <span className="map-select">View on map</span>}
      </div>
    </article>
  );
}

function CitizenApp() {
  const [reports, setReports] = useState<PublicReport[]>([]);
  const [view, setView] = useState<View>("feed");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [category, setCategory] = useState<Category>("flooding_drains");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoName, setPhotoName] = useState("");
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [locationMessage, setLocationMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");
  const [nearbyReports, setNearbyReports] = useState<NearbyPublicReport[]>([]);
  const [pendingReportCount, setPendingReportCount] = useState(0);
  const [confirmingReports, setConfirmingReports] = useState<Set<string>>(
    () => new Set(),
  );
  const [confirmedReports, setConfirmedReports] = useState<Set<string>>(
    () => new Set(),
  );
  const syncingReports = useRef(false);

  const apiConfigured = Boolean(import.meta.env.VITE_API_BASE_URL?.trim());

  async function refreshReports() {
    setError("");
    try {
      setReports(await getPublicReports());
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Could not load reports.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refreshReports();
    void getPendingReportCount().then(setPendingReportCount).catch((queueError) => {
      setError(
        queueError instanceof Error
          ? queueError.message
          : "Could not read the offline report queue.",
      );
    });
  }, []);

  const syncPendingReports = async () => {
    if (!apiConfigured || syncingReports.current || !navigator.onLine) return;
    syncingReports.current = true;
    try {
      const result = await syncQueuedReports();
      setPendingReportCount(result.pendingCount);
      if (result.reports.length > 0) {
        setReports((current) => [
          ...result.reports.filter(
            (synced) => !current.some((report) => report.id === synced.id),
          ),
          ...current,
        ]);
        setSuccess(
          `${result.reports.length} queued ${result.reports.length === 1 ? "report was" : "reports were"} uploaded.`,
        );
      }
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : "Could not upload a queued report.",
      );
      void getPendingReportCount().then(setPendingReportCount);
    } finally {
      syncingReports.current = false;
    }
  };

  useEffect(() => {
    if (apiConfigured) void syncPendingReports();
    const handleOnline = () => void syncPendingReports();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [apiConfigured]);

  useEffect(() => {
    if (theme === "system") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  const visibleReports = reports.filter(
    (report) =>
      (categoryFilter === "all" || report.category === categoryFilter) &&
      (severityFilter === "all" || report.severity === severityFilter),
  );

  const selectReport = (report: PublicReport) => {
    setSelectedReport(report.id);
    setView("map");
  };

  const requestLocation = () => {
    setLocationMessage("");
    if (!navigator.geolocation) {
      setLocationMessage("Location is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const currentLocation = {
          latitude: coords.latitude,
          longitude: coords.longitude,
        };
        setLocation(currentLocation);
        setLocationMessage(
          apiConfigured
            ? "Exact GPS is sent to the API for private storage; public locations are approximate."
            : "Exact GPS is not kept in this local preview.",
        );
        setNearbyReports([]);
        if (apiConfigured) {
          void getNearbyPublicReports(
            currentLocation.latitude,
            currentLocation.longitude,
          )
            .then(setNearbyReports)
            .catch((lookupError) => {
              setLocationMessage(
                lookupError instanceof Error
                  ? lookupError.message
                  : "Nearby reports could not be checked.",
              );
            });
        }
      },
      () => {
        setLocationMessage(
          "Location could not be accessed. Allow location permission and try again.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const handlePhotoChange = async (file?: File) => {
    setError("");
    setPhoto(null);
    setPhotoName("");
    if (!file) return;
    try {
      const compressed = await compressPhoto(file);
      setPhoto(compressed);
      setPhotoName(file.name);
    } catch (photoError) {
      setError(
        photoError instanceof Error ? photoError.message : "Could not prepare photo.",
      );
    }
  };

  const submitReport = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!photo || !location) {
      setError("Add a photo and capture your location before submitting.");
      return;
    }
    setIsSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const input = {
        category,
        description,
        photo,
        latitude: location.latitude,
        longitude: location.longitude,
      };
      const clientRequestId = crypto.randomUUID();
      let created: PublicReport | null = null;
      if (apiConfigured && !navigator.onLine) {
        const count = await queuePublicReport(input, clientRequestId);
        setPendingReportCount(count);
        setSuccess(
          "Report saved on this device. It will upload when a connection is available.",
        );
      } else {
        try {
          created = await createPublicReport(input, clientRequestId);
        } catch (submitError) {
          if (!apiConfigured || !isRetryableReportError(submitError)) throw submitError;
          const count = await queuePublicReport(input, clientRequestId);
          setPendingReportCount(count);
          setSuccess(
            "Report saved on this device. It will upload when a connection is available.",
          );
        }
      }
      if (created) {
        setReports((current) => [created!, ...current.filter((report) => report.id !== created!.id)]);
        setSuccess(`Report ${created.id} added.`);
      }
      setDialogOpen(false);
      setView("feed");
      setCategoryFilter("all");
      setSeverityFilter("all");
      setDescription("");
      setPhoto(null);
      setPhotoName("");
      setLocation(null);
      setLocationMessage("");
      setNearbyReports([]);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not submit report.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmReport = async (report: PublicReport) => {
    setError("");
    setConfirmingReports((current) => new Set(current).add(report.id));
    try {
      const result = await confirmPublicReport(report.id);
      setReports((current) =>
        current.map((item) =>
          item.id === report.id
            ? {
                ...item,
                confirmationCount: result.confirmationCount,
                ...(result.severity ? { severity: result.severity } : {}),
              }
            : item,
        ),
      );
      setConfirmedReports((current) => new Set(current).add(report.id));
      setSuccess(
        result.alreadyConfirmed
          ? "This device has already confirmed that report."
          : "Your confirmation was recorded.",
      );
    } catch (confirmError) {
      setError(
        confirmError instanceof Error
          ? confirmError.message
          : "Could not confirm report.",
      );
    } finally {
      setConfirmingReports((current) => {
        const next = new Set(current);
        next.delete(report.id);
        return next;
      });
    }
  };

  const closeDialog = () => {
    if (isSubmitting) return;
    setDialogOpen(false);
    setError("");
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Downstream home">
          <LogoMark />
          <span>Downstream</span>
        </a>
        <div className="topbar-center">
          <span className={`environment-badge ${apiConfigured ? "connected" : ""}`}>
            {apiConfigured ? "API configured" : "Local sample data"}
          </span>
        </div>
        <label className="theme-control">
          <span className="sr-only">Colour theme</span>
          <select
            aria-label="Colour theme"
            value={theme}
            onChange={(event) =>
              setTheme(event.target.value as "light" | "dark" | "system")
            }
          >
            <option value="system">System theme</option>
            <option value="light">Light theme</option>
            <option value="dark">Dark theme</option>
          </select>
        </label>
      </header>

      <main className="main-content">
        <section className="page-heading">
          <div>
            <p className="eyebrow">HARARE, ZIMBABWE</p>
            <h1>Water reports</h1>
            <p className="heading-description">
              Share a water problem or see what has been reported nearby.
            </p>
          </div>
          <button className="button primary report-action" onClick={() => setDialogOpen(true)}>
            <span aria-hidden="true">+</span>
            Report a problem
          </button>
        </section>

        <section className="content-card" aria-label="Public water reports">
          <div className="content-toolbar">
            <div className="view-tabs" role="tablist" aria-label="Report view">
              <button
                className={`view-tab${view === "feed" ? " active" : ""}`}
                role="tab"
                aria-selected={view === "feed"}
                onClick={() => setView("feed")}
              >
                Live feed
              </button>
              <button
                className={`view-tab${view === "map" ? " active" : ""}`}
                role="tab"
                aria-selected={view === "map"}
                onClick={() => setView("map")}
              >
                Zone map
              </button>
            </div>
            <span className="sample-note">
              {apiConfigured
                ? "API data — sample records are individually labelled"
                : "Sample data — stored only in this browser"}
            </span>
            {pendingReportCount > 0 && (
              <span className="pending-note" role="status">
                {pendingReportCount} report{pendingReportCount === 1 ? "" : "s"} waiting to upload
              </span>
            )}
          </div>

          <div className="filters" aria-label="Report filters">
            <label>
              <span className="filter-label">Category</span>
              <select
                value={categoryFilter}
                onChange={(event) =>
                  setCategoryFilter(event.target.value as Category | "all")
                }
              >
                {categories.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="filter-label">Severity</span>
              <select
                value={severityFilter}
                onChange={(event) =>
                  setSeverityFilter(event.target.value as SeverityFilter)
                }
              >
                {severityFilters.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <span className="results-count mono">
              {visibleReports.length} {visibleReports.length === 1 ? "report" : "reports"}
            </span>
          </div>

          {error && !dialogOpen && (
            <div className="inline-alert error" role="alert">
              {error}
              {!isLoading && (
                <button className="text-button" onClick={() => void refreshReports()}>
                  Try again
                </button>
              )}
            </div>
          )}
          {success && (
            <div className="inline-alert success" role="status">
              {success}
              <button className="text-button" onClick={() => setSuccess("")}>
                Dismiss
              </button>
            </div>
          )}

          {view === "feed" ? (
            <div className="report-list">
              {isLoading ? (
                <p className="empty-state">Loading reports…</p>
              ) : visibleReports.length ? (
                visibleReports.map((report) => (
                  <ReportCard
                    key={report.id}
                    report={report}
                    onSelect={selectReport}
                    onConfirm={confirmReport}
                    isConfirming={confirmingReports.has(report.id)}
                    isConfirmed={confirmedReports.has(report.id)}
                  />
                ))
              ) : (
                <p className="empty-state">No reports match these filters.</p>
              )}
            </div>
          ) : (
            <div className="map-view">
              <Suspense fallback={<p className="empty-state">Loading map…</p>}>
                <ZoneMap
                  reports={visibleReports}
                  selectedReport={selectedReport}
                  onSelect={(report) => setSelectedReport(report.id)}
                />
              </Suspense>
              <p className="map-caption">
                Markers show approximate areas only, not exact report locations.
                Map tiles provided by OpenStreetMap.
              </p>
              {selectedReport && (
                <div className="selected-report">
                  {(() => {
                    const selected = reports.find((report) => report.id === selectedReport);
                    return selected ? (
                      <ReportCard
                        report={selected}
                        onConfirm={confirmReport}
                        isConfirming={confirmingReports.has(selected.id)}
                        isConfirmed={confirmedReports.has(selected.id)}
                      />
                    ) : null;
                  })()}
                </div>
              )}
            </div>
          )}
        </section>
        <footer className="page-footer">
          <span>Downstream · Harare MVP preview</span>
          <span>Public locations are approximate</span>
        </footer>
      </main>

      {dialogOpen && (
        <div className="dialog-backdrop" onMouseDown={closeDialog}>
          <section
            className="report-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="dialog-heading">
              <div>
                <p className="eyebrow">NEW REPORT</p>
                <h2 id="dialog-title">Report a water problem</h2>
              </div>
              <button className="icon-button" aria-label="Close" onClick={closeDialog}>
                ×
              </button>
            </div>
            <p className="dialog-intro">
              {apiConfigured
                ? "Your report is sent to the Downstream API and its photo is uploaded to private storage."
                : "This local preview keeps report details in your browser and does not upload the photo."}{" "}
              The photo is compressed on this device before submission.
            </p>
            <form onSubmit={submitReport}>
              <label className="form-field">
                <span>Category</span>
                <select
                  required
                  value={category}
                  onChange={(event) => setCategory(event.target.value as Category)}
                >
                  {categories.slice(1).map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(event) => void handlePhotoChange(event.target.files?.[0])}
                  required
                />
                <span className="field-hint">
                  Compressed to about 150 KB; re-encoding removes embedded photo metadata.
                </span>
                {photo && (
                  <span className="file-ready">
                    {photoName} · {(photo.size / 1024).toFixed(0)} KB prepared
                  </span>
                )}
              </label>
              <label className="form-field">
                <span>Description <span className="optional">(optional)</span></span>
                <textarea
                  value={description}
                  maxLength={500}
                  rows={3}
                  placeholder="What did you observe?"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <div className="form-field">
                <span>Location</span>
                <button
                  className={`button location-button${location ? " location-ready" : ""}`}
                  type="button"
                  onClick={requestLocation}
                >
                  {location ? "Location captured" : "Use my current location"}
                </button>
                <span className="field-hint">
                  {apiConfigured
                    ? "Public feed and map show an approximate area. Exact GPS is used for nearby checks and stored privately by the API."
                    : "Public feed and map show an approximate area. Exact GPS is not retained in this local preview."}
                </span>
                {locationMessage && (
                  <span className="field-hint" role="status">
                    {locationMessage}
                  </span>
                )}
                {nearbyReports.length > 0 && (
                  <div className="nearby-matches" role="status">
                    <strong>
                      {nearbyReports.length} report{nearbyReports.length === 1 ? "" : "s"} within 50m
                    </strong>
                    <span>Nearby reports are suggestions only; you can still submit a separate report.</span>
                    {nearbyReports.map((nearby) => (
                      <span key={nearby.id}>
                        {CATEGORY_LABELS[nearby.category]} · {nearby.distanceMeters}m · {nearby.publicZone}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {error && (
                <div className="inline-alert error" role="alert">
                  {error}
                </div>
              )}
              <div className="dialog-actions">
                <button
                  className="button secondary"
                  type="button"
                  onClick={closeDialog}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  className="button primary"
                  type="submit"
                  disabled={isSubmitting || !photo || !location}
                >
                  {isSubmitting ? "Submitting…" : "Submit report"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return window.location.pathname.startsWith("/org") ? (
    <OrganisationApp />
  ) : (
    <CitizenApp />
  );
}
