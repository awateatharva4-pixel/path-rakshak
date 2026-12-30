import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  ChevronDown,
  Database,
  Shield,
  Smartphone,
  X,
} from "lucide-react";
import { useApp } from "../state/AppContext";

interface HospitalEntry {
  id: string;
  name: string;
  erCap: number;
}

interface PresetTrip {
  label: string;
  originLabel: string;
  originId: string;
  destinationLabel: string;
  destinationId: string;
}

const BENGALURU_ENTRY = {
  label: "Bengaluru",
  badge: "Central Bengaluru · 20 areas · 14,376 streets · City & OSM data",
  defaultOriginLabel: "Cheluvadi Palya (City Market)",
  defaultOriginId: "W11",
  defaultDestinationLabel: "Victoria Hospital",
  defaultDestinationId: "H1_Victoria_Hospital",
  totalWards: 20,
  totalCorridors: 14376,
  totalPois: 55,
  bbox: "[77.515, 12.905, 77.645, 13.015]",
  litSummary: "12,042 City survey · 1,775 OSM tags · 559 bus/metro rules",
  stepSummary: "13,440 road-type estimates · 157 OSM tags · 779 bus/metro rules",
  floodSummary: "195/216 flyovers stay open · 170/170 underpasses flood first",
  livePreviewTitle: "Kanakapura Road · Practice flood example",
  presets: [
    {
      label: "City Market → Victoria",
      originLabel: "Cheluvadi Palya (City Market)",
      originId: "W11",
      destinationLabel: "Victoria Hospital",
      destinationId: "H1_Victoria_Hospital",
    },
    {
      label: "Jayanagar → St. John's",
      originLabel: "Jayanagar Zone",
      originId: "W18",
      destinationLabel: "St. John's Medical College Hospital",
      destinationId: "H2_St_John_s_Medical_Coll",
    },
    {
      label: "Sarakki → Jayadeva",
      originLabel: "Sarakki Zone",
      originId: "W20",
      destinationLabel: "Sri Jayadeva Institute of Cardiology",
      destinationId: "H4_Sri_Jayadeva_Institute",
    },
  ] as PresetTrip[],
  hospitals: [
    { id: "H1_Victoria_Hospital", name: "Victoria Hospital", erCap: 217 },
    { id: "H2_St_John_s_Medical_Coll", name: "St. John's Medical College Hospital", erCap: 217 },
    { id: "H3_Sanjay_Gandhi_Accident", name: "Sanjay Gandhi Accident and Trauma Hospital", erCap: 217 },
    { id: "H4_Sri_Jayadeva_Institute", name: "Sri Jayadeva Institute of Cardiology", erCap: 212 },
    { id: "H5_Hosmat_Hospital", name: "Hosmat Hospital", erCap: 210 },
    { id: "H6_Manipal_Hospital_Yeshw", name: "Manipal Hospital Yeshwantpur", erCap: 210 },
    { id: "H10_Sagar_Hospitals", name: "Sagar Hospitals", erCap: 205 },
    { id: "H14_St_Marthas_Hospital", name: "St. Martha's Hospital", erCap: 140 },
  ] as HospitalEntry[],
};

