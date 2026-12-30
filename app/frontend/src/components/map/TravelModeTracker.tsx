import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";

export type TravelModeId = "walk" | "bike" | "scooty" | "car";

export interface TravelModeConfig {
  id: TravelModeId;
  label: string;
  actionLabel: string;
  speedKmh: number;
  simDurationSec: number;
  color: string;
}

export const TRAVEL_MODES: Record<TravelModeId, TravelModeConfig> = {
  walk: {
    id: "walk",
    label: "Walk",
    actionLabel: "Start walk",
    speedKmh: 4.8,
    simDurationSec: 18,
    color: "#137a55",
  },
  bike: {
    id: "bike",
    label: "Bike",
    actionLabel: "Start bike ride",
    speedKmh: 32,
    simDurationSec: 11,
    color: "#7c3aed",
  },
  scooty: {
    id: "scooty",
    label: "Scooty",
    actionLabel: "Start scooty ride",
    speedKmh: 26,
    simDurationSec: 13,
    color: "#006fc4",
  },
  car: {
    id: "car",
    label: "Car",
    actionLabel: "Start drive",
    speedKmh: 22,
    simDurationSec: 15,
    color: "#eb6a00",
  },
};

const MODE_ORDER: TravelModeId[] = ["walk", "bike", "scooty", "car"];

