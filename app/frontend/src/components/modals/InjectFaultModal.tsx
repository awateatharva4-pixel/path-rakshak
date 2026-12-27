import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { ApiHttpError, apiClient } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { FaultCategory } from "../../types/api";

const FAULT_OPTIONS: { value: FaultCategory; label: string }[] = [
  { value: "broken_bridge", label: "Broken Bridge" },
  { value: "waterlogging", label: "Waterlogging" },
  { value: "dark_street", label: "Dark Street" },
  { value: "blocked_stairs", label: "Blocked Stairs" },
  { value: "lane_cut", label: "Lane Cut" },
];

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const OBFUSCATED_EMAIL_RE = /\b[a-z0-9._%+-]+\s*(?:@|\bat\b|\(at\))\s*[a-z0-9.-]+\s*(?:\.|\bdot\b|\(dot\))\s*[a-z]{2,}\b/i;
const PHONE_RE = /(?:\+?\d[\s\-().]*){10,}/;

function detectPii(text: string): string | null {
  if (!text.trim()) return null;
  if (EMAIL_RE.test(text) || OBFUSCATED_EMAIL_RE.test(text)) {
    return "Note blocked: appears to contain an email address (0B PII policy).";
  }
  if (PHONE_RE.test(text)) {
    return "Note blocked: appears to contain a phone number (0B PII policy).";
  }
  return null;
}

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
    refreshMetadata,
  } = useApp();

  const [corridorId, setCorridorId] = useState<string>("");
  const [corridorSearch, setCorridorSearch] = useState<string>("");
  const [faultType, setFaultType] = useState<FaultCategory>(faultModalDefaultType);
  const [burst5, setBurst5] = useState<boolean>(false);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [statusTone, setStatusTone] = useState<"ok" | "mock" | "error">("ok");

  const prevOpenRef = useRef<boolean>(false);
  useEffect(() => {
    const justOpened = faultModalOpen && !prevOpenRef.current;
    prevOpenRef.current = faultModalOpen;
    if (!justOpened) return;
    setFaultType(faultModalDefaultType);
    if (faultModalCorridorId) {
      setCorridorId(faultModalCorridorId);
    } else if (baseMap?.corridors.length) {
      setCorridorId(baseMap.corridors[0].corridor_id);
    } else {
      setCorridorId("");
    }
    setCorridorSearch("");
    setStatusMsg("");
  }, [faultModalOpen, faultModalCorridorId, faultModalDefaultType, baseMap]);

  useEffect(() => {
    if (faultModalOpen && !corridorId && baseMap?.corridors.length) {
      setCorridorId(faultModalCorridorId || baseMap.corridors[0].corridor_id);
    }
  }, [faultModalOpen, corridorId, faultModalCorridorId, baseMap?.corridors]);

  useEffect(() => {
    if (!faultModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFaultModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [faultModalOpen, closeFaultModal]);

  const filteredCorridors = useMemo(() => {
    const all = baseMap?.corridors ?? [];
    const q = corridorSearch.trim().toLowerCase();
    const matches = q
      ? all.filter(
          (c) =>
            c.display_name.toLowerCase().includes(q) ||
            c.corridor_id.toLowerCase().includes(q)
        )
      : all;
    const limited = matches.slice(0, 100);
    // Always preserve the preselected corridor even in 14k+ Bengaluru graphs
    if (corridorId && !limited.some((c) => c.corridor_id === corridorId)) {
      const exact = all.find((c) => c.corridor_id === corridorId);
      if (exact) return [exact, ...limited];
    }
    return limited;
  }, [baseMap?.corridors, corridorSearch, corridorId]);

  if (!faultModalOpen) return null;

  const piiError = detectPii(note);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corridorId) return;
    const currentPiiError = detectPii(note);
    if (currentPiiError) {
      setStatusTone("error");
      setStatusMsg(currentPiiError);
      return;
    }

    setSubmitting(true);
    setStatusMsg("");

    try {
      const res = await apiClient.reportFault(
        {
          city_id: cityId,
          corridor_id: corridorId,
          category: faultType,
          ephemeral_nonce: ephemeralNonce,
          session_burst: burst5 ? 5 : 1,
          note: note.trim().slice(0, 80) || null,
        },
        apiBaseUrl,
        forceMock
      );

      if (res.isMock) {
        setStatusTone("mock");
        setStatusMsg(
          `Offline Mock (${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold}): ${res.data.status} · 0B PII stored locally`
        );
      } else {
        setStatusTone("ok");
        setStatusMsg(
          `Submitted (${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold}): ${res.data.status} · 0B PII stored`
        );
      }
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setStatusTone("error");
      if (err instanceof ApiHttpError) {
        setStatusMsg(`Rejected (HTTP ${err.status}): ${err.detail}`);
      } else if (err instanceof Error) {
        setStatusMsg(`Submission failed: ${err.message}`);
      } else {
        setStatusMsg("Submission failed.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Flag Hazard Modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeFaultModal();
      }}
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
            Search Corridor
            <input
              type="search"
              value={corridorSearch}
              onChange={(e) => setCorridorSearch(e.target.value)}
              placeholder="Filter by corridor name or ID..."
              style={{
                width: "100%",
                marginTop: 4,
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid var(--border-subtle)",
              }}
            />
          </label>

          <label style={{ fontSize: 12, fontWeight: 600 }}>
            Corridor ({filteredCorridors.length} shown of {baseMap?.corridors.length ?? 0})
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
              {filteredCorridors.map((c) => (
                <option key={c.corridor_id} value={c.corridor_id}>
                  {c.display_name} ({c.corridor_id})
                </option>
              ))}
              {!filteredCorridors.some((c) => c.corridor_id === corridorId) && corridorId && (
                <option value={corridorId}>{corridorId}</option>
              )}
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
                border: `1px solid ${piiError ? "#9a2c20" : "var(--border-strong)"}`,
              }}
            />
          </label>

          {piiError && (
            <div className="error-alert" role="alert">
              {piiError}
            </div>
          )}

          {statusMsg && !piiError && (
            <div
              role={statusTone === "error" ? "alert" : "status"}
              className={statusTone === "error" ? "error-alert" : "pill"}
              style={
                statusTone === "ok"
                  ? { background: "#e6f2ec", color: "#2d6a4f", borderRadius: 10 }
                  : statusTone === "mock"
                    ? { background: "var(--accent-amber-soft)", color: "#78350f", borderRadius: 10 }
                    : undefined
              }
            >
              {statusMsg}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button type="button" className="btn" onClick={closeFaultModal}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={submitting || !corridorId || Boolean(piiError)}
            >
              {submitting ? "Submitting..." : "Submit Fault"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
