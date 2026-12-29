import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Shield, Siren, ShieldCheck, Wrench, Zap } from "lucide-react";
import {
  HERO_CUT_PCT,
  HERO_PILOT_SNAPSHOT,
  HERO_REPAIR_ID,
  type HeroHookState,
} from "../data/heroPilotSnapshot";

export const LandingPage: React.FC = () => {
  const [hookState, setHookState] = useState<HeroHookState>("path_rakshak");
  const hero = HERO_PILOT_SNAPSHOT[hookState];

  const liveMapHref =
    hookState === "culvert_repaired"
      ? `/console?mode=combined&cut=${HERO_CUT_PCT}&repair=${HERO_REPAIR_ID}`
      : `/console?mode=combined&cut=${HERO_CUT_PCT}`;

  const svgAriaLabel =
    hookState === "naive_gps"
      ? "Interactive flood map showing Normal GPS routing into a flooded underpass, leaving 3 of 6 neighborhoods cut off and a 36 minute hospital trip."
      : hookState === "path_rakshak"
        ? "Interactive flood map showing Path Rakshak routing over a lit, step-free high-ground bridge and bus link, reaching 5 of 6 neighborhoods in 25 minutes."
        : "Interactive flood map showing 1 reopened culvert connecting all 6 of 6 neighborhoods to the hospital in 19 minutes.";

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at 50% 0%, #fffcec 0%, var(--bg-canvas) 62%)",
      }}
    >
      <header className="topbar">
        <div className="topbar-left">
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: "var(--accent-sage)",
              display: "grid",
              placeItems: "center",
              color: "#fff",
            }}
            aria-hidden="true"
          >
            <Shield size={16} />
          </div>
          <span className="serif-title" style={{ fontWeight: 600, fontSize: 17 }}>
            Path Rakshak
          </span>
        </div>
        <div className="topbar-right">
          <Link
            to="/benchmarks"
            className="btn"
            style={{ textDecoration: "none", borderRadius: 999 }}
          >
            Proof
          </Link>
          <Link
            to="/console"
            className="btn btn-ink"
            style={{ textDecoration: "none", borderRadius: 999 }}
          >
            Open Map <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "28px 18px 48px" }}>
        <section
          className="card"
          aria-label="5-second flood routing comparison"
          style={{
            maxWidth: 720,
            margin: "0 auto",
            padding: 0,
            borderRadius: 28,
            overflow: "hidden",
            boxShadow: "0 14px 40px rgba(37, 39, 38, 0.08)",
          }}
        >
          <div
            style={{
              padding: "24px 24px 16px",
              textAlign: "center",
              borderBottom: "1px solid var(--border-subtle)",
              overflow: "hidden",
            }}
          >
            <h1 className="drop-title">
              Path <span>Rakshak</span>
            </h1>
            <h2 className="serif-title" style={{ fontSize: 26, fontWeight: 500, margin: "2px 0 6px" }}>
              Your safe way home
            </h2>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", margin: 0 }}>
              Warm, offline-first routes around floods, dark lanes, and stairs — with zero sign-in.
            </p>
          </div>

          <div style={{ padding: "16px 22px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Tactile Hook Switch + Payoff Chip */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: 8,
                  width: "100%",
                }}
              >
                <div
                  role="group"
                  aria-label="Compare routing options"
                  style={{
                    display: "inline-flex",
                    padding: 4,
                    borderRadius: 999,
                    background: "var(--bg-muted)",
                    border: "1px solid var(--border-strong)",
                    gap: 4,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setHookState("naive_gps")}
                    aria-pressed={hookState === "naive_gps"}
                    className={hookState === "naive_gps" ? "btn btn-primary" : "btn"}
                    style={{
                      borderRadius: 999,
                      borderColor: "transparent",
                      backgroundColor: hookState === "naive_gps" ? undefined : "transparent",
                      color: hookState === "naive_gps" ? undefined : "var(--text-primary)",
                      fontSize: 13,
                      padding: "6px 14px",
                    }}
                  >
                    Normal GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => setHookState("path_rakshak")}
                    aria-pressed={hookState === "path_rakshak"}
                    className={hookState === "path_rakshak" ? "btn btn-primary" : "btn"}
                    style={{
                      borderRadius: 999,
                      borderColor: "transparent",
                      backgroundColor: hookState === "path_rakshak" ? undefined : "transparent",
                      color: hookState === "path_rakshak" ? undefined : "var(--text-primary)",
                      fontSize: 13,
                      padding: "6px 14px",
                    }}
                  >
                    Path Rakshak
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setHookState(
                      hookState === "culvert_repaired" ? "path_rakshak" : "culvert_repaired"
                    )
                  }
                  aria-pressed={hookState === "culvert_repaired"}
                  className={hookState === "culvert_repaired" ? "btn btn-primary" : "btn"}
                  style={{
                    borderRadius: 999,
                    fontSize: 13,
                    padding: "6px 14px",
                    borderColor:
                      hookState === "culvert_repaired" ? undefined : "var(--border-strong)",
                  }}
                >
                  <Wrench size={14} aria-hidden="true" />
                  Fix 1 culvert → 6 of 6 (100%)
                </button>
              </div>

              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Example: 6-ward flood · 45% roads closed · simulated
              </div>
            </div>

            {/* Interactive SVG Map */}
            <div
              style={{
                borderRadius: 18,
                overflow: "hidden",
                border: "1px solid var(--border-strong)",
                background: "#f4f0e6",
                position: "relative",
              }}
            >
              <svg
                viewBox="0 0 640 220"
                preserveAspectRatio="xMidYMid slice"
                role="img"
                aria-label={svgAriaLabel}
                style={{ width: "100%", height: "auto", minHeight: 200, display: "block" }}
              >
                {/* Warm Map Ground + Park + Flood River */}
                <rect width="640" height="220" fill="#f4f0e6" />
                <path d="M 110 42 Q 190 12 250 64 Q 230 118 145 110 Z" fill="#dde6dc" />
                <path d="M 435 16 Q 520 8 560 66 Q 500 100 442 74 Z" fill="#dde6dc" />
                <path
                  d="M -20 96 C 120 118, 225 66, 365 98 C 485 124, 570 76, 670 98"
                  fill="none"
                  stroke="#cfe0e4"
                  strokeWidth="24"
                  opacity="0.92"
                />

                {/* Base Street Grid */}
                <g stroke="#ffffff" strokeWidth="4" fill="none" opacity="0.92">
                  <path d="M 20 168 L 620 168" />
                  <path d="M 20 52 L 620 52" />
                  <path d="M 120 14 L 120 206" />
                  <path d="M 300 14 L 300 206" />
                  <path d="M 475 14 L 475 206" />
                </g>

                {/* Washed-out Flooded Underpass */}
                <ellipse cx="300" cy="112" rx="44" ry="20" fill="#f6d8d4" stroke="#9a2c20" strokeWidth="1.5" strokeDasharray="4 3" />
                <path d="M 300 84 L 300 142" stroke="#9a2c20" strokeWidth="3.5" strokeDasharray="5 4" />
                <rect x="236" y="133" width="128" height="20" rx="10" fill="#ffffff" fillOpacity="0.94" stroke="#9a2c20" strokeWidth="1" />
                <text x="300" y="147" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#9a2c20">
                  Flooded Underpass
                </text>

                {/* South-East Culvert Corridor (B4) */}
                {hookState === "culvert_repaired" ? (
                  <g>
                    <path
                      d="M 475 168 L 548 168 L 548 56"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="8.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 475 168 L 548 168 L 548 56"
                      fill="none"
                      stroke="#2c5e4f"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="route-dash"
                    />
                    <rect x="434" y="176" width="144" height="22" rx="11" fill="#e3ece8" stroke="#2c5e4f" strokeWidth="1.2" />
                    <text x="506" y="191" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#2c5e4f">
                      Culvert Fixed (6/6)
                    </text>
                  </g>
                ) : (
                  <g>
                    <path
                      d="M 475 168 L 548 168"
                      fill="none"
                      stroke="#9a2c20"
                      strokeWidth="3.5"
                      strokeDasharray="5 4"
                    />
                    <text x="514" y="191" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#9a2c20">
                      Culvert Blocked
                    </text>
                  </g>
                )}

                {/* Active Route Layer */}
                {hookState === "naive_gps" ? (
                  <g>
                    {/* Normal GPS hits flooded underpass & stalls */}
                    <path
                      d="M 96 168 L 285 168 L 296 128"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M 96 168 L 285 168 L 296 128"
                      fill="none"
                      stroke="#b86b35"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="route-dash"
                    />
                    <circle cx="298" cy="120" r="10" fill="#9a2c20" stroke="#ffffff" strokeWidth="2.5" />
                    <path d="M 294 116 L 302 124 M 302 116 L 294 124" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
                  </g>
                ) : (
                  <g>
                    {/* High-ground Bridge + Bus Link (Lit · Step-Free) */}
                    <path
                      d="M 96 168 L 120 168 L 120 52 L 385 52 L 548 52"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="8.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.96"
                    />
                    <path
                      d="M 96 168 L 120 168 L 120 52 L 385 52 L 548 52"
                      fill="none"
                      stroke="#2c5e4f"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="route-dash"
                    />
                    <rect x="218" y="20" width="166" height="22" rx="11" fill="#e3ece8" stroke="#2c5e4f" strokeWidth="1.2" />
                    <text x="301" y="35" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#2c5e4f">
                      Bridge + Bus · Lit · Step-Free
                    </text>
                  </g>
                )}

                {/* 6 Neighborhood Nodes */}
                {[
                  { id: "W1", x: 96, y: 168, cutInNaive: false, cutInPr: false },
                  { id: "W2", x: 120, y: 52, cutInNaive: false, cutInPr: false },
                  { id: "W3", x: 300, y: 52, cutInNaive: false, cutInPr: false },
                  { id: "W5", x: 420, y: 52, cutInNaive: true, cutInPr: false },
                  { id: "W6", x: 420, y: 168, cutInNaive: true, cutInPr: false },
                  { id: "W4", x: 548, y: 168, cutInNaive: true, cutInPr: true },
                ].map((w) => {
                  const isCut =
                    hookState === "naive_gps"
                      ? w.cutInNaive
                      : hookState === "path_rakshak"
                        ? w.cutInPr
                        : false;
                  return (
                    <g key={w.id}>
                      <circle
                        cx={w.x}
                        cy={w.y}
                        r="11"
                        fill={isCut ? "#f6eae0" : "#fcfbf8"}
                        stroke={isCut ? "#b86b35" : "#2c5e4f"}
                        strokeWidth="2.5"
                      />
                      <text
                        x={w.x}
                        y={w.y + 4}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fill={isCut ? "#9a2c20" : "#252726"}
                      >
                        {w.id}
                      </text>
                    </g>
                  );
                })}

                {/* Hospital ER Marker */}
                <g>
                  <circle cx="548" cy="52" r="14" fill="#9a2c20" stroke="#ffffff" strokeWidth="2.5" />
                  <text x="548" y="57" textAnchor="middle" fontSize="13" fontWeight="800" fill="#ffffff">
                    H
                  </text>
                  <rect x="502" y="14" width="92" height="20" rx="10" fill="#ffffff" fillOpacity="0.94" stroke="#d4ccbc" strokeWidth="1" />
                  <text x="548" y="28" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#252726">
                    Hospital ER
                  </text>
                </g>
              </svg>

              <div
                style={{
                  padding: "8px 12px",
                  borderTop: "1px solid var(--border-subtle)",
                  background: "rgba(255, 255, 255, 0.94)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  fontSize: 12,
                }}
              >
                <span style={{ fontWeight: 700, color: hookState === "naive_gps" ? "var(--accent-danger)" : "var(--accent-sage)" }}>
                  {hero.routeBadge}
                </span>
                <span className="mono" style={{ color: "var(--text-secondary)" }}>
                  {hero.accessibleWards} of {hero.totalWards} reach help
                </span>
              </div>
            </div>

            {/* Plain Headline + Exact Subline */}
            <div style={{ textAlign: "center", padding: "2px 6px" }}>
              <div
                aria-live="polite"
                className="serif-title"
                style={{
                  fontSize: 21,
                  fontWeight: 500,
                  color: "var(--text-primary)",
                  lineHeight: 1.25,
                }}
              >
                {hero.headline}
              </div>
              <div
                className="mono tabular"
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  marginTop: 4,
                }}
              >
                {hero.exactSubline}
              </div>
            </div>

            {/* Zero Fake Inputs — Direct Action Row */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Link
                to={liveMapHref}
                className="btn btn-ink"
                style={{
                  width: "100%",
                  textDecoration: "none",
                  padding: "12px 18px",
                  borderRadius: 12,
                  fontSize: 15,
                }}
              >
                Open Live Map <ArrowRight size={16} />
              </Link>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                  justifyContent: "center",
                }}
              >
                <Link
                  to="/console?city=bengaluru&cut=44.8"
                  className="btn"
                  style={{ textDecoration: "none", borderRadius: 999, fontSize: 13 }}
                >
                  Try Bengaluru (14,376 roads) <ArrowRight size={13} />
                </Link>
                <Link
                  to="/console?sos=1"
                  className="btn"
                  style={{
                    textDecoration: "none",
                    borderRadius: 999,
                    fontSize: 13,
                    color: "var(--accent-danger)",
                    borderColor: "#9a2c2044",
                  }}
                >
                  <Siren size={14} /> Nearest Hospital
                </Link>
                <Link
                  to="/reports"
                  className="btn"
                  style={{ textDecoration: "none", borderRadius: 999, fontSize: 13 }}
                >
                  <ShieldCheck size={14} /> How Fake Reports Are Blocked
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Card Proof Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))",
            gap: 12,
            marginTop: 26,
          }}
        >
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
              Reach help in flood
            </div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
              50.0% → 83.3%
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              3 of 6 → 5 of 6 (100% with 1 fix)
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
              Bright &amp; step-free
            </div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
              100% / 100%
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Avoids dark lanes &amp; stairs
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
              Hospital trip
            </div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
              35.6m → 24.5m
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              36 min GPS vs 25 min safe route
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
              Crowd balance
            </div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
              1.63× → 0.99×
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              Bus links keep bridges uncrowded
            </div>
          </div>
        </div>

        {/* Active Trust Footer */}
        <footer style={{ marginTop: 18 }} className="card">
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--accent-sage)" }}>
            No sign-in. No tracking. Never remembers where you walked. · Zero fake certainty.
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontWeight: 700,
              fontSize: 13,
              marginTop: 10,
            }}
          >
            <Zap size={15} color="#2c5e4f" aria-hidden="true" />
            Team Shadow — KIT&apos;s College of Engineering, Kolhapur
          </div>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "6px 0 0" }}>
            Atharva Awate · Venkatesh Pai · Maahi Kabra · Tanishka Jadhav · INCURSION 2027 · Track 5 · SC-1 · MIT License · 0B PII · SIMULATED overlays labeled explicitly
          </p>
        </footer>
      </main>
    </div>
  );
};
