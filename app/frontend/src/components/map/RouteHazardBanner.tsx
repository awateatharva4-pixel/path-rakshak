import React, { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, MapPin, ShieldAlert } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { getCorridorCoordsMap } from "../../utils/corridorCoords";
import { createCorridorLabelResolver } from "../../utils/corridorLabels";
import { FAULT_LABELS } from "../../utils/plainLabels";
import { classifyRouteHazards, type RouteHazardWarning } from "../../utils/routeHazards";
import { resolveActiveRouteView } from "../../utils/activeRoute";

export const RouteHazardBanner: React.FC = () => {
  const {
    baseMap,
    baseGeoJson,
    simulation,
    cityId,
    queryKind,
    engineerView,
    activeFallbackOptionId,
    practiceFaultsByCity,
    setSelectedEdge,
    setSelectedStepCoords,
    setSelectedStepFlooded,
  } = useApp();
  const [expanded, setExpanded] = useState(false);

  const coordsMap = useMemo(() => getCorridorCoordsMap(baseGeoJson), [baseGeoJson]);
  const labelResolver = useMemo(
    () =>
      createCorridorLabelResolver(
        baseMap?.corridors ?? [],
        baseMap?.wards ?? [],
        baseGeoJson
      ),
    [baseMap?.corridors, baseMap?.wards, baseGeoJson]
  );

  const warnings = useMemo(() => {
    if (queryKind === "city_sweep" || !simulation) return [];
    const activeView = resolveActiveRouteView(simulation, activeFallbackOptionId);
    const activeCoords: number[][] = [];
    const fc = activeView.routesGeoJson as
      | { features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }> }
      | null;
    for (const f of fc?.features ?? []) {
      const g = f?.geometry;
      if (!g || !Array.isArray(g.coordinates)) continue;
      if (g.type === "LineString") {
        for (const pt of g.coordinates as number[][]) activeCoords.push(pt);
      } else if (g.type === "MultiLineString") {
        for (const line of g.coordinates as number[][][]) {
          for (const pt of line) activeCoords.push(pt);
        }
      }
    }
    return classifyRouteHazards({
      activeSteps: activeView.steps,
      activeRouteCoords: activeCoords,
      corridorStates: simulation.corridor_states,
      liveFaults: baseMap?.active_faults ?? [],
      practiceFaults: practiceFaultsByCity[cityId] ?? {},
      corridorCoordsMap: coordsMap,
      thresholdM: 400,
    });
  }, [
    queryKind,
    simulation,
    activeFallbackOptionId,
    baseMap?.active_faults,
    practiceFaultsByCity,
    cityId,
    coordsMap,
  ]);

  if (warnings.length === 0) return null;

  const onPathCount = warnings.filter((w) => w.tier === "on_path").length;
  const avoidedCount = warnings.filter((w) => w.tier === "avoided_detour").length;
  const nearCount = warnings.filter((w) => w.tier === "near_path").length;
  const hasPractice = warnings.some((w) => w.is_practice);

  const summaryParts: string[] = [];
  if (onPathCount > 0) summaryParts.push(`${onPathCount} on your route`);
  if (avoidedCount > 0) summaryParts.push(`${avoidedCount} avoided`);
  if (nearCount > 0) summaryParts.push(`${nearCount} nearby`);

  const handleZoomHazard = (w: RouteHazardWarning) => {
    setExpanded(false);
    const meta = baseMap?.corridors.find((c) => c.corridor_id === w.corridor_id);
    const coords = w.coords ?? coordsMap.get(w.corridor_id) ?? null;
    if (coords && coords.length >= 2) {
      setSelectedStepCoords(coords);
    }
    setSelectedStepFlooded(w.category === "waterlogging" && w.tier === "on_path");
    setSelectedEdge({
      id: w.corridor_id,
      name: w.display_name,
      mode: meta?.ui_mode ?? "road",
      lit: meta?.lit ?? true,
      lit_source: meta?.lit_source ?? "highway_proxy",
      step_free: meta?.step_free ?? true,
      step_source: meta?.step_source ?? "highway_proxy",
      static_caution_tier: meta?.static_caution_tier ?? 0,
      dynamic_gate_tag: meta?.dynamic_gate_tag ?? null,
      default_fault_type: meta?.default_fault_type ?? w.category,
      repair_id: meta?.repair_candidate ?? null,
    });
  };

  return (
    <div className="route-hazard-banner">
      <button
        type="button"
        className={`route-hazard-pill${onPathCount > 0 ? " is-alert" : ""}`}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {onPathCount > 0 ? (
          <ShieldAlert size={13} aria-hidden="true" />
        ) : (
          <AlertTriangle size={13} aria-hidden="true" />
        )}
        <span>{summaryParts.join(" · ")}</span>
        {hasPractice && (
          <span className="route-hazard-practice-tag">SIMULATED</span>
        )}
        {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
      </button>

      {expanded && (
        <div className="route-hazard-card frosted-panel" role="region" aria-label="Route hazard warnings">
          {warnings.map((w) => {
            const lbl = labelResolver.getLabel(w.corridor_id, engineerView);
            const cat = FAULT_LABELS[w.category]?.label ?? w.category;
            return (
              <div key={w.corridor_id} className="route-hazard-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 12.5, color: "var(--text-primary)", overflowWrap: "anywhere" }}>
                    {lbl.title}
                    {w.is_practice && (
                      <span className="badge-simulated" style={{ marginLeft: 6, fontSize: 9.5 }}>
                        Practice
                      </span>
                    )}
                  </div>
                  {lbl.subtitle && (
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{lbl.subtitle}</div>
                  )}
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 1 }}>
                    {cat} · {w.confirmations > 0 ? `${w.confirmations}/${w.quorum_threshold}` : "Flood"} · {w.detail}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleZoomHazard(w)}
                  style={{ minHeight: 28, padding: "3px 8px", fontSize: 11.5, flexShrink: 0 }}
                >
                  <MapPin size={12} aria-hidden="true" /> Zoom
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
