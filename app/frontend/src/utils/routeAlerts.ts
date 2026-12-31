import type {
  FaultCardItem,
  FaultCategory,
  GeoJsonCorridorProps,
  GeoJsonFeature,
  ItineraryStep,
  QuorumStatus,
} from "../types/api.ts";

export const ON_ROUTE_METERS = 25;
export const NEAR_ROUTE_METERS = 150;
export const BLOCKED_BYPASSED_METERS = 35;

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const METERS_PER_DEG_LAT = 111320;
const EPS = 1e-9;

export type RouteAlertRelation = "on_route" | "near_route" | "blocked_bypassed";
export type LonLat = [number, number];

export interface CorridorLineIndex {
  linesById: Map<string, LonLat[][]>;
}

export interface RouteAlertItem {
  corridorId: string;
  displayName: string;
  category: FaultCategory;
  status: Exclude<QuorumStatus, "CLEAR">;
  uniqueSessions: number;
  quorumThreshold: number;
  notes: string[];
  relation: RouteAlertRelation;
  distanceMeters: number;
  lngLat: LonLat;
}

export interface ComputeRouteAlertsParams {
  activeFaults: ReadonlyArray<FaultCardItem>;
  routesGeoJson: Record<string, unknown> | null | undefined;
  naiveRoutesGeoJson?: Record<string, unknown> | null | undefined;
  showNaiveOverlay: boolean;
  steps?: ReadonlyArray<ItineraryStep>;
  corridorIndex: CorridorLineIndex;
  onRouteMeters?: number;
  nearRouteMeters?: number;
  blockedBypassedMeters?: number;
}

type BBox = [[number, number], [number, number]];

interface ClosestMatch {
  distanceMeters: number;
  lngLat: LonLat;
}

const SEVERITY_RANK: Record<Exclude<QuorumStatus, "CLEAR">, number> = {
  EDGE_BLOCK: 3,
  CAUTION: 2,
  UNVERIFIED_LOGGED: 1,
};

const RELATION_RANK: Record<RouteAlertRelation, number> = {
  on_route: 3,
  near_route: 2,
  blocked_bypassed: 1,
};

function toLonLat(pt: unknown): LonLat | null {
  if (!Array.isArray(pt) || pt.length < 2) return null;
  const lon = pt[0];
  const lat = pt[1];
  if (
    typeof lon !== "number" ||
    typeof lat !== "number" ||
    !Number.isFinite(lon) ||
    !Number.isFinite(lat)
  ) {
    return null;
  }
  return [lon, lat];
}

function filterValidLine(coords: unknown): LonLat[] | null {
  if (!Array.isArray(coords)) return null;
  const line: LonLat[] = [];
  for (let i = 0; i < coords.length; i += 1) {
    const pt = toLonLat(coords[i]);
    if (pt) line.push(pt);
  }
  return line.length >= 2 ? line : null;
}

function extractLinesFromGeometry(
  geometry: { type?: unknown; coordinates?: unknown } | null | undefined
): LonLat[][] {
  if (!geometry) return [];
  if (geometry.type === "LineString") {
    const valid = filterValidLine(geometry.coordinates);
    return valid ? [valid] : [];
  }
  if (geometry.type === "MultiLineString" && Array.isArray(geometry.coordinates)) {
    const lines: LonLat[][] = [];
    for (let i = 0; i < geometry.coordinates.length; i += 1) {
      const valid = filterValidLine(geometry.coordinates[i]);
      if (valid) lines.push(valid);
    }
    return lines;
  }
  return [];
}

function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

