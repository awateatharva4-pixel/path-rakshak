import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ChevronDown, ChevronUp, Layers, Navigation, Wrench, X } from "lucide-react";
import { splitBaseGeoJson } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { BaseMapResponse, GeoJsonCorridorProps, GeoJsonFeatureCollection } from "../../types/api";
import { cityShortLabel } from "../../utils/plainLabels";
import { EdgeClickPopover } from "./EdgeClickPopover";
import { SvgFallbackMap } from "./SvgFallbackMap";
import { TravelModeTracker, type TravelModeId } from "./TravelModeTracker";

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const PILOT_CONTEXT_FC: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "pilot-park-nw",
      properties: { kind: "park" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [74.221, 16.709],
            [74.231, 16.709],
            [74.233, 16.715],
            [74.222, 16.715],
            [74.221, 16.709],
          ],
        ],
      },
    },
    {
      type: "Feature",
      id: "pilot-park-se",
      properties: { kind: "park" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [74.247, 16.690],
            [74.258, 16.690],
            [74.259, 16.697],
            [74.249, 16.697],
            [74.247, 16.690],
          ],
        ],
      },
    },
    {
      type: "Feature",
      id: "pilot-river",
      properties: { kind: "river" },
      geometry: {
        type: "LineString",
        coordinates: [
          [74.212, 16.704],
          [74.226, 16.707],
          [74.241, 16.704],
          [74.255, 16.707],
          [74.269, 16.704],
        ],
      },
    },
  ],
};

function detectWebglUnsupported(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return !(
      typeof WebGLRenderingContext !== "undefined" &&
      (c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl"))
    );
  } catch {
    return true;
  }
}

function makePoiLetterImage(letter: string): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 28;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  ctx.font = "700 18px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fcfbf8";
  ctx.fillText(letter, size / 2, size / 2 + 1);
  return ctx.getImageData(0, 0, size, size);
}

function makeTextLabelImage(text: string, dusk: boolean, bold = false): ImageData | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = `${bold ? 700 : 600} 22px 'Plus Jakarta Sans', system-ui, sans-serif`;
  ctx.font = font;
  const measured = Math.ceil(ctx.measureText(text).width);
  const w = Math.max(24, Math.min(360, measured + 16));
  const h = 34;
  canvas.width = w;
  canvas.height = h;
  const ctx2 = canvas.getContext("2d");
  if (!ctx2) return null;
  ctx2.font = font;
  ctx2.textAlign = "center";
  ctx2.textBaseline = "middle";
  ctx2.lineJoin = "round";
  ctx2.lineWidth = 5;
  ctx2.strokeStyle = dusk ? "rgba(30, 41, 59, 0.92)" : "rgba(252, 251, 248, 0.94)";
  ctx2.strokeText(text, w / 2, h / 2, w - 8);
  ctx2.fillStyle = dusk ? "#e2e8f0" : "#4e514d";
  ctx2.fillText(text, w / 2, h / 2, w - 8);
  return ctx2.getImageData(0, 0, w, h);
}

function ensureMapImage(map: maplibregl.Map, id: string, img: ImageData | null): void {
  if (!img || map.hasImage(id)) return;
  map.addImage(id, img, { pixelRatio: 2 });
}

function polygonCentroid(coords: unknown): [number, number] | null {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  let ring: unknown = coords[0];
  if (Array.isArray(ring) && Array.isArray(ring[0]) && Array.isArray((ring[0] as unknown[])[0])) {
    ring = (ring as unknown[])[0];
  }
  if (!Array.isArray(ring) || ring.length === 0) return null;
  let sumLon = 0;
  let sumLat = 0;
  let count = 0;
  for (const pt of ring) {
    if (Array.isArray(pt) && typeof pt[0] === "number" && typeof pt[1] === "number") {
      sumLon += pt[0];
      sumLat += pt[1];
      count += 1;
    }
  }
  return count > 0 ? [sumLon / count, sumLat / count] : null;
}

const ROUTE_DASH_SEQUENCE: number[][] = [
  [0, 1, 2, 3.5],
  [0, 2, 2, 2.5],
  [0, 3, 2, 1.5],
  [0, 4, 2, 0.5],
];

const CLEARABLE_SOURCES = [
  "corridors",
  "wards",
  "pois",
  "ward-labels",
  "pilot-context",
  "active-route",
  "naive-route",
  "disrupted-edges",
] as const;

function clearAllMapSources(map: maplibregl.Map): void {
  if (map.getSource("corridors")) map.removeFeatureState({ source: "corridors" });
  if (map.getSource("wards")) map.removeFeatureState({ source: "wards" });
  for (const id of CLEARABLE_SOURCES) {
    const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    src?.setData(EMPTY_FC);
  }
}

