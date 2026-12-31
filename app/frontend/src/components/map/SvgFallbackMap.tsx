import React, { useMemo } from "react";
import { splitBaseGeoJson } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { GeoJsonFeature, GeoJsonFeatureCollection, PoiType } from "../../types/api";
import { resolveActiveRouteView } from "../../utils/activeRoute";
import { cityShortLabel, cleanPoiName, formatBusLinkLabel } from "../../utils/plainLabels";
import {
  computeRouteAlerts,
  extractCorridorId,
  indexCorridorLines,
} from "../../utils/routeAlerts";

const VIEW_W = 800;
const VIEW_H = 520;
const MAX_BG_CORRIDORS = 600;
const DEFAULT_CENTER: [number, number] = [77.58, 12.96];

function collectCoords(coords: unknown, out: Array<[number, number]>): void {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    out.push([coords[0], coords[1]]);
    return;
  }
  for (const item of coords) collectCoords(item, out);
}

function ringToD(
  ring: number[][],
  project: (lon: number, lat: number) => [number, number],
  close: boolean
): string {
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
  const {
    baseGeoJson,
    baseMap,
    cityId,
    practiceFaultsByCity,
    simulation,
    showNaiveOverlay,
    selectedEdge,
    setSelectedEdge,
    focusedCorridor,
    activeFallbackOptionId,
    selectedStepCoords,
    clearSelectedStep,
  } = useApp();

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

  const activeView = useMemo(
    () => resolveActiveRouteView(simulation, activeFallbackOptionId),
    [simulation, activeFallbackOptionId]
  );
  const activeFeatures = useMemo(
    () => ((activeView.routesGeoJson as unknown as GeoJsonFeatureCollection | undefined)?.features ?? []),
    [activeView.routesGeoJson]
  );
  const selectedStepD = useMemo(() => {
    if (!selectedStepCoords || selectedStepCoords.length < 2) return "";
    return selectedStepCoords;
  }, [selectedStepCoords]);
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
      const [cLon, cLat] = baseMap?.center ?? DEFAULT_CENTER;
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

  const wardPaths = useMemo(
    () =>
      split.wards.features
        .map((w) => ({
          id: String(w.properties.ward_id ?? w.id),
          d: geometryToPath(w.geometry, project),
        }))
        .filter((x) => Boolean(x.d)),
    [split.wards.features, project]
  );

  const corridorPaths = useMemo(
    () =>
      sampledCorridors
        .map((f) => ({
          id: String(f.properties.id ?? f.properties.corridor_id ?? f.id),
          d: geometryToPath(f.geometry, project),
          props: f.properties,
          label: formatBusLinkLabel(String(f.properties.name ?? f.properties.display_name ?? "")),
        }))
        .filter((x) => Boolean(x.d)),
    [sampledCorridors, project]
  );

  const disruptedPaths = useMemo(
    () => disruptedFeatures.map((f) => geometryToPath(f.geometry, project)).filter(Boolean),
    [disruptedFeatures, project]
  );

  const naivePaths = useMemo(
    () => naiveFeatures.map((f) => geometryToPath(f.geometry, project)).filter(Boolean),
    [naiveFeatures, project]
  );

  const activePaths = useMemo(
    () => activeFeatures.map((f) => geometryToPath(f.geometry, project)).filter(Boolean),
    [activeFeatures, project]
  );

  const basePois = baseMap?.pois;
  const poiList = useMemo(() => {
    if (basePois && basePois.length > 0) {
      return basePois.map((p) => ({
        id: p.poi_id,
        name: cleanPoiName(p.poi_name),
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
          name: cleanPoiName(String(f.properties.poi_name ?? f.properties.name ?? f.id)),
          type: f.properties.poi_type ?? "hospital",
          lon: coords[0],
          lat: coords[1],
        };
      });
  }, [basePois, split.pois.features]);

  const { corridorIndex, corridorPropsById } = useMemo(() => {
    const propsMap = new Map<string, GeoJsonFeature["properties"]>();
    const idx = indexCorridorLines(split.corridors.features, propsMap);
    return { corridorIndex: idx, corridorPropsById: propsMap };
  }, [split.corridors.features]);

  const routeAlerts = useMemo(
    () =>
      computeRouteAlerts({
        activeFaults: baseMap?.active_faults ?? [],
        routesGeoJson: activeView.routesGeoJson,
        naiveRoutesGeoJson: simulation?.naive_routes_geojson,
        showNaiveOverlay,
        steps: activeView.steps,
        corridorIndex,
      }),
    [
      baseMap?.active_faults,
      activeView.routesGeoJson,
      simulation?.naive_routes_geojson,
      showNaiveOverlay,
      activeView.steps,
      corridorIndex,
    ]
  );

  const focusedFeature = useMemo(() => {
    const id = focusedCorridor?.corridorId ?? selectedEdge?.id;
    if (!id) return null;
    return (
      split.corridors.features.find((f) => extractCorridorId(f) === id) ?? null
    );
  }, [focusedCorridor?.corridorId, selectedEdge?.id, split.corridors.features]);

  const focusedPath = useMemo(
    () => (focusedFeature ? geometryToPath(focusedFeature.geometry, project) : ""),
    [focusedFeature, project]
  );

  const focusedColor = useMemo(() => {
    const id = focusedCorridor?.corridorId ?? selectedEdge?.id;
    if (!id) return isDusk ? "#34d399" : "#0f9f6e";
    if (practiceFaultsByCity[cityId]?.[id]) return isDusk ? "#f87171" : "#dc2626";
    const st = simulation?.corridor_states?.[id];
    const fault = baseMap?.active_faults.find((f) => f.corridor_id === id);
    if (
      st?.status === "disrupted" ||
      st?.status === "quorum_blocked" ||
      fault?.status === "EDGE_BLOCK"
    ) {
      return isDusk ? "#f87171" : "#dc2626";
    }
    if (
      fault?.status === "CAUTION" ||
      fault?.status === "UNVERIFIED_LOGGED" ||
      st?.quorum_status === "CAUTION" ||
      (fault && fault.unique_ephemeral_sessions >= 1)
    ) {
      return isDusk ? "#fbbf24" : "#d97706";
    }
    return isDusk ? "#34d399" : "#0f9f6e";
  }, [
    focusedCorridor?.corridorId,
    selectedEdge?.id,
    practiceFaultsByCity,
    cityId,
    simulation?.corridor_states,
    baseMap?.active_faults,
    isDusk,
  ]);

  const openAlertEdge = (corridorId: string, fallbackName: string) => {
    const props = corridorPropsById.get(corridorId);
    const meta = baseMap?.corridors.find((c) => c.corridor_id === corridorId);
    clearSelectedStep();
    setSelectedEdge({
      id: corridorId,
      name: formatBusLinkLabel(
        String(props?.name ?? props?.display_name ?? meta?.display_name ?? fallbackName)
      ),
      mode: props?.mode ?? props?.ui_mode ?? meta?.ui_mode ?? "road",
      lit: Boolean(props?.lit ?? meta?.lit ?? true),
      lit_source: props?.lit_source ?? meta?.lit_source ?? "highway_proxy",
      step_free: Boolean(props?.step_free ?? meta?.step_free ?? true),
      step_source: props?.step_source ?? meta?.step_source ?? "osm_tag",
      static_caution_tier: Number(props?.static_caution_tier ?? meta?.static_caution_tier ?? 0),
      dynamic_gate_tag: props?.dynamic_gate_tag ?? meta?.dynamic_gate_tag ?? null,
      default_fault_type: props?.default_fault_type ?? meta?.default_fault_type,
      repair_id: props?.repair_id ?? null,
    });
  };

  const cityName = cityShortLabel(baseMap?.city_id);
  const isLarge = sampledCorridors.length > 200;
  const blockedStroke = isDusk ? "#e05a47" : "#9a2c20";
  const naiveStroke = isDusk ? "#f59e0b" : "#b86b35";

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

        {wardPaths.map(({ id, d }) => {
          const isolated = isolatedWardSet.has(id);
          return (
            <path
              key={id}
              d={d}
              fill={isolated ? blockedStroke : isDusk ? "#31404f" : "#e4ddd0"}
              fillOpacity={isolated ? 0.14 : isLarge ? 0.08 : 0.2}
              stroke={isolated ? blockedStroke : isDusk ? "#4b5d70" : "#c4bba8"}
              strokeWidth={1.1}
            />
          );
        })}

        {corridorPaths.map(({ id, d, props, label }) => {
          const st = simulation?.corridor_states?.[id];
          const isBlocked =
            showBlocked && (st?.status === "disrupted" || st?.status === "quorum_blocked");
          const isFlagged =
            st?.status === "repaired" || isBlocked || st?.quorum_status === "CAUTION";
          let stroke = isDusk ? (props.lit ? "#f4c95d" : "#546475") : "#b5afa2";
          if (st?.status === "repaired") stroke = isDusk ? "#4ade80" : "#2c5e4f";
          else if (isBlocked) stroke = blockedStroke;
          else if (st?.quorum_status === "CAUTION") stroke = isDusk ? "#e08e45" : "#b86b35";
          else if (!isDusk && props.mode === "bus") stroke = "#2c5e4f";
          else if (!isDusk && props.mode === "bridge") stroke = "#1e3a5f";

          const roadName = label || `Road ${id}`;
          const openEdge = () =>
            setSelectedEdge({
              id,
              name: roadName,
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

          return (
            <path
              key={id}
              d={d}
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${roadName}`}
              fill="none"
              stroke={stroke}
              strokeWidth={isBlocked ? 1.8 : isFlagged ? 2.6 : isLarge ? 1.2 : 2.1}
              strokeLinecap="round"
              strokeOpacity={isBlocked ? 0.45 : isFlagged ? 0.85 : isLarge ? 0.28 : 0.72}
              style={{ cursor: "pointer" }}
              onClick={openEdge}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openEdge();
                }
              }}
            >
              <title>{roadName}</title>
            </path>
          );
        })}

        {disruptedPaths.map((d, idx) => (
          <path
            key={`disrupted-${idx}`}
            d={d}
            fill="none"
            stroke={blockedStroke}
            strokeWidth={2.8}
            strokeDasharray="5 4"
            strokeLinecap="round"
            pointerEvents="none"
          />
        ))}

        {naivePaths.map((d, idx) => (
          <g key={`naive-${idx}`} pointerEvents="none">
            <path
              d={d}
              fill="none"
              stroke={isDusk ? "#1e293b" : "#fcfbf8"}
              strokeWidth={5}
              strokeLinecap="round"
              strokeOpacity={0.72}
            />
            <path
              d={d}
              fill="none"
              stroke={naiveStroke}
              strokeWidth={2.8}
              strokeDasharray="10 6"
              strokeLinecap="round"
            />
          </g>
        ))}

        {activePaths.map((d, idx) => (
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
              stroke={activeView.isFallback && activeView.isCautionOrRisk ? "#d97706" : isDusk ? "#34d399" : "#2c5e4f"}
              strokeWidth={5}
              strokeDasharray={activeView.isFallback && activeView.isCautionOrRisk ? "6 4" : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))}

        {Array.isArray(selectedStepD) && selectedStepD.length >= 2 && (
          <path
            d={ringToD(selectedStepD, project, false)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={10}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={0.75}
            pointerEvents="none"
          />
        )}

        {focusedPath && (
          <g pointerEvents="none">
            <path
              d={focusedPath}
              fill="none"
              stroke={focusedColor}
              strokeWidth={15}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity={0.34}
            />
            <path
              d={focusedPath}
              fill="none"
              stroke={focusedColor}
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity={0.98}
            />
          </g>
        )}

        {routeAlerts.map((alert) => {
          const [cx, cy] = project(alert.lngLat[0], alert.lngLat[1]);
          const isBlocked = alert.status === "EDGE_BLOCK";
          const isCaution = alert.status === "CAUTION";
          const relationLabel =
            alert.relation === "on_route"
              ? "On your route"
              : alert.relation === "near_route"
                ? "Near your route"
                : "Closed — bypassed";
          const label = `${alert.displayName}: ${relationLabel}`;
          return (
            <g
              key={`alert-${alert.corridorId}`}
              transform={`translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`}
              role="button"
              tabIndex={0}
              aria-label={`Inspect reported road ${label}`}
              style={{ cursor: "pointer" }}
              onClick={() => openAlertEdge(alert.corridorId, alert.displayName)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openAlertEdge(alert.corridorId, alert.displayName);
                }
              }}
            >
              <title>{label}</title>
              {isBlocked ? (
                <>
                  <polygon points="0,-10 10,0 0,10 -10,0" fill="#b51f24" stroke="#fcfbf8" strokeWidth={2} />
                  <text textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize={11} fontWeight={800}>×</text>
                </>
              ) : isCaution ? (
                <>
                  <polygon points="0,-10 10,8 -10,8" fill="#eab308" stroke="#7a5200" strokeWidth={1.8} strokeLinejoin="round" />
                  <text y={2} textAnchor="middle" dominantBaseline="central" fill="#181b1e" fontSize={11} fontWeight={800}>!</text>
                </>
              ) : (
                <>
                  <circle r={8.5} fill={isDusk ? "#2d2616" : "#fef3c7"} stroke={isDusk ? "#f4c95d" : "#7a5200"} strokeWidth={1.8} />
                  <text textAnchor="middle" dominantBaseline="central" fill={isDusk ? "#f4c95d" : "#181b1e"} fontSize={10.5} fontWeight={800}>i</text>
                </>
              )}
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
