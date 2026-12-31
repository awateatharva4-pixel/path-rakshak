import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { getCorridorState } from "../../api/client";
import {
  cleanPoiName,
  FAULT_LABELS,
  formatBusLinkLabel,
  formatCrowdingLabel,
  quorumPlainLabel,
  sourcePlainInfo,
  uiModePlain,
} from "../../utils/plainLabels";
import type { RouteAlertRelation } from "../../utils/routeAlerts";

const RELATION_LABELS: Record<RouteAlertRelation, string> = {
  on_route: "On your route",
  near_route: "Near your route",
  blocked_bypassed: "Closed — bypassed",
};

export const EdgeClickPopover: React.FC<{ alertRelation?: RouteAlertRelation | null }> = ({
  alertRelation = null,
}) => {
  const {
    selectedEdge,
    setSelectedEdge,
    selectedStepFlooded,
    stepsDrawerOpen,
    clearSelectedStep,
    cityId,
    practiceFaultsByCity,
    clearFocusedCorridor,
    simulation,
    simError,
    baseMap,
    openFaultModal,
    engineerView,
  } = useApp();

  useEffect(() => {
    if (!selectedEdge) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setSelectedEdge(null);
        clearSelectedStep();
        clearFocusedCorridor();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEdge, setSelectedEdge, clearSelectedStep, clearFocusedCorridor]);

  if (!selectedEdge) return null;

  const hasSim = simulation !== null;
  const rawState = simulation?.corridor_states?.[selectedEdge.id];
  const state = getCorridorState(simulation, selectedEdge.id);
  const litInfo = sourcePlainInfo(selectedEdge.lit_source);
  const stepInfo = sourcePlainInfo(selectedEdge.step_source);
  const faultCard = baseMap?.active_faults.find((f) => f.corridor_id === selectedEdge.id);
  const quorumThreshold =
    faultCard?.quorum_threshold ?? simulation?.solver_config.quorum_threshold ?? 5;
  const hasQuorumData = hasSim || Boolean(faultCard);
  const quorumCount = hasSim ? state.quorum_count : (faultCard?.unique_ephemeral_sessions ?? 0);
  const quorumStatus = hasSim ? state.quorum_status : (faultCard?.status ?? "CLEAR");
  const quorumLabel = quorumPlainLabel(quorumStatus);
  const statusBadgeText = hasSim
    ? state.status === "repaired"
      ? "Open in preview"
      : state.status === "quorum_blocked"
        ? `Closed (${quorumThreshold}+ reports)`
        : state.status === "disrupted"
          ? "Closed (Flood / Hazard)"
          : faultCard?.status === "CAUTION"
            ? "Warning (reported)"
            : faultCard?.status === "UNVERIFIED_LOGGED"
              ? "Noted (1 person)"
              : "Open"
    : faultCard?.status === "EDGE_BLOCK"
      ? `Closed (${quorumThreshold}+ reports)`
      : faultCard?.status === "CAUTION"
        ? "Warning (reported)"
        : faultCard?.status === "UNVERIFIED_LOGGED"
          ? "Noted (1 person)"
          : simError
            ? "Unavailable"
            : "Loading…";
  const isCautionBadge =
    (!hasSim || state.status === "active") && faultCard?.status === "CAUTION";
  const statusBadgeCls = hasSim
    ? state.status === "disrupted" || state.status === "quorum_blocked"
      ? "badge-danger"
      : state.status === "repaired"
        ? "badge-verified"
        : faultCard?.status === "CAUTION"
          ? "badge-simulated"
          : faultCard?.status === "UNVERIFIED_LOGGED"
            ? "badge-proxy"
            : "badge-verified"
    : faultCard?.status === "EDGE_BLOCK"
      ? "badge-danger"
      : faultCard?.status === "CAUTION"
        ? "badge-simulated"
        : "badge-proxy";
  const statusBadgeStyle = isCautionBadge
    ? {
        background: "var(--accent-amber-soft)",
        color: "var(--accent-amber)",
        border: "1px solid rgba(122, 82, 0, 0.25)",
      }
    : undefined;

  const displayName = formatBusLinkLabel(cleanPoiName(selectedEdge.name));

  return (
    <div
      className={`edge-popover frosted-panel${stepsDrawerOpen ? " is-drawer-open" : ""}`}
      role="region"
      aria-label="Road details"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
            {uiModePlain(selectedEdge.mode)}
            {engineerView ? ` · ${selectedEdge.id}` : ""}
            {engineerView && selectedEdge.dynamic_gate_tag ? ` · ${selectedEdge.dynamic_gate_tag}` : ""}
          </div>
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              marginTop: 2,
              color: "var(--text-primary)",
              overflowWrap: "anywhere",
            }}
          >
            {displayName}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setSelectedEdge(null);
            clearSelectedStep();
            clearFocusedCorridor();
          }}
          aria-label="Close road details"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {selectedStepFlooded && (
        <div
          role="note"
          style={{
            marginTop: 10,
            padding: "6px 10px",
            borderRadius: 10,
            background: "rgba(217, 119, 6, 0.14)",
            border: "1px solid rgba(217, 119, 6, 0.35)",
            color: "#92400e",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          Flooded crossing on emergency detour — 2.5× slowdown applied.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12, fontSize: 13 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Status</span>
          <span className={statusBadgeCls} style={statusBadgeStyle}>
            {statusBadgeText}
            {engineerView && hasSim ? ` (${state.status})` : ""}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>
            Streetlights: <strong>{selectedEdge.lit ? "Yes" : "No"}</strong>
          </span>
          <span className={litInfo.cls} title={litInfo.detail}>
            {litInfo.plain}
            {engineerView ? ` (${litInfo.raw})` : ""}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>
            Step-free: <strong>{selectedEdge.step_free ? "Yes" : "No"}</strong>
          </span>
          <span className={stepInfo.cls} title={stepInfo.detail}>
            {stepInfo.plain}
            {engineerView ? ` (${stepInfo.raw})` : ""}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Traffic</span>
          <strong className={engineerView ? "mono" : undefined}>
            {rawState?.load_ratio != null
              ? engineerView
                ? `${rawState.load_ratio.toFixed(2)}× MSA`
                : formatCrowdingLabel(rawState.load_ratio)
              : "—"}
          </strong>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Reports</span>
          <strong className="tabular" style={{ textAlign: "right" }}>
            {hasQuorumData ? (
              quorumCount === 0 ? (
                <>Open (0 of {quorumThreshold} warnings)</>
              ) : (
                <>
                  {quorumLabel} (
                  {quorumCount >= quorumThreshold
                    ? `${quorumCount} confirmed`
                    : `${quorumCount} of ${quorumThreshold}`}
                  )
                  {engineerView ? ` (${quorumStatus})` : ""}
                </>
              )
            ) : simError ? (
              "Unavailable"
            ) : (
              "Loading…"
            )}
          </strong>
        </div>

        {alertRelation && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>Trip impact</span>
            <span className="pill" style={{ fontWeight: 600 }}>
              {RELATION_LABELS[alertRelation]}
            </span>
          </div>
        )}

        {faultCard && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>Issue</span>
            <strong style={{ textAlign: "right" }}>
              {FAULT_LABELS[faultCard.category]?.label ?? faultCard.category}
              {engineerView ? ` (${faultCard.category})` : ""}
            </strong>
          </div>
        )}

        {faultCard && faultCard.notes && faultCard.notes.length > 0 && (
          <div
            style={{
              padding: "8px 10px",
              borderRadius: 10,
              background: "var(--bg-muted)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 4 }}>
              Community notes
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: 16,
                fontSize: 12,
                color: "var(--text-secondary)",
                lineHeight: 1.4,
                overflowWrap: "anywhere",
              }}
            >
              {faultCard.notes.map((n, idx) => (
                <li key={`${faultCard.corridor_id}-note-${idx}`}>{n}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {practiceFaultsByCity[cityId]?.[selectedEdge.id] && (
        <div
          role="note"
          style={{
            marginTop: 8,
            padding: "6px 9px",
            borderRadius: 9,
            background: "rgba(254, 243, 199, 0.6)",
            border: "1px solid rgba(217, 119, 6, 0.4)",
            color: "#78350f",
            fontSize: 11.5,
            fontWeight: 600,
          }}
        >
          SIMULATED · Practice Preview (5/5 blocked for this tab only)
        </div>
      )}

      <button
        type="button"
        className="btn btn-danger"
        style={{ width: "100%", marginTop: 14 }}
        onClick={() => {
          const id = selectedEdge.id;
          const faultType = selectedEdge.default_fault_type ?? "waterlogging";
          setSelectedEdge(null);
          openFaultModal(id, faultType);
        }}
      >
        <AlertTriangle size={15} aria-hidden="true" /> Report This Road
      </button>
    </div>
  );
};