function modeIconMarkup(modeId: TravelModeId, size = 18, color = "currentColor"): string {
  if (modeId === "walk") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="4.5" r="2" fill="${color}" stroke="none"/><path d="M9.5 11.5l2.5-3 3 2.5 2.5 1"/><path d="M12 8.5l-1 5 3.5 2.5 1 4.5"/><path d="M11 13.5l-3 6.5"/></svg>`;
  }
  if (modeId === "bike") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.2"/><circle cx="18.5" cy="16.5" r="3.2"/><path d="M5.5 16.5l3.5-5.5h5l4.5 5.5"/><path d="M12.5 11l2-4h2.5"/><path d="M7.5 11h3"/><circle cx="17.8" cy="9.2" r="0.9" fill="${color}" stroke="none"/></svg>`;
  }
  if (modeId === "scooty") {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.2" cy="16.8" r="2.7"/><circle cx="17.8" cy="16.8" r="2.7"/><path d="M4.2 14.2c1.2-1.8 4.4-2.2 6.8-1.4l2.4 3h2.2l-.8-7.5H12.8"/><path d="M14.8 8.3h2.6"/><path d="M8.8 16.5h6"/><path d="M5.6 12.2h3.4"/></svg>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3z"/><path d="M6.8 12.5h10.4"/><circle cx="7.8" cy="15" r="0.9" fill="${color}" stroke="none"/><circle cx="16.2" cy="15" r="0.9" fill="${color}" stroke="none"/></svg>`;
}

const ModeIcon: React.FC<{ mode: TravelModeId; size?: number; color?: string }> = ({
  mode,
  size = 18,
  color = "currentColor",
}) => {
  if (mode === "walk") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="13" cy="4.5" r="2" fill={color} stroke="none" />
        <path d="M9.5 11.5l2.5-3 3 2.5 2.5 1" />
        <path d="M12 8.5l-1 5 3.5 2.5 1 4.5" />
        <path d="M11 13.5l-3 6.5" />
      </svg>
    );
  }
  if (mode === "bike") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="5.5" cy="16.5" r="3.2" />
        <circle cx="18.5" cy="16.5" r="3.2" />
        <path d="M5.5 16.5l3.5-5.5h5l4.5 5.5" />
        <path d="M12.5 11l2-4h2.5" />
        <path d="M7.5 11h3" />
        <circle cx="17.8" cy="9.2" r="0.9" fill={color} stroke="none" />
      </svg>
    );
  }
  if (mode === "scooty") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6.2" cy="16.8" r="2.7" />
        <circle cx="17.8" cy="16.8" r="2.7" />
        <path d="M4.2 14.2c1.2-1.8 4.4-2.2 6.8-1.4l2.4 3h2.2l-.8-7.5H12.8" />
        <path d="M14.8 8.3h2.6" />
        <path d="M8.8 16.5h6" />
        <path d="M5.6 12.2h3.4" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3z" />
      <path d="M6.8 12.5h10.4" />
      <circle cx="7.8" cy="15" r="0.9" fill={color} stroke="none" />
      <circle cx="16.2" cy="15" r="0.9" fill={color} stroke="none" />
    </svg>
  );
};

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function getPointAlongCoords(
  coords: [number, number][],
  progress: number
): { lngLat: [number, number]; totalMeters: number; headingDeg: number } | null {
  if (!coords || coords.length === 0) return null;
  if (coords.length === 1) return { lngLat: coords[0], totalMeters: 0, headingDeg: 0 };

  const segLengths: number[] = [];
  let totalMeters = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const len = haversineMeters(coords[i], coords[i + 1]);
    segLengths.push(len);
    totalMeters += len;
  }
  const p = Math.max(0, Math.min(1, progress));
  if (totalMeters <= 0) return { lngLat: coords[0], totalMeters: 0, headingDeg: 0 };

  const target = totalMeters * p;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (acc + len >= target || i === segLengths.length - 1) {
      const f = len > 0 ? Math.max(0, Math.min(1, (target - acc) / len)) : 0;
      const [x1, y1] = coords[i];
      const [x2, y2] = coords[i + 1];
      const headingDeg = (Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI;
      return {
        lngLat: [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f],
        totalMeters,
        headingDeg,
      };
    }
    acc += len;
  }
  return { lngLat: coords[coords.length - 1], totalMeters, headingDeg: 0 };
}

export interface TravelModeTrackerProps {
  /** Active route geometry in [lng, lat] order (from MapLibre / backend GeoJSON LineString). */
  routeCoords: [number, number][];
  /** Optional MapLibre map instance. When provided, mounts a live moving Marker on the map! */
  map?: maplibregl.Map | null;
  /** Optional MapLibre constructor (e.g. `import maplibregl from "maplibre-gl"`). */
  maplibreglRef?: typeof maplibregl;
  /** Optional destination display label. */
  destinationLabel?: string;
  /** Optional initial travel mode selected on the landing page. */
  initialMode?: TravelModeId;
  /** Optional callback whenever travel mode changes. */
  onModeChange?: (mode: TravelModeId) => void;
  /** Optional callback whenever progress (0..1) changes. */
  onProgressChange?: (progress: number) => void;
}

/**
 * Drop-in Travel Mode & Live Moving Marker Tracker (0B PII).
 * Places a start pin + matching icon (Walk / Bike / Scooty / Car) on the route start point
 * and moves it smoothly along the chosen path via Play/Pause, progress slider, or optional device GPS.
 */
export const TravelModeTracker: React.FC<TravelModeTrackerProps> = ({
  routeCoords,
  map,
  maplibreglRef,
  destinationLabel = "Destination",
  initialMode = "walk",
  onModeChange,
  onProgressChange,
}) => {
  const [mode, setMode] = useState<TravelModeId>(initialMode);
  const [progress, setProgress] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [gpsActive, setGpsActive] = useState<boolean>(false);
  const [gpsMsg, setGpsMsg] = useState<string>("");

  const markerRef = useRef<maplibregl.Marker | null>(null);
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const gpsWatchRef = useRef<number | null>(null);
  const gpsOriginRef = useRef<[number, number] | null>(null);

  const modeCfg = TRAVEL_MODES[mode];
  const sample = useMemo(() => getPointAlongCoords(routeCoords, progress), [routeCoords, progress]);
  const totalKm = sample ? sample.totalMeters / 1000 : 0;
  const coveredKm = totalKm * progress;
  const remKm = Math.max(0, totalKm * (1 - progress));
  const remMins = progress >= 0.995 ? 0 : Math.max(1, Math.round((remKm / modeCfg.speedKmh) * 60));

  const stopAnim = useCallback(() => {
    setPlaying(false);
    lastTsRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopGps = useCallback(() => {
    if (gpsWatchRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
      } catch {
        // ignore cleanup error
      }
    }
    gpsWatchRef.current = null;
    gpsOriginRef.current = null;
    setGpsActive(false);
  }, []);

  // Cleanup animation & geolocation on unmount
  useEffect(() => {
    return () => {
      stopAnim();
      stopGps();
      markerRef.current?.remove();
      startMarkerRef.current?.remove();
    };
  }, [stopAnim, stopGps]);

  // Mount & update MapLibre start pin + live moving traveler marker
  useEffect(() => {
    if (!map || !maplibreglRef || routeCoords.length === 0 || !sample) return;

    // Static start-point ring
    if (!startMarkerRef.current) {
      const sEl = document.createElement("div");
      sEl.setAttribute("aria-label", "Starting point");
      sEl.style.cssText =
        "width:16px;height:16px;border-radius:9999px;background:#FCFBF8;border:3px solid #2C5E4F;box-shadow:0 0 0 6px rgba(44,94,79,0.18);pointer-events:none;";
      startMarkerRef.current = new maplibreglRef.Marker({ element: sEl })
        .setLngLat(routeCoords[0])
        .addTo(map);
    } else {
      startMarkerRef.current.setLngLat(routeCoords[0]);
    }

    // Moving mode icon badge
    if (!markerRef.current) {
      const el = document.createElement("div");
      el.setAttribute("data-traveler-marker", "true");
      el.style.cssText = "pointer-events:none;transition:filter 0.2s ease;filter:drop-shadow(0 5px 10px rgba(37,39,38,0.24));";
      markerRef.current = new maplibreglRef.Marker({ element: el, anchor: "center" })
        .setLngLat(sample.lngLat)
        .addTo(map);
    }

    const el = markerRef.current.getElement();
    el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
      <span style="padding:1px 6px;border-radius:9999px;background:${modeCfg.color};color:#fffcec;font-size:9px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">${modeCfg.label}</span>
      <span style="width:32px;height:32px;border-radius:9999px;background:#FCFBF8;border:2.5px solid ${modeCfg.color};display:flex;align-items:center;justify-content:center;">${modeIconMarkup(mode, 18, modeCfg.color)}</span>
    </div>`;
    markerRef.current.setLngLat(sample.lngLat);
  }, [map, maplibreglRef, routeCoords, sample, mode, modeCfg]);

  // Smooth requestAnimationFrame simulation loop
  useEffect(() => {
    if (!playing) return;
    const tick = (ts: number) => {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dtSec = Math.min(0.1, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;
      setProgress((prev) => {
        const next = Math.min(1, prev + (dtSec * speed) / modeCfg.simDurationSec);
        onProgressChange?.(next);
        if (next >= 1) {
          setPlaying(false);
          lastTsRef.current = null;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [playing, speed, modeCfg.simDurationSec, onProgressChange]);

  const handleModeSelect = (nextMode: TravelModeId) => {
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  const handlePlayToggle = () => {
    stopGps();
    setGpsMsg("");
    if (playing) {
      stopAnim();
    } else {
      if (progress >= 0.995) setProgress(0);
      lastTsRef.current = null;
      setPlaying(true);
    }
  };

  const handleReset = () => {
    stopAnim();
    stopGps();
    setGpsMsg("");
    setProgress(0);
    onProgressChange?.(0);
  };

  const handleGpsToggle = () => {
    if (gpsActive) {
      stopGps();
      setGpsMsg("");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsMsg("Browser GPS unavailable — use Go or drag the slider.");
      return;
    }
    stopAnim();
    setGpsActive(true);
    setGpsMsg("Waiting for device GPS fix (0B PII, stays on device)...");
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const cur: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        if (!gpsOriginRef.current) gpsOriginRef.current = cur;
        const moved = haversineMeters(gpsOriginRef.current, cur);
        const next = Math.max(0, Math.min(1, moved / Math.max(100, sample?.totalMeters ?? 1000)));
        setProgress(next);
        onProgressChange?.(next);
        setGpsMsg(`Live GPS on-device (±${Math.round(pos.coords.accuracy || 0)}m) · ${Math.round(moved)}m moved · 0B PII`);
      },
      () => {
        stopGps();
        setGpsMsg("Location permission denied — use Go or drag the slider (SIMULATED).");
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  };

  const pct = Math.round(progress * 100);

  return (
    <div
      style={{
        background: "rgba(255, 255, 255, 0.88)",
        backdropFilter: "blur(10px)",
        border: "1px solid #D4CCBC",
        borderRadius: 16,
        padding: 12,
        boxShadow: "0 10px 28px rgba(37,39,38,0.10)",
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#252726" }}>
            {modeCfg.label} · {pct >= 100 ? `Arrived at ${destinationLabel}` : pct === 0 ? "At Start" : `${pct}%`}
          </span>
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              textTransform: "uppercase",
              padding: "1px 6px",
              borderRadius: 6,
              background: gpsActive ? "#2C5E4F" : "#FEF3C7",
              color: gpsActive ? "#fffcec" : "#92400E",
              border: `1px solid ${gpsActive ? "#2C5E4F" : "#FCD34D"}`,
            }}
          >
            {gpsActive ? "LIVE GPS" : "SIMULATED"}
          </span>
        </div>
        <span style={{ fontSize: 10, color: "#5D5F5B", fontVariantNumeric: "tabular-nums" }}>
          {totalKm > 0 ? `${coveredKm.toFixed(1)}/${totalKm.toFixed(1)} km · ` : ""}
          {pct >= 100 ? "Done" : `~${remMins} min`}
        </span>
      </div>

      {/* 4 Travel Mode Selector Pills */}
      <div role="group" aria-label="Travel mode preference" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6, marginBottom: 8 }}>
        {MODE_ORDER.map((id) => {
          const m = TRAVEL_MODES[id];
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => handleModeSelect(id)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 2,
                padding: "6px 4px",
                borderRadius: 12,
                border: `1px solid ${active ? m.color : "#DDD6C7"}`,
                background: active ? m.color : "#FFFFFF",
                color: active ? "#fffcec" : "#252726",
                cursor: "pointer",
                fontSize: 10,
                fontWeight: 600,
              }}
            >
              <ModeIcon mode={id} size={16} color={active ? "#fffcec" : "#252726"} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Play / Progress Slider / Speed / Reset / Live GPS */}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button
          type="button"
          onClick={handlePlayToggle}
          style={{
            padding: "5px 10px",
            borderRadius: 8,
            border: "none",
            background: "#252726",
            color: "#fffcec",
            fontSize: 11,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {pct >= 100 ? "Replay" : playing ? "Pause" : progress > 0 ? "Resume" : "Go"}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={progress * 100}
          aria-label="Move along chosen route"
          onChange={(e) => {
            stopAnim();
            if (gpsActive) {
              stopGps();
              setGpsMsg("");
            }
            const next = Math.max(0, Math.min(1, Number(e.target.value) / 100));
            setProgress(next);
            onProgressChange?.(next);
          }}
          style={{ flex: 1, accentColor: modeCfg.color, cursor: "pointer" }}
        />
        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          style={{
            padding: "4px 6px",
            borderRadius: 8,
            border: "1px solid #DDD6C7",
            background: "#FFFFFF",
            fontSize: 10,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {speed}×
        </button>
        <button
          type="button"
          aria-label="Reset to start point"
          onClick={handleReset}
          style={{
            padding: "4px 7px",
            borderRadius: 8,
            border: "1px solid #DDD6C7",
            background: "#FFFFFF",
            fontSize: 11,
            cursor: "pointer",
          }}
        >
          ↺
        </button>
        <button
          type="button"
          aria-pressed={gpsActive}
          onClick={handleGpsToggle}
          style={{
            padding: "4px 8px",
            borderRadius: 8,
            border: `1px solid ${gpsActive ? "#2C5E4F" : "#DDD6C7"}`,
            background: gpsActive ? "#2C5E4F" : "#FFFFFF",
            color: gpsActive ? "#fffcec" : "#2C5E4F",
            fontSize: 10,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          GPS
        </button>
      </div>
      {gpsMsg && <div style={{ marginTop: 6, fontSize: 10, color: "#5D5F5B" }}>{gpsMsg}</div>}
    </div>
  );
};

export default TravelModeTracker;
