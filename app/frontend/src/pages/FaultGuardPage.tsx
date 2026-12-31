import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MapPin } from "lucide-react";
import { ApiHttpError, apiClient } from "../api/client";
import { RoadSearchPicker } from "../components/faults/RoadSearchPicker";
import { useApp } from "../state/AppContext";
import { FAULT_LABELS, quorumPlainLabel } from "../utils/plainLabels";

function shortCorridorId(id: string): string {
  return id.length > 20 ? `…${id.slice(-16)}` : id;
}

export const FaultGuardPage: React.FC = () => {
  const {
    baseMap,
    cityId,
    ephemeralNonce,
    apiBaseUrl,
    forceMock,
    isOfflineMock,
    loadingMap,
    simError,
    refreshAll,
    refreshMetadata,
    runSimulation,
    engineerView,
    clearFocusedCorridor,
  } = useApp();

  const navigate = useNavigate();

  const [selectedCorridorId, setSelectedCorridorId] = useState<string>("");
  const [spamLog, setSpamLog] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const mountedRef = useRef(true);
  const resetBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelResetRef = useRef<HTMLButtonElement | null>(null);
  const refocusResetRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    queueMicrotask(() => cancelResetRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        setConfirmReset(false);
        resetBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmReset]);

  useEffect(() => {
    if (!busy && !confirmReset && refocusResetRef.current) {
      refocusResetRef.current = false;
      resetBtnRef.current?.focus();
    }
  }, [busy, confirmReset]);

  const summary = baseMap?.fault_summary;
  const allCorridors = useMemo(() => baseMap?.corridors ?? [], [baseMap?.corridors]);
  const defaultCorridorId =
    baseMap?.dynamic_gate_corridor_id ||
    allCorridors[0]?.corridor_id ||
    "";

  const targetCorridorId = useMemo(() => {
    if (selectedCorridorId && allCorridors.some((c) => c.corridor_id === selectedCorridorId)) {
      return selectedCorridorId;
    }
    return defaultCorridorId;
  }, [selectedCorridorId, allCorridors, defaultCorridorId]);

  const targetCorridorObj = useMemo(
    () => allCorridors.find((c) => c.corridor_id === targetCorridorId) ?? null,
    [allCorridors, targetCorridorId]
  );

  const dupNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of baseMap?.active_faults ?? []) {
      counts.set(f.display_name, (counts.get(f.display_name) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [name, count] of counts) {
      if (count > 1) dups.add(name);
    }
    return dups;
  }, [baseMap?.active_faults]);

  const handleSpamTest = async () => {
    if (!targetCorridorId) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setConfirmReset(false);
    try {
      let lastResData = null;
      let sawLive = false;
      let startedMock = false;
      for (let i = 0; i < 6; i += 1) {
        if (!mountedRef.current) return;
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
        if (!mountedRef.current) return;
        if (!forceMock) {
          if (i === 0) {
            startedMock = res.isMock;
            sawLive = !res.isMock;
          } else if (res.isMock && sawLive) {
            setErrorMsg(
              "Connection dropped during the test. Stopped early so reports stay consistent. Please retry."
            );
            return;
          } else if (!res.isMock && startedMock) {
            setErrorMsg(
              "Server reconnected during the test. Stopped early so reports stay consistent. Please retry."
            );
            return;
          }
        }
        lastResData = res.data;
      }
      const roadLabel = targetCorridorObj?.display_name ?? "Selected road";
      const mockSuffixEng = startedMock || forceMock ? " (Offline Mock)" : "";
      const mockSuffixHuman = startedMock || forceMock ? " (Practice Mode)" : "";
      if (lastResData && mountedRef.current) {
        setSpamLog(
          engineerView
            ? `6× spam from ${ephemeralNonce} on ${targetCorridorId} → held at ${lastResData.unique_ephemeral_sessions}/${lastResData.quorum_threshold} ${lastResData.status} (0B PII)${mockSuffixEng}`
            : `Spam blocked! 6 taps from 1 device on "${roadLabel}" stayed at ${lastResData.unique_ephemeral_sessions} of ${lastResData.quorum_threshold} (${quorumPlainLabel(lastResData.status)}) · nothing personal saved${mockSuffixHuman}.`
        );
      }
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(
        engineerView && err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : "Couldn't run the spam test right now. Please try again."
      );
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleFiveSessions = async () => {
    if (!targetCorridorId) return;
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setConfirmReset(false);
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
      if (!forceMock && !isOfflineMock && res.isMock) {
        setErrorMsg(
          "Live server disconnected or timed out — report was not saved to the live backend. Please retry."
        );
        return;
      }
      const roadLabel = targetCorridorObj?.display_name ?? targetCorridorId;
      setSpamLog(
        engineerView
          ? `5 distinct sessions on ${targetCorridorId} → ${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} ${res.data.status}${res.isMock ? " (Offline Mock)" : ""}`
          : `5 different neighbors confirmed "${roadLabel}" → ${quorumPlainLabel(res.data.status)}${res.isMock ? " (Practice Mode)" : ""}.`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(
        engineerView && err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : "Couldn't run the 5-neighbor demo right now. Please try again."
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
      if (!forceMock && !isOfflineMock && res.isMock) {
        setErrorMsg(
          "Live server disconnected or timed out — reset was not applied to the live backend. Please retry."
        );
        return;
      }
      refocusResetRef.current = true;
      setConfirmReset(false);
      clearFocusedCorridor();
      const mockSuffixEng = res.isMock ? " (Offline Mock)" : "";
      const mockSuffixHuman = res.isMock ? " (Practice Mode)" : "";
      setSpamLog(
        restoreAutoGate
          ? engineerView
            ? `Faults reset & auto-gate restored (v${res.data.fault_version})${mockSuffixEng}.`
            : `Demo undone and default road status restored${mockSuffixHuman}.`
          : engineerView
            ? `All fault scenarios cleared (v${res.data.fault_version})${mockSuffixEng}.`
            : `All community road reports cleared${mockSuffixHuman}.`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(
        engineerView && err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : "Couldn't reset reports right now. Please try again."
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
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 12,
        }}
      >
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Roads Monitored
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {baseMap?.corridors_total?.toLocaleString() ?? (loadingMap ? "…" : "—")}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "EDGE_BLOCK (≥5)" : "Closed (5+ People)"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {summary?.blocked_count ?? (loadingMap ? "…" : "—")}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "CAUTION (2–4)" : "Warning (2–4 People)"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {summary?.caution_count ?? (loadingMap ? "…" : "—")}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "UNVERIFIED (1)" : "Noted (1 Person)"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {summary?.unverified_count ?? (loadingMap ? "…" : "—")}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Personal Info Saved
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
            {engineerView ? "0 B" : "Nothing"}
          </div>
        </div>
      </div>

      {(!baseMap || simError) && (
        <div
          className={simError ? "error-alert" : "card"}
          role={simError ? "alert" : "status"}
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}
        >
          <span>
            {loadingMap
              ? "Loading road list…"
              : simError
                ? "Couldn't refresh road status right now."
                : "Road list hasn't loaded yet."}
          </span>
          <button type="button" className="btn" onClick={() => void refreshAll()}>
            Retry
          </button>
        </div>
      )}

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
                  <div
                    key={f.corridor_id}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: "var(--bg-muted)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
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
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span>{f.display_name}</span>
                        <span
                          className="mono"
                          style={{
                            fontSize: 11.5,
                            fontWeight: 500,
                            color: "var(--text-secondary)",
                          }}
                          title={f.corridor_id}
                        >
                          {shortCorridorId(f.corridor_id)}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="pill">
                          {quorumPlainLabel(f.status)} ·{" "}
                          {f.unique_ephemeral_sessions >= threshold
                            ? `${f.unique_ephemeral_sessions} confirmed (min ${threshold})`
                            : `${f.unique_ephemeral_sessions} of ${threshold}`}
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary btn-location-compact"
                          onClick={() =>
                            navigate(`/console?focus=${encodeURIComponent(f.corridor_id)}`)
                          }
                          aria-label={
                            dupNameSet.has(f.display_name)
                              ? `Show location of ${f.display_name} (${f.corridor_id}) on map`
                              : `Show location of ${f.display_name} on map`
                          }
                        >
                          <MapPin size={14} aria-hidden="true" />
                          <span>Location</span>
                        </button>
                      </div>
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
              Tap below to see how one device can&apos;t falsely close a road.
            </p>
          </div>

          <RoadSearchPicker
            corridors={allCorridors}
            selectedId={targetCorridorId}
            onSelect={(id) => setSelectedCorridorId(id)}
            engineerView={engineerView}
          />

          <div
            role="status"
            aria-live="polite"
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              background: "var(--bg-muted)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-primary)",
              overflowWrap: "anywhere",
            }}
          >
            Selected road:{" "}
            <span style={{ color: "var(--accent-sage)" }}>
              {targetCorridorObj?.display_name ?? "Loading road list..."}
            </span>
            {engineerView && targetCorridorObj && (
              <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: "var(--text-muted)" }}>
                · {shortCorridorId(targetCorridorObj.corridor_id)}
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
            Practice: 5 different neighbors confirm
          </button>

          <button
            ref={resetBtnRef}
            type="button"
            className="btn btn-danger"
            style={{ width: "100%" }}
            disabled={busy}
            onClick={() => setConfirmReset(true)}
          >
            Reset All Reports &amp; Demo
          </button>

          {confirmReset && (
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
                Reset all community reports and restore default road status?
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => void handleReset(true)}
                >
                  Yes, reset all
                </button>
                <button
                  ref={cancelResetRef}
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setConfirmReset(false);
                    resetBtnRef.current?.focus();
                  }}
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
