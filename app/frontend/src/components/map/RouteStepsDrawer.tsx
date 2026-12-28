import React, { useEffect, useId, useRef } from "react";
import { CheckCircle2, X, XCircle } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { sourcePlainInfo, uiModePlain } from "../../utils/plainLabels";

interface Props {
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const RouteStepsDrawer: React.FC<Props> = ({ open, onClose }) => {
  const { simulation, engineerView } = useApp();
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
  }, [open, onClose]);

  if (!open) return null;

  const steps = simulation?.itinerary_steps ?? [];
  const totalMin = steps.reduce((acc, s) => acc + s.minutes, 0);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(37, 39, 38, 0.24)",
        zIndex: 40,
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
          zIndex: 41,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div>
            <h2 id={titleId} className="serif-title" style={{ margin: 0, fontSize: 21, fontWeight: 500 }}>
              Turn-by-Turn Steps
            </h2>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              {steps.length} segment{steps.length === 1 ? "" : "s"} · Less crowded route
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
              Choose a destination or Hospital mode to see step-by-step directions.
            </div>
          ) : (
            steps.map((step, idx) => {
              const srcInfo = sourcePlainInfo(step.lit_source);
              return (
                <div
                  key={`${step.corridor_id}-${step.step_idx}-${idx}`}
                  className="glass-tile"
                  style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14, fontWeight: 700 }}>
                    <span>
                      {idx + 1}. {step.display_name}
                    </span>
                    <span className="mono tabular" style={{ whiteSpace: "nowrap", fontSize: 13 }}>
                      {step.minutes.toFixed(1)} min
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
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {step.lit ? (
                        <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                      ) : (
                        <XCircle size={13} color="#b86b35" aria-hidden="true" />
                      )}
                      {step.lit ? "Lit" : "Unlit"}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {step.step_free ? (
                        <CheckCircle2 size={13} color="#2c5e4f" aria-hidden="true" />
                      ) : (
                        <XCircle size={13} color="#b86b35" aria-hidden="true" />
                      )}
                      {step.step_free ? "Step-free" : "Has stairs"}
                    </span>
                    <span className={srcInfo.cls} title={srcInfo.detail}>
                      {srcInfo.plain}
                      {engineerView ? ` (${srcInfo.raw})` : ""}
                    </span>
                    <span className={engineerView ? "mono" : undefined}>
                      {engineerView
                        ? `${step.load_ratio.toFixed(2)}×`
                        : step.load_ratio >= 1.2
                          ? "Busy"
                          : "Smooth"}
                    </span>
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
          <span>Total Trip Time</span>
          <span className="mono tabular">{totalMin.toFixed(1)} min</span>
        </div>
      </div>
    </div>
  );
};