function pointToSegmentDistMeters(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= EPS) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / len2);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segmentToSegmentClosest(
  a0x: number,
  a0y: number,
  a1x: number,
  a1y: number,
  b0x: number,
  b0y: number,
  b1x: number,
  b1y: number
): { dist: number; tOnA: number } {
  const dAx = a1x - a0x;
  const dAy = a1y - a0y;
  const lenA2 = dAx * dAx + dAy * dAy;

  const dBx = b1x - b0x;
  const dBy = b1y - b0y;
  const lenB2 = dBx * dBx + dBy * dBy;

  if (lenA2 <= EPS && lenB2 <= EPS) {
    return { dist: Math.hypot(b0x - a0x, b0y - a0y), tOnA: 0 };
  }
  if (lenA2 <= EPS) {
    return { dist: pointToSegmentDistMeters(a0x, a0y, b0x, b0y, b1x, b1y), tOnA: 0 };
  }
  if (lenB2 <= EPS) {
    const t = clamp01(((b0x - a0x) * dAx + (b0y - a0y) * dAy) / lenA2);
    return { dist: Math.hypot(a0x + t * dAx - b0x, a0y + t * dAy - b0y), tOnA: t };
  }

  const denom = dAx * dBy - dAy * dBx;
  const rx = b0x - a0x;
  const ry = b0y - a0y;
  const scale = Math.sqrt(lenA2 * lenB2);

  if (Math.abs(denom) > EPS * scale) {
    const t = (rx * dBy - ry * dBx) / denom;
    const u = (rx * dAy - ry * dAx) / denom;
    if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) {
      return { dist: 0, tOnA: clamp01(t) };
    }
  } else {
    const perp = Math.abs(rx * dAy - ry * dAx) / Math.sqrt(lenA2);
    if (perp <= 1e-6) {
      const tB0 = (rx * dAx + ry * dAy) / lenA2;
      const tB1 = ((b1x - a0x) * dAx + (b1y - a0y) * dAy) / lenA2;
      const lo = Math.max(0, Math.min(tB0, tB1));
      const hi = Math.min(1, Math.max(tB0, tB1));
      if (lo <= hi + EPS) {
        const clampedLo = clamp01(lo);
        const clampedHi = clamp01(hi);
        return { dist: 0, tOnA: 0.5 * (clampedLo + clampedHi) };
      }
    }
  }

  // Non-intersecting: minimum distance occurs at one of the 4 endpoint-to-segment pairs.
  const uA0 = clamp01(((a0x - b0x) * dBx + (a0y - b0y) * dBy) / lenB2);
  let bestDist = Math.hypot(a0x - (b0x + uA0 * dBx), a0y - (b0y + uA0 * dBy));
  let bestT = 0;

  const uA1 = clamp01(((a1x - b0x) * dBx + (a1y - b0y) * dBy) / lenB2);
  const distA1 = Math.hypot(a1x - (b0x + uA1 * dBx), a1y - (b0y + uA1 * dBy));
  if (distA1 < bestDist) {
    bestDist = distA1;
    bestT = 1;
  }

  const tB0 = clamp01((rx * dAx + ry * dAy) / lenA2);
  const distB0 = Math.hypot(a0x + tB0 * dAx - b0x, a0y + tB0 * dAy - b0y);
  if (distB0 < bestDist) {
    bestDist = distB0;
    bestT = tB0;
  }

  const tB1 = clamp01(((b1x - a0x) * dAx + (b1y - a0y) * dAy) / lenA2);
  const distB1 = Math.hypot(a0x + tB1 * dAx - b1x, a0y + tB1 * dAy - b1y);
  if (distB1 < bestDist) {
    bestDist = distB1;
    bestT = tB1;
  }

  return { dist: bestDist, tOnA: bestT };
}

function bboxesOverlap(a: BBox, b: BBox): boolean {
  return a[0][0] <= b[1][0] && a[1][0] >= b[0][0] && a[0][1] <= b[1][1] && a[1][1] >= b[0][1];
}

