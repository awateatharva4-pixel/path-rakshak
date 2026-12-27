import React from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../state/AppContext";

function formatDeltaMin(deltaMin: number | null | undefined, reachable: boolean): string {
  if (!reachable || deltaMin == null) return "—";
  if (deltaMin < 0) return `${Math.abs(deltaMin).toFixed(1)}m faster`;
  if (deltaMin > 0) return `+${deltaMin.toFixed(1)}m`;
  return "0.0m";
}

export const PlannerRoiPage: React.FC = () => {
  const { simulation, loadingSim, setPreviewRepairId } = useApp();
  const navigate = useNavigate();

  const planning = simulation?.overlays.simulated_planning_roi;
  const topRoi = planning?.top3 ?? [];
  const pruned = planning?.pruned_candidates ?? [];
  const triage = simulation?.overlays.simulated_er_pre_alert.er_triage_rows ?? [];

  return (
    <div style={{ padding: 20, maxWidth: 1060, margin: "0 auto", display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="card">
        <span className="badge-simulated">SIMULATED Planning Queue</span>
        <h2 style={{ margin: "8px 0 12px", fontSize: 18 }}>Top-3 Repair Priority ROI</h2>

        {!simulation && loadingSim ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            Loading repair priority simulation...
          </p>
        ) : topRoi.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            No disrupted repair candidates ranked for this severity level. Increase disruption severity on the Recovery Map to evaluate repairs.
          </p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            {topRoi.map((r) => (
              <div key={r.repair_id} className="card" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-sage)" }}>#{r.rank} PRIORITY</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>{r.display_name}</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
                  Access Gain: <strong>+{r.delta_access_pp}pp</strong> · Wards: +{r.delta_isolated_wards} · Time Saved: {Math.abs(r.delta_effective_time_min).toFixed(1)}m
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", marginTop: 10, fontSize: 12 }}
                  onClick={() => {
                    setPreviewRepairId(r.repair_id);
                    navigate(`/console?repair=${encodeURIComponent(r.repair_id)}`);
                  }}
                >
                  Preview Fix on Map
                </button>
              </div>
            ))}
          </div>
        )}

        {pruned.length > 0 && (
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700 }}>
              Skipped Candidates (Algorithmic Pruning Log — {pruned.length})
            </summary>
            <ul style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {pruned.map((p) => (
                <li key={p.repair_id}>
                  <strong>{p.display_name}</strong>: {p.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="card">
        <span className="badge-simulated">SIMULATED ER Pre-Alert</span>
        <h2 style={{ margin: "8px 0 12px", fontSize: 18 }}>Hospital / 108 ER Triage</h2>

        {!simulation && loadingSim ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            Loading ER triage table...
          </p>
        ) : triage.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            No ward triage rows available yet. Run a simulation from the Recovery Map.
          </p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border-subtle)" }}>
                  <th style={{ padding: 8 }}>Ward</th>
                  <th style={{ padding: 8 }}>Hospital</th>
                  <th style={{ padding: 8 }}>Reachable</th>
                  <th style={{ padding: 8 }}>Path Rakshak ETA</th>
                  <th style={{ padding: 8 }}>Naive GPS ETA</th>
                  <th style={{ padding: 8 }}>Delta vs Naive</th>
                </tr>
              </thead>
              <tbody>
                {triage.map((row) => (
                  <tr key={row.ward_id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                    <td style={{ padding: 8 }}>{row.ward_name}</td>
                    <td style={{ padding: 8, fontWeight: 600 }}>{row.hospital_name ?? "—"}</td>
                    <td style={{ padding: 8 }}>{row.reachable ? "Yes" : "No"}</td>
                    <td style={{ padding: 8 }} className="mono">
                      {row.reachable && row.eta_min != null ? `${row.eta_min.toFixed(1)} min` : "Unreachable"}
                    </td>
                    <td style={{ padding: 8 }} className="mono">
                      {row.naive_eta_min != null ? `${row.naive_eta_min.toFixed(1)} min` : "Unreachable"}
                    </td>
                    <td
                      style={{
                        padding: 8,
                        color:
                          row.reachable && row.delta_min != null && row.delta_min < 0
                            ? "var(--accent-sage)"
                            : undefined,
                        fontWeight: row.delta_min != null && row.delta_min < 0 ? 700 : 400,
                      }}
                      className="mono"
                    >
                      {formatDeltaMin(row.delta_min, row.reachable)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
