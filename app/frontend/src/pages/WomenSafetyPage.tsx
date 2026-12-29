import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { useApp } from "../state/AppContext";
import { sourcePlainInfo } from "../utils/plainLabels";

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
        style={{
          cursor: "pointer",
          fontSize: 13,
          fontWeight: 700,
          color: "var(--text-primary)",
          minHeight: 36,
          display: "flex",
          alignItems: "center",
        }}
      >
        Technical payload (for engineers)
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
    healthResolved,
    forceMock,
    runSimulation,
    engineerView,
  } = useApp();

  useEffect(() => {
    if ((healthResolved || forceMock) && !simulation && !loadingSim && !simError) {
      void runSimulation();
    }
  }, [healthResolved, forceMock, simulation, loadingSim, simError, runSimulation]);

  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const routeAwareDark = policeOverlay?.dark_corridors_in_city ?? [];
  const activeDarkCorridor =
    routeAwareDark.find((c) => c.on_active_route) ?? routeAwareDark[0] ?? null;
  const patrolAlertActive =
    policePing &&
    (routeAwareDark.length > 0 || Boolean(policeOverlay?.corridor_segment));
  const allUnlitCorridors =
    routeAwareDark.length > 0
      ? routeAwareDark
      : (baseMap?.corridors ?? [])
          .filter((c) => !c.lit)
          .map((c) => ({
            corridor_id: c.corridor_id,
            display_name: c.display_name,
            lit_source: c.lit_source,
            on_active_route: false,
          }));
  const unlitCorridors = allUnlitCorridors.slice(0, 8);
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
          borderColor: "#2c5e4f44",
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
              ✓ Street name only when shared · ✗ No name · ✗ No phone · ✗ No sign-in · ✗ No location history · 0 B stored
            </div>
          </div>
        </div>
        <span className="badge-simulated">Simulated</span>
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
              Share anonymous alert with simulated patrol (#A9F2)
            </span>
            <button
              type="button"
              className={`btn ${policePing ? "btn-primary" : ""}`}
              style={{ borderRadius: 999, minWidth: 76 }}
              aria-pressed={policePing}
              onClick={() => setPolicePing(!policePing)}
            >
              {policePing ? "ON" : "OFF"}
            </button>
          </div>

          <div className="card" style={{ background: "var(--bg-muted)", padding: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
              Your temporary code (never shared)
            </div>
            {engineerView && (
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                Local Ephemeral Session Nonce (kept strictly in browser memory · 0 B PII)
              </div>
            )}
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
                {engineerView ? ephemeralNonce : `${ephemeralNonce.slice(0, 10)}…`}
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
              {allUnlitCorridors.length > 8 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Showing 8 of {allUnlitCorridors.length}
                </span>
              )}
            </div>
            {unlitCorridors.length === 0 ? (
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
                        gap: 8,
                        fontSize: 13,
                        padding: "8px 10px",
                        borderRadius: 10,
                        background: "var(--bg-muted)",
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>
                        {c.display_name}
                        {usingRouteAwareList && (
                          <span
                            className={c.on_active_route ? "badge-verified" : "badge-proxy"}
                            style={{ marginLeft: 8 }}
                          >
                            {c.on_active_route ? "On route" : "Off-route watch"}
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
          <span className="badge-simulated">Simulated Patrol #A9F2</span>
          <h2 className="serif-title" style={{ margin: "8px 0 10px", fontSize: 22 }}>
            What Gets Shared
          </h2>
          {policePing ? (
            <div
              style={{
                background: "var(--accent-sage-soft)",
                border: "1px solid #2c5e4f33",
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
                  : "Anonymous alert is ON (standby)"}
              </div>
              <div>
                Street shared:{" "}
                <strong>
                  {policeOverlay?.display_name ??
                    activeDarkCorridor?.display_name ??
                    policeOverlay?.corridor_segment ??
                    "No dark corridor on current route"}
                </strong>
              </div>
              <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>
                Your name, phone number, and temporary code are never sent (0 B stored).
              </div>
            </div>
          ) : (
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
              Alert is OFF — all night routing stays on your device with nothing sent to patrol.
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
