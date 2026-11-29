import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import mapLibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { CATEGORY_LABELS, type PublicReport } from "../lib/reports";

interface ZoneMapProps {
  reports: PublicReport[];
  selectedReport: string | null;
  onSelect: (report: PublicReport) => void;
}

function ZoneMap({ reports, selectedReport, onSelect }: ZoneMapProps) {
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
      maxZoom: 17,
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
        `${report.severity} ${CATEGORY_LABELS[report.category]} report in ${report.publicZone}`,
      );
      markerElement.title = `${report.severity} report in ${report.publicZone}`;
      markerElement.addEventListener("click", () => onSelect(report));

      return new maplibregl.Marker({
        element: markerElement,
        anchor: "center",
      })
        .setLngLat([report.approximateLng, report.approximateLat])
        .addTo(map);
    });
  }, [reports, onSelect]);

  useEffect(() => {
    if (!selectedReport || !mapRef.current) return;
    const selected = reports.find((report) => report.id === selectedReport);
    if (selected) {
      mapRef.current.flyTo({
        center: [selected.approximateLng, selected.approximateLat],
        zoom: 13,
        duration: 500,
      });
    }
  }, [reports, selectedReport]);

  return <div className="map-canvas" ref={containerRef} aria-label="Harare zone map" />;
}

export default ZoneMap;