function cleanWardName(raw: string): string {
  return raw
    .replace(/\s*\(\d+w\)\s*/gi, " ")
    .replace(/\s+Ward$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function buildPrimaryPoiFilter(activePoiId: string | null): maplibregl.FilterSpecification {
  if (activePoiId) {
    return [
      "any",
      ["==", ["get", "is_pilot"], true],
      ["==", ["get", "id"], activePoiId],
    ];
  }
  return ["==", ["get", "is_pilot"], true];
}

function buildSecondaryPoiFilter(activePoiId: string | null): maplibregl.FilterSpecification {
  if (activePoiId) {
    return [
      "all",
      ["!=", ["get", "is_pilot"], true],
      ["!=", ["get", "id"], activePoiId],
    ];
  }
  return ["!=", ["get", "is_pilot"], true];
}

function applyBasemapPaint(map: maplibregl.Map, dusk: boolean, failed: boolean): void {
  if (!map.getLayer("carto-basemap-layer")) return;
  if (failed) {
    map.setPaintProperty("carto-basemap-layer", "raster-opacity", 0);
    return;
  }
  if (dusk) {
    map.setPaintProperty("carto-basemap-layer", "raster-brightness-max", 0.34);
    map.setPaintProperty("carto-basemap-layer", "raster-brightness-min", 0.03);
    map.setPaintProperty("carto-basemap-layer", "raster-saturation", -0.82);
    map.setPaintProperty("carto-basemap-layer", "raster-contrast", 0.25);
    map.setPaintProperty("carto-basemap-layer", "raster-opacity", 0.50);
  } else {
    map.setPaintProperty("carto-basemap-layer", "raster-brightness-max", 1);
    map.setPaintProperty("carto-basemap-layer", "raster-brightness-min", 0.08);
    map.setPaintProperty("carto-basemap-layer", "raster-saturation", -0.62);
    map.setPaintProperty("carto-basemap-layer", "raster-contrast", -0.15);
    map.setPaintProperty("carto-basemap-layer", "raster-opacity", 0.55);
  }
}

function buildCorridorWidthExpr(
  large: boolean,
  showBlocked = true
): maplibregl.ExpressionSpecification {
  const isBlocked = showBlocked
    ? (["boolean", ["feature-state", "blocked"], false] as maplibregl.ExpressionSpecification)
    : false;
  if (large) {
    return [
      "interpolate",
      ["linear"],
      ["zoom"],
      11,
      [
        "case",
        isBlocked,
        2.6,
        ["boolean", ["feature-state", "repaired"], false],
        2.6,
        ["boolean", ["feature-state", "caution"], false],
        2.2,
        0.9,
      ],
      13,
      [
        "case",
        isBlocked,
        3.0,
        ["boolean", ["feature-state", "repaired"], false],
        3.0,
        ["boolean", ["feature-state", "caution"], false],
        2.5,
        1.2,
      ],
      15,
      [
        "case",
        isBlocked,
        3.4,
        ["boolean", ["feature-state", "repaired"], false],
        3.4,
        ["boolean", ["feature-state", "caution"], false],
        2.9,
        1.5,
      ],
    ];
  }
  return [
    "case",
    isBlocked,
    3.2,
    ["boolean", ["feature-state", "repaired"], false],
    3.2,
    ["boolean", ["feature-state", "caution"], false],
    2.8,
    2.3,
  ];
}

function buildCorridorOpacityExpr(
  dusk: boolean,
  roadOnly: boolean,
  large: boolean,
  showBlocked = true
): maplibregl.ExpressionSpecification {
  const baseOpacity = large ? (dusk ? 0.36 : 0.26) : 0.85;
  const busOpacity = roadOnly ? (large ? 0.08 : 0.22) : large ? (dusk ? 0.14 : 0.1) : 0.85;
  const isBlocked = showBlocked
    ? (["boolean", ["feature-state", "blocked"], false] as maplibregl.ExpressionSpecification)
    : false;
  return [
    "case",
    isBlocked,
    0.85,
    ["boolean", ["feature-state", "repaired"], false],
    0.88,
    ["boolean", ["feature-state", "caution"], false],
    0.78,
    ["==", ["get", "mode"], "bus"],
    busOpacity,
    baseOpacity,
  ];
}

function buildWardLabelCollection(
  map: maplibregl.Map,
  baseMap: BaseMapResponse,
  wardsFc: GeoJsonFeatureCollection
): GeoJSON.FeatureCollection {
  const cityId = baseMap.city_id;
  const centroidById = new Map<string, [number, number]>();
  for (const f of wardsFc.features) {
    const id = String(f.properties.ward_id ?? f.id);
    const c = polygonCentroid(f.geometry.coordinates);
    if (c) centroidById.set(id, c);
  }

  const features: GeoJSON.Feature[] = [];
  for (const w of baseMap.wards ?? []) {
    const coords: [number, number] | null =
      w.lon != null && w.lat != null ? [w.lon, w.lat] : (centroidById.get(w.ward_id) ?? null);
    if (!coords) continue;
    const label = cleanWardName(w.ward_name);
    const imageDay = `ward-day-${cityId}-${w.ward_id}`;
    const imageDusk = `ward-dusk-${cityId}-${w.ward_id}`;
    ensureMapImage(map, imageDay, makeTextLabelImage(label, false, true));
    ensureMapImage(map, imageDusk, makeTextLabelImage(label, true, true));
    features.push({
      type: "Feature",
      id: `${cityId}-${w.ward_id}`,
      geometry: { type: "Point", coordinates: coords },
      properties: { id: w.ward_id, city_id: cityId, name: label, imageDay, imageDusk },
    });
  }
  return { type: "FeatureCollection", features };
}

function annotatePoiLabelImages(
  map: maplibregl.Map,
  cityId: string,
  poisFc: GeoJsonFeatureCollection
): GeoJSON.FeatureCollection {
  const isPilot = cityId === "synthetic_pilot";
  const features: GeoJSON.Feature[] = poisFc.features.map((f) => {
    const id = String(f.properties.poi_id ?? f.id);
    const name = String(f.properties.poi_name ?? f.properties.name ?? id);
    const labelDay = `poi-name-day-${cityId}-${id}`;
    const labelDusk = `poi-name-dusk-${cityId}-${id}`;
    ensureMapImage(map, labelDay, makeTextLabelImage(name, false, false));
    ensureMapImage(map, labelDusk, makeTextLabelImage(name, true, false));
    return {
      type: "Feature",
      id: `${cityId}-${id}`,
      geometry: f.geometry as unknown as GeoJSON.Geometry,
      properties: {
        ...f.properties,
        id,
        city_id: cityId,
        is_pilot: isPilot,
        labelDay,
        labelDusk,
      },
    };
  });
  return { type: "FeatureCollection", features };
}

function buildCorridorColorExpr(
  dusk: boolean,
  showBlocked = true
): maplibregl.ExpressionSpecification {
  const isBlocked = showBlocked
    ? (["boolean", ["feature-state", "blocked"], false] as maplibregl.ExpressionSpecification)
    : false;
  if (dusk) {
    return [
      "case",
      ["boolean", ["feature-state", "repaired"], false],
      "#4ade80",
      isBlocked,
      "#e05a47",
      ["boolean", ["feature-state", "caution"], false],
      "#e08e45",
      ["==", ["get", "lit"], true],
      "#f4c95d",
      "#546475",
    ];
  }
  return [
    "case",
    ["boolean", ["feature-state", "repaired"], false],
    "#2c5e4f",
    isBlocked,
    "#9a2c20",
    ["boolean", ["feature-state", "caution"], false],
    "#b86b35",
    ["==", ["get", "mode"], "bus"],
    "#2c5e4f",
    ["==", ["get", "mode"], "bridge"],
    "#1e3a5f",
    "#b5afa2",
  ];
}

function formatSignedPp(val: number): string {
  return val > 0 ? `+${val}` : `${val}`;
}

export const MapCanvas: React.FC = () => {
  const {
    cityId,
    baseMap,
    baseGeoJson,
    simulation,
    policyMode,
    gtfsMode,
    policePing,
    showNaiveOverlay,
    previewRepairId,
    setPreviewRepairId,
    selectedEdge,
    setSelectedEdge,
    queryKind,
    setQueryKind,
    originWard,
    destinationId,
    setDestinationId,
    severityPct,
    loadingMap,
    loadingSim,
    simError,
    runSimulation,
    engineerView,
    firstHintDismissed,
    dismissFirstHint,
  } = useApp();

  const isDusk = policyMode === "safe_lit";
  const isLargeGraph =
    cityId !== "synthetic_pilot" || (baseMap?.corridors_total ?? 0) > 500;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedCityRef = useRef<string | null>(null);
  const loadedGeoJsonRef = useRef<GeoJsonFeatureCollection | null>(null);
  const isDuskRef = useRef<boolean>(isDusk);
  const basemapFailedRef = useRef<boolean>(false);

  const initialCenter: [number, number] =
    baseMap?.center && baseMap.center.length >= 2
      ? [baseMap.center[0], baseMap.center[1]]
      : [74.24, 16.701];
  const initialViewRef = useRef<{ center: [number, number]; zoom: number }>({
    center: initialCenter,
    zoom: baseMap?.zoom ?? 12.5,
  });

  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [webglFailed, setWebglFailed] = useState<boolean>(detectWebglUnsupported);
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  const [opsOpen, setOpsOpen] = useState<boolean>(false);
  const [selectedPoi, setSelectedPoi] = useState<{
    cityId: string;
    id: string;
    name: string;
    type: string;
    erCapacity?: number;
  } | null>(null);
  const visiblePoi = selectedPoi && selectedPoi.cityId === cityId ? selectedPoi : null;
  const [layers, setLayers] = useState({
    unlit: true,
    stairs: true,
    transit: true,
    disrupted: true,
    naive: true,
  });

  useEffect(() => {
    isDuskRef.current = isDusk;
  }, [isDusk]);

  useEffect(() => {
    if (!visiblePoi && !layersOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedPoi(null);
        setLayersOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visiblePoi, layersOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (webglFailed || !container || mapRef.current) return;

    let resizeObserver: ResizeObserver | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let disposed = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };

    try {
      const { center, zoom } = initialViewRef.current;
      const isCoarsePointer =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches;

      const map = new maplibregl.Map({
        container,
        attributionControl: false,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: "background",
              type: "background",
              paint: { "background-color": isDuskRef.current ? "#26323e" : "#f4f0e6" },
            },
          ],
        },
        center,
        zoom,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(
        new maplibregl.AttributionControl({
          compact: true,
          customAttribution:
            "© OpenStreetMap contributors (ODbL 1.0) · K-GIS · BMTC/Metro GTFS",
        }),
        "bottom-right"
      );

      map.on("error", (ev) => {
        const srcId = "sourceId" in ev ? String((ev as { sourceId?: string }).sourceId ?? "") : "";
        const msg = String(ev.error?.message ?? "");
        if (
          srcId === "carto-basemap" ||
          msg.includes("openstreetmap.org") ||
          msg.includes("cartocdn.com") ||
          msg.includes("carto-basemap")
        ) {
          if (!basemapFailedRef.current) {
            basemapFailedRef.current = true;
            if (map.getLayer("carto-basemap-layer")) {
              map.setPaintProperty("carto-basemap-layer", "raster-opacity", 0);
            }
          }
        }
      });

      canvas = map.getCanvas();
      canvas.addEventListener("webglcontextlost", onContextLost, false);

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          map.resize();
        });
        resizeObserver.observe(container);
      }

      map.on("load", () => {
        if (disposed) return;

        // Option A: Keyless muted light OpenStreetMap raster basemap with automatic offline cream fallback
        map.addSource("carto-basemap", {
          type: "raster",
          tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
          tileSize: 256,
          maxzoom: 19,
        });
        map.addLayer({
          id: "carto-basemap-layer",
          type: "raster",
          source: "carto-basemap",
          paint: isDuskRef.current
            ? {
                "raster-opacity": 0.50,
                "raster-brightness-max": 0.34,
                "raster-brightness-min": 0.03,
                "raster-saturation": -0.82,
                "raster-contrast": 0.25,
              }
            : {
                "raster-opacity": 0.55,
                "raster-saturation": -0.62,
                "raster-contrast": -0.15,
                "raster-brightness-min": 0.08,
                "raster-brightness-max": 1,
              },
        });
        if (basemapFailedRef.current) {
          map.setPaintProperty("carto-basemap-layer", "raster-opacity", 0);
        }

        ensureMapImage(map, "poi-letter-hospital", makePoiLetterImage("H"));
        ensureMapImage(map, "poi-letter-school", makePoiLetterImage("S"));
        ensureMapImage(map, "poi-letter-market", makePoiLetterImage("M"));

        // Non-data subtle park/river context (only populated for synthetic_pilot)
        map.addSource("pilot-context", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "pilot-river",
          type: "line",
          source: "pilot-context",
          filter: ["==", ["get", "kind"], "river"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isDuskRef.current ? "#243844" : "#d2e0e3",
            "line-width": 16,
            "line-opacity": 0.78,
          },
        });
        map.addLayer({
          id: "pilot-parks",
          type: "fill",
          source: "pilot-context",
          filter: ["==", ["get", "kind"], "park"],
          paint: {
            "fill-color": isDuskRef.current ? "#2b3d3b" : "#dde6dc",
            "fill-opacity": 0.72,
          },
        });

        // Ward polygons (subtle muted context; isolated wards tinted via feature-state)
        map.addSource("wards", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        map.addLayer({
          id: "wards-fill",
          type: "fill",
          source: "wards",
          paint: {
            "fill-color": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              isDuskRef.current ? "#9a2c20" : "#c2410c",
              isDuskRef.current ? "#31404f" : "#e4ddd0",
            ],
            "fill-opacity": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              0.24,
              0.28,
            ],
          },
        });

        map.addLayer({
          id: "wards-outline",
          type: "line",
          source: "wards",
          paint: {
            "line-color": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              isDuskRef.current ? "#e05a47" : "#9a2c20",
              isDuskRef.current ? "#4b5d70" : "#c4bba8",
            ],
            "line-width": 1.2,
            "line-opacity": 0.65,
          },
        });

        // Primary base corridor graph (strictly corridors ONLY — updated via setFeatureState!)
        map.addSource("corridors", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        map.addLayer({
          id: "corridors-unlit",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "lit"], false],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 2.8,
            "line-color": "#78716c",
            "line-dasharray": [2, 2],
            "line-opacity": 0.2,
          },
        });

        map.addLayer({
          id: "corridors-stairs",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "step_free"], false],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 3.2,
            "line-color": "#b86b35",
            "line-dasharray": [1, 2],
            "line-opacity": 0.25,
          },
        });

        map.addLayer({
          id: "corridors-transit",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "mode"], "bus"],
          paint: {
            "line-width": 1.4,
            "line-color": "#1e3a5f",
            "line-dasharray": [3, 4],
            "line-opacity": 0.16,
          },
        });

        map.addLayer({
          id: "corridors-line",
          type: "line",
          source: "corridors",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": buildCorridorWidthExpr(false),
            "line-opacity": buildCorridorOpacityExpr(isDuskRef.current, false, false),
            "line-color": buildCorridorColorExpr(isDuskRef.current),
          },
        });

        // Wide invisible hit-target layer for effortless clicking/tapping on corridors
        map.addLayer({
          id: "corridors-hit",
          type: "line",
          source: "corridors",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": isCoarsePointer ? 24 : 20,
            "line-opacity": 0,
            "line-color": "#000000",
          },
        });

        // Tiny separate overlay sources (fast updates — never touches the 14k+ corridors source!)
        map.addSource("active-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("naive-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("disrupted-edges", { type: "geojson", data: EMPTY_FC });

        map.addLayer({
          id: "disrupted-line",
          type: "line",
          source: "disrupted-edges",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 4,
            "line-color": "#9a2c20",
            "line-dasharray": [3, 2],
            "line-opacity": 0.9,
          },
        });

        map.addLayer({
          id: "naive-route-line",
          type: "line",
          source: "naive-route",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 2.8,
            "line-color": "#b86b35",
            "line-dasharray": [4, 3],
            "line-opacity": 0.88,
          },
        });

        map.addLayer({
          id: "active-route-halo",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": isDuskRef.current ? 10.5 : 9.5,
            "line-color": isDuskRef.current ? "#34d399" : "#ffffff",
            "line-opacity": isDuskRef.current ? 0.36 : 0.96,
          },
        });

        map.addLayer({
          id: "active-route-line",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 5,
            "line-color": isDuskRef.current ? "#34d399" : "#2c5e4f",
            "line-opacity": 1,
          },
        });

        map.addLayer({
          id: "active-route-flow",
          type: "line",
          source: "active-route",
          layout: {
            "line-cap": "butt",
            "line-join": "round",
            visibility: prefersReducedMotion() ? "none" : "visible",
          },
          paint: {
            "line-width": 2.4,
            "line-color": isDuskRef.current ? "#ecfdf5" : "#d1fae5",
            "line-opacity": 0.9,
            "line-dasharray": ROUTE_DASH_SEQUENCE[0],
          },
        });

        // Ward centroid name labels (offline canvas-rendered sprites, zero glyphs CDN needed)
        map.addSource("ward-labels", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "ward-labels-symbol",
          type: "symbol",
          source: "ward-labels",
          layout: {
            "icon-image": ["get", isDuskRef.current ? "imageDusk" : "imageDay"],
            "icon-allow-overlap": false,
            "icon-ignore-placement": false,
            "icon-padding": 6,
          },
        });

        // POI markers (Hospital = H, School = S, Market = M for colorblind accessibility)
        // Primary layer stays visible at all zoom levels (synthetic_pilot + active ER/destination);
        // secondary Bengaluru pins wait until zoom >= 12.6 so zone labels stay clean.
        map.addSource("pois", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        const poiCirclePaint: maplibregl.CircleLayerSpecification["paint"] = {
          "circle-radius": ["match", ["get", "poi_type"], "hospital", 9.5, 8],
          "circle-color": [
            "match",
            ["get", "poi_type"],
            "hospital",
            "#9a2c20",
            "school",
            "#1e3a5f",
            "market",
            "#b45309",
            "#2c5e4f",
          ],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#fcfbf8",
        };

        const poiLetterIcon: maplibregl.ExpressionSpecification = [
          "match",
          ["get", "poi_type"],
          "hospital",
          "poi-letter-hospital",
          "school",
          "poi-letter-school",
          "market",
          "poi-letter-market",
          "poi-letter-hospital",
        ];

        map.addLayer({
          id: "pois-circle",
          type: "circle",
          source: "pois",
          minzoom: 12.6,
          filter: buildSecondaryPoiFilter(null),
          paint: poiCirclePaint,
        });

        map.addLayer({
          id: "pois-symbol",
          type: "symbol",
          source: "pois",
          minzoom: 12.6,
          filter: buildSecondaryPoiFilter(null),
          layout: {
            "icon-image": poiLetterIcon,
            "icon-allow-overlap": false,
            "icon-ignore-placement": false,
            "icon-padding": 3,
          },
        });

        map.addLayer({
          id: "pois-primary-circle",
          type: "circle",
          source: "pois",
          minzoom: 0,
          filter: buildPrimaryPoiFilter(null),
          paint: poiCirclePaint,
        });

        map.addLayer({
          id: "pois-primary-symbol",
          type: "symbol",
          source: "pois",
          minzoom: 0,
          filter: buildPrimaryPoiFilter(null),
          layout: {
            "icon-image": poiLetterIcon,
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        map.addLayer({
          id: "pois-names-symbol",
          type: "symbol",
          source: "pois",
          minzoom: 13.0,
          layout: {
            "icon-image": ["get", isDuskRef.current ? "labelDusk" : "labelDay"],
            "icon-anchor": "top",
            "icon-offset": [0, 0.9],
            "icon-allow-overlap": false,
            "icon-padding": 6,
          },
        });

        map.on("mouseenter", "corridors-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "corridors-hit", () => {
          map.getCanvas().style.cursor = "";
        });
        for (const layerId of ["pois-circle", "pois-primary-circle"]) {
          map.on("mouseenter", layerId, () => {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layerId, () => {
            map.getCanvas().style.cursor = "";
          });
        }

        const handlePoiClick = (e: maplibregl.MapLayerMouseEvent) => {
          const feature = e.features?.[0];
          if (!feature) return;
          const props = (feature.properties ?? {}) as Partial<GeoJsonCorridorProps>;
          const id = String(props.poi_id ?? props.id ?? feature.id ?? "");
          const poiCityId = String(
            (feature.properties as Record<string, unknown> | undefined)?.city_id ??
              loadedCityRef.current ??
              ""
          );
          setSelectedEdge(null);
          setSelectedPoi({
            cityId: poiCityId,
            id,
            name: String(props.poi_name ?? props.name ?? id),
            type: String(props.poi_type ?? "hospital"),
            erCapacity: props.er_capacity != null ? Number(props.er_capacity) : undefined,
          });
        };

        for (const layerId of [
          "pois-circle",
          "pois-symbol",
          "pois-primary-circle",
          "pois-primary-symbol",
        ]) {
          map.on("click", layerId, handlePoiClick);
        }

        map.on("click", "corridors-hit", (e) => {
          if (
            map.queryRenderedFeatures(e.point, {
              layers: ["pois-circle", "pois-symbol", "pois-primary-circle", "pois-primary-symbol"],
            }).length > 0
          ) {
            return;
          }
          const feature = e.features?.[0];
          if (!feature) return;
          const props = (feature.properties ?? {}) as Partial<GeoJsonCorridorProps>;
          const id = String(props.id ?? props.corridor_id ?? feature.id ?? "");
          setSelectedPoi(null);
          setSelectedEdge({
            id,
            name: String(props.name ?? props.display_name ?? `Road ${id}`),
            mode: props.mode ?? props.ui_mode ?? "road",
            lit: Boolean(props.lit),
            lit_source: props.lit_source ?? "highway_proxy",
            step_free: Boolean(props.step_free ?? true),
            step_source: props.step_source ?? "osm_tag",
            static_caution_tier: Number(props.static_caution_tier ?? 0),
            dynamic_gate_tag: props.dynamic_gate_tag ?? null,
            default_fault_type: props.default_fault_type,
            repair_id: props.repair_id ?? null,
          });
        });

        setMapLoaded(true);
      });

      mapRef.current = map;
    } catch (err) {
      console.warn("[MapCanvas] WebGL initialization failed, falling back:", err);
      queueMicrotask(() => setWebglFailed(true));
    }

    return () => {
      disposed = true;
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", onContextLost);
      }
      resizeObserver?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
      setMapLoaded(false);
    };
  }, [setSelectedEdge, webglFailed]);

  // Clear all stale city sources immediately when cityId transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (loadedCityRef.current && loadedCityRef.current !== cityId) {
      clearAllMapSources(map);
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
    }
  }, [mapLoaded, cityId]);

  // Replace base sources whenever the city OR GeoJSON reference changes (e.g. mock -> live retry)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (!baseMap || !baseGeoJson) {
      clearAllMapSources(map);
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
      return;
    }
    if (
      loadedCityRef.current === baseMap.city_id &&
      loadedGeoJsonRef.current === baseGeoJson
    ) {
      return;
    }

    const corridorsSrc = map.getSource("corridors") as maplibregl.GeoJSONSource | undefined;
    const wardsSrc = map.getSource("wards") as maplibregl.GeoJSONSource | undefined;
    const poisSrc = map.getSource("pois") as maplibregl.GeoJSONSource | undefined;
    const pilotContextSrc = map.getSource("pilot-context") as maplibregl.GeoJSONSource | undefined;
    const wardLabelsSrc = map.getSource("ward-labels") as maplibregl.GeoJSONSource | undefined;
    if (!corridorsSrc) return;

    // Bulk-clear ALL stale sources and feature-states before replacing data
    clearAllMapSources(map);
    loadedGeoJsonRef.current = null;

    const split = splitBaseGeoJson(baseGeoJson);

    corridorsSrc.setData(split.corridors as unknown as GeoJSON.FeatureCollection);
    wardsSrc?.setData(split.wards as unknown as GeoJSON.FeatureCollection);
    poisSrc?.setData(annotatePoiLabelImages(map, baseMap.city_id, split.pois));
    pilotContextSrc?.setData(baseMap.city_id === "synthetic_pilot" ? PILOT_CONTEXT_FC : EMPTY_FC);
    wardLabelsSrc?.setData(buildWardLabelCollection(map, baseMap, split.wards));

    loadedCityRef.current = baseMap.city_id;
    loadedGeoJsonRef.current = baseGeoJson;

    map.flyTo({
      center: [baseMap.center[0], baseMap.center[1]],
      zoom: baseMap.zoom,
      duration: prefersReducedMotion() ? 0 : 550,
    });
  }, [mapLoaded, baseMap, baseGeoJson]);

  // Fast runtime updates: setFeatureState on base graph + setData ONLY on tiny route overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    const activeSrc = map.getSource("active-route") as maplibregl.GeoJSONSource | undefined;
    const naiveSrc = map.getSource("naive-route") as maplibregl.GeoJSONSource | undefined;
    const disruptedSrc = map.getSource("disrupted-edges") as maplibregl.GeoJSONSource | undefined;

    if (!simulation || simulation.city_id !== loadedCityRef.current) {
      activeSrc?.setData(EMPTY_FC);
      naiveSrc?.setData(EMPTY_FC);
      disruptedSrc?.setData(EMPTY_FC);
      return;
    }

    if (map.getSource("corridors")) {
      map.removeFeatureState({ source: "corridors" });
      for (const [id, st] of Object.entries(simulation.corridor_states ?? {})) {
        map.setFeatureState(
          { source: "corridors", id },
          {
            blocked: st.status === "disrupted" || st.status === "quorum_blocked",
            caution: st.quorum_status === "CAUTION",
            repaired: st.status === "repaired",
          }
        );
      }
    }

    if (map.getSource("wards")) {
      map.removeFeatureState({ source: "wards" });
      for (const ws of simulation.ward_states ?? []) {
        map.setFeatureState({ source: "wards", id: ws.ward_id }, { isolated: !ws.reachable });
      }
    }

    if (activeSrc) {
      activeSrc.setData(
        (simulation.routes_geojson ?? EMPTY_FC) as unknown as GeoJSON.FeatureCollection
      );
    }
    if (naiveSrc) {
      naiveSrc.setData(
        (showNaiveOverlay && simulation.naive_routes_geojson
          ? simulation.naive_routes_geojson
          : EMPTY_FC) as unknown as GeoJSON.FeatureCollection
      );
    }
    if (disruptedSrc) {
      disruptedSrc.setData(
        (simulation.disrupted_geojson ?? EMPTY_FC) as unknown as GeoJSON.FeatureCollection
      );
    }
  }, [mapLoaded, baseMap, baseGeoJson, simulation, showNaiveOverlay]);

  // Keep active hospital / destination pin always visible even when secondary Bengaluru pins are zoom-gated
  const erOverlay = simulation?.overlays.simulated_er_pre_alert;
  const activePoiId =
    queryKind === "custom_od" && destinationId
      ? destinationId
      : (erOverlay?.nearest_hospital_id ?? null);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const primaryFilter = buildPrimaryPoiFilter(activePoiId);
    const secondaryFilter = buildSecondaryPoiFilter(activePoiId);
    if (map.getLayer("pois-primary-circle")) map.setFilter("pois-primary-circle", primaryFilter);
    if (map.getLayer("pois-primary-symbol")) map.setFilter("pois-primary-symbol", primaryFilter);
    if (map.getLayer("pois-circle")) map.setFilter("pois-circle", secondaryFilter);
    if (map.getLayer("pois-symbol")) map.setFilter("pois-symbol", secondaryFilter);
  }, [mapLoaded, activePoiId, baseMap]);

  // Subtle flowing route dash animation (respects prefers-reduced-motion: reduce)
  const hasActiveRoute =
    Array.isArray((simulation?.routes_geojson as { features?: unknown[] } | undefined)?.features) &&
    ((simulation?.routes_geojson as { features?: unknown[] }).features?.length ?? 0) > 0;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.getLayer("active-route-flow")) return;
    if (prefersReducedMotion() || !hasActiveRoute) {
      map.setLayoutProperty("active-route-flow", "visibility", "none");
      return;
    }
    map.setLayoutProperty("active-route-flow", "visibility", "visible");
    let step = 0;
    const timer = window.setInterval(() => {
      if (!map.getLayer("active-route-flow")) return;
      step = (step + 1) % ROUTE_DASH_SEQUENCE.length;
      map.setPaintProperty("active-route-flow", "line-dasharray", ROUTE_DASH_SEQUENCE[step]);
    }, 180);
    return () => window.clearInterval(timer);
  }, [mapLoaded, hasActiveRoute]);

  // Map-only Dusk Tint when policyMode === "safe_lit" ("Safe at Night") + basemap styling
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    applyBasemapPaint(map, isDusk, basemapFailedRef.current);

    if (map.getLayer("background")) {
      map.setPaintProperty("background", "background-color", isDusk ? "#26323e" : "#f4f0e6");
    }
    if (map.getLayer("pilot-parks")) {
      map.setPaintProperty("pilot-parks", "fill-color", isDusk ? "#2b3d3b" : "#dde6dc");
    }
    if (map.getLayer("pilot-river")) {
      map.setPaintProperty("pilot-river", "line-color", isDusk ? "#243844" : "#d2e0e3");
    }
    if (map.getLayer("wards-fill")) {
      map.setPaintProperty("wards-fill", "fill-color", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        isDusk ? "#9a2c20" : "#c2410c",
        isDusk ? "#31404f" : "#e4ddd0",
      ]);
      map.setPaintProperty("wards-fill", "fill-opacity", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        0.24,
        isLargeGraph ? 0.1 : 0.24,
      ]);
    }
    if (map.getLayer("wards-outline")) {
      map.setPaintProperty("wards-outline", "line-color", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        isDusk ? "#e05a47" : "#9a2c20",
        isDusk ? "#4b5d70" : "#c4bba8",
      ]);
    }
    if (map.getLayer("corridors-line")) {
      map.setPaintProperty(
        "corridors-line",
        "line-color",
        buildCorridorColorExpr(isDusk, layers.disrupted)
      );
    }
    if (map.getLayer("active-route-halo")) {
      map.setPaintProperty("active-route-halo", "line-width", isDusk ? 10.5 : 9.5);
      map.setPaintProperty("active-route-halo", "line-color", isDusk ? "#34d399" : "#ffffff");
      map.setPaintProperty("active-route-halo", "line-opacity", isDusk ? 0.36 : 0.96);
    }
    if (map.getLayer("active-route-line")) {
      map.setPaintProperty("active-route-line", "line-color", isDusk ? "#34d399" : "#2c5e4f");
    }
    if (map.getLayer("active-route-flow")) {
      map.setPaintProperty("active-route-flow", "line-color", isDusk ? "#ecfdf5" : "#d1fae5");
    }
    if (map.getLayer("ward-labels-symbol")) {
      map.setLayoutProperty("ward-labels-symbol", "icon-image", [
        "get",
        isDusk ? "imageDusk" : "imageDay",
      ]);
    }
    if (map.getLayer("pois-names-symbol")) {
      map.setLayoutProperty("pois-names-symbol", "icon-image", [
        "get",
        isDusk ? "labelDusk" : "labelDay",
      ]);
    }
    map.triggerRepaint();
  }, [mapLoaded, isDusk, isLargeGraph, layers.disrupted]);

  // Keep prior route visible at softer opacity while updating
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (map.getLayer("active-route-line")) {
      map.setPaintProperty("active-route-line", "line-opacity", loadingSim ? 0.55 : 1);
    }
    if (map.getLayer("active-route-flow")) {
      map.setPaintProperty("active-route-flow", "line-opacity", loadingSim ? 0.35 : 0.9);
    }
  }, [mapLoaded, loadingSim]);

  // Wire all Map Layer visibility toggles & gently dim bus connectors and background roads
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const toggle = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    toggle("corridors-unlit", layers.unlit);
    toggle("corridors-stairs", layers.stairs);
    toggle("corridors-transit", layers.transit);
    toggle("disrupted-line", layers.disrupted);
    toggle("naive-route-line", layers.naive && showNaiveOverlay);

    if (map.getLayer("corridors-transit")) {
      map.setPaintProperty(
        "corridors-transit",
        "line-opacity",
        gtfsMode === "road_only" ? 0.06 : 0.16
      );
    }
    if (map.getLayer("corridors-unlit")) {
      map.setPaintProperty("corridors-unlit", "line-opacity", isLargeGraph ? 0.14 : 0.25);
    }
    if (map.getLayer("corridors-stairs")) {
      map.setPaintProperty("corridors-stairs", "line-opacity", isLargeGraph ? 0.18 : 0.3);
    }
    if (map.getLayer("corridors-line")) {
      map.setPaintProperty(
        "corridors-line",
        "line-color",
        buildCorridorColorExpr(isDusk, layers.disrupted)
      );
      map.setPaintProperty(
        "corridors-line",
        "line-width",
        buildCorridorWidthExpr(isLargeGraph, layers.disrupted)
      );
      map.setPaintProperty(
        "corridors-line",
        "line-opacity",
        buildCorridorOpacityExpr(isDusk, gtfsMode === "road_only", isLargeGraph, layers.disrupted)
      );
    }
  }, [mapLoaded, layers, showNaiveOverlay, gtfsMode, isDusk, isLargeGraph]);

  const topRoi = simulation?.overlays.simulated_planning_roi.top3?.[0];
  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const erHospitalLabel = erOverlay?.hospital_name ?? "Hospital";
  const erEtaText = !simulation
    ? simError
      ? "Unavailable"
      : "Loading…"
    : erOverlay?.eta_min != null
      ? `${erOverlay.eta_min.toFixed(1)} min`
      : "Unreachable";
  const erEtaCompact = !simulation
    ? simError
      ? "Unavailable"
      : "Loading…"
    : erOverlay?.eta_min != null
      ? `${Math.round(erOverlay.eta_min)} min`
      : "Cut off";

  const activeRepair = previewRepairId
    ? (simulation?.overlays.simulated_planning_roi.top3.find((r) => r.repair_id === previewRepairId) ??
      baseMap?.repairs.find((r) => r.repair_id === previewRepairId))
    : undefined;
  const activeRepairName = activeRepair?.display_name ?? previewRepairId;

  const loadingCityLabel = cityShortLabel(cityId);
  // Deduplicate consecutive road names & fix known OSM spelling typo ("Lazer Road" -> "Lazar Road")
  const cleanedSteps = (simulation?.route_breadcrumb ?? ["Start", "Bus Stop", "Hospital"])
    .map((s) => s.replace(/\bLazer Road\b/gi, "Lazar Road").trim())
    .filter((s, idx, arr) => s.length > 0 && (idx === 0 || s.toLowerCase() !== arr[idx - 1].toLowerCase()));
  const rawBreadcrumb = cleanedSteps.join(" → ");
  const compactBreadcrumb =
    cleanedSteps.length > 3
      ? `${cleanedSteps[0]} → ${cleanedSteps[cleanedSteps.length - 1]} (${cleanedSteps.length} roads)`
      : rawBreadcrumb;
  const originWardMeta = baseMap?.wards.find((w) => w.ward_id === originWard);
  const originPlain = originWardMeta ? cleanWardName(originWardMeta.ward_name) : originWard;
  const destPoiMeta = destinationId
    ? baseMap?.pois.find((p) => p.poi_id === destinationId)
    : undefined;
  const destPlain = destPoiMeta?.poi_name ?? erOverlay?.hospital_name ?? "Destination";

  // Extract ordered [lng, lat] coordinates from active route GeoJSON for moving traveler marker
  const activeRouteCoords: [number, number][] = [];
  const routeFeatures = (simulation?.routes_geojson as { features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }> } | undefined)?.features ?? [];
  for (const feat of routeFeatures) {
    const geom = feat?.geometry;
    if (!geom || !Array.isArray(geom.coordinates)) continue;
    if (geom.type === "LineString") {
      for (const pt of geom.coordinates as number[][]) {
        if (Array.isArray(pt) && pt.length >= 2) {
          const prev = activeRouteCoords[activeRouteCoords.length - 1];
          if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) activeRouteCoords.push([pt[0], pt[1]]);
        }
      }
    } else if (geom.type === "MultiLineString") {
      for (const line of geom.coordinates as number[][][]) {
        for (const pt of line) {
          if (Array.isArray(pt) && pt.length >= 2) {
            const prev = activeRouteCoords[activeRouteCoords.length - 1];
            if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) activeRouteCoords.push([pt[0], pt[1]]);
          }
        }
      }
    }
  }
  const savedMode = ((): TravelModeId => {
    try {
      const m = sessionStorage.getItem("pr_travel_mode");
      if (m === "walk" || m === "bike" || m === "scooty" || m === "car") return m;
    } catch {
      // ignore storage errors
    }
    return "walk";
  })();
  const plainRoutePill =
    queryKind === "nearest_er"
      ? !simulation
        ? `This Trip · ${simError ? "Unavailable" : "Loading…"}`
        : `This Trip · ${erHospitalLabel} · ${erEtaText}`
      : queryKind === "custom_od"
        ? `My Trip: ${originPlain} → ${destPlain}`
        : `Best Safe Route Across City · ${loadingCityLabel} · ${Math.round(severityPct)}% Flood`;

  return (
    <div className="map-stage" data-map-theme={isDusk ? "dusk" : "daylight"}>
      {!webglFailed ? (
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      ) : (
        <SvgFallbackMap isDusk={isDusk} showBlocked={layers.disrupted} />
      )}

      {/* Non-overlapping top bar for Breadcrumb, Status/Error Pills, Repair Banner & Hint */}
      <div className="console-top-bar">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0, maxWidth: "100%" }}>
          <div className="console-breadcrumb frosted-pill" title={rawBreadcrumb}>
            {engineerView ? compactBreadcrumb : plainRoutePill}
          </div>

          {(loadingMap || loadingSim) && (
            <div
              className="frosted-pill"
              role="status"
              aria-live="polite"
              style={{ padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600 }}
            >
              {loadingMap
                ? `Loading ${loadingCityLabel} roads…`
                : simError
                  ? "Retrying routes…"
                  : "Updating routes…"}
            </div>
          )}

          {simError && !loadingMap && !loadingSim && (
            <div
              className="error-alert frosted-pill"
              role="alert"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 10px",
                borderRadius: 999,
                fontSize: 12,
              }}
            >
              <span>{engineerView ? simError : "Couldn't update routes."}</span>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 30, padding: "4px 10px", fontSize: 12, borderRadius: 999 }}
                onClick={() => void runSimulation()}
              >
                Retry
              </button>
            </div>
          )}

          {previewRepairId && (
            <div
              className="frosted-pill"
              role="status"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 10px 5px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                background: "var(--accent-sage-soft)",
                borderColor: "var(--accent-sage)",
                color: "var(--accent-sage)",
              }}
            >
              <Wrench size={14} />
              <span>Previewing fix: {activeRepairName}</span>
              <button
                type="button"
                className="btn"
                style={{ minHeight: 28, padding: "3px 10px", fontSize: 12, borderRadius: 999 }}
                onClick={() => setPreviewRepairId(null)}
              >
                Exit Preview
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {policePing && policeOverlay?.active && (
            <div
              className="frosted-pill"
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span className="badge-simulated">Simulated Patrol #A9F2</span>
              <span>
                {policeOverlay.display_name ?? policeOverlay.corridor_segment ?? "Active Road"} ·{" "}
                {engineerView ? "0 Persistent IDs" : "No IDs stored"}
              </span>
            </div>
          )}

          {!firstHintDismissed && !selectedEdge && !visiblePoi && (
            <div
              className="frosted-pill map-first-tip"
              role="note"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "4px 6px 4px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-primary)",
              }}
            >
              <span>Tip: tap Major Flood to watch roads reroute, or tap any road to inspect it.</span>
              <button
                type="button"
                className="icon-btn"
                onClick={dismissFirstHint}
                aria-label="Dismiss tip"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact 4-Item Map Legend */}
      <div className="map-legend frosted-pill" aria-label="Map key">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="22" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="20" y2="5" stroke="#2c5e4f" strokeWidth="4" strokeLinecap="round" />
          </svg>
          Safe route
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="22" height="10" aria-hidden="true">
            <line
              x1="2"
              y1="5"
              x2="20"
              y2="5"
              stroke="#b86b35"
              strokeWidth="2.8"
              strokeDasharray="4 3"
            />
          </svg>
          Normal GPS
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="22" height="10" aria-hidden="true">
            <line
              x1="2"
              y1="5"
              x2="20"
              y2="5"
              stroke="#9a2c20"
              strokeWidth="3.5"
              strokeDasharray="3 2"
            />
          </svg>
          Blocked
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "1px 5px",
              borderRadius: 999,
              background: "#9a2c20",
              color: "#fcfbf8",
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.02em",
            }}
          >
            H/S/M
          </span>
          Places
        </span>
      </div>

      {/* Compact Map Layers icon button floating right below zoom controls */}
      {!webglFailed && (
        <div
          style={{
            position: "absolute",
            top: 126,
            right: 14,
            zIndex: 18,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
          }}
        >
          <button
            type="button"
            className="frosted-pill"
            onClick={() => setLayersOpen((prev) => !prev)}
            aria-expanded={layersOpen}
            aria-label="Map layers"
            title="Map layers"
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: layersOpen ? "var(--accent-sage)" : "var(--text-primary)",
              borderColor: layersOpen ? "var(--accent-sage)" : undefined,
              padding: 0,
            }}
          >
            <Layers size={16} />
          </button>
          {layersOpen && (
            <div
              className="frosted-panel"
              role="region"
              aria-label="Map layer toggles"
              style={{
                width: 196,
                borderRadius: 14,
                padding: 10,
                display: "flex",
                flexDirection: "column",
                gap: 7,
                fontSize: 12.5,
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-secondary)" }}>
                Map Layers
              </div>
              {(
                [
                  ["unlit", "Dark streets"],
                  ["stairs", "Stairs"],
                  ["transit", "Bus & metro"],
                  ["disrupted", "Blocked roads"],
                  ["naive", "Normal GPS"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    cursor: "pointer",
                    minHeight: 24,
                  }}
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compact Expandable Bottom-Right Operational Pill (ER Pre-Alert + #1 Repair ROI) */}
      <div
        className="console-right-stack"
        style={{ width: "auto", maxWidth: 300, alignItems: "flex-end" }}
      >
        {opsOpen && (
          <div
            className="frosted-panel"
            style={{
              width: 276,
              maxWidth: "calc(100vw - 28px)",
              borderRadius: 16,
              padding: 12,
              fontSize: 13,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div>
              <span className="badge-simulated">Simulated ER Pre-Alert</span>
              <div style={{ marginTop: 6, fontWeight: 700 }}>
                {erHospitalLabel} · {erEtaText}
              </div>
            </div>

            {topRoi ? (
              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
                <span className="badge-simulated">Simulated #1 Repair ROI</span>
                <div style={{ marginTop: 6, fontWeight: 700 }}>
                  {topRoi.display_name}{" "}
                  {topRoi.delta_access_pp > 0
                    ? `helps +${topRoi.delta_access_pp}% more people`
                    : topRoi.delta_access_pp < 0
                      ? `changes access by ${topRoi.delta_access_pp}%`
                      : "no net access change (0%)"}
                  {engineerView ? ` (${formatSignedPp(topRoi.delta_access_pp)}pp)` : ""}
                </div>
                <button
                  type="button"
                  className={`btn ${previewRepairId === topRoi.repair_id ? "btn-primary" : ""}`}
                  style={{
                    width: "100%",
                    marginTop: 8,
                    padding: "6px 10px",
                    fontSize: 12.5,
                    borderRadius: 10,
                  }}
                  onClick={() =>
                    setPreviewRepairId(
                      previewRepairId === topRoi.repair_id ? null : topRoi.repair_id
                    )
                  }
                >
                  {previewRepairId === topRoi.repair_id ? "Exit Preview" : "Preview Repair"}
                </button>
              </div>
            ) : previewRepairId !== null ? (
              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
                <span className="badge-simulated">Repair Preview Active</span>
                <div style={{ marginTop: 6, fontWeight: 700 }}>
                  Previewing repair: {activeRepairName}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{
                    width: "100%",
                    marginTop: 8,
                    padding: "6px 10px",
                    fontSize: 12.5,
                    borderRadius: 10,
                  }}
                  onClick={() => setPreviewRepairId(null)}
                >
                  Exit Preview
                </button>
              </div>
            ) : null}
          </div>
        )}

        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          {previewRepairId !== null && !opsOpen && (
            <button
              type="button"
              className="btn btn-primary frosted-pill"
              style={{ minHeight: 34, padding: "5px 12px", fontSize: 12, borderRadius: 999 }}
              onClick={() => setPreviewRepairId(null)}
            >
              Exit Preview
            </button>
          )}
          <button
            type="button"
            className="frosted-pill"
            onClick={() => setOpsOpen((prev) => !prev)}
            aria-expanded={opsOpen}
            aria-label="Simulated emergency and repair insights"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              minHeight: 34,
              padding: "6px 12px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              color: "var(--text-primary)",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <span>
              This Trip: {erEtaCompact}
              {topRoi ? ` · #1 Fix: ${formatSignedPp(topRoi.delta_access_pp)}%` : ""}
            </span>
            {opsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      <EdgeClickPopover />

      {/* Live Start-Point + Moving Travel Mode Marker (Walk / Bike / Scooty / Car) */}
      {!webglFailed && mapLoaded && activeRouteCoords.length >= 2 && (
        <div
          style={{
            position: "absolute",
            left: 16,
            bottom: 54,
            zIndex: 14,
            width: 310,
            maxWidth: "calc(100% - 32px)",
          }}
        >
          <TravelModeTracker
            routeCoords={activeRouteCoords}
            map={mapRef.current}
            maplibreglRef={maplibregl}
            destinationLabel={destPlain}
            initialMode={savedMode}
            onModeChange={(m) => {
              try {
                sessionStorage.setItem("pr_travel_mode", m);
              } catch {
                // ignore storage errors
              }
            }}
          />
        </div>
      )}

      {!selectedEdge && visiblePoi && (
        <div className="edge-popover frosted-panel" role="region" aria-label="Place details">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>
                {visiblePoi.type === "hospital"
                  ? "Hospital (H)"
                  : visiblePoi.type === "school"
                    ? "School (S)"
                    : "Market (M)"}
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{visiblePoi.name}</div>
              {visiblePoi.erCapacity ? (
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                  Emergency capacity: {visiblePoi.erCapacity} beds
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSelectedPoi(null)}
              aria-label="Close place details"
            >
              <X size={16} />
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: "100%", marginTop: 12 }}
            onClick={() => {
              setQueryKind("custom_od");
              setDestinationId(visiblePoi.id);
              setSelectedPoi(null);
            }}
          >
            <Navigation size={15} /> Route Here
          </button>
        </div>
      )}
    </div>
  );
};
