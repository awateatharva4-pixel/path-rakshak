import type { CorridorMeta, GeoJsonFeatureCollection, WardMeta } from "../types/api";
import { getCorridorCoordsMap } from "./corridorCoords";
import { cleanWardZoneName } from "./plainLabels";

const COS_BLR_LAT = Math.cos((12.97 * Math.PI) / 180);
const KM_PER_DEG_LAT = 111.32;

const FRIENDLY_GENERIC_MAP: Record<string, string> = {
  "Residential Corridor": "Side Street",
  "Living Street Corridor": "Local Lane",
  "Footway Corridor": "Footpath",
  "Tertiary Corridor": "Connector Road",
  "Secondary Corridor": "Main Area Road",
  "Primary Corridor": "Major Road",
  "Primary Link Corridor": "Major Road Link",
  "Secondary Link Corridor": "Area Road Link",
  "Tertiary Link Corridor": "Connector Link",
  "Unclassified Corridor": "Local Road",
  "Service Corridor": "Service Lane",
  "Trunk Corridor": "Highway Corridor",
  "Trunk Link Corridor": "Highway Ramp",
  "OSM Bus Corridor": "Bus Corridor",
};

export interface DisambiguatedLabel {
  title: string;
  subtitle: string | null;
  combined: string;
}

interface LabelResolver {
  getLabel: (corridorId: string, engineerView: boolean) => DisambiguatedLabel;
}

const resolverCache = new WeakMap<CorridorMeta[], Map<string, LabelResolver>>();

function approxDistKm(a: number[], b: number[]): number {
  const dx = (a[0] - b[0]) * KM_PER_DEG_LAT * COS_BLR_LAT;
  const dy = (a[1] - b[1]) * KM_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

function nearestWardName(pt: number[] | undefined, wards: WardMeta[]): string | null {
  if (!pt || pt.length < 2 || wards.length === 0) return null;
  let bestDist = Infinity;
  let bestName: string | null = null;
  for (let i = 0; i < wards.length; i += 1) {
    const w = wards[i];
    if (w.lon == null || w.lat == null) continue;
    const dx = (pt[0] - w.lon) * COS_BLR_LAT;
    const dy = pt[1] - w.lat;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      bestName = w.ward_name;
    }
  }
  return bestName ? cleanWardZoneName(bestName).replace(/\s+Zone$/i, "") : null;
}

export function friendlyCorridorTitle(rawName: string, engineerView: boolean): string {
  if (engineerView) return rawName;
  const trimmed = rawName.trim();
  if (FRIENDLY_GENERIC_MAP[trimmed]) return FRIENDLY_GENERIC_MAP[trimmed];
  if (trimmed.startsWith("OSM Bus Corridor")) return "Bus Corridor";
  return trimmed;
}

function computeSuffix(
  c: CorridorMeta,
  coords: number[][] | undefined,
  wards: WardMeta[]
): string | null {
  if (!coords || coords.length < 2 || wards.length === 0) return null;
  const start = coords[0];
  const end = coords[coords.length - 1];
  const mid = coords[Math.floor(coords.length / 2)];
  const spanKm = approxDistKm(start, end);
  const startWard = nearestWardName(start, wards);
  const endWard = nearestWardName(end, wards);

  if (c.ui_mode === "bus" || spanKm > 1.5) {
    if (startWard && endWard && startWard !== endWard) {
      return `${startWard} → ${endWard}`;
    }
    return null;
  }
  const midWard = nearestWardName(mid, wards) ?? startWard;
  return midWard ? `near ${midWard}` : null;
}

/**
 * Create/reuse a lazy per-ID corridor label resolver.
 * Never scans all 14,376 × 20 eagerly — only computes the requested row and its exact display_name group.
 */
export function createCorridorLabelResolver(
  corridors: CorridorMeta[],
  wards: WardMeta[],
  baseGeoJson: GeoJsonFeatureCollection | null
): LabelResolver {
  const geoKey = baseGeoJson ? `${wards.length}:g` : `${wards.length}:n`;
  let byKey = resolverCache.get(corridors);
  if (!byKey) {
    byKey = new Map();
    resolverCache.set(corridors, byKey);
  }
  const existing = byKey.get(geoKey);
  if (existing && baseGeoJson === null) return existing;

  const coordsMap = getCorridorCoordsMap(baseGeoJson);
  const byId = new Map<string, CorridorMeta>();
  const byName = new Map<string, CorridorMeta[]>();
  const rankCache = new Map<string, Map<string, number>>();
  const countCache = new Map<string, number>();
  const outCache = new Map<string, DisambiguatedLabel>();
  const suffixCache = new Map<string, string | null>();

  for (let i = 0; i < corridors.length; i += 1) {
    const c = corridors[i];
    byId.set(c.corridor_id, c);
  }

  const getSuffix = (c: CorridorMeta): string | null => {
    if (suffixCache.has(c.corridor_id)) return suffixCache.get(c.corridor_id) ?? null;
    const s = computeSuffix(c, coordsMap.get(c.corridor_id), wards);
    suffixCache.set(c.corridor_id, s);
    return s;
  };

  const ensureNameGroupRanked = (rawName: string) => {
    if (rankCache.has(rawName)) return;
    let group = byName.get(rawName);
    if (!group) {
      group = [];
      for (let i = 0; i < corridors.length; i += 1) {
        if (corridors[i].display_name === rawName) group.push(corridors[i]);
      }
      group.sort((a, b) => a.corridor_idx - b.corridor_idx);
      byName.set(rawName, group);
    }
    const bucketCounts = new Map<string, number>();
    const ranks = new Map<string, number>();
    for (let i = 0; i < group.length; i += 1) {
      const c = group[i];
      const suf = getSuffix(c) ?? "";
      const n = (bucketCounts.get(suf) ?? 0) + 1;
      bucketCounts.set(suf, n);
      ranks.set(c.corridor_id, n);
    }
    for (let i = 0; i < group.length; i += 1) {
      const c = group[i];
      const suf = getSuffix(c) ?? "";
      countCache.set(`${rawName}||${suf}`, bucketCounts.get(suf) ?? 1);
    }
    rankCache.set(rawName, ranks);
  };

  const resolver: LabelResolver = {
    getLabel(corridorId: string, engineerView: boolean): DisambiguatedLabel {
      const key = `${engineerView ? 1 : 0}:${corridorId}`;
      const hit = outCache.get(key);
      if (hit) return hit;
      const c = byId.get(corridorId);
      if (!c) {
        return { title: corridorId, subtitle: null, combined: corridorId };
      }
      const title = friendlyCorridorTitle(c.display_name, engineerView);
      const suf = getSuffix(c);
      let subtitle: string | null = suf;

      // Lazily compute deterministic (seg. N) rank only if this name could repeat
      ensureNameGroupRanked(c.display_name);
      const grpCount = countCache.get(`${c.display_name}||${suf ?? ""}`) ?? 1;
      if (grpCount > 1) {
        const rank = rankCache.get(c.display_name)?.get(c.corridor_id) ?? 1;
        subtitle = suf ? `${suf} (seg. ${rank})` : `seg. ${rank}`;
      }

      const result: DisambiguatedLabel = {
        title,
        subtitle,
        combined: subtitle ? `${title} · ${subtitle}` : title,
      };
      outCache.set(key, result);
      return result;
    },
  };

  if (baseGeoJson === null) byKey.set(geoKey, resolver);
  return resolver;
}
