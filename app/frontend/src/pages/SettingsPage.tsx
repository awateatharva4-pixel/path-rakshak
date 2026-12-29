import React, { useState } from "react";
import { ApiHttpError, apiClient, normalizeBaseUrl } from "../api/client";
import { useApp } from "../state/AppContext";
import type { CityId } from "../types/api";
import { cityPlainName } from "../utils/plainLabels";

interface AdvancedToolsProps {
  defaultOpen: boolean;
  children: React.ReactNode;
}

const AdvancedToolsFold: React.FC<AdvancedToolsProps> = ({
  defaultOpen,
  children,
}) => {
  const [open, setOpen] = useState<boolean>(defaultOpen);
  return (
    <details
      className="card"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        style={{
          cursor: "pointer",
          fontSize: 16,
          fontWeight: 700,
          minHeight: 36,
          display: "flex",
          alignItems: "center",
        }}
      >
        Advanced &amp; Developer Tools
      </summary>
      <div
        style={{
          marginTop: 14,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {children}
      </div>
    </details>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    cityId,
    setCityId,
    cities,
    apiBaseUrl,
    setApiBaseUrl,
    forceMock,
    setForceMock,
    ephemeralNonce,
    rotateNonce,
    engineerView,
    setEngineerView,
    refreshAll,
    refreshMetadata,
    runSimulation,
  } = useApp();

  const [urlDraft, setUrlDraft] = useState<string>(apiBaseUrl);
  const [actionMsg, setActionMsg] = useState<string>("");
  const [actionErr, setActionErr] = useState<string>("");
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const applyUrl = () => {
    const clean = normalizeBaseUrl(urlDraft);
    setUrlDraft(clean);
    setApiBaseUrl(clean);
    return clean;
  };

  const handleResetHazards = async () => {
    setResetting(true);
    setActionErr("");
    setActionMsg("");
    try {
      const res = await apiClient.resetFaults(cityId, apiBaseUrl, forceMock, true);
      setConfirmReset(false);
      setActionMsg(
        engineerView
          ? `Hazards reset & auto-gate restored (v${res.data.fault_version})${res.isMock ? " [Offline Mock]" : ""}.`
          : `Community road reports cleared and default roads restored${res.isMock ? " (Practice Mode)" : ""}.`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setActionErr(
        err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : err instanceof Error
            ? err.message
            : "Failed to reset hazards."
      );
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      style={{
        padding: 20,
        maxWidth: 880,
        margin: "0 auto",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <header>
        <h1 className="page-title">App Settings</h1>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          Choose your city map or switch on Practice Mode when you have no internet.
        </p>
      </header>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 19 }}>Everyday Settings</h2>

        <div>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
            City Map
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {cities.map((c) => (
              <label
                key={c.city_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  minHeight: 44,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border:
                    cityId === c.city_id
                      ? "1.5px solid var(--accent-sage)"
                      : "1px solid var(--border-subtle)",
                  background:
                    cityId === c.city_id
                      ? "var(--accent-sage-soft)"
                      : "var(--bg-surface)",
                  opacity: c.available ? 1 : 0.6,
                  cursor: c.available ? "pointer" : "not-allowed",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="radio"
                    name="cityId"
                    checked={cityId === c.city_id}
                    disabled={!c.available}
                    onChange={() => setCityId(c.city_id as CityId)}
                  />
                  <span>
                    {cityPlainName(c.city_id, c.display_name)}
                    {engineerView ? ` (${c.city_id})` : ""}
                  </span>
                </span>
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  {c.available
                    ? `${(c.corridor_count ?? 0).toLocaleString()} roads`
                    : "Coming soon"}
                </span>
              </label>
            ))}
          </div>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: "var(--bg-muted)",
            cursor: "pointer",
            minHeight: 44,
          }}
        >
          <input
            type="checkbox"
            checked={forceMock}
            onChange={(e) => setForceMock(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              Practice Mode (no internet needed)
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Use the built-in offline map snapshot so everything works without reaching the live server.
            </div>
          </div>
        </label>
      </div>

      <AdvancedToolsFold
        key={engineerView ? "adv-eng" : "adv-human"}
        defaultOpen={engineerView}
      >
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          API Base URL (leave blank for default `/api` proxy)
          <input
            type="text"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onBlur={applyUrl}
            placeholder="http://127.0.0.1:8000"
            style={{
              width: "100%",
              marginTop: 4,
              padding: "8px 10px",
              borderRadius: 8,
              border: "1px solid var(--border-strong)",
              fontSize: 14,
            }}
          />
        </label>

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: 10,
            borderRadius: 10,
            background: "var(--bg-muted)",
            cursor: "pointer",
            minHeight: 44,
          }}
        >
          <input
            type="checkbox"
            checked={engineerView}
            onChange={(e) => setEngineerView(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Engineer View</div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Show raw IDs, solver enums, full temporary code, and technical math notes.
            </div>
          </div>
        </label>

        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          Current temporary code:{" "}
          <span className="mono" style={{ overflowWrap: "anywhere" }}>
            {engineerView ? ephemeralNonce : `${ephemeralNonce.slice(0, 10)}…`}
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const clean = normalizeBaseUrl(urlDraft);
              if (clean !== apiBaseUrl) {
                applyUrl();
              } else {
                void refreshAll();
                void runSimulation();
              }
            }}
          >
            Test Connection
          </button>
          <button type="button" className="btn" onClick={rotateNonce}>
            New Temporary Code
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={resetting}
            onClick={() => setConfirmReset(true)}
          >
            {resetting ? "Resetting..." : "Reset Hazards"}
          </button>
        </div>

        {confirmReset && (
          <div
            role="region"
            aria-label="Confirm reset hazards"
            style={{
              padding: 12,
              borderRadius: 12,
              background: "var(--accent-amber-soft)",
              border: "1px solid #f59e0b66",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: "#78350f" }}>
              Reset all active road hazards and restore default road status?
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-danger"
                disabled={resetting}
                onClick={() => void handleResetHazards()}
              >
                {resetting ? "Resetting..." : "Yes, reset hazards"}
              </button>
              <button
                type="button"
                className="btn"
                disabled={resetting}
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {actionErr && (
          <div className="error-alert" role="alert">
            {actionErr}
          </div>
        )}
        {actionMsg && (
          <div
            className="pill"
            role="status"
            style={{ borderRadius: 10, padding: "8px 12px", fontSize: 13 }}
          >
            {actionMsg}
          </div>
        )}
      </AdvancedToolsFold>

      <div className="card">
        <span className="badge-simulated">Sandbox Compliance &amp; Disclosures</span>
        <p
          style={{
            fontSize: 13,
            color: "var(--text-secondary)",
            margin: "8px 0 0",
            lineHeight: 1.55,
          }}
        >
          Police #A9F2, ER Pre-Alert, and Planning Queue are SIMULATED sandbox
          overlays — no live emergency dispatch is connected. Team Shadow ·
          KIT&apos;s College of Engineering, Kolhapur · MIT License · 0 B PII.
        </p>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 8px", fontSize: 17 }}>
          Credits, Open-Source Licenses &amp; AI Disclosure (Guideline #05)
        </h2>
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            fontSize: 13,
            color: "var(--text-secondary)",
            lineHeight: 1.6,
          }}
        >
          <li>
            <strong>MapLibre GL JS</strong> (BSD-3-Clause) ·{" "}
            <strong>React &amp; React Router</strong> (MIT) ·{" "}
            <strong>Lucide Icons</strong> (ISC) ·{" "}
            <strong>FastAPI / Pydantic / Uvicorn</strong> (MIT / BSD-3-Clause).
          </li>
          <li>
            <strong>Open Data Sources:</strong> OpenStreetMap contributors (ODbL
            1.0) for road/path geometry, lighting, and step-free tags where
            available; proxy estimates are labeled explicitly.
          </li>
          <li>
            <strong>AI Disclosure (Guideline #05):</strong> AI coding assistants
            were used to help scaffold boilerplate, refine TypeScript/Python
            integration, and accelerate QA review. Core routing policy, quorum
            logic, and final verification are owned and audited by Team Shadow.
          </li>
        </ul>
      </div>
    </div>
  );
};
