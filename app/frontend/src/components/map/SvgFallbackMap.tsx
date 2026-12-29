import React, { useMemo } from "react";
import { splitBaseGeoJson } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { GeoJsonFeature, GeoJsonFeatureCollection, PoiType } from "../../types/api";
import { cityShortLabel } from "../../utils/plainLabels";

const VIEW_W = 800;
const VIEW_H = 520;
const MAX_BG_CORRIDORS = 600;

function collectCoords(coords: unknown, out: Array<[number, number]>): void {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    out.push([coords[0], coords[1]]);
    return;
  }
  for (const item of coords) collectCoords(item, out);
}

function ringToD(ring: number[][], project: (lon: number, lat: number) => [number, number], close: boolean): string {
  if (ring.length === 0) return "";
  const cmds = ring.map((pt, idx) => {
    const [x, y] = project(pt[0], pt[1]);
    return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  });
  if (close) cmds.push("Z");
  return cmds.join(" ");
}

function geometryToPath(
  geom: GeoJsonFeature["geometry"],
  project: (lon: number, lat: number) => [number, number]
): string {
  if (geom.type === "LineString") {
    return ringToD(geom.coordinates as number[][], project, false);
  }
  if (geom.type === "MultiLineString") {
    return (geom.coordinates as number[][][]).map((line) => ringToD(line, project, false)).join(" ");
  }
  if (geom.type === "Polygon") {
    return (geom.coordinates as number[][][]).map((ring) => ringToD(ring, project, true)).join(" ");
  }
  if (geom.type === "MultiPolygon") {
    return (geom.coordinates as number[][][][])
      .flatMap((poly) => poly.map((ring) => ringToD(ring, project, true)))
      .join(" ");
  }
  return "";
}

function poiLetter(poiType: PoiType | string | undefined): string {
  if (poiType === "hospital") return "H";
  if (poiType === "school") return "S";
  return "M";
}

function poiColor(poiType: PoiType | string | undefined): string {
  if (poiType === "hospital") return "#9a2c20";
  if (poiType === "school") return "#1e3a5f";
  return "#b45309";
}

