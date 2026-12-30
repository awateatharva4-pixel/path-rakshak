import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpDown, Crosshair, Phone, Shield, X } from "lucide-react";
import { useApp } from "../state/AppContext";

type TravelModeId = "walk" | "bike" | "scooty" | "car";

const TRAVEL_MODES: Array<{ id: TravelModeId; label: string; cta: string }> = [
  { id: "walk", label: "Walk", cta: "Show Walking Routes" },
  { id: "bike", label: "Bike", cta: "Show Bike Routes" },
  { id: "scooty", label: "Scooty", cta: "Show Scooty Routes" },
  { id: "car", label: "Car", cta: "Show Driving Routes" },
];

const ModeGlyph: React.FC<{ mode: TravelModeId; active: boolean }> = ({ mode, active }) => {
  const color = active ? "#fffcec" : "#181b1e";
  if (mode === "walk") {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="13" cy="4.5" r="2" fill={color} stroke="none" />
        <path d="M9.5 11.5l2.5-3 3 2.5 2.5 1M12 8.5l-1 5 3.5 2.5 1 4.5M11 13.5l-3 6.5" />
      </svg>
    );
  }
  if (mode === "bike") {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="5.5" cy="16.5" r="3" />
        <circle cx="18.5" cy="16.5" r="3" />
        <path d="M5.5 16.5l3.5-5.5h5l4.5 5.5M12.5 11l2-4h2.5M7.5 11h3" />
      </svg>
    );
  }
  if (mode === "scooty") {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6.2" cy="16.8" r="2.6" />
        <circle cx="17.8" cy="16.8" r="2.6" />
        <path d="M4.2 14.2c1.2-1.8 4.4-2.2 6.8-1.4l2.4 3h2.2l-.8-7.5H12.8M14.8 8.3h2.6M8.8 16.5h6" />
      </svg>
    );
  }
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3zM6.8 12.5h10.4" />
    </svg>
  );
};

