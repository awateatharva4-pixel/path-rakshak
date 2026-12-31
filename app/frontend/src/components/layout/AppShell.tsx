import React, { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  HelpCircle,
  Home,
  Map as MapIcon,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  WifiOff,
} from "lucide-react";
import { useApp } from "../../state/AppContext";
import { RouteAssistant } from "../assistant/RouteAssistant";
import { InjectFaultModal } from "../modals/InjectFaultModal";
import { dispatchReplayTutorial } from "../tutorial/GuidedTutorial";

const PAGE_TITLES: Record<string, string> = {
  "/": "Path Rakshak — Safe Routes for Every Neighborhood",
  "/console": "Live Map — Path Rakshak",
  "/reports": "Community Reports — Path Rakshak",
  "/safety": "Night Safety — Path Rakshak",
  "/planner": "Repairs & Hospitals — Path Rakshak",
  "/benchmarks": "Proof & Speed — Path Rakshak",
  "/settings": "Settings — Path Rakshak",
};

export const AppShell: React.FC = () => {
  const {
    forceMock,
    isOfflineMock,
    health,
    ephemeralNonce,
    rotateNonce,
    policePing,
    engineerView,
    setEngineerView,
    baseMap,
    openFaultModal,
    refreshAll,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    document.title = PAGE_TITLES[location.pathname] ?? "Path Rakshak — Safe Routes for Every Neighborhood";
  }, [location.pathname]);

  const currentRouteKey = `${location.pathname}${location.search}`;
  const [moreOpenForRoute, setMoreOpenForRoute] = useState<string | null>(null);
  const moreOpen = moreOpenForRoute === currentRouteKey;
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 900px)").matches
      : false
  );
  const [isCompactMobile, setIsCompactMobile] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 480px)").matches
      : false
  );
  const [desktopAssistantHost, setDesktopAssistantHost] = useState<HTMLDivElement | null>(null);
  const [mobileAssistantHost, setMobileAssistantHost] = useState<HTMLDivElement | null>(null);

  const morePopoverRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 900px)");
    const mqCompact = window.matchMedia("(max-width: 480px)");
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    const onCompactChange = (e: MediaQueryListEvent) => setIsCompactMobile(e.matches);
    mq.addEventListener("change", onChange);
    mqCompact.addEventListener("change", onCompactChange);
    return () => {
      mq.removeEventListener("change", onChange);
      mqCompact.removeEventListener("change", onCompactChange);
    };
  }, []);

  // Close mobile More popover on Escape or outside click
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        setMoreOpenForRoute(null);
        moreTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (morePopoverRef.current?.contains(target)) return;
      if (moreTriggerRef.current?.contains(target)) return;
      setMoreOpenForRoute(null);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [moreOpen]);

  const activeFaultCount = baseMap?.active_faults.length ?? 0;

  const statusLabel = !health
    ? "Connecting…"
    : forceMock
      ? engineerView
        ? "forceMock=true · offline"
        : "Practice Mode"
      : isOfflineMock
        ? engineerView
          ? "API unreachable · offline"
          : "Offline Map"
        : engineerView
          ? `Online · ${health.rss_mb} MB`
          : "Live";

  const StatusIcon = !health ? Clock : forceMock || isOfflineMock ? WifiOff : CheckCircle2;
  const statusIconColor = !health
    ? "var(--text-muted)"
    : forceMock || isOfflineMock
      ? "var(--accent-terracotta-text, #8f4e1f)"
      : "var(--accent-sage)";

  const moreRouteActive =
    location.pathname === "/benchmarks" || location.pathname === "/settings";

  return (
    <div className="shell-root">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="topbar">
        <div className="topbar-left">
          <NavLink to="/" className="brand-link" aria-label="Path Rakshak Home">
            <Shield size={18} color="var(--accent-sage)" aria-hidden="true" />
            <span className="serif-title">Path Rakshak</span>
          </NavLink>

          <span className="pill topbar-city-badge" aria-label="Active city: Bengaluru">
            Bengaluru
          </span>

          <span
            className="pill topbar-hide-mobile"
            role="status"
            aria-label={`Connection status: ${statusLabel}`}
            title={statusLabel}
            style={{
              minHeight: 30,
              padding: "3px 9px",
              fontSize: 12,
              gap: 5,
              background: engineerView ? "var(--bg-muted)" : "transparent",
            }}
          >
            <StatusIcon size={13} color={statusIconColor} aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="topbar-right">
          {engineerView ? (
            <span
              className="pill mono topbar-hide-mobile"
              title={`Zero-PII Ephemeral Session Token: ${ephemeralNonce}`}
              style={{ minHeight: 32, padding: "2px 4px 2px 10px", fontSize: 11.5 }}
            >
              <span>{ephemeralNonce.slice(0, 10)}… · 0B PII</span>
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: 28, minHeight: 28, padding: 4 }}
                onClick={rotateNonce}
                aria-label="Rotate ephemeral session token"
                title="Rotate ephemeral session token"
              >
                <RefreshCw size={13} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <span
              className="topbar-privacy-badge topbar-hide-mobile"
              title="No sign-in, no tracking, nothing personal saved"
              aria-label="Private: No sign-in, no tracking, nothing personal saved"
            >
              <ShieldCheck size={13} color="var(--accent-sage)" aria-hidden="true" />
            </span>
          )}

          <div ref={setMobileAssistantHost} className="topbar-assistant-slot" />

          <button
            type="button"
            className="icon-btn"
            onClick={dispatchReplayTutorial}
            aria-label="Replay interactive guide"
            title="Interactive Guide"
            style={{ minWidth: 34, minHeight: 34, padding: 6 }}
          >
            <HelpCircle size={16} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => navigate("/console?sos=1")}
            aria-label="Nearest Hospital"
          >
            <Siren size={14} color="var(--accent-danger)" aria-hidden="true" />
            {isMobile ? (isCompactMobile ? "SOS" : "Hospital") : "Nearest Hospital"}
          </button>

          <button
            type="button"
            data-tour="report-road-btn"
            className="btn btn-danger"
            onClick={() => openFaultModal()}
            aria-label="Report Road Hazard"
          >
            <AlertTriangle size={14} aria-hidden="true" />
            {isMobile ? "+ Report" : "+ Report Road"}
          </button>
        </div>
      </header>

      {(forceMock || isOfflineMock) && (
        <div className="offline-banner" role="status">
          <span>
            {forceMock
              ? "Practice Mode is on — exploring saved offline map without connecting to the live server."
              : "Live server unavailable — exploring saved offline map."}
          </span>
          {!forceMock && (
            <button
              type="button"
              className="btn"
              style={{ minHeight: 36, padding: "5px 12px", fontSize: 13 }}
              onClick={() => void refreshAll()}
            >
              Retry Live Server
            </button>
          )}
        </div>
      )}

      <div className="shell-body">
        <nav className="sidenav" aria-label="Primary Navigation">
          <NavLink
            to="/console"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <MapIcon size={15} aria-hidden="true" /> Map
            </span>
          </NavLink>

          <NavLink
            to="/reports"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertTriangle size={15} aria-hidden="true" /> Reports
            </span>
            <span className="pill" style={{ padding: "1px 8px", fontSize: 12 }}>
              {activeFaultCount}
            </span>
          </NavLink>

          <NavLink
            to="/safety"
            data-tour="nav-safety"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Shield size={15} aria-hidden="true" /> Safety
            </span>
            <span
              className="pill"
              style={{
                padding: "1px 7px",
                fontSize: 12,
                background: policePing ? "var(--accent-sage-soft)" : "transparent",
                color: policePing ? "var(--accent-sage-text)" : "var(--text-muted)",
              }}
            >
              {policePing ? "ON" : "OFF"}
            </span>
          </NavLink>

          <NavLink
            to="/planner"
            data-tour="nav-repairs"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Building2 size={15} aria-hidden="true" /> Repairs
            </span>
          </NavLink>

          <NavLink
            to="/benchmarks"
            data-tour="nav-benchmarks"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={15} aria-hidden="true" /> Proof
            </span>
          </NavLink>

          <div className="nav-spacer" />

          <div ref={setDesktopAssistantHost} className="sidenav-assistant-slot" />

          <button
            type="button"
            data-tour="dev-mode-toggle"
            onClick={() => setEngineerView(!engineerView)}
            aria-pressed={engineerView}
            aria-label={engineerView ? "Switch to everyday view" : "Switch to Dev Mode"}
            title={engineerView ? "Dev Mode ON — click for everyday view" : "Dev Mode (metrics & engineering controls)"}
            className="nav-item"
            style={{
              width: "100%",
              minHeight: 38,
              border: "none",
              background: engineerView ? "var(--accent-sage-soft)" : "transparent",
              color: engineerView ? "var(--accent-sage-text)" : "var(--text-secondary)",
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: 13,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SlidersHorizontal size={15} aria-hidden="true" /> Dev Mode
            </span>
            <span
              className="pill"
              style={{
                padding: "1px 7px",
                fontSize: 12,
                fontWeight: 700,
                background: engineerView ? "var(--accent-sage)" : "transparent",
                color: engineerView ? "#fcfbf8" : "var(--text-muted)",
              }}
            >
              {engineerView ? "ON" : "OFF"}
            </span>
          </button>

          <NavLink
            to="/settings"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Settings size={15} aria-hidden="true" /> Settings
            </span>
          </NavLink>
        </nav>

        <main id="main-content" tabIndex={-1} className="main-content">
          <Outlet />
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Navigation Bar (<= 900px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <NavLink
          to="/console"
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <MapIcon size={17} aria-hidden="true" />
          <span>Map</span>
        </NavLink>
        <NavLink
          to="/reports"
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <AlertTriangle size={17} aria-hidden="true" />
          <span>Reports</span>
        </NavLink>
        <NavLink
          to="/safety"
          data-tour="nav-safety"
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <Shield size={17} aria-hidden="true" />
          <span>Safety</span>
        </NavLink>
        <NavLink
          to="/planner"
          data-tour="nav-repairs"
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <Building2 size={17} aria-hidden="true" />
          <span>Repairs</span>
        </NavLink>
        <button
          ref={moreTriggerRef}
          type="button"
          data-tour="mobile-more-btn"
          className={`mobile-nav-item ${moreOpen || moreRouteActive ? "active" : ""}`}
          onClick={() => setMoreOpenForRoute(moreOpen ? null : currentRouteKey)}
          aria-expanded={moreOpen}
          aria-controls="mobile-more-popover"
        >
          <MoreHorizontal size={17} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div
          id="mobile-more-popover"
          ref={morePopoverRef}
          role="region"
          aria-label="More pages and options"
          className="mobile-more-popover frosted-panel"
        >
          <NavLink
            to="/benchmarks"
            data-tour="nav-benchmarks"
            onClick={() => setMoreOpenForRoute(null)}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={15} aria-hidden="true" /> Proof
            </span>
          </NavLink>
          <NavLink
            to="/settings"
            onClick={() => setMoreOpenForRoute(null)}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Settings size={15} aria-hidden="true" /> Settings
            </span>
          </NavLink>
          <NavLink
            to="/"
            end
            onClick={() => setMoreOpenForRoute(null)}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Home size={15} aria-hidden="true" /> Home
            </span>
          </NavLink>
          <button
            type="button"
            data-tour="dev-mode-toggle"
            aria-pressed={engineerView}
            className="nav-item"
            style={{
              width: "100%",
              border: "none",
              background: engineerView ? "var(--accent-sage-soft)" : "transparent",
              color: engineerView ? "var(--accent-sage-text)" : "var(--text-secondary)",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
            onClick={() => setEngineerView(!engineerView)}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SlidersHorizontal size={15} aria-hidden="true" /> Dev Mode
            </span>
            <span
              className="pill"
              style={{
                padding: "1px 7px",
                fontSize: 12,
                fontWeight: 700,
                background: engineerView ? "var(--accent-sage)" : "transparent",
                color: engineerView ? "#fcfbf8" : "var(--text-muted)",
              }}
            >
              {engineerView ? "ON" : "OFF"}
            </span>
          </button>
        </div>
      )}

      <RouteAssistant
        triggerPortalTarget={isMobile ? mobileAssistantHost : desktopAssistantHost}
        variant={isMobile ? "mobile" : "desktop"}
      />
      <InjectFaultModal />
    </div>
  );
};
