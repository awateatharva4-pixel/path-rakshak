import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Home,
  Map as MapIcon,
  RefreshCw,
  Settings,
  Shield,
  Siren,
} from "lucide-react";
import { useApp } from "../../state/AppContext";
import type { CityId } from "../../types/api";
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
    baseMap,
    openFaultModal,
    refreshAll,
  } = useApp();
  const navigate = useNavigate();

  const activeFaultCount = baseMap?.active_faults.length ?? 0;
  const availableCities = cities.filter((c) => c.available);

  const statusText = !health
    ? "Connecting..."
    : forceMock
      ? "Offline Mock (Forced)"
      : isOfflineMock
        ? "Offline Snapshot"
        : `API Online · ${health.rss_mb} MB`;

  return (
    <div className="shell-root">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="topbar">
        <div className="topbar-left">
          <NavLink to="/" className="brand-link" aria-label="Path Rakshak Home">
            <Shield size={18} color="#2d6a4f" />
            <span className="serif-title">Path Rakshak</span>
          </NavLink>

          <select
            aria-label="Active city dataset"
            value={cityId}
            onChange={(e) => setCityId(e.target.value as CityId)}
            className="pill"
            style={{ cursor: "pointer", padding: "4px 10px" }}
          >
            {availableCities.length === 0 ? (
              <option value={cityId}>{baseMap?.display_name ?? cityId}</option>
            ) : (
              availableCities.map((c) => (
                <option key={c.city_id} value={c.city_id}>
                  {c.display_name}
                </option>
              ))
            )}
          </select>

          <span className="pill">{statusText}</span>
        </div>

        <div className="topbar-right">
          <span className="pill mono" title="Zero-PII Ephemeral Session Token">
            {ephemeralNonce.slice(0, 12)}… · 0B PII
            <button
              type="button"
              onClick={rotateNonce}
              aria-label="Regenerate ephemeral session token"
              style={{
                border: "none",
                background: "transparent",
                cursor: "pointer",
                padding: 0,
                display: "inline-flex",
              }}
            >
              <RefreshCw size={12} />
            </button>
          </span>

          <button
            type="button"
            className="btn"
            onClick={() => navigate("/console?sos=1")}
            aria-label="Nearest Emergency Room SOS"
          >
            <Siren size={14} color="#c2410c" />
            Nearest ER SOS
          </button>

          <button
            type="button"
            className="btn btn-danger"
            onClick={() => openFaultModal()}
            aria-label="Flag Hazard"
          >
            <AlertTriangle size={14} />
            + Flag Hazard
          </button>
        </div>
      </header>

      {(forceMock || isOfflineMock) && (
        <div className="offline-banner" role="status">
          <span>
            {forceMock
              ? "Offline Mock Mode forced in Settings — using local stateful snapshot."
              : "Backend unreachable — running on local snapshot."}
          </span>
          {!forceMock && (
            <button
              type="button"
              className="btn"
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => void refreshAll()}
            >
              Retry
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
              <MapIcon size={15} /> Recovery Map
            </span>
          </NavLink>

          <NavLink
            to="/reports"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertTriangle size={15} /> Fault Guard
            </span>
            <span className="pill" style={{ padding: "1px 7px", fontSize: 11 }}>
              {activeFaultCount}
            </span>
          </NavLink>

          <NavLink
            to="/safety"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Shield size={15} /> Night Safety
            </span>
            <span
              className="pill"
              style={{
                padding: "1px 7px",
                fontSize: 10,
                background: policePing ? "#e6f2ec" : undefined,
                color: policePing ? "#2d6a4f" : undefined,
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
              <Building2 size={15} /> Planner &amp; EMS
            </span>
          </NavLink>

          <NavLink
            to="/benchmarks"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BarChart3 size={15} /> Benchmarks
            </span>
            <Activity size={13} />
          </NavLink>

          <div className="nav-spacer" />

          <NavLink
            to="/settings"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Settings size={15} /> Settings
            </span>
          </NavLink>
        </nav>

        <main id="main-content" tabIndex={-1} className="main-content">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (<= 900px) with all 7 pages */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <NavLink to="/" end className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <Home size={16} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/console" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <MapIcon size={16} />
          <span>Map</span>
        </NavLink>
        <NavLink to="/reports" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <AlertTriangle size={16} />
          <span>Guard</span>
        </NavLink>
        <NavLink to="/safety" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <Shield size={16} />
          <span>Safety</span>
        </NavLink>
        <NavLink to="/planner" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <Building2 size={16} />
          <span>Planner</span>
        </NavLink>
        <NavLink to="/benchmarks" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <BarChart3 size={16} />
          <span>Bench</span>
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `mobile-nav-item ${isActive ? "active" : ""}`}>
          <Settings size={16} />
          <span>Setup</span>
        </NavLink>
      </nav>

      <InjectFaultModal />
    </div>
  );
};