const EntryPreviewMap: React.FC<{ liveTitle: string; compact?: boolean }> = ({
  liveTitle,
  compact = false,
}) => (
  <div className="landing-map-frame" style={compact ? { height: 150 } : undefined}>
    <svg
      viewBox="0 0 760 280"
      preserveAspectRatio="xMidYMid meet"
      style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }}
      role="img"
      aria-label="Sample illustration of a calm well-lit walking route avoiding flooded roads"
    >
      <rect x="-600" y="-260" width="1960" height="820" fill="#F4F0E6" />
      <path d="M 155 72 Q 225 48 295 80 Q 320 116 255 128 Q 175 134 155 72 Z" fill="#DDE6DC" />
      <path d="M 476 22 Q 586 12 624 54 Q 566 78 492 62 Z" fill="#DDE6DC" />
      <path d="M 55 136 Q 125 132 140 168 Q 90 186 45 164 Z" fill="#E3EAE1" />
      <path
        d="M -600 44 C -240 20, -120 26, 40 56 C 130 22, 250 38, 370 52 C 480 12, 620 34, 700 44 C 790 22, 1020 56, 1360 32"
        fill="none"
        stroke="#D2E0E3"
        strokeWidth="22"
        strokeLinecap="round"
        opacity="0.9"
      />
      <g fill="#EAE4D7" stroke="#DFD8C8" strokeWidth="1">
        <rect x="42" y="76" width="52" height="22" rx="3" />
        <rect x="102" y="82" width="38" height="18" rx="3" />
        <rect x="330" y="64" width="46" height="18" rx="3" />
        <rect x="386" y="60" width="54" height="22" rx="3" />
        <rect x="335" y="90" width="40" height="16" rx="3" />
        <rect x="180" y="162" width="44" height="18" rx="3" />
        <rect x="234" y="164" width="52" height="16" rx="3" />
        <rect x="318" y="165" width="60" height="20" rx="3" />
        <rect x="458" y="132" width="58" height="22" rx="3" />
        <rect x="525" y="128" width="44" height="18" rx="3" />
        <rect x="598" y="156" width="64" height="24" rx="3" />
      </g>
      <g stroke="#FFFFFF" strokeWidth="4.5" fill="none" strokeLinecap="round">
        <path d="M -600 194 L 1360 194" />
        <path d="M -600 156 L 1360 136" />
        <path d="M -600 110 L 1360 100" />
        <path d="M 150 -260 L 150 560" />
        <path d="M 305 -260 L 305 560" />
        <path d="M 445 -260 L 445 560" />
        <path d="M 600 -260 L 600 560" />
      </g>
      <g stroke="#DFD8C8" strokeWidth="1" fill="none">
        <path d="M -600 194 L 1360 194" />
        <path d="M -600 156 L 1360 136" />
        <path d="M -600 110 L 1360 100" />
        <path d="M 150 -260 L 150 560" />
        <path d="M 305 -260 L 305 560" />
        <path d="M 445 -260 L 445 560" />
        <path d="M 600 -260 L 600 560" />
      </g>
      <g
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontSize="13.5"
        fill="#4E514D"
        fontWeight="600"
        letterSpacing="0.04em"
      >
        <text x="182" y="102" fill="#374F41">
          PARK
        </text>
        <text x="502" y="54" fill="#374F41">
          GARDEN
        </text>
        <text x="235" y="188">MAIN STREET</text>
        <text x="355" y="100">LIT LANE</text>
        <text x="510" y="178">BUS CORRIDOR</text>
        <text x="390" y="34" fill="#3A555B" fontStyle="italic" fontWeight="500">
          Canal
        </text>
      </g>
      {/* Muted alternate routes */}
      <path
        d="M 88 194 L 185 176 L 295 130 L 430 116 L 555 90 L 672 74"
        fill="none"
        stroke="#B8B0A2"
        strokeWidth="2.2"
        strokeDasharray="6 6"
        opacity="0.7"
      />
      <path
        d="M 88 194 L 220 194 C 310 194, 350 190, 420 176 L 560 144 C 625 124, 645 94, 672 74"
        fill="none"
        stroke="#B8B0A2"
        strokeWidth="2.2"
        strokeDasharray="3 5"
        opacity="0.7"
      />
      {/* Highlighted calm route */}
      <path
        d="M 88 194 C 130 194, 150 154, 210 154 L 310 154 C 360 154, 380 112, 440 112 L 540 112 C 588 112, 608 80, 672 74"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="7.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.95"
      />
      <path
        d="M 88 194 C 130 194, 150 154, 210 154 L 310 154 C 360 154, 380 112, 440 112 L 540 112 C 588 112, 608 80, 672 74"
        fill="none"
        stroke="#2C5E4F"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="route-dash"
      />
      <g transform="translate(88, 194)">
        <circle r="14" fill="#2C5E4F" opacity="0.18" />
        <circle r="8" fill="#FCFBF8" stroke="#2C5E4F" strokeWidth="3" />
      </g>
      <g transform="translate(56, 166)">
        <rect x="0" y="-14" width="64" height="22" rx="11" fill="#FCFBF8" stroke="#8C8577" strokeWidth="1.2" />
        <text x="32" y="1.5" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#252726">
          Start
        </text>
      </g>
      <g transform="translate(672, 74)">
        <circle r="14" fill="#252726" opacity="0.14" />
        <circle r="8.5" fill="#252726" stroke="#FCFBF8" strokeWidth="2.5" />
      </g>
      <g transform="translate(612, 46)">
        <rect x="0" y="-14" width="112" height="22" rx="11" fill="#FCFBF8" stroke="#8C8577" strokeWidth="1.2" />
        <text x="56" y="1.5" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#252726">
          Hospital (B)
        </text>
      </g>
    </svg>

    <div className="landing-map-livebar">
      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        <AlertTriangle
          size={13}
          aria-hidden="true"
          style={{ color: "var(--accent-terracotta-text, #8f4e1f)", flexShrink: 0 }}
        />
        <span
          style={{
            fontSize: 12,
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
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--accent-sage)",
          flexShrink: 0,
        }}
      >
        Sample style
      </span>
    </div>
  </div>
);

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { setCityId } = useApp();

  const cfg = BENGALURU_ENTRY;

  const [origin, setOrigin] = useState(cfg.defaultOriginLabel);
  const [originId, setOriginId] = useState<string | null>(null);
  const [destination, setDestination] = useState(cfg.defaultDestinationLabel);
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [pickedHospitalMsg, setPickedHospitalMsg] = useState("");
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  const previewOpenerRef = useRef<HTMLButtonElement | null>(null);
  const previewCloseRef = useRef<HTMLButtonElement | null>(null);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!mobilePreviewOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        previewOpenerRef.current?.focus();
      }
      return;
    }
    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    queueMicrotask(() => previewCloseRef.current?.focus());

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobilePreviewOpen(false);
        return;
      }
      if (e.key === "Tab" && previewDialogRef.current) {
        const focusable = Array.from(
          previewDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobilePreviewOpen]);

  const handleOpenConsole = (e: React.FormEvent) => {
    e.preventDefault();
    setCityId("bengaluru");
    // Only trigger custom_od when the user explicitly picked a preset chip or hospital;
    // otherwise open the instant pre-baked Bengaluru city_sweep preset!
    if (originId && destinationId) {
      navigate(
        `/console?city=bengaluru&from=${encodeURIComponent(originId)}&to=${encodeURIComponent(
          destinationId
        )}`
      );
      return;
    }
    if (destinationId) {
      navigate(
        `/console?city=bengaluru&from=${encodeURIComponent("W1")}&to=${encodeURIComponent(
          destinationId
        )}`
      );
      return;
    }
    navigate("/console?city=bengaluru");
  };

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
    setOriginId(null);
    setDestinationId(null);
    setActiveChip(null);
  };

  const renderCardBody = (compact = false) => (
    <section className="landing-card" aria-label="Trip planner">
      <div
        className="landing-header"
        style={compact ? { padding: "14px 12px 10px" } : undefined}
      >
        {compact ? (
          <h2 className="serif-title" style={{ fontSize: "1.45rem", margin: 0, fontWeight: 600 }}>
            Path Rakshak
          </h2>
        ) : (
          <h1 className="drop-title serif-title">
            Path <span>Rakshak</span>
          </h1>
        )}
        <p className="landing-subtitle">
          Calm, safe routes to hospitals, schools, and markets — on everyday walks or during heavy floods.
        </p>
        <div className="landing-badges">
          <span className="landing-city-badge">
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                background: "var(--accent-sage)",
              }}
            />
            {compact ? `${cfg.label} · 14,376 streets` : cfg.badge}
          </span>
          {!compact && <span className="landing-sim-badge">Practice Mode · Private</span>}
        </div>
      </div>

      <div
        className="landing-body"
        style={compact ? { padding: "10px 10px 12px", gap: 8 } : undefined}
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
              <span className="landing-input-tag">From</span>
              <input
                type="text"
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value);
                  setOriginId(null);
                  setActiveChip(null);
                }}
                maxLength={80}
                aria-label="Starting neighborhood"
                placeholder="Starting neighborhood"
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
              <span className="landing-input-tag">To</span>
              <input
                type="text"
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  setDestinationId(null);
                  setActiveChip(null);
                }}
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
              <ArrowUpDown size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="landing-chips" role="group" aria-label="Suggested routes">
            {cfg.presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`landing-chip${activeChip === p.label ? " is-active" : ""}`}
                onClick={() => {
                  setOrigin(p.originLabel);
                  setOriginId(p.originId);
                  setDestination(p.destinationLabel);
                  setDestinationId(p.destinationId);
                  setActiveChip(p.label);
                  setPickedHospitalMsg("");
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button type="submit" className="landing-cta">
            <span>Show Routes &amp; Directions</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </form>

        <div className="landing-snapshot">
          <button
            type="button"
            className="landing-snapshot-toggle"
            aria-expanded={snapshotOpen}
            aria-controls={compact ? "landing-snap-compact" : "landing-snap-main"}
            onClick={() => setSnapshotOpen((v) => !v)}
          >
            <span>About this Bengaluru map</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`landing-chevron${snapshotOpen ? " is-open" : ""}`}
            />
          </button>

          {snapshotOpen && (
            <div
              id={compact ? "landing-snap-compact" : "landing-snap-main"}
              className="landing-snapshot-body"
            >
              <div className="landing-stat-grid">
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{cfg.totalWards}</div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Areas</div>
                </div>
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {cfg.totalCorridors.toLocaleString()}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Streets</div>
                </div>
                <div className="landing-stat-cell">
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{cfg.totalPois}</div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Key places</div>
                </div>
              </div>

              <div className="landing-snapshot-card">
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Lighting data:</strong>{" "}
                  {cfg.litSummary}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Step-free data:</strong>{" "}
                  {cfg.stepSummary}
                </div>
                <div>
                  <strong style={{ color: "var(--text-primary)" }}>Flood model:</strong>{" "}
                  {cfg.floodSummary}
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
                  Bounds: <span className="mono">{cfg.bbox}</span> · Most step-free tags are estimated from road type (0.78% mapped on street).
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "var(--text-secondary)",
                    marginBottom: 6,
                  }}
                >
                  Major Hospitals (tap to set destination)
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {cfg.hospitals.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      className={`landing-hospital-btn${destinationId === h.id ? " is-active" : ""}`}
                      onClick={() => {
                        setDestination(h.name);
                        setDestinationId(h.id);
                        setActiveChip(null);
                        setPickedHospitalMsg(`Destination set to ${h.name}. Tap "Show Routes & Directions" above.`);
                      }}
                    >
                      {h.name}
                    </button>
                  ))}
                </div>
                {pickedHospitalMsg && (
                  <div
                    role="status"
                    aria-live="polite"
                    style={{
                      marginTop: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--accent-sage)",
                    }}
                  >
                    {pickedHospitalMsg}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );

  return (
    <div className="landing-shell">
      <a href="#landing-main" className="skip-link">
        Skip to content
      </a>
      <div className="landing-wash" aria-hidden="true" />

      <header className="landing-topbar">
        <div className="landing-topbar-inner">
          <Link to="/" className="landing-brand" aria-label="Path Rakshak home">
            <span className="landing-brand-mark" aria-hidden="true">
              <Shield size={16} />
            </span>
            <div>
              <div className="serif-title" style={{ fontWeight: 600, fontSize: 18, lineHeight: 1.15 }}>
                Path Rakshak
              </div>
              <div className="landing-brand-sub">
                Safe walking &amp; emergency routes · Private
              </div>
            </div>
          </Link>

          <div className="landing-actions">
            <span className="landing-city-pill" aria-label="City: Bengaluru">
              Bengaluru
            </span>

            <Link to="/benchmarks" className="landing-top-btn sage">
              <Database size={13} aria-hidden="true" />
              <span>How It Works</span>
            </Link>

            <button
              ref={previewOpenerRef}
              type="button"
              className="landing-top-btn desktop-preview-trigger"
              onClick={() => setMobilePreviewOpen(true)}
            >
              <Smartphone size={14} aria-hidden="true" />
              <span>Mobile Preview</span>
            </button>
          </div>
        </div>
      </header>

      <main id="landing-main" tabIndex={-1} className="landing-main">
        {renderCardBody(false)}
      </main>

      {mobilePreviewOpen && (
        <div
          ref={previewDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile phone preview"
          className="landing-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobilePreviewOpen(false);
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <button
              ref={previewCloseRef}
              type="button"
              className="landing-top-btn"
              onClick={() => setMobilePreviewOpen(false)}
            >
              <X size={14} aria-hidden="true" />
              <span>Close Preview</span>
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
