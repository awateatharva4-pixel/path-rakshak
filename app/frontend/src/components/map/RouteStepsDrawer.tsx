import React, { useEffect } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";
import { isVerifiedSource } from "../../api/client";
import { useApp } from "../../state/AppContext";

interface Props {
  open: boolean;
  onClose: () => void;
}

export const RouteStepsDrawer: React.FC<Props> = ({ open, onClose }) => {
  const { simulation } = useApp();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const steps = simulation?.itinerary_steps ?? [];
  const totalMin = steps.reduce((acc, s) => acc + s.minutes, 0);

  return (
    <aside
      aria-label="Step-by-Step Route Itinerary"
      className="frosted-panel"
      style={{
        position: "fixed",
        top: "var(--header-h, 56px)",
        right: 0,
        bottom: 0,
        width: 350,
        maxWidth: "94vw",
        borderRadius: "20px 0 0 20px",
        zIndex: 40,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h3 className="serif-title" style={{ margin: 0, fontSize: 20 }}>
            Route Itinerary
          </h3>
          <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
            {steps.length} segment{steps.length === 1 ? "" : "s"} · Crowding-aware order
          </div>
        </div>
        <button type="button" className="btn" style={{ padding: 5 }} onClick={onClose} aria-label="Close route drawer">
          <X size={15} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.length === 0 ? (
          <div className="glass-tile" style={{ padding: 14, fontSize: 12, color: "var(--text-secondary)" }}>
            Run a route simulation to view turn-by-turn segments.
          </div>
        ) : (
          steps.map((step, idx) => {
            const litOk = isVerifiedSource(step.lit_source);
            return (
              <div
                key={`${step.corridor_id}-${step.step_idx}-${idx}`}
                className="glass-tile"
                style={{ padding: 11, display: "flex", flexDirection: "column", gap: 5 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, fontWeight: 700 }}>
                  <span>{step.display_name}</span>
                  <span className="mono" style={{ whiteSpace: "nowrap" }}>
                    {step.minutes.toFixed(1)} min
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-secondary)",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{step.mode}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    {step.lit ? <CheckCircle2 size={12} color="#2c5e4f" /> : <XCircle size={12} color="#b86b35" />} Lit
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    {step.step_free ? <CheckCircle2 size={12} color="#2c5e4f" /> : <XCircle size={12} color="#b86b35" />} Step-Free
                  </span>
                  <span className={litOk ? "badge-verified" : "badge-proxy"} style={{ fontSize: 10 }}>
                    {step.lit_source}
                  </span>
                  <span className="mono">{step.load_ratio.toFixed(2)}×</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div
        style={{
          borderTop: "1px solid var(--border-subtle)",
          paddingTop: 10,
          display: "flex",
          justifyContent: "space-between",
          fontWeight: 700,
          fontSize: 14,
        }}
      >
        <span>Total Recovered Time</span>
        <span className="mono">{totalMin.toFixed(1)} min</span>
      </div>
    </aside>
  );
};
