import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpDown, Phone, Shield, X } from "lucide-react";
import { useApp } from "../state/AppContext";
import { cleanPoiName, cleanWardZoneName } from "../utils/plainLabels";

type TravelModeId = "walk" | "bike" | "scooty" | "car";

const VALID_TRAVEL_MODES: ReadonlySet<TravelModeId> = new Set([
  "walk",
  "bike",
  "scooty",
  "car",
]);

const TRAVEL_MODES: Array<{
  id: TravelModeId;
  label: string;
  cta: string;
  activeBg: string;
  activeInk: string;
}> = [
  {
    id: "walk",
    label: "Walk",
    cta: "Show Walking Routes",
    activeBg: "#0f5f42",
    activeInk: "#fffcec",
  },
  {
    id: "bike",
    label: "Motorbike",
    cta: "Show Motorbike Routes",
    activeBg: "#0f5f42",
    activeInk: "#fffcec",
  },
  {
    id: "scooty",
    label: "Scooty",
    cta: "Show Scooty Routes",
    activeBg: "#0f5f42",
    activeInk: "#fffcec",
  },
  {
    id: "car",
    label: "Car",
    cta: "Show Driving Routes",
    activeBg: "#eb6a00",
    activeInk: "#181b1e", // 5.43:1 AA contrast on #eb6a00
  },
];

interface SuggestionItem {
  id: string;
  label: string;
}

const FALLBACK_WARDS: SuggestionItem[] = [
  { id: "W1", label: "Sagayapuram" },
  { id: "W2", label: "Subbayanapalya" },
  { id: "W3", label: "Kempegowda Layout" },
  { id: "W4", label: "Gayathri Nagara" },
  { id: "W5", label: "Ramaswamy Palya" },
  { id: "W6", label: "Swatantra Palya" },
  { id: "W7", label: "Shivajinagar" },
  { id: "W8", label: "Dr Rajkumar" },
  { id: "W9", label: "Jogpalya" },
  { id: "W10", label: "Anubhava Nagara" },
  { id: "W11", label: "Cheluvadi Palya" },
  { id: "W12", label: "Bapuji Nagara" },
  { id: "W13", label: "Ambedkarnagar" },
  { id: "W14", label: "Venkat Reddy Nagara" },
  { id: "W15", label: "Thyagarajnagar" },
  { id: "W16", label: "Jakkasandra" },
  { id: "W17", label: "Ittamadu" },
  { id: "W18", label: "Jayanagar" },
  { id: "W19", label: "BTM Layout" },
  { id: "W20", label: "Sarakki" },
];

const FALLBACK_HOSPITALS: SuggestionItem[] = [
  { id: "H1_Victoria_Hospital", label: "Victoria Hospital" },
  { id: "H2_St_John_s_Medical_Coll", label: "St. John's Medical College Hospital" },
  { id: "H3_Sanjay_Gandhi_Accident", label: "Sanjay Gandhi Accident and Trauma Hospital" },
  { id: "H4_Sri_Jayadeva_Institute", label: "Sri Jayadeva Institute of Cardiology" },
  { id: "H5_Hosmat_Hospital", label: "Hosmat Hospital" },
  { id: "H6_Manipal_Hospital_Yeshw", label: "Manipal Hospital Yeshwantpur" },
  { id: "H10_Sagar_Hospitals", label: "Sagar Hospitals" },
  { id: "H14_St_Marthas_Hospital", label: "St. Martha's Hospital" },
];

interface PresetTrip {
  label: string;
  originId: string;
  originLabel: string;
  destinationId: string;
  destinationLabel: string;
}

const PRESET_TRIPS: PresetTrip[] = [
  {
    label: "Cheluvadi Palya → Victoria",
    originId: "W11",
    originLabel: "Cheluvadi Palya",
    destinationId: "H1_Victoria_Hospital",
    destinationLabel: "Victoria Hospital",
  },
  {
    label: "Jayanagar → St. John's",
    originId: "W18",
    originLabel: "Jayanagar",
    destinationId: "H2_St_John_s_Medical_Coll",
    destinationLabel: "St. John's Medical College Hospital",
  },
  {
    label: "Sarakki → Jayadeva",
    originId: "W20",
    originLabel: "Sarakki",
    destinationId: "H4_Sri_Jayadeva_Institute",
    destinationLabel: "Sri Jayadeva Institute of Cardiology",
  },
];

