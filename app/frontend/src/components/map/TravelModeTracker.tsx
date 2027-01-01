import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type maplibregl from "maplibre-gl";
import { X } from "lucide-react";

export type TravelModeId = "walk" | "bike" | "scooty" | "car";

export interface TravelModeConfig {
  id: TravelModeId;
  label: string;
  actionLabel: string;
  speedKmh: number;
  simDurationSec: number;
  color: string;
  /** WCAG AA-passing foreground ink color when placed on top of `color`. */
  inkColor: string;
}

export const TRAVEL_MODES: Record<TravelModeId, TravelModeConfig> = {
  walk: {
    id: "walk",
    label: "Walk",
    actionLabel: "Start walk",
    speedKmh: 4.8,
    simDurationSec: 18,
    color: "#137a55",
    inkColor: "#ffffff",
  },
  bike: {
    id: "bike",
    label: "Motorbike",
    actionLabel: "Start motorbike ride",
    speedKmh: 32,
    simDurationSec: 11,
    color: "#7c3aed",
    inkColor: "#ffffff",
  },
  scooty: {
    id: "scooty",
    label: "Scooty",
    actionLabel: "Start scooty ride",
    speedKmh: 26,
    simDurationSec: 13,
    color: "#006fc4",
    inkColor: "#ffffff",
  },
  car: {
    id: "car",
    label: "Car",
    actionLabel: "Start drive",
    speedKmh: 22,
    simDurationSec: 15,
    color: "#eb6a00",
    // #181b1e on #eb6a00 = 5.43:1 WCAG AA (never light ink on orange)
    inkColor: "#181b1e",
  },
};

const MODE_ORDER: TravelModeId[] = ["walk", "bike", "scooty", "car"];
const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildModeSvgElement(modeId: TravelModeId, size: number, color: string): SVGSVGElement {
  const svg = svgEl("svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    "stroke-width": modeId === "walk" ? 2 : 1.9,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });

  if (modeId === "walk") {
    svg.append(
      svgEl("circle", { cx: 13, cy: 4.5, r: 2, fill: color, stroke: "none" }),
      svgEl("path", { d: "M9.5 11.5l2.5-3 3 2.5 2.5 1" }),
      svgEl("path", { d: "M12 8.5l-1 5 3.5 2.5 1 4.5" }),
      svgEl("path", { d: "M11 13.5l-3 6.5" })
    );
  } else if (modeId === "bike") {
    svg.append(
      svgEl("circle", { cx: 5.5, cy: 16.5, r: 3.2 }),
      svgEl("circle", { cx: 18.5, cy: 16.5, r: 3.2 }),
      svgEl("path", { d: "M5.5 16.5l3.5-5.5h5l4.5 5.5" }),
      svgEl("path", { d: "M12.5 11l2-4h2.5" }),
      svgEl("path", { d: "M7.5 11h3" }),
      svgEl("circle", { cx: 17.8, cy: 9.2, r: 0.9, fill: color, stroke: "none" })
    );
  } else if (modeId === "scooty") {
    svg.append(
      svgEl("circle", { cx: 6.2, cy: 16.8, r: 2.7 }),
      svgEl("circle", { cx: 17.8, cy: 16.8, r: 2.7 }),
      svgEl("path", { d: "M4.2 14.2c1.2-1.8 4.4-2.2 6.8-1.4l2.4 3h2.2l-.8-7.5H12.8" }),
      svgEl("path", { d: "M14.8 8.3h2.6" }),
      svgEl("path", { d: "M8.8 16.5h6" }),
      svgEl("path", { d: "M5.6 12.2h3.4" })
    );
  } else {
    svg.append(
      svgEl("path", {
        d: "M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3z",
      }),
      svgEl("path", { d: "M6.8 12.5h10.4" }),
      svgEl("circle", { cx: 7.8, cy: 15, r: 0.9, fill: color, stroke: "none" }),
      svgEl("circle", { cx: 16.2, cy: 15, r: 0.9, fill: color, stroke: "none" })
    );
  }
  return svg;
}

const ModeIcon: React.FC<{ mode: TravelModeId; size?: number; color?: string }> = ({
  mode,
  size = 18,
  color = "currentColor",
}) => {
  if (mode === "walk") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="13" cy="4.5" r="2" fill={color} stroke="none" />
        <path d="M9.5 11.5l2.5-3 3 2.5 2.5 1" />
        <path d="M12 8.5l-1 5 3.5 2.5 1 4.5" />
        <path d="M11 13.5l-3 6.5" />
      </svg>
    );
  }
  if (mode === "bike") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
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
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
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
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 14.5l1.6-4.6A2 2 0 0 1 7.5 8.5h9a2 2 0 0 1 1.9 1.4L20 14.5v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-.5H7v.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3z" />
      <path d="M6.8 12.5h10.4" />
      <circle cx="7.8" cy="15" r="0.9" fill={color} stroke="none" />
      <circle cx="16.2" cy="15" r="0.9" fill={color} stroke="none" />
    </svg>
  );
};

