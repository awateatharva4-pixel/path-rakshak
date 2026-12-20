import React from "react";
import { ListOrdered, Shield } from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { GtfsMode, PolicyMode } from "../../types/api";

const POLICY_MODES: { slug: PolicyMode; label: string; hint: string }[] = [
  { slug: "combined", label: "Combined", hint: "Lit + Step-Free + MSA" },
  { slug: "safe_lit", label: "Safe-Lit", hint: "Bright evening roads" },
  { slug: "step_free", label: "Step-Free", hint: "Flat paths & ramps" },
  { slug: "fastest_msa", label: "Fastest + MSA", hint: "Balanced shortest" },
];

const GTFS_MODES: { slug: GtfsMode; label: string }[] = [
  { slug: "full_gtfs", label: "Full GTFS" },
  { slug: "osm_bus_fallback", label: "OSM Bus" },
  { slug: "road_only", label: "Road Only" },
];

const PRESET_CUTS = [0, 10.3, 27.6, 44.8];

export const ControlPanel: React.FC<{ onOpenSteps: () => void }> = ({ onOpenSteps }) => {
  const {
    policyMode,
    setPolicyMode,
    gtfsMode,
    setGtfsMode,
    severityPct,
    setSeverityPct,
    showNaiveOverlay,
    setShowNaiveOverlay,
    policePing,
    setPolicePing,
    simulation,
    baseMap,
    loadingSim,
  } = useApp();

  const kpis = simulation?.kpis;
  const totalWards = baseMap?.wards.length ?? 6;

  return (
    <aside className="console-floating-panel frosted-panel" aria-label="Simulation Controls">
      <div style={{ borderBottom: "1px solid rgba(221, 214, 199, 0.78)", paddingBottom: 10 }}>
        <h1 className="serif-title" style={{ margin: 0, fontSize: 22, fontWeight: 500, lineHeight: 1.15 }}>
          Plan a calm walk
        </h1>
        <p style={{ margin: "3px 0 0", fontSize: 11.5, color: "var(--text-secondary)" }}>
          Well-lit, step-free &amp; crowding-aware recovery.
        </p>
      </div>

      <div>
        <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--text-secondary)", marginBottom: 6 }}>
          Routing Policy
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {POLICY_MODES.map((m) => {
            const active = policyMode === m.slug;
            return (
              <button
                key={m.slug}
                type="button"
                className={active ? "glass-tile-active" : "glass-tile"}
                style={{ padding: "8px 9px", textAlign: "left", cursor: "pointer" }}
                onClick={() => setPolicyMode(m.slug)}
                aria-pressed={active}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: active ? "var(--accent-sage)" : "var(--text-primary)" }}>
                  {m.label}
                </div>
                <div style={{ fontSize: 10, color: "var(--text-secondary)", marginTop: 1 }}>{m.hint}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="glass-well" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
            <span>Disruption Severity</span>
            <span className="mono">{severityPct.toFixed(1)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={50}
            step={0.1}
            value={severityPct}
            onChange={(e) => setSeverityPct(Number(e.target.value))}
            aria-label="Disruption severity percentage"
            style={{ width: "100%", accentColor: "#2c5e4f" }}
          />
          <div style={{ display: "flex", gap: 5, marginTop: 5 }}>
            {PRESET_CUTS.map((cut) => (
              <button
                key={cut}
                type="button"
                onClick={() => setSeverityPct(cut)}
                className={Math.abs(severityPct - cut) < 0.2 ? "glass-tile-active" : "glass-tile"}
                style={{ flex: 1, padding: "4px 4px", fontSize: 10.5, fontWeight: 600, cursor: "pointer" }}
              >
                {cut}%
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10.5, color: "var(--text-secondary)", marginTop: 4 }}>
            Corridors Cut: {simulation?.scenario.corridors_cut ?? 0} / {simulation?.scenario.corridors_total ?? 29}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 4 }}>
            Transit Feed Mode
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
            {GTFS_MODES.map((g) => (
              <button
                key={g.slug}
                type="button"
                className={gtfsMode === g.slug ? "glass-tile-active" : "glass-tile"}
                style={{ padding: "5px 4px", fontSize: 10.5, fontWeight: 600, cursor: "pointer" }}
                onClick={() => setGtfsMode(g.slug)}
                aria-pressed={gtfsMode === g.slug}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <div className="glass-tile" style={{ padding: 9 }}>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>Essential Access</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {kpis ? `${kpis.essential_access_pct}%` : "--"}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>
            Naive: {kpis?.naive_access_pct != null ? `${kpis.naive_access_pct}%` : "--"}
          </div>
        </div>
        <div className="glass-tile" style={{ padding: 9 }}>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>Isolated Wards</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {kpis ? `${kpis.isolated_wards} / ${totalWards}` : "--"}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>
            Peak: {kpis ? `${kpis.max_edge_load_ratio.toFixed(2)}×` : "--"}
          </div>
        </div>
        <div className="glass-tile" style={{ padding: 9 }}>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>ER Time</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {kpis ? `${kpis.effective_er_min.toFixed(1)}m` : "--"}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>
            Naive: {kpis?.naive_er_min != null ? `${kpis.naive_er_min.toFixed(1)}m` : "--"}
          </div>
        </div>
        <div className="glass-tile" style={{ padding: 9 }}>
          <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>Lit / Step-Free</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {kpis ? `${kpis.safe_lit_share_pct}% / ${kpis.step_free_share_pct}%` : "--"}
          </div>
          <div className="mono" style={{ fontSize: 10, color: "var(--text-secondary)" }}>
            {loadingSim ? "Solving..." : `${simulation?.solve_latency_ms ?? 0} ms`}
          </div>
        </div>
      </div>

      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        <span>Show Naive GPS Route Overlay</span>
        <input
          type="checkbox"
          checked={showNaiveOverlay}
          onChange={(e) => setShowNaiveOverlay(e.target.checked)}
          style={{ accentColor: "#9a2c20" }}
        />
      </label>

      <div className="glass-well" style={{ padding: "8px 10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
            <Shield size={14} color="#2c5e4f" /> Police Ping #A9F2
          </span>
          <button
            type="button"
            className={`btn ${policePing ? "btn-primary" : ""}`}
            style={{ padding: "3px 10px", fontSize: 11, borderRadius: 999 }}
            onClick={() => setPolicePing(!policePing)}
          >
            {policePing ? "ON" : "OFF"}
          </button>
        </div>
        <div style={{ fontSize: 10.5, color: "var(--text-secondary)", marginTop: 3 }}>
          {policePing ? "SIMULATED Active (#A9F2 · 0B PII)" : "Inactive — local routing only"}
        </div>
      </div>

      <button
        type="button"
        className="btn btn-ink"
        onClick={onOpenSteps}
        style={{ width: "100%", borderRadius: 12, padding: "10px 14px", marginTop: "auto" }}
      >
        <ListOrdered size={14} /> View Step-by-Step Route Itinerary
      </button>
    </aside>
  );
};
