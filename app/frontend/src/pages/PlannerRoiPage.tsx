import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../state/AppContext";
import {
  cleanPoiName,
  cleanWardZoneName,
  prunedReasonPlain,
  SEVERITY_PRESETS,
} from "../utils/plainLabels";

function formatDeltaMin(
  deltaMin: number | null | undefined,
  reachable: boolean,
  naiveEtaMin: number | null | undefined,
  isSafetyMode: boolean
): string {
  if (reachable && naiveEtaMin == null) return "Saved from cut-off";
  if (!reachable || deltaMin == null) return "—";
  const rounded = Number(deltaMin.toFixed(1));
  if (rounded < 0) return `${Math.abs(rounded).toFixed(1)} min faster`;
  if (rounded > 0) return `${rounded.toFixed(1)} min slower${isSafetyMode ? " (safer)" : ""}`;
  return "Same time";
}

function formatCostTier(tier: string): string {
  const up = tier.toUpperCase();
  if (up === "LOW") return "Low cost";
  if (up === "MEDIUM") return "Medium cost";
  if (up === "HIGH") return "High cost";
  return tier;
}

function formatSigned(val: number, decimals = 1): string {
  const num = Number(val.toFixed(decimals));
  const text = num.toFixed(decimals);
  return num >= 0 ? `+${text}` : text;
}

