import React, { useEffect, useId, useMemo, useRef } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { GeoJsonFeatureCollection, ItineraryStep, UiMode } from "../../types/api";
import { resolveActiveRouteView } from "../../utils/activeRoute";
import { getCorridorCoordsMap } from "../../utils/corridorCoords";
import {
  cleanPoiName,
  cleanWardZoneName,
  formatBusLinkLabel,
  POLICY_LABELS,
  sourcePlainInfo,
  uiModePlain,
} from "../../utils/plainLabels";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface MergedStep extends ItineraryStep {
  mergedCoords: number[][] | null;
}

function appendDedup(target: number[][], incoming: number[][] | null | undefined): void {
  if (!incoming || incoming.length === 0) return;
  for (const pt of incoming) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const prev = target[target.length - 1];
    if (!prev || prev[0] !== pt[0] || prev[1] !== pt[1]) {
      target.push([pt[0], pt[1]]);
    }
  }
}

function mergeAdjacentSteps(steps: ItineraryStep[]): MergedStep[] {
  const merged: MergedStep[] = [];
  for (const s of steps) {
    const cleanName = formatBusLinkLabel(cleanPoiName(s.display_name));
    const isFlooded = Boolean(s.flooded);
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.flooded) === isFlooded &&
      prev.display_name === cleanName &&
      prev.mode === s.mode &&
      prev.lit === s.lit &&
      prev.step_free === s.step_free
    ) {
      prev.minutes += s.minutes;
      if (s.load_ratio > prev.load_ratio) prev.load_ratio = s.load_ratio;
      if (s.segment_coords && s.segment_coords.length > 0) {
        if (!prev.mergedCoords) prev.mergedCoords = [];
        appendDedup(prev.mergedCoords, s.segment_coords);
      }
    } else {
      const coords: number[][] | null =
        s.segment_coords && s.segment_coords.length > 0 ? [] : null;
      if (coords) appendDedup(coords, s.segment_coords);
      merged.push({ ...s, display_name: cleanName, flooded: isFlooded, mergedCoords: coords });
    }
  }
  return merged;
}

function toUiMode(mode: string): UiMode {
  if (mode === "bridge") return "bridge";
  if (mode.includes("bus") || mode.includes("gtfs") || mode.includes("metro")) return "bus";
  return "road";
}

