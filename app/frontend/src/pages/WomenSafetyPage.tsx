import React, { useMemo, useState } from "react";
import { ChevronDown, Shield } from "lucide-react";
import { useApp } from "../state/AppContext";
import { cleanPoiName, sourcePlainInfo } from "../utils/plainLabels";

interface PayloadDetailsProps {
  defaultOpen: boolean;
  payload: Record<string, unknown>;
}

const TechnicalPayloadDetails: React.FC<PayloadDetailsProps> = ({
  defaultOpen,
  payload,
}) => {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      style={{ marginTop: 12 }}
    >
      <summary
        className="pr-disclosure-summary"
        style={{
          cursor: "pointer",
          fontSize: 13,
          fontWeight: 700,
          color: "var(--text-primary)",
          minHeight: 36,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span>Technical payload (for engineers)</span>
        <ChevronDown size={14} aria-hidden="true" className="pr-disclosure-chevron" />
      </summary>
      <pre
        className="mono"
        style={{
          background: "var(--bg-muted)",
          color: "var(--text-primary)",
          border: "1px solid var(--border-subtle)",
          padding: 14,
          borderRadius: 12,
          fontSize: 12,
          overflowX: "auto",
          margin: "8px 0 0",
        }}
      >
        {JSON.stringify(payload, null, 2)}
      </pre>
    </details>
  );
};

export const WomenSafetyPage: React.FC = () => {
  const {
    policePing,
    setPolicePing,
    ephemeralNonce,
    rotateNonce,
    simulation,
    baseMap,
    loadingSim,
    simError,
    runSimulation,
    engineerView,
  } = useApp();

  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const routeAwareDark = useMemo(
    () => policeOverlay?.dark_corridors_in_city ?? [],
    [policeOverlay?.dark_corridors_in_city]
  );
  const activeDarkCorridor =
    routeAwareDark.find((c) => c.on_active_route) ?? routeAwareDark[0] ?? null;
  const patrolAlertActive =
    policePing &&
    (routeAwareDark.length > 0 || Boolean(policeOverlay?.corridor_segment));
  const { unlitCorridors, totalUnlitCount } = useMemo(() => {
    if (routeAwareDark.length > 0) {
      return { unlitCorridors: routeAwareDark.slice(0, 8), totalUnlitCount: routeAwareDark.length };
    }
    const list = baseMap?.corridors ?? [];
    const sample: typeof routeAwareDark = [];
    let count = 0;
    for (let i = 0; i < list.length; i += 1) {
      const c = list[i];
      if (!c.lit) {
        count += 1;
        if (sample.length < 8) {
          sample.push({
            corridor_id: c.corridor_id,
            display_name: c.display_name,
            lit_source: c.lit_source,
            on_active_route: false,
          });
        }
      }
    }
    return { unlitCorridors: sample, totalUnlitCount: count };
  }, [routeAwareDark, baseMap?.corridors]);
  const usingRouteAwareList = routeAwareDark.length > 0;
  const payload = {
    active: patrolAlertActive,
    label: "SIMULATED",
    patrol_unit: policeOverlay?.patrol_unit ?? "SIMULATED_PATROL_A9F2",
    corridor_segment: patrolAlertActive
      ? (policeOverlay?.corridor_segment ?? activeDarkCorridor?.corridor_id ?? null)
      : null,
    dark_corridors_count: routeAwareDark.length,
    commuter_identity: null,
    persistent_id: null,
    pii_stored_bytes: 0,
  };

  return (
    <div
      style={{
        padding: 20,
        maxWidth: 1020,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <header>
        <h1 className="page-title">Night Safety &amp; Zero Tracking</h1>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          Bright, step-free paths after dark without ever creating an account or leaving a trail.
        </p>
      </header>

      <div
        className="card"
        style={{
          background: "var(--accent-sage-soft)",
          borderColor: "#137a5544",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            color: "var(--accent-sage)",
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 1.5,
          }}
        >
          <Shield size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Privacy Guarantee</div>
            <div style={{ fontSize: 13 }}>
              ✓ Street name only when shared · ✗ No name · ✗ No phone · ✗ No sign-in · ✗ No history · Nothing saved
            </div>
          </div>
        </div>
        <span className="badge-simulated">Simulated Patrol</span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
          gap: 16,
        }}
      >
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 className="serif-title" style={{ margin: 0, fontSize: 22 }}>
            Night Safety Controls
          </h2>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 600 }}>
              {engineerView
                ? "Share anonymous alert with simulated patrol (#A9F2)"
                : "Share anonymous dark-street alert (SIMULATED)"}
            </span>
            <button
              type="button"
              data-tour="safety-alert-toggle"
              className={`btn ${policePing ? "btn-primary" : ""}`}
              style={{ borderRadius: 999, minWidth: 76 }}
              aria-pressed={policePing}
              onClick={() => setPolicePing(!policePing)}
            >
              {policePing ? "ON" : "OFF"}
            </button>
          </div>

          {engineerView && (
            <div
              style={{
                background: "var(--bg-muted)",
                padding: 12,
                borderRadius: 12,
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
                Your temporary code (never shared)
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                Local Ephemeral Session Nonce (kept strictly in browser memory · 0 B PII)
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  marginTop: 8,
                  flexWrap: "wrap",
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontWeight: 600,
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    overflowWrap: "anywhere",
                  }}
                >
                  {ephemeralNonce}
                </span>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "6px 14px", fontSize: 13, borderRadius: 999 }}
                  onClick={rotateNonce}
                >
                  New Code
                </button>
              </div>
            </div>
          )}

          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                Unlit Streets Avoided at Night
              </span>
              {!simError && simulation && !loadingSim && totalUnlitCount > 8 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Showing 8 of {totalUnlitCount}
                </span>
              )}
            </div>
            {simError ? (
              <div
                className="error-alert"
                role="alert"
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}
              >
                <span>Couldn&apos;t check street lighting right now.</span>
                <button type="button" className="btn" onClick={() => void runSimulation()}>
                  Retry
                </button>
              </div>
            ) : !simulation || loadingSim ? (
              <div
                role="status"
                aria-live="polite"
                style={{
                  fontSize: 13,
                  color: "var(--text-secondary)",
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--bg-muted)",
                }}
              >
                Checking streetlights along your route…
              </div>
            ) : unlitCorridors.length === 0 ? (
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-secondary)",
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--bg-muted)",
                }}
              >
                All main streets on this map have streetlights. No unlit lanes to avoid right now.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {unlitCorridors.map((c) => {
                  const info = sourcePlainInfo(c.lit_source);
                  return (
                    <div
                      key={c.corridor_id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                        fontSize: 13,
                        padding: "8px 10px",
                        borderRadius: 10,
                        background: "var(--bg-muted)",
                      }}
                    >
                      <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>
                        {cleanPoiName(c.display_name)}
                        {usingRouteAwareList && (
                          <span
                            className={c.on_active_route ? "badge-verified" : "badge-proxy"}
                            style={{ marginLeft: 8 }}
                          >
                            {c.on_active_route ? "On route" : "Nearby dark street"}
                          </span>
                        )}
                      </span>
                      <span className={info.cls} title={info.detail}>
                        {engineerView ? `${info.plain} (${info.raw})` : info.plain}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <span className="badge-simulated">
            {engineerView ? "Simulated Patrol #A9F2" : "SIMULATED Patrol Alert"}
          </span>
          <h2 className="serif-title" style={{ margin: "8px 0 10px", fontSize: 22 }}>
            What Gets Shared
          </h2>
          {policePing ? (
            <div
              role="status"
              aria-live="polite"
              style={{
                background: "var(--accent-sage-soft)",
                border: "1px solid #137a5533",
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                color: "var(--text-primary)",
                lineHeight: 1.55,
              }}
            >
              <div style={{ fontWeight: 700, color: "var(--accent-sage)", marginBottom: 4 }}>
                {patrolAlertActive
                  ? "Anonymous alert is ON"
                  : "Waiting — no dark streets on your route"}
              </div>
              {patrolAlertActive && (
                <div>
                  Street shared:{" "}
                  <strong>
                    {cleanPoiName(
                      policeOverlay?.display_name ??
                        activeDarkCorridor?.display_name ??
                        (engineerView ? policeOverlay?.corridor_segment : null)
                    ) || "Dark street nearby"}
                  </strong>
                </div>
              )}
              <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                Your name, phone number, and temporary code are never sent.
              </div>
            </div>
          ) : (
            <p role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
              Alert is OFF — all night routing stays on your device with nothing sent.
            </p>
          )}

          <TechnicalPayloadDetails
            key={engineerView ? "payload-eng" : "payload-human"}
            defaultOpen={engineerView}
            payload={payload}
          />
        </div>
      </div>
    </div>
  );
};