function readInitialTravelMode(): TravelModeId {
  try {
    const saved = window.sessionStorage.getItem("pr_travel_mode") as TravelModeId | null;
    if (saved && VALID_TRAVEL_MODES.has(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return "walk";
}

function saveTravelMode(mode: TravelModeId): void {
  try {
    window.sessionStorage.setItem("pr_travel_mode", mode);
  } catch {
    // Ignore storage errors
  }
}

function normalizeMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/&/g, "and")
    .replace(/[.,/()'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ModeGlyph: React.FC<{ mode: TravelModeId; color: string }> = ({ mode, color }) => {
  if (mode === "walk") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="13" cy="4.5" r="2" fill={color} stroke="none" />
        <path d="M9.5 11.5l2.5-3 3 2.5 2.5 1M12 8.5l-1 5 3.5 2.5 1 4.5M11 13.5l-3 6.5" />
      </svg>
    );
  }
  if (mode === "bike") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="5.5" cy="16.5" r="3" />
        <circle cx="18.5" cy="16.5" r="3" />
        <path d="M5.5 16.5l3.5-5.5h5l4.5 5.5M12.5 11l2-4h2.5M7.5 11h3" />
      </svg>
    );
  }
  if (mode === "scooty") {
    return (
      <svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="6.2" cy="16.8" r="2.6" />
        <circle cx="17.8" cy="16.8" r="2.6" />
        <path d="M4.2 14.2c1.2-1.8 4.4-2.2 6.8-1.4l2.4 3h2.2l-.8-7.5H12.8M14.8 8.3h2.6M8.8 16.5h6" />
      </svg>
    );
  }
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3zM6.8 12.5h10.4" />
    </svg>
  );
};

