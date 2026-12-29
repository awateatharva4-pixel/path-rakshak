import React, { useMemo, useState } from "react";
import { ApiHttpError, apiClient } from "../api/client";
import { useApp } from "../state/AppContext";
import { FAULT_LABELS, quorumPlainLabel } from "../utils/plainLabels";

export const FaultGuardPage: React.FC = () => {
  const {
    baseMap,
    cityId,
    ephemeralNonce,
    apiBaseUrl,
    forceMock,
    isOfflineMock,
    refreshMetadata,
    runSimulation,
    engineerView,
  } = useApp();

  const [selectedCorridorId, setSelectedCorridorId] = useState<string>("");
  const [roadSearch, setRoadSearch] = useState<string>("");
  const [spamLog, setSpamLog] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<"clear" | "restore" | null>(
    null
  );

  const summary = baseMap?.fault_summary;
  const allCorridors = useMemo(() => baseMap?.corridors ?? [], [baseMap?.corridors]);
  const defaultCorridorId =
    baseMap?.dynamic_gate_corridor_id ||
    allCorridors[0]?.corridor_id ||
    "";

  const targetCorridorId =
    selectedCorridorId &&
    allCorridors.some((c) => c.corridor_id === selectedCorridorId)
      ? selectedCorridorId
      : defaultCorridorId;

  const targetCorridorObj =
    allCorridors.find((c) => c.corridor_id === targetCorridorId) ?? null;

  const filteredCorridors = useMemo(() => {
    const q = roadSearch.trim().toLowerCase();
    const matches = q
      ? allCorridors.filter(
          (c) =>
            c.display_name.toLowerCase().includes(q) ||
            c.corridor_id.toLowerCase().includes(q)
        )
      : allCorridors;
    const limited = matches.slice(0, 100);
    if (
      targetCorridorObj &&
      !limited.some((c) => c.corridor_id === targetCorridorObj.corridor_id)
    ) {
      return [targetCorridorObj, ...limited];
    }
    return limited;
  }, [allCorridors, roadSearch, targetCorridorObj]);

  const handleSpamTest = async () => {
    if (!targetCorridorId) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setConfirmAction(null);
    try {
      let lastResData = null;
      for (let i = 0; i < 6; i += 1) {
        const res = await apiClient.reportFault(
          {
            city_id: cityId,
            corridor_id: targetCorridorId,
            category: "lane_cut",
            ephemeral_nonce: ephemeralNonce,
            session_burst: 1,
          },
          apiBaseUrl,
          forceMock
        );
        lastResData = res.data;
      }
      const roadLabel = targetCorridorObj?.display_name ?? targetCorridorId;
      if (lastResData) {
        setSpamLog(
          engineerView
            ? `6× spam from ${ephemeralNonce} on ${targetCorridorId} → held at ${lastResData.unique_ephemeral_sessions}/${lastResData.quorum_threshold} ${lastResData.status} (0B PII)`
            : `Spam blocked! 6 taps from 1 device on "${roadLabel}" stayed at ${lastResData.unique_ephemeral_sessions} of ${lastResData.quorum_threshold} (${quorumPlainLabel(lastResData.status)}) · 0 B personal data.`
        );
      }
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : err instanceof Error
            ? err.message
            : "Spam test failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFiveSessions = async () => {
    if (!targetCorridorId) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setConfirmAction(null);
    try {
      const res = await apiClient.reportFault(
        {
          city_id: cityId,
          corridor_id: targetCorridorId,
          category: "waterlogging",
          ephemeral_nonce: ephemeralNonce,
          session_burst: 5,
          note: "Simulated 5 distinct sessions confirming hazard",
        },
        apiBaseUrl,
        forceMock
      );
      const roadLabel = targetCorridorObj?.display_name ?? targetCorridorId;
      setSpamLog(
        engineerView
          ? `5 distinct sessions on ${targetCorridorId} → ${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} ${res.data.status}${res.isMock ? " (Offline Mock)" : ""}`
          : `5 different neighbors confirmed "${roadLabel}" → ${quorumPlainLabel(res.data.status)}${res.isMock ? " (Practice Mode)" : ""}.`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : err instanceof Error
            ? err.message
            : "5-neighbor demo failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (restoreAutoGate: boolean) => {
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    try {
      const res = await apiClient.resetFaults(
        cityId,
        apiBaseUrl,
        forceMock,
        restoreAutoGate
      );
      setConfirmAction(null);
      setSpamLog(
        restoreAutoGate
          ? engineerView
            ? `Faults reset & auto-gate restored (v${res.data.fault_version}).`
            : "Demo undone and default road status restored."
          : engineerView
            ? `All fault scenarios cleared (v${res.data.fault_version}).`
            : "All community road reports cleared."
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : err instanceof Error
            ? err.message
            : "Reset failed."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        padding: 20,
        maxWidth: 1060,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <header>
        <h1 className="page-title">Community Road Reports</h1>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          One rumor can&apos;t close a road — five different neighbors confirm it first. Zero names or phones stored.
        </p>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: 12,
        }}
      >
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Roads Monitored
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {baseMap?.corridors_total?.toLocaleString() ?? "—"}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "EDGE_BLOCK (≥5)" : "Closed by 5+ Neighbors"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {summary?.blocked_count ?? "—"}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "CAUTION (2–4)" : "Warning (2–4 People)"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {summary?.caution_count ?? "—"}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Personal Info Stored
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>0 B</div>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
          gap: 16,
        }}
      >
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="badge-simulated">Simulated 5-Neighbor Feed</span>
              {(forceMock || isOfflineMock) && (
                <span className="badge-proxy">
                  {forceMock ? "Offline Mock (Practice Mode)" : "Offline Mock (Server Unreachable)"}
                </span>
              )}
            </div>
            <h2 style={{ margin: "8px 0 4px", fontSize: 19 }}>
              Active Road Reports
            </h2>
            <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)" }}>
              1 person: noted · 2–4 people: warning · 5+ different people: closed
            </p>
            {engineerView && (
              <p className="mono" style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
                1 = UNVERIFIED_LOGGED (1.0×) · 2–4 = CAUTION (1.5×) · ≥5 unique nonces = EDGE_BLOCK
              </p>
            )}
          </div>

          {(baseMap?.active_faults ?? []).length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "6px 0 0" }}>
              No road problems reported yet. All streets follow the active flood scenario.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {(baseMap?.active_faults ?? []).map((f) => {
                const threshold = f.quorum_threshold || 5;
                const isBlocked = f.status === "EDGE_BLOCK";
                const faultMeta = FAULT_LABELS[f.category];
                return (
                  <div key={f.corridor_id} className="card" style={{ padding: 12 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        fontWeight: 700,
                        fontSize: 14,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>{f.display_name}</span>
                      <span className="pill">
                        {quorumPlainLabel(f.status)} ({f.unique_ephemeral_sessions}/{threshold})
                      </span>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        marginTop: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        className="quorum-dots"
                        aria-label={`${f.unique_ephemeral_sessions} of ${threshold} neighbor confirmations`}
                      >
                        {Array.from({ length: threshold }).map((_, idx) => {
                          const filled = idx < f.unique_ephemeral_sessions;
                          const dotCls = filled
                            ? isBlocked
                              ? "quorum-dot is-blocked"
                              : "quorum-dot is-filled"
                            : "quorum-dot";
                          return <span key={idx} className={dotCls} />;
                        })}
                      </div>
                      {engineerView && (
                        <span className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {f.status}
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-secondary)",
                        marginTop: 6,
                      }}
                    >
                      Issue: {faultMeta?.label ?? f.category}
                      {engineerView ? ` (${f.category})` : ""} · Total taps:{" "}
                      {f.raw_confirmations}
                    </div>

                    {f.notes && f.notes.length > 0 && (
                      <ul
                        style={{
                          margin: "6px 0 0",
                          paddingLeft: 16,
                          fontSize: 12,
                          color: "var(--text-secondary)",
                          lineHeight: 1.45,
                        }}
                      >
                        {f.notes.map((note, idx) => (
                          <li key={`${f.corridor_id}-note-${idx}`}>{note}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>
              Test the Anti-Spam Guard
            </h2>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "4px 0 0" }}>
              1 person: noted · 2–4 people: warning · 5+ different people: closed
            </p>
          </div>

          {allCorridors.length > 12 && (
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Filter Roads
              <input
                type="search"
                value={roadSearch}
                onChange={(e) => setRoadSearch(e.target.value)}
                placeholder="Search road name..."
                style={{
                  width: "100%",
                  marginTop: 4,
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  fontSize: 14,
                }}
              />
            </label>
          )}

          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Choose Road to Test
            <select
              value={targetCorridorId}
              onChange={(e) => setSelectedCorridorId(e.target.value)}
              style={{
                width: "100%",
                marginTop: 4,
                padding: "9px 10px",
                borderRadius: 8,
                border: "1px solid var(--border-strong)",
                fontSize: 14,
              }}
            >
              {filteredCorridors.map((c) => (
                <option key={c.corridor_id} value={c.corridor_id}>
                  {engineerView
                    ? `${c.display_name} (${c.corridor_id})`
                    : c.display_name}
                </option>
              ))}
            </select>
          </label>

          <div
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              background: "var(--bg-muted)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-primary)",
            }}
          >
            Selected road:{" "}
            <span style={{ color: "var(--accent-sage)" }}>
              {targetCorridorObj?.display_name ?? "Loading road list..."}
            </span>
            {engineerView && targetCorridorObj && (
              <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: "var(--text-muted)" }}>
                [{targetCorridorObj.corridor_id}]
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn"
            disabled={busy || !targetCorridorId}
            onClick={() => void handleSpamTest()}
          >
            Try 6 fake reports (same device)
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !targetCorridorId}
            onClick={() => void handleFiveSessions()}
          >
            Demo: 5 different neighbors confirm
          </button>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-danger"
              style={{ flex: "1 1 160px" }}
              disabled={busy}
              onClick={() => setConfirmAction("clear")}
            >
              Clear All Reports
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: "1 1 160px" }}
              disabled={busy}
              onClick={() => setConfirmAction("restore")}
            >
              Undo demo &amp; restore roads
            </button>
          </div>

          {confirmAction && (
            <div
              role="region"
              aria-label="Confirm reset action"
              style={{
                padding: 12,
                borderRadius: 12,
                background: "var(--accent-amber-soft)",
                border: "1px solid #f59e0b66",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: "#78350f" }}>
                {confirmAction === "clear"
                  ? "Clear all active community reports?"
                  : "Undo demo reports and restore the default road gate?"}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={
                    confirmAction === "clear" ? "btn btn-danger" : "btn btn-primary"
                  }
                  disabled={busy}
                  onClick={() => void handleReset(confirmAction === "restore")}
                >
                  {confirmAction === "clear"
                    ? "Yes, clear reports"
                    : "Yes, restore roads"}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => setConfirmAction(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="error-alert" role="alert">
              {errorMsg}
            </div>
          )}

          {spamLog && (
            <div
              role="status"
              className="pill"
              style={{
                borderRadius: 10,
                padding: "8px 12px",
                fontSize: 13,
                lineHeight: 1.45,
                wordBreak: "break-word",
              }}
            >
              {spamLog}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