export const SvgFallbackMap: React.FC<{ isDusk: boolean; showBlocked?: boolean }> = ({
  isDusk,
  showBlocked = true,
}) => {
  const { baseGeoJson, baseMap, simulation, showNaiveOverlay, setSelectedEdge } = useApp();

  const split = useMemo(() => splitBaseGeoJson(baseGeoJson), [baseGeoJson]);

  const sampledCorridors = useMemo(() => {
    const all = split.corridors.features;
    if (all.length <= MAX_BG_CORRIDORS) return all;
    const step = all.length / MAX_BG_CORRIDORS;
    const picked: GeoJsonFeature[] = [];
    for (let i = 0; i < MAX_BG_CORRIDORS; i += 1) {
      picked.push(all[Math.min(all.length - 1, Math.floor(i * step))]);
    }
    return picked;
  }, [split.corridors.features]);

  const activeFeatures = useMemo(
    () => ((simulation?.routes_geojson as GeoJsonFeatureCollection | undefined)?.features ?? []),
    [simulation?.routes_geojson]
  );
  const naiveFeatures = useMemo(
    () =>
      showNaiveOverlay
        ? ((simulation?.naive_routes_geojson as GeoJsonFeatureCollection | undefined)?.features ?? [])
        : [],
    [showNaiveOverlay, simulation?.naive_routes_geojson]
  );
  const disruptedFeatures = useMemo(() => {
    if (!showBlocked) return [];
    const explicit =
      (simulation?.disrupted_geojson as GeoJsonFeatureCollection | undefined)?.features ?? [];
    if (explicit.length > 0) return explicit;
    const states = simulation?.corridor_states;
    if (!states) return [];
    return split.corridors.features.filter((f) => {
      const id = String(f.properties.id ?? f.properties.corridor_id ?? f.id);
      const st = states[id]?.status;
      return st === "disrupted" || st === "quorum_blocked";
    });
  }, [showBlocked, simulation?.disrupted_geojson, simulation?.corridor_states, split.corridors.features]);

  const project = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (const f of sampledCorridors) collectCoords(f.geometry.coordinates, pts);
    for (const f of split.wards.features) collectCoords(f.geometry.coordinates, pts);
    for (const f of activeFeatures) collectCoords(f.geometry.coordinates, pts);
    for (const f of naiveFeatures) collectCoords(f.geometry.coordinates, pts);
    for (const f of disruptedFeatures) collectCoords(f.geometry.coordinates, pts);
    for (const p of baseMap?.pois ?? []) pts.push([p.lon, p.lat]);
    for (const w of baseMap?.wards ?? []) {
      if (w.lon != null && w.lat != null) pts.push([w.lon, w.lat]);
    }

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of pts) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    if (!Number.isFinite(minLon)) {
      const [cLon, cLat] = baseMap?.center ?? [74.24, 16.701];
      minLon = cLon - 0.02;
      maxLon = cLon + 0.02;
      minLat = cLat - 0.015;
      maxLat = cLat + 0.015;
    }

    const padLon = Math.max(0.002, (maxLon - minLon) * 0.08);
    const padLat = Math.max(0.002, (maxLat - minLat) * 0.08);
    minLon -= padLon;
    maxLon += padLon;
    minLat -= padLat;
    maxLat += padLat;

    const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180) || 1;
    const lonSpan = Math.max(1e-4, (maxLon - minLon) * cosLat);
    const latSpan = Math.max(1e-4, maxLat - minLat);
    const pad = 28;
    const scale = Math.min((VIEW_W - pad * 2) / lonSpan, (VIEW_H - pad * 2) / latSpan);
    const offsetX = (VIEW_W - lonSpan * scale) / 2;
    const offsetY = (VIEW_H - latSpan * scale) / 2;

    return (lon: number, lat: number): [number, number] => [
      offsetX + (lon - minLon) * cosLat * scale,
      VIEW_H - (offsetY + (lat - minLat) * scale),
    ];
  }, [sampledCorridors, split.wards.features, activeFeatures, naiveFeatures, disruptedFeatures, baseMap]);

  const isolatedWardSet = useMemo(() => {
    const set = new Set<string>();
    for (const ws of simulation?.ward_states ?? []) {
      if (!ws.reachable) set.add(ws.ward_id);
    }
    return set;
  }, [simulation?.ward_states]);

  const basePois = baseMap?.pois;
  const poiList = useMemo(() => {
    if (basePois && basePois.length > 0) {
      return basePois.map((p) => ({
        id: p.poi_id,
        name: p.poi_name,
        type: p.poi_type,
        lon: p.lon,
        lat: p.lat,
      }));
    }
    return split.pois.features
      .filter((f) => f.geometry.type === "Point")
      .map((f) => {
        const coords = f.geometry.coordinates as number[];
        return {
          id: String(f.properties.poi_id ?? f.id),
          name: String(f.properties.poi_name ?? f.properties.name ?? f.id),
          type: f.properties.poi_type ?? "hospital",
          lon: coords[0],
          lat: coords[1],
        };
      });
  }, [basePois, split.pois.features]);

  const cityName = cityShortLabel(baseMap?.city_id);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: isDusk ? "#26323e" : "#f4f0e6",
      }}
    >
      <div
        className="frosted-pill"
        style={{
          position: "absolute",
          top: 60,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 12,
          padding: "5px 12px",
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 700,
          color: "var(--text-primary)",
          whiteSpace: "nowrap",
          maxWidth: "calc(100% - 28px)",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        Lite Map View (live routes, low-graphics mode)
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Lite map view for ${cityName} showing safe routes, blocked roads, and neighborhood landmarks`}
        style={{ width: "100%", height: "100%", display: "block" }}
      >
        <rect width={VIEW_W} height={VIEW_H} fill={isDusk ? "#26323e" : "#f4f0e6"} />

        {split.wards.features.map((w) => {
          const wardId = String(w.properties.ward_id ?? w.id);
          const isolated = isolatedWardSet.has(wardId);
          const d = geometryToPath(w.geometry, project);
          if (!d) return null;
          return (
            <path
              key={wardId}
              d={d}
              fill={isolated ? "#9a2c20" : isDusk ? "#31404f" : "#e4ddd0"}
              fillOpacity={isolated ? 0.24 : 0.28}
              stroke={isolated ? (isDusk ? "#e05a47" : "#9a2c20") : isDusk ? "#4b5d70" : "#c4bba8"}
              strokeWidth={1.2}
            />
          );
        })}

        {sampledCorridors.map((f) => {
          const id = String(f.properties.id ?? f.properties.corridor_id ?? f.id);
          const d = geometryToPath(f.geometry, project);
          if (!d) return null;
          const st = simulation?.corridor_states?.[id];
          const isLarge = sampledCorridors.length > 200;
          const isBlocked =
            showBlocked && (st?.status === "disrupted" || st?.status === "quorum_blocked");
          const isFlagged =
            st?.status === "repaired" || isBlocked || st?.quorum_status === "CAUTION";
          let stroke = isDusk ? (f.properties.lit ? "#f4c95d" : "#546475") : "#b5afa2";
          if (st?.status === "repaired") stroke = isDusk ? "#4ade80" : "#2c5e4f";
          else if (isBlocked) stroke = isDusk ? "#e05a47" : "#9a2c20";
          else if (st?.quorum_status === "CAUTION") stroke = isDusk ? "#e08e45" : "#b86b35";
          else if (!isDusk && f.properties.mode === "bus") stroke = "#2c5e4f";
          else if (!isDusk && f.properties.mode === "bridge") stroke = "#1e3a5f";

          return (
            <path
              key={id}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={isFlagged ? 2.8 : isLarge ? 1.3 : 2.2}
              strokeLinecap="round"
              strokeOpacity={isFlagged ? 0.85 : isLarge ? 0.3 : 0.72}
              style={{ cursor: "pointer" }}
              onClick={() =>
                setSelectedEdge({
                  id,
                  name: String(f.properties.name ?? f.properties.display_name ?? `Road ${id}`),
                  mode: f.properties.mode ?? f.properties.ui_mode ?? "road",
                  lit: Boolean(f.properties.lit),
                  lit_source: f.properties.lit_source ?? "highway_proxy",
                  step_free: Boolean(f.properties.step_free ?? true),
                  step_source: f.properties.step_source ?? "osm_tag",
                  static_caution_tier: Number(f.properties.static_caution_tier ?? 0),
                  dynamic_gate_tag: f.properties.dynamic_gate_tag ?? null,
                  default_fault_type: f.properties.default_fault_type,
                  repair_id: f.properties.repair_id ?? null,
                })
              }
            >
              <title>{f.properties.name}</title>
            </path>
          );
        })}

        {disruptedFeatures.map((f, idx) => {
          const d = geometryToPath(f.geometry, project);
          if (!d) return null;
          return (
            <path
              key={`disrupted-${idx}`}
              d={d}
              fill="none"
              stroke="#9a2c20"
              strokeWidth={4}
              strokeDasharray="6 4"
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })}

        {naiveFeatures.map((f, idx) => {
          const d = geometryToPath(f.geometry, project);
          if (!d) return null;
          return (
            <path
              key={`naive-${idx}`}
              d={d}
              fill="none"
              stroke="#b86b35"
              strokeWidth={2.8}
              strokeDasharray="7 5"
              strokeLinecap="round"
              pointerEvents="none"
            />
          );
        })}

        {activeFeatures.map((f, idx) => {
          const d = geometryToPath(f.geometry, project);
          if (!d) return null;
          return (
            <g key={`active-${idx}`} pointerEvents="none">
              <path
                d={d}
                fill="none"
                stroke={isDusk ? "#34d399" : "#ffffff"}
                strokeWidth={isDusk ? 10.5 : 9.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={isDusk ? 0.36 : 0.96}
              />
              <path
                d={d}
                fill="none"
                stroke={isDusk ? "#34d399" : "#2c5e4f"}
                strokeWidth={5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={d}
                className="route-dash"
                fill="none"
                stroke={isDusk ? "#ecfdf5" : "#d1fae5"}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={0.9}
              />
            </g>
          );
        })}

        {poiList.map((poi) => {
          const [cx, cy] = project(poi.lon, poi.lat);
          const r = poi.type === "hospital" ? 9.5 : 8;
          return (
            <g key={poi.id} transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}>
              <title>{poi.name}</title>
              <circle r={r} fill={poiColor(poi.type)} stroke="#fcfbf8" strokeWidth={2} />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fill="#fcfbf8"
                fontSize={10}
                fontWeight={700}
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {poiLetter(poi.type)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
