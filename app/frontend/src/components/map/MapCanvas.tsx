import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ChevronDown, ChevronUp, Layers, Navigation, Route, Wrench, X } from "lucide-react";
import { splitBaseGeoJson } from "../../api/client";
import { useApp } from "../../state/AppContext";
import { resolveActiveRouteView } from "../../utils/activeRoute";
import {
  computeCorridorBounds,
  computeRouteAlerts,
  indexCorridorLines,
  type CorridorLineIndex,
} from "../../utils/routeAlerts";
import type {
  BaseMapResponse,
  GeoJsonCorridorProps,
  GeoJsonFeatureCollection,
  SimulateResponse,
} from "../../types/api";
import {
  cityShortLabel,
  cleanPoiName,
  cleanWardZoneName,
  formatBusLinkLabel,
  formatPoiTypeLabel,
} from "../../utils/plainLabels";
import { EdgeClickPopover } from "./EdgeClickPopover";
import { RouteHazardBanner } from "./RouteHazardBanner";
import { SvgFallbackMap } from "./SvgFallbackMap";
import {
  TravelModeTracker,
  haversineMeters,
} from "./TravelModeTracker";

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const DEFAULT_CENTER: [number, number] = [77.58, 12.96];
const BASEMAP_FAIL_THRESHOLD = 5;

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

function makeAlertIconImage(
  kind: "unverified" | "caution" | "blocked",
  dusk: boolean
): ImageData | null {
  if (typeof document === "undefined") return null;
  const cssSize = kind === "unverified" ? 20 : 22;
  const scale = 2;
  const size = cssSize * scale;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, cssSize, cssSize);
  const c = cssSize / 2;

  if (kind === "blocked") {
    ctx.beginPath();
    ctx.moveTo(c, 1.5);
    ctx.lineTo(cssSize - 1.5, c);
    ctx.lineTo(c, cssSize - 1.5);
    ctx.lineTo(1.5, c);
    ctx.closePath();
    ctx.fillStyle = "#b51f24";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = "#fcfbf8";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 12px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("×", c, c + 0.5);
  } else if (kind === "caution") {
    ctx.beginPath();
    ctx.moveTo(c, 2);
    ctx.lineTo(cssSize - 2, cssSize - 2.5);
    ctx.lineTo(2, cssSize - 2.5);
    ctx.closePath();
    ctx.lineJoin = "round";
    ctx.fillStyle = "#eab308";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#7a5200";
    ctx.stroke();
    ctx.fillStyle = "#181b1e";
    ctx.font = "800 12px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", c, c + 2);
  } else {
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, Math.PI * 2);
    ctx.fillStyle = dusk ? "#2d2616" : "#fef3c7";
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = dusk ? "#f4c95d" : "#7a5200";
    ctx.stroke();
    ctx.fillStyle = dusk ? "#f4c95d" : "#181b1e";
    ctx.font = "800 11px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("i", c, c + 0.5);
  }

  return ctx.getImageData(0, 0, size, size);
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(trimmed + ellipsis).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.trimEnd() + ellipsis;
}

function makeTextLabelImage(text: string, dusk: boolean, bold = false): ImageData | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = `${bold ? 700 : 600} 22px 'Plus Jakarta Sans', system-ui, sans-serif`;
  ctx.font = font;
  const displayText = truncateTextToWidth(ctx, text, 320);
  const measured = Math.ceil(ctx.measureText(displayText).width);
  const w = Math.max(24, Math.min(348, measured + 18));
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
  ctx2.strokeStyle = dusk ? "rgba(27, 32, 40, 0.92)" : "rgba(252, 251, 248, 0.94)";
  ctx2.strokeText(displayText, w / 2, h / 2);
  ctx2.fillStyle = dusk ? "#e2e8f0" : "#181b1e";
  ctx2.fillText(displayText, w / 2, h / 2);
  return ctx2.getImageData(0, 0, w, h);
}

function ensureMapImage(
  map: maplibregl.Map,
  id: string,
  img: ImageData | null,
  tracker?: Set<string>
): void {
  if (!img || map.hasImage(id)) return;
  map.addImage(id, img, { pixelRatio: 2 });
  tracker?.add(id);
}

function clearDynamicImages(map: maplibregl.Map, tracker: Set<string>): void {
  if (!map.style) {
    tracker.clear();
    return;
  }
  for (const id of tracker) {
    if (map.hasImage(id)) {
      map.removeImage(id);
    }
  }
  tracker.clear();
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

function extractRouteEndpoints(fc: GeoJSON.FeatureCollection | null | undefined): {
  start: [number, number] | null;
  end: [number, number] | null;
  bounds: maplibregl.LngLatBoundsLike | null;
} {
  if (!fc || !Array.isArray(fc.features) || fc.features.length === 0) {
    return { start: null, end: null, bounds: null };
  }
  let start: [number, number] | null = null;
  let end: [number, number] | null = null;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const visit = (pt: number[]) => {
    if (pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return;
    if (!start) start = [pt[0], pt[1]];
    end = [pt[0], pt[1]];
    if (pt[0] < minLon) minLon = pt[0];
    if (pt[0] > maxLon) maxLon = pt[0];
    if (pt[1] < minLat) minLat = pt[1];
    if (pt[1] > maxLat) maxLat = pt[1];
  };

  for (const f of fc.features) {
    const geom = f.geometry;
    if (!geom) continue;
    if (geom.type === "LineString") {
      for (const pt of geom.coordinates) visit(pt);
    } else if (geom.type === "MultiLineString") {
      for (const line of geom.coordinates) {
        for (const pt of line) visit(pt);
      }
    }
  }
  if (!Number.isFinite(minLon)) return { start: null, end: null, bounds: null };
  return {
    start,
    end,
    bounds: [
      [minLon, minLat],
      [maxLon, maxLat],
    ],
  };
}

const CLEARABLE_SOURCES = [
  "corridors",
  "wards",
  "pois",
  "ward-labels",
  "pilot-context",
  "active-route",
  "active-route-fallback",
  "active-route-modes",
  "active-route-stops",
  "selected-step",
  "focused-corridor",
  "route-alerts",
  "naive-route",
  "disrupted-edges",
  "route-pins",
] as const;

function clearAllMapSources(map: maplibregl.Map): void {
  if (map.getSource("corridors")) map.removeFeatureState({ source: "corridors" });
  if (map.getSource("wards")) map.removeFeatureState({ source: "wards" });
  for (const id of CLEARABLE_SOURCES) {
    const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    src?.setData(EMPTY_FC);
  }
}

type TransitKind = "bus" | "metro_p" | "metro_g" | "metro_y" | "metro_pk" | "walk";

function isTransitWalkId(corridorId: string): boolean {
  return (
    corridorId.startsWith("GTFS_ACCESS_") ||
    corridorId.startsWith("OSM_BUS_STOP_") ||
    corridorId.startsWith("GTFS_XFER_")
  );
}

function classifyTransitKind(
  corridorId: string,
  displayName?: string,
  mode?: string
): TransitKind {
  if (mode === "gtfs_board" || mode === "gtfs_alight" || isTransitWalkId(corridorId)) {
    return "walk";
  }
  const dn = displayName ?? "";
  if (dn.startsWith("Metro Link:")) {
    const code = dn.slice("Metro Link:".length).trim();
    if (code === "P") return "metro_p";
    if (code === "G") return "metro_g";
    if (code === "Y") return "metro_y";
    if (code === "Pk") return "metro_pk";
  }
  return "bus";
}

function buildTransitLineColorExpr(isDusk: boolean): maplibregl.ExpressionSpecification {
  return [
    "match",
    ["get", "transit_kind"],
    "metro_p",
    isDusk ? "#c084fc" : "#92278E",
    "metro_g",
    isDusk ? "#4CAF47" : "#237a2b",
    "metro_y",
    "#E2B100",
    "metro_pk",
    "#E4317F",
    "walk",
    isDusk ? "#cbd5e1" : "#475569",
    isDusk ? "#38bdf8" : "#006fc4",
  ];
}

function buildBgMetroColorExpr(isDusk: boolean): maplibregl.ExpressionSpecification {
  return [
    "match",
    ["get", "name"],
    "Metro Link: P",
    isDusk ? "#c084fc" : "#92278E",
    "Metro Link: G",
    isDusk ? "#4CAF47" : "#237a2b",
    "Metro Link: Y",
    "#E2B100",
    "Metro Link: Pk",
    "#E4317F",
    isDusk ? "#c084fc" : "#92278E",
  ];
}

function buildBgBusColorExpr(isDusk: boolean): maplibregl.ExpressionSpecification {
  return [
    "case",
    [
      "any",
      ["==", ["slice", ["get", "id"], 0, 12], "GTFS_ACCESS_"],
      ["==", ["slice", ["get", "id"], 0, 13], "OSM_BUS_STOP_"],
      ["==", ["slice", ["get", "id"], 0, 10], "GTFS_XFER_"],
    ],
    isDusk ? "#94a3b8" : "#64748b",
    isDusk ? "#38bdf8" : "#006fc4",
  ];
}

const BG_BUS_FILTER: maplibregl.FilterSpecification = [
  "all",
  ["==", ["get", "mode"], "bus"],
  ["!=", ["slice", ["get", "name"], 0, 11], "Metro Link:"],
];

const BG_METRO_FILTER: maplibregl.FilterSpecification = [
  "all",
  ["==", ["get", "mode"], "bus"],
  ["==", ["slice", ["get", "name"], 0, 11], "Metro Link:"],
];

function sharedEndpoint(
  a: GeoJSON.Position,
  b: GeoJSON.Position
): GeoJSON.Position | null {
  return haversineMeters([a[0], a[1]], [b[0], b[1]]) <= 5.0 ? a : null;
}

function findSharedVertex(
  prevCoords: GeoJSON.Position[],
  curCoords: GeoJSON.Position[]
): GeoJSON.Position | null {
  if (prevCoords.length < 2 || curCoords.length < 2) return null;
  const pEnds = [prevCoords[0], prevCoords[prevCoords.length - 1]];
  const cEnds = [curCoords[0], curCoords[curCoords.length - 1]];
  for (const pa of pEnds) {
    for (const cb of cEnds) {
      const hit = sharedEndpoint(pa, cb);
      if (hit) return hit;
    }
  }
  return null;
}

function isRideStepMode(mode: string): boolean {
  return mode === "gtfs_ride" || mode === "osm_bus";
}

function buildActiveRouteOverlay(
  steps: ReadonlyArray<{
    corridor_id: string;
    display_name: string;
    mode: string;
    segment_coords?: ReadonlyArray<ReadonlyArray<number>> | null;
  }>,
  corridorCoords: Map<string, GeoJSON.Position[]>
): { modeFc: GeoJSON.FeatureCollection; stopFc: GeoJSON.FeatureCollection; hasTransit: boolean } {
  const modeFeatures: GeoJSON.Feature[] = [];
  const stopFeatures: GeoJSON.Feature[] = [];
  const seenStops = new Set<string>();
  let hasTransit = false;
  const resolveCoords = (
    s: {
      corridor_id: string;
      segment_coords?: ReadonlyArray<ReadonlyArray<number>> | null;
    }
  ): GeoJSON.Position[] | undefined => {
    if (s.segment_coords && s.segment_coords.length >= 2) {
      return s.segment_coords as GeoJSON.Position[];
    }
    return corridorCoords.get(s.corridor_id);
  };

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const coords = resolveCoords(step);
    if (!coords || coords.length < 2) continue;

    if (
      step.mode === "gtfs_ride" ||
      step.mode === "osm_bus" ||
      step.mode === "gtfs_board" ||
      step.mode === "gtfs_alight" ||
      isTransitWalkId(step.corridor_id)
    ) {
      hasTransit = true;
      modeFeatures.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: coords },
        properties: {
          transit_kind: classifyTransitKind(step.corridor_id, step.display_name, step.mode),
        },
      });
    }

    if (i === 0) continue;
    const prev = steps[i - 1];
    const prevCoords = resolveCoords(prev);
    if (!prevCoords) continue;

    const prevRide = isRideStepMode(prev.mode);
    const curRide = isRideStepMode(step.mode);
    let dotKind: TransitKind | null = null;
    if (!prevRide && curRide) {
      dotKind = classifyTransitKind(step.corridor_id, step.display_name, step.mode);
    } else if (prevRide && curRide && prev.display_name !== step.display_name) {
      dotKind = classifyTransitKind(step.corridor_id, step.display_name, step.mode);
    } else if (prevRide && !curRide) {
      dotKind = classifyTransitKind(prev.corridor_id, prev.display_name, prev.mode);
    }
    if (!dotKind) continue;

    const pt = findSharedVertex(prevCoords, coords);
    if (!pt) continue;
    const key = `${pt[0].toFixed(5)},${pt[1].toFixed(5)}`;
    if (seenStops.has(key)) continue;
    seenStops.add(key);
    stopFeatures.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: pt },
      properties: { transit_kind: dotKind },
    });
  }

  return {
    modeFc: { type: "FeatureCollection", features: modeFeatures },
    stopFc: { type: "FeatureCollection", features: stopFeatures },
    hasTransit,
  };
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
  if (!map.getLayer("osm-basemap-layer")) return;
  if (failed) {
    map.setPaintProperty("osm-basemap-layer", "raster-opacity", 0);
    return;
  }
  if (dusk) {
    map.setPaintProperty("osm-basemap-layer", "raster-brightness-max", 0.34);
    map.setPaintProperty("osm-basemap-layer", "raster-brightness-min", 0.03);
    map.setPaintProperty("osm-basemap-layer", "raster-saturation", -0.82);
    map.setPaintProperty("osm-basemap-layer", "raster-contrast", 0.25);
    map.setPaintProperty("osm-basemap-layer", "raster-opacity", 0.50);
  } else {
    map.setPaintProperty("osm-basemap-layer", "raster-brightness-max", 1);
    map.setPaintProperty("osm-basemap-layer", "raster-brightness-min", 0.08);
    map.setPaintProperty("osm-basemap-layer", "raster-saturation", -0.62);
    map.setPaintProperty("osm-basemap-layer", "raster-contrast", -0.15);
    map.setPaintProperty("osm-basemap-layer", "raster-opacity", 0.55);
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
        ["boolean", ["feature-state", "repaired"], false],
        2.4,
        isBlocked,
        1.5,
        ["boolean", ["feature-state", "caution"], false],
        1.9,
        0.8,
      ],
      13,
      [
        "case",
        ["boolean", ["feature-state", "repaired"], false],
        2.8,
        isBlocked,
        1.8,
        ["boolean", ["feature-state", "caution"], false],
        2.2,
        1.1,
      ],
      15,
      [
        "case",
        ["boolean", ["feature-state", "repaired"], false],
        3.2,
        isBlocked,
        2.1,
        ["boolean", ["feature-state", "caution"], false],
        2.6,
        1.4,
      ],
    ];
  }
  return [
    "case",
    ["boolean", ["feature-state", "repaired"], false],
    3.0,
    isBlocked,
    2.1,
    ["boolean", ["feature-state", "caution"], false],
    2.6,
    2.1,
  ];
}

