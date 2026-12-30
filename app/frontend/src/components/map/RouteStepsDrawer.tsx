import React, { useEffect, useId, useMemo, useRef } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { ItineraryStep } from "../../types/api";
import {
  cleanPoiName,
  cleanWardZoneName,
  formatBusLinkLabel,
  POLICY_LABELS,
  sourcePlainInfo,
  uiModePlain,
} from "../../utils/plainLabels";

interface Props {
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function mergeAdjacentSteps(steps: ItineraryStep[]): ItineraryStep[] {
  const merged: ItineraryStep[] = [];
  for (const s of steps) {
    const cleanName = formatBusLinkLabel(cleanPoiName(s.display_name));
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.display_name === cleanName &&
      prev.mode === s.mode &&
      prev.lit === s.lit &&
      prev.step_free === s.step_free
    ) {
      prev.minutes += s.minutes;
      if (s.load_ratio > prev.load_ratio) prev.load_ratio = s.load_ratio;
    } else {
      merged.push({ ...s, display_name: cleanName });
    }
  }
  return merged;
}

export const RouteStepsDrawer: React.FC<Props> = ({ open, onClose }) => {
  const {
    simulation,
    simError,
    engineerView,
    queryKind,
    policyMode,
    originWard,
    destinationId,
    baseMap,
    setSelectedEdge,
  } = useApp();
  const titleId = useId();
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
      return;
    }

    setSelectedEdge(null);

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !drawerRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !drawerRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, setSelectedEdge]);

  const rawSteps = simulation?.itinerary_steps;
  const steps = useMemo(() => mergeAdjacentSteps(rawSteps ?? []), [rawSteps]);

  if (!open) return null;

  const routeFeatures = (
    simulation?.routes_geojson as
      | { features?: Array<{ properties?: { travel_min?: number | null } }> }
      | undefined
  )?.features;
  const routeFeatureProps = Array.isArray(routeFeatures) ? routeFeatures[0]?.properties : undefined;
  const stepSumMin = steps.reduce((acc, s) => acc + s.minutes, 0);
  const totalMin =
    routeFeatureProps?.travel_min != null && Number.isFinite(routeFeatureProps.travel_min)
      ? Number(routeFeatureProps.travel_min)
      : stepSumMin;

  const originName = cleanWardZoneName(
    baseMap?.wards.find((w) => w.ward_id === originWard)?.ward_name ?? originWard
  );
  const erName = cleanPoiName(simulation?.overlays.simulated_er_pre_alert.hospital_name);
  const destName =
    queryKind === "nearest_er"
      ? erName || "Nearest Hospital"
      : queryKind === "custom_od" && destinationId
        ? cleanPoiName(
            baseMap?.pois.find((p) => p.poi_id === destinationId)?.poi_name ??
              cleanWardZoneName(baseMap?.wards.find((w) => w.ward_id === destinationId)?.ward_name) ??
              destinationId
          )
        : erName || "City Route";

  const isSameWard =
    queryKind === "custom_od" && destinationId !== null && destinationId === originWard;
  const emptyStepsMessage = simError
    ? "Couldn't load route steps. Close this drawer and tap Retry to try again."
    : !simulation
      ? "Calculating route steps…"
      : isSameWard
        ? "You are already in the destination neighborhood — 0 travel steps needed."
        : queryKind === "custom_od" || queryKind === "nearest_er"
          ? "No open path found under the current flood and safety settings. Try Balanced mode, lower flood severity, or preview a repair."
          : "Choose a destination or Hospital mode to see step-by-step directions.";

  const hasProxyLit = steps.some((s) => s.lit_source === "highway_proxy");
  const hasProxySteps = steps.some((s) => s.step_source === "highway_proxy");

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(37, 39, 38, 0.28)",
        zIndex: 50,
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="frosted-panel"
        style={{
          position: "fixed",
          top: "var(--header-h, 56px)",
          right: 0,
          bottom: 0,
          width: 364,
          maxWidth: "94vw",
          borderRadius: "20px 0 0 20px",
          zIndex: 51,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <h2 id={titleId} className="serif-title" style={{ margin: 0, fontSize: 21, fontWeight: 600 }}>
              Turn-by-Turn Steps
            </h2>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, overflowWrap: "anywhere" }}>
              {originName} → {destName}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 1 }}>
              {steps.length} {steps.length === 1 ? "step" : "steps"} · {POLICY_LABELS[policyMode].label}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close turn-by-turn steps"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
          {steps.length === 0 ? (
            <div className="glass-tile" style={{ padding: 14, fontSize: 13, color: "var(--text-secondary)" }}>
              {emptyStepsMessage}
            </div>
          ) : (
            steps.map((step, idx) => {
              const srcInfo = sourcePlainInfo(step.lit_source);
              const stepSrcInfo = step.step_source ? sourcePlainInfo(step.step_source) : null;
              const minLabel = step.minutes < 0.1 ? "<0.1 min" : `${step.minutes.toFixed(1)} min`;
              return (
                <div
                  key={`${step.corridor_id}-${step.step_idx}-${idx}`}
                  className="glass-tile"
                  style={{ padding: 11, display: "flex", flexDirection: "column", gap: 5 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, fontWeight: 700 }}>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      {idx + 1}. {step.display_name}
                    </span>
                    <span className="tabular" style={{ whiteSpace: "nowrap", fontSize: 13, flexShrink: 0 }}>
                      {minLabel}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-secondary)",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>
                      {uiModePlain(step.mode)}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      {step.lit ? (
                        <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                      ) : (
                        <XCircle size={13} color="var(--accent-terracotta-text, #8f4e1f)" aria-hidden="true" />
                      )}
                      {step.lit ? "Lit" : "Unlit"}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      {step.step_free ? (
                        <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                      ) : (
                        <XCircle size={13} color="var(--accent-terracotta-text, #8f4e1f)" aria-hidden="true" />
                      )}
                      {step.step_free ? "Step-free" : "Stairs"}
                    </span>
                    <span className={engineerView ? "mono" : undefined}>
                      {engineerView
                        ? `${step.load_ratio.toFixed(2)}×`
                        : step.load_ratio >= 1.2
                          ? "Busy"
                          : "Smooth"}
                    </span>
                    {engineerView && (
                      <>
                        <span className={srcInfo.cls} title={srcInfo.detail}>
                          Lit: {srcInfo.raw}
                        </span>
                        {stepSrcInfo && (
                          <span className={stepSrcInfo.cls} title={stepSrcInfo.detail}>
                            Steps: {stepSrcInfo.raw}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {!engineerView && steps.length > 0 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "4px 2px" }}>
              Streetlights: {hasProxyLit ? "mixed city & estimated data" : "city & map data"} · Step-free:{" "}
              {hasProxySteps ? "mostly estimated from road type" : "map tags"}
            </div>
          )}
        </div>

        <div
          style={{
            borderTop: "1px solid var(--border-subtle)",
            paddingTop: 10,
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
            display: "flex",
            justifyContent: "space-between",
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          <span>Total Trip Time</span>
          <span className="tabular">
            {steps.length === 0 ? "—" : `${totalMin.toFixed(1)} min`}
          </span>
        </div>
      </div>
    </div>
  );
};