const EntryPreviewMap: React.FC<{
  origin: string;
  destination: string;
}> = ({ origin, destination }) => {
  const startLabel =
    origin.trim().length > 18
      ? `${origin.trim().slice(0, 17)}…`
      : origin.trim() || "Start";
  const destLabel =
    destination.trim().length > 20
      ? `${destination.trim().slice(0, 19)}…`
      : destination.trim() || "Victoria Hospital";

  const startPillW = Math.max(70, Math.min(156, startLabel.length * 6.8 + 22));
  const startPillX = Math.max(14, 112 - startPillW / 2);
  const destPillW = Math.max(106, Math.min(170, destLabel.length * 6.8 + 24));
  const destPillX = Math.min(746 - destPillW, Math.max(14, 628 - destPillW / 2));

  return (
    <div
      className="landing-map-frame"
      style={{
        height: 214,
        borderColor: "#dfd8cb",
        background: "#f5f1ea",
      }}
    >
      <svg
        viewBox="0 0 760 280"
        preserveAspectRatio="xMidYMid meet"
        style={{ width: "100%", height: "100%", display: "block" }}
        role="img"
        aria-label="Illustration of a calm well-lit Bengaluru route through Cubbon Park, Avenue Road, and KR Market toward Lalbagh and Victoria Hospital"
      >
        <rect width="760" height="280" fill="#f5f1ea" />
        {/* Parks */}
        <path
          d="M 162 60 Q 240 26 320 68 Q 348 118 268 134 Q 182 140 162 60 Z"
          fill="#d8e6d9"
        />
        <path
          d="M 526 28 Q 624 18 666 68 Q 612 102 544 80 Z"
          fill="#d8e6d9"
        />
        <path
          d="M 42 164 Q 112 154 128 206 Q 76 230 34 202 Z"
          fill="#e0ebe1"
        />
        {/* Water / canal */}
        <path
          d="M 0 38 C 130 74, 240 12, 396 46 C 546 76, 650 22, 760 54"
          fill="none"
          stroke="#cee1ea"
          strokeWidth="20"
          strokeLinecap="round"
          opacity="0.9"
        />
        {/* City blocks */}
        <g fill="#eae4d7" stroke="#dfd8cb" strokeWidth="1">
          <rect x="358" y="80" width="52" height="26" rx="3" />
          <rect x="420" y="74" width="58" height="32" rx="3" />
          <rect x="212" y="174" width="56" height="28" rx="3" />
          <rect x="282" y="178" width="62" height="24" rx="3" />
          <rect x="480" y="144" width="62" height="32" rx="3" />
          <rect x="556" y="140" width="46" height="28" rx="3" />
          <rect x="622" y="180" width="62" height="32" rx="3" />
        </g>
        {/* Streets */}
        <g stroke="#ffffff" strokeWidth="4.5" fill="none" strokeLinecap="round">
          <path d="M 0 206 L 760 206" />
          <path d="M 0 138 L 760 122" />
          <path d="M 0 82 L 760 76" />
          <path d="M 132 0 L 132 280" />
          <path d="M 336 0 L 336 280" />
          <path d="M 520 0 L 520 280" />
        </g>
        <g stroke="#dfd8cb" strokeWidth="1" fill="none">
          <path d="M 0 206 L 760 206" />
          <path d="M 0 138 L 760 122" />
          <path d="M 0 82 L 760 76" />
          <path d="M 132 0 L 132 280" />
          <path d="M 336 0 L 336 280" />
          <path d="M 520 0 L 520 280" />
        </g>
        {/* Bengaluru labels */}
        <g
          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
          fontSize="12.5"
          fill="#2f4d39"
          fontWeight="700"
          letterSpacing="0.05em"
        >
          <text x="196" y="92">
            CUBBON PARK
          </text>
          <text x="614" y="242">
            LALBAGH
          </text>
        </g>
        <g
          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
          fontSize="12"
          fill="#55595d"
          fontWeight="700"
          letterSpacing="0.05em"
        >
          <text x="344" y="124">
            AVENUE RD
          </text>
          <text x="164" y="226">
            KR MARKET
          </text>
        </g>
        {/* Muted alternate route */}
        <path
          d="M 112 206 L 266 206 C 358 206, 424 182, 504 148 L 628 84"
          fill="none"
          stroke="#6e7175"
          strokeWidth="2.4"
          strokeDasharray="6 6"
          opacity="0.65"
        />
        {/* Highlighted calm route */}
        <path
          d="M 112 206 C 174 206, 206 148, 276 148 L 372 148 C 430 148, 462 100, 520 100 L 628 84"
          fill="none"
          stroke="#ffffff"
          strokeWidth="7.5"
          strokeLinecap="round"
          opacity="0.95"
        />
        <path
          d="M 112 206 C 174 206, 206 148, 276 148 L 372 148 C 430 148, 462 100, 520 100 L 628 84"
          fill="none"
          stroke="#0f5f42"
          strokeWidth="4.2"
          strokeLinecap="round"
          className="route-dash"
        />
        {/* Start marker + clamped pill */}
        <g transform="translate(112, 206)">
          <circle r="14" fill="#0f5f42" opacity="0.18" />
          <circle r="8" fill="#fcfbf8" stroke="#0f5f42" strokeWidth="3.2" />
        </g>
        <g transform={`translate(${startPillX}, 230)`}>
          <rect
            x="0"
            y="0"
            width={startPillW}
            height="24"
            rx="12"
            fill="#ffffff"
            stroke="#c9c1b2"
            strokeWidth="1.2"
          />
          <text
            x={startPillW / 2}
            y="16"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#181b1e"
          >
            {startLabel}
          </text>
        </g>
        {/* Destination marker + clamped pill */}
        <g transform="translate(628, 84)">
          <circle r="14" fill="#181b1e" opacity="0.14" />
          <circle r="8.5" fill="#181b1e" stroke="#fcfbf8" strokeWidth="2.5" />
        </g>
        <g transform={`translate(${destPillX}, 40)`}>
          <rect
            x="0"
            y="0"
            width={destPillW}
            height="24"
            rx="12"
            fill="#ffffff"
            stroke="#c9c1b2"
            strokeWidth="1.2"
          />
          <text
            x={destPillW / 2}
            y="16"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#181b1e"
          >
            {destLabel}
          </text>
        </g>
      </svg>

      {/* Top-left city badge */}
      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          padding: "4px 10px",
          borderRadius: 999,
          background: "rgba(255,255,255,0.94)",
          border: "1px solid #dfd8cb",
          fontSize: 12,
          fontWeight: 700,
          color: "#181b1e",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <span
          aria-hidden="true"
          style={{ width: 7, height: 7, borderRadius: 999, background: "#0f5f42" }}
        />
        Bengaluru
      </div>

      {/* Top-right honest simulation badge */}
      <div
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          padding: "4px 10px",
          borderRadius: 999,
          background: "rgba(255,251,235,0.96)",
          border: "1px solid #f0cf65",
          fontSize: 12,
          fontWeight: 700,
          color: "#7a3b08",
          letterSpacing: "0.02em",
        }}
      >
        Simulated Preview
      </div>
    </div>
  );
};

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { baseMap, setCityId } = useApp();

  const [origin, setOrigin] = useState<string>("Cheluvadi Palya");
  const [originId, setOriginId] = useState<string | null>("W11");
  const [destination, setDestination] = useState<string>("Victoria Hospital");
  const [destinationId, setDestinationId] = useState<string | null>("H1_Victoria_Hospital");
  const [travelMode, setTravelMode] = useState<TravelModeId>(readInitialTravelMode);
  const [activePreset, setActivePreset] = useState<string>(PRESET_TRIPS[0].label);

  useEffect(() => {
    document.title = "Path Rakshak — Safe Bengaluru Routes";
  }, []);

  const wardSuggestions = useMemo<SuggestionItem[]>(() => {
    if (baseMap && baseMap.city_id === "bengaluru" && baseMap.wards.length > 0) {
      return baseMap.wards.map((w) => ({
        id: w.ward_id,
        label: cleanWardZoneName(w.ward_name),
      }));
    }
    return FALLBACK_WARDS;
  }, [baseMap]);

  const destinationSuggestions = useMemo<SuggestionItem[]>(() => {
    if (baseMap && baseMap.city_id === "bengaluru" && baseMap.pois.length > 0) {
      const seen = new Set<string>();
      const out: SuggestionItem[] = [];
      for (const p of baseMap.pois) {
        const label = cleanPoiName(p.poi_name);
        if (label && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          out.push({ id: p.poi_id, label });
        }
      }
      for (const w of baseMap.wards) {
        const label = cleanWardZoneName(w.ward_name);
        if (label && !seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          out.push({ id: w.ward_id, label });
        }
      }
      return out;
    }
    return [...FALLBACK_HOSPITALS, ...FALLBACK_WARDS];
  }, [baseMap]);

  const activeModeCfg =
    TRAVEL_MODES.find((m) => m.id === travelMode) ?? TRAVEL_MODES[0];

  const handleSelectMode = (mode: TravelModeId) => {
    setTravelMode(mode);
    saveTravelMode(mode);
  };

  const handleSwap = () => {
    setOrigin(destination);
    setDestination(origin);
    setOriginId(destinationId);
    setDestinationId(originId);
    setActivePreset("");
  };

  const resolveOriginParam = (raw: string): string => {
    if (originId) return originId;
    const norm = normalizeMatch(raw);
    const match = wardSuggestions.find(
      (w) => w.id.toLowerCase() === raw.toLowerCase() || normalizeMatch(w.label) === norm
    );
    return match ? match.id : raw;
  };

  const resolveDestinationParam = (raw: string): string => {
    if (destinationId) return destinationId;
    const norm = normalizeMatch(raw);
    const match = destinationSuggestions.find(
      (d) => d.id.toLowerCase() === raw.toLowerCase() || normalizeMatch(d.label) === norm
    );
    return match ? match.id : raw;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCityId("bengaluru");
    saveTravelMode(travelMode);

    const params = new URLSearchParams();
    params.set("city", "bengaluru");
    params.set("travel", travelMode);

    const trimmedOrigin = origin.trim();
    const trimmedDest = destination.trim();
    if (trimmedOrigin) {
      params.set("from", resolveOriginParam(trimmedOrigin));
    }
    if (trimmedDest) {
      params.set("to", resolveDestinationParam(trimmedDest));
    }

    navigate(`/console?${params.toString()}`);
  };

  return (
    <div
      className="landing-shell"
      style={{ background: "#fffcec" }}
    >
      {/* Scoped responsive rules so topbar & controls never overflow at 390x844 */}
      <style>{`
        .lp-topbar-inner {
          max-width: 1200px;
          margin: 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px 16px;
          flex-wrap: wrap;
        }
        .lp-nav {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
        }
        .lp-nav-link {
          color: #55595d;
          text-decoration: none;
          font-size: 13px;
          font-weight: 600;
          padding: 6px 2px;
          border-bottom: 2px solid transparent;
          white-space: nowrap;
        }
        .lp-nav-link:hover {
          color: #0f5f42;
        }
        .lp-nav-link.is-active {
          color: #0f5f42;
          border-bottom-color: #0f5f42;
        }
        .lp-sos-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          min-height: 36px;
          padding: 6px 12px;
          border-radius: 999px;
          background: #feecec;
          border: 1px solid #e5a9ab;
          color: #b51f24;
          font-size: 12.5px;
          font-weight: 700;
          text-decoration: none;
          white-space: nowrap;
        }
        .lp-info-btn {
          width: 36px;
          height: 36px;
          border-radius: 999px;
          background: #ffffff;
          border: 1px solid #dfd8cb;
          color: #55595d;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
          flex-shrink: 0;
        }
        .lp-mode-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 8px;
        }
        .lp-icon-btn {
          border: none;
          background: transparent;
          color: #55595d;
          cursor: pointer;
          padding: 4px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          min-width: 32px;
          min-height: 32px;
          flex-shrink: 0;
        }
        .lp-icon-btn:hover {
          background: #f1ede4;
          color: #181b1e;
        }
        .lp-swap-inline {
          width: 38px;
          height: 38px;
          border-radius: 999px;
          background: #ffffff;
          border: 1px solid #d4ccbc;
          color: #181b1e;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
        }
        .lp-swap-inline:hover {
          border-color: #0f5f42;
          color: #0f5f42;
        }
        .lp-footer-link {
          margin-top: 12px;
          font-size: 12px;
          font-weight: 600;
          color: #55595d;
          text-decoration: none;
          padding: 6px 10px;
          border-radius: 999px;
        }
        .lp-footer-link:hover {
          color: #0f5f42;
          text-decoration: underline;
        }
        @media (max-width: 640px) {
          .lp-topbar-inner {
            gap: 6px 8px;
          }
          .lp-nav {
            order: 3;
            width: 100%;
            gap: 4px 10px;
            justify-content: space-between;
            padding-top: 6px;
            border-top: 1px solid #eae4d7;
          }
          .lp-nav-link {
            font-size: 12px;
            min-height: 44px;
            display: inline-flex;
            align-items: center;
            padding: 6px 2px;
          }
          .lp-sos-pill,
          .lp-info-btn,
          .lp-swap-inline,
          .lp-icon-btn {
            min-height: 44px;
          }
          .lp-info-btn,
          .lp-swap-inline,
          .lp-icon-btn {
            min-width: 44px;
          }
          .lp-mode-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .lp-mode-btn {
            min-height: 44px !important;
          }
          .lp-card-pad {
            padding-left: 14px !important;
            padding-right: 14px !important;
          }
          .lp-footer-link {
            min-height: 44px;
            display: inline-flex;
            align-items: center;
          }
        }
      `}</style>

      <a href="#landing-main" className="skip-link">
        Skip to content
      </a>
      <div className="landing-wash" aria-hidden="true" />

      {/* Clean Slim Responsive Top Bar */}
      <header className="landing-topbar">
        <div className="lp-topbar-inner">
          <Link to="/" className="landing-brand" aria-label="Path Rakshak home">
            <span
              className="landing-brand-mark"
              aria-hidden="true"
              style={{ background: "#0f5f42" }}
            >
              <Shield size={17} />
            </span>
            <span
              style={{
                fontFamily: "'Newsreader', Georgia, serif",
                fontSize: 19,
                fontWeight: 600,
                color: "#181b1e",
                whiteSpace: "nowrap",
              }}
            >
              Path Rakshak
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="lp-nav">
            <Link to="/console" className="lp-nav-link">
              Live Map
            </Link>
            <Link to="/planner" className="lp-nav-link">
              Repairs
            </Link>
            <Link to="/reports" className="lp-nav-link">
              Reports
            </Link>
            <Link to="/safety" className="lp-nav-link">
              Safety
            </Link>
            <Link to="/benchmarks" className="lp-nav-link">
              Proof
            </Link>
            <Link to="/settings" className="lp-nav-link">
              Settings
            </Link>
          </nav>

          <div className="landing-actions">
            <Link to="/console?sos=1" className="lp-sos-pill" aria-label="Emergency SOS nearest hospital">
              <Phone size={13} aria-hidden="true" />
              <span>SOS</span>
            </Link>
            <Link
              to="/benchmarks"
              className="lp-info-btn"
              title="Data proof, benchmarks and API"
              aria-label="Data proof, benchmarks and API"
            >
              i
            </Link>
          </div>
        </div>
      </header>

      {/* Single Clean Centered Card */}
      <main id="landing-main" tabIndex={-1} className="landing-main">
        <section
          className="landing-card"
          aria-label="Bengaluru route planner"
          style={{
            maxWidth: 600,
            borderRadius: 26,
            boxShadow: "0 14px 38px rgba(37, 39, 38, 0.09)",
          }}
        >
          <div
            className="lp-card-pad"
            style={{ padding: "22px 24px 12px", textAlign: "center" }}
          >
            <h1
              className="drop-title"
              style={{
                margin: 0,
                fontSize: "clamp(1.95rem, 4vw, 2.35rem)",
                fontWeight: 700,
                color: "#181b1e",
              }}
            >
              Path <span style={{ color: "#0f5f42" }}>Rakshak</span>
            </h1>
            <p
              style={{
                margin: "4px 0 8px",
                fontFamily: "'Newsreader', Georgia, serif",
                fontSize: 20,
                color: "#181b1e",
              }}
            >
              Your safe way home in Bengaluru
            </p>
            <div className="landing-badges">
              <span className="landing-sim-badge" style={{ fontSize: 12 }}>
                Live Solver · Simulated Floods
              </span>
              <span
                className="landing-city-badge"
                style={{ color: "#0f5f42", borderColor: "rgba(15, 95, 66, 0.24)" }}
              >
                0B PII · Private
              </span>
            </div>
          </div>

          <div className="lp-card-pad" style={{ padding: "0 24px 12px" }}>
            <EntryPreviewMap origin={origin} destination={destination} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="lp-card-pad"
            style={{
              padding: "0 24px 22px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {/* Clean Input Well with Datalist Suggestions, Clear, and Non-Overlapping Swap */}
            <div
              style={{
                background: "#f1ede4",
                border: "1px solid #dfd8cb",
                borderRadius: 16,
                padding: 10,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1px solid #dfd8cb",
                    borderRadius: 12,
                    padding: "4px 8px 4px 12px",
                    minHeight: 44,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      border: "2.5px solid #0f5f42",
                      background: "#fffcec",
                      flexShrink: 0,
                    }}
                  />
                  <input
                    type="text"
                    list="blr-origin-suggestions"
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value);
                      setOriginId(null);
                      setActivePreset("");
                    }}
                    maxLength={80}
                    placeholder="Starting Bengaluru ward"
                    aria-label="Starting Bengaluru ward"
                    style={{
                      width: "100%",
                      border: "none",
                      outline: "none",
                      background: "transparent",
                      fontSize: 13.5,
                      fontWeight: 500,
                      color: "#181b1e",
                      minWidth: 0,
                    }}
                  />
                  {origin && (
                    <button
                      type="button"
                      className="lp-icon-btn"
                      onClick={() => {
                        setOrigin("");
                        setOriginId(null);
                        setActivePreset("");
                      }}
                      aria-label="Clear starting ward"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1px solid #dfd8cb",
                    borderRadius: 12,
                    padding: "4px 8px 4px 12px",
                    minHeight: 44,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      background: "#181b1e",
                      flexShrink: 0,
                    }}
                  />
                  <input
                    type="text"
                    list="blr-dest-suggestions"
                    value={destination}
                    onChange={(e) => {
                      setDestination(e.target.value);
                      setDestinationId(null);
                      setActivePreset("");
                    }}
                    maxLength={80}
                    placeholder="Hospital, school, market, or ward"
                    aria-label="Destination"
                    style={{
                      width: "100%",
                      border: "none",
                      outline: "none",
                      background: "transparent",
                      fontSize: 13.5,
                      fontWeight: 500,
                      color: "#181b1e",
                      minWidth: 0,
                    }}
                  />
                  {destination && (
                    <button
                      type="button"
                      className="lp-icon-btn"
                      onClick={() => {
                        setDestination("");
                        setDestinationId(null);
                        setActivePreset("");
                      }}
                      aria-label="Clear destination"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="lp-swap-inline"
                onClick={handleSwap}
                title="Swap start and destination"
                aria-label="Swap start and destination"
              >
                <ArrowUpDown size={15} aria-hidden="true" />
              </button>
            </div>

            <datalist id="blr-origin-suggestions">
              {wardSuggestions.map((w) => (
                <option key={w.id} value={w.label} />
              ))}
            </datalist>
            <datalist id="blr-dest-suggestions">
              {destinationSuggestions.map((d) => (
                <option key={d.id} value={d.label} />
              ))}
            </datalist>

            {/* Quick Bengaluru Preset Chips (replaces unsolicited GPS prompt) */}
            <div
              className="landing-chips"
              role="group"
              aria-label="Suggested Bengaluru routes"
              style={{ marginTop: 0 }}
            >
              {PRESET_TRIPS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`landing-chip${activePreset === p.label ? " is-active" : ""}`}
                  aria-pressed={activePreset === p.label}
                  onClick={() => {
                    setOrigin(p.originLabel);
                    setOriginId(p.originId);
                    setDestination(p.destinationLabel);
                    setDestinationId(p.destinationId);
                    setActivePreset(p.label);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* 4-Mode Travel Selector */}
            <div role="group" aria-label="Travel mode" className="lp-mode-grid">
              {TRAVEL_MODES.map((m) => {
                const active = travelMode === m.id;
                const ink = active ? m.activeInk : "#181b1e";
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    className="lp-mode-btn"
                    onClick={() => handleSelectMode(m.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      minHeight: 40,
                      padding: "8px 6px",
                      borderRadius: 12,
                      border: `1.5px solid ${active ? m.activeBg : "#dfd8cb"}`,
                      background: active ? m.activeBg : "#ffffff",
                      color: ink,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "background 150ms ease, border-color 150ms ease, color 150ms ease",
                    }}
                  >
                    <ModeGlyph mode={m.id} color={ink} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Primary CTA */}
            <button type="submit" className="landing-cta" style={{ marginTop: 2 }}>
              <span>{activeModeCfg.cta}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
        </section>

        {/* Quiet Judge / Proof Link */}
        <Link to="/benchmarks" className="lp-footer-link">
          0B PII · K-GIS Verified · Proof &amp; API
        </Link>
      </main>
    </div>
  );
};
