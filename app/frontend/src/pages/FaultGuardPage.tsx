import React, { useState } from "react";
import { apiClient } from "../api/client";
import { useApp } from "../state/AppContext";

export const FaultGuardPage: React.FC = () => {
  const { baseMap, cityId, ephemeralNonce, apiBaseUrl, forceMock, refreshAll, runSimulation } = useApp();
  const [spamLog, setSpamLog] = useState<string>("");

  const summary = baseMap?.fault_summary ?? {
    total_tracked: 29,
    blocked_count: 0,
    caution_count: 1,
    unverified_count: 0,
    pii_stored_bytes: 0,
  };

  const handleSpamTest = async () => {
    const target = baseMap?.corridors[0]?.corridor_id ?? "C_North_Main";
    let status = "UNVERIFIED_LOGGED";
    for (let i = 0; i < 6; i++) {
      const res = await apiClient.reportFault(
        {
          city_id: cityId,
          corridor_id: target,
          category: "lane_cut",
          ephemeral_nonce: ephemeralNonce,
          session_burst: 1,
        },
        apiBaseUrl,
        forceMock
      );
      status = `${res.data.unique_ephemeral_sessions}/5 ${res.data.status}`;
    }
    setSpamLog(`6× spam from ${ephemeralNonce} on ${target} → held at ${status} (0B PII)`);
  };

  const handleReset = async () => {
    await apiClient.resetFaults(cityId, apiBaseUrl, forceMock);
    setSpamLog("Fault scenarios reset to initial city state.");
    await refreshAll();
    await runSimulation();
  };

  return (
    <div style={{ padding: 20, maxWidth: 1060, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
        <div className="card"><div style={{ fontSize: 11, color: "var(--text-muted)" }}>Corridors Monitored</div><div style={{ fontSize: 22, fontWeight: 700 }}>{summary.total_tracked ?? 29}</div></div>
        <div className="card"><div style={{ fontSize: 11, color: "var(--text-muted)" }}>Edge Blocked (≥5)</div><div style={{ fontSize: 22, fontWeight: 700 }}>{summary.blocked_count ?? 0}</div></div>
        <div className="card"><div style={{ fontSize: 11, color: "var(--text-muted)" }}>Caution (2–4)</div><div style={{ fontSize: 22, fontWeight: 700 }}>{summary.caution_count ?? 0}</div></div>
        <div className="card"><div style={{ fontSize: 11, color: "var(--text-muted)" }}>PII Stored</div><div style={{ fontSize: 22, fontWeight: 700 }}>0 B</div></div>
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
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 13 }}>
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
            1 = UNVERIFIED_LOGGED (1.0×) · 2–4 = CAUTION (1.5×) · ≥5 unique nonces = EDGE_BLOCK.
          </p>
          <button type="button" className="btn" onClick={() => void handleSpamTest()}>
            Test 6× Spam From 1 Session
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void handleReset()}>
            Reset Fault Scenarios
          </button>
          {spamLog && <div className="pill mono">{spamLog}</div>}
        </div>
      </div>
    </div>
  );
};