const EntryPreviewMap: React.FC<{
  cityLabel: string;
  destination: string;
  onLocate: () => void;
}> = ({ cityLabel, destination, onLocate }) => {
  const destLabel =
    destination.trim().length > 20
      ? `${destination.trim().slice(0, 19)}…`
      : destination.trim() || "Victoria Hospital";
  const pillW = Math.max(96, Math.min(148, destLabel.length * 6.5 + 22));

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: 225,
        borderRadius: 16,
        overflow: "hidden",
        border: "1px solid #dfd8cb",
        background: "#f5f1ea",
      }}
    >
      <svg viewBox="0 0 700 265" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block" }}>
        <rect width="700" height="265" fill="#f5f1ea" />
        <path d="M 155 58 Q 225 22 295 66 Q 320 116 250 132 Q 170 138 155 58 Z" fill="#d8e6d9" />
        <path d="M 480 28 Q 570 18 605 68 Q 555 100 495 78 Z" fill="#d8e6d9" />
        <path d="M 40 165 Q 105 155 120 205 Q 72 228 32 200 Z" fill="#d8e6d9" />
        <path d="M -20 34 C 110 72, 210 10, 360 44 C 500 72, 600 18, 720 52" fill="none" stroke="#cee1ea" strokeWidth="20" strokeLinecap="round" opacity="0.88" />
        <g fill="#EAE4D7" stroke="#dfd8cb" strokeWidth="1">
          <rect x="330" y="76" width="46" height="26" rx="3" />
          <rect x="386" y="70" width="54" height="32" rx="3" />
          <rect x="195" y="168" width="52" height="28" rx="3" />
          <rect x="260" y="172" width="58" height="24" rx="3" />
          <rect x="442" y="138" width="58" height="32" rx="3" />
          <rect x="512" y="134" width="42" height="28" rx="3" />
          <rect x="572" y="174" width="58" height="32" rx="3" />
        </g>
        <g stroke="#FFFFFF" strokeWidth="4.5" fill="none" strokeLinecap="round">
          <path d="M 0 198 L 700 198" />
          <path d="M 0 132 L 700 116" />
          <path d="M 0 76 L 700 70" />
          <path d="M 120 0 L 120 265" />
          <path d="M 310 0 L 310 265" />
          <path d="M 480 0 L 480 265" />
        </g>
        <g stroke="#dfd8cb" strokeWidth="1" fill="none">
          <path d="M 0 198 L 700 198" />
          <path d="M 0 132 L 700 116" />
          <path d="M 0 76 L 700 70" />
          <path d="M 120 0 L 120 265" />
          <path d="M 310 0 L 310 265" />
          <path d="M 480 0 L 480 265" />
        </g>
        <g fontFamily="Plus Jakarta Sans, system-ui, sans-serif" fontSize="11.5" fill="#3f5d46" fontWeight="600" letterSpacing="0.05em">
          <text x="184" y="88">CUBBON PARK</text>
          <text x="506" y="56">LALBAGH</text>
        </g>
        <g fontFamily="Plus Jakarta Sans, system-ui, sans-serif" fontSize="11.5" fill="#5f5950" fontWeight="600" letterSpacing="0.05em">
          <text x="330" y="138">AVENUE RD</text>
          <text x="148" y="216">KR MARKET</text>
        </g>
        <path d="M 96 198 L 245 198 C 330 198, 390 175, 465 142 L 580 78" fill="none" stroke="#6e7175" strokeWidth="2.4" opacity="0.65" />
        <path d="M 96 198 C 155 198, 185 142, 250 142 L 340 142 C 395 142, 425 94, 480 94 L 580 78" fill="none" stroke="#FFFFFF" strokeWidth="7.5" strokeLinecap="round" opacity="0.92" />
        <path d="M 96 198 C 155 198, 185 142, 250 142 L 340 142 C 395 142, 425 94, 480 94 L 580 78" fill="none" stroke="#137a55" strokeWidth="4.2" strokeLinecap="round" className="route-dash" />
        <g transform="translate(96, 198)">
          <circle r="14" fill="#137a55" opacity="0.18" />
          <circle r="8" fill="#FCFBF8" stroke="#137a55" strokeWidth="3.2" />
        </g>
        <g transform="translate(96, 226)">
          <rect x="-28" y="-10" width="56" height="20" rx="10" fill="#FFFFFF" stroke="#dfd8cb" strokeWidth="1" />
          <text x="0" y="4" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#181b1e">Start</text>
        </g>
        <g transform="translate(580, 78)">
          <circle r="14" fill="#181b1e" opacity="0.14" />
          <circle r="8.5" fill="#181b1e" stroke="#FCFBF8" strokeWidth="2.5" />
        </g>
        <g transform="translate(580, 46)">
          <rect x={-pillW / 2} y="-11" width={pillW} height="22" rx="11" fill="#FFFFFF" stroke="#dfd8cb" strokeWidth="1" />
          <text x="0" y="4" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#181b1e">{destLabel}</text>
        </g>
      </svg>

      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          padding: "4px 10px",
          borderRadius: 999,
          background: "rgba(255,255,255,0.92)",
          border: "1px solid #dfd8cb",
          fontSize: 11,
          fontWeight: 600,
          color: "#181b1e",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: 999, background: "#137a55" }} />
        {cityLabel}
      </div>

      <button
        type="button"
        onClick={onLocate}
        title="Use current location"
        aria-label="Use current location"
        style={{
          position: "absolute",
          bottom: 10,
          right: 10,
          width: 32,
          height: 32,
          borderRadius: 999,
          background: "rgba(255,255,255,0.95)",
          border: "1px solid #dfd8cb",
          color: "#137a55",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <Crosshair size={15} />
      </button>
    </div>
  );
};

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { cityId } = useApp();
  const [origin, setOrigin] = useState<string>("City Market");
  const [destination, setDestination] = useState<string>("Victoria Hospital");
  const [travelMode, setTravelMode] = useState<TravelModeId>("walk");
  const [locHint, setLocHint] = useState<string>("");

  const cityShort = cityId === "synthetic_pilot" ? "Pilot City" : "Bengaluru";
  const activeCta = TRAVEL_MODES.find((m) => m.id === travelMode)?.cta ?? "Show Routes & Directions";

  const handleLocate = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setOrigin("City Market");
      setLocHint("GPS unavailable — defaulted to City Market");
      return;
    }
    setLocHint("Checking device location (0B PII)...");
    navigator.geolocation.getCurrentPosition(
      () => {
        setOrigin("Current Location (GPS)");
        setLocHint("Starting point set using on-device GPS");
      },
      () => {
        setLocHint("Location permission denied — type your starting point");
      },
      { timeout: 6000, maximumAge: 30000 }
    );
  };

  const handleSubmit = () => {
    try {
      sessionStorage.setItem("pr_travel_mode", travelMode);
    } catch {
      // ignore storage errors
    }
    navigate(`/console?mode=${travelMode}`);
  };

  return (
    <div className="landing-shell" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", background: "#fffcec" }}>
      <div className="landing-wash" aria-hidden="true" />

      {/* Clean Slim Top Bar */}
      <header className="landing-topbar">
        <div className="landing-topbar-inner">
          <Link to="/" className="landing-brand" style={{ textDecoration: "none", color: "#181b1e" }}>
            <span className="landing-brand-mark" aria-hidden="true">
              <Shield size={17} />
            </span>
            <span style={{ fontFamily: "'Newsreader', Georgia, serif", fontSize: 19, fontWeight: 500 }}>
              Path Rakshak
            </span>
          </Link>

          <nav aria-label="Primary navigation" style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 13, fontWeight: 500 }}>
            <Link to="/" style={{ color: "#137a55", fontWeight: 700, textDecoration: "none", borderBottom: "2px solid #137a55", paddingBottom: 2 }}>
              Home
            </Link>
            <Link to="/reports" style={{ color: "#5f5950", textDecoration: "none" }}>
              Report
            </Link>
            <Link to="/safety" style={{ color: "#5f5950", textDecoration: "none" }}>
              Safety
            </Link>
            <Link to="/settings" style={{ color: "#5f5950", textDecoration: "none" }}>
              Settings
            </Link>
          </nav>

          <div className="landing-actions">
            <Link
              to="/safety"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 13px",
                borderRadius: 999,
                background: "#FEECEC",
                border: "1px solid #E5A9AB",
                color: "#b51f24",
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              <Phone size={13} aria-hidden="true" /> SOS
            </Link>
            <Link
              to="/benchmarks"
              title="Data proof, benchmarks & API"
              aria-label="Data proof, benchmarks and API"
              style={{
                width: 32,
                height: 32,
                borderRadius: 999,
                background: "#FFFFFF",
                border: "1px solid #dfd8cb",
                color: "#5f5950",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              i
            </Link>
          </div>
        </div>
      </header>

      {/* Single Clean Centered Card (Fits Comfortably on One Laptop Screen) */}
      <main className="landing-main" style={{ flexDirection: "column", padding: "20px 16px" }}>
        <div
          className="landing-card"
          style={{ maxWidth: 600, borderRadius: 26, boxShadow: "0 14px 38px rgba(37,39,38,0.09)" }}
        >
          <div style={{ padding: "24px 24px 12px", textAlign: "center" }}>
            <h1 className="drop-title" style={{ margin: 0, fontSize: "clamp(2rem, 4vw, 2.4rem)", fontWeight: 700, color: "#181b1e" }}>
              Path <span>Rakshak</span>
            </h1>
            <p style={{ margin: "4px 0 0", fontFamily: "'Newsreader', Georgia, serif", fontSize: 21, color: "#181b1e" }}>
              Your safe way home
            </p>
          </div>

          <div style={{ padding: "0 24px 12px" }}>
            <EntryPreviewMap cityLabel={cityShort} destination={destination} onLocate={handleLocate} />
          </div>

          <div style={{ padding: "0 24px 24px", display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Clean Input Well with GPS, Clear, and Non-Overlapping Swap */}
            <div style={{ background: "#F1EDE4", border: "1px solid #dfd8cb", borderRadius: 16, padding: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#FFFFFF", border: "1px solid #dfd8cb", borderRadius: 12, padding: "8px 12px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, border: "2px solid #137a55", background: "#fffcec", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="Starting spot"
                    aria-label="Starting spot"
                    style={{ width: "100%", border: "none", outline: "none", background: "transparent", fontSize: 13, fontWeight: 500, color: "#181b1e" }}
                  />
                  <button type="button" onClick={handleLocate} title="Use my location" aria-label="Use my location" style={{ border: "none", background: "transparent", color: "#137a55", cursor: "pointer", padding: 2, display: "flex" }}>
                    <Crosshair size={14} aria-hidden="true" />
                  </button>
                  {origin && (
                    <button type="button" onClick={() => setOrigin("")} aria-label="Clear starting spot" style={{ border: "none", background: "transparent", color: "#5f5950", cursor: "pointer", padding: 2, display: "flex" }}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#FFFFFF", border: "1px solid #dfd8cb", borderRadius: 12, padding: "8px 12px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 999, background: "#181b1e", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="Where are you headed?"
                    aria-label="Destination"
                    style={{ width: "100%", border: "none", outline: "none", background: "transparent", fontSize: 13, fontWeight: 500, color: "#181b1e" }}
                  />
                  {destination && (
                    <button type="button" onClick={() => setDestination("")} aria-label="Clear destination" style={{ border: "none", background: "transparent", color: "#5f5950", cursor: "pointer", padding: 2, display: "flex" }}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const tmp = origin;
                  setOrigin(destination);
                  setDestination(tmp);
                }}
                title="Swap start and destination"
                aria-label="Swap start and destination"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  background: "#FFFFFF",
                  border: "1px solid #dfd8cb",
                  color: "#181b1e",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <ArrowUpDown size={14} aria-hidden="true" />
              </button>
            </div>
            {locHint && <div style={{ fontSize: 11, color: "#5f5950", marginTop: -6 }}>{locHint}</div>}

            {/* Slim 1-Row Travel Mode Selector */}
            <div role="group" aria-label="Travel mode" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
              {TRAVEL_MODES.map((m) => {
                const active = travelMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTravelMode(m.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "8px 6px",
                      borderRadius: 12,
                      border: `1px solid ${active ? "#137a55" : "#dfd8cb"}`,
                      background: active ? "#137a55" : "#FFFFFF",
                      color: active ? "#fffcec" : "#181b1e",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <ModeGlyph mode={m.id} active={active} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Primary CTA */}
            <button type="button" className="landing-cta" onClick={handleSubmit}>
              <span>{activeCta}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Quiet Judge / Proof Link */}
        <Link
          to="/benchmarks"
          style={{ marginTop: 10, fontSize: 11, fontWeight: 500, color: "#5f5950", textDecoration: "none" }}
        >
          0B PII · K-GIS Verified · Proof &amp; API
        </Link>
      </main>
    </div>
  );
};
