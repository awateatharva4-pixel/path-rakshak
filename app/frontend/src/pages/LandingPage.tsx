import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Shield, Zap } from "lucide-react";

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [origin, setOrigin] = useState("Home (Maple Lane)");
  const [destination, setDestination] = useState("Central Trauma ER");

  const handleOpenConsole = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/console?from=${encodeURIComponent(origin)}&to=${encodeURIComponent(destination)}`);
  };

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
          >
            <Shield size={16} />
          </div>
          <span className="serif-title" style={{ fontWeight: 600, fontSize: 17 }}>
            Path Rakshak
          </span>
          <span className="pill">INCURSION 2027 · SC-1</span>
        </div>
        <div className="topbar-right">
          <Link to="/benchmarks" className="btn" style={{ textDecoration: "none", borderRadius: 999 }}>
            Benchmarks
          </Link>
          <Link to="/console" className="btn btn-ink" style={{ textDecoration: "none", borderRadius: 999 }}>
            Open Map <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      {/* Template 3 First Half — Clean Centered Entry Card */}
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "36px 18px 48px" }}>
        <section
          className="card"
          style={{
            maxWidth: 680,
            margin: "0 auto",
            padding: 0,
            borderRadius: 28,
            overflow: "hidden",
            boxShadow: "0 14px 40px rgba(37, 39, 38, 0.08)",
          }}
        >
          <div
            style={{
              padding: "26px 24px 18px",
              textAlign: "center",
              borderBottom: "1px solid var(--border-subtle)",
              overflow: "hidden",
            }}
          >
            <h1 className="drop-title">
              Path <span>Rakshak</span>
            </h1>
            <h2 className="serif-title" style={{ fontSize: 26, fontWeight: 500, margin: "2px 0 4px" }}>
              Your safe way home
            </h2>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: 0 }}>
              A calm, offline-first planner for everyday walks, transit recovery &amp; safe corridors.
            </p>
          </div>

          {/* Minimal Clean Preview Map */}
          <div style={{ padding: "18px 22px 8px" }}>
            <div
              style={{
                borderRadius: 18,
                overflow: "hidden",
                border: "1px solid var(--border-strong)",
                background: "#f4f0e6",
                height: 196,
              }}
            >
              <svg viewBox="0 0 640 200" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block" }}>
                <rect width="640" height="200" fill="#f4f0e6" />
                <path d="M 140 50 Q 210 20 270 72 Q 250 130 165 122 Z" fill="#dde6dc" />
                <path d="M 430 20 Q 520 10 555 68 Q 495 100 440 72 Z" fill="#dde6dc" />
                <path d="M -20 48 C 110 72, 220 12, 370 46 C 500 72, 570 28, 670 54" fill="none" stroke="#d2e0e3" strokeWidth="22" opacity="0.88" />
                <g stroke="#ffffff" strokeWidth="3.5" fill="none">
                  <path d="M 0 154 L 640 154" />
                  <path d="M 0 96 L 640 88" />
                  <path d="M 160 0 L 160 200" />
                  <path d="M 320 0 L 320 200" />
                  <path d="M 480 0 L 480 200" />
                </g>
                <path
                  d="M 88 154 C 150 154, 185 110, 245 108 L 340 106 C 405 104, 465 66, 548 64"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="8"
                  strokeLinecap="round"
                  opacity="0.92"
                />
                <path
                  d="M 88 154 C 150 154, 185 110, 245 108 L 340 106 C 405 104, 465 66, 548 64"
                  fill="none"
                  stroke="#2c5e4f"
                  strokeWidth="4"
                  strokeLinecap="round"
                  className="route-dash"
                />
                <circle cx="88" cy="154" r="7" fill="#fcfbf8" stroke="#2c5e4f" strokeWidth="3" />
                <circle cx="548" cy="64" r="7" fill="#252726" stroke="#fcfbf8" strokeWidth="2.5" />
                <text x="72" y="177" fontSize="10" fontWeight="600" fill="#252726">Start</text>
                <text x="515" y="48" fontSize="10" fontWeight="600" fill="#252726">Hospital ER</text>
              </svg>
            </div>
          </div>

          <form onSubmit={handleOpenConsole} style={{ padding: "12px 22px 22px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ background: "var(--bg-muted)", border: "1px solid var(--border-subtle)", borderRadius: 16, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                aria-label="Starting spot"
                placeholder="Starting spot"
                style={{ width: "100%", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--border-subtle)", background: "#fff", fontSize: 13, fontWeight: 500 }}
              />
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                aria-label="Destination"
                placeholder="Where are you headed?"
                style={{ width: "100%", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--border-subtle)", background: "#fff", fontSize: 13, fontWeight: 500 }}
              />
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-ink" style={{ flex: 1, padding: "11px 18px", borderRadius: 12 }}>
                Show Routes &amp; Recovery Map <ArrowRight size={15} />
              </button>
              <Link to="/reports" className="btn" style={{ textDecoration: "none", padding: "11px 16px", borderRadius: 12 }}>
                5-Confirm Guard
              </Link>
            </div>
          </form>
        </section>

        {/* Proof Strip (Synthetic Pilot 44.8% Cut) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))",
            gap: 12,
            marginTop: 28,
          }}
        >
          <div className="card">
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Pilot Access (44.8% Cut)</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>50.0% → 83.3%</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Lit &amp; Step-Free Share</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>100% / 100%</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>ER Delay Drop</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>45.4m → 24.5m</div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Peak Load (MSA)</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>1.63× → 0.99×</div>
          </div>
        </div>

        <section style={{ marginTop: 18 }} className="card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13 }}>
            <Zap size={15} color="#2c5e4f" /> Team Shadow — KIT&apos;s College of Engineering, Kolhapur
          </div>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "6px 0 0" }}>
            Atharva Awate · Venkatesh Pai · Maahi Kabra · Tanishka Jadhav · MIT License · 0B PII · SIMULATED overlays labeled explicitly
          </p>
        </section>
      </main>
    </div>
  );
};
