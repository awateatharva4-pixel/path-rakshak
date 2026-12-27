import React from "react";
import { AlertTriangle, X } from "lucide-react";
import { isVerifiedSource } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { AttrSource } from "../../types/api";

function sourceBadgeLabel(source: AttrSource): { cls: string; text: string } {
  if (isVerifiedSource(source)) return { cls: "badge-verified", text: `Verified (${source})` };
  if (source === "assumed_transit") return { cls: "badge-proxy", text: `Transit estimate (${source})` };
  return { cls: "badge-proxy", text: `Unverified proxy (${source})` };
}

export const EdgeClickPopover: React.FC = () => {
  const { selectedEdge, setSelectedEdge, simulation, openFaultModal } = useApp();
  if (!selectedEdge) return null;

  const state = simulation?.corridor_states[selectedEdge.id];
  const litBadge = sourceBadgeLabel(selectedEdge.lit_source);
  const stepBadge = sourceBadgeLabel(selectedEdge.step_source);

  return (
    <div
      className="frosted-panel"
      role="region"
      aria-label="Corridor Details"
      style={{
        position: "absolute",
        top: 64,
        right: 14,
        width: 304,
        maxWidth: "calc(100% - 28px)",
        borderRadius: 18,
        padding: 14,
        zIndex: 30,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-secondary)", textTransform: "uppercase" }}>
            {selectedEdge.mode} · {selectedEdge.id}
            {selectedEdge.dynamic_gate_tag ? ` · ${selectedEdge.dynamic_gate_tag}` : ""}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{selectedEdge.name}</div>
        </div>
        <button
          type="button"
          className="btn"
          style={{ padding: 4, borderRadius: 999 }}
          onClick={() => setSelectedEdge(null)}
          aria-label="Close corridor popover"
        >
          <X size={14} />
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, fontSize: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Lit: {selectedEdge.lit ? "Yes" : "No"}</span>
          <span className={litBadge.cls}>{litBadge.text}</span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Step-Free: {selectedEdge.step_free ? "Yes" : "No"}</span>
          <span className={stepBadge.cls}>{stepBadge.text}</span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>Load Ratio</span>
          <strong className="mono">{(state?.load_ratio ?? 0.85).toFixed(2)}×</strong>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>Quorum Count</span>
          <strong className="mono">
            {state?.quorum_count ?? 0}/5 ({state?.quorum_status ?? "CLEAR"})
          </strong>
        </div>
      </div>

      <button
        type="button"
        className="btn btn-danger"
        style={{ width: "100%", marginTop: 12 }}
        onClick={() => openFaultModal(selectedEdge.id, selectedEdge.default_fault_type ?? "waterlogging")}
      >
        <AlertTriangle size={14} /> Flag Hazard Here
      </button>
    </div>
  );
};
