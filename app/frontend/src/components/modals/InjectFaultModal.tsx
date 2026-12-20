import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiClient } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { FaultCategory } from "../../types/api";

const FAULT_OPTIONS: { value: FaultCategory; label: string }[] = [
  { value: "broken_bridge", label: "Broken Bridge" },
  { value: "waterlogging", label: "Waterlogging" },
  { value: "dark_street", label: "Dark Street" },
  { value: "blocked_stairs", label: "Blocked Stairs" },
  { value: "lane_cut", label: "Lane Cut" },
];

export const InjectFaultModal: React.FC = () => {
  const {
    faultModalOpen,
    faultModalCorridorId,
    faultModalDefaultType,
    closeFaultModal,
    baseMap,
    cityId,
    ephemeralNonce,
    apiBaseUrl,
    forceMock,
    runSimulation,
    refreshAll,
  } = useApp();

  const [corridorId, setCorridorId] = useState<string>("");
  const [faultType, setFaultType] = useState<FaultCategory>(faultModalDefaultType);
  const [burst5, setBurst5] = useState<boolean>(false);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");

  useEffect(() => {
    setFaultType(faultModalDefaultType);
    if (faultModalCorridorId) {
      setCorridorId(faultModalCorridorId);
    } else if (baseMap?.corridors.length) {
      setCorridorId(baseMap.corridors[0].corridor_id);
    }
    setStatusMsg("");
  }, [faultModalCorridorId, faultModalDefaultType, faultModalOpen, baseMap]);

  if (!faultModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corridorId) return;
    setSubmitting(true);
    setStatusMsg("");

    const res = await apiClient.reportFault(
      {
        city_id: cityId,
        corridor_id: corridorId,
        category: faultType,
        ephemeral_nonce: ephemeralNonce,
        session_burst: burst5 ? 5 : 1,
        note: note.slice(0, 80) || null,
      },
      apiBaseUrl,
      forceMock
    );

    setStatusMsg(
      `Submitted (${res.data.unique_ephemeral_sessions}/5): ${res.data.status} · 0B PII stored`
    );
    setSubmitting(false);
    await refreshAll();
    await runSimulation();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Flag Hazard Modal"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(28, 25, 23, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
        padding: 16,
      }}
    >
      <div className="card" style={{ width: "100%", maxWidth: 440 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <div>
            <span className="badge-simulated">SIMULATED 5-Confirm Guard</span>
            <h3 style={{ margin: "6px 0 0", fontSize: 17 }}>Flag Hazard</h3>
          </div>
          <button
            type="button"
            className="btn"
            onClick={closeFaultModal}
            aria-label="Close modal"
            style={{ padding: 6 }}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Corridor
            <select
              value={corridorId}
              onChange={(e) => setCorridorId(e.target.value)}
              style={{
                width: "100%",
                marginTop: 4,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--border-strong)",
              }}
            >
              {(baseMap?.corridors ?? []).slice(0, 100).map((c) => (
                <option key={c.corridor_id} value={c.corridor_id}>
                  {c.display_name} ({c.corridor_id})
                </option>
              ))}
            </select>
          </label>

          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Fault Type
            <select
              value={faultType}
              onChange={(e) => setFaultType(e.target.value as FaultCategory)}
              style={{
                width: "100%",
                marginTop: 4,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--border-strong)",
              }}
            >
              {FAULT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
            <input
              type="checkbox"
              checked={burst5}
              onChange={(e) => setBurst5(e.target.checked)}
            />
            Demo 5-Session Burst (5 unique nonces → EDGE_BLOCK)
          </label>

          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Optional Note (max 80 chars · 0B PII)
            <input
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Knee-deep water near junction"
              style={{
                width: "100%",
                marginTop: 4,
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid var(--border-strong)",
              }}
            />
          </label>

          {statusMsg && (
            <div className="pill" style={{ background: "#e6f2ec", color: "#2d6a4f" }}>
              {statusMsg}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button type="button" className="btn" onClick={closeFaultModal}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Fault"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