export function haversineMeters(a: [number, number], b: [number, number]): number {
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

/**
 * Projects a [lng, lat] point onto the nearest segment of the route polyline
 * using local equirectangular dot-product projection.
 */
export function projectPointOntoPolyline(
  coords: [number, number][],
  point: [number, number]
): { progress: number; offsetMeters: number; distAlongMeters: number; totalMeters: number } | null {
  if (!coords || coords.length < 2) return null;

  const refLatRad = (point[1] * Math.PI) / 180;
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(1, 111320 * Math.cos(refLatRad));
  const toLocal = (c: [number, number]): [number, number] => [
    (c[0] - point[0]) * metersPerDegLon,
    (c[1] - point[1]) * metersPerDegLat,
  ];

  let totalMeters = 0;
  let bestSqDist = Infinity;
  let bestDistAlong = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const segLen = haversineMeters(a, b);
    const [ax, ay] = toLocal(a);
    const [bx, by] = toLocal(b);
    const abx = bx - ax;
    const aby = by - ay;
    const abSq = abx * abx + aby * aby;

    // point is at local origin (0, 0), so AP = (-ax, -ay)
    const t = abSq > 0 ? Math.max(0, Math.min(1, (-ax * abx - ay * aby) / abSq)) : 0;
    const px = ax + t * abx;
    const py = ay + t * aby;
    const sqDist = px * px + py * py;

    if (sqDist < bestSqDist) {
      bestSqDist = sqDist;
      bestDistAlong = totalMeters + segLen * t;
    }
    totalMeters += segLen;
  }

  if (totalMeters <= 0 || !Number.isFinite(bestSqDist)) return null;
  return {
    progress: Math.max(0, Math.min(1, bestDistAlong / totalMeters)),
    offsetMeters: Math.sqrt(bestSqDist),
    distAlongMeters: bestDistAlong,
    totalMeters,
  };
}

function readReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

interface MarkerDomRefs {
  root: HTMLDivElement;
  badge: HTMLSpanElement;
  circle: HTMLSpanElement;
}

function createTravelerMarkerDom(modeId: TravelModeId): MarkerDomRefs {
  const cfg = TRAVEL_MODES[modeId];
  const root = document.createElement("div");
  root.setAttribute("data-traveler-marker", "true");
  root.style.pointerEvents = "none";
  root.style.display = "flex";
  root.style.flexDirection = "column";
  root.style.alignItems = "center";
  root.style.gap = "2px";
  root.style.filter = "drop-shadow(0 5px 10px rgba(24,27,30,0.28))";

  const badge = document.createElement("span");
  badge.style.padding = "1px 6px";
  badge.style.borderRadius = "9999px";
  badge.style.fontSize = "10px";
  badge.style.fontWeight = "700";
  badge.style.letterSpacing = "0.04em";
  badge.style.textTransform = "uppercase";
  badge.style.lineHeight = "1.35";
  badge.style.background = cfg.color;
  badge.style.color = cfg.inkColor;
  badge.textContent = cfg.label;

  const circle = document.createElement("span");
  circle.style.width = "32px";
  circle.style.height = "32px";
  circle.style.borderRadius = "9999px";
  circle.style.background = "#fcfbf8";
  circle.style.border = `2.5px solid ${cfg.color}`;
  circle.style.display = "flex";
  circle.style.alignItems = "center";
  circle.style.justifyContent = "center";
  circle.appendChild(buildModeSvgElement(modeId, 18, cfg.color));

  root.append(badge, circle);
  return { root, badge, circle };
}

