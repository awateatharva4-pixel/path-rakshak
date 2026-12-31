import React, { useEffect, useState } from "react";
import { ChevronDown, WifiOff } from "lucide-react";
import { ApiHttpError, apiClient } from "../api/client";
import { useApp } from "../state/AppContext";
import {
  cityPlainName,
  cleanPoiName,
  formatCrowdingLabel,
  GTFS_LABELS,
  policyModePlainLabel,
  simSourcePlain,
} from "../utils/plainLabels";
import type { BenchmarkRow, GtfsMode } from "../types/api";

const TechnicalNotesDetails: React.FC<{
  defaultOpen: boolean;
  corridorsTotal: number;
  rssMb: number | null;
}> = ({ defaultOpen, corridorsTotal, rssMb }) => {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  return (
    <details
      className="card"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        className="pr-disclosure-summary"
        style={{
          cursor: "pointer",
          fontSize: 14,
          fontWeight: 700,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          minHeight: 36,
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="badge-verified">v5</span>
          <span>Technical &amp; Math Notes</span>
        </span>
        <ChevronDown size={14} aria-hidden="true" className="pr-disclosure-chevron" />
      </summary>
      <ul
        style={{
          margin: "12px 0 0",
          paddingLeft: 18,
          fontSize: 13,
          color: "var(--text-secondary)",
          lineHeight: 1.65,
        }}
      >
        <li>
          <strong>Dark-Street Safety Penalty:</strong> Calibrated{" "}
          <code>4.0×bt</code> night-time multiplier on unlit stretches so Safe at Night
          &amp; Balanced modes prefer well-lit paths.
        </li>
        <li>
          <strong>Congestion Curve (BPR):</strong> The volume-to-capacity input{" "}
          <code>r</code> is capped at <code>MAX_BPR_RATIO=2.5</code> (max road
          travel-time multiplier <strong>6.625×</strong> at α=0.90, β=2.0; transit{" "}
          <strong>3.81×</strong>) to prevent MSA oscillations. The table&apos;s{" "}
          <em>Peak Load / Crowding</em> column reports uncapped raw <code>v/c</code>.
        </li>
        <li>
          <strong>Active Road Graph:</strong>{" "}
          <strong>{corridorsTotal.toLocaleString()}</strong> logical corridors
          (directed edges shown in the card above).
        </li>
        <li>
          <strong>Server Memory:</strong>{" "}
          {rssMb != null ? `${rssMb} MB live RSS` : "Measured on server"}{" "}
          inside a 512 MB free-tier container using pure-stdlib CSR arrays.
        </li>
      </ul>
    </details>
  );
};

function policyPlainLabel(mode: string, engineerView: boolean): string {
  return policyModePlainLabel(mode, engineerView);
}

export const BenchmarksPage: React.FC = () => {
  const {
    cityId,
    apiBaseUrl,
    health,
    baseMap,
    simulation,
    loadingMap,
    loadingSim,
    simError,
    refreshAll,
    runSimulation,
    isOfflineMock,
    forceMock,
    engineerView,
    severityPct,
    setSeverityPct,
  } = useApp();

  const [fetchedBench, setFetchedBench] = useState<{
    key: string;
    rows: BenchmarkRow[];
    isMock: boolean;
  } | null>(null);
  const [benchError, setBenchError] = useState<{
    key: string;
    rawMessage: string;
  } | null>(null);
  const [benchRetryTick, setBenchRetryTick] = useState<number>(0);
  const [loadingBench, setLoadingBench] = useState<boolean>(false);
  const [sweepTier, setSweepTier] = useState<"all" | 0 | 10 | 28 | 45>("all");

  const benchKey = `${apiBaseUrl}::${cityId}::${forceMock ? "mock" : "live"}::${benchRetryTick}`;
  const simRows = simulation?.benchmark_rows ?? [];

  useEffect(() => {
    if (simRows.length > 0) return;
    if (fetchedBench?.key === benchKey) return;

    const controller = new AbortController();
    setLoadingBench(true);
    setBenchError(null);
    void apiClient
      .fetchFullBenchmarks(cityId, apiBaseUrl, forceMock, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setFetchedBench({ key: benchKey, rows: res.rows, isMock: res.isMock });
          setBenchError(null);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setBenchError({
            key: benchKey,
            rawMessage:
              err instanceof ApiHttpError
                ? `HTTP ${err.status}: ${err.detail}`
                : err instanceof Error
                  ? err.message
                  : "Failed to load benchmark sweep rows.",
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingBench(false);
        }
      });

    return () => controller.abort();
  }, [apiBaseUrl, benchKey, cityId, fetchedBench?.key, forceMock, simRows.length]);

  const rows =
    simRows.length > 0
      ? simRows
      : fetchedBench?.key === benchKey
        ? fetchedBench.rows
        : [];
  const activeBenchError =
    benchError?.key === benchKey
      ? engineerView
        ? `Failed to load scenario sweep rows: ${benchError.rawMessage}`
        : "Couldn't load scenario sweep rows right now. Please try again."
      : null;
  const fetchedIsMock = fetchedBench?.key === benchKey && fetchedBench.isMock;
  const kpis = simulation?.kpis;
  const showLocalOfflineBanner = fetchedIsMock && !isOfflineMock && !forceMock;

  const accessPr = kpis?.essential_access_pct ?? 0;
  const accessNaive = kpis?.naive_access_pct ?? null;

  const erPr = kpis?.effective_er_min ?? 0;
  const erNaive = kpis?.naive_er_min ?? null;
  const maxEr = Math.max(1, erPr, erNaive ?? 0);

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
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h1 className="page-title">Proof &amp; Speed Benchmarks</h1>
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
            Live solver timing, memory usage, and honest comparison against normal GPS.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={loadingMap || loadingSim}
          onClick={() => {
            setBenchError(null);
            setBenchRetryTick((t) => t + 1);
            void refreshAll();
            void runSimulation();
          }}
        >
          {loadingMap || loadingSim ? "Refreshing…" : "Refresh Metrics"}
        </button>
      </header>

      {showLocalOfflineBanner && (
        <div
          role="status"
          style={{
            background: "var(--accent-amber-soft)",
            color: "#78350f",
            border: "1px solid #f59e0b66",
            borderRadius: 12,
            padding: "10px 14px",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <WifiOff size={16} aria-hidden="true" />
          <span>
            Showing saved offline snapshot — live server metrics unavailable.
          </span>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 12,
        }}
      >
        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Server Memory
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {health ? `${health.rss_mb} MB` : "—"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
            Limit: {health?.memory_limit_mb ?? "—"} MB
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Road Graph
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {baseMap ? baseMap.corridors_total.toLocaleString() : "—"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
            {baseMap
              ? `${baseMap.edges_count.toLocaleString()} directed · ${baseMap.nodes_count.toLocaleString()} nodes`
              : "Loading graph..."}
          </div>
        </div>

        <div className="card">
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 600 }}>
            Solve Speed
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular">
            {simulation
              ? simulation.source === "preset_cache" && simulation.solve_latency_ms === 0
                ? "<1 ms"
                : `${simulation.solve_latency_ms} ms`
              : "—"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
            {simSourcePlain(simulation?.source)} · incl. API round-trip
          </div>
        </div>
      </div>

      {simError && (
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
            {simulation
              ? "Couldn't refresh routes — showing last successful run."
              : engineerView
                ? `Simulation unavailable: ${simError}`
                : "Routes couldn't load right now."}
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
      )}

      {kpis && (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 19 }}>
              Path Rakshak vs Normal GPS
            </h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "inline-flex", gap: 4 }} role="group" aria-label="Compare flood scenario" data-tour="bench-compare-toggle">
                {([
                  { val: 0, label: "0% Normal" },
                  { val: 44.8, label: "45% Flood" },
                ] as const).map((opt) => {
                  const active =
                    opt.val === 0 ? severityPct < 5 : severityPct >= 40;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={active}
                      disabled={loadingSim}
                      onClick={() => setSeverityPct(opt.val, true)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: `1px solid ${active ? "var(--accent-sage)" : "var(--border-subtle)"}`,
                        background: active ? "var(--accent-sage)" : "var(--bg-surface)",
                        color: active ? "#ffffff" : "var(--text-secondary)",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: loadingSim ? "wait" : "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <span className="badge-verified">
                {simSourcePlain(simulation?.source)}
                {engineerView && simulation?.source ? ` (${simulation.source})` : ""}
              </span>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
              gap: 16,
            }}
          >
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: "var(--bg-muted)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                Essential Access (higher is better)
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                  }}
                >
                  <span>Path Rakshak</span>
                  <strong className="mono">{accessPr.toFixed(1)}%</strong>
                </div>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(0, accessPr))}%`,
                    }}
                  />
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                  }}
                >
                  <span>Normal GPS</span>
                  <strong className="mono">
                    {accessNaive != null ? `${accessNaive.toFixed(1)}%` : "—"}
                  </strong>
                </div>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill is-naive"
                    style={{
                      width: `${
                        accessNaive != null
                          ? Math.min(100, Math.max(0, accessNaive))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: "var(--bg-muted)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                Hospital ER Time (lower is faster)
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                  }}
                >
                  <span>Path Rakshak</span>
                  <strong className="mono">{erPr.toFixed(1)} min</strong>
                </div>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(4, Math.round((erPr / maxEr) * 100)))}%`,
                    }}
                  />
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 4,
                  }}
                >
                  <span>Normal GPS</span>
                  <strong className="mono">
                    {erNaive != null ? `${erNaive.toFixed(1)} min` : "—"}
                  </strong>
                </div>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill is-naive"
                    style={{
                      width: `${
                        erNaive != null
                          ? Math.min(100, Math.max(4, Math.round((erNaive / maxEr) * 100)))
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {engineerView && (
            <div
              className="mono"
              style={{ fontSize: 12, color: "var(--text-secondary)" }}
            >
              Baseline ({simulation?.scenario.severity_pct.toFixed(1)}% cut): Access{" "}
              <strong>
                {kpis.naive_access_pct != null
                  ? `${kpis.naive_access_pct.toFixed(1)}%`
                  : "—"}
              </strong>{" "}
              · Travel{" "}
              <strong>
                {kpis.naive_travel_min != null
                  ? `${kpis.naive_travel_min.toFixed(2)}m`
                  : "—"}
              </strong>{" "}
              · ER{" "}
              <strong>
                {kpis.naive_er_min != null
                  ? `${kpis.naive_er_min.toFixed(2)}m`
                  : "—"}
              </strong>{" "}
              · Lit{" "}
              <strong>
                {kpis.naive_lit_share_pct != null
                  ? `${kpis.naive_lit_share_pct.toFixed(1)}%`
                  : "—"}
              </strong>{" "}
              · Step-Free{" "}
              <strong>
                {kpis.naive_step_free_share_pct != null
                  ? `${kpis.naive_step_free_share_pct.toFixed(1)}%`
                  : "—"}
              </strong>{" "}
              · Load{" "}
              <strong>
                {kpis.naive_load_ratio != null
                  ? `${kpis.naive_load_ratio.toFixed(2)}×`
                  : "—"}
              </strong>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 19 }}>
            Scenario Sweep —{" "}
            {simulation
              ? engineerView
                ? `${cityPlainName(simulation.city_id)} (${simulation.city_id})`
                : cityPlainName(simulation.city_id)
              : baseMap
                ? cityPlainName(baseMap.city_id, baseMap.display_name)
                : "Loading city..."}
          </h2>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }} role="group" aria-label="Filter sweep by flood severity">
              {(["all", 0, 10, 28, 45] as const).map((tier) => {
                const active = sweepTier === tier;
                return (
                  <button
                    key={String(tier)}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSweepTier(tier)}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      border: `1px solid ${active ? "var(--accent-sage)" : "var(--border-subtle)"}`,
                      background: active ? "var(--accent-sage)" : "var(--bg-surface)",
                      color: active ? "#ffffff" : "var(--text-secondary)",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {tier === "all" ? "All" : `${tier}%`}
                  </button>
                );
              })}
            </div>
            <span className="badge-verified">Verified v5 Sweep</span>
          </div>
        </div>

        {activeBenchError && rows.length === 0 ? (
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
            <span>{activeBenchError}</span>
            <button
              type="button"
              className="btn"
              disabled={loadingBench}
              onClick={() => {
                setBenchError(null);
                setBenchRetryTick((t) => t + 1);
              }}
            >
              {loadingBench ? "Retrying…" : "Retry"}
            </button>
          </div>
        ) : rows.length === 0 ? (
          <p role="status" aria-live="polite" style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
            {loadingBench
              ? "Loading scenario sweep rows..."
              : simulation
                ? "No precomputed sweep rows returned for this scenario yet."
                : "Connecting to server to load benchmark rows..."}
          </p>
        ) : (
          <div
            style={{
              overflowX: "auto",
              maxHeight: 520,
              overflowY: "auto",
              scrollbarGutter: "stable",
              paddingBottom: 4,
              WebkitOverflowScrolling: "touch",
            }}
          >
            <table
              style={{
                width: "100%",
                minWidth: 780,
                borderCollapse: "collapse",
                fontSize: 13,
              }}
            >
              <thead>
                <tr
                  style={{
                    textAlign: "left",
                    borderBottom: "1px solid var(--border-subtle)",
                    position: "sticky",
                    top: 0,
                    zIndex: 1,
                    background: "var(--bg-surface)",
                    whiteSpace: "nowrap",
                  }}
                >
                  <th style={{ padding: 8 }}>Flood &amp; Mode</th>
                  <th style={{ padding: 8 }}>Transit Feed</th>
                  <th style={{ padding: 8 }}>Repair</th>
                  <th style={{ padding: 8 }}>Crowding Sim</th>
                  <th style={{ padding: 8 }}>Access</th>
                  <th style={{ padding: 8 }}>Cut Off</th>
                  <th style={{ padding: 8 }}>Hospital Time</th>
                  <th style={{ padding: 8 }}>
                    {engineerView ? "Peak Load (MSA)" : "Crowding"}
                  </th>
                  <th style={{ padding: 8 }}>Lit Streets</th>
                  <th style={{ padding: "8px 16px 8px 8px" }}>Step-Free</th>
                </tr>
              </thead>
              <tbody>
                {(sweepTier === "all"
                  ? rows
                  : rows.filter((r) => Math.abs(r.severity_pct - sweepTier) < 1.5).length > 0
                    ? rows.filter((r) => Math.abs(r.severity_pct - sweepTier) < 1.5)
                    : rows
                ).map((r) => {
                  const gtfsMeta = GTFS_LABELS[r.gtfs_mode as GtfsMode];
                  const gtfsText = engineerView
                    ? r.gtfs_mode
                    : (gtfsMeta?.label ?? r.gtfs_mode);
                  const repairObj =
                    r.repair_id && r.repair_id !== "none"
                      ? baseMap?.repairs.find((rep) => rep.repair_id === r.repair_id)
                      : undefined;
                  const repairText =
                    r.repair_id && r.repair_id !== "none"
                      ? engineerView
                        ? r.repair_id
                        : cleanPoiName(repairObj?.display_name ?? "Fix preview")
                      : "—";
                  return (
                    <tr
                      key={`${r.sweep_key}-${r.mode}-${r.gtfs_mode}-${r.repair_id}-${r.use_crowding ? "c1" : "c0"}`}
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <td style={{ padding: 8, whiteSpace: "nowrap" }} className={engineerView ? "mono" : undefined}>
                        {r.severity_pct.toFixed(1)}% ·{" "}
                        {policyPlainLabel(r.mode, engineerView)}
                      </td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }} className={engineerView ? "mono" : undefined}>
                        {gtfsText}
                      </td>
                      <td style={{ padding: 8 }} className={engineerView ? "mono" : undefined}>
                        {repairText}
                      </td>
                      <td style={{ padding: 8 }}>
                        {r.use_crowding ? "On" : "Off"}
                      </td>
                      <td style={{ padding: 8 }}>
                        <strong>{r.essential_access_pct.toFixed(1)}%</strong>
                      </td>
                      <td style={{ padding: 8 }}>{r.isolated_wards}</td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }} className="mono">
                        {r.effective_er_min.toFixed(1)} min
                      </td>
                      <td
                        style={{
                          padding: 8,
                          whiteSpace: "nowrap",
                          color: r.use_crowding ? undefined : "var(--text-muted)",
                        }}
                        className={r.use_crowding ? "mono" : undefined}
                      >
                        {r.use_crowding
                          ? `${r.max_edge_load_ratio.toFixed(2)}×${engineerView ? "" : ` (${formatCrowdingLabel(r.max_edge_load_ratio)})`}`
                          : "Off"}
                      </td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }} className="mono">
                        {r.safe_lit_share_pct.toFixed(1)}%
                      </td>
                      <td style={{ padding: "8px 16px 8px 8px", whiteSpace: "nowrap" }} className="mono">
                        {r.step_free_share_pct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TechnicalNotesDetails
        defaultOpen={engineerView}
        corridorsTotal={baseMap?.corridors_total ?? 14376}
        rssMb={health?.rss_mb ?? null}
      />
    </div>
  );
};
