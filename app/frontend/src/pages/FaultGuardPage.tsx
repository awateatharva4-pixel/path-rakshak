import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Ban,
  Construction,
  MapPin,
  Moon,
  Plus,
  ShieldCheck,
  TrafficCone,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiHttpError, apiClient } from "../api/client";
import { RoadSearchPicker } from "../components/faults/RoadSearchPicker";
import { useApp } from "../state/AppContext";
import type { FaultCategory } from "../types/api";
import { createCorridorLabelResolver } from "../utils/corridorLabels";
import { FAULT_LABELS, quorumPlainLabel } from "../utils/plainLabels";

const SPAM_ISSUE_OPTIONS: Array<{
  value: FaultCategory;
  Icon: LucideIcon;
}> = [
  { value: "broken_bridge", Icon: Construction },
  { value: "waterlogging", Icon: Waves },
  { value: "dark_street", Icon: Moon },
  { value: "blocked_stairs", Icon: Ban },
  { value: "lane_cut", Icon: TrafficCone },
];

function shortCorridorId(id: string): string {
  return id.length > 20 ? `…${id.slice(-16)}` : id;
}

interface DemoPreset {
  corridor_id: string;
  label: string;
  ward_id: string;
  severity_pct: number;
  query_kind: "nearest_er" | "custom_od";
  destination_id?: string;
}

const BLR_DEMO_PRESETS: DemoPreset[] = [
  {
    corridor_id: "C_4435_BGS_Flyover",
    label: "BGS Flyover (Recommended)",
    ward_id: "W12",
    severity_pct: 44.8,
    query_kind: "nearest_er",
  },
  {
    corridor_id: "C_770_Kanakapura_Road",
    label: "Kanakapura Road (0%)",
    ward_id: "W20",
    severity_pct: 0.0,
    query_kind: "custom_od",
    destination_id: "M15",
  },
  {
    corridor_id: "C_13265_Indian_Oil_Flyover",
    label: "Indian Oil Flyover (+91m shock)",
    ward_id: "W2",
    severity_pct: 44.8,
    query_kind: "nearest_er",
  },
];

