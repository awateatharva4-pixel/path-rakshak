import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  Database,
  Shield,
  Smartphone,
  X,
} from "lucide-react";
import { useApp } from "../state/AppContext";
import type { CityId } from "../types/api";

interface CityEntryData {
  label: string;
  badge: string;
  origin: string;
  destination: string;
  totalWards: number;
  totalCorridors: number;
  totalPois: number;
  bbox: string;
  gzSize: string;
  litSummary: string;
  stepSummary: string;
  floodSummary: string;
  gateId: string;
  gateTag: string;
  livePreviewTitle: string;
  presets: Array<{ label: string; origin: string; destination: string }>;
  hospitals: Array<{ name: string; erCap: number }>;
}

const CITY_ENTRY: Record<"bengaluru" | "synthetic_pilot", CityEntryData> = {
  bengaluru: {
    label: "Bengaluru (Option B)",
    badge: "Central Bengaluru · 20 GBA Wards · 14,376 Corridors · K-GIS Verified",
    origin: "W11 Cheluvadi Palya / City Market",
    destination: "Victoria Hospital",
    totalWards: 20,
    totalCorridors: 14376,
    totalPois: 55,
    bbox: "[77.515, 12.905, 77.645, 13.015]",
    gzSize: "313.25 KB",
    litSummary: "12,042 official_gis · 1,775 osm_tag · 559 assumed_transit",
    stepSummary: "13,440 highway_proxy · 157 osm_tag · 779 assumed_transit",
    floodSummary: "195/216 flyovers dry · 170/170 underpasses flood Tier 1–2",
    gateId: "C_770_Kanakapura_Road",
    gateTag: "DYNAMIC_5OF5_GATE",
    livePreviewTitle: "C_770_Kanakapura_Road · Waterlogging",
    presets: [
      {
        label: "City Market → Victoria",
        origin: "W11 Cheluvadi Palya / City Market",
        destination: "Victoria Hospital",
      },
      {
        label: "Jayanagar → St. John's",
        origin: "National College Jayanagar (S5)",
        destination: "St. John's Medical College Hospital",
      },
      {
        label: "Kanakapura → Jayadeva",
        origin: "Kanakapura Rd (C_770)",
        destination: "Sri Jayadeva Institute of Cardiology",
      },
    ],
    hospitals: [
      { name: "Victoria Hospital", erCap: 217 },
      { name: "St. John's Medical College Hospital", erCap: 217 },
      { name: "Sanjay Gandhi Accident & Trauma Hospital", erCap: 217 },
      { name: "Sri Jayadeva Institute of Cardiology", erCap: 212 },
      { name: "Hosmat Hospital", erCap: 210 },
      { name: "Manipal Hospital Yeshwantpur", erCap: 210 },
      { name: "Sagar Hospitals", erCap: 205 },
      { name: "St. Marthas Hospital", erCap: 140 },
    ],
  },
  synthetic_pilot: {
    label: "Synthetic Pilot",
    badge: "Synthetic 6-Ward Pilot · 49 Corridors · 31 Nodes · Exact Parity",
    origin: "W3 Riverfront Low-Ward",
    destination: "Central Trauma & 108 ER",
    totalWards: 6,
    totalCorridors: 49,
    totalPois: 6,
    bbox: "[74.215, 16.684, 74.265, 16.718]",
    gzSize: "2.13 KB",
    litSummary: "0 official_gis · 23 osm_tag · 26 assumed_transit",
    stepSummary: "0 highway_proxy · 23 osm_tag · 26 assumed_transit",
    floodSummary: "Controlled textbook tiers · S8 gated via 5-of-5 quorum",
    gateId: "S8_South_Underpass",
    gateTag: "S8_5OF5_GATE",
    livePreviewTitle: "S8_South_Underpass · Caution",
    presets: [
      {
        label: "W3 → Central ER",
        origin: "W3 Riverfront Low-Ward",
        destination: "Central Trauma & 108 ER",
      },
      {
        label: "W1 → Central ER",
        origin: "W1 North-West Ward",
        destination: "Central Trauma & 108 ER",
      },
      {
        label: "W6 → East Clinic",
        origin: "W6 South-East Outer Ward",
        destination: "East Riverfront Clinic",
      },
    ],
    hospitals: [
      { name: "Central Trauma & 108 ER", erCap: 120 },
      { name: "East Riverfront Clinic", erCap: 60 },
    ],
  },
};

