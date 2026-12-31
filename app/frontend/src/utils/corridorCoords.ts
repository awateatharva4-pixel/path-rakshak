import type { GeoJsonFeatureCollection } from "../types/api";

const coordsCache = new WeakMap<GeoJsonFeatureCollection, Map<string, number[][]>>();
const EMPTY_COORDS_MAP = new Map<string, number[][]>();

/**
 * Shared weak-mapped corridor coordinate lookup keyed by baseGeoJson object identity.
 * Builds at most once per city load and is GC'd cleanly when switching cities.
 */
export function getCorridorCoordsMap(
  baseGeoJson: GeoJsonFeatureCollection | null
): Map<string, number[][]> {
  if (!baseGeoJson?.features) return EMPTY_COORDS_MAP;
  const cached = coordsCache.get(baseGeoJson);
  if (cached) return cached;

  const map = new Map<string, number[][]>();
  for (const f of baseGeoJson.features) {
    const props = f.properties;
    if (props?.feature_kind && props.feature_kind !== "corridor") continue;
    const cid = String(props?.corridor_id ?? props?.id ?? f.id ?? "");
    if (!cid || !f.geometry) continue;
    if (f.geometry.type === "LineString") {
      const coords = f.geometry.coordinates as number[][];
      if (Array.isArray(coords) && coords.length >= 2) {
        map.set(cid, coords);
      }
    } else if (f.geometry.type === "MultiLineString") {
      const flat: number[][] = [];
      for (const line of f.geometry.coordinates as number[][][]) {
        if (!Array.isArray(line)) continue;
        for (const pt of line) {
          if (!Array.isArray(pt) || pt.length < 2) continue;
          const prev = flat[flat.length - 1];
          if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
            flat.push([pt[0], pt[1]]);
          }
        }
      }
      if (flat.length >= 2) map.set(cid, flat);
    }
  }
  coordsCache.set(baseGeoJson, map);
  return map;
}