export const PlannerRoiPage: React.FC = () => {
  const {
    simulation,
    loadingSim,
    simError,
    policyMode,
    runSimulation,
    queryKind,
    setQueryKind,
    setPreviewRepairId,
    setSeverityPct,
    engineerView,
  } = useApp();
  const navigate = useNavigate();
  const [showAllWards, setShowAllWards] = useState<boolean>(false);
  const isSafetyMode = policyMode === "safe_lit" || policyMode === "step_free" || policyMode === "combined";
  const majorFloodCut = SEVERITY_PRESETS[SEVERITY_PRESETS.length - 1]?.cut ?? 44.8;

  const planning = simulation?.overlays.simulated_planning_roi;
  const topRoi = planning?.top3 ?? [];
  const pruned = planning?.pruned_candidates ?? [];
  const triage = simulation?.overlays.simulated_er_pre_alert.er_triage_rows ?? [];
  const corridorsCut = simulation?.scenario.corridors_cut ?? 0;
  const severityPct = simulation?.scenario.severity_pct ?? 0;
  const hasUnreachableWards = triage.some((row) => !row.reachable);
  const roadsAreClosed = corridorsCut > 0 || severityPct > 0 || hasUnreachableWards;
  const isSingleTripFilter = queryKind !== "city_sweep";
  const roiSkippedForFilter =
    roadsAreClosed &&
    isSingleTripFilter &&
    (planning?.total_disrupted_candidates ?? 0) === 0;

  const maxEta = Math.max(
    1,
    ...triage.flatMap((row) => [row.eta_min ?? 0, row.naive_eta_min ?? 0])
  );

  return (
    <div
      style={{
        padding: 20,
        maxWidth: 1060,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <header>
        <h1 className="page-title">Best Fixes First &amp; Hospital Times</h1>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          If crews can fix only one road today, start at #1 to reconnect the most people.
        </p>
      </header>

      <div className="card">
        <span className="badge-simulated">SIMULATED Repair List</span>
        <h2 style={{ margin: "8px 0 12px", fontSize: 19 }}>
          Top-3 Repairs by Impact
        </h2>

        {simError !== null ? (
          <div
            className="error-alert"
            role="alert"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <span>
              {engineerView
                ? `Failed to load repair priorities: ${simError}`
                : "Couldn't load repair priorities right now."}
            </span>
            <button
              type="button"
              className="btn"
              disabled={loadingSim}
              onClick={() => void runSimulation()}
            >
              {loadingSim ? "Retrying…" : "Retry"}
            </button>
          </div>
        ) : !simulation || (loadingSim && topRoi.length === 0) ? (
          <p role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            {!simulation
              ? "Loading repair priority simulation..."
              : "Updating repair priorities for this flood level..."}
          </p>
        ) : topRoi.length === 0 && roiSkippedForFilter ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 10,
              padding: 12,
              borderRadius: 12,
              background: "var(--bg-muted)",
            }}
          >
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              Repair rankings aren&apos;t computed for a single-trip filter on a cold cache. Switch to Whole City to rank single-road fixes for this flood level.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loadingSim}
              onClick={() => {
                setQueryKind("city_sweep");
              }}
            >
              Load Whole City Rankings
            </button>
          </div>
        ) : topRoi.length === 0 && roadsAreClosed ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 10,
              padding: 12,
              borderRadius: 12,
              background: "var(--bg-muted)",
            }}
          >
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              No single repair changed top-3 reach under this filter — try Whole City or a different flood level.
            </p>
            {isSingleTripFilter ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={loadingSim}
                onClick={() => {
                  setQueryKind("city_sweep");
                }}
              >
                Switch to Whole City
              </button>
            ) : severityPct < majorFloodCut - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setSeverityPct(majorFloodCut, true);
                }}
              >
                Try Major Flood (45%)
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  navigate("/console");
                }}
              >
                Open Map Controls
              </button>
            )}
          </div>
        ) : topRoi.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 10,
              padding: 12,
              borderRadius: 12,
              background: "var(--bg-muted)",
            }}
          >
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              All roads are open right now, so no repairs are ranked. Try a flood scenario to see which single repair helps the most neighborhoods.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setQueryKind("city_sweep");
                  setSeverityPct(majorFloodCut, true);
                }}
              >
                Preview Major Flood (45%)
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setSeverityPct(majorFloodCut, true);
                  navigate("/console");
                }}
              >
                Open Map
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))",
              gap: 12,
            }}
          >
            {topRoi.map((r) => (
              <div
                key={r.repair_id}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: "var(--bg-muted)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--accent-sage)",
                      }}
                    >
                      #{r.rank} PRIORITY
                    </span>
                    <span className="badge-proxy">{formatCostTier(r.est_cost_tier)}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginTop: 6 }}>
                    {cleanPoiName(r.display_name)}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: "var(--text-secondary)",
                      marginTop: 8,
                      lineHeight: 1.5,
                    }}
                  >
                    <div>
                      Access gain:{" "}
                      <strong>{formatSigned(r.delta_access_pp, 1)}%</strong>
                      {engineerView ? ` (${r.delta_access_pp}pp)` : ""}
                    </div>
                    <div>
                      Areas reconnected:{" "}
                      <strong>{formatSigned(r.delta_isolated_wards, 0)}</strong>
                    </div>
                    <div>
                      {r.delta_effective_time_min >= 0 ? (
                        <>
                          Saves <strong>{r.delta_effective_time_min.toFixed(1)} min</strong>
                        </>
                      ) : (
                        <>
                          Adds <strong>{Math.abs(r.delta_effective_time_min).toFixed(1)} min</strong>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", fontSize: 13 }}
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
            <summary
              className="pr-disclosure-summary"
              style={{
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 700,
                minHeight: 36,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span>
                {engineerView
                  ? `Skipped Candidates (Algorithmic Pruning Log — ${pruned.length})`
                  : `Roads skipped (${pruned.length})`}
              </span>
              <ChevronDown size={14} aria-hidden="true" className="pr-disclosure-chevron" />
            </summary>
            <ul
              style={{
                fontSize: 13,
                color: "var(--text-secondary)",
                lineHeight: 1.6,
                margin: "6px 0 0",
              }}
            >
              {pruned.map((p) => (
                <li key={p.repair_id}>
                  <strong>{p.display_name}</strong>: {prunedReasonPlain(p.reason)}
                  {engineerView && (
                    <span className="mono" style={{ marginLeft: 6, fontSize: 12 }}>
                      [{p.reason}]
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="card">
        <span className="badge-simulated">SIMULATED Hospital Times</span>
        <h2 style={{ margin: "8px 0 4px", fontSize: 19 }}>
          Hospital Trip Times
        </h2>
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--text-secondary)" }}>
          Safe routes favor well-lit, step-free, uncrowded streets (sometimes a few minutes longer at 0% flood). During floods, Normal GPS can hit closed roads and isolate neighborhoods.
        </p>

        {simError !== null ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            Hospital trip times unavailable until routes finish updating.
          </p>
        ) : !simulation ? (
          <p role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            Loading hospital trip table...
          </p>
        ) : triage.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            Open the Map first to see trip times.
          </p>
        ) : (
          <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8, fontSize: 12.5, color: "var(--text-secondary)" }}>
            <span>
              <strong style={{ color: "var(--text-primary)" }}>
                {triage.filter((r) => r.reachable).length} of {triage.length}
              </strong>{" "}
              neighborhoods reachable{hasUnreachableWards ? " (cut-off areas marked NO)" : " · all open"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 10, height: 6, borderRadius: 99, background: "#137a55", display: "inline-block" }} /> Path Rakshak
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 10, height: 6, borderRadius: 99, background: "#6e7175", display: "inline-block" }} /> Normal GPS
              </span>
            </span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                minWidth: 560,
                borderCollapse: "collapse",
                fontSize: 13,
              }}
            >
              <thead>
                <tr
                  style={{
                    textAlign: "left",
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <th style={{ padding: 8 }}>Neighborhood</th>
                  <th style={{ padding: 8 }}>Hospital</th>
                  {hasUnreachableWards && <th style={{ padding: 8 }}>Reachable</th>}
                  <th style={{ padding: 8 }}>Path Rakshak</th>
                  <th style={{ padding: 8 }}>Normal GPS</th>
                  <th style={{ padding: 8 }}>vs Normal GPS</th>
                </tr>
              </thead>
              <tbody>
                {(showAllWards ? triage : triage.slice(0, 5)).map((row) => {
                  const prPct =
                    row.reachable && row.eta_min != null
                      ? Math.min(100, Math.max(4, Math.round((row.eta_min / maxEta) * 100)))
                      : 0;
                  const naivePct =
                    row.naive_eta_min != null
                      ? Math.min(100, Math.max(4, Math.round((row.naive_eta_min / maxEta) * 100)))
                      : 0;

                  return (
                    <tr
                      key={row.ward_id}
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <td style={{ padding: 8 }}>{cleanWardZoneName(row.ward_name)}</td>
                      <td style={{ padding: 8, fontWeight: 600 }}>
                        {cleanPoiName(row.hospital_name) || "—"}
                      </td>
                      {hasUnreachableWards && (
                        <td
                          style={{
                            padding: 8,
                            fontWeight: row.reachable ? 400 : 700,
                            color: row.reachable ? "var(--accent-sage)" : "#b51f24",
                          }}
                        >
                          {row.reachable ? "Yes" : "NO"}
                        </td>
                      )}
                      <td style={{ padding: 8, minWidth: 110 }}>
                        <div className="mono">
                          {row.reachable && row.eta_min != null
                            ? `${row.eta_min.toFixed(1)} min`
                            : "Unreachable"}
                        </div>
                        <div className="compare-bar-track" style={{ marginTop: 4 }}>
                          <div
                            className="compare-bar-fill"
                            style={{ width: `${prPct}%` }}
                          />
                        </div>
                      </td>
                      <td style={{ padding: 8, minWidth: 110 }}>
                        <div className="mono">
                          {row.naive_eta_min != null
                            ? `${row.naive_eta_min.toFixed(1)} min`
                            : "Unreachable"}
                        </div>
                        <div className="compare-bar-track" style={{ marginTop: 4 }}>
                          <div
                            className="compare-bar-fill is-naive"
                            style={{ width: `${naivePct}%` }}
                          />
                        </div>
                      </td>
                      <td
                        style={{
                          padding: 8,
                          color:
                            row.reachable && row.delta_min != null
                              ? Number(row.delta_min.toFixed(1)) < 0
                                ? "var(--accent-sage)"
                                : Number(row.delta_min.toFixed(1)) > 0
                                  ? "#5f5950"
                                  : undefined
                              : undefined,
                          fontWeight:
                            row.reachable &&
                            row.delta_min != null &&
                            Number(row.delta_min.toFixed(1)) < 0
                              ? 600
                              : 400,
                        }}
                        className="mono"
                      >
                        {formatDeltaMin(row.delta_min, row.reachable, row.naive_eta_min, isSafetyMode)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {triage.length > 5 && (
            <button
              type="button"
              className="btn"
              onClick={() => setShowAllWards((v) => !v)}
              style={{ marginTop: 10, fontSize: 12.5, padding: "6px 14px", borderRadius: 999 }}
            >
              {showAllWards ? "Show fewer neighborhoods" : `Show all ${triage.length} neighborhoods`}
            </button>
          )}
          </>
        )}
      </div>
    </div>
  );
};