function buildCorridorOpacityExpr(
  dusk: boolean,
  roadOnly: boolean,
  large: boolean,
  showBlocked = true
): maplibregl.ExpressionSpecification {
  const baseOpacity = large ? (dusk ? 0.34 : 0.24) : 0.8;
  const busOpacity = roadOnly ? 0 : large ? (dusk ? 0.14 : 0.1) : 0.8;
  const isBlocked = showBlocked
    ? (["boolean", ["feature-state", "blocked"], false] as maplibregl.ExpressionSpecification)
    : false;
  return [
    "case",
    ["boolean", ["feature-state", "repaired"], false],
    0.88,
    isBlocked,
    large ? 0.42 : 0.55,
    ["boolean", ["feature-state", "caution"], false],
    0.72,
    ["==", ["get", "mode"], "bus"],
    busOpacity,
    baseOpacity,
  ];
}

function buildWardLabelCollection(
  map: maplibregl.Map,
  baseMap: BaseMapResponse,
  wardsFc: GeoJsonFeatureCollection,
  imageTracker: Set<string>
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
    const label = cleanWardZoneName(w.ward_name);
    const imageDay = `ward-day-${cityId}-${w.ward_id}`;
    const imageDusk = `ward-dusk-${cityId}-${w.ward_id}`;
    ensureMapImage(map, imageDay, makeTextLabelImage(label, false, true), imageTracker);
    ensureMapImage(map, imageDusk, makeTextLabelImage(label, true, true), imageTracker);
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
  poisFc: GeoJsonFeatureCollection,
  imageTracker: Set<string>
): GeoJSON.FeatureCollection {
  const isPilot = cityId === "synthetic_pilot";
  const features: GeoJSON.Feature[] = poisFc.features.map((f) => {
    const id = String(f.properties.poi_id ?? f.id);
    const name = cleanPoiName(String(f.properties.poi_name ?? f.properties.name ?? id));
    const labelDay = `poi-name-day-${cityId}-${id}`;
    const labelDusk = `poi-name-dusk-${cityId}-${id}`;
    ensureMapImage(map, labelDay, makeTextLabelImage(name, false, false), imageTracker);
    ensureMapImage(map, labelDusk, makeTextLabelImage(name, true, false), imageTracker);
    return {
      type: "Feature",
      id: `${cityId}-${id}`,
      geometry: f.geometry as unknown as GeoJSON.Geometry,
      properties: {
        ...f.properties,
        id,
        poi_name: name,
        city_id: cityId,
        is_pilot: isPilot,
        labelDay,
        labelDusk,
      },
    };
  });
  return { type: "FeatureCollection", features };
}

function polylineLengthMeters(coords: [number, number][]): number {
  let total = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    total += haversineMeters(coords[i], coords[i + 1]);
  }
  return total;
}

/**
 * Extracts a single continuous [lng, lat] route polyline from GeoJSON.
 * Stitches segments only when endpoints are within ~50m so the marker
 * never teleports across disconnected corridors (and returns [] on city_sweep).
 */
