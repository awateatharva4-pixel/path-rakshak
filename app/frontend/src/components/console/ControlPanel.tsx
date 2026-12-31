import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
  ListOrdered,
  RotateCcw,
  Shield,
  Siren,
  Wrench,
} from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { GtfsMode, PolicyMode, QueryKind, SimulateResponse } from "../../types/api";
import {
  cleanPoiName,
  cleanWardZoneName,
  formatPoiTypeLabel,
  GTFS_LABELS,
  isolateReasonPlain,
  POLICY_LABELS,
  QUERY_LABELS,
  SEVERITY_PRESETS,
  severityPresetName,
} from "../../utils/plainLabels";

const POLICY_ORDER: PolicyMode[] = ["combined", "safe_lit", "step_free", "fastest_msa"];
const GTFS_ORDER: GtfsMode[] = ["full_gtfs", "osm_bus_fallback", "road_only"];
const QUERY_ORDER: QueryKind[] = ["city_sweep", "custom_od", "nearest_er"];

function buildWhyThisRoute(
  simulation: SimulateResponse | null,
  simError: string | null,
  policyMode: PolicyMode,
  gtfsMode: GtfsMode,
  previewRepairId: string | null,
  totalWards: number | null
): string {
  if (simError) {
    return simulation
      ? "Showing last saved route — couldn't update. Tap Retry."
      : "Couldn't load routes — tap Retry above to try again.";
  }
  if (!simulation) return "Calculating safe, lit, and step-free routes…";
  const { scenario, kpis, itinerary_steps: steps } = simulation;
  const reachedWards =
    totalWards != null ? Math.max(0, totalWards - kpis.isolated_wards) : null;
  const closedCount = scenario.corridors_cut;
  const busSteps = steps.filter((s) => s.mode.includes("bus") || s.mode.includes("gtfs")).length;
  const bridgeSteps = steps.filter((s) => s.mode === "bridge").length;
  const erSavedMin =
    kpis.naive_er_min != null ? Math.round(kpis.naive_er_min - kpis.effective_er_min) : 0;

  if (previewRepairId) {
    return totalWards != null && reachedWards != null
      ? `Previewing repair fix — ${reachedWards} of ${totalWards} neighborhoods can now reach help.`
      : "Previewing repair fix — neighborhood access updated.";
  }
  if (closedCount === 0) {
    const modePhrase = POLICY_LABELS[policyMode].label.toLowerCase();
    return `All roads open — showing the ${modePhrase} route${busSteps > 0 ? " with bus/metro links" : ""}.`;
  }

  const parts: string[] = [];
  parts.push(`Avoids ${closedCount.toLocaleString()} closed road${closedCount === 1 ? "" : "s"}`);
  if (policyMode === "safe_lit") parts.push("and dark lanes");
  else if (policyMode === "step_free") parts.push("and stairs");

  let transitClause = "";
  if (gtfsMode !== "road_only" && busSteps > 0) {
    transitClause = "; uses bus/metro links to prevent crowding";
  } else if (bridgeSteps > 0) {
    transitClause = "; uses high-ground bridges";
  } else if (kpis.max_edge_load_ratio <= 1.15) {
    transitClause = "; spreads traffic to avoid bottlenecks";
  }

  const savedClause = erSavedMin >= 1 ? ` (saves ~${erSavedMin} min city avg)` : "";
  return `${parts.join(" ")}${transitClause}${savedClause}.`;
}

