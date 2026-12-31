import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { ApiHttpError, apiClient, normalizeBaseUrl } from "../api/client";
import { useApp } from "../state/AppContext";
import { cityPlainName } from "../utils/plainLabels";
import { dispatchReplayTutorial } from "../components/tutorial/GuidedTutorial";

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
        className="pr-disclosure-summary"
        style={{
          cursor: "pointer",
          fontSize: 16,
          fontWeight: 700,
          minHeight: 36,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span>Advanced &amp; Developer Tools</span>
        <ChevronDown size={15} aria-hidden="true" className="pr-disclosure-chevron" />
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
    baseMap,
    apiBaseUrl,
    setApiBaseUrl,
    forceMock,
    setForceMock,
    isOfflineMock,
    loadingMap,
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
  const [testingConn, setTestingConn] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const resetBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const refocusResetRef = useRef(false);

  useEffect(() => {
    setUrlDraft(apiBaseUrl);
  }, [apiBaseUrl]);

  useEffect(() => {
    if (!confirmReset) return;
    queueMicrotask(() => cancelBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        setConfirmReset(false);
        resetBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmReset]);

  useEffect(() => {
    if (!resetting && !confirmReset && refocusResetRef.current) {
      refocusResetRef.current = false;
      resetBtnRef.current?.focus();
    }
  }, [resetting, confirmReset]);

  const applyUrl = () => {
    const clean = normalizeBaseUrl(urlDraft);
    setUrlDraft(clean);
    setApiBaseUrl(clean);
    return clean;
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setActionErr("");
    setActionMsg("");
    try {
      const clean = normalizeBaseUrl(urlDraft);
      if (clean !== apiBaseUrl) {
        applyUrl();
      }
      await refreshAll();
      setActionMsg(
        forceMock
          ? "Offline Mode is ON — turn it off above to connect to the live server."
          : "Connection check finished. See the status dot at the top of the app."
      );
    } catch {
      setActionErr("Couldn't reach the server right now. Check the URL or try again.");
    } finally {
      setTestingConn(false);
    }
  };

  const handleResetHazards = async () => {
    setResetting(true);
    setActionErr("");
    setActionMsg("");
    try {
      const res = await apiClient.resetFaults(cityId, apiBaseUrl, forceMock, true);
      if (!forceMock && !isOfflineMock && res.isMock) {
        setActionErr(
          "Server disconnected during reset — live reports were not cleared. Please try again."
        );
        return;
      }
      refocusResetRef.current = true;
      setConfirmReset(false);
      setActionMsg(
        engineerView
          ? `Hazards reset & auto-gate restored (v${res.data.fault_version})${res.isMock ? " [Offline Mock]" : ""}.`
          : `Community road reports cleared and default roads restored${res.isMock ? " (Offline Mode)" : ""}.`
      );
      await refreshMetadata();
      await runSimulation();
    } catch (err) {
      setActionErr(
        engineerView && err instanceof ApiHttpError
          ? `HTTP ${err.status}: ${err.detail}`
          : "Failed to reset road reports right now. Please try again."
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
          Switch on Offline Mode when you have no internet, replay the interactive guide, or adjust technical options below.
        </p>
      </header>

      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 19 }}>Everyday Settings</h2>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            paddingTop: 4,
            borderTop: "1px solid var(--border-subtle)",
            fontSize: 13.5,
          }}
        >
          <span style={{ color: "var(--text-secondary)" }}>
            Active city:{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {cityPlainName(cityId, "Bengaluru")}
              {engineerView ? ` (${cityId})` : ""}
            </strong>
          </span>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {baseMap?.corridors_total
              ? `${baseMap.corridors_total.toLocaleString()} streets`
              : loadingMap
                ? "Loading…"
                : "14,376 streets"}
          </span>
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
              Offline Mode (no internet needed)
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Use the built-in offline map snapshot so everything works without reaching the live server.
            </div>
          </div>
        </label>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", paddingTop: 4, borderTop: "1px solid var(--border-subtle)" }}>
          <span style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
            New to Path Rakshak? Run the step-by-step spotlight walkthrough.
          </span>
          <button type="button" className="btn" onClick={dispatchReplayTutorial}>
            Replay Interactive Guide
          </button>
        </div>
      </div>

      <AdvancedToolsFold defaultOpen={engineerView}>
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          API Base URL (leave blank for default /api proxy)
          <input
            type="text"
            className="pr-input"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onBlur={applyUrl}
            placeholder="https://your-backend.onrender.com"
            style={{ marginTop: 4 }}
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

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={testingConn || loadingMap}
              onClick={() => void handleTestConnection()}
            >
              {testingConn || loadingMap ? "Checking…" : "Test Connection"}
            </button>
            <button type="button" className="btn" onClick={rotateNonce}>
              New Temporary Code
            </button>
          </div>
          <button
            ref={resetBtnRef}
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
                ref={cancelBtnRef}
                type="button"
                className="btn"
                disabled={resetting}
                onClick={() => {
                  setConfirmReset(false);
                  resetBtnRef.current?.focus();
                }}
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
        <span className="badge-simulated">SIMULATED · Privacy</span>
        <p
          style={{
            fontSize: 13,
            color: "var(--text-secondary)",
            margin: "8px 0 0",
            lineHeight: 1.55,
          }}
        >
          This is a simulated demo app — no real police or ambulance alerts are sent. It never asks for your name, phone number, or login. Built by Team Shadow, KIT&apos;s College of Engineering, Kolhapur (MIT License).
        </p>
      </div>

      <div className="card">
        <h2 style={{ margin: "0 0 8px", fontSize: 17 }}>
          Credits, Open Data &amp; Licenses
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
            <strong>Open Source:</strong> MapLibre GL JS (BSD-3-Clause) · React &amp; React Router (MIT) · Lucide Icons (ISC) · FastAPI / Pydantic / Uvicorn (MIT / BSD-3-Clause).
          </li>
          <li>
            <strong>Open Data Sources:</strong> OpenStreetMap contributors (ODbL 1.0) for road/path geometry, lighting, and step-free tags where mapped; Karnataka GIS (K-GIS) for streetlight &amp; municipal layers; BMTC &amp; Namma Metro (BMRCL) GTFS schedules for transit links. Estimated values are labeled clearly.
          </li>
          <li>
            <strong>AI Disclosure:</strong> AI coding assistants helped scaffold code, refine TypeScript/Python integration, and accelerate QA review. Core routing policy, quorum logic, and final checks are owned and verified by Team Shadow.
          </li>
        </ul>
      </div>
    </div>
  );
};
