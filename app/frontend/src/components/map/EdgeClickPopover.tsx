import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { quorumPlainLabel, sourcePlainInfo, uiModePlain } from "../../utils/plainLabels";

export const EdgeClickPopover: React.FC = () => {
  const { selectedEdge, setSelectedEdge, simulation, openFaultModal, engineerView } = useApp();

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

  const state = simulation?.corridor_states[selectedEdge.id];
  const litInfo = sourcePlainInfo(selectedEdge.lit_source);
  const stepInfo = sourcePlainInfo(selectedEdge.step_source);
  const quorumCount = state?.quorum_count ?? 0;
  const quorumStatus = state?.quorum_status ?? "CLEAR";
  const quorumLabel = quorumPlainLabel(quorumStatus);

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
            {(state?.load_ratio ?? 0.85).toFixed(2)}×
            {engineerView ? " MSA" : ""}
          </strong>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Confirmed by</span>
          <strong className="tabular" style={{ textAlign: "right" }}>
            {quorumCount}/5 · {quorumLabel}
            {engineerView ? ` (${quorumStatus})` : ""}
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
