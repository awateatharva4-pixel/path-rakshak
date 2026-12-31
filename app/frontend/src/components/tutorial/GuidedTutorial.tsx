import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../../state/AppContext";

const STORAGE_KEY = "pr_tutorial_done_v2";
export const REPLAY_TUTORIAL_EVENT = "pr-replay-tutorial";

export function dispatchReplayTutorial(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REPLAY_TUTORIAL_EVENT));
}

interface SpotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

type StepId =
  | "travel_mode"
  | "open_map"
  | "mobile_sheet"
  | "my_trip"
  | "ai_open"
  | "ai_tts"
  | "ai_composer"
  | "flood_45"
  | "track_trip"
  | "tracker_go"
  | "open_steps"
  | "first_step"
  | "report_open"
  | "hazard_pick"
  | "nav_repairs"
  | "nav_safety"
  | "safety_toggle"
  | "dev_mode"
  | "nav_proof"
  | "proof_toggle"
  | "finish";

interface TourStep {
  id: StepId;
  label: string;
  hint: string;
  skipLabel?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "travel_mode",
    label: "Travel Mode",
    hint: "Tap Walk, Motorbike, Scooty, or Car.",
    skipLabel: "Next",
  },
  {
    id: "open_map",
    label: "Open Map",
    hint: "Tap to open your safe Bengaluru map (starts at 0% Normal).",
  },
  {
    id: "mobile_sheet",
    label: "Trip Panel",
    hint: "Tap Plan a trip to open route controls.",
  },
  {
    id: "my_trip",
    label: "My Trip",
    hint: "Pick your start & destination here — or ask AI next.",
    skipLabel: "Next",
  },
  {
    id: "ai_open",
    label: "AI Assistant",
    hint: "Tap Ask AI to route by typing or voice.",
  },
  {
    id: "ai_tts",
    label: "AI Voice Reply",
    hint: "Optional: tap the speaker to hear AI replies out loud.",
    skipLabel: "Skip voice",
  },
  {
    id: "ai_composer",
    label: "Speak or Type",
    hint: "Tap the mic & speak, type a trip, or tap a quick chip.",
    skipLabel: "Skip step",
  },
  {
    id: "flood_45",
    label: "Flood Test",
    hint: "Tap Major Flood 45% to watch roads close & reroute.",
  },
  {
    id: "track_trip",
    label: "Track Trip",
    hint: "Tap Track Trip to follow your icon along the route.",
    skipLabel: "Skip step",
  },
  {
    id: "tracker_go",
    label: "Live Preview",
    hint: "Tap Go to watch your route animate live!",
    skipLabel: "Next",
  },
  {
    id: "open_steps",
    label: "Route Steps",
    hint: "Tap to see every street on your route.",
  },
  {
    id: "first_step",
    label: "Check Street",
    hint: "Tap the first street to zoom in & check safety.",
    skipLabel: "Skip step",
  },
  {
    id: "report_open",
    label: "Report Hazard",
    hint: "Spot water or a dark road? Tap + Report Road.",
  },
  {
    id: "hazard_pick",
    label: "Pick Hazard",
    hint: "Tap any hazard type. 5 neighbors confirm a closure (0B PII).",
    skipLabel: "Close",
  },
  {
    id: "nav_repairs",
    label: "Top Repairs",
    hint: "Tap Repairs to see the #1 road to fix first at 45% flood.",
  },
  {
    id: "nav_safety",
    label: "Night Safety",
    hint: "Tap Safety to see zero-tracking night safety controls.",
  },
  {
    id: "safety_toggle",
    label: "Safety Alert",
    hint: "Flip the toggle to preview anonymous dark-street alerts (SIMULATED).",
    skipLabel: "Next",
  },
  {
    id: "dev_mode",
    label: "Dev Mode (Judges)",
    hint: "Flip Dev Mode ON to reveal 4 KPIs, ms latency, Whole City & temp code.",
    skipLabel: "Skip",
  },
  {
    id: "nav_proof",
    label: "Proof & Speed",
    hint: "Tap Proof for live memory, solve speed & Verified v5 Sweep.",
  },
  {
    id: "proof_toggle",
    label: "Compare Flood",
    hint: "Flip 0% Normal | 45% Flood to compare Path Rakshak vs Normal GPS.",
    skipLabel: "Finish",
  },
  {
    id: "finish",
    label: "Done",
    hint: "You're all set! Explore Reports, SOS / Nearest Hospital, or Offline Mode anytime.",
  },
];