export interface TravelModeTrackerProps {
  /** Active continuous route geometry in [lng, lat] order. */
  routeCoords: [number, number][];
  /** Optional MapLibre map instance. When provided, mounts the moving marker. */
  map?: maplibregl.Map | null;
  /** Optional MapLibre constructor. */
  maplibreglRef?: typeof maplibregl;
  /** Optional destination display label. */
  destinationLabel?: string;
  /** Optional initial travel mode (e.g. restored from sessionStorage). */
  initialMode?: TravelModeId;
  /** Controlled open state. */
  open?: boolean;
  /** Toggle callback for controlled open state. */
  onToggle?: (next: boolean) => void;
  /** When true, hides the built-in pill button (parent renders its own inline pill). */
  hideToggle?: boolean;
  /** Optional callback whenever travel mode changes. */
  onModeChange?: (mode: TravelModeId) => void;
  /** Optional callback whenever progress (0..1) changes. */
  onProgressChange?: (progress: number) => void;
}

/**
 * Compact collapsible Travel Mode & Route Tracker (0B PII).
 * Builds marker DOM nodes once (zero 60fps innerHTML thrashing), honors
 * `prefers-reduced-motion`, pauses on hidden tabs, and projects optional
 * user-initiated GPS coordinates onto the nearest route polyline segment.
 */