function closestCorridorToRoute(
  corridorLines: ReadonlyArray<ReadonlyArray<LonLat>>,
  routeLines: ReadonlyArray<ReadonlyArray<LonLat>>,
  corridorBounds: BBox,
  expandedBbox: BBox | null,
  routeBounds: BBox | null
): ClosestMatch | null {
  if (corridorLines.length === 0 || routeLines.length === 0) return null;
  if (expandedBbox && routeBounds && !bboxesOverlap(expandedBbox, routeBounds)) {
    return null;
  }

  const refLon = 0.5 * (corridorBounds[0][0] + corridorBounds[1][0]);
  const refLat = 0.5 * (corridorBounds[0][1] + corridorBounds[1][1]);
  const cosLat = Math.cos(refLat * DEG_TO_RAD);
  const scaleX = DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const scaleY = DEG_TO_RAD * EARTH_RADIUS_M;

  let bestDist = Infinity;
  let bestLngLat: LonLat | null = null;

  for (let ci = 0; ci < corridorLines.length; ci += 1) {
    const cLine = corridorLines[ci];
    for (let cj = 0; cj < cLine.length - 1; cj += 1) {
      const a0 = cLine[cj];
      const a1 = cLine[cj + 1];
      const a0x = (a0[0] - refLon) * scaleX;
      const a0y = (a0[1] - refLat) * scaleY;
      const a1x = (a1[0] - refLon) * scaleX;
      const a1y = (a1[1] - refLat) * scaleY;

      for (let ri = 0; ri < routeLines.length; ri += 1) {
        const rLine = routeLines[ri];
        for (let rj = 0; rj < rLine.length - 1; rj += 1) {
          const b0 = rLine[rj];
          const b1 = rLine[rj + 1];

          if (expandedBbox) {
            const segMinLon = b0[0] < b1[0] ? b0[0] : b1[0];
            const segMaxLon = b0[0] > b1[0] ? b0[0] : b1[0];
            const segMinLat = b0[1] < b1[1] ? b0[1] : b1[1];
            const segMaxLat = b0[1] > b1[1] ? b0[1] : b1[1];
            if (
              segMaxLon < expandedBbox[0][0] ||
              segMinLon > expandedBbox[1][0] ||
              segMaxLat < expandedBbox[0][1] ||
              segMinLat > expandedBbox[1][1]
            ) {
              continue;
            }
          }

          const b0x = (b0[0] - refLon) * scaleX;
          const b0y = (b0[1] - refLat) * scaleY;
          const b1x = (b1[0] - refLon) * scaleX;
          const b1y = (b1[1] - refLat) * scaleY;

          const res = segmentToSegmentClosest(a0x, a0y, a1x, a1y, b0x, b0y, b1x, b1y);
          if (res.dist < bestDist) {
            bestDist = res.dist;
            bestLngLat = [
              a0[0] + res.tOnA * (a1[0] - a0[0]),
              a0[1] + res.tOnA * (a1[1] - a0[1]),
            ];
            if (bestDist === 0) {
              return { distanceMeters: 0, lngLat: bestLngLat };
            }
          }
        }
      }
    }
  }

  return bestLngLat ? { distanceMeters: bestDist, lngLat: bestLngLat } : null;
}

export function extractCorridorId(feat: {
  id?: string | number;
  properties?: { id?: unknown; corridor_id?: unknown } | null;
}): string {
  return String(feat.properties?.id ?? feat.properties?.corridor_id ?? feat.id ?? "");
}

export function indexCorridorLines(
  features: ReadonlyArray<GeoJsonFeature>,
  propsById?: Map<string, GeoJsonCorridorProps>
): CorridorLineIndex {
  const linesById = new Map<string, LonLat[][]>();

  for (let i = 0; i < features.length; i += 1) {
    const feat = features[i];
    const kind = feat.properties?.feature_kind;
    if (kind === "ward" || kind === "poi") continue;

    const id = extractCorridorId(feat);
    if (!id) continue;

    if (propsById && !propsById.has(id) && feat.properties) {
      propsById.set(id, feat.properties);
    }

    const lines = extractLinesFromGeometry(feat.geometry);
    if (lines.length === 0) continue;

    const existing = linesById.get(id);
    if (existing) {
      for (let j = 0; j < lines.length; j += 1) {
        existing.push(lines[j]);
      }
    } else {
      linesById.set(id, lines);
    }
  }

  return { linesById };
}

