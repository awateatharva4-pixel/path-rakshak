import React, { useState } from "react";
import { ApiHttpError, apiClient, normalizeBaseUrl } from "../api/client";
import { useApp } from "../state/AppContext";
import type { CityId } from "../types/api";

export const SettingsPage: React.FC = () => {
  const {
    cityId,
    setCityId,
    cities,
    apiBaseUrl,
    setApiBaseUrl,
    forceMock,
    setForceMock,
    rotateNonce,
    refreshAll,
    refreshMetadata,
    runSimulation,
  } = useApp();

  const [urlDraft, setUrlDraft] = useState<string>(apiBaseUrl);
  const [actionMsg, setActionMsg] = useState<string>("");
  const [actionErr, setActionErr] = useState<string>("");
  const [resetting, setResetting] = useState<boolean>(false);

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
      setActionMsg(
        `Hazards reset & auto-gate restored (v${res.data.fault_version})${res.isMock ? " [Offline Mock]" : ""}.`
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
    <div style={{ padding: 20, maxWidth: 880, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card">
        <h2 style={{ margin: "0 0 10px", fontSize: 18 }}>1. City Dataset Switcher</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {cities.map((c) => (
            <label
              key={c.city_id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: 10,
                borderRadius: 10,
                border: "1px solid var(--border-subtle)",
                opacity: c.available ? 1 : 0.55,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="radio"
                  name="cityId"
                  checked={cityId === c.city_id}
                  disabled={!c.available}
                  onChange={() => setCityId(c.city_id as CityId)}
                />
                {c.display_name}
              </span>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {c.available ? `${c.corridor_count ?? 0} corridors` : "Unavailable"}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>2. Backend &amp; Offline Resilience</h2>
        <label style={{ fontSize: 12, fontWeight: 600 }}>
          API Base URL (blank = Vite proxy `/api`)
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
            }}
          />
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={forceMock}
            onChange={(e) => setForceMock(e.target.checked)}
          />
          Force Offline Mock Mode
        </label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              applyUrl();
              void refreshAll();
            }}
          >
            Test Connection
          </button>
          <button type="button" className="btn" onClick={rotateNonce}>
            Regenerate Ephemeral Session Nonce
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={resetting}
            onClick={() => void handleResetHazards()}
          >
            {resetting ? "Resetting..." : "Reset Hazards"}
          </button>
        </div>
        {actionErr && (
          <div className="error-alert" role="alert">
            {actionErr}
          </div>
        )}
        {actionMsg && (
          <div className="pill" role="status" style={{ borderRadius: 10 }}>
            {actionMsg}
          </div>
        )}
      </div>

      <div className="card">
        <span className="badge-simulated">Sandbox Compliance &amp; Disclosures</span>
        <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "8px 0 0", lineHeight: 1.55 }}>
          Police #A9F2, ER Pre-Alert, and Planning Queue are SIMULATED sandbox overlays — no live emergency dispatch.
          Team Shadow · KIT&apos;s College of Engineering, Kolhapur · MIT License · 0B PII.
        </p>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 8px", fontSize: 16 }}>
          Open-Source Licenses &amp; AI Disclosure (Guideline #05)
        </h2>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.6 }}>
          <li><strong>MapLibre GL JS</strong> (BSD-3-Clause) · <strong>React &amp; React Router</strong> (MIT) · <strong>Lucide Icons</strong> (ISC) · <strong>FastAPI / Pydantic / Uvicorn</strong> (MIT/BSD).</li>
          <li><strong>Open Data Sources:</strong> OpenStreetMap contributors (ODbL) for road/path geometry, lighting, and step-free tags where available; proxy attributes are labeled explicitly.</li>
          <li><strong>AI Disclosure:</strong> AI coding assistants were used to help scaffold boilerplate, refine TypeScript/Python integration, and accelerate QA review. Core routing policy, quorum logic, and final verification are owned and audited by Team Shadow.</li>
        </ul>
      </div>
    </div>
  );
};