const EntryPreviewMap: React.FC<{ liveTitle: string; compact?: boolean }> = ({
  liveTitle,
  compact = false,
}) => (
  <div className="landing-map-frame" style={compact ? { height: 185 } : undefined}>
    <svg
      viewBox="0 10 760 515"
      preserveAspectRatio="xMidYMid slice"
      style={{ width: "100%", height: "100%", display: "block" }}
      role="img"
      aria-label="Preview map of calm well-lit route from Start to Metro Gate 1"
    >
      <rect x="-420" y="-120" width="1500" height="1220" fill="#F4F0E6" />
      <path d="M 155 150 Q 225 110 295 165 Q 320 225 255 245 Q 175 255 155 150 Z" fill="#DDE6DC" />
      <path d="M 480 60 Q 590 45 630 115 Q 570 155 495 125 Z" fill="#DDE6DC" />
      <path d="M 55 260 Q 125 255 140 315 Q 90 345 45 310 Z" fill="#E3EAE1" />
      <path
        d="M -420 65 C -220 135, -140 70, -20 95 C 120 120, 210 35, 360 75 C 500 112, 620 40, 960 110"
        fill="none"
        stroke="#D2E0E3"
        strokeWidth="30"
        strokeLinecap="round"
        opacity="0.88"
      />
      <path
        d="M -420 65 C -220 135, -140 70, -20 95 C 120 120, 210 35, 360 75 C 500 112, 620 40, 960 110"
        fill="none"
        stroke="#C0D3D8"
        strokeWidth="1.2"
        strokeDasharray="10 8"
        opacity="0.72"
      />
      <g fill="#EAE4D7" stroke="#DFD8C8" strokeWidth="1">
        <rect x="42" y="160" width="52" height="36" rx="3" />
        <rect x="102" y="168" width="38" height="28" rx="3" />
        <rect x="330" y="135" width="46" height="30" rx="3" />
        <rect x="386" y="128" width="54" height="38" rx="3" />
        <rect x="335" y="182" width="40" height="28" rx="3" />
        <rect x="180" y="325" width="44" height="30" rx="3" />
        <rect x="234" y="328" width="52" height="26" rx="3" />
        <rect x="318" y="330" width="60" height="34" rx="3" />
        <rect x="458" y="255" width="58" height="36" rx="3" />
        <rect x="525" y="248" width="44" height="30" rx="3" />
        <rect x="598" y="305" width="64" height="42" rx="3" />
        <rect x="420" y="365" width="76" height="32" rx="3" />
      </g>
      <g stroke="#FFFFFF" strokeWidth="4.5" fill="none" strokeLinecap="round">
        <path d="M -420 390 L 980 390" />
        <path d="M -420 310 L 980 285" />
        <path d="M -420 225 L 980 215" />
        <path d="M 150 -120 L 150 1050" />
        <path d="M 305 -120 L 305 1050" />
        <path d="M 445 -120 L 445 1050" />
        <path d="M 600 -120 L 600 1050" />
      </g>
      <g stroke="#DFD8C8" strokeWidth="1" fill="none">
        <path d="M -420 390 L 980 390" />
        <path d="M -420 310 L 980 285" />
        <path d="M -420 225 L 980 215" />
        <path d="M 150 -120 L 150 1050" />
        <path d="M 305 -120 L 305 1050" />
        <path d="M 445 -120 L 445 1050" />
        <path d="M 600 -120 L 600 1050" />
      </g>
      <g
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontSize="10.5"
        fill="#7D7B72"
        fontWeight="600"
        letterSpacing="0.06em"
      >
        <text x="188" y="198" fill="#5D7466">
          WILLOW PARK
        </text>
        <text x="515" y="102" fill="#5D7466">
          NORTH GARDEN
        </text>
        <text x="235" y="408">MAPLE LANE</text>
        <text x="360" y="208">OAK LANE</text>
        <text x="515" y="375">CENTRAL AVENUE</text>
        <text x="615" y="75" fill="#6D868B" fontStyle="italic" fontWeight="500">
          Quiet River
        </text>
      </g>
      <path
        d="M 80 390 L 180 360 L 290 265 L 430 235 L 555 180 L 680 140"
        fill="none"
        stroke="#B86B35"
        strokeWidth="2.2"
        opacity="0.32"
      />
      <path
        d="M 80 390 C 145 390, 175 340, 245 330 L 385 305 C 455 290, 485 235, 555 205 L 680 140"
        fill="none"
        stroke="#0F766E"
        strokeWidth="2.2"
        opacity="0.32"
      />
      <path
        d="M 80 390 L 220 390 C 310 390, 350 385, 420 355 L 560 285 C 630 245, 650 185, 680 140"
        fill="none"
        stroke="#1E3A5F"
        strokeWidth="2.2"
        opacity="0.32"
      />
      <path
        d="M 80 390 C 130 390, 150 310, 210 310 L 310 310 C 360 310, 380 220, 440 220 L 540 220 C 590 220, 610 150, 680 140"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.92"
      />
      <path
        d="M 80 390 C 130 390, 150 310, 210 310 L 310 310 C 360 310, 380 220, 440 220 L 540 220 C 590 220, 610 150, 680 140"
        fill="none"
        stroke="#2C5E4F"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="route-dash"
      />
      <g transform="translate(80, 390)">
        <circle r="13" fill="#2C5E4F" opacity="0.18" />
        <circle r="7.5" fill="#FCFBF8" stroke="#2C5E4F" strokeWidth="3" />
      </g>
      <g transform="translate(46, 356)">
        <rect x="4" y="-12" width="54" height="19" rx="9.5" fill="#FCFBF8" stroke="#D4CCBC" strokeWidth="1" />
        <text x="31" y="1" textAnchor="middle" fontSize="10" fontWeight="600" fill="#252726">
          Start
        </text>
      </g>
      <g transform="translate(680, 140)">
        <circle r="14" fill="#252726" opacity="0.14" />
        <circle r="8.5" fill="#252726" stroke="#FCFBF8" strokeWidth="2.5" />
      </g>
      <g transform="translate(636, 114)">
        <rect x="0" y="-12" width="88" height="19" rx="9.5" fill="#FCFBF8" stroke="#D4CCBC" strokeWidth="1" />
        <text x="44" y="1" textAnchor="middle" fontSize="10" fontWeight="600" fill="#252726">
          Metro Gate 1
        </text>
      </g>
    </svg>

    <div className="landing-map-livebar">
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 999,
            background: "var(--accent-terracotta)",
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: "var(--text-primary)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {liveTitle}
        </span>
      </div>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--accent-sage)", flexShrink: 0 }}>
        Live preview
      </span>
    </div>
  </div>
);

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { setCityId } = useApp();

  const selectedCity = "bengaluru" as const;
  const cfg = CITY_ENTRY[selectedCity];

  const [origin, setOrigin] = useState(cfg.origin);
  const [destination, setDestination] = useState(cfg.destination);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobilePreviewOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleOpenConsole = (e: React.FormEvent) => {
    e.preventDefault();
    setCityId(selectedCity as CityId);
    navigate(
      `/console?city=bengaluru&from=${encodeURIComponent(origin.trim() || cfg.origin)}&to=${encodeURIComponent(
        destination.trim() || cfg.destination
      )}`
    );
  };

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const renderCardBody = (compact = false) => (
    <section className="landing-card" aria-label="Trip planner">
      <div
        className="landing-header"
        style={compact ? { padding: "18px 14px 12px" } : undefined}
      >
        <h1
          className="drop-title"
          style={compact ? { fontSize: "1.75rem" } : undefined}
        >
          Path <span>Rakshak</span>
        </h1>
        <h2
          className="serif-title"
          style={{
            fontSize: compact ? "1.25rem" : "clamp(1.5rem, 3vw, 1.9rem)",
            fontWeight: 500,
            letterSpacing: "-0.02em",
            margin: "2px 0 0",
            color: "var(--text-primary)",
          }}
        >
          Your safe way home
        </h2>
        <p className="landing-subtitle">
          A calm, uncluttered planner built for everyday walks and evening commutes.
        </p>
        <div className="landing-badges">
          <span className="landing-city-badge">
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                background: "var(--accent-sage)",
              }}
            />
            {compact
              ? `${cfg.label} · ${cfg.totalCorridors.toLocaleString()} corridors`
              : cfg.badge}
          </span>
          {!compact && <span className="landing-sim-badge">SIMULATED Overlays · 0B PII</span>}
        </div>
      </div>

      <div
        className="landing-body"
        style={compact ? { padding: "12px 12px 14px", gap: 10 } : undefined}
      >
        <EntryPreviewMap liveTitle={cfg.livePreviewTitle} compact={compact} />

        <form onSubmit={handleOpenConsole}>
          <div className="landing-input-well">
            <div className="landing-input-row">
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  border: "2.5px solid var(--accent-sage)",
                  background: "var(--bg-ambient)",
                  flexShrink: 0,
                }}
              />
              <input
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                maxLength={80}
                aria-label="Starting spot"
                placeholder="Starting spot"
              />
            </div>
            <div className="landing-input-row">
              <span
                aria-hidden="true"
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  background: "var(--text-primary)",
                  flexShrink: 0,
                }}
              />
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                maxLength={80}
                aria-label="Destination"
                placeholder="Where are you headed?"
              />
            </div>
            <button
              type="button"
              onClick={handleSwap}
              className="landing-swap-btn"
              aria-label="Swap start and destination"
              title="Swap start and destination"
            >
              <ArrowUpDown size={13} />
            </button>
          </div>

          <div className="landing-chips" aria-label="Suggested routes">
            {cfg.presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className="landing-chip"
                onClick={() => {
                  setOrigin(p.origin);
                  setDestination(p.destination);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button type="submit" className="landing-cta">
            <span>Show Routes &amp; Directions</span>
            <ArrowRight size={15} />
          </button>
        </form>

        <div className="landing-snapshot">
          <button
            type="button"
            className="landing-snapshot-toggle"
            aria-expanded={snapshotOpen}
            onClick={() => setSnapshotOpen((v) => !v)}
          >
            <span>Verified Dataset Snapshot · {cfg.label}</span>
            <ChevronDown
              size={14}
              style={{
                color: "var(--text-secondary)",
                transform: snapshotOpen ? "rotate(180deg)" : "none",
                transition: "transform 150ms ease",
              }}
            />
          </button>

          {snapshotOpen && (
            <div className="landing-snapshot-body">
              <div className="landing-stat-grid">
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{cfg.totalWards}</div>
                  <div style={{ fontSize: 9.5, color: "var(--text-secondary)" }}>Wards</div>
                </div>
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {cfg.totalCorridors.toLocaleString()}
                  </div>
                  <div style={{ fontSize: 9.5, color: "var(--text-secondary)" }}>Corridors</div>
                </div>
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{cfg.totalPois}</div>
                  <div style={{ fontSize: 9.5, color: "var(--text-secondary)" }}>POIs</div>
                </div>
              </div>

              <div className="landing-snapshot-card">
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>BBox:</strong>{" "}
                  <span className="mono">{cfg.bbox}</span> ·{" "}
                  <strong style={{ color: "var(--text-primary)" }}>gz:</strong> {cfg.gzSize}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Lit source:</strong>{" "}
                  {cfg.litSummary}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Step source:</strong>{" "}
                  {cfg.stepSummary}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Flood physics:</strong>{" "}
                  {cfg.floodSummary}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>5-of-5 Gate:</strong>{" "}
                  <span className="mono" style={{ color: "var(--accent-terracotta)" }}>
                    {cfg.gateId}
                  </span>{" "}
                  ({cfg.gateTag})
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "var(--text-secondary)",
                    marginBottom: 6,
                  }}
                >
                  Verified ER Hospitals (tap to set destination)
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {cfg.hospitals.map((h) => (
                    <button
                      key={h.name}
                      type="button"
                      className="landing-hospital-btn"
                      onClick={() => setDestination(h.name)}
                    >
                      {h.name} · ER {h.erCap}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );

  return (
    <div className="landing-shell">
      <div className="landing-wash" aria-hidden="true" />

      <header className="landing-topbar">
        <div className="landing-topbar-inner">
          <Link to="/" className="landing-brand" aria-label="Path Rakshak home">
            <span className="landing-brand-mark" aria-hidden="true">
              <Shield size={16} />
            </span>
            <div>
              <div className="serif-title" style={{ fontWeight: 500, fontSize: 18, lineHeight: 1.15 }}>
                Path Rakshak
              </div>
              <div className="landing-brand-sub">
                Everyday safe walking &amp; resilience · 0B PII
              </div>
            </div>
          </Link>

          <div className="landing-actions">
            <div className="landing-city-toggle" role="status" aria-label="Active city">
              <span className="landing-city-btn active">Bengaluru</span>
            </div>

            <Link to="/benchmarks" className="landing-top-btn sage">
              <Database size={13} />
              <span>Data &amp; API</span>
            </Link>

            <button
              type="button"
              className="landing-top-btn"
              onClick={() => setMobilePreviewOpen(true)}
            >
              <Smartphone size={14} />
              <span>Mobile Preview</span>
            </button>
          </div>
        </div>
      </header>

      <main className="landing-main">{renderCardBody(false)}</main>

      {mobilePreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile phone preview"
          className="landing-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobilePreviewOpen(false);
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className="landing-top-btn"
              onClick={() => setMobilePreviewOpen(false)}
            >
              <X size={14} />
              <span>Close Phone Preview</span>
            </button>
            <div className="landing-phone-frame">
              <div className="landing-phone-screen">{renderCardBody(true)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