export function collectRouteLines(
  routesGeoJson: Record<string, unknown> | null | undefined,
  steps?: ReadonlyArray<ItineraryStep>
): LonLat[][] {
  const lines: LonLat[][] = [];

  if (routesGeoJson && Array.isArray(routesGeoJson.features)) {
    const features = routesGeoJson.features as Array<{
      geometry?: { type?: unknown; coordinates?: unknown } | null;
    } | null>;
    for (let i = 0; i < features.length; i += 1) {
      const feat = features[i];
      if (!feat) continue;
      const extracted = extractLinesFromGeometry(feat.geometry);
      for (let j = 0; j < extracted.length; j += 1) {
        lines.push(extracted[j]);
      }
    }
  }

  if (lines.length === 0 && steps) {
    for (let i = 0; i < steps.length; i += 1) {
      const valid = filterValidLine(steps[i].segment_coords);
      if (valid) lines.push(valid);
    }
  }

  return lines;
}

export function minPointToLinesMeters(
  pt: LonLat,
  lines: ReadonlyArray<ReadonlyArray<LonLat>>
): number {
  if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return Infinity;

  const refLon = pt[0];
  const refLat = pt[1];
  const cosLat = Math.cos(refLat * DEG_TO_RAD);
  const scaleX = DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const scaleY = DEG_TO_RAD * EARTH_RADIUS_M;

  let minDist = Infinity;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length < 2) continue;

    for (let j = 0; j < line.length - 1; j += 1) {
      const a = line[j];
      const b = line[j + 1];
      if (
        !Number.isFinite(a[0]) ||
        !Number.isFinite(a[1]) ||
        !Number.isFinite(b[0]) ||
        !Number.isFinite(b[1])
      ) {
        continue;
      }
      const ax = (a[0] - refLon) * scaleX;
      const ay = (a[1] - refLat) * scaleY;
      const bx = (b[0] - refLon) * scaleX;
      const by = (b[1] - refLat) * scaleY;
      const d = pointToSegmentDistMeters(0, 0, ax, ay, bx, by);
      if (d < minDist) {
        minDist = d;
        if (minDist === 0) return 0;
      }
    }
  }

  return minDist;
}

export function computeCorridorBounds(
  lines: ReadonlyArray<ReadonlyArray<LonLat>>
): [[number, number], [number, number]] | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  let found = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (let j = 0; j < line.length; j += 1) {
      const lon = line[j][0];
      const lat = line[j][1];
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      found = true;
      if (lon < minLon) minLon = lon;
      if (lat < minLat) minLat = lat;
      if (lon > maxLon) maxLon = lon;
      if (lat > maxLat) maxLat = lat;
    }
  }

  return found
    ? [
        [minLon, minLat],
        [maxLon, maxLat],
      ]
    : null;
}