export const TravelModeTracker: React.FC<TravelModeTrackerProps> = ({
  routeCoords,
  map,
  maplibreglRef,
  destinationLabel = "Destination",
  initialMode = "walk",
  open,
  onToggle,
  hideToggle = false,
  onModeChange,
  onProgressChange,
}) => {
  const [internalOpen, setInternalOpen] = useState<boolean>(false);
  const isOpen = open ?? internalOpen;
  const setIsOpen = useCallback(
    (next: boolean) => {
      if (onToggle) onToggle(next);
      else setInternalOpen(next);
    },
    [onToggle]
  );

  const [mode, setMode] = useState<TravelModeId>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const [progress, setProgress] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [gpsActive, setGpsActive] = useState<boolean>(false);
  const [gpsMsg, setGpsMsg] = useState<string>("");
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);

  const markerRef = useRef<maplibregl.Marker | null>(null);
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const markerDomRef = useRef<MarkerDomRefs | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const progressRef = useRef<number>(0);
  const gpsWatchRef = useRef<number | null>(null);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const routeCoordsRef = useRef<[number, number][]>(routeCoords);

  useEffect(() => {
    routeCoordsRef.current = routeCoords;
  }, [routeCoords]);

  const modeCfg = TRAVEL_MODES[mode];
  const hasRoute = routeCoords.length >= 2;
  const routeKey = hasRoute
    ? `${routeCoords.length}:${routeCoords[0][0].toFixed(5)},${routeCoords[0][1].toFixed(5)}:${routeCoords[routeCoords.length - 1][0].toFixed(5)},${routeCoords[routeCoords.length - 1][1].toFixed(5)}`
    : "";

  const sample = useMemo(
    () => (hasRoute ? getPointAlongCoords(routeCoords, progress) : null),
    [hasRoute, routeCoords, progress]
  );
  const totalKm = sample ? sample.totalMeters / 1000 : 0;
  const coveredKm = totalKm * progress;
  const remKm = Math.max(0, totalKm * (1 - progress));
  const remMins =
    progress >= 0.995 ? 0 : Math.max(1, Math.round((remKm / modeCfg.speedKmh) * 60));

  const stopAnim = useCallback(() => {
    setPlaying(false);
    lastTsRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopGps = useCallback(() => {
    if (
      gpsWatchRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      try {
        navigator.geolocation.clearWatch(gpsWatchRef.current);
      } catch {
        // ignore cleanup error
      }
    }
    gpsWatchRef.current = null;
    setGpsActive(false);
  }, []);

  const removeMarkers = useCallback(() => {
    markerRef.current?.remove();
    markerRef.current = null;
    markerDomRef.current = null;
    startMarkerRef.current?.remove();
    startMarkerRef.current = null;
  }, []);

  // Live prefers-reduced-motion listener
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      if (e.matches) stopAnim();
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [stopAnim]);

  // Reset progress cleanly when the active route changes
  useEffect(() => {
    stopAnim();
    progressRef.current = 0;
    setProgress(0);
    if (!hasRoute) {
      stopGps();
      setGpsMsg("");
    }
  }, [routeKey, hasRoute, stopAnim, stopGps]);

  // Sync external progressRef
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  // Clean unmount teardown
  useEffect(() => {
    return () => {
      stopAnim();
      stopGps();
      removeMarkers();
    };
  }, [stopAnim, stopGps, removeMarkers]);

  // Escape closes uncontrolled/controlled tracker cleanly
  useEffect(() => {
    if (!isOpen || hideToggle) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        setIsOpen(false);
        toggleBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, hideToggle, setIsOpen]);

  // Create & cleanly destroy markers when map/route/visibility changes
  const showMarkers = Boolean(map && maplibreglRef && hasRoute);
  useEffect(() => {
    if (!showMarkers || !map || !maplibreglRef) {
      removeMarkers();
      return;
    }

    const sEl = document.createElement("div");
    sEl.setAttribute("aria-label", "Starting point");
    sEl.style.width = "16px";
    sEl.style.height = "16px";
    sEl.style.borderRadius = "9999px";
    sEl.style.background = "#fcfbf8";
    sEl.style.border = "3px solid #137a55";
    sEl.style.boxShadow = "0 0 0 5px rgba(19,122,85,0.22)";
    sEl.style.pointerEvents = "none";

    const dom = createTravelerMarkerDom(mode);
    markerDomRef.current = dom;

    const startMarker = new maplibreglRef.Marker({ element: sEl })
      .setLngLat(routeCoords[0])
      .addTo(map);
    const movingMarker = new maplibreglRef.Marker({ element: dom.root, anchor: "bottom" })
      .setLngLat(getPointAlongCoords(routeCoords, progressRef.current)?.lngLat ?? routeCoords[0])
      .addTo(map);

    startMarkerRef.current = startMarker;
    markerRef.current = movingMarker;

    return () => {
      startMarker.remove();
      movingMarker.remove();
      if (startMarkerRef.current === startMarker) startMarkerRef.current = null;
      if (markerRef.current === movingMarker) markerRef.current = null;
      if (markerDomRef.current === dom) markerDomRef.current = null;
    };
    // Recreate only when map instance, MapLibre ref, or marker visibility toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMarkers, map, maplibreglRef, removeMarkers]);

  // Update start pin position when route geometry changes
  useEffect(() => {
    if (startMarkerRef.current && hasRoute) {
      startMarkerRef.current.setLngLat(routeCoords[0]);
    }
  }, [routeCoords, hasRoute]);

  // Update marker icon/color/label ONLY when mode changes (zero per-frame DOM thrashing)
  useEffect(() => {
    const dom = markerDomRef.current;
    if (!dom) return;
    dom.badge.textContent = modeCfg.label;
    dom.badge.style.background = modeCfg.color;
    dom.badge.style.color = modeCfg.inkColor;
    dom.circle.style.borderColor = modeCfg.color;
    dom.circle.replaceChildren(buildModeSvgElement(mode, 18, modeCfg.color));
  }, [mode, modeCfg, showMarkers]);

  // Per-frame position update: ONLY calls setLngLat
  useEffect(() => {
    if (markerRef.current && sample) {
      markerRef.current.setLngLat(sample.lngLat);
    }
  }, [sample]);

  // Clean requestAnimationFrame simulation loop (no setState inside updater; pauses on hidden tab)
  useEffect(() => {
    if (!playing || reducedMotion || !hasRoute) return;

    const cancelRaf = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastTsRef.current = null;
    };

    const tick = (ts: number) => {
      if (document.hidden) {
        cancelRaf();
        setPlaying(false);
        return;
      }
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dtSec = Math.min(0.1, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;

      const next = Math.min(1, progressRef.current + (dtSec * speed) / modeCfg.simDurationSec);
      progressRef.current = next;
      setProgress(next);
      onProgressChange?.(next);

      if (next >= 1) {
        cancelRaf();
        setPlaying(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelRaf();
        setPlaying(false);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancelRaf();
    };
  }, [playing, reducedMotion, hasRoute, speed, modeCfg.simDurationSec, onProgressChange]);

  const applyProgress = (nextVal: number) => {
    const next = Math.max(0, Math.min(1, nextVal));
    progressRef.current = next;
    setProgress(next);
    onProgressChange?.(next);
  };

  const handleModeSelect = (nextMode: TravelModeId) => {
    setMode(nextMode);
    onModeChange?.(nextMode);
  };

  const handlePlayToggle = () => {
    if (reducedMotion || !hasRoute) return;
    stopGps();
    setGpsMsg("");
    if (playing) {
      stopAnim();
    } else {
      if (progressRef.current >= 0.995) {
        progressRef.current = 0;
        setProgress(0);
        onProgressChange?.(0);
      }
      lastTsRef.current = null;
      setPlaying(true);
    }
  };

  const handleReset = () => {
    stopAnim();
    stopGps();
    setGpsMsg("");
    applyProgress(0);
  };

  const handleGpsToggle = () => {
    if (gpsActive) {
      stopGps();
      setGpsMsg("");
      return;
    }
    if (!hasRoute) {
      setGpsMsg("No route active yet.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsMsg("Browser GPS unavailable — drag the slider to preview (SIMULATED).");
      return;
    }
    stopAnim();
    setGpsActive(true);
    setGpsMsg("Waiting for GPS fix · Stays in browser memory · 0B PII");
    gpsWatchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const cur: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const projected = projectPointOntoPolyline(routeCoordsRef.current, cur);
        if (!projected) return;
        if (projected.offsetMeters > 5000) {
          stopGps();
          setGpsMsg(
            `Outside Bengaluru route (${(projected.offsetMeters / 1000).toFixed(0)} km away) — use the slider to preview (SIMULATED).`
          );
          return;
        }
        progressRef.current = projected.progress;
        setProgress(projected.progress);
        onProgressChange?.(projected.progress);
        setGpsMsg(
          `GPS snapped to route (${Math.round(projected.offsetMeters)}m off-line, ±${Math.round(pos.coords.accuracy || 0)}m) · Stays in browser memory · 0B PII`
        );
      },
      () => {
        stopGps();
        setGpsMsg("Location permission declined — use the slider (SIMULATED).");
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  };

  const pct = Math.round(progress * 100);

  return (
    <>
      {isOpen && (
        <div
          id="travel-tracker-panel"
          className="frosted-panel"
          role="region"
          aria-label="Travel mode and route tracker"
          style={{
            width: "min(312px, calc(100vw - 20px))",
            maxHeight: "min(340px, 46dvh)",
            overflowY: "auto",
            borderRadius: 16,
            padding: 12,
            fontFamily: "var(--font-sans)",
            color: "var(--text-primary)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-primary)" }}>
                  {modeCfg.label} ·{" "}
                  {pct >= 100
                    ? `Arrived at ${destinationLabel}`
                    : pct === 0
                      ? "At Start"
                      : `${pct}%`}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    padding: "1px 6px",
                    borderRadius: 6,
                    background: gpsActive ? "var(--accent-sage)" : "var(--accent-amber-soft)",
                    color: gpsActive ? "#ffffff" : "var(--accent-amber)",
                    border: `1px solid ${gpsActive ? "var(--accent-sage)" : "#d97706"}`,
                  }}
                >
                  {gpsActive ? "LIVE GPS" : "SIMULATED"}
                </span>
              </div>
              <div
                className="tabular-plain"
                style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}
              >
                {totalKm > 0 ? `${coveredKm.toFixed(1)} / ${totalKm.toFixed(1)} km · ` : ""}
                {pct >= 100 ? "Done" : `Est. ~${remMins} min (${modeCfg.speedKmh} km/h)`}
              </div>
              {pct < 100 && (
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>
                  Mode-speed estimate · Steps show base road time
                </div>
              )}
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Close trip tracker"
              style={{ padding: 4 }}
            >
              <X size={14} />
            </button>
          </div>

          {/* 4 Travel Mode Selector Pills (Set B AA contrast) */}
          <div
            role="group"
            aria-label="Travel mode preference"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 6,
              marginBottom: 10,
            }}
          >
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
                    justifyContent: "center",
                    gap: 2,
                    minHeight: 46,
                    padding: "5px 2px",
                    borderRadius: 12,
                    border: `1px solid ${active ? m.color : "var(--border-subtle)"}`,
                    background: active ? m.color : "#ffffff",
                    color: active ? m.inkColor : "var(--text-primary)",
                    cursor: "pointer",
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1.15,
                  }}
                >
                  <ModeIcon mode={id} size={16} color={active ? m.inkColor : "#181b1e"} />
                  <span>{m.label}</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      opacity: active ? 0.92 : 0.78,
                    }}
                  >
                    {m.speedKmh}k/h
                  </span>
                </button>
              );
            })}
          </div>

          {/* Play / Scrubber / Speed / Reset / Optional GPS */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              data-tour="tracker-play-btn"
              onClick={handlePlayToggle}
              disabled={reducedMotion || !hasRoute}
              title={
                reducedMotion
                  ? "Auto-animation disabled by reduced-motion setting; use the slider"
                  : undefined
              }
              style={{
                minHeight: 34,
                padding: "5px 10px",
                borderRadius: 8,
                border: "none",
                background: "var(--text-primary)",
                color: "#fcfbf8",
                fontSize: 12,
                fontWeight: 700,
                cursor: reducedMotion || !hasRoute ? "not-allowed" : "pointer",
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
              aria-label="Scrub position along route"
              onChange={(e) => {
                stopAnim();
                if (gpsActive) {
                  stopGps();
                  setGpsMsg("");
                }
                applyProgress(Number(e.target.value) / 100);
              }}
              style={{ flex: 1, minWidth: 80, accentColor: modeCfg.color, cursor: "pointer" }}
            />
            {reducedMotion && (
              <>
                <button
                  type="button"
                  aria-label="Step back 10 percent"
                  onClick={() => applyProgress(progressRef.current - 0.1)}
                  style={{
                    minHeight: 32,
                    padding: "4px 6px",
                    borderRadius: 8,
                    border: "1px solid var(--border-subtle)",
                    background: "#ffffff",
                    color: "var(--text-primary)",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  −10%
                </button>
                <button
                  type="button"
                  aria-label="Step forward 10 percent"
                  onClick={() => applyProgress(progressRef.current + 0.1)}
                  style={{
                    minHeight: 32,
                    padding: "4px 6px",
                    borderRadius: 8,
                    border: "1px solid var(--border-subtle)",
                    background: "#ffffff",
                    color: "var(--text-primary)",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  +10%
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              aria-label={`Simulation speed ${speed}x`}
              disabled={reducedMotion}
              style={{
                minHeight: 34,
                padding: "4px 7px",
                borderRadius: 8,
                border: "1px solid var(--border-subtle)",
                background: "#ffffff",
                color: "var(--text-primary)",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: reducedMotion ? "not-allowed" : "pointer",
              }}
            >
              {speed}×
            </button>
            <button
              type="button"
              aria-label="Reset to start point"
              onClick={handleReset}
              style={{
                minHeight: 34,
                padding: "4px 8px",
                borderRadius: 8,
                border: "1px solid var(--border-subtle)",
                background: "#ffffff",
                color: "var(--text-primary)",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              ↺
            </button>
            <button
              type="button"
              aria-pressed={gpsActive}
              onClick={handleGpsToggle}
              title="Optional device GPS — stays in browser memory, 0B PII"
              style={{
                minHeight: 34,
                padding: "4px 9px",
                borderRadius: 8,
                border: `1px solid ${gpsActive ? "var(--accent-sage)" : "var(--border-subtle)"}`,
                background: gpsActive ? "var(--accent-sage)" : "#ffffff",
                color: gpsActive ? "#ffffff" : "var(--accent-sage-text)",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              GPS
            </button>
          </div>

          <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-secondary)" }}>
            {gpsMsg ||
              (reducedMotion
                ? "Reduced motion active · Use slider or ±10% to step along route · Stays in browser memory · 0B PII"
                : "Simulated preview · Optional GPS stays in browser memory · 0B PII")}
          </div>
        </div>
      )}

      {!hideToggle && (
        <button
          ref={toggleBtnRef}
          type="button"
          className="frosted-pill tracker-pill-btn"
          aria-expanded={isOpen}
          aria-controls="travel-tracker-panel"
          onClick={() => setIsOpen(!isOpen)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            minHeight: 34,
            padding: "6px 12px",
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            color: isOpen ? "var(--accent-sage-text)" : "var(--text-primary)",
            borderColor: isOpen ? "var(--accent-sage)" : undefined,
            background: isOpen ? "var(--accent-sage-soft)" : undefined,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <ModeIcon mode={mode} size={14} color={isOpen ? "#0f5f42" : modeCfg.color} />
          <span>Track Trip</span>
        </button>
      )}
    </>
  );
};

export default TravelModeTracker;