export const ControlPanel: React.FC<{ onOpenSteps: () => void }> = ({ onOpenSteps }) => {
  const {
    cityId,
    policyMode,
    setPolicyMode,
    gtfsMode,
    setGtfsMode,
    queryKind,
    setQueryKind,
    originWard,
    setOriginWard,
    destinationId,
    setDestinationId,
    severityPct,
    setSeverityPct,
    showNaiveOverlay,
    setShowNaiveOverlay,
    policePing,
    setPolicePing,
    previewRepairId,
    setPreviewRepairId,
    engineerView,
    dismissFirstHint,
    simulation,
    activeFallbackOptionId,
    setActiveFallbackOptionId,
    baseMap,
    loadingSim,
    simError,
    runSimulation,
    clearFocusedCorridor,
  } = useApp();

  const navigate = useNavigate();
  const [sheetExpanded, setSheetExpanded] = useState<boolean>(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(false);

  const kpis = simulation?.kpis;
  const totalWards = simulation?.ward_states?.length ?? null;
  const reachedWards =
    kpis && totalWards != null ? Math.max(0, totalWards - kpis.isolated_wards) : null;
  const corridorsTotal = simulation?.scenario.corridors_total ?? baseMap?.corridors_total ?? "—";
  const wards = baseMap?.wards ?? [];
  const pois = baseMap?.pois ?? [];
  const hasFullGtfs = baseMap ? baseMap.has_full_gtfs : true;

  // P0 fix: auto-pick a valid destination when switching into custom_od so we never send null -> HTTP 404
  useEffect(() => {
    if (queryKind !== "custom_od" || !baseMap) return;
    const isValid =
      destinationId !== null &&
      (baseMap.pois.some((p) => p.poi_id === destinationId) ||
        baseMap.wards.some((w) => w.ward_id === destinationId));
    if (!isValid) {
      const fallback = baseMap.pois[0]?.poi_id ?? baseMap.wards[0]?.ward_id ?? null;
      if (fallback) {
        setDestinationId(fallback);
      }
    }
  }, [queryKind, destinationId, baseMap, setDestinationId]);

  const realizedCutPct =
    simulation && simulation.scenario.corridors_total > 0
      ? (simulation.scenario.corridors_cut / simulation.scenario.corridors_total) * 100
      : null;

  const topRoi = simulation?.overlays.simulated_planning_roi.top3[0] ?? null;
  const fallbackRepair = baseMap?.repairs[0] ?? null;
  const primaryFixId = topRoi?.repair_id ?? fallbackRepair?.repair_id ?? null;
  const primaryFixName = topRoi?.display_name ?? fallbackRepair?.display_name ?? "Best fix";

  const canSwap =
    queryKind === "custom_od" &&
    destinationId !== null &&
    wards.some((w) => w.ward_id === destinationId);

  const handleSwap = () => {
    if (!canSwap || !destinationId) return;
    const prevOrigin = originWard;
    setOriginWard(destinationId);
    setDestinationId(prevOrigin);
  };

  const handleReset = () => {
    setSeverityPct(0, true);
    setPolicyMode("combined");
    setGtfsMode(hasFullGtfs ? "full_gtfs" : "osm_bus_fallback");
    setQueryKind("city_sweep");
    setDestinationId(null);
    setPreviewRepairId(null);
    setPolicePing(false);
    dismissFirstHint();
    clearFocusedCorridor();
  };

  // Barrier callouts for No Stairs / Safe at Night
  const barrierWards =
    policyMode === "step_free"
      ? (simulation?.ward_states?.filter(
          (w) => !w.reachable && w.isolate_reason === "accessibility_barrier"
        ) ?? [])
      : policyMode === "safe_lit"
        ? (simulation?.ward_states?.filter(
            (w) => !w.reachable && w.isolate_reason === "dark_only"
          ) ?? [])
        : [];

  const barrierReason =
    policyMode === "step_free" ? "accessibility_barrier" : "dark_only";

  const quorumBlockedCount = simulation?.scenario.corridors_blocked_quorum ?? 0;
  const scenarioSummaryText =
    severityPct >= 36
      ? `Example: Major Flood (${Math.round(severityPct)}% closed) — tap Normal to clear.`
      : severityPct >= 5
        ? `Example: ${severityPresetName(severityPct)} (${Math.round(severityPct)}% closed) — tap Normal to clear.`
        : !simulation && loadingSim
          ? "Checking road status…"
          : quorumBlockedCount > 0
            ? `0% flood — ${quorumBlockedCount} road${quorumBlockedCount === 1 ? "" : "s"} closed by neighbor reports.`
            : "Normal conditions — all roads open.";

  const peekSummary = simError
    ? "Couldn't load routes"
    : kpis
      ? `${reachedWards ?? "—"} of ${totalWards ?? "—"} reach help · ${Math.round(kpis.effective_er_min)}m City Avg ER`
      : "Loading routes…";

  const whyThisRoute = buildWhyThisRoute(
    simulation,
    simError,
    policyMode,
    gtfsMode,
    previewRepairId,
    totalWards
  );

  const fineTuneControls = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 12,
            fontWeight: 700,
            marginBottom: 2,
          }}
        >
          <label htmlFor="severity-slider">Closed roads</label>
          <span className="mono tabular">{severityPct.toFixed(1)}%</span>
        </div>
        <input
          id="severity-slider"
          type="range"
          min={0}
          max={50}
          step={0.1}
          value={severityPct}
          onChange={(e) => {
            setSeverityPct(Number(e.target.value));
            dismissFirstHint();
          }}
          aria-valuetext={`${severityPresetName(severityPct)}, ${severityPct.toFixed(1)} percent closed`}
          style={{ width: "100%", accentColor: "#137a55", minHeight: 24 }}
        />
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 1 }}>
          Closed: {simulation?.scenario.corridors_cut?.toLocaleString() ?? "—"} of{" "}
          {typeof corridorsTotal === "number" ? corridorsTotal.toLocaleString() : corridorsTotal}
          {realizedCutPct != null ? ` (${realizedCutPct.toFixed(1)}% surface roads closed)` : ""}
          {engineerView && simulation
            ? ` · Quorum: ${simulation.scenario.corridors_blocked_quorum}`
            : ""}
        </div>
        {cityId === "bengaluru" && severityPct >= 10 && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            Elevated flyovers &amp; bridges stay shielded from surface flooding.
          </div>
        )}
      </div>

      <div role="group" aria-labelledby="buses-group-label">
        <div
          id="buses-group-label"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "var(--text-secondary)",
            marginBottom: 4,
          }}
        >
          Buses available
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4 }}>
          {GTFS_ORDER.map((slug) => {
            const g = GTFS_LABELS[slug];
            const active = gtfsMode === slug;
            const unavailable = slug === "full_gtfs" && !hasFullGtfs;
            return (
              <button
                key={slug}
                type="button"
                disabled={unavailable}
                className={active ? "glass-tile-active" : "glass-tile"}
                style={{
                  minHeight: 36,
                  padding: "4px 5px",
                  fontSize: 12,
                  fontWeight: 600,
                  lineHeight: 1.15,
                  cursor: unavailable ? "not-allowed" : "pointer",
                }}
                onClick={() => {
                  if (!unavailable) setGtfsMode(slug);
                }}
                aria-pressed={active}
                title={
                  unavailable
                    ? "Full bus & metro schedule isn't available for this city yet"
                    : engineerView
                      ? g.engineerLabel
                      : g.label
                }
              >
                {g.label}
                {engineerView && (
                  <div className="mono" style={{ fontSize: 11, fontWeight: 400, marginTop: 2 }}>
                    {g.engineerLabel}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const secondaryToggles = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
      <label
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 32,
          padding: "0 2px",
          fontSize: 12.5,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <span>Compare with normal GPS</span>
        <input
          type="checkbox"
          checked={showNaiveOverlay}
          onChange={(e) => setShowNaiveOverlay(e.target.checked)}
          style={{ width: 16, height: 16, accentColor: "#9a2c20" }}
        />
      </label>

      <div
        style={{
          padding: "6px 8px",
          borderRadius: 10,
          background: "rgba(255, 255, 255, 0.72)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 700 }}>
            <Shield size={13} color="#137a55" aria-hidden="true" />
            Simulated Patrol Alert
          </span>
          <button
            type="button"
            className={`btn ${policePing ? "btn-primary" : ""}`}
            style={{ minHeight: 30, padding: "2px 10px", fontSize: 12, borderRadius: 999 }}
            onClick={() => setPolicePing(!policePing)}
            aria-pressed={policePing}
          >
            {policePing ? "ON" : "OFF"}
          </button>
        </div>
        <div style={{ marginTop: 4 }}>
          {policePing ? (
            <span className="badge-simulated">
              {engineerView ? "SIMULATED · Patrol #A9F2 · 0B PII" : "SIMULATED alert ON · Private"}
            </span>
          ) : (
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Off — private routing on your device only
            </span>
          )}
        </div>
      </div>
    </div>
  );

  // Only count user-modified non-default toggles so "More options" doesn't show "1 on" on first open.
  const activeMoreCount = (policePing ? 1 : 0) + (gtfsMode !== "full_gtfs" ? 1 : 0);

  const visibleQueryOrder: QueryKind[] = engineerView
    ? QUERY_ORDER
    : QUERY_ORDER.filter((q) => q !== "city_sweep");

  return (
    <>
      {desktopCollapsed && (
        <button
          type="button"
          className="desktop-panel-reopen frosted-pill"
          onClick={() => setDesktopCollapsed(false)}
          aria-label="Show trip controls"
          title="Show trip controls"
        >
          <span>Plan a trip</span>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      )}
      <aside
        className={`console-floating-panel frosted-panel ${sheetExpanded ? "" : "is-sheet-collapsed"} ${desktopCollapsed ? "is-desktop-collapsed" : ""}`}
        aria-label="Route Controls"
      >
      {/* Header + Collapse Arrow (Desktop ‹/› & Phone ⌄/⌃) */}
      <div
        style={{
          borderBottom: "1px solid rgba(221, 214, 199, 0.78)",
          paddingBottom: 5,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 8,
        }}
      >
        <div>
          <h1 className="serif-title" style={{ margin: 0, fontSize: 19, fontWeight: 600, lineHeight: 1.15 }}>
            Plan a safe trip
          </h1>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.25 }}>
            {sheetExpanded ? "Bright, step-free & uncrowded paths." : peekSummary}
          </p>
        </div>

        <button
          type="button"
          className="desktop-panel-collapse"
          onClick={() => setDesktopCollapsed(true)}
          aria-label="Hide trip controls"
          title="Hide panel to view full map"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mobile-sheet-toggle"
          data-tour="mobile-sheet-toggle"
          onClick={() => setSheetExpanded((prev) => !prev)}
          aria-expanded={sheetExpanded}
          aria-controls="console-panel-body"
        >
          {sheetExpanded ? (
            <>
              Hide <ChevronDown size={15} aria-hidden="true" />
            </>
          ) : (
            <>
              Plan a trip <ChevronUp size={15} aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      {/* Mobile Quick Actions (visible <=900px inside collapsed peek) */}
      <div className="mobile-quick-actions" role="group" aria-label="Quick actions">
        <button
          type="button"
          className={`btn ${queryKind === "nearest_er" ? "btn-danger" : ""}`}
          style={{ fontSize: 12, padding: "6px 10px", flex: 1 }}
          onClick={() => setQueryKind("nearest_er")}
          aria-pressed={queryKind === "nearest_er"}
        >
          <Siren size={13} aria-hidden="true" /> Hospital
        </button>
        <button
          type="button"
          className={`btn ${previewRepairId && primaryFixId === previewRepairId ? "btn-primary" : ""}`}
          style={{ fontSize: 12, padding: "6px 10px", flex: 1 }}
          disabled={!primaryFixId}
          onClick={() => {
            if (!primaryFixId) return;
            setPreviewRepairId(previewRepairId === primaryFixId ? null : primaryFixId);
          }}
          aria-pressed={Boolean(previewRepairId && primaryFixId === previewRepairId)}
        >
          <Wrench size={13} aria-hidden="true" /> #1 Fix
        </button>
        <button
          type="button"
          className={`btn ${showNaiveOverlay ? "btn-ink" : ""}`}
          style={{ fontSize: 12, padding: "6px 10px", flex: 1 }}
          onClick={() => setShowNaiveOverlay(!showNaiveOverlay)}
          aria-pressed={showNaiveOverlay}
        >
          Compare GPS
        </button>
      </div>

      <div id="console-panel-body" className="console-panel-body">
        {/* Calm Scenario Banner + Reset */}
        <div
          className="glass-well"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          padding: "5px 8px",
          borderRadius: 11,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", lineHeight: 1.25 }}>
          {scenarioSummaryText}
        </span>
        <button
          type="button"
          className="btn"
          onClick={handleReset}
          style={{ minHeight: 30, padding: "2px 8px", fontSize: 12, flexShrink: 0, borderRadius: 8 }}
          aria-label="Reset map to normal conditions"
        >
          <RotateCcw size={12} aria-hidden="true" /> Reset
        </button>
      </div>

      {/* 1. Where? */}
      <div role="group" aria-labelledby="where-group-label" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div id="where-group-label" style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
          Where?
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${visibleQueryOrder.length}, 1fr)`, gap: 4 }}>
          {visibleQueryOrder.map((slug) => {
            const active = queryKind === slug;
            const q = QUERY_LABELS[slug];
            return (
              <button
                key={slug}
                type="button"
                data-tour={slug === "custom_od" ? "where-my-trip" : undefined}
                className={active ? "glass-tile-active" : "glass-tile"}
                style={{
                  minHeight: 32,
                  padding: "4px 6px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
                onClick={() => {
                  setQueryKind(slug);
                  if (slug === "custom_od" && !destinationId && pois.length > 0) {
                    setDestinationId(pois[0].poi_id);
                  }
                }}
                aria-pressed={active}
                title={engineerView ? q.engineerLabel : q.label}
              >
                {q.label}
              </button>
            );
          })}
        </div>

        {(queryKind === "custom_od" || queryKind === "nearest_er") && (
          <div className="glass-well" style={{ display: "flex", flexDirection: "column", gap: 6, padding: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
              From neighborhood
              <select
                value={originWard}
                onChange={(e) => setOriginWard(e.target.value)}
                style={{
                  width: "100%",
                  marginTop: 3,
                  minHeight: 34,
                  padding: "4px 8px",
                  borderRadius: 8,
                  border: "1px solid var(--border-strong)",
                  background: "#fff",
                  fontSize: 13,
                }}
              >
                {wards.length === 0 ? (
                  <option value={originWard}>{originWard}</option>
                ) : (
                  wards.map((w) => (
                    <option key={w.ward_id} value={w.ward_id}>
                      {cleanWardZoneName(w.ward_name)}
                      {engineerView ? ` (${w.ward_id})` : ""}
                    </option>
                  ))
                )}
              </select>
            </label>

            {queryKind === "custom_od" && (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
                <label style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
                  To destination
                  <select
                    value={destinationId ?? ""}
                    onChange={(e) => setDestinationId(e.target.value || null)}
                    style={{
                      width: "100%",
                      marginTop: 3,
                      minHeight: 34,
                      padding: "4px 8px",
                      borderRadius: 8,
                      border: "1px solid var(--border-strong)",
                      background: "#fff",
                      fontSize: 13,
                    }}
                  >
                    <option value="">Select destination…</option>
                    {pois.length > 0 && (
                      <optgroup label="Hospitals, Schools & Markets">
                        {pois.map((p) => (
                          <option key={p.poi_id} value={p.poi_id}>
                            {cleanPoiName(p.poi_name)} ({formatPoiTypeLabel(p.poi_type)})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {wards.length > 0 && (
                      <optgroup label="Neighborhoods">
                        {wards.map((w) => (
                          <option key={w.ward_id} value={w.ward_id}>
                            {cleanWardZoneName(w.ward_name)}
                            {engineerView ? ` (${w.ward_id})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  style={{ minHeight: 32, padding: "4px 8px", fontSize: 12 }}
                  onClick={handleSwap}
                  disabled={!canSwap}
                  title={
                    canSwap
                      ? "Swap start and destination neighborhoods"
                      : "Swap works when destination is a neighborhood"
                  }
                  aria-label="Swap start and destination"
                >
                  <ArrowLeftRight size={13} aria-hidden="true" />
                </button>
              </div>
            )}
            {queryKind === "custom_od" && !destinationId && (
              <div role="alert" style={{ fontSize: 12, color: "var(--accent-terracotta-text, #8f4e1f)", fontWeight: 600 }}>
                Pick a destination
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. What matters most? */}
      <div role="group" aria-labelledby="policy-group-label">
        <div
          id="policy-group-label"
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: "var(--text-secondary)",
            marginBottom: 4,
          }}
        >
          What matters most?
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          {POLICY_ORDER.map((slug) => {
            const active = policyMode === slug;
            const m = POLICY_LABELS[slug];
            return (
              <button
                key={slug}
                type="button"
                className={active ? "glass-tile-active" : "glass-tile"}
                style={{ minHeight: 38, padding: "5px 8px", textAlign: "left", cursor: "pointer" }}
                onClick={() => setPolicyMode(slug)}
                aria-pressed={active}
              >
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    lineHeight: 1.2,
                    color: active ? "var(--accent-sage)" : "var(--text-primary)",
                  }}
                >
                  {m.label}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    marginTop: 1,
                    lineHeight: 1.2,
                  }}
                >
                  {engineerView ? m.engineerLabel : m.hint}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. How bad is the flood? (tight 4-button flood bar) */}
      <div
        role="group"
        aria-labelledby="flood-group-label"
        className="glass-well"
        style={{ display: "flex", flexDirection: "column", gap: 4, padding: "6px 8px", borderRadius: 12 }}
      >
        <div id="flood-group-label" style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
          How bad is the flood?
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
          {SEVERITY_PRESETS.map((preset) => {
            const active = Math.abs(severityPct - preset.cut) < 0.6;
            return (
              <button
                key={preset.label}
                type="button"
                data-tour={Math.abs(preset.cut - 44.8) < 1 ? "flood-45" : undefined}
                onClick={() => {
                  setSeverityPct(preset.cut, true);
                  dismissFirstHint();
                }}
                aria-pressed={active}
                className={active ? "glass-tile-active" : "glass-tile"}
                style={{
                  minHeight: 38,
                  padding: "3px 2px",
                  fontSize: 12,
                  fontWeight: 700,
                  lineHeight: 1.15,
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  alignItems: "center",
                  textAlign: "center",
                  borderRadius: 9,
                }}
              >
                <span>{preset.label}</span>
                <span
                  className="tabular-plain"
                  style={{
                    fontSize: 12,
                    color: active ? "var(--accent-sage)" : "var(--text-secondary)",
                    fontWeight: 600,
                    marginTop: 1,
                  }}
                >
                  {preset.shortPct}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Barrier Callout */}
      {barrierWards.length > 0 && (
        <div
          role="status"
          style={{
            padding: "6px 9px",
            borderRadius: 11,
            background: "var(--accent-amber-soft)",
            border: "1px solid #f59e0b66",
            fontSize: 11.5,
            lineHeight: 1.25,
            color: "var(--accent-amber)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <span>
            <strong>
              {barrierWards.length} blocked:
            </strong>{" "}
            {isolateReasonPlain(barrierReason)}
          </span>
          {primaryFixId ? (
            <button
              type="button"
              className="btn"
              style={{ minHeight: 28, fontSize: 11, padding: "2px 8px", flexShrink: 0, borderRadius: 8 }}
              onClick={() =>
                setPreviewRepairId(
                  previewRepairId === primaryFixId ? null : primaryFixId
                )
              }
              title={`Preview repair: ${primaryFixName}`}
            >
              <Wrench size={11} aria-hidden="true" />
              {previewRepairId === primaryFixId ? "Exit" : "#1 Fix"}
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              style={{ minHeight: 28, fontSize: 11, padding: "2px 8px", flexShrink: 0, borderRadius: 8 }}
              onClick={() => navigate("/planner")}
            >
              Repairs
            </button>
          )}
        </div>
      )}

      {simError && (
        <div
          className="error-alert"
          role="alert"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <span>
            {engineerView ? simError : "Couldn't update routes right now."}
          </span>
          <button
            type="button"
            className="btn"
            style={{ minHeight: 30, padding: "2px 10px", fontSize: 12 }}
            disabled={loadingSim}
            onClick={() => void runSimulation()}
          >
            {loadingSim ? "Retrying…" : "Retry"}
          </button>
        </div>
      )}

      {/* Summary Cards: 2 Calm Cards in Human View -> 4-Card Grid in Engineer View */}
      {engineerView ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
          <div className="glass-tile" style={{ padding: "7px 9px" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Essential Access</div>
            <div className="tabular-plain" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
              {kpis ? `${kpis.essential_access_pct}%` : "--"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Naive: {kpis?.naive_access_pct != null ? `${kpis.naive_access_pct}%` : "--"}
            </div>
          </div>
          <div className="glass-tile" style={{ padding: "7px 9px" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Isolated Wards</div>
            <div className="tabular-plain" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
              {kpis ? `${kpis.isolated_wards} / ${totalWards ?? "—"}` : "--"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Peak Load: {kpis ? `${kpis.max_edge_load_ratio.toFixed(2)}×` : "--"}
            </div>
          </div>
          <div
            className="glass-tile"
            style={{ padding: "7px 9px" }}
            title="Demand-weighted city-wide hospital reach average across all Bengaluru areas (not your personal This Trip ETA)."
          >
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>City Avg ER</div>
            <div className="tabular-plain" style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>
              {kpis ? `${kpis.effective_er_min.toFixed(1)}m` : "--"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Reachable: {kpis ? `${kpis.avg_er_reachable_min.toFixed(1)}m` : "--"}
            </div>
          </div>
          <div className="glass-tile" style={{ padding: "7px 9px" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Lit / Step-Free</div>
            <div className="tabular-plain" style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2 }}>
              {kpis ? `${kpis.safe_lit_share_pct}% / ${kpis.step_free_share_pct}%` : "--"}
            </div>
            <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {loadingSim
                ? "Solving…"
                : `${simulation?.solve_latency_ms ?? 0} ms · ${simulation?.source ?? ""}`}
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
          <div className="glass-tile" style={{ padding: "7px 9px" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, lineHeight: 1.2 }}>
              Reach help
            </div>
            <div className="tabular-plain" style={{ fontSize: 16, fontWeight: 700, marginTop: 2, lineHeight: 1.2 }}>
              {kpis && reachedWards != null && totalWards != null
                ? `${reachedWards} of ${totalWards}`
                : "--"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, lineHeight: 1.2 }}>
              {kpis?.naive_access_pct != null
                ? `Normal GPS: ${kpis.naive_access_pct}%`
                : "City access"}
            </div>
          </div>
          <div
            className="glass-tile"
            style={{ padding: "7px 9px" }}
            title="City-wide hospital reach average across all Bengaluru areas (cut-off areas count as 60 min) — not your personal This Trip ETA."
          >
            <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600, lineHeight: 1.2 }}>
              City Avg ER
            </div>
            <div className="tabular-plain" style={{ fontSize: 16, fontWeight: 700, marginTop: 2, lineHeight: 1.2 }}>
              {kpis ? `${Math.round(kpis.effective_er_min)} min` : "--"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, lineHeight: 1.2 }}>
              {kpis
                ? `${kpis.safe_lit_share_pct}% lit · ${kpis.step_free_share_pct}% flat`
                : "Lit / flat: --"}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.2 }}>
              All-area avg (vs This Trip)
            </div>
          </div>
        </div>
      )}

      {/* Compact 1-line "Why this route?" Explainer + inline Bengaluru caveat chip */}
      <div
        style={{
          padding: "6px 9px",
          borderRadius: 11,
          background: "rgba(255, 255, 255, 0.85)",
          border: "1px solid var(--border-subtle)",
          fontSize: 12,
          lineHeight: 1.32,
          color: "var(--text-secondary)",
        }}
      >
        <strong style={{ color: "var(--text-primary)" }}>Why this route?</strong> {whyThisRoute}
        {gtfsMode !== "road_only" &&
          (simulation?.itinerary_steps.filter(
            (s) => s.mode.includes("bus") || s.mode.includes("gtfs")
          ).length ?? 0) > 0 && (
            <div style={{ marginTop: 6 }}>
              <button
                type="button"
                className="btn"
                style={{
                  minHeight: 28,
                  padding: "3px 10px",
                  fontSize: 12,
                  borderRadius: 999,
                  fontWeight: 600,
                }}
                onClick={() => setGtfsMode("road_only")}
              >
                Includes bus/metro · Switch to Roads only
              </button>
            </div>
          )}
        {cityId === "bengaluru" && (policyMode === "step_free" || policyMode === "combined") && (
          <span
            className="caveat-chip"
            role="note"
            title="Most step-free tags are estimated from road type rather than mapped on street"
          >
            <Info size={11} aria-hidden="true" />
            {baseMap?.step_osm_pct != null ? `${baseMap.step_osm_pct.toFixed(2)}% step-mapped` : "—"}
          </span>
        )}
      </div>

      {/* Compulsory Emergency Fallback Comparison Card (only shown when primary route is cut off) */}
      {simulation?.emergency_fallback && (
        <div
          role="region"
          aria-label="Emergency fallback route options"
          style={{
            padding: "9px 10px",
            borderRadius: 12,
            background: "rgba(254, 243, 199, 0.55)",
            border: "1px solid rgba(217, 119, 6, 0.42)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <strong style={{ color: "#92400e" }}>
              Primary route cut off — {simulation.emergency_fallback.options.length > 0 ? "Backup routes ready" : "All routes blocked"}
            </strong>
            <span className="badge-simulated" style={{ fontSize: 10 }}>SIMULATED</span>
          </div>
          <div style={{ color: "#78350f", fontSize: 11.5, lineHeight: 1.3 }}>
            Reason:{" "}
            {simulation.emergency_fallback.primary_cut_reason === "quorum_blocked"
              ? "Neighbor-reported road closures (hard-blocked)"
              : isolateReasonPlain(simulation.emergency_fallback.primary_cut_reason).replace(/\.+$/, "")}. {simulation.emergency_fallback.flood_penalty_note}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {simulation.emergency_fallback.options.map((opt) => {
              const isSelected =
                (activeFallbackOptionId ?? simulation.emergency_fallback?.recommended_option_id) ===
                opt.option_id;
              const verdictLabel =
                opt.verdict === "recommended"
                  ? "Recommended"
                  : opt.verdict === "caution"
                    ? "Caution"
                    : "High Risk";
              const verdictBg =
                opt.verdict === "recommended"
                  ? "#dcfce7"
                  : opt.verdict === "caution"
                    ? "#fef3c7"
                    : "#fee2e2";
              const verdictFg =
                opt.verdict === "recommended"
                  ? "#166534"
                  : opt.verdict === "caution"
                    ? "#92400e"
                    : "#991b1b";
              return (
                <button
                  key={opt.option_id}
                  type="button"
                  onClick={() => setActiveFallbackOptionId(opt.option_id)}
                  aria-pressed={isSelected}
                  style={{
                    textAlign: "left",
                    padding: "7px 8px",
                    borderRadius: 9,
                    border: isSelected
                      ? "1.5px solid var(--accent-sage)"
                      : "1px solid rgba(120, 53, 15, 0.2)",
                    background: isSelected ? "#ffffff" : "rgba(255,255,255,0.7)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 3,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontWeight: 700, color: "var(--text-primary)", fontSize: 12 }}>
                      {cleanPoiName(opt.destination_name)}
                    </span>
                    <span className="tabular" style={{ fontWeight: 700, color: "var(--text-primary)", whiteSpace: "nowrap" }}>
                      {opt.eta_min.toFixed(1)} min
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", fontSize: 11 }}>
                    <span
                      style={{
                        padding: "1px 6px",
                        borderRadius: 999,
                        fontWeight: 700,
                        background: verdictBg,
                        color: verdictFg,
                      }}
                    >
                      {verdictLabel}
                    </span>
                    <span style={{ color: "var(--text-secondary)" }}>
                      {opt.label}
                    </span>
                    {opt.is_uncrowded_estimate && (
                      <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>
                        uncrowded est.
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                    {opt.flooded_crossings} flood · {opt.unlit_segments} unlit · {opt.stairs_segments} stairs
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", lineHeight: 1.25 }}>
                    {opt.verdict_reason}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Secondary Options (stays collapsed even when Dev Mode is ON!) */}
      <details className="panel-more-details">
        <summary className="pr-disclosure-summary">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            More options
            {activeMoreCount > 0 && (
              <span className="caveat-chip" style={{ marginLeft: 0 }}>
                {activeMoreCount} on
              </span>
            )}
          </span>
          <ChevronDown size={14} aria-hidden="true" className="pr-disclosure-chevron" />
        </summary>
        {fineTuneControls}
        {secondaryToggles}
      </details>

      <div className="sr-only" aria-live="polite">
        {loadingSim
          ? simError
            ? "Retrying routes…"
            : "Updating routes…"
          : simError
            ? "Couldn't update routes"
            : kpis
              ? `${reachedWards ?? "—"} of ${totalWards ?? "—"} neighborhoods connected, City Avg ER ${Math.round(kpis.effective_er_min)} min`
              : "Ready"}
      </div>

      <div
        style={{
          marginTop: 4,
          padding: "4px 0 2px",
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          data-tour="open-steps"
          className="btn btn-ink"
          onClick={onOpenSteps}
          style={{ width: "100%", borderRadius: 12, minHeight: 38, padding: "7px 14px" }}
        >
          <ListOrdered size={15} aria-hidden="true" /> See Turn-by-Turn Steps
        </button>
      </div>
      </div>
    </aside>
    </>
  );
};