export function computeRouteAlerts(params: ComputeRouteAlertsParams): RouteAlertItem[] {
  const {
    activeFaults,
    routesGeoJson,
    naiveRoutesGeoJson,
    showNaiveOverlay,
    steps,
    corridorIndex,
  } = params;

  if (!activeFaults.length) return [];

  const onRouteMeters = params.onRouteMeters ?? ON_ROUTE_METERS;
  const nearRouteMeters = params.nearRouteMeters ?? NEAR_ROUTE_METERS;
  const blockedBypassedMeters = params.blockedBypassedMeters ?? BLOCKED_BYPASSED_METERS;

  const activeLines = collectRouteLines(routesGeoJson, steps);
  const naiveLines =
    showNaiveOverlay && naiveRoutesGeoJson ? collectRouteLines(naiveRoutesGeoJson) : [];

  if (activeLines.length === 0 && naiveLines.length === 0) return [];

  const activeStepIds = new Set<string>();
  if (activeLines.length > 0 && steps) {
    for (let i = 0; i < steps.length; i += 1) {
      if (steps[i].corridor_id) {
        activeStepIds.add(steps[i].corridor_id);
      }
    }
  }

  const activeBounds = activeLines.length > 0 ? computeCorridorBounds(activeLines) : null;
  const naiveBounds = naiveLines.length > 0 ? computeCorridorBounds(naiveLines) : null;
  const maxThresholdMeters = Math.max(onRouteMeters, nearRouteMeters, blockedBypassedMeters);

  const alerts: RouteAlertItem[] = [];

  for (let i = 0; i < activeFaults.length; i += 1) {
    const fault = activeFaults[i];
    if (fault.status === "CLEAR") continue;

    let corridorLines = corridorIndex.linesById.get(fault.corridor_id);
    if (!corridorLines || corridorLines.length === 0) {
      if (steps) {
        const fallbackLines: LonLat[][] = [];
        for (let j = 0; j < steps.length; j += 1) {
          const step = steps[j];
          if (step.corridor_id === fault.corridor_id && step.segment_coords) {
            const valid = filterValidLine(step.segment_coords);
            if (valid) fallbackLines.push(valid);
          }
        }
        if (fallbackLines.length > 0) {
          corridorLines = fallbackLines;
        }
      }
    }

    if (!corridorLines || corridorLines.length === 0) continue;

    const cBounds = computeCorridorBounds(corridorLines);
    if (!cBounds) continue;

    const refLat = 0.5 * (cBounds[0][1] + cBounds[1][1]);
    const cosLat = Math.cos(refLat * DEG_TO_RAD);
    const marginLat = (maxThresholdMeters / METERS_PER_DEG_LAT) * 1.5;
    const marginLon = marginLat / Math.max(0.2, Math.abs(cosLat));
    const expandedBbox: BBox = [
      [cBounds[0][0] - marginLon, cBounds[0][1] - marginLat],
      [cBounds[1][0] + marginLon, cBounds[1][1] + marginLat],
    ];

    const isStepOnActive = activeStepIds.has(fault.corridor_id);

    let activeMatch: ClosestMatch | null = null;
    if (activeLines.length > 0) {
      activeMatch = closestCorridorToRoute(
        corridorLines,
        activeLines,
        cBounds,
        isStepOnActive ? null : expandedBbox,
        isStepOnActive ? null : activeBounds
      );
    }

    let relation: RouteAlertRelation | null = null;
    let distanceMeters = Infinity;
    let lngLat: LonLat | null = null;

    if (
      activeLines.length > 0 &&
      activeMatch &&
      (isStepOnActive || activeMatch.distanceMeters <= onRouteMeters)
    ) {
      relation = "on_route";
      distanceMeters = activeMatch.distanceMeters;
      lngLat = activeMatch.lngLat;
    } else if (
      activeLines.length > 0 &&
      activeMatch &&
      activeMatch.distanceMeters <= nearRouteMeters
    ) {
      relation = "near_route";
      distanceMeters = activeMatch.distanceMeters;
      lngLat = activeMatch.lngLat;
    } else if (fault.status === "EDGE_BLOCK" && showNaiveOverlay && naiveLines.length > 0) {
      const naiveMatch = closestCorridorToRoute(
        corridorLines,
        naiveLines,
        cBounds,
        expandedBbox,
        naiveBounds
      );
      if (naiveMatch && naiveMatch.distanceMeters <= blockedBypassedMeters) {
        relation = "blocked_bypassed";
        distanceMeters = naiveMatch.distanceMeters;
        lngLat = naiveMatch.lngLat;
      }
    }

    if (!relation || !lngLat) continue;

    alerts.push({
      corridorId: fault.corridor_id,
      displayName: fault.display_name,
      category: fault.category,
      status: fault.status,
      uniqueSessions: fault.unique_ephemeral_sessions,
      quorumThreshold: fault.quorum_threshold,
      notes: [...fault.notes],
      relation,
      distanceMeters,
      lngLat,
    });
  }

  alerts.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.status] - SEVERITY_RANK[a.status];
    if (sevDiff !== 0) return sevDiff;

    const relDiff = RELATION_RANK[b.relation] - RELATION_RANK[a.relation];
    if (relDiff !== 0) return relDiff;

    if (a.distanceMeters !== b.distanceMeters) {
      return a.distanceMeters - b.distanceMeters;
    }

    return a.corridorId.localeCompare(b.corridorId);
  });

  return alerts;
}