function isElementVisible(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
    return false;
  }
  return true;
}

function queryVisible(selector: string): HTMLElement | null {
  const els = document.querySelectorAll(selector);
  for (let i = 0; i < els.length; i += 1) {
    const el = els[i];
    if (isElementVisible(el)) return el;
  }
  return null;
}

function unionRects(rects: DOMRect[]): SpotRect {
  let top = Infinity;
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    top = Math.min(top, r.top);
    left = Math.min(left, r.left);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  return { top, left, width: right - left, height: bottom - top };
}

function markDone(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

function hasCompletedTutorial(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

const HandPointer: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <svg
    width="38"
    height="38"
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    className="tour-hand-pointer"
    style={style}
  >
    <path
      d="M14 5.5a2.3 2.3 0 0 1 4.6 0v9.4l1.1-.4a2.2 2.2 0 0 1 2.8 1.3l.3.7 1-.2a2.2 2.2 0 0 1 2.5 1.5l.3.9.9-.1a2.1 2.1 0 0 1 2.3 2l.2 3.8c0 4.5-3.2 8.1-7.8 8.1H17c-2.6 0-4.9-1.2-6.5-3.3l-4.2-5.6a2.2 2.2 0 0 1 3.3-2.9l2.4 2.4V5.5a2.3 2.3 0 0 1 2-2.2z"
      fill="#ffffff"
      stroke="#137a55"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path
      d="M16.3 2.2v1.1M11.6 3.8l.9.9M21 3.8l-.9.9"
      stroke="#34d399"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

export const GuidedTutorial: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    severityPct,
    trackerOpen,
    stepsDrawerOpen,
    selectedEdge,
    faultModalOpen,
    closeFaultModal,
    policePing,
    engineerView,
    setStepsDrawerOpen,
    setTrackerOpen,
  } = useApp();

  const [active, setActive] = useState<boolean>(false);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [spot, setSpot] = useState<SpotRect | null>(null);
  const [safetyStart, setSafetyStart] = useState<boolean>(policePing);
  const [devStart, setDevStart] = useState<boolean>(engineerView);
  const [aiTurnsBaseline, setAiTurnsBaseline] = useState<number>(0);
  const autoClosedAiRef = useRef(false);

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];

  const closeTour = useCallback((persist = true) => {
    setActive(false);
    setSpot(null);
    if (persist) markDone();
  }, []);

  const startTour = useCallback(() => {
    autoClosedAiRef.current = false;
    setStepIdx(0);
    setSpot(null);
    setActive(true);
    if (location.pathname !== "/") {
      navigate("/");
    }
  }, [location.pathname, navigate]);

  // Auto-start once on first visit to "/"
  useEffect(() => {
    if (location.pathname === "/" && !hasCompletedTutorial()) {
      const t = window.setTimeout(() => {
        setStepIdx(0);
        setActive(true);
      }, 650);
      return () => window.clearTimeout(t);
    }
    return undefined;
    // Run only once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for manual Replay Guide triggers
  useEffect(() => {
    const onReplay = () => startTour();
    window.addEventListener(REPLAY_TUTORIAL_EVENT, onReplay);
    return () => window.removeEventListener(REPLAY_TUTORIAL_EVENT, onReplay);
  }, [startTour]);

  // Close on Escape
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeTour(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, closeTour]);

  const advanceTo = useCallback(
    (nextId: StepId) => {
      const idx = TOUR_STEPS.findIndex((s) => s.id === nextId);
      if (idx < 0) return;
      if (nextId === "safety_toggle") setSafetyStart(policePing);
      if (nextId === "dev_mode") setDevStart(engineerView);
      if (nextId === "ai_composer") {
        const panel = queryVisible('[data-tour="ai-panel"]');
        setAiTurnsBaseline(Number(panel?.getAttribute("data-turns") ?? 0));
      }
      setSpot(null);
      setStepIdx(idx);
    },
    [engineerView, policePing]
  );

  const closeAssistantIfOpen = useCallback(() => {
    const closeBtn = document.querySelector<HTMLElement>(
      '#route-assistant-panel [aria-label="Close Route Assistant"]'
    );
    if (closeBtn) closeBtn.click();
  }, []);

  const expandMobileSheetIfCollapsed = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      const toggle = queryVisible('[data-tour="mobile-sheet-toggle"]');
      if (toggle && toggle.getAttribute("aria-expanded") !== "true") {
        toggle.click();
      }
    }
  }, []);

  // Side-effect helper when entering certain steps
  useEffect(() => {
    if (!active) return;
    if (step.id === "flood_45" && !autoClosedAiRef.current) {
      autoClosedAiRef.current = true;
      closeAssistantIfOpen();
      expandMobileSheetIfCollapsed();
    }
    if (step.id === "flood_45") {
      setStepsDrawerOpen(false);
      setTrackerOpen(false);
    }
    if (step.id === "open_steps") {
      expandMobileSheetIfCollapsed();
    }
    if (step.id === "nav_repairs" && faultModalOpen) {
      closeFaultModal();
    }
    if (step.id === "nav_repairs") {
      setStepsDrawerOpen(false);
      setTrackerOpen(false);
    }
  }, [
    active,
    closeAssistantIfOpen,
    closeFaultModal,
    expandMobileSheetIfCollapsed,
    faultModalOpen,
    setStepsDrawerOpen,
    setTrackerOpen,
    step.id,
  ]);

  // Automatic real-state advancement rules
  useEffect(() => {
    if (!active) return;

    if (step.id === "open_map" && location.pathname === "/console") {
      const isPhone = window.innerWidth <= 900;
      const toggle = queryVisible('[data-tour="mobile-sheet-toggle"]');
      const collapsed = toggle?.getAttribute("aria-expanded") !== "true";
      advanceTo(isPhone && collapsed ? "mobile_sheet" : "my_trip");
      return;
    }

    if (step.id === "mobile_sheet") {
      const isPhone = window.innerWidth <= 900;
      const toggle = queryVisible('[data-tour="mobile-sheet-toggle"]');
      if (!isPhone || toggle?.getAttribute("aria-expanded") === "true") {
        advanceTo("my_trip");
      }
      return;
    }

    if (step.id === "ai_open") {
      if (queryVisible('[data-tour="ai-panel"]')) {
        advanceTo("ai_tts");
      }
      return;
    }

    if (step.id === "flood_45" && severityPct >= 40) {
      advanceTo("track_trip");
      return;
    }

    if (step.id === "track_trip" && trackerOpen) {
      advanceTo("tracker_go");
      return;
    }

    if (step.id === "open_steps" && stepsDrawerOpen) {
      advanceTo("first_step");
      return;
    }

    if (step.id === "first_step" && selectedEdge) {
      advanceTo("report_open");
      return;
    }

    if (step.id === "report_open" && faultModalOpen) {
      advanceTo("hazard_pick");
      return;
    }

    if (step.id === "nav_repairs" && location.pathname === "/planner") {
      advanceTo("nav_safety");
      return;
    }

    if (step.id === "nav_safety" && location.pathname === "/safety") {
      advanceTo("safety_toggle");
      return;
    }

    if (step.id === "safety_toggle" && policePing !== safetyStart) {
      advanceTo("dev_mode");
      return;
    }

    if (step.id === "dev_mode" && (engineerView !== devStart || engineerView)) {
      advanceTo("nav_proof");
      return;
    }

    if (step.id === "nav_proof" && location.pathname === "/benchmarks") {
      advanceTo("proof_toggle");
    }
  }, [
    active,
    advanceTo,
    devStart,
    engineerView,
    faultModalOpen,
    location.pathname,
    policePing,
    safetyStart,
    selectedEdge,
    severityPct,
    step.id,
    stepsDrawerOpen,
    trackerOpen,
  ]);

  // Listen for direct user clicks on buttons that toggle local/internal state
  useEffect(() => {
    if (!active) return;

    const onCaptureClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      if (step.id === "travel_mode" && target.closest('[data-tour="travel-modes"] button')) {
        window.setTimeout(() => advanceTo("open_map"), 200);
      } else if (step.id === "my_trip" && target.closest('[data-tour="where-my-trip"]')) {
        window.setTimeout(() => advanceTo("ai_open"), 180);
      } else if (step.id === "ai_tts" && target.closest('[data-tour="ai-tts-toggle"]')) {
        window.setTimeout(() => advanceTo("ai_composer"), 180);
      } else if (step.id === "tracker_go" && target.closest('[data-tour="tracker-play-btn"]')) {
        window.setTimeout(() => advanceTo("open_steps"), 650);
      } else if (step.id === "hazard_pick" && target.closest('[data-tour="hazard-types"] button')) {
        window.setTimeout(() => {
          closeFaultModal();
          advanceTo("nav_repairs");
        }, 420);
      } else if (step.id === "proof_toggle" && target.closest('[data-tour="bench-compare-toggle"] button')) {
        window.setTimeout(() => {
          markDone();
          advanceTo("finish");
        }, 900);
      }
    };

    document.addEventListener("click", onCaptureClick, true);
    return () => document.removeEventListener("click", onCaptureClick, true);
  }, [active, advanceTo, closeFaultModal, step.id]);

  // Poll DOM cleanly to track target rect + async AI panel/turn detection
  useEffect(() => {
    if (!active || step.id === "finish") {
      setSpot(null);
      return;
    }

    let rafId: number | null = null;
    const measure = () => {
      let target: HTMLElement | null = null;
      let rectOverride: SpotRect | null = null;

      switch (step.id) {
        case "travel_mode":
          target = queryVisible('[data-tour="travel-modes"]');
          break;
        case "open_map":
          target = queryVisible('[data-tour="open-map-cta"]');
          break;
        case "mobile_sheet":
          target = queryVisible('[data-tour="mobile-sheet-toggle"]');
          break;
        case "my_trip":
          target = queryVisible('[data-tour="where-my-trip"]');
          break;
        case "ai_open":
          if (queryVisible('[data-tour="ai-panel"]')) {
            advanceTo("ai_tts");
            return;
          }
          target = queryVisible('[data-tour="ai-trigger"]');
          break;
        case "ai_tts":
          target = queryVisible('[data-tour="ai-tts-toggle"]');
          break;
        case "ai_composer": {
          const panel = queryVisible('[data-tour="ai-panel"]');
          const currentTurns = Number(panel?.getAttribute("data-turns") ?? 0);
          if (currentTurns > aiTurnsBaseline) {
            window.setTimeout(() => advanceTo("flood_45"), 700);
            return;
          }
          const chips = queryVisible('[data-tour="ai-chips"]');
          const form = queryVisible('[data-tour="ai-composer"]');
          if (chips && form) {
            rectOverride = unionRects([chips.getBoundingClientRect(), form.getBoundingClientRect()]);
          } else {
            target = form ?? chips;
          }
          break;
        }
        case "flood_45":
          target = queryVisible('[data-tour="flood-45"]');
          break;
        case "track_trip":
          target = queryVisible('[data-tour="track-trip-btn"]');
          break;
        case "tracker_go":
          target = queryVisible('[data-tour="tracker-play-btn"]');
          break;
        case "open_steps":
          target = queryVisible('[data-tour="open-steps"]');
          break;
        case "first_step":
          target = queryVisible('[data-tour="first-route-step"]');
          break;
        case "report_open":
          target = queryVisible('[data-tour="report-road-btn"]');
          break;
        case "hazard_pick":
          target = queryVisible('[data-tour="hazard-types"]');
          break;
        case "nav_repairs":
          target = queryVisible('[data-tour="nav-repairs"]');
          break;
        case "nav_safety":
          target = queryVisible('[data-tour="nav-safety"]');
          break;
        case "safety_toggle":
          target = queryVisible('[data-tour="safety-alert-toggle"]');
          break;
        case "dev_mode":
          target =
            queryVisible('[data-tour="dev-mode-toggle"]') ??
            queryVisible('[data-tour="mobile-more-btn"]');
          break;
        case "nav_proof":
          target =
            queryVisible('[data-tour="nav-benchmarks"]') ??
            queryVisible('[data-tour="mobile-more-btn"]');
          break;
        case "proof_toggle":
          target = queryVisible('[data-tour="bench-compare-toggle"]');
          break;
        default:
          target = null;
      }

      if (rectOverride) {
        setSpot(rectOverride);
      } else if (target) {
        const r = target.getBoundingClientRect();
        setSpot({ top: r.top, left: r.left, width: r.width, height: r.height });
      } else {
        setSpot(null);
      }
    };

    measure();
    const timer = window.setInterval(measure, 180);
    const onResize = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active, advanceTo, aiTurnsBaseline, step.id]);

  const handleSkipStep = () => {
    const nextIdx = Math.min(TOUR_STEPS.length - 1, stepIdx + 1);
    const nextStep = TOUR_STEPS[nextIdx];
    if (step.id === "hazard_pick") closeFaultModal();
    if (step.id === "ai_composer" || step.id === "ai_tts") closeAssistantIfOpen();
    if (nextStep) advanceTo(nextStep.id);
  };

  const padded = useMemo<SpotRect | null>(() => {
    if (!spot) return null;
    const pad = 6;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 720;
    const left = Math.max(0, spot.left - pad);
    const top = Math.max(0, spot.top - pad);
    const right = Math.min(vw, spot.left + spot.width + pad);
    const bottom = Math.min(vh, spot.top + spot.height + pad);
    return { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }, [spot]);

  const cardStyle = useMemo<React.CSSProperties>(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 720;
    const cardW = Math.min(316, vw - 24);
    if (!padded) {
      return {
        position: "fixed",
        left: "50%",
        bottom: 24,
        transform: "translateX(-50%)",
        width: cardW,
        zIndex: 9003,
      };
    }
    const spaceBelow = vh - (padded.top + padded.height);
    const placeBelow = spaceBelow >= 145 || padded.top < 150;
    const top = placeBelow
      ? Math.min(vh - 148, padded.top + padded.height + 16)
      : Math.max(12, padded.top - 138);
    const idealLeft = padded.left + padded.width / 2 - cardW / 2;
    const left = Math.min(vw - cardW - 12, Math.max(12, idealLeft));
    return {
      position: "fixed",
      top,
      left,
      width: cardW,
      zIndex: 9003,
    };
  }, [padded]);

  const handStyle = useMemo<React.CSSProperties>(() => {
    if (!padded) return { display: "none" };
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 720;
    const x = Math.min(vw - 42, Math.max(8, padded.left + padded.width / 2 - 14));
    const y =
      padded.top + padded.height + 42 < vh
        ? padded.top + padded.height - 6
        : Math.max(4, padded.top - 30);
    return {
      position: "fixed",
      left: x,
      top: y,
      zIndex: 9002,
      pointerEvents: "none",
    };
  }, [padded]);

  if (!active) return null;

  const progressPct = Math.round(((stepIdx + 1) / TOUR_STEPS.length) * 100);

  return (
    <>
      <style>{`
        @keyframes tourHandTap {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-7px) scale(0.95); }
        }
        @keyframes tourRingPulse {
          0%, 100% { box-shadow: 0 0 0 3px #10b981, 0 0 0 7px rgba(16, 185, 129, 0.28); }
          50% { box-shadow: 0 0 0 3px #34d399, 0 0 0 11px rgba(16, 185, 129, 0.14); }
        }
        .tour-hand-pointer {
          animation: tourHandTap 0.95s ease-in-out infinite;
          filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.45));
        }
        .tour-spot-ring {
          animation: tourRingPulse 1.3s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .tour-hand-pointer, .tour-spot-ring {
            animation: none !important;
          }
        }
      `}</style>

      {step.id === "finish" ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tutorial complete"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 20, 0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 9000,
          }}
        >
          <div
            style={{
              background: "#fcfbf8",
              border: "1px solid #dfd8cb",
              borderRadius: 20,
              padding: 24,
              maxWidth: 400,
              width: "100%",
              boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: 999,
                background: "#dcfce7",
                color: "#166534",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 10,
              }}
            >
              Guide Complete
            </div>
            <h2 className="serif-title" style={{ margin: "0 0 8px", fontSize: 24 }}>
              You&apos;re all set!
            </h2>
            <p style={{ margin: "0 0 16px", fontSize: 13.5, color: "#4b5563", lineHeight: 1.5 }}>
              You can also check <strong>Reports</strong>, tap <strong>Nearest Hospital / SOS</strong> anytime, or switch on <strong>Offline Mode</strong> inside <strong>Settings</strong>.
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
              <button
                type="button"
                className="btn"
                onClick={() => startTour()}
              >
                Replay Guide
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => closeTour(true)}
              >
                Start Exploring
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 4-panel dark dimmer so clicks pass 100% natively into the lit hole */}
          {padded ? (
            <>
              <div
                aria-hidden="true"
                style={{
                  position: "fixed",
                  top: 0,
                  left: 0,
                  right: 0,
                  height: padded.top,
                  background: "rgba(15, 23, 20, 0.72)",
                  zIndex: 9000,
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: "fixed",
                  top: padded.top + padded.height,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: "rgba(15, 23, 20, 0.72)",
                  zIndex: 9000,
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: "fixed",
                  top: padded.top,
                  left: 0,
                  width: padded.left,
                  height: padded.height,
                  background: "rgba(15, 23, 20, 0.72)",
                  zIndex: 9000,
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: "fixed",
                  top: padded.top,
                  left: padded.left + padded.width,
                  right: 0,
                  height: padded.height,
                  background: "rgba(15, 23, 20, 0.72)",
                  zIndex: 9000,
                }}
              />
              <div
                aria-hidden="true"
                className="tour-spot-ring"
                style={{
                  position: "fixed",
                  top: padded.top,
                  left: padded.left,
                  width: padded.width,
                  height: padded.height,
                  borderRadius: 12,
                  pointerEvents: "none",
                  zIndex: 9001,
                }}
              />
              <HandPointer style={handStyle} />
            </>
          ) : (
            <div
              aria-hidden="true"
              style={{
                position: "fixed",
                inset: 0,
                background: "rgba(15, 23, 20, 0.62)",
                zIndex: 9000,
              }}
            />
          )}

          {/* Compact Floating Hint Card */}
          <div
            role="status"
            aria-live="polite"
            style={{
              ...cardStyle,
              background: "#fcfbf8",
              border: "1px solid #dfd8cb",
              borderRadius: 16,
              padding: "12px 14px",
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.35)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 6,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#137a55",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                {stepIdx + 1} / {TOUR_STEPS.length - 1} · {step.label}
              </span>
              <button
                type="button"
                onClick={() => closeTour(true)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#6b7280",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  padding: "2px 4px",
                }}
              >
                Skip Guide
              </button>
            </div>
            <div
              style={{
                height: 3,
                borderRadius: 999,
                background: "#e5e7eb",
                overflow: "hidden",
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${progressPct}%`,
                  background: "#137a55",
                  transition: "width 240ms ease",
                }}
              />
            </div>
            <p
              style={{
                margin: 0,
                fontSize: 13.5,
                fontWeight: 600,
                color: "#181b1e",
                lineHeight: 1.4,
              }}
            >
              {padded ? step.hint : "Waiting for this button to appear…"}
            </p>
            {(step.skipLabel || !padded) && (
              <div style={{ marginTop: 8, display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={handleSkipStep}
                  style={{
                    border: "1px solid #d1d5db",
                    background: "#ffffff",
                    color: "#181b1e",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "4px 12px",
                    cursor: "pointer",
                  }}
                >
                  {step.skipLabel ?? "Skip step"}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
};
