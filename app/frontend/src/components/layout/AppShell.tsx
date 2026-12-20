import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Map as MapIcon,
  RefreshCw,
  Settings,
  Shield,
  Siren,
} from "lucide-react";
import { useApp } from "../../state/AppContext";
import { InjectFaultModal } from "../modals/InjectFaultModal";

export const AppShell: React.FC = () => {
  const {
    cityId,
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

  return (
    <div className="shell-root">
      <header className="topbar">
        <div className="topbar-left">
          <NavLink to="/" className="brand-link" aria-label="Path Rakshak Home">
            <Shield size={18} color="#2d6a4f" />
            <span className="serif-title">Path Rakshak</span>
          </NavLink>
          <span className="pill">
            {baseMap?.display_name ?? cityId}
          </span>
          <span className="pill">
            {isOfflineMock
              ? "Offline Mock"
              : `API Online · ${health?.rss_mb ?? 64} MB`}
          </span>
        </div>

        <div className="topbar-right">
          <span className="pill mono" title="Zero-PII Ephemeral Session Token">
            {ephemeralNonce} · 0B PII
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

      {isOfflineMock && (
        <div className="offline-banner" role="status">
          <span>
            Backend unreachable or Offline Mock active — running on local snapshot.
          </span>
          <button
            type="button"
            className="btn"
            style={{ padding: "3px 10px", fontSize: 11 }}
            onClick={() => void refreshAll()}
          >
            Retry
          </button>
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

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      <InjectFaultModal />
    </div>
  );
};