export const RouteStepsDrawer: React.FC<Props> = ({ open, onClose }) => {
  const {
    simulation,
    simError,
    engineerView,
    queryKind,
    policyMode,
    originWard,
    destinationId,
    baseMap,
    baseGeoJson,
    selectedEdge,
    setSelectedEdge,
    activeFallbackOptionId,
    setActiveFallbackOptionId,
    selectedStepIdx,
    setSelectedStepIdx,
    setSelectedStepCoords,
    setSelectedStepFlooded,
    clearSelectedStep,
    clearFocusedCorridor,
  } = useApp();
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const corridorCoordsById = useMemo(
    () => getCorridorCoordsMap(baseGeoJson as GeoJsonFeatureCollection | null),
    [baseGeoJson]
  );

  const activeView = useMemo(
    () => resolveActiveRouteView(simulation, activeFallbackOptionId),
    [simulation, activeFallbackOptionId]
  );
  const steps = useMemo(() => mergeAdjacentSteps(activeView.steps), [activeView.steps]);

  // Focus save/restore strictly on drawer open/close (never steal focus when selecting a step)
  useEffect(() => {
    if (!open) {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [open]);

  // Non-modal ordered Escape: clear popup/highlight first, second Escape closes drawer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (selectedEdge || selectedStepIdx !== null) {
          setSelectedEdge(null);
          clearSelectedStep();
          clearFocusedCorridor();
          return;
        }
        onClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, selectedEdge, selectedStepIdx, setSelectedEdge, clearSelectedStep, clearFocusedCorridor]);

  if (!open) return null;

  const stepSumMin = steps.reduce((acc, s) => acc + s.minutes, 0);
  const totalMin = activeView.etaMin ?? stepSumMin;

  const originName = cleanWardZoneName(
    baseMap?.wards.find((w) => w.ward_id === originWard)?.ward_name ?? originWard
  );
  const erName = cleanPoiName(simulation?.overlays.simulated_er_pre_alert.hospital_name);
  const destName = activeView.isFallback && activeView.destinationName
    ? cleanPoiName(activeView.destinationName)
    : queryKind === "nearest_er"
      ? erName || "Nearest Hospital"
      : queryKind === "custom_od" && destinationId
        ? cleanPoiName(
            baseMap?.pois.find((p) => p.poi_id === destinationId)?.poi_name ??
              cleanWardZoneName(baseMap?.wards.find((w) => w.ward_id === destinationId)?.ward_name) ??
              destinationId
          )
        : erName || "City Route";

  const isSameWard =
    queryKind === "custom_od" && destinationId !== null && destinationId === originWard;
  const emptyStepsMessage = simError
    ? "Couldn't load route steps. Close this drawer and tap Retry to try again."
    : !simulation
      ? "Calculating route steps…"
      : isSameWard
        ? "You are already in the destination neighborhood — 0 travel steps needed."
        : queryKind === "custom_od" || queryKind === "nearest_er"
          ? "No open route or safe detour found under current flood and neighbor-confirmed closures."
          : "Choose a destination or Hospital mode to see step-by-step directions.";

  const hasProxyLit = steps.some((s) => s.lit_source === "highway_proxy");
  const hasProxySteps = steps.some((s) => s.step_source === "highway_proxy");
  const fbOptions = activeView.isFallback ? (activeView.fallbackBundle?.options ?? []) : [];

  const handleStepClick = (step: MergedStep, idx: number) => {
    const coords =
      step.mergedCoords && step.mergedCoords.length >= 2
        ? step.mergedCoords
        : corridorCoordsById.get(step.corridor_id) ?? null;
    const meta = baseMap?.corridors.find((c) => c.corridor_id === step.corridor_id);
    setSelectedStepIdx(idx);
    setSelectedStepCoords(coords);
    setSelectedStepFlooded(Boolean(step.flooded));
    setSelectedEdge({
      id: step.corridor_id,
      name: step.display_name,
      mode: meta?.ui_mode ?? toUiMode(step.mode),
      lit: step.lit,
      lit_source: step.lit_source,
      step_free: step.step_free,
      step_source: step.step_source,
      static_caution_tier: meta?.static_caution_tier ?? 0,
      dynamic_gate_tag: meta?.dynamic_gate_tag ?? null,
      default_fault_type: meta?.default_fault_type,
      repair_id: meta?.repair_candidate ?? null,
    });
  };

  return (
    <aside
      role="region"
      aria-labelledby={titleId}
      className="frosted-panel route-steps-drawer"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <h2 id={titleId} className="serif-title" style={{ margin: 0, fontSize: 21, fontWeight: 600 }}>
            Turn-by-Turn Steps
          </h2>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, overflowWrap: "anywhere" }}>
            {originName} → {destName}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>
            {steps.length} {steps.length === 1 ? "step" : "steps"} ·{" "}
            {activeView.isFallback && activeView.activeOption
              ? `${activeView.activeOption.label}${activeView.activeOption.is_uncrowded_estimate ? " (uncrowded est.)" : ""}`
              : POLICY_LABELS[policyMode].label}
          </div>
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close turn-by-turn steps"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {fbOptions.length > 1 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Switch fallback route">
          {fbOptions.map((opt) => {
            const active = activeView.activeOption?.option_id === opt.option_id;
            return (
              <button
                key={opt.option_id}
                type="button"
                onClick={() => setActiveFallbackOptionId(opt.option_id)}
                aria-pressed={active}
                style={{
                  padding: "4px 8px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  border: active ? "1px solid var(--accent-sage)" : "1px solid var(--border-subtle)",
                  background: active ? "rgba(44, 94, 79, 0.14)" : "var(--bg-surface)",
                  color: active ? "var(--accent-sage)" : "var(--text-secondary)",
                  cursor: "pointer",
                }}
              >
                {cleanPoiName(opt.destination_name)} · {opt.eta_min.toFixed(1)}m
                {opt.flooded_crossings > 0 ? ` (${opt.flooded_crossings} flood)` : " (0 flood)"}
              </button>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
        Tap any step below to zoom to that road on the map.
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          scrollBehavior: "smooth",
        }}
      >
        {steps.length === 0 ? (
          <div className="glass-tile" style={{ padding: 14, fontSize: 13, color: "var(--text-secondary)" }}>
            {emptyStepsMessage}
          </div>
        ) : (
          steps.map((step, idx) => {
            const srcInfo = sourcePlainInfo(step.lit_source);
            const stepSrcInfo = step.step_source ? sourcePlainInfo(step.step_source) : null;
            const minLabel = step.minutes < 0.1 ? "<0.1 min" : `${step.minutes.toFixed(1)} min`;
            const isActive = selectedStepIdx === idx;
            return (
              <button
                key={`${step.corridor_id}-${step.step_idx}-${idx}`}
                type="button"
                data-tour={idx === 0 ? "first-route-step" : undefined}
                className="glass-tile"
                onClick={() => handleStepClick(step, idx)}
                aria-pressed={isActive}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: 11,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  cursor: "pointer",
                  border: isActive
                    ? "1.5px solid var(--accent-sage)"
                    : step.flooded
                      ? "1px solid rgba(217, 119, 6, 0.45)"
                      : "1px solid var(--border-subtle)",
                  background: isActive
                    ? "rgba(44, 94, 79, 0.10)"
                    : step.flooded
                      ? "rgba(254, 243, 199, 0.55)"
                      : undefined,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, fontWeight: 700, width: "100%" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere", color: "var(--text-primary)" }}>
                    {idx + 1}. {step.display_name}
                  </span>
                  <span className="tabular" style={{ whiteSpace: "nowrap", fontSize: 13, flexShrink: 0, color: "var(--text-primary)" }}>
                    {minLabel}
                  </span>
                </div>
                {step.flooded && (
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: "#92400e",
                    }}
                  >
                    <AlertTriangle size={12} aria-hidden="true" />
                    Flooded crossing (2.5× slower)
                  </div>
                )}
                {(() => {
                  const rep = baseMap?.active_faults.find((f) => f.corridor_id === step.corridor_id);
                  if (!rep) return null;
                  return (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#9a2c20",
                      }}
                    >
                      <AlertTriangle size={11} aria-hidden="true" />
                      Community report ({rep.unique_ephemeral_sessions}/{rep.quorum_threshold})
                    </div>
                  );
                })()}
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                    {uiModePlain(step.mode)}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    {step.lit ? (
                      <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                    ) : (
                      <XCircle size={13} color="var(--accent-terracotta-text, #8f4e1f)" aria-hidden="true" />
                    )}
                    {step.lit ? "Lit" : "Unlit"}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    {step.step_free ? (
                      <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                    ) : (
                      <XCircle size={13} color="var(--accent-terracotta-text, #8f4e1f)" aria-hidden="true" />
                    )}
                    {step.step_free ? "Step-free" : "Stairs"}
                  </span>
                  <span className={engineerView ? "mono" : undefined}>
                    {engineerView
                      ? `${step.load_ratio.toFixed(2)}×`
                      : step.load_ratio >= 1.2
                        ? "Busy"
                        : "Smooth"}
                  </span>
                  {engineerView && (
                    <>
                      <span className={srcInfo.cls} title={srcInfo.detail}>
                        Lit: {srcInfo.raw}
                      </span>
                      {stepSrcInfo && (
                        <span className={stepSrcInfo.cls} title={stepSrcInfo.detail}>
                          Steps: {stepSrcInfo.raw}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </button>
            );
          })
        )}
        {!engineerView && steps.length > 0 && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "4px 2px" }}>
            Streetlights: {hasProxyLit ? "mixed city & estimated data" : "city & map data"} · Step-free:{" "}
            {hasProxySteps ? "mostly estimated from road type" : "map tags"}
          </div>
        )}
      </div>

      <div
        style={{
          borderTop: "1px solid var(--border-subtle)",
          paddingTop: 10,
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          display: "flex",
          justifyContent: "space-between",
          fontWeight: 700,
          fontSize: 14,
        }}
      >
        <span>Total Trip Time</span>
        <span className="tabular">
          {steps.length === 0 ? "—" : `${totalMin.toFixed(1)} min`}
        </span>
      </div>
    </aside>
  );
};
