import React, { useState } from "react";
import { ApiHttpError, apiClient } from "../api/client";
import { useApp } from "../state/AppContext";

export const FaultGuardPage: React.FC = () => {
  const {
    baseMap,
    cityId,
    ephemeralNonce,
    apiBaseUrl,
    forceMock,
    refreshMetadata,
    runSimulation,
  } = useApp();
  const [spamLog, setSpamLog] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  const summary = baseMap?.fault_summary;
  const targetCorridor = baseMap?.corridors[0]?.corridor_id ?? "";

  const handleSpamTest = async () => {
    if (!targetCorridor) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    try {
      let status = "UNVERIFIED_LOGGED";
      for (let i = 0; i < 6; i += 1) {
        const res = await apiClient.reportFault(
          {
            city_id: cityId,
            corridor_id: targetCorridor,
            category: "lane_cut",
            ephemeral_nonce: ephemeralNonce,
            session_burst: 1,
          },
          apiBaseUrl,
          forceMock
        );
        status = `${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} ${res.data.status}`;
      }
      setSpamLog(`6× spam from ${ephemeralNonce} on ${targetCorridor} → held at ${status} (0B PII)`);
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
    if (!targetCorridor) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    try {
      const res = await apiClient.reportFault(
        {
          city_id: cityId,
          corridor_id: targetCorridor,
          category: "waterlogging",
          ephemeral_nonce: ephemeralNonce,
          session_burst: 5,
          note: "Simulated 5 distinct sessions confirming hazard",
        },
        apiBaseUrl,
        forceMock
      );
      setSpamLog(
        `5 distinct sessions on ${targetCorridor} → ${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} ${res.data.status}${res.isMock ? " (Offline Mock)" : ""}`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : err instanceof Error
            ? err.message
            : "5-session burst failed."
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
      const res = await apiClient.resetFaults(cityId, apiBaseUrl, forceMock, restoreAutoGate);
      setSpamLog(
        restoreAutoGate
          ? `Faults reset & auto-gate restored (v${res.data.fault_version}).`
          : `All fault scenarios cleared (v${res.data.fault_version}).`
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
    <div style={{ padding: 20, maxWidth: 1060, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
        <div className="card">
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Corridors Monitored</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{baseMap?.corridors_total ?? "—"}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Edge Blocked (≥5)</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{summary?.blocked_count ?? "—"}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Caution (2–4)</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{summary?.caution_count ?? "—"}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>PII Stored</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>0 B</div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        <div className="card">
          <span className="badge-simulated">SIMULATED 5-Confirm Feed</span>
          <h2 style={{ margin: "8px 0 12px", fontSize: 18 }}>Active Fault Scenarios</h2>
          {(baseMap?.active_faults ?? []).length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>No hazards reported yet.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {(baseMap?.active_faults ?? []).map((f) => (
                <div key={f.corridor_id} className="card" style={{ padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 700, fontSize: 13, flexWrap: "wrap" }}>
                    <span>{f.display_name}</span>
                    <span className="pill">{f.status} ({f.unique_ephemeral_sessions}/{f.quorum_threshold})</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                    Category: {f.category} · Raw confirmations: {f.raw_confirmations}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Anti-Manipulation Quorum Tester</h2>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: 0 }}>
            1 = UNVERIFIED_LOGGED (1.0×) · 2–4 = CAUTION (1.5×) · ≥quorum unique nonces = EDGE_BLOCK.
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy || !targetCorridor}
            onClick={() => void handleSpamTest()}
          >
            Test 6× Spam From 1 Session
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !targetCorridor}
            onClick={() => void handleFiveSessions()}
          >
            Simulate 5 Distinct Sessions
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void handleReset(false)}
          >
            Clear All Fault Scenarios
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleReset(true)}
          >
            Reset &amp; Restore Auto Gate
          </button>
          {errorMsg && (
            <div className="error-alert" role="alert">
              {errorMsg}
            </div>
          )}
          {spamLog && <div className="pill mono" style={{ borderRadius: 10 }}>{spamLog}</div>}
        </div>
      </div>
    </div>
  );
};