function extractSingleContinuousRoute(
  fc: GeoJSON.FeatureCollection | null | undefined,
  maxGapMeters = 50
): [number, number][] {
  if (!fc || !Array.isArray(fc.features) || fc.features.length === 0) return [];

  const segments: [number, number][][] = [];
  const pushLine = (raw: unknown) => {
    if (!Array.isArray(raw)) return;
    const line: [number, number][] = [];
    for (const pt of raw) {
      if (
        Array.isArray(pt) &&
        pt.length >= 2 &&
        typeof pt[0] === "number" &&
        typeof pt[1] === "number" &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
      ) {
        const prev = line[line.length - 1];
        if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
          line.push([pt[0], pt[1]]);
        }
      }
    }
    if (line.length >= 2) segments.push(line);
  };

  for (const f of fc.features) {
    const geom = f?.geometry;
    if (!geom) continue;
    if (geom.type === "LineString") {
      pushLine(geom.coordinates);
    } else if (geom.type === "MultiLineString") {
      for (const line of geom.coordinates) pushLine(line);
    }
  }

  if (segments.length === 0) return [];
  if (segments.length === 1) return segments[0];

  const remaining = segments.slice();
  const chains: [number, number][][] = [];

  while (remaining.length > 0) {
    const chain = remaining.shift()!.slice();
    let extended = true;
    while (extended) {
      extended = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestMode: "append" | "append-rev" | "prepend" | "prepend-rev" = "append";
      let bestGap = maxGapMeters;

      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i];
        const segStart = seg[0];
        const segEnd = seg[seg.length - 1];

        const dTailStart = haversineMeters(tail, segStart);
        if (dTailStart <= bestGap) {
          bestGap = dTailStart;
          bestIdx = i;
          bestMode = "append";
        }
        const dTailEnd = haversineMeters(tail, segEnd);
        if (dTailEnd <= bestGap) {
          bestGap = dTailEnd;
          bestIdx = i;
          bestMode = "append-rev";
        }
        const dHeadEnd = haversineMeters(head, segEnd);
        if (dHeadEnd <= bestGap) {
          bestGap = dHeadEnd;
          bestIdx = i;
          bestMode = "prepend";
        }
        const dHeadStart = haversineMeters(head, segStart);
        if (dHeadStart <= bestGap) {
          bestGap = dHeadStart;
          bestIdx = i;
          bestMode = "prepend-rev";
        }
      }

      if (bestIdx >= 0) {
        const picked = remaining.splice(bestIdx, 1)[0];
        const oriented =
          bestMode === "append-rev" || bestMode === "prepend-rev"
            ? picked.slice().reverse()
            : picked;
        if (bestMode === "append" || bestMode === "append-rev") {
          const skip =
            chain[chain.length - 1][0] === oriented[0][0] &&
            chain[chain.length - 1][1] === oriented[0][1]
              ? 1
              : 0;
          chain.push(...oriented.slice(skip));
        } else {
          const endIdx =
            oriented[oriented.length - 1][0] === chain[0][0] &&
            oriented[oriented.length - 1][1] === chain[0][1]
              ? oriented.length - 1
              : oriented.length;
          chain.unshift(...oriented.slice(0, endIdx));
        }
        extended = true;
      }
    }
    chains.push(chain);
  }

  let longest = chains[0];
  let longestLen = polylineLengthMeters(longest);
  for (let i = 1; i < chains.length; i++) {
    const len = polylineLengthMeters(chains[i]);
    if (len > longestLen) {
      longest = chains[i];
      longestLen = len;
    }
  }
  return longest;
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
      "#34d399",
      isBlocked,
      "#f46b6e",
      ["boolean", ["feature-state", "caution"], false],
      "#f59e0b",
      ["==", ["get", "lit"], true],
      "#f4c95d",
      "#546475",
    ];
  }
  return [
    "case",
    ["boolean", ["feature-state", "repaired"], false],
    "#137a55",
    isBlocked,
    "#b51f24",
    ["boolean", ["feature-state", "caution"], false],
    "#eab308",
    ["==", ["get", "mode"], "bus"],
    "#7c3aed",
    ["==", ["get", "mode"], "bridge"],
    "#7b5836",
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
    setShowNaiveOverlay,
    previewRepairId,
    setPreviewRepairId,
    selectedEdge,
    setSelectedEdge,
    focusedCorridor,
    clearFocusedCorridor,
    practiceFaultsByCity,
    activeFallbackOptionId,
    selectedStepCoords,
    clearSelectedStep,
    stepsDrawerOpen,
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
    travelMode,
    setTravelMode,
    trackerOpen,
    setTrackerOpen,
  } = useApp();

  const isDusk = policyMode === "safe_lit";
  const isLargeGraph =
    cityId !== "synthetic_pilot" || (baseMap?.corridors_total ?? 0) > 500;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedCityRef = useRef<string | null>(null);
  const loadedGeoJsonRef = useRef<GeoJsonFeatureCollection | null>(null);
  const corridorCoordsRef = useRef<Map<string, GeoJSON.Position[]>>(new Map());
  const corridorLineIndexRef = useRef<CorridorLineIndex>({ linesById: new Map() });
  const corridorPropsRef = useRef<Map<string, GeoJsonCorridorProps>>(new Map());
  const baseMapRef = useRef<BaseMapResponse | null>(baseMap);
  const dynamicImagesRef = useRef<Set<string>>(new Set());
  const lastFitKeyRef = useRef<string | null>(null);
  const lastRouteInputKeyRef = useRef<string | null>(null);
  const lastRouteSimRef = useRef<SimulateResponse | null>(null);
  const pendingFocusRef = useRef<string | null>(null);
  const lastZoomedFocusReqRef = useRef<number | null>(null);
  const focusSuppressedFitKeyRef = useRef<string | null>(null);
  const focusedCorridorRef = useRef<{ corridorId: string; requestId: number } | null>(focusedCorridor);
  const isDuskRef = useRef<boolean>(isDusk);
  const basemapFailedRef = useRef<boolean>(false);
  const basemapFailCountRef = useRef<number>(0);
  const layersBtnRef = useRef<HTMLButtonElement | null>(null);
  const opsBtnRef = useRef<HTMLButtonElement | null>(null);
  const trackerBtnRef = useRef<HTMLButtonElement | null>(null);

  const initialCenter: [number, number] =
    baseMap?.center && baseMap.center.length >= 2
      ? [baseMap.center[0], baseMap.center[1]]
      : DEFAULT_CENTER;
  const initialViewRef = useRef<{ center: [number, number]; zoom: number }>({
    center: initialCenter,
    zoom: baseMap?.zoom ?? 12.6,
  });

  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [webglFailed, setWebglFailed] = useState<boolean>(detectWebglUnsupported);
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  const [opsOpen, setOpsOpen] = useState<boolean>(false);
  const [geoVersion, setGeoVersion] = useState<number>(0);
  const [focusMissingMsg, setFocusMissingMsg] = useState<string | null>(null);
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
    transit: false,
    disrupted: true,
  });

  useEffect(() => {
    isDuskRef.current = isDusk;
  }, [isDusk]);

  useEffect(() => {
    baseMapRef.current = baseMap;
  }, [baseMap]);

  useEffect(() => {
    focusedCorridorRef.current = focusedCorridor;
  }, [focusedCorridor]);

  useEffect(() => {
    if (!visiblePoi && !layersOpen && !opsOpen && !trackerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        if (layersOpen) {
          setLayersOpen(false);
          layersBtnRef.current?.focus();
        } else if (trackerOpen) {
          setTrackerOpen(false);
          trackerBtnRef.current?.focus();
        } else if (opsOpen) {
          setOpsOpen(false);
          opsBtnRef.current?.focus();
        } else {
          setSelectedPoi(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visiblePoi, layersOpen, opsOpen, trackerOpen, setTrackerOpen]);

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
              paint: { "background-color": isDuskRef.current ? "#1b2028" : "#f5f1ea" },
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
        if (srcId === "osm-basemap" || msg.includes("openstreetmap.org") || msg.includes("osm-basemap")) {
          basemapFailCountRef.current += 1;
          if (!basemapFailedRef.current && basemapFailCountRef.current >= BASEMAP_FAIL_THRESHOLD) {
            basemapFailedRef.current = true;
            if (map.getLayer("osm-basemap-layer")) {
              map.setPaintProperty("osm-basemap-layer", "raster-opacity", 0);
            }
          }
        }
      });

      map.on("sourcedata", (ev) => {
        if (ev.sourceId === "osm-basemap" && ev.isSourceLoaded && ev.tile) {
          basemapFailCountRef.current = 0;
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

        // Keyless muted OpenStreetMap raster basemap with automatic offline cream fallback
        map.addSource("osm-basemap", {
          type: "raster",
          tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
          tileSize: 256,
          maxzoom: 19,
        });
        map.addLayer({
          id: "osm-basemap-layer",
          type: "raster",
          source: "osm-basemap",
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
          map.setPaintProperty("osm-basemap-layer", "raster-opacity", 0);
        }

        ensureMapImage(map, "poi-letter-hospital", makePoiLetterImage("H"));
        ensureMapImage(map, "poi-letter-school", makePoiLetterImage("S"));
        ensureMapImage(map, "poi-letter-market", makePoiLetterImage("M"));
        ensureMapImage(map, "pin-letter-a", makePoiLetterImage("A"));
        ensureMapImage(map, "pin-letter-b", makePoiLetterImage("B"));
        for (const [id, kind, dusk] of [
          ["alert-unverified-day", "unverified", false],
          ["alert-unverified-dusk", "unverified", true],
          ["alert-caution-day", "caution", false],
          ["alert-caution-dusk", "caution", true],
          ["alert-blocked-day", "blocked", false],
          ["alert-blocked-dusk", "blocked", true],
        ] as const) {
          if (!map.hasImage(id)) {
            const img = makeAlertIconImage(kind, dusk);
            if (img) map.addImage(id, img, { pixelRatio: 2 });
          }
        }

        // Non-data subtle park/river context (only populated for synthetic_pilot)
        map.addSource("pilot-context", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "pilot-river",
          type: "line",
          source: "pilot-context",
          filter: ["==", ["get", "kind"], "river"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isDuskRef.current ? "#243844" : "#cee1ea",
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
            "fill-color": isDuskRef.current ? "#2b3d3b" : "#d8e6d9",
            "fill-opacity": 0.72,
          },
        });

        // Ward polygons (soft tint so road network stays readable)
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
              isDuskRef.current ? "#f472b6" : "#c21875",
              isDuskRef.current ? "#31404f" : "#e4ddd0",
            ],
            "fill-opacity": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              0.12,
              0.1,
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
              isDuskRef.current ? "#f472b6" : "#c21875",
              isDuskRef.current ? "#4b5d70" : "#c4bba8",
            ],
            "line-width": 1.1,
            "line-opacity": 0.55,
          },
        });

        // Primary base corridor graph (updated via setFeatureState only)
        map.addSource("corridors", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        map.addLayer({
          id: "corridors-unlit",
          type: "line",
          source: "corridors",
          minzoom: 12.2,
          filter: ["all", ["!=", ["get", "mode"], "bus"], ["==", ["get", "lit"], false]],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 1.6,
            "line-color": isDuskRef.current ? "#94a3b8" : "#1b2028",
            "line-dasharray": [2, 2.5],
            "line-opacity": 0.12,
          },
        });

        map.addLayer({
          id: "corridors-stairs",
          type: "line",
          source: "corridors",
          minzoom: 12.4,
          filter: ["all", ["!=", ["get", "mode"], "bus"], ["==", ["get", "step_free"], false]],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 1.8,
            "line-color": "#eb6a00",
            "line-dasharray": [1.5, 2.5],
            "line-opacity": 0.15,
          },
        });

        map.addLayer({
          id: "corridors-transit-bus",
          type: "line",
          source: "corridors",
          filter: BG_BUS_FILTER,
          layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 1.6,
            "line-color": buildBgBusColorExpr(isDuskRef.current),
            "line-dasharray": [3, 3],
            "line-opacity": 0.42,
          },
        });

        map.addLayer({
          id: "corridors-transit-metro",
          type: "line",
          source: "corridors",
          filter: BG_METRO_FILTER,
          layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 2.6,
            "line-color": buildBgMetroColorExpr(isDuskRef.current),
            "line-opacity": 0.85,
          },
        });

        map.addLayer({
          id: "corridors-line",
          type: "line",
          source: "corridors",
          filter: ["!=", ["get", "mode"], "bus"],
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
          filter: ["!=", ["get", "mode"], "bus"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": isCoarsePointer ? 24 : 20,
            "line-opacity": 0,
            "line-color": "#000000",
          },
        });

        // Tiny separate overlay sources (fast updates)
        map.addSource("active-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("active-route-fallback", { type: "geojson", data: EMPTY_FC });
        map.addSource("active-route-modes", { type: "geojson", data: EMPTY_FC });
        map.addSource("active-route-stops", { type: "geojson", data: EMPTY_FC });
        map.addSource("selected-step", { type: "geojson", data: EMPTY_FC });
        map.addSource("naive-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("disrupted-edges", { type: "geojson", data: EMPTY_FC });
        map.addSource("route-pins", { type: "geojson", data: EMPTY_FC });

        map.addLayer({
          id: "disrupted-line",
          type: "line",
          source: "disrupted-edges",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 2.6,
            "line-color": isDuskRef.current ? "#f46b6e" : "#b51f24",
            "line-dasharray": [2, 2.5],
            "line-opacity": 0.85,
          },
        });

        // Subtle casing beneath Normal GPS dashed route for high contrast over cream/dusk roads
        map.addLayer({
          id: "naive-route-casing",
          type: "line",
          source: "naive-route",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 5.2,
            "line-color": isDuskRef.current ? "#1b2028" : "#fcfbf8",
            "line-opacity": 0.72,
          },
        });

        map.addLayer({
          id: "naive-route-line",
          type: "line",
          source: "naive-route",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 2.8,
            "line-color": isDuskRef.current ? "#f59e0b" : "#6e7175",
            "line-dasharray": [10, 6],
            "line-opacity": 0.92,
          },
        });

        map.addLayer({
          id: "active-route-halo",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": isDuskRef.current ? 10.5 : 9.5,
            "line-color": isDuskRef.current ? "#0f172a" : "#ffffff",
            "line-opacity": isDuskRef.current ? 0.65 : 0.96,
          },
        });

        map.addLayer({
          id: "active-route-line",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 5,
            "line-color": isDuskRef.current ? "#34d399" : "#137a55",
            "line-opacity": 1,
          },
        });

        // Multi-mode active-route legs (non-walk solid over neutral/dark casing)
        map.addLayer({
          id: "active-route-modes-casing",
          type: "line",
          source: "active-route-modes",
          filter: ["!=", ["get", "transit_kind"], "walk"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 8.0,
            "line-color": isDuskRef.current
              ? "#0f172a"
              : ["match", ["get", "transit_kind"], "metro_y", "#181b1e", "#fcfbf8"],
            "line-opacity": 0.96,
          },
        });

        map.addLayer({
          id: "active-route-modes-line",
          type: "line",
          source: "active-route-modes",
          filter: ["!=", ["get", "transit_kind"], "walk"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 5.2,
            "line-color": buildTransitLineColorExpr(isDuskRef.current),
            "line-opacity": 1,
          },
        });

        // Walk-access legs masked with opaque map-ground casing (zero green-caterpillar bleed)
        map.addLayer({
          id: "active-route-walk-casing",
          type: "line",
          source: "active-route-modes",
          filter: ["==", ["get", "transit_kind"], "walk"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 6.4,
            "line-color": isDuskRef.current ? "#1b2028" : "#f5f1ea",
            "line-opacity": 1,
          },
        });

        map.addLayer({
          id: "active-route-walk-line",
          type: "line",
          source: "active-route-modes",
          filter: ["==", ["get", "transit_kind"], "walk"],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 3.4,
            "line-color": isDuskRef.current ? "#cbd5e1" : "#475569",
            "line-dasharray": [1.2, 2.0],
            "line-opacity": 1,
          },
        });

        // Dedicated amber-dashed caution fallback route (never mutates active-route-line dasharray!)
        map.addLayer({
          id: "active-route-fallback-halo",
          type: "line",
          source: "active-route-fallback",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 10,
            "line-color": isDuskRef.current ? "#f59e0b" : "#fef3c7",
            "line-opacity": isDuskRef.current ? 0.32 : 0.88,
          },
        });

        map.addLayer({
          id: "active-route-fallback-dashed",
          type: "line",
          source: "active-route-fallback",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 5,
            "line-color": "#d97706",
            "line-dasharray": [4, 3],
            "line-opacity": 1,
          },
        });

        // Dedicated clicked turn-by-turn segment highlight (strictly below labels & POI pins)
        map.addLayer({
          id: "selected-step-halo",
          type: "line",
          source: "selected-step",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 16,
            "line-color": "#f59e0b",
            "line-opacity": 0.42,
          },
        });

        map.addLayer({
          id: "selected-step-line",
          type: "line",
          source: "selected-step",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 7,
            "line-color": "#111827",
            "line-opacity": 0.96,
          },
        });

        // Dedicated focused-corridor source (layer placed right below route-pins-circle so it pops above blue bus & blocked lines)
        map.addSource("focused-corridor", { type: "geojson", data: EMPTY_FC });

        // Ward centroid name labels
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
            "#b51f24",
            "school",
            "#006fc4",
            "market",
            "#7a5200",
            "#137a55",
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
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Active ER / destination highlight ring
        map.addLayer({
          id: "pois-active-ring",
          type: "circle",
          source: "pois",
          minzoom: 0,
          filter: ["==", ["get", "id"], "__none__"],
          paint: {
            "circle-radius": 15,
            "circle-color": isDuskRef.current ? "#34d399" : "#137a55",
            "circle-opacity": 0.24,
            "circle-stroke-width": 2.5,
            "circle-stroke-color": isDuskRef.current ? "#34d399" : "#137a55",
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

        // Always-on label for the active destination / nearest ER
        map.addLayer({
          id: "pois-active-label",
          type: "symbol",
          source: "pois",
          minzoom: 0,
          filter: ["==", ["get", "id"], "__none__"],
          layout: {
            "icon-image": ["get", isDuskRef.current ? "labelDusk" : "labelDay"],
            "icon-anchor": "top",
            "icon-offset": [0, 1.2],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        // Board / Transfer / Alight transit stop dots (below A/B pins)
        map.addLayer({
          id: "active-route-stops-circle",
          type: "circle",
          source: "active-route-stops",
          paint: {
            "circle-radius": 5.5,
            "circle-color": "#ffffff",
            "circle-stroke-width": 2.8,
            "circle-stroke-color": buildTransitLineColorExpr(isDuskRef.current),
            "circle-opacity": 1,
          },
        });

        // Path-scoped route alert icons (above ward labels & POIs, below A/B pins)
        map.addSource("route-alerts", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "route-alerts-icon",
          type: "symbol",
          source: "route-alerts",
          layout: {
            "icon-image": [
              "match",
              ["get", "status"],
              "EDGE_BLOCK",
              isDuskRef.current ? "alert-blocked-dusk" : "alert-blocked-day",
              "CAUTION",
              isDuskRef.current ? "alert-caution-dusk" : "alert-caution-day",
              isDuskRef.current ? "alert-unverified-dusk" : "alert-unverified-day",
            ],
            "icon-size": [
              "match",
              ["get", "relation"],
              "near_route",
              0.86,
              1.0,
            ],
            "symbol-sort-key": [
              "match",
              ["get", "status"],
              "EDGE_BLOCK",
              3,
              "CAUTION",
              2,
              1,
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });
        map.addLayer({
          id: "route-alerts-hit",
          type: "circle",
          source: "route-alerts",
          paint: {
            "circle-radius": isCoarsePointer ? 22 : 16,
            "circle-opacity": 0,
            "circle-stroke-opacity": 0,
          },
        });

        // Focused-corridor highlight (status-colored: red=closed/5+, amber=reported 1-4, green=open)
        // Placed strictly above blue bus dashed lines, route lines, and blocked lines; below A/B pins.
        map.addLayer({
          id: "focused-corridor-halo",
          type: "line",
          source: "focused-corridor",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 16,
            "line-color": isDuskRef.current ? "#34d399" : "#0f9f6e",
            "line-opacity": 0.34,
          },
        });
        map.addLayer({
          id: "focused-corridor-line",
          type: "line",
          source: "focused-corridor",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": 6.5,
            "line-color": isDuskRef.current ? "#34d399" : "#0f9f6e",
            "line-opacity": 0.98,
          },
        });

        // Route A -> B start/end pins
        map.addLayer({
          id: "route-pins-circle",
          type: "circle",
          source: "route-pins",
          paint: {
            "circle-radius": 10.5,
            "circle-color": ["match", ["get", "role"], "start", "#137a55", "#b51f24"],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#fcfbf8",
          },
        });

        map.addLayer({
          id: "route-pins-symbol",
          type: "symbol",
          source: "route-pins",
          layout: {
            "icon-image": ["match", ["get", "role"], "start", "pin-letter-a", "pin-letter-b"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        map.on("mouseenter", "corridors-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "corridors-hit", () => {
          map.getCanvas().style.cursor = "";
        });
        map.on("mouseenter", "route-alerts-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "route-alerts-hit", () => {
          map.getCanvas().style.cursor = "";
        });
        for (const layerId of [
          "pois-circle",
          "pois-symbol",
          "pois-primary-circle",
          "pois-primary-symbol",
        ]) {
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
          clearFocusedCorridor();
          setSelectedPoi({
            cityId: poiCityId,
            id,
            name: cleanPoiName(String(props.poi_name ?? props.name ?? id)),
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

        map.on("click", "route-alerts-hit", (e) => {
          if (
            map.queryRenderedFeatures(e.point, {
              layers: ["pois-circle", "pois-symbol", "pois-primary-circle", "pois-primary-symbol"],
            }).length > 0
          ) {
            return;
          }
          const feature = e.features?.[0];
          if (!feature) return;
          const id = String((feature.properties as Record<string, unknown> | undefined)?.corridor_id ?? "");
          if (!id) return;
          const props = corridorPropsRef.current.get(id);
          const meta = baseMapRef.current?.corridors.find((c) => c.corridor_id === id);
          const fault = baseMapRef.current?.active_faults.find((f) => f.corridor_id === id);
          setSelectedPoi(null);
          clearSelectedStep();
          setSelectedEdge({
            id,
            name: formatBusLinkLabel(
              String(props?.name ?? props?.display_name ?? meta?.display_name ?? fault?.display_name ?? `Road ${id}`)
            ),
            mode: props?.mode ?? props?.ui_mode ?? meta?.ui_mode ?? "road",
            lit: Boolean(props?.lit ?? meta?.lit ?? true),
            lit_source: props?.lit_source ?? meta?.lit_source ?? "highway_proxy",
            step_free: Boolean(props?.step_free ?? meta?.step_free ?? true),
            step_source: props?.step_source ?? meta?.step_source ?? "osm_tag",
            static_caution_tier: Number(props?.static_caution_tier ?? meta?.static_caution_tier ?? 0),
            dynamic_gate_tag: props?.dynamic_gate_tag ?? meta?.dynamic_gate_tag ?? null,
            default_fault_type: props?.default_fault_type ?? meta?.default_fault_type ?? fault?.category,
            repair_id: props?.repair_id ?? null,
          });
        });

        map.on("click", "corridors-hit", (e) => {
          if (
            map.queryRenderedFeatures(e.point, {
              layers: [
                "pois-circle",
                "pois-symbol",
                "pois-primary-circle",
                "pois-primary-symbol",
                "route-alerts-hit",
              ],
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
            name: formatBusLinkLabel(String(props.name ?? props.display_name ?? `Road ${id}`)),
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
      if (mapRef.current) {
        clearDynamicImages(mapRef.current, dynamicImagesRef.current);
        mapRef.current.remove();
        mapRef.current = null;
      }
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
      lastFitKeyRef.current = null;
      lastRouteInputKeyRef.current = null;
      lastRouteSimRef.current = null;
      setMapLoaded(false);
    };
  }, [setSelectedEdge, webglFailed]);

  // Clear stale city sources immediately when cityId transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (loadedCityRef.current && loadedCityRef.current !== cityId) {
      clearAllMapSources(map);
      clearDynamicImages(map, dynamicImagesRef.current);
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
      lastFitKeyRef.current = null;
      lastRouteInputKeyRef.current = null;
      lastRouteSimRef.current = null;
    }
  }, [mapLoaded, cityId]);

  // Replace base sources whenever the city OR GeoJSON reference changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (!baseMap || !baseGeoJson) {
      clearAllMapSources(map);
      clearDynamicImages(map, dynamicImagesRef.current);
      loadedCityRef.current = null;
      loadedGeoJsonRef.current = null;
      corridorCoordsRef.current = new Map();
      corridorLineIndexRef.current = { linesById: new Map() };
      corridorPropsRef.current = new Map();
      lastFitKeyRef.current = null;
      lastRouteInputKeyRef.current = null;
      lastRouteSimRef.current = null;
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

    clearAllMapSources(map);
    clearDynamicImages(map, dynamicImagesRef.current);
    loadedGeoJsonRef.current = null;
    lastZoomedFocusReqRef.current = null;

    const split = splitBaseGeoJson(baseGeoJson);
    const propsById = new Map<string, GeoJsonCorridorProps>();
    const lineIndex = indexCorridorLines(split.corridors.features, propsById);
    const coordIndex = new Map<string, GeoJSON.Position[]>();
    for (const [cid, lines] of lineIndex.linesById) {
      if (lines.length > 0) coordIndex.set(cid, lines[0]);
    }
    corridorLineIndexRef.current = lineIndex;
    corridorPropsRef.current = propsById;
    corridorCoordsRef.current = coordIndex;

    corridorsSrc.setData(split.corridors as unknown as GeoJSON.FeatureCollection);
    wardsSrc?.setData(split.wards as unknown as GeoJSON.FeatureCollection);
    poisSrc?.setData(
      annotatePoiLabelImages(map, baseMap.city_id, split.pois, dynamicImagesRef.current)
    );
    pilotContextSrc?.setData(baseMap.city_id === "synthetic_pilot" ? PILOT_CONTEXT_FC : EMPTY_FC);
    wardLabelsSrc?.setData(
      buildWardLabelCollection(map, baseMap, split.wards, dynamicImagesRef.current)
    );

    loadedCityRef.current = baseMap.city_id;
    loadedGeoJsonRef.current = baseGeoJson;
    setGeoVersion((v) => v + 1);

    if (pendingFocusRef.current === null && focusedCorridorRef.current === null) {
      map.flyTo({
        center: [baseMap.center[0], baseMap.center[1]],
        zoom: baseMap.zoom,
        duration: prefersReducedMotion() ? 0 : 550,
      });
    }
  }, [mapLoaded, baseMap, baseGeoJson]);

  // Fast runtime updates: setFeatureState on base graph + setData ONLY on tiny route overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    const activeSrc = map.getSource("active-route") as maplibregl.GeoJSONSource | undefined;
    const activeFallbackSrc = map.getSource("active-route-fallback") as maplibregl.GeoJSONSource | undefined;
    const activeModesSrc = map.getSource("active-route-modes") as maplibregl.GeoJSONSource | undefined;
    const activeStopsSrc = map.getSource("active-route-stops") as maplibregl.GeoJSONSource | undefined;
    const naiveSrc = map.getSource("naive-route") as maplibregl.GeoJSONSource | undefined;
    const disruptedSrc = map.getSource("disrupted-edges") as maplibregl.GeoJSONSource | undefined;
    const pinsSrc = map.getSource("route-pins") as maplibregl.GeoJSONSource | undefined;

    if (!simulation || simulation.city_id !== loadedCityRef.current) {
      activeSrc?.setData(EMPTY_FC);
      activeFallbackSrc?.setData(EMPTY_FC);
      activeModesSrc?.setData(EMPTY_FC);
      activeStopsSrc?.setData(EMPTY_FC);
      naiveSrc?.setData(EMPTY_FC);
      disruptedSrc?.setData(EMPTY_FC);
      pinsSrc?.setData(EMPTY_FC);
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

    const fbView = resolveActiveRouteView(simulation, activeFallbackOptionId);
    const activeFc = (fbView.routesGeoJson ?? EMPTY_FC) as unknown as GeoJSON.FeatureCollection;
    if (fbView.isFallback && fbView.isCautionOrRisk) {
      activeSrc?.setData(EMPTY_FC);
      activeModesSrc?.setData(EMPTY_FC);
      activeStopsSrc?.setData(EMPTY_FC);
      activeFallbackSrc?.setData(activeFc);
    } else {
      activeSrc?.setData(activeFc);
      activeFallbackSrc?.setData(EMPTY_FC);
      const transitOverlay = buildActiveRouteOverlay(
        fbView.steps,
        corridorCoordsRef.current
      );
      activeModesSrc?.setData(transitOverlay.modeFc);
      activeStopsSrc?.setData(transitOverlay.stopFc);
    }
    naiveSrc?.setData(
      (showNaiveOverlay && simulation.naive_routes_geojson
        ? simulation.naive_routes_geojson
        : EMPTY_FC) as unknown as GeoJSON.FeatureCollection
    );
    disruptedSrc?.setData(
      (simulation.disrupted_geojson ?? EMPTY_FC) as unknown as GeoJSON.FeatureCollection
    );

    const { start, end } = extractRouteEndpoints(activeFc);
    const pinFeatures: GeoJSON.Feature[] = [];
    if (queryKind !== "city_sweep" && start) {
      pinFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: start },
        properties: { role: "start" },
      });
    }
    if (queryKind !== "city_sweep" && end) {
      pinFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: end },
        properties: { role: "end" },
      });
    }
    pinsSrc?.setData({ type: "FeatureCollection", features: pinFeatures });
  }, [mapLoaded, baseGeoJson, simulation, showNaiveOverlay, queryKind, activeFallbackOptionId]);

  // Fit bounds once per new custom_od / nearest_er route once its fresh simulation arrives
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !simulation || simulation.city_id !== loadedCityRef.current) {
      return;
    }
    const routeInputKey = `${simulation.city_id}:${queryKind}:${originWard}:${destinationId}`;
    const fitKey = `${routeInputKey}:${activeFallbackOptionId ?? "primary"}`;
    if (
      focusSuppressedFitKeyRef.current !== null &&
      focusSuppressedFitKeyRef.current !== fitKey
    ) {
      focusSuppressedFitKeyRef.current = null;
    }
    const focusSuppressesFit =
      pendingFocusRef.current !== null ||
      focusSuppressedFitKeyRef.current === fitKey;
    if (queryKind === "city_sweep" || focusSuppressesFit) {
      lastFitKeyRef.current = fitKey;
      lastRouteInputKeyRef.current = routeInputKey;
      lastRouteSimRef.current = simulation;
      return;
    }
    if (lastFitKeyRef.current === fitKey) {
      lastRouteSimRef.current = simulation;
      return;
    }
    const routeChanged = lastRouteInputKeyRef.current !== routeInputKey;
    const simIsFresh =
      lastRouteSimRef.current === null
        ? !loadingSim
        : !routeChanged || simulation !== lastRouteSimRef.current;
    if (!simIsFresh) return;

    const fbView = resolveActiveRouteView(simulation, activeFallbackOptionId);
    const activeFc = (fbView.routesGeoJson ?? EMPTY_FC) as unknown as GeoJSON.FeatureCollection;
    const { bounds } = extractRouteEndpoints(activeFc);
    if (!bounds) return;

    lastFitKeyRef.current = fitKey;
    lastRouteInputKeyRef.current = routeInputKey;
    lastRouteSimRef.current = simulation;
    const isNarrow = typeof window !== "undefined" && window.innerWidth <= 900;
    map.fitBounds(bounds, {
      padding: isNarrow
        ? { top: 80, right: 54, bottom: 180, left: 32 }
        : { top: 84, right: 80, bottom: 110, left: 390 },
      maxZoom: 15,
      duration: prefersReducedMotion() ? 0 : 450,
    });
  }, [mapLoaded, simulation, loadingSim, queryKind, originWard, destinationId, activeFallbackOptionId]);

  // Highlight and zoom cleanly to clicked turn-by-turn segment (zero base-map re-render!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const stepSrc = map.getSource("selected-step") as maplibregl.GeoJSONSource | undefined;
    if (!selectedStepCoords || selectedStepCoords.length < 2) {
      stepSrc?.setData(EMPTY_FC);
      return;
    }
    stepSrc?.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "LineString", coordinates: selectedStepCoords },
          properties: {},
        },
      ],
    });
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    for (const pt of selectedStepCoords) {
      if (pt[0] < minLon) minLon = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[0] > maxLon) maxLon = pt[0];
      if (pt[1] > maxLat) maxLat = pt[1];
    }
    if (!Number.isFinite(minLon)) return;
    const isNarrow = typeof window !== "undefined" && window.innerWidth <= 900;
    const bottomPad = isNarrow ? Math.round(window.innerHeight * 0.5) : 120;
    const rightPad = isNarrow ? 36 : stepsDrawerOpen ? 410 : 80;
    const leftPad = isNarrow ? 36 : 390;
    if (Math.abs(maxLon - minLon) < 0.0002 && Math.abs(maxLat - minLat) < 0.0002) {
      map.flyTo({
        center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
        zoom: Math.max(map.getZoom(), 15.5),
        padding: { top: 90, right: rightPad, bottom: bottomPad, left: leftPad },
        duration: prefersReducedMotion() ? 0 : 400,
      });
    } else {
      map.fitBounds(
        [
          [minLon, minLat],
          [maxLon, maxLat],
        ],
        {
          padding: { top: 90, right: rightPad, bottom: bottomPad, left: leftPad },
          maxZoom: 16.5,
          duration: prefersReducedMotion() ? 0 : 400,
        }
      );
    }
  }, [mapLoaded, selectedStepCoords, stepsDrawerOpen]);

  // Keep active hospital / destination pin & label always visible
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
    const activeOnlyFilter: maplibregl.FilterSpecification = activePoiId
      ? ["==", ["get", "id"], activePoiId]
      : ["==", ["get", "id"], "__none__"];
    if (map.getLayer("pois-primary-circle")) map.setFilter("pois-primary-circle", primaryFilter);
    if (map.getLayer("pois-primary-symbol")) map.setFilter("pois-primary-symbol", primaryFilter);
    if (map.getLayer("pois-circle")) map.setFilter("pois-circle", secondaryFilter);
    if (map.getLayer("pois-symbol")) map.setFilter("pois-symbol", secondaryFilter);
    if (map.getLayer("pois-active-ring")) map.setFilter("pois-active-ring", activeOnlyFilter);
    if (map.getLayer("pois-active-label")) map.setFilter("pois-active-label", activeOnlyFilter);
  }, [mapLoaded, activePoiId]);

  // Subtle flowing route dash animation (pauses when tab hidden or reduced-motion active)
  // Map-only Dusk Tint when policyMode === "safe_lit" ("Safe at Night") + basemap styling
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    applyBasemapPaint(map, isDusk, basemapFailedRef.current);

    if (map.getLayer("background")) {
      map.setPaintProperty("background", "background-color", isDusk ? "#1b2028" : "#f5f1ea");
    }
    if (map.getLayer("pilot-parks")) {
      map.setPaintProperty("pilot-parks", "fill-color", isDusk ? "#2b3d3b" : "#d8e6d9");
    }
    if (map.getLayer("pilot-river")) {
      map.setPaintProperty("pilot-river", "line-color", isDusk ? "#243844" : "#cee1ea");
    }
    if (map.getLayer("wards-fill")) {
      map.setPaintProperty("wards-fill", "fill-color", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        isDusk ? "#f472b6" : "#c21875",
        isDusk ? "#31404f" : "#e4ddd0",
      ]);
      map.setPaintProperty("wards-fill", "fill-opacity", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        0.09,
        isLargeGraph ? 0.08 : 0.2,
      ]);
    }
    if (map.getLayer("wards-outline")) {
      map.setPaintProperty("wards-outline", "line-color", [
        "case",
        ["boolean", ["feature-state", "isolated"], false],
        isDusk ? "#f472b6" : "#c21875",
        isDusk ? "#4b5d70" : "#c4bba8",
      ]);
    }
    if (map.getLayer("disrupted-line")) {
      map.setPaintProperty("disrupted-line", "line-color", isDusk ? "#f46b6e" : "#b51f24");
      map.setPaintProperty("disrupted-line", "line-width", isLargeGraph ? 2.6 : 3.2);
    }
    if (map.getLayer("naive-route-casing")) {
      map.setPaintProperty("naive-route-casing", "line-color", isDusk ? "#1b2028" : "#fcfbf8");
    }
    if (map.getLayer("naive-route-line")) {
      map.setPaintProperty("naive-route-line", "line-color", isDusk ? "#f59e0b" : "#6e7175");
    }
    if (map.getLayer("corridors-line")) {
      map.setPaintProperty(
        "corridors-line",
        "line-color",
        buildCorridorColorExpr(isDusk, layers.disrupted)
      );
    }
    if (map.getLayer("pois-active-ring")) {
      map.setPaintProperty("pois-active-ring", "circle-color", isDusk ? "#34d399" : "#137a55");
      map.setPaintProperty("pois-active-ring", "circle-stroke-color", isDusk ? "#34d399" : "#137a55");
    }
    if (map.getLayer("active-route-halo")) {
      map.setPaintProperty("active-route-halo", "line-width", isDusk ? 10.5 : 9.5);
      map.setPaintProperty("active-route-halo", "line-color", isDusk ? "#0f172a" : "#ffffff");
      map.setPaintProperty("active-route-halo", "line-opacity", isDusk ? 0.65 : 0.96);
    }
    if (map.getLayer("active-route-line")) {
      map.setPaintProperty("active-route-line", "line-color", isDusk ? "#34d399" : "#137a55");
    }
    if (map.getLayer("active-route-fallback-halo")) {
      map.setPaintProperty("active-route-fallback-halo", "line-color", isDusk ? "#f59e0b" : "#fef3c7");
    }
    if (map.getLayer("route-alerts-icon")) {
      map.setLayoutProperty("route-alerts-icon", "icon-image", [
        "match",
        ["get", "status"],
        "EDGE_BLOCK",
        isDusk ? "alert-blocked-dusk" : "alert-blocked-day",
        "CAUTION",
        isDusk ? "alert-caution-dusk" : "alert-caution-day",
        isDusk ? "alert-unverified-dusk" : "alert-unverified-day",
      ]);
    }
    if (map.getLayer("corridors-unlit")) {
      map.setPaintProperty("corridors-unlit", "line-color", isDusk ? "#94a3b8" : "#1b2028");
    }
    if (map.getLayer("corridors-transit-bus")) {
      map.setPaintProperty("corridors-transit-bus", "line-color", buildBgBusColorExpr(isDusk));
    }
    if (map.getLayer("corridors-transit-metro")) {
      map.setPaintProperty("corridors-transit-metro", "line-color", buildBgMetroColorExpr(isDusk));
    }
    if (map.getLayer("active-route-modes-casing")) {
      map.setPaintProperty(
        "active-route-modes-casing",
        "line-color",
        isDusk
          ? "#0f172a"
          : ["match", ["get", "transit_kind"], "metro_y", "#181b1e", "#fcfbf8"]
      );
    }
    if (map.getLayer("active-route-modes-line")) {
      map.setPaintProperty(
        "active-route-modes-line",
        "line-color",
        buildTransitLineColorExpr(isDusk)
      );
    }
    if (map.getLayer("active-route-walk-casing")) {
      map.setPaintProperty("active-route-walk-casing", "line-color", isDusk ? "#1b2028" : "#f5f1ea");
    }
    if (map.getLayer("active-route-walk-line")) {
      map.setPaintProperty("active-route-walk-line", "line-color", isDusk ? "#cbd5e1" : "#475569");
    }
    if (map.getLayer("active-route-stops-circle")) {
      map.setPaintProperty(
        "active-route-stops-circle",
        "circle-stroke-color",
        buildTransitLineColorExpr(isDusk)
      );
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
    if (map.getLayer("pois-active-label")) {
      map.setLayoutProperty("pois-active-label", "icon-image", [
        "get",
        isDusk ? "labelDusk" : "labelDay",
      ]);
    }
    map.triggerRepaint();
  }, [mapLoaded, isDusk, isLargeGraph, layers.disrupted]);

  // Keep prior route (and halo) softer while recalculating
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (map.getLayer("active-route-line")) {
      map.setPaintProperty("active-route-line", "line-opacity", loadingSim ? 0.5 : 1);
    }
    if (map.getLayer("active-route-halo")) {
      map.setPaintProperty(
        "active-route-halo",
        "line-opacity",
        loadingSim ? (isDusk ? 0.28 : 0.45) : isDusk ? 0.65 : 0.96
      );
    }
    for (const lid of [
      "active-route-modes-casing",
      "active-route-modes-line",
      "active-route-walk-casing",
      "active-route-walk-line",
    ]) {
      if (map.getLayer(lid)) {
        map.setPaintProperty(lid, "line-opacity", loadingSim ? 0.5 : 1);
      }
    }
    if (map.getLayer("active-route-stops-circle")) {
      map.setPaintProperty("active-route-stops-circle", "circle-opacity", loadingSim ? 0.5 : 1);
      map.setPaintProperty(
        "active-route-stops-circle",
        "circle-stroke-opacity",
        loadingSim ? 0.5 : 1
      );
    }
    if (map.getLayer("active-route-fallback-dashed")) {
      map.setPaintProperty("active-route-fallback-dashed", "line-opacity", loadingSim ? 0.5 : 1);
    }
    if (map.getLayer("active-route-fallback-halo")) {
      map.setPaintProperty(
        "active-route-fallback-halo",
        "line-opacity",
        loadingSim ? (isDusk ? 0.16 : 0.45) : isDusk ? 0.32 : 0.88
      );
    }
  }, [mapLoaded, loadingSim, isDusk]);

  // Wire all Map Layer visibility toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const toggle = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    const showBgTransit = layers.transit || policyMode === "combined";
    const showUnlit = layers.unlit || policyMode === "safe_lit";
    const showStairs = layers.stairs || policyMode === "step_free";
    toggle("corridors-unlit", showUnlit);
    toggle("corridors-stairs", showStairs);
    toggle("corridors-transit-bus", showBgTransit);
    toggle("corridors-transit-metro", showBgTransit);
    toggle("disrupted-line", layers.disrupted);
    toggle("naive-route-casing", showNaiveOverlay || policyMode === "fastest_msa");
    toggle("naive-route-line", showNaiveOverlay || policyMode === "fastest_msa");

    const baseCorridorFilter: maplibregl.FilterSpecification | null = showBgTransit
      ? null
      : ["!=", ["get", "mode"], "bus"];
    if (map.getLayer("corridors-line")) {
      map.setFilter("corridors-line", baseCorridorFilter);
    }
    if (map.getLayer("corridors-hit")) {
      map.setFilter("corridors-hit", baseCorridorFilter);
    }
    if (map.getLayer("corridors-unlit")) {
      map.setFilter(
        "corridors-unlit",
        showBgTransit
          ? ["==", ["get", "lit"], false]
          : ["all", ["!=", ["get", "mode"], "bus"], ["==", ["get", "lit"], false]]
      );
      map.setPaintProperty(
        "corridors-unlit",
        "line-opacity",
        policyMode === "safe_lit" ? 0.72 : isLargeGraph ? 0.12 : 0.22
      );
      map.setPaintProperty("corridors-unlit", "line-width", policyMode === "safe_lit" ? 2.4 : 1.6);
    }
    if (map.getLayer("corridors-stairs")) {
      map.setFilter(
        "corridors-stairs",
        showBgTransit
          ? ["==", ["get", "step_free"], false]
          : ["all", ["!=", ["get", "mode"], "bus"], ["==", ["get", "step_free"], false]]
      );
      map.setPaintProperty(
        "corridors-stairs",
        "line-opacity",
        policyMode === "step_free" ? 0.85 : isLargeGraph ? 0.15 : 0.26
      );
      map.setPaintProperty("corridors-stairs", "line-width", policyMode === "step_free" ? 2.8 : 1.8);
    }
    if (map.getLayer("corridors-transit-bus")) {
      map.setPaintProperty(
        "corridors-transit-bus",
        "line-opacity",
        showBgTransit ? (gtfsMode === "road_only" ? 0.12 : 0.42) : 0
      );
    }
    if (map.getLayer("corridors-transit-metro")) {
      map.setPaintProperty(
        "corridors-transit-metro",
        "line-opacity",
        showBgTransit ? (gtfsMode === "road_only" ? 0.2 : 0.85) : 0
      );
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
  }, [mapLoaded, layers, showNaiveOverlay, gtfsMode, isDusk, isLargeGraph, policyMode]);

  const topRoi = simulation?.overlays.simulated_planning_roi.top3?.[0];
  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const activeRouteView = useMemo(
    () => resolveActiveRouteView(simulation, activeFallbackOptionId),
    [simulation, activeFallbackOptionId]
  );
  const erHospitalLabel =
    activeRouteView.isFallback && activeRouteView.destinationName
      ? cleanPoiName(activeRouteView.destinationName)
      : cleanPoiName(erOverlay?.hospital_name) || "Hospital";
  const erEtaText = !simulation
    ? simError
      ? "Unavailable"
      : "Loading…"
    : activeRouteView.isFallback && activeRouteView.etaMin != null
      ? `${activeRouteView.etaMin.toFixed(1)} min${activeRouteView.activeOption?.flooded_crossings ? " (caution)" : " (detour)"}`
      : erOverlay?.eta_min != null
        ? `${erOverlay.eta_min.toFixed(1)} min`
        : "Cut off by road";
  const erEtaCompact = !simulation
    ? simError
      ? "Unavailable"
      : "Loading…"
    : activeRouteView.isFallback && activeRouteView.etaMin != null
      ? `${Math.round(activeRouteView.etaMin)} min${activeRouteView.activeOption?.flooded_crossings ? " ⚠" : " detour"}`
      : erOverlay?.eta_min != null
        ? `${Math.round(erOverlay.eta_min)} min`
        : "Cut off";

  const activeRepair = previewRepairId
    ? (simulation?.overlays.simulated_planning_roi.top3.find((r) => r.repair_id === previewRepairId) ??
      baseMap?.repairs.find((r) => r.repair_id === previewRepairId))
    : undefined;
  const activeRepairName = formatBusLinkLabel(activeRepair?.display_name ?? previewRepairId ?? "");

  const loadingCityLabel = cityShortLabel(cityId);
  // Deduplicate consecutive road names & fix known OSM typo ("Lazer Road" -> "Lazar Road")
  const cleanedSteps = (simulation?.route_breadcrumb ?? ["Start", "Bus Stop", "Hospital"])
    .map((s) => s.replace(/\bLazer Road\b/gi, "Lazar Road").trim())
    .filter(
      (s, idx, arr) => s.length > 0 && (idx === 0 || s.toLowerCase() !== arr[idx - 1].toLowerCase())
    );
  const rawBreadcrumb = cleanedSteps.join(" → ");
  const compactBreadcrumb =
    cleanedSteps.length > 3
      ? `${cleanedSteps[0]} → ${cleanedSteps[cleanedSteps.length - 1]} (${cleanedSteps.length} roads)`
      : rawBreadcrumb;
  const originWardMeta = baseMap?.wards.find((w) => w.ward_id === originWard);
  const originPlain = originWardMeta ? cleanWardZoneName(originWardMeta.ward_name) : originWard;
  const destPoiMeta = destinationId
    ? baseMap?.pois.find((p) => p.poi_id === destinationId)
    : undefined;
  const destWardMeta = destinationId
    ? baseMap?.wards.find((w) => w.ward_id === destinationId)
    : undefined;
  const destPlain = destPoiMeta
    ? cleanPoiName(destPoiMeta.poi_name)
    : destWardMeta
      ? cleanWardZoneName(destWardMeta.ward_name)
      : queryKind === "custom_od"
        ? "Destination"
        : cleanPoiName(erOverlay?.hospital_name ?? "Destination");
  const plainRoutePill =
    queryKind === "nearest_er"
      ? !simulation
        ? `This Trip · ${simError ? "Unavailable" : "Loading…"}`
        : activeRouteView.isFallback && activeRouteView.activeOption
          ? `${activeRouteView.activeOption.flooded_crossings > 0 ? "Caution Detour" : "Fallback Route"} · ${erHospitalLabel} · ${erEtaText}`
          : erOverlay?.active === false
            ? `This ward: Cut off by road at ${Math.round(severityPct)}%`
            : `This Trip · ${erHospitalLabel} · ${erEtaText}`
      : queryKind === "custom_od"
        ? activeRouteView.isFallback && activeRouteView.destinationName
          ? `Detour: ${originPlain} → ${cleanPoiName(activeRouteView.destinationName)} · ${erEtaText}`
          : `My Trip: ${originPlain} → ${destPlain}`
        : `Best Safe Route Across City · ${loadingCityLabel} · ${Math.round(severityPct)}% Flood`;

  const activeRouteCoords = useMemo(
    () =>
      queryKind === "city_sweep"
        ? []
        : extractSingleContinuousRoute(
            (activeRouteView.routesGeoJson ?? null) as unknown as GeoJSON.FeatureCollection | null
          ),
    [queryKind, activeRouteView.routesGeoJson]
  );

  const tipText =
    severityPct >= 40
      ? "Tip: tap any road to inspect it or report a blockage, or press Reset to clear."
      : "Tip: tap Major Flood to watch roads reroute, or tap any road to inspect it.";

  const safeRouteSwatch = isDusk ? "#34d399" : "#137a55";
  const naiveRouteSwatch = isDusk ? "#f59e0b" : "#9e4700";
  const blockedSwatch = isDusk ? "#f46b6e" : "#b51f24";
  const busSwatch = isDusk ? "#38bdf8" : "#006fc4";
  const metroSwatch = isDusk ? "#c084fc" : "#92278E";
  // Legend pill stays light in Dusk mode, so keep the Walk swatch dark for crisp contrast
  const walkLegendSwatch = "#475569";
  const activeUsesTransit = useMemo(
    () =>
      activeRouteView.steps.some(
        (s) =>
          s.mode === "gtfs_ride" ||
          s.mode === "osm_bus" ||
          s.mode === "gtfs_board" ||
          s.mode === "gtfs_alight" ||
          isTransitWalkId(s.corridor_id)
      ),
    [activeRouteView.steps]
  );
  const routeAlerts = useMemo(
    () =>
      geoVersion >= 0
        ? computeRouteAlerts({
            activeFaults: baseMap?.active_faults ?? [],
            routesGeoJson: activeRouteView.routesGeoJson,
            naiveRoutesGeoJson: simulation?.naive_routes_geojson,
            showNaiveOverlay,
            steps: activeRouteView.steps,
            corridorIndex: corridorLineIndexRef.current,
          })
        : [],
    [
      geoVersion,
      baseMap?.active_faults,
      activeRouteView.routesGeoJson,
      simulation?.naive_routes_geojson,
      showNaiveOverlay,
      activeRouteView.steps,
    ]
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const alertsSrc = map.getSource("route-alerts") as maplibregl.GeoJSONSource | undefined;
    if (!alertsSrc) return;
    alertsSrc.setData({
      type: "FeatureCollection",
      features: routeAlerts.map((a) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: a.lngLat },
        properties: {
          corridor_id: a.corridorId,
          relation: a.relation,
          status: a.status,
        },
      })),
    });
  }, [mapLoaded, routeAlerts]);

  const activeFocusTone = useMemo<"blocked" | "reported" | "open">(() => {
    const id = focusedCorridor?.corridorId ?? selectedEdge?.id;
    if (!id) return "open";
    if (practiceFaultsByCity[cityId]?.[id]) return "blocked";
    const st = simulation?.corridor_states?.[id];
    const fault = baseMap?.active_faults.find((f) => f.corridor_id === id);
    if (
      st?.status === "disrupted" ||
      st?.status === "quorum_blocked" ||
      fault?.status === "EDGE_BLOCK"
    ) {
      return "blocked";
    }
    if (
      fault?.status === "CAUTION" ||
      fault?.status === "UNVERIFIED_LOGGED" ||
      st?.quorum_status === "CAUTION" ||
      (fault && fault.unique_ephemeral_sessions >= 1)
    ) {
      return "reported";
    }
    return "open";
  }, [
    focusedCorridor?.corridorId,
    selectedEdge?.id,
    practiceFaultsByCity,
    cityId,
    simulation?.corridor_states,
    baseMap?.active_faults,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const color =
      activeFocusTone === "blocked"
        ? isDusk
          ? "#f87171"
          : "#dc2626"
        : activeFocusTone === "reported"
          ? isDusk
            ? "#fbbf24"
            : "#d97706"
          : isDusk
            ? "#34d399"
            : "#0f9f6e";
    if (map.getLayer("focused-corridor-halo")) {
      map.setPaintProperty("focused-corridor-halo", "line-color", color);
    }
    if (map.getLayer("focused-corridor-line")) {
      map.setPaintProperty("focused-corridor-line", "line-color", color);
    }
  }, [mapLoaded, activeFocusTone, isDusk]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    const focusSrc = map.getSource("focused-corridor") as maplibregl.GeoJSONSource | undefined;
    if (!focusedCorridor) {
      focusSrc?.setData(EMPTY_FC);
      setFocusMissingMsg(null);
      return;
    }
    if (
      !baseMap ||
      !baseGeoJson ||
      loadedCityRef.current !== baseMap.city_id ||
      loadedGeoJsonRef.current !== baseGeoJson
    ) {
      return;
    }
    if (lastZoomedFocusReqRef.current === focusedCorridor.requestId) return;

    const id = focusedCorridor.corridorId;
    const currentFitKey = `${simulation?.city_id ?? cityId}:${queryKind}:${originWard}:${destinationId}:${activeFallbackOptionId ?? "primary"}`;
    pendingFocusRef.current = id;
    lastZoomedFocusReqRef.current = focusedCorridor.requestId;
    lastFitKeyRef.current = currentFitKey;
    focusSuppressedFitKeyRef.current = currentFitKey;

    setSelectedPoi(null);
    clearSelectedStep();
    setLayersOpen(false);
    setOpsOpen(false);
    setTrackerOpen(false);

    const props = corridorPropsRef.current.get(id);
    const meta = baseMap.corridors.find((c) => c.corridor_id === id);
    const fault = baseMap.active_faults.find((f) => f.corridor_id === id);
    setSelectedEdge({
      id,
      name: formatBusLinkLabel(
        String(props?.name ?? props?.display_name ?? meta?.display_name ?? fault?.display_name ?? `Road ${id}`)
      ),
      mode: props?.mode ?? props?.ui_mode ?? meta?.ui_mode ?? "road",
      lit: Boolean(props?.lit ?? meta?.lit ?? true),
      lit_source: props?.lit_source ?? meta?.lit_source ?? "highway_proxy",
      step_free: Boolean(props?.step_free ?? meta?.step_free ?? true),
      step_source: props?.step_source ?? meta?.step_source ?? "osm_tag",
      static_caution_tier: Number(props?.static_caution_tier ?? meta?.static_caution_tier ?? 0),
      dynamic_gate_tag: props?.dynamic_gate_tag ?? meta?.dynamic_gate_tag ?? null,
      default_fault_type: props?.default_fault_type ?? meta?.default_fault_type ?? fault?.category,
      repair_id: props?.repair_id ?? null,
    });

    let lines = corridorLineIndexRef.current.linesById.get(id);
    if (!lines || lines.length === 0) {
      const stepLines = activeRouteView.steps
        .filter((s) => s.corridor_id === id && Array.isArray(s.segment_coords) && s.segment_coords.length >= 2)
        .map((s) => s.segment_coords as [number, number][]);
      if (stepLines.length > 0) lines = stepLines;
    }

    if (lines && lines.length > 0) {
      setFocusMissingMsg(null);
      focusSrc?.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "MultiLineString", coordinates: lines },
            properties: { corridor_id: id },
          },
        ],
      });
      const bounds = computeCorridorBounds(lines);
      if (bounds) {
        const container = map.getContainer();
        const mapRect = container.getBoundingClientRect();
        const cw = Math.max(1, container.clientWidth);
        const ch = Math.max(1, container.clientHeight);
        const isNarrow = typeof window !== "undefined" && window.innerWidth <= 900;
        const assistantRect = document.querySelector(".assistant-panel")?.getBoundingClientRect();
        const panelEl = document.querySelector(".console-floating-panel");
        const panelCollapsed = panelEl?.classList.contains("is-desktop-collapsed");

        let topPad = isNarrow ? 76 : 84;
        let bottomPad = isNarrow ? 240 : 112;
        let leftPad = 32;
        let rightPad = 32;

        if (isNarrow) {
          if (stepsDrawerOpen) bottomPad = Math.round(ch * 0.5);
          else if (assistantRect && assistantRect.height > 0) bottomPad = Math.round(ch * 0.55);
        } else {
          const panelRight = panelCollapsed
            ? 48
            : panelEl
              ? Math.max(0, Math.round(panelEl.getBoundingClientRect().right - mapRect.left + 14))
              : window.innerWidth <= 1180
                ? 324
                : 360;
          const assistantRight =
            assistantRect && assistantRect.width > 0
              ? Math.max(0, Math.round(assistantRect.right - mapRect.left + 16))
              : 0;
          leftPad = Math.max(panelRight, assistantRight, 48);
          rightPad = stepsDrawerOpen ? 396 : 80;
          topPad = 84;
          bottomPad = 112;
        }

        const spanLon = bounds[1][0] - bounds[0][0];
        const spanLat = bounds[1][1] - bounds[0][1];
        const center: [number, number] = [
          (bounds[0][0] + bounds[1][0]) / 2,
          (bounds[0][1] + bounds[1][1]) / 2,
        ];
        const duration = prefersReducedMotion() ? 0 : 450;
        const fitsCleanly = leftPad + rightPad <= cw - 200 && topPad + bottomPad <= ch - 140;

        if (!fitsCleanly || (spanLon < 0.0003 && spanLat < 0.0003)) {
          map.flyTo({
            center,
            zoom: 16,
            padding: fitsCleanly
              ? { top: topPad, right: rightPad, bottom: bottomPad, left: leftPad }
              : { top: 64, right: 32, bottom: 64, left: 32 },
            duration,
          });
        } else {
          map.fitBounds(bounds, {
            padding: { top: topPad, right: rightPad, bottom: bottomPad, left: leftPad },
            maxZoom: 16.5,
            duration,
          });
        }
      }
    } else {
      focusSrc?.setData(EMPTY_FC);
      setFocusMissingMsg("Road shape unavailable on map — showing details.");
    }

    pendingFocusRef.current = null;
  }, [
    mapLoaded,
    geoVersion,
    focusedCorridor,
    baseMap,
    baseGeoJson,
    simulation?.city_id,
    cityId,
    queryKind,
    originWard,
    destinationId,
    activeFallbackOptionId,
    activeRouteView.steps,
    stepsDrawerOpen,
    clearSelectedStep,
    setSelectedEdge,
    setTrackerOpen,
  ]);

  const showTransitLegend = layers.transit || activeUsesTransit;

  return (
    <div className={`map-stage${stepsDrawerOpen ? " is-steps-open" : ""}`} data-map-theme={isDusk ? "dusk" : "daylight"}>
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
                color: "var(--accent-sage-text)",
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

          <RouteHazardBanner />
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
              <span className="badge-simulated">
                {engineerView ? "Simulated Patrol #A9F2" : "Simulated Patrol"}
              </span>
              <span>
                {formatBusLinkLabel(policeOverlay.display_name ?? policeOverlay.corridor_segment ?? "Active Road")} ·{" "}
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
              <span>{tipText}</span>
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

      {/* Dusk-aware Honest Map Legend (split H / S / M colors) */}
      <div className="map-legend frosted-pill" aria-label="Map key">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="20" height="10" aria-hidden="true">
            <line x1="2" y1="5" x2="18" y2="5" stroke={safeRouteSwatch} strokeWidth="4" strokeLinecap="round" />
          </svg>
          Safe route
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="20" height="10" aria-hidden="true">
            <line
              x1="2"
              y1="5"
              x2="18"
              y2="5"
              stroke={naiveRouteSwatch}
              strokeWidth="2.8"
              strokeDasharray="6 3"
            />
          </svg>
          Normal GPS
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <svg width="20" height="10" aria-hidden="true">
            <line
              x1="2"
              y1="5"
              x2="18"
              y2="5"
              stroke={blockedSwatch}
              strokeWidth="3"
              strokeDasharray="3 2.5"
            />
          </svg>
          Blocked
        </span>
        {showTransitLegend && (
          <>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <svg width="16" height="10" aria-hidden="true">
                <line x1="1" y1="5" x2="15" y2="5" stroke={busSwatch} strokeWidth="3.2" strokeLinecap="round" />
              </svg>
              Bus
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <svg width="16" height="10" aria-hidden="true">
                <line x1="1" y1="5" x2="15" y2="5" stroke={metroSwatch} strokeWidth="3.2" strokeLinecap="round" />
              </svg>
              Metro
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <svg width="16" height="10" aria-hidden="true">
                <line
                  x1="1"
                  y1="5"
                  x2="15"
                  y2="5"
                  stroke={walkLegendSwatch}
                  strokeWidth="2.6"
                  strokeDasharray="2 3"
                  strokeLinecap="round"
                />
              </svg>
              Walk
            </span>
          </>
        )}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 17,
              height: 17,
              borderRadius: 999,
              background: "#b51f24",
              color: "#fcfbf8",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            H
          </span>
          Hospital
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 17,
              height: 17,
              borderRadius: 999,
              background: "#006fc4",
              color: "#fcfbf8",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            S
          </span>
          School
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 17,
              height: 17,
              borderRadius: 999,
              background: "#7a5200",
              color: "#fcfbf8",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            M
          </span>
          Market
        </span>
        {routeAlerts.length > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <polygon
                points="8,2 14.5,13.5 1.5,13.5"
                fill="#eab308"
                stroke="#7a5200"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <text
                x="8"
                y="11"
                textAnchor="middle"
                fill="#181b1e"
                fontSize="8.5"
                fontWeight="800"
              >
                !
              </text>
            </svg>
            <span className="legend-label-full">Route alert ({routeAlerts.length})</span>
            <span className="legend-label-short">Alert ({routeAlerts.length})</span>
          </span>
        )}
      </div>

      {focusMissingMsg && (
        <div
          className="console-notice-toast frosted-pill"
          role="status"
          aria-live="polite"
        >
          {focusMissingMsg}
        </div>
      )}

      {/* Compact Map Layers button floating right below zoom controls */}
      {!webglFailed && (
        <div
          className="map-layers-wrap"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
          }}
        >
          <button
            ref={layersBtnRef}
            type="button"
            className="frosted-pill map-layers-btn"
            onClick={() => {
              const next = !layersOpen;
              setLayersOpen(next);
              if (next) {
                setOpsOpen(false);
                setTrackerOpen(false);
                setSelectedEdge(null);
                setSelectedPoi(null);
              }
            }}
            aria-expanded={layersOpen}
            aria-controls="map-layers-panel"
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
              id="map-layers-panel"
              className="frosted-panel"
              role="region"
              aria-label="Map layer toggles"
              style={{
                width: 206,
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
                  ["unlit", "Dark streets", "#78716c", true],
                  ["stairs", "Stairs", "#eb6a00", true],
                  ["transit", "Bus & metro", busSwatch, false],
                  ["disrupted", "Blocked roads", blockedSwatch, true],
                ] as const
              ).map(([key, label, swatch, dashed]) => (
                <label
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    cursor: "pointer",
                    minHeight: 26,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <svg width="16" height="8" aria-hidden="true">
                      <line
                        x1="1"
                        y1="4"
                        x2="15"
                        y2="4"
                        stroke={swatch}
                        strokeWidth="2.5"
                        strokeDasharray={dashed ? "3 2" : undefined}
                      />
                    </svg>
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                </label>
              ))}
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  cursor: "pointer",
                  minHeight: 26,
                  borderTop: "1px solid var(--border-subtle)",
                  paddingTop: 6,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <svg width="16" height="8" aria-hidden="true">
                    <line
                      x1="1"
                      y1="4"
                      x2="15"
                      y2="4"
                      stroke={naiveRouteSwatch}
                      strokeWidth="2.5"
                      strokeDasharray="5 2.5"
                    />
                  </svg>
                  Normal GPS
                </span>
                <input
                  type="checkbox"
                  checked={showNaiveOverlay}
                  onChange={(e) => setShowNaiveOverlay(e.target.checked)}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Compact Expandable Bottom-Right Stack (Track Trip + Operational Pill) */}
      <div
        className="console-right-stack"
        style={{ width: "auto", alignItems: "flex-end" }}
      >
        {!webglFailed && mapLoaded && activeRouteCoords.length >= 2 && (
          <TravelModeTracker
            routeCoords={activeRouteCoords}
            map={mapRef.current}
            maplibreglRef={maplibregl}
            destinationLabel={destPlain}
            initialMode={travelMode}
            open={trackerOpen}
            hideToggle
            onToggle={(next) => {
              setTrackerOpen(next);
              if (next) {
                setOpsOpen(false);
                setLayersOpen(false);
              }
            }}
            onModeChange={(m) => {
              setTravelMode(m);
            }}
          />
        )}

        {opsOpen && (
          <div
            id="ops-insights-panel"
            className="frosted-panel"
            role="region"
            aria-label="Hospital and repair details"
            style={{
              width: 280,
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
              <span className="badge-simulated">
                {engineerView ? "Simulated ER Pre-Alert" : "Simulated Hospital Alert"}
              </span>
              <div style={{ marginTop: 6, fontWeight: 700 }}>
                {erHospitalLabel} · {erEtaText}
              </div>
              {simError && !simulation && (
                <button
                  type="button"
                  className="btn"
                  style={{ width: "100%", marginTop: 8, minHeight: 34, fontSize: 12.5 }}
                  onClick={() => void runSimulation()}
                >
                  Retry Live Server
                </button>
              )}
            </div>

            {topRoi ? (
              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
                <span className="badge-simulated">
                  {engineerView ? "Simulated #1 Repair ROI" : "Simulated Top Repair"}
                </span>
                <div style={{ marginTop: 6, fontWeight: 700 }}>
                  {formatBusLinkLabel(topRoi.display_name)}{" "}
                  {topRoi.delta_access_pp > 0
                    ? `helps +${topRoi.delta_access_pp}% more reached`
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
          {!webglFailed && mapLoaded && activeRouteCoords.length >= 2 && (
            <button
              ref={trackerBtnRef}
              type="button"
              className="frosted-pill tracker-pill-btn"
              onClick={() => {
                const next = !trackerOpen;
                setTrackerOpen(next);
                if (next) {
                  setOpsOpen(false);
                  setLayersOpen(false);
                }
              }}
              aria-expanded={trackerOpen}
              aria-controls="travel-tracker-panel"
              aria-label="Track trip along route"
              data-tour="track-trip-btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                minHeight: 34,
                padding: "6px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                color: trackerOpen ? "var(--accent-sage-text)" : "var(--text-primary)",
                borderColor: trackerOpen ? "var(--accent-sage)" : undefined,
                background: trackerOpen ? "var(--accent-sage-soft)" : undefined,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              <Route size={14} aria-hidden="true" />
              <span>Track Trip</span>
            </button>
          )}
          <button
            ref={opsBtnRef}
            type="button"
            className="frosted-pill ops-pill-btn"
            onClick={() => {
              const next = !opsOpen;
              setOpsOpen(next);
              if (next) {
                setTrackerOpen(false);
                setLayersOpen(false);
              }
            }}
            aria-expanded={opsOpen}
            aria-controls="ops-insights-panel"
            aria-label="Simulated hospital and top repair insights"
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
            <span className="tabular-plain">
              {!simulation && simError
                ? "Hospital: Unavailable"
                : queryKind === "custom_od"
                  ? `This ward: ${erEtaCompact}`
                  : `This Trip: ${erEtaCompact}`}
              {topRoi ? ` · Top fix: ${formatSignedPp(topRoi.delta_access_pp)}% reached` : ""}
            </span>
            {opsOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
        </div>
      </div>

      <EdgeClickPopover
        alertRelation={
          selectedEdge
            ? (routeAlerts.find((a) => a.corridorId === selectedEdge.id)?.relation ?? null)
            : null
        }
      />

      {!selectedEdge && visiblePoi && (
        <div
          className={`edge-popover frosted-panel${stepsDrawerOpen ? " is-drawer-open" : ""}`}
          role="region"
          aria-label="Place details"
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>
                {formatPoiTypeLabel(visiblePoi.type)}
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                {cleanPoiName(visiblePoi.name)}
              </div>
              {visiblePoi.type === "hospital" && visiblePoi.erCapacity ? (
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                  Emergency capacity: <strong>{visiblePoi.erCapacity} beds</strong>
                </div>
              ) : null}
              {simulation && (() => {
                const ws = simulation.ward_states?.find((w) => w.ward_id === originWard);
                const fbMatch = simulation.emergency_fallback?.options.find(
                  (o) => o.destination_id === visiblePoi.id
                );
                let reachLabel = "Tap Route Here to check path from your ward";
                if (visiblePoi.type === "hospital" && ws) {
                  if (ws.best_er_id === visiblePoi.id && ws.er_eta_min != null) {
                    reachLabel = `Nearest open hospital · ${ws.er_eta_min.toFixed(1)} min`;
                  } else if (fbMatch) {
                    reachLabel =
                      fbMatch.flooded_crossings > 0
                        ? `Cut off normally · Caution detour ${fbMatch.eta_min.toFixed(1)} min (${fbMatch.flooded_crossings} flood)`
                        : `Transit detour available · ${fbMatch.eta_min.toFixed(1)} min (0 flood)`;
                  } else if (!ws.reachable) {
                    reachLabel = "Your ward is cut off by road right now";
                  } else {
                    reachLabel = "Tap Route Here for exact ETA from your ward";
                  }
                }
                return (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {reachLabel}
                  </div>
                );
              })()}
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
