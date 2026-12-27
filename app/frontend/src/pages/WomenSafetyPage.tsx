import React from "react";
import { Shield } from "lucide-react";
import { isVerifiedSource } from "../api/client";
import { useApp } from "../state/AppContext";

function sourceChipLabel(source: string): { cls: string; text: string } {
  if (isVerifiedSource(source)) return { cls: "badge-verified", text: `Verified (${source})` };
  if (source === "highway_proxy") return { cls: "badge-proxy", text: "Proxy (highway_proxy)" };
  if (source === "assumed_transit") return { cls: "badge-proxy", text: "Transit (assumed_transit)" };
  return { cls: "badge-proxy", text: source };
}

export const WomenSafetyPage: React.FC = () => {
  const {
    policePing,
    setPolicePing,
    ephemeralNonce,
    rotateNonce,
    simulation,
    baseMap,
  } = useApp();

  const allUnlitCorridors = (baseMap?.corridors ?? []).filter((c) => !c.lit);
  const unlitCorridors = allUnlitCorridors.slice(0, 8);
  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const payload = {
    label: "SIMULATED",
    patrol_unit: policeOverlay?.patrol_unit ?? "SIMULATED_PATROL_A9F2",
    corridor_segment: policeOverlay?.corridor_segment ?? null,
    commuter_identity: null,
    persistent_id: null,
    pii_stored_bytes: 0,
  };

  return (
    <div style={{ padding: 20, maxWidth: 1020, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card" style={{ background: "var(--accent-sage-soft)", borderColor: "#2c5e4f44", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#2c5e4f", fontSize: 13 }}>
          <Shield size={16} /> Zero-PII Privacy Guarantee (0 names · 0 phones · 0 login IDs · 0 location history)
        </div>
        <span className="badge-simulated">SIMULATED</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 className="serif-title" style={{ margin: 0, fontSize: 22 }}>Night Safety Controls</h2>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Opt-In Dark-Corridor Police Ping</span>
            <button
              type="button"
              className={`btn ${policePing ? "btn-primary" : ""}`}
              style={{ borderRadius: 999 }}
              aria-pressed={policePing}
              onClick={() => setPolicePing(!policePing)}
            >
              {policePing ? "ON" : "OFF"}
            </button>
          </div>

          <div className="card" style={{ background: "var(--bg-muted)", padding: 12 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Local Ephemeral Session Token (never sent in Police payload)</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
              <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>{ephemeralNonce}</span>
              <button type="button" className="btn" style={{ padding: "4px 10px", fontSize: 12, borderRadius: 999 }} onClick={rotateNonce}>
                Rotate Token
              </button>
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Unlit Segments Flagged / Avoided</span>
              {allUnlitCorridors.length > 8 && (
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  Showing 8 of {allUnlitCorridors.length}
                </span>
              )}
            </div>
            {unlitCorridors.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>All active sample corridors are lit.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {unlitCorridors.map((c) => {
                  const chip = sourceChipLabel(c.lit_source);
                  return (
                    <div
                      key={c.corridor_id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 12,
                        padding: "6px 10px",
                        borderRadius: 10,
                        background: "var(--bg-muted)",
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{c.display_name}</span>
                      <span className={chip.cls} style={{ fontSize: 10 }}>
                        {chip.text}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <span className="badge-simulated">SIMULATED PATROL #A9F2</span>
          <h2 className="serif-title" style={{ margin: "8px 0 10px", fontSize: 22 }}>Live Police Payload Inspector</h2>
          {policePing ? (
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
              }}
            >
              {JSON.stringify(payload, null, 2)}
            </pre>
          ) : (
            <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              No beacon active — all routing stays on-device / local.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
