import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { getCorridorState } from "../../api/client";
import { quorumPlainLabel, sourcePlainInfo, uiModePlain } from "../../utils/plainLabels";

export const EdgeClickPopover: React.FC = () => {
  const {
    selectedEdge,
    setSelectedEdge,
    simulation,
    simError,
    baseMap,
    openFaultModal,
    engineerView,
  } = useApp();

  useEffect(() => {
    if (!selectedEdge) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedEdge(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEdge, setSelectedEdge]);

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
      ? "Restored (Preview)"
      : state.status === "quorum_blocked"
        ? `Closed (${quorumThreshold}+ reports)`
        : state.status === "disrupted"
          ? "Closed (Flood)"
          : "Open"
    : faultCard?.status === "EDGE_BLOCK"
      ? `Closed (${quorumThreshold}+ reports)`
      : faultCard?.status === "CAUTION"
        ? "Caution (reported)"
        : faultCard?.status === "UNVERIFIED_LOGGED"
          ? "Reported (unverified)"
          : simError
            ? "Unavailable"
            : "Loading…";
  const statusBadgeCls = hasSim
    ? state.status === "disrupted" || state.status === "quorum_blocked"
      ? "badge-proxy"
      : "badge-verified"
    : "badge-proxy";

  return (
    <div
      className="edge-popover frosted-panel"
      role="region"
      aria-label="Road details"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
            {uiModePlain(selectedEdge.mode)}
            {engineerView ? ` · ${selectedEdge.id}` : ""}
            {engineerView && selectedEdge.dynamic_gate_tag ? ` · ${selectedEdge.dynamic_gate_tag}` : ""}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2, color: "var(--text-primary)" }}>
            {selectedEdge.name}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setSelectedEdge(null)}
          aria-label="Close road details"
        >
          <X size={16} />
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12, fontSize: 13 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Status</span>
          <span className={statusBadgeCls}>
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
          <span>How crowded</span>
          <strong className="mono">
            {rawState?.load_ratio != null
              ? `${rawState.load_ratio.toFixed(2)}×${engineerView ? " MSA" : ""}`
              : "—"}
          </strong>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Confirmed by</span>
          <strong className="tabular" style={{ textAlign: "right" }}>
            {hasQuorumData ? (
              <>
                {quorumCount}/{quorumThreshold} · {quorumLabel}
                {engineerView ? ` (${quorumStatus})` : ""}
              </>
            ) : simError ? (
              "Unavailable"
            ) : (
              "Loading…"
            )}
          </strong>
        </div>
      </div>

      <button
        type="button"
        className="btn btn-danger"
        style={{ width: "100%", marginTop: 14 }}
        onClick={() => openFaultModal(selectedEdge.id, selectedEdge.default_fault_type ?? "waterlogging")}
      >
        <AlertTriangle size={15} /> Report This Road
      </button>
    </div>
  );
};
