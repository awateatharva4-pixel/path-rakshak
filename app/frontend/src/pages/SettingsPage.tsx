import React from "react";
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
  } = useApp();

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
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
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
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-primary" onClick={() => void refreshAll()}>
            Test Connection
          </button>
          <button type="button" className="btn" onClick={rotateNonce}>
            Regenerate Ephemeral Session Nonce
          </button>
        </div>
      </div>

      <div className="card">
        <span className="badge-simulated">Sandbox Compliance &amp; Disclosures</span>
        <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "8px 0 0", lineHeight: 1.5 }}>
          Police #A9F2, ER Pre-Alert, and Planning Queue are SIMULATED sandbox overlays — no live emergency dispatch.
          Team Shadow · KIT&apos;s College of Engineering, Kolhapur · MIT License · 0B PII.
        </p>
      </div>
    </div>
  );
};
