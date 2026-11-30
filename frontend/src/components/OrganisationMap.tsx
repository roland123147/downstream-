import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import mapLibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import type { OrganisationReport } from "../lib/organisation";

interface OrganisationMapProps {
  reports: OrganisationReport[];
  selectedReport: string | null;
  onSelect: (report: OrganisationReport) => void;
}

function OrganisationMap({
  reports,
  selectedReport,
  onSelect,
}: OrganisationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl(mapLibreWorkerUrl);
    const map = new maplibregl.Map({
      container: containerRef.current,
      center: [31.05, -17.83],
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
      style: {
        version: 8,
        sources: {
          openstreetmap: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [
          {
            id: "openstreetmap",
            type: "raster",
            source: "openstreetmap",
          },
        ],
      },
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = reports.map((report) => {
      const markerElement = document.createElement("button");
      markerElement.type = "button";
      markerElement.className = `map-marker ${report.severity}`;
      markerElement.setAttribute(
        "aria-label",
        `${report.severity} report in ${report.publicZone}`,
      );
      markerElement.title = `${report.title} · ${report.publicZone}`;
      markerElement.addEventListener("click", () => onSelect(report));

      return new maplibregl.Marker({ element: markerElement, anchor: "center" })
        .setLngLat([report.exactLng, report.exactLat])
        .addTo(map);
    });

    if (reports.length === 1) {
      map.flyTo({
        center: [reports[0].exactLng, reports[0].exactLat],
        zoom: 14,
        duration: 400,
      });
    } else if (reports.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      reports.forEach((report) => bounds.extend([report.exactLng, report.exactLat]));
      map.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 400 });
    }
  }, [onSelect, reports]);

  useEffect(() => {
    const report = reports.find((item) => item.id === selectedReport);
    if (!report || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [report.exactLng, report.exactLat],
      zoom: 15,
      duration: 450,
    });
  }, [reports, selectedReport]);

  return (
    <div
      className="map-canvas org-map-canvas"
      ref={containerRef}
      aria-label="Authenticated exact-location report map"
    />
  );
}

export default OrganisationMap;
