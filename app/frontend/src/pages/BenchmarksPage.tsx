import React from "react";
import { useApp } from "../state/AppContext";

export const BenchmarksPage: React.FC = () => {
  const { health, simulation, loadingMap, refreshAll } = useApp();

  const rows = simulation?.benchmark_rows ?? [];
  const kpis = simulation?.kpis;

  return (
    <div style={{ padding: 20, maxWidth: 1020, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Live Backend Health</h2>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            RAM: <strong>{health ? `${health.rss_mb} MB` : "—"}</strong> / {health?.memory_limit_mb ?? "—"} MB ·{" "}
            Nodes: <strong>{health?.nodes_count ?? "—"}</strong> ·{" "}
            Edges: <strong>{health?.edges_count ?? "—"}</strong> ·{" "}
            Solve Latency: <strong>{simulation ? `${simulation.solve_latency_ms} ms` : "—"}</strong> ·{" "}
            50k CSR Bench: <strong>{health?.benchmark_50k_ms != null ? `${health.benchmark_50k_ms.toFixed(1)} ms` : "—"}</strong>
          </div>
        </div>
        <button type="button" className="btn btn-primary" disabled={loadingMap} onClick={() => void refreshAll()}>
          {loadingMap ? "Pinging..." : "Ping Server Now"}
        </button>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>
          Active Policy Sweep ({simulation?.city_id ?? "loading..."})
        </h2>

        {rows.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            {simulation
              ? "No precomputed sweep rows returned for this scenario yet."
              : "Connecting to backend to load benchmark rows..."}
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border-subtle)" }}>
                  <th style={{ padding: 8 }}>Cut Tier</th>
                  <th style={{ padding: 8 }}>Access</th>
                  <th style={{ padding: 8 }}>Isolated</th>
                  <th style={{ padding: 8 }}>ER Time</th>
                  <th style={{ padding: 8 }}>Peak Load (MSA)</th>
                  <th style={{ padding: 8 }}>Safe-Lit %</th>
                  <th style={{ padding: 8 }}>Step-Free %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.sweep_key}-${r.mode}-${r.gtfs_mode}-${r.repair_id}`} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: 8 }} className="mono">{r.severity_pct.toFixed(1)}% ({r.mode})</td>
                    <td style={{ padding: 8 }}><strong>{r.essential_access_pct.toFixed(1)}%</strong></td>
                    <td style={{ padding: 8 }}>{r.isolated_wards}</td>
                    <td style={{ padding: 8 }} className="mono">{r.effective_er_min.toFixed(2)}m</td>
                    <td style={{ padding: 8 }} className="mono">{r.max_edge_load_ratio.toFixed(2)}×</td>
                    <td style={{ padding: 8 }} className="mono">{r.safe_lit_share_pct.toFixed(1)}%</td>
                    <td style={{ padding: 8 }} className="mono">{r.step_free_share_pct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {kpis && (
          <div style={{ marginTop: 12, fontSize: 12, color: "var(--text-secondary)" }}>
            Current Naive Baseline ({simulation?.scenario.severity_pct.toFixed(1)}% cut):{" "}
            Access <strong>{kpis.naive_access_pct != null ? `${kpis.naive_access_pct.toFixed(1)}%` : "—"}</strong> ·{" "}
            Travel <strong>{kpis.naive_travel_min != null ? `${kpis.naive_travel_min.toFixed(2)}m` : "—"}</strong> ·{" "}
            ER <strong>{kpis.naive_er_min != null ? `${kpis.naive_er_min.toFixed(2)}m` : "—"}</strong> ·{" "}
            Lit <strong>{kpis.naive_lit_share_pct != null ? `${kpis.naive_lit_share_pct.toFixed(1)}%` : "—"}</strong> ·{" "}
            Step-Free <strong>{kpis.naive_step_free_share_pct != null ? `${kpis.naive_step_free_share_pct.toFixed(1)}%` : "—"}</strong> ·{" "}
            Load <strong>{kpis.naive_load_ratio != null ? `${kpis.naive_load_ratio.toFixed(2)}×` : "—"}</strong>
          </div>
        )}
      </div>

      <div className="card">
        <span className="badge-verified">Round 1 → Round 2 v5 Upgrades</span>
        <ul style={{ margin: "10px 0 0", paddingLeft: 18, fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.65 }}>
          <li>
            <strong>Dark-Corridor Safety Penalty:</strong> Calibrated <code>4.0×bt</code> night-time multiplier on unlit stretches so Safe-Lit &amp; Combined policies reliably prefer verified lit paths.
          </li>
          <li>
            <strong>Bounded Congestion (BPR):</strong> <code>MAX_BPR_RATIO=2.5</code> cap prevents runaway MSA oscillations under extreme 44.8% corridor cuts.
          </li>
          <li>
            <strong>Pilot Graph Accounting:</strong> <strong>49</strong> total corridors (including feeder/transit links) vs <strong>29</strong> primary arterial corridors reported in Round 1.
          </li>
          <li>
            <strong>Memory Footprint:</strong> ~55 MB FastAPI live service (pure stdlib + Pydantic + Uvicorn) vs &lt;25 MB standalone CSR solver runtime.
          </li>
        </ul>
      </div>
    </div>
  );
};
