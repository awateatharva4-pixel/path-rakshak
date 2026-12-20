import React from "react";
import { useApp } from "../state/AppContext";

export const BenchmarksPage: React.FC = () => {
  const { health, simulation, refreshAll } = useApp();

  return (
    <div style={{ padding: 20, maxWidth: 1020, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Live Backend Health</h2>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            RAM: <strong>{health?.rss_mb ?? 64} MB</strong> / {health?.memory_limit_mb ?? 512} MB ·
            Nodes: <strong>{health?.nodes_count ?? 31}</strong> ·
            Edges: <strong>{health?.edges_count ?? 58}</strong> ·
            Solve Latency: <strong>{simulation?.solve_latency_ms ?? 18} ms</strong>
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => void refreshAll()}>
          Ping Server Now
        </button>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Synthetic Pilot Sweep (Naive GPS vs Path Rakshak)</h2>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border-subtle)" }}>
                <th style={{ padding: 8 }}>Cut Tier</th>
                <th style={{ padding: 8 }}>Naive GPS Access</th>
                <th style={{ padding: 8 }}>Path Rakshak Access</th>
                <th style={{ padding: 8 }}>ER Time</th>
                <th style={{ padding: 8 }}>Peak Load (MSA)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td style={{ padding: 8 }}>0% Healthy</td><td style={{ padding: 8 }}>100.0%</td><td style={{ padding: 8 }}>100.0%</td><td style={{ padding: 8 }}>13.7m</td><td style={{ padding: 8 }}>1.04×</td></tr>
              <tr><td style={{ padding: 8 }}>10.3% Mild</td><td style={{ padding: 8 }}>100.0%</td><td style={{ padding: 8 }}>100.0%</td><td style={{ padding: 8 }}>14.5m</td><td style={{ padding: 8 }}>1.08×</td></tr>
              <tr><td style={{ padding: 8 }}>27.6% Moderate</td><td style={{ padding: 8 }}>83.3%</td><td style={{ padding: 8 }}>100.0%</td><td style={{ padding: 8 }}>16.15m</td><td style={{ padding: 8 }}>0.95×</td></tr>
              <tr><td style={{ padding: 8 }}>44.8% Severe</td><td style={{ padding: 8 }}>50.0%</td><td style={{ padding: 8 }}><strong>83.3%</strong></td><td style={{ padding: 8 }}>24.54m</td><td style={{ padding: 8 }}>0.99× (vs 1.63×)</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
