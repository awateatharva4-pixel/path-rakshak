import React, { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Home,
  Map as MapIcon,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
} from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { CityId } from "../../types/api";
import { cityPlainName } from "../../utils/plainLabels";
import { InjectFaultModal } from "../modals/InjectFaultModal";

export const AppShell: React.FC = () => {
  const {
    cityId,
    setCityId,
    cities,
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
    runSimulation,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const currentRouteKey = `${location.pathname}${location.search}`;
  const [moreOpenForRoute, setMoreOpenForRoute] = useState<string | null>(null);
  const moreOpen = moreOpenForRoute === currentRouteKey;
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 900px)").matches
      : false
  );

  const morePopoverRef = useRef<HTMLDivElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 900px)");
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Close mobile More popover on Escape or outside click
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
  const availableCities = cities.filter((c) => c.available);

  const statusLabel = !health
    ? "Connecting…"
    : forceMock
      ? engineerView
        ? "forceMock=true · local snapshot"
        : "Practice Mode"
      : isOfflineMock
        ? engineerView
          ? "API unreachable · bundled snapshot"
          : "Saved Offline Map"
        : engineerView
          ? `FastAPI online · ${health.rss_mb} MB RSS`
          : "Live";

  const statusDotColor = !health
    ? "var(--text-muted)"
    : forceMock || isOfflineMock
      ? "var(--accent-amber)"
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

          <select
            aria-label="Active city dataset"
            value={cityId}
            onChange={(e) => setCityId(e.target.value as CityId)}
            className="pill topbar-city-select"
            style={{ cursor: "pointer", padding: "5px 10px", minHeight: 36, fontSize: 12 }}
          >
            {availableCities.length === 0 ? (
              <option value={cityId}>{cityPlainName(cityId, baseMap?.display_name)}</option>
            ) : (
              availableCities.map((c) => (
                <option key={c.city_id} value={c.city_id}>
                  {cityPlainName(c.city_id, c.display_name)}
                </option>
              ))
            )}
          </select>

          <span
            className="pill topbar-hide-mobile"
            role="status"
            aria-label={`Connection status: ${statusLabel}`}
            title={statusLabel}
            style={{
              minHeight: 30,
              padding: "3px 9px",
              fontSize: 12,
              background: engineerView ? "var(--bg-muted)" : "transparent",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 7,
                height: 7,
                borderRadius: "999px",
                background: statusDotColor,
                display: "inline-block",
                flexShrink: 0,
              }}
            />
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
              title="Zero sign-in, zero tracking, 0B PII stored"
              aria-label="Private: Zero sign-in, zero tracking, 0B PII stored"
            >
              <ShieldCheck size={13} color="var(--accent-sage)" aria-hidden="true" />
            </span>
          )}

          <button
            type="button"
            className="btn"
            onClick={() => navigate("/console?sos=1")}
            aria-label="Nearest Hospital"
          >
            <Siren size={14} color="var(--accent-danger)" aria-hidden="true" />
            {isMobile ? "ER" : "Nearest Hospital"}
          </button>

          <button
            type="button"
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
              onClick={() => {
                if (isOfflineMock) {
                  void refreshAll();
                } else {
                  void runSimulation();
                }
              }}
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
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Shield size={15} aria-hidden="true" /> Safety
            </span>
            <span
              className="pill"
              style={{
                padding: "1px 7px",
                fontSize: 11,
                background: policePing ? "var(--accent-sage-soft)" : "transparent",
                color: policePing ? "var(--accent-sage)" : "var(--text-muted)",
              }}
            >
              {policePing ? "ON" : "OFF"}
            </span>
          </NavLink>

          <NavLink
            to="/planner"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Building2 size={15} aria-hidden="true" /> Repairs
            </span>
          </NavLink>

          <NavLink
            to="/benchmarks"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={15} aria-hidden="true" /> Proof
            </span>
            <Activity size={13} aria-hidden="true" />
          </NavLink>

          <div className="nav-spacer" />

          <button
            type="button"
            onClick={() => setEngineerView(!engineerView)}
            aria-pressed={engineerView}
            aria-label={engineerView ? "Switch to Human View" : "Switch to Judge / Dev View"}
            title={engineerView ? "Dev Mode ON — click for clean view" : "Judge / Dev Proof Mode"}
            className="nav-item"
            style={{
              width: "100%",
              border: "none",
              background: engineerView ? "var(--accent-sage-soft)" : "transparent",
              color: engineerView ? "var(--accent-sage)" : "var(--text-muted)",
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: 12.5,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SlidersHorizontal size={14} aria-hidden="true" /> Dev Mode
            </span>
            <span style={{ fontSize: 11, fontWeight: 700 }}>{engineerView ? "ON" : "OFF"}</span>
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
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <Shield size={17} aria-hidden="true" />
          <span>Safety</span>
        </NavLink>
        <NavLink
          to="/planner"
          className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}
        >
          <Building2 size={17} aria-hidden="true" />
          <span>Repairs</span>
        </NavLink>
        <button
          ref={moreTriggerRef}
          type="button"
          className={`mobile-nav-item ${moreOpen || moreRouteActive ? "active" : ""}`}
          onClick={() => setMoreOpenForRoute(moreOpen ? null : currentRouteKey)}
          aria-expanded={moreOpen}
          aria-haspopup="menu"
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
          role="menu"
          aria-label="More pages and options"
          className="mobile-more-popover frosted-panel"
        >
          <NavLink
            to="/benchmarks"
            role="menuitem"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={15} aria-hidden="true" /> Proof
            </span>
          </NavLink>
          <NavLink
            to="/settings"
            role="menuitem"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Settings size={15} aria-hidden="true" /> Settings
            </span>
          </NavLink>
          <NavLink
            to="/"
            end
            role="menuitem"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Home size={15} aria-hidden="true" /> Home
            </span>
          </NavLink>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={engineerView}
            className="nav-item"
            style={{
              width: "100%",
              border: "none",
              background: engineerView ? "var(--accent-sage-soft)" : "transparent",
              color: engineerView ? "var(--accent-sage)" : "var(--text-secondary)",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
            onClick={() => setEngineerView(!engineerView)}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SlidersHorizontal size={15} aria-hidden="true" /> Engineer View
            </span>
            <span style={{ fontSize: 12, fontWeight: 700 }}>
              {engineerView ? "ON" : "OFF"}
            </span>
          </button>
        </div>
      )}

      <InjectFaultModal />
    </div>
  );
};
