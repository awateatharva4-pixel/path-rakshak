import React, { useEffect, useMemo, useRef, useState } from "react";
import { Ban, Construction, Moon, TrafficCone, Waves, X, type LucideIcon } from "lucide-react";
import { ApiHttpError, apiClient } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { FaultCategory } from "../../types/api";
import { detectPiiNote } from "../../utils/piiGuard";
import { cleanPoiName, FAULT_LABELS, quorumPlainLabel } from "../../utils/plainLabels";

const FAULT_BUTTONS: Array<{
  value: FaultCategory;
  Icon: LucideIcon;
}> = [
  { value: "broken_bridge", Icon: Construction },
  { value: "waterlogging", Icon: Waves },
  { value: "dark_street", Icon: Moon },
  { value: "blocked_stairs", Icon: Ban },
  { value: "lane_cut", Icon: TrafficCone },
];

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const InjectFaultModalDialog: React.FC = () => {
  const {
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
    addPracticeFault,
    requestFocusCorridor,
    engineerView,
  } = useApp();

  const initialCorridorId =
    faultModalCorridorId ||
    baseMap?.dynamic_gate_corridor_id ||
    baseMap?.corridors[0]?.corridor_id ||
    "";

  const [corridorId, setCorridorId] = useState<string>(initialCorridorId);
  const [corridorSearch, setCorridorSearch] = useState<string>("");
  const [faultType, setFaultType] = useState<FaultCategory>(faultModalDefaultType);
  const [burst5, setBurst5] = useState<boolean>(false);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [statusTone, setStatusTone] = useState<"ok" | "mock" | "error">("ok");

  const dialogCardRef = useRef<HTMLDivElement | null>(null);

  const effectiveCorridorId =
    corridorId ||
    faultModalCorridorId ||
    baseMap?.dynamic_gate_corridor_id ||
    baseMap?.corridors[0]?.corridor_id ||
    "";

  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const cardEl = dialogCardRef.current;
    if (cardEl) {
      const firstFocusable = cardEl.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? cardEl).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeFaultModal();
        return;
      }
      if (e.key === "Tab" && dialogCardRef.current) {
        const focusables = Array.from(
          dialogCardRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !dialogCardRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogCardRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, [closeFaultModal]);

  const corridorIndex = useMemo(
    () =>
      (baseMap?.corridors ?? []).map((c) => ({
        c,
        nameLower: c.display_name.toLowerCase(),
        idLower: c.corridor_id.toLowerCase(),
      })),
    [baseMap?.corridors]
  );

  const filteredCorridors = useMemo(() => {
    const all = baseMap?.corridors ?? [];
    const q = corridorSearch.trim().toLowerCase();
    const matches = q
      ? corridorIndex.filter((e) => e.nameLower.includes(q) || e.idLower.includes(q)).map((e) => e.c)
      : all;
    const limited = matches.slice(0, 100);
    if (
      effectiveCorridorId &&
      !limited.some((c) => c.corridor_id === effectiveCorridorId)
    ) {
      const exact = all.find((c) => c.corridor_id === effectiveCorridorId);
      if (exact) return [exact, ...limited];
    }
    return limited;
  }, [baseMap?.corridors, corridorIndex, corridorSearch, effectiveCorridorId]);

  const trackedFault = useMemo(
    () => baseMap?.active_faults.find((f) => f.corridor_id === effectiveCorridorId),
    [baseMap?.active_faults, effectiveCorridorId]
  );

  const piiCheck = detectPiiNote(note);
  const piiError = piiCheck.hasPii ? piiCheck.reason : null;
  const quorumCount = trackedFault?.unique_ephemeral_sessions ?? 0;
  const quorumThreshold = trackedFault?.quorum_threshold ?? 5;
  const isBlocked = trackedFault?.status === "EDGE_BLOCK" || quorumCount >= quorumThreshold;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveCorridorId) return;
    const currentPii = detectPiiNote(note);
    if (currentPii.hasPii) {
      setStatusTone("error");
      setStatusMsg(currentPii.reason ?? "Please remove personal contact details.");
      return;
    }

    setSubmitting(true);
    setStatusMsg("");

    try {
      if (burst5 && !forceMock) {
        // Production locks PR_ALLOW_DEMO_BURST=0 (anti-spam). Use isolated tab-only Practice Preview
        // with real stateless CSR reroute instead of sending session_burst=5 -> HTTP 400.
        const matched = baseMap?.corridors.find((c) => c.corridor_id === effectiveCorridorId);
        const added = addPracticeFault({
          corridor_id: effectiveCorridorId,
          display_name: cleanPoiName(matched?.display_name ?? effectiveCorridorId),
          category: faultType,
          created_at: Date.now(),
        });
        if (!added.ok) {
          setStatusTone("error");
          setStatusMsg(added.reason ?? "Practice Preview limit reached (max 5 roads).");
          return;
        }
        setNote("");
        setStatusTone("mock");
        setStatusMsg(
          `SIMULATED Practice Preview (5/5) added for "${cleanPoiName(matched?.display_name ?? effectiveCorridorId)}" — tab only. Red detour applied on Map.`
        );
        requestFocusCorridor(effectiveCorridorId);
        await runSimulation();
        return;
      }

      const res = await apiClient.reportFault(
        {
          city_id: cityId,
          corridor_id: effectiveCorridorId,
          category: faultType,
          ephemeral_nonce: ephemeralNonce,
          session_burst: burst5 ? 5 : 1,
          note: note.trim().slice(0, 80) || null,
        },
        apiBaseUrl,
        forceMock
      );

      const plainStatus = quorumPlainLabel(res.data.status);
      if (res.isMock) {
        setStatusTone("mock");
        setStatusMsg(
          engineerView
            ? `Offline Mock (${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold}): ${res.data.status}`
            : `Saved offline in Practice Mode (${res.data.unique_ephemeral_sessions} of ${res.data.quorum_threshold} neighbors): ${plainStatus}.`
        );
        if (forceMock) {
          await refreshMetadata();
          await runSimulation();
        }
      } else {
        setNote("");
        setStatusTone("ok");
        setStatusMsg(
          engineerView
            ? `Submitted (${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold}): ${res.data.status} · 0B PII`
            : `Report sent (${res.data.unique_ephemeral_sessions} of ${res.data.quorum_threshold} neighbors): ${plainStatus}. Nothing personal saved.`
        );
        await refreshMetadata();
        await runSimulation();
      }
    } catch (err) {
      setStatusTone("error");
      if (engineerView && err instanceof ApiHttpError) {
        setStatusMsg(`Could not send (HTTP ${err.status}): ${err.detail}`);
      } else {
        setStatusMsg("Couldn't send your report right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inject-fault-title"
      aria-describedby="inject-fault-desc"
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
        zIndex: 60,
        padding: 16,
      }}
    >
      <div
        ref={dialogCardRef}
        tabIndex={-1}
        className="card"
        style={{
          width: "100%",
          maxWidth: 480,
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 12,
          }}
        >
          <div>
            <span className="badge-simulated">Practice Mode · {quorumThreshold}-Person Check</span>
            <h2
              id="inject-fault-title"
              className="serif-title"
              style={{ margin: "6px 0 2px", fontSize: 22 }}
            >
              Report a Road Problem
            </h2>
            <p
              id="inject-fault-desc"
              style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}
            >
              Help neighbors stay safe. {quorumThreshold} different people must confirm before a road closes.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={closeFaultModal}
            aria-label="Close report dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Find Road
            <input
              type="search"
              className="pr-input"
              value={corridorSearch}
              onChange={(e) => setCorridorSearch(e.target.value)}
              placeholder="Type a street or bridge name..."
              style={{ marginTop: 4 }}
            />
          </label>

          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Road ({filteredCorridors.length} shown of {(baseMap?.corridors.length ?? 0).toLocaleString()})
            <select
              className="pr-input"
              value={effectiveCorridorId}
              onChange={(e) => setCorridorId(e.target.value)}
              style={{ marginTop: 4 }}
            >
              {filteredCorridors.map((c) => (
                <option key={c.corridor_id} value={c.corridor_id}>
                  {engineerView
                    ? `${cleanPoiName(c.display_name)} (${c.corridor_id})`
                    : cleanPoiName(c.display_name)}
                </option>
              ))}
              {!filteredCorridors.some(
                (c) => c.corridor_id === effectiveCorridorId
              ) &&
                effectiveCorridorId && (
                  <option value={effectiveCorridorId}>
                    {engineerView ? effectiveCorridorId : "Selected road"}
                  </option>
                )}
            </select>
          </label>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-muted)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                className="quorum-dots"
                aria-label={`${quorumCount} of ${quorumThreshold} neighbor confirmations`}
              >
                {Array.from({ length: quorumThreshold }).map((_, idx) => {
                  const filled = idx < quorumCount;
                  const cls = filled
                    ? isBlocked
                      ? "quorum-dot is-blocked"
                      : "quorum-dot is-filled"
                    : "quorum-dot";
                  return <span key={idx} className={cls} />;
                })}
              </div>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {trackedFault
                  ? `${quorumPlainLabel(trackedFault.status)} (${quorumCount} of ${quorumThreshold})`
                  : `0 of ${quorumThreshold} neighbors confirmed yet`}
              </span>
            </div>
            {engineerView && trackedFault && (
              <span className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {trackedFault.status}
              </span>
            )}
          </div>

          <div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              What happened here?
            </div>
            <div
              role="group"
              aria-label="Issue type"
              data-tour="hazard-types"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                gap: 8,
              }}
            >
              {FAULT_BUTTONS.map(({ value, Icon }) => {
                const info = FAULT_LABELS[value];
                const active = faultType === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFaultType(value)}
                    className={active ? "glass-tile-active" : "glass-tile"}
                    style={{
                      minHeight: 44,
                      padding: "8px 10px",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      cursor: "pointer",
                      fontSize: 13,
                      fontWeight: 600,
                      textAlign: "left",
                      fontFamily: "inherit",
                    }}
                  >
                    <Icon size={17} aria-hidden={true} />
                    <span>{info.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label style={{ fontSize: 13, fontWeight: 600 }}>
            <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Short note (optional — no emails or phone numbers)</span>
              <span style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 500 }}>
                {note.length}/80
              </span>
            </span>
            <input
              type="text"
              className="pr-input"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Knee-deep water near underpass"
              style={{
                marginTop: 4,
                borderColor: piiError ? "var(--accent-danger)" : undefined,
              }}
            />
          </label>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--bg-muted)",
              border: "1px dashed var(--border-strong)",
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: "var(--text-secondary)",
                marginBottom: 6,
              }}
            >
              Quick demo option
            </div>
            <label
              style={{
                fontSize: 13,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: 8,
                minHeight: 36,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={burst5}
                onChange={(e) => setBurst5(e.target.checked)}
              />
              <span>
                SIMULATED practice test: pretend {quorumThreshold} people reported (this tab only)
                {engineerView ? " (preview_blocked_corridor_ids)" : ""}
              </span>
            </label>
          </div>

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
                  ? {
                      background: "var(--accent-sage-soft)",
                      color: "var(--accent-sage-text)",
                      borderRadius: 10,
                      padding: "8px 12px",
                      fontSize: 13,
                    }
                  : statusTone === "mock"
                    ? {
                        background: "var(--accent-amber-soft)",
                        color: "#78350f",
                        borderRadius: 10,
                        padding: "8px 12px",
                        fontSize: 13,
                      }
                    : undefined
              }
            >
              {statusMsg}
            </div>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
              marginTop: 4,
            }}
          >
            <button type="button" className="btn" onClick={closeFaultModal}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={submitting || !effectiveCorridorId || Boolean(piiError)}
            >
              {submitting ? "Sending..." : "Send Report"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const InjectFaultModal: React.FC = () => {
  const { faultModalOpen, faultModalCorridorId, faultModalDefaultType } =
    useApp();

  if (!faultModalOpen) return null;

  return (
    <InjectFaultModalDialog
      key={`${faultModalCorridorId}:${faultModalDefaultType}`}
    />
  );
};