export const FaultGuardPage: React.FC = () => {
  const {
    baseMap,
    baseGeoJson,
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
    openFaultModal,
    practiceFaultsByCity,
    addPracticeFault,
    removePracticeFault,
    clearPracticeFaults,
    setOriginWard,
    setQueryKind,
    setDestinationId,
    setSeverityImmediate,
    clearFocusedCorridor,
  } = useApp();

  const navigate = useNavigate();

  const [selectedCorridorId, setSelectedCorridorId] = useState<string>("");
  const [spamLog, setSpamLog] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [showSpamIssuePicker, setShowSpamIssuePicker] = useState<boolean>(false);
  const [showWatchCta, setShowWatchCta] = useState<boolean>(false);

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
        refocusResetRef.current = true;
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
  const wards = useMemo(() => baseMap?.wards ?? [], [baseMap?.wards]);
  const labelResolver = useMemo(
    () => createCorridorLabelResolver(allCorridors, wards, baseGeoJson),
    [allCorridors, wards, baseGeoJson]
  );

  const defaultCorridorId =
    (cityId === "bengaluru" && allCorridors.some((c) => c.corridor_id === "C_4435_BGS_Flyover")
      ? "C_4435_BGS_Flyover"
      : baseMap?.dynamic_gate_corridor_id) ||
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

  const targetLabel = targetCorridorObj
    ? labelResolver.getLabel(targetCorridorObj.corridor_id, engineerView)
    : null;

  const practiceFaultsList = useMemo(
    () => Object.values(practiceFaultsByCity[cityId] ?? {}),
    [practiceFaultsByCity, cityId]
  );
  const liveFaults = baseMap?.active_faults ?? [];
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
  const totalDisplayedReports = liveFaults.length + practiceFaultsList.length;

  useEffect(() => {
    if (!showSpamIssuePicker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") setShowSpamIssuePicker(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSpamIssuePicker]);

  const handleSpamTest = async (category: FaultCategory) => {
    if (!targetCorridorId) return;
    setShowSpamIssuePicker(false);
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setConfirmReset(false);
    setShowWatchCta(false);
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
            category,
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
      const roadLabel = targetLabel?.combined ?? targetCorridorObj?.display_name ?? "Selected road";
      const issueLabel = FAULT_LABELS[category].label;
      const mockSuffixHuman = startedMock || forceMock ? " (Offline Mode)" : "";
      if (lastResData && mountedRef.current) {
        setSpamLog(
          engineerView
            ? `6× spam (${category}) from ${ephemeralNonce} on ${targetCorridorId} → held at ${lastResData.unique_ephemeral_sessions}/${lastResData.quorum_threshold} ${lastResData.status} (0B PII)`
            : `Spam blocked! 6 taps from 1 device on "${roadLabel}" (${issueLabel}) stayed at ${lastResData.unique_ephemeral_sessions} of ${lastResData.quorum_threshold} (${quorumPlainLabel(lastResData.status)}) · nothing personal saved${mockSuffixHuman}.`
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
      const roadLabel = targetLabel?.combined ?? targetCorridorObj?.display_name ?? targetCorridorId;
      // On the live public server, PR_ALLOW_DEMO_BURST=0 blocks session_burst > 1 by design.
      // Use the isolated stateless Practice Preview (real CSR reroute, zero mutation of QuorumGuard!)
      if (!forceMock && !isOfflineMock) {
        const added = addPracticeFault({
          corridor_id: targetCorridorId,
          display_name: targetCorridorObj?.display_name ?? targetCorridorId,
          category: "waterlogging",
          created_at: Date.now(),
        });
        if (!added.ok) {
          setErrorMsg(added.reason ?? "Could not add another simulated road.");
          return;
        }
        setShowWatchCta(true);
        setSpamLog(
          `SIMULATED Preview ON: "${roadLabel}" is temporarily treated as 5/5 Closed for your tab only (real solver reroute, zero effect on other users).`
        );
        return;
      }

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
      setSpamLog(
        engineerView
          ? `5 distinct sessions on ${targetCorridorId} → ${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} ${res.data.status} (Offline Mock)`
          : `5 different neighbors confirmed "${roadLabel}" → ${quorumPlainLabel(res.data.status)} (Offline Mode).`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      if (!mountedRef.current) return;
      if (
        err instanceof ApiHttpError &&
        err.status === 400 &&
        (err.detail.includes("PR_ALLOW_DEMO_BURST") || err.detail.includes("session_burst"))
      ) {
        setErrorMsg(
          "Instant 5-neighbor burst is turned off on the live public server to prevent fake closures. Use Practice Preview above, or report from 5 separate devices."
        );
      } else {
        setErrorMsg(
          engineerView && err instanceof ApiHttpError
            ? `HTTP ${err.status}: ${err.detail}`
            : "Couldn't run the 5-neighbor demo right now. Please try again."
        );
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleReset = async (restoreAutoGate: boolean) => {
    setBusy(true);
    setErrorMsg("");
    setSpamLog("");
    setShowWatchCta(false);
    clearPracticeFaults(cityId);
    try {
      const res = await apiClient.resetFaults(
        cityId,
        apiBaseUrl,
        forceMock,
        restoreAutoGate
      );
      if (!forceMock && !isOfflineMock && res.isMock) {
        setErrorMsg(
          "Live server disconnected or timed out — reset was not applied to the live backend. Practice Preview was cleared."
        );
        return;
      }
      refocusResetRef.current = true;
      setConfirmReset(false);
      clearFocusedCorridor();
      setSpamLog(
        engineerView
          ? `Faults & Practice Preview reset (v${res.data.fault_version}).`
          : "All demo reports and Practice Previews cleared."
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
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleWatchOnMap = () => {
    const preset = BLR_DEMO_PRESETS.find((p) => p.corridor_id === targetCorridorId);
    if (cityId === "bengaluru" && preset) {
      setOriginWard(preset.ward_id);
      setSeverityImmediate(preset.severity_pct);
      setQueryKind(preset.query_kind);
      if (preset.query_kind === "custom_od" && preset.destination_id) {
        setDestinationId(preset.destination_id);
      } else {
        setDestinationId(null);
      }
    }
    navigate("/console");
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
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 className="page-title">Community Road Reports</h1>
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
            One rumor can&apos;t close a road — five different neighbors confirm it first. Zero names or phones stored.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => openFaultModal(targetCorridorId || defaultCorridorId, "waterlogging")}
        >
          <Plus size={15} aria-hidden="true" /> Report a Road
        </button>
      </header>

      {simError && (
        <div
          className="error-alert"
          role="alert"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span>{simError}</span>
          <button
            type="button"
            className="btn"
            onClick={() => void refreshAll()}
          >
            Retry
          </button>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 12,
        }}
      >
        {engineerView && (
          <div className="card">
            <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
              Roads Monitored
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
              {baseMap?.corridors_total?.toLocaleString() ?? (loadingMap ? "…" : "—")}
            </div>
          </div>
        )}
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            {engineerView ? "EDGE_BLOCK (≥5)" : "Closed (5+ People)"}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {(summary?.blocked_count ?? 0) + practiceFaultsList.length}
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

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Primary: Active Road Reports */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="badge-simulated">Simulated 5-Neighbor Feed</span>
              {(forceMock || isOfflineMock) && (
                <span className="badge-proxy">
                  {forceMock ? "Offline Mock (Offline Mode)" : "Offline Mock (Server Unreachable)"}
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

          {totalDisplayedReports === 0 ? (
            <div
              style={{
                padding: "28px 16px",
                borderRadius: 12,
                background: "var(--bg-muted)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 8,
              }}
            >
              <ShieldCheck size={28} color="#137a55" aria-hidden="true" />
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                All reported streets are clear right now
              </div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)", maxWidth: 420 }}>
                Spotted flooding, a dark stretch, or blocked stairs? Report it anonymously — five neighbors confirm before a road closes.
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Isolated tab-only Practice Preview cards */}
              {practiceFaultsList.map((pf) => {
                const lbl = labelResolver.getLabel(pf.corridor_id, engineerView);
                const faultMeta = FAULT_LABELS[pf.category];
                return (
                  <div
                    key={`practice-${pf.corridor_id}`}
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      background: "rgba(254, 243, 199, 0.45)",
                      border: "1px solid rgba(217, 119, 6, 0.45)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {lbl.title}
                          <span
                            className="mono"
                            style={{
                              marginLeft: 8,
                              fontSize: 11.5,
                              fontWeight: 500,
                              color: "var(--text-secondary)",
                            }}
                            title={pf.corridor_id}
                          >
                            {shortCorridorId(pf.corridor_id)}
                          </span>
                          <span className="badge-simulated" style={{ marginLeft: 8, fontSize: 10 }}>
                            SIMULATED Preview · Tab Only
                          </span>
                        </div>
                        {lbl.subtitle && (
                          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 1 }}>
                            {lbl.subtitle}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="pill">Closed (5/5 simulated)</span>
                        <button
                          type="button"
                          className="btn btn-primary btn-location-compact"
                          onClick={() =>
                            navigate(`/console?focus=${encodeURIComponent(pf.corridor_id)}`)
                          }
                          aria-label={
                            dupNameSet.has(pf.display_name)
                              ? `Show location of ${pf.display_name} (${pf.corridor_id}) on map`
                              : `Show location of ${pf.display_name} on map`
                          }
                        >
                          <MapPin size={14} aria-hidden="true" />
                          <span>Location</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove practice closure for ${lbl.title}`}
                          onClick={() => removePracticeFault(pf.corridor_id)}
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: 12, color: "#78350f", marginTop: 6 }}>
                      Issue: {faultMeta?.label ?? pf.category} · Runs real CSR reroute on your Map without affecting other users.
                    </div>
                  </div>
                );
              })}

              {/* Real server-tracked reports */}
              {liveFaults.map((f) => {
                const threshold = f.quorum_threshold || 5;
                const isBlocked = f.status === "EDGE_BLOCK";
                const faultMeta = FAULT_LABELS[f.category];
                const lbl = labelResolver.getLabel(f.corridor_id, engineerView);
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
                        alignItems: "flex-start",
                        gap: 8,
                        fontWeight: 700,
                        fontSize: 14,
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <span>{lbl.title}</span>
                        <span
                          className="mono"
                          style={{
                            marginLeft: 8,
                            fontSize: 11.5,
                            fontWeight: 500,
                            color: "var(--text-secondary)",
                          }}
                          title={f.corridor_id}
                        >
                          {shortCorridorId(f.corridor_id)}
                        </span>
                        {lbl.subtitle && (
                          <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-secondary)", marginTop: 1 }}>
                            {lbl.subtitle}
                          </div>
                        )}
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
                          {f.status} · {f.corridor_id}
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

        {/* Secondary: Collapsed-by-default Judge Anti-Spam Demo (auto-open in Dev Mode) */}
        <details className="card" open={engineerView} style={{ padding: 14 }}>
          <summary
            style={{
              cursor: "pointer",
              fontSize: 15,
              fontWeight: 700,
              color: "var(--text-primary)",
              listStylePosition: "inside",
            }}
          >
            Try Anti-Spam Guard Demo (For Judges)
          </summary>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              Pick a famous Bengaluru road or flyover below to prove 1 spammer can&apos;t close a road, or preview a safe 5/5 detour in your tab only.
            </p>

            {cityId === "bengaluru" && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Quick demo corridors">
                {BLR_DEMO_PRESETS.filter((p) =>
                  allCorridors.some((c) => c.corridor_id === p.corridor_id)
                ).map((preset) => {
                  const active = targetCorridorId === preset.corridor_id;
                  return (
                    <button
                      key={preset.corridor_id}
                      type="button"
                      onClick={() => setSelectedCorridorId(preset.corridor_id)}
                      aria-pressed={active}
                      style={{
                        padding: "5px 10px",
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                        border: active ? "1px solid var(--accent-sage)" : "1px solid var(--border-subtle)",
                        background: active ? "rgba(44, 94, 79, 0.12)" : "var(--bg-surface)",
                        color: active ? "var(--accent-sage-text)" : "var(--text-secondary)",
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            <RoadSearchPicker
              corridors={allCorridors}
              wards={wards}
              baseGeoJson={baseGeoJson}
              selectedId={targetCorridorId}
              onSelect={(id) => setSelectedCorridorId(id)}
              engineerView={engineerView}
              loading={loadingMap || (!baseMap && !simError)}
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
              <span style={{ color: "var(--accent-sage-text)" }}>
                {targetLabel?.combined ?? "Loading road list..."}
              </span>
              {engineerView && targetCorridorObj && (
                <span className="mono" style={{ marginLeft: 8, fontSize: 12, color: "var(--text-muted)" }}>
                  · {targetCorridorObj.corridor_id}
                </span>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                style={{ flex: "1 1 220px" }}
                disabled={busy || !targetCorridorId}
                aria-expanded={showSpamIssuePicker}
                onClick={() => {
                  setConfirmReset(false);
                  setShowSpamIssuePicker((prev) => !prev);
                }}
              >
                Try 6 fake reports (same device)
              </button>

              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: "1 1 220px" }}
                disabled={busy || !targetCorridorId}
                onClick={() => {
                  setShowSpamIssuePicker(false);
                  void handleFiveSessions();
                }}
              >
                SIMULATED: 5 different neighbors confirm
              </button>
            </div>

            {showSpamIssuePicker && (
              <div
                role="group"
                aria-label="Choose problem for 6 fake reports"
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: "var(--bg-muted)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>
                    What problem should the 6 fake reports claim?
                  </div>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "4px 10px", fontSize: 12 }}
                    onClick={() => setShowSpamIssuePicker(false)}
                  >
                    Cancel
                  </button>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: 8,
                  }}
                >
                  {SPAM_ISSUE_OPTIONS.map(({ value, Icon }) => {
                    const meta = FAULT_LABELS[value];
                    return (
                      <button
                        key={value}
                        type="button"
                        className="btn"
                        disabled={busy || !targetCorridorId}
                        onClick={() => void handleSpamTest(value)}
                        style={{
                          justifyContent: "flex-start",
                          alignItems: "flex-start",
                          textAlign: "left",
                          padding: "8px 10px",
                          height: "auto",
                          gap: 8,
                        }}
                      >
                        <Icon size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)" }}>
                            {meta.label}
                          </span>
                          <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--text-secondary)" }}>
                            {meta.hint}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(showWatchCta || practiceFaultsList.length > 0) && (
              <button
                type="button"
                className="btn btn-ink"
                style={{ width: "100%" }}
                onClick={handleWatchOnMap}
              >
                Watch live reroute on Map <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}

            <button
              ref={resetBtnRef}
              type="button"
              className="btn"
              style={{
                width: "100%",
                color: "#991b1b",
                borderColor: "rgba(181, 31, 36, 0.28)",
                background: "transparent",
                fontWeight: 600,
              }}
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
                  Reset all community reports and SIMULATED previews?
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
                      refocusResetRef.current = true;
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
        </details>
      </div>
    </div>
  );
};
