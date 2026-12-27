import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Layers } from "lucide-react";
import { splitBaseGeoJson } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type { GeoJsonCorridorProps } from "../../types/api";
import { EdgeClickPopover } from "./EdgeClickPopover";

const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export const MapCanvas: React.FC = () => {
  const {
    baseMap,
    baseGeoJson,
    simulation,
    policePing,
    showNaiveOverlay,
    previewRepairId,
    setPreviewRepairId,
    setSelectedEdge,
  } = useApp();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedCityRef = useRef<string | null>(null);
  const [loadedCity, setLoadedCity] = useState<string | null>(null);
  const prevCorridorIdsRef = useRef<string[]>([]);
  const prevWardIdsRef = useRef<string[]>([]);
  const [mapLoaded, setMapLoaded] = useState<boolean>(false);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  const [layers, setLayers] = useState({
    unlit: true,
    stairs: true,
    transit: true,
    disrupted: true,
    naive: true,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    let resizeObserver: ResizeObserver | null = null;
    let canvas: HTMLCanvasElement | null = null;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };

    try {
      const center: [number, number] =
        baseMap?.center && baseMap.center.length >= 2
          ? [baseMap.center[0], baseMap.center[1]]
          : [74.24, 16.701];

      const map = new maplibregl.Map({
        container,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: "background",
              type: "background",
              paint: { "background-color": "#f4f0e6" },
            },
          ],
        },
        center,
        zoom: baseMap?.zoom ?? 12.5,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

      canvas = map.getCanvas();
      canvas.addEventListener("webglcontextlost", onContextLost, false);

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          map.resize();
        });
        resizeObserver.observe(container);
      }

      map.on("load", () => {
        // Ward polygons (subtle muted context; isolated wards tinted via feature-state)
        map.addSource("wards", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        map.addLayer({
          id: "wards-fill",
          type: "fill",
          source: "wards",
          paint: {
            "fill-color": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              "#c2410c",
              "#e4ddd0",
            ],
            "fill-opacity": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              0.24,
              0.28,
            ],
          },
        });

        map.addLayer({
          id: "wards-outline",
          type: "line",
          source: "wards",
          paint: {
            "line-color": [
              "case",
              ["boolean", ["feature-state", "isolated"], false],
              "#9a2c20",
              "#c4bba8",
            ],
            "line-width": 1.2,
            "line-opacity": 0.65,
          },
        });

        // Primary base corridor graph (strictly corridors ONLY — updated via setFeatureState!)
        map.addSource("corridors", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        // Auxiliary attribute hints underneath main status line so blocked/caution/repaired stay crisp
        map.addLayer({
          id: "corridors-unlit",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "lit"], false],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 5,
            "line-color": "#78716c",
            "line-dasharray": [2, 2],
            "line-opacity": 0.35,
          },
        });

        map.addLayer({
          id: "corridors-stairs",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "step_free"], false],
          layout: { "line-cap": "butt" },
          paint: {
            "line-width": 5.5,
            "line-color": "#b86b35",
            "line-dasharray": [1, 2],
            "line-opacity": 0.42,
          },
        });

        map.addLayer({
          id: "corridors-transit",
          type: "line",
          source: "corridors",
          filter: ["==", ["get", "mode"], "bus"],
          paint: {
            "line-width": 4.5,
            "line-color": "#1e3a5f",
            "line-opacity": 0.35,
          },
        });

        map.addLayer({
          id: "corridors-line",
          type: "line",
          source: "corridors",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-width": [
              "case",
              ["boolean", ["feature-state", "blocked"], false],
              3.2,
              ["boolean", ["feature-state", "repaired"], false],
              3.2,
              ["boolean", ["feature-state", "caution"], false],
              2.8,
              2.3,
            ],
            "line-opacity": 0.88,
            "line-color": [
              "case",
              ["boolean", ["feature-state", "repaired"], false],
              "#2c5e4f",
              ["boolean", ["feature-state", "blocked"], false],
              "#9a2c20",
              ["boolean", ["feature-state", "caution"], false],
              "#b86b35",
              ["==", ["get", "mode"], "bus"],
              "#2c5e4f",
              ["==", ["get", "mode"], "bridge"],
              "#1e3a5f",
              "#b5afa2",
            ],
          },
        });

        // Wide invisible hit-target layer for effortless clicking on corridors
        map.addLayer({
          id: "corridors-hit",
          type: "line",
          source: "corridors",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-width": 10, "line-opacity": 0, "line-color": "#000000" },
        });

        // Tiny separate overlay sources (fast updates — never touches the 14k+ corridors source!)
        map.addSource("active-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("naive-route", { type: "geojson", data: EMPTY_FC });
        map.addSource("disrupted-edges", { type: "geojson", data: EMPTY_FC });

        map.addLayer({
          id: "disrupted-line",
          type: "line",
          source: "disrupted-edges",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 4,
            "line-color": "#9a2c20",
            "line-dasharray": [3, 2],
            "line-opacity": 0.9,
          },
        });

        map.addLayer({
          id: "naive-route-line",
          type: "line",
          source: "naive-route",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: {
            "line-width": 2.8,
            "line-color": "#b86b35",
            "line-dasharray": [4, 3],
            "line-opacity": 0.88,
          },
        });

        map.addLayer({
          id: "active-route-halo",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-width": 7, "line-color": "#ffffff", "line-opacity": 0.92 },
        });

        map.addLayer({
          id: "active-route-line",
          type: "line",
          source: "active-route",
          layout: { "line-cap": "butt", "line-join": "round" },
          paint: { "line-width": 4, "line-color": "#2c5e4f", "line-dasharray": [3, 2] },
        });

        // POI markers (Hospital = crimson, School = indigo/blue, Market = amber)
        map.addSource("pois", {
          type: "geojson",
          data: EMPTY_FC,
          promoteId: "id",
        });

        map.addLayer({
          id: "pois-circle",
          type: "circle",
          source: "pois",
          paint: {
            "circle-radius": [
              "match",
              ["get", "poi_type"],
              "hospital",
              6.5,
              5,
            ],
            "circle-color": [
              "match",
              ["get", "poi_type"],
              "hospital",
              "#9a2c20",
              "school",
              "#1e3a5f",
              "market",
              "#b45309",
              "#2c5e4f",
            ],
            "circle-stroke-width": 2,
            "circle-stroke-color": "#fcfbf8",
          },
        });

        map.on("mouseenter", "corridors-hit", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "corridors-hit", () => {
          map.getCanvas().style.cursor = "";
        });

        map.on("click", "corridors-hit", (e) => {
          const feature = e.features?.[0];
          if (!feature) return;
          const props = (feature.properties ?? {}) as Partial<GeoJsonCorridorProps>;
          const id = String(props.id ?? props.corridor_id ?? feature.id ?? "");
          setSelectedEdge({
            id,
            name: String(props.name ?? props.display_name ?? `Corridor ${id}`),
            mode: props.mode ?? props.ui_mode ?? "road",
            lit: Boolean(props.lit),
            lit_source: props.lit_source ?? "highway_proxy",
            step_free: Boolean(props.step_free ?? true),
            step_source: props.step_source ?? "osm_tag",
            static_caution_tier: Number(props.static_caution_tier ?? 0),
            dynamic_gate_tag: props.dynamic_gate_tag ?? null,
            default_fault_type: props.default_fault_type,
            repair_id: props.repair_id ?? null,
          });
        });

        setMapLoaded(true);
      });

      mapRef.current = map;
    } catch {
      setWebglFailed(true);
    }

    return () => {
      if (canvas) {
        canvas.removeEventListener("webglcontextlost", onContextLost);
      }
      resizeObserver?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      loadedCityRef.current = null;
      setLoadedCity(null);
      prevCorridorIdsRef.current = [];
      prevWardIdsRef.current = [];
      setMapLoaded(false);
    };
  }, []);

  // Only call setData on base sources when the CITY actually changes (and after map load)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;
    if (!baseMap || !baseGeoJson) {
      loadedCityRef.current = null;
      setLoadedCity(null);
      return;
    }
    if (loadedCityRef.current === baseMap.city_id) return;

    const corridorsSrc = map.getSource("corridors") as maplibregl.GeoJSONSource | undefined;
    const wardsSrc = map.getSource("wards") as maplibregl.GeoJSONSource | undefined;
    const poisSrc = map.getSource("pois") as maplibregl.GeoJSONSource | undefined;
    if (!corridorsSrc) return;

    const split = splitBaseGeoJson(baseGeoJson);

    // Clear stale feature-states from previous city before replacing data
    map.removeFeatureState({ source: "corridors" });
    if (wardsSrc) map.removeFeatureState({ source: "wards" });
    prevCorridorIdsRef.current = [];
    prevWardIdsRef.current = [];

    corridorsSrc.setData(split.corridors as unknown as GeoJSON.FeatureCollection);
    wardsSrc?.setData(split.wards as unknown as GeoJSON.FeatureCollection);
    poisSrc?.setData(split.pois as unknown as GeoJSON.FeatureCollection);

    loadedCityRef.current = baseMap.city_id;
    setLoadedCity(baseMap.city_id);
    map.flyTo({
      center: [baseMap.center[0], baseMap.center[1]],
      zoom: baseMap.zoom,
      duration: 500,
    });
  }, [mapLoaded, baseMap, baseGeoJson]);

  // Fast runtime updates: setFeatureState on base graph + setData ONLY on tiny route overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.isStyleLoaded() || !simulation) return;
    if (simulation.city_id !== loadedCity) return;

    if (map.getSource("corridors")) {
      for (const prevId of prevCorridorIdsRef.current) {
        map.removeFeatureState({ source: "corridors", id: prevId });
      }
      const nextCorridorIds = Object.keys(simulation.corridor_states);
      for (const [id, st] of Object.entries(simulation.corridor_states)) {
        map.setFeatureState(
          { source: "corridors", id },
          {
            blocked: st.status === "disrupted" || st.status === "quorum_blocked",
            caution: st.quorum_status === "CAUTION",
            repaired: st.status === "repaired",
          }
        );
      }
      prevCorridorIdsRef.current = nextCorridorIds;
    }

    if (map.getSource("wards")) {
      for (const prevWardId of prevWardIdsRef.current) {
        map.removeFeatureState({ source: "wards", id: prevWardId });
      }
      const nextWardIds: string[] = [];
      for (const ws of simulation.ward_states ?? []) {
        nextWardIds.push(ws.ward_id);
        map.setFeatureState(
          { source: "wards", id: ws.ward_id },
          { isolated: !ws.reachable }
        );
      }
      prevWardIdsRef.current = nextWardIds;
    }

    const activeSrc = map.getSource("active-route") as maplibregl.GeoJSONSource | undefined;
    if (activeSrc && simulation.routes_geojson) {
      activeSrc.setData(simulation.routes_geojson as unknown as GeoJSON.FeatureCollection);
    }
    const naiveSrc = map.getSource("naive-route") as maplibregl.GeoJSONSource | undefined;
    if (naiveSrc) {
      naiveSrc.setData(
        (showNaiveOverlay && simulation.naive_routes_geojson
          ? simulation.naive_routes_geojson
          : EMPTY_FC) as unknown as GeoJSON.FeatureCollection
      );
    }
    const disruptedSrc = map.getSource("disrupted-edges") as maplibregl.GeoJSONSource | undefined;
    if (disruptedSrc && simulation.disrupted_geojson) {
      disruptedSrc.setData(simulation.disrupted_geojson as unknown as GeoJSON.FeatureCollection);
    }
  }, [mapLoaded, loadedCity, simulation, showNaiveOverlay]);

  // Wire all Map Layer visibility toggles live in WebGL
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded || !map.isStyleLoaded()) return;
    const toggle = (id: string, on: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    };
    toggle("corridors-unlit", layers.unlit);
    toggle("corridors-stairs", layers.stairs);
    toggle("corridors-transit", layers.transit);
    toggle("disrupted-line", layers.disrupted);
    toggle("naive-route-line", layers.naive && showNaiveOverlay);
  }, [mapLoaded, layers, showNaiveOverlay]);

  const topRoi = simulation?.overlays.simulated_planning_roi.top3?.[0];
  const erOverlay = simulation?.overlays.simulated_er_pre_alert;
  const policeOverlay = simulation?.overlays.simulated_police_a9f2;
  const erEtaText =
    erOverlay?.eta_min != null ? `${erOverlay.eta_min.toFixed(1)} min` : "Unreachable";

  return (
    <div className="map-stage">
      {!webglFailed ? (
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      ) : (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            background: "#f4f0e6",
          }}
        >
          <p style={{ fontWeight: 700, marginBottom: 12, fontSize: 13 }}>
            Lightweight SVG Fallback Map (WebGL unavailable)
          </p>
          <svg
            viewBox="0 0 420 220"
            style={{
              width: "100%",
              maxWidth: 420,
              height: "auto",
              background: "#f4f0e6",
              borderRadius: 16,
              border: "1px solid #d4ccbc",
            }}
          >
            <path d="M 40 170 C 120 170, 160 110, 240 105 L 380 55" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
            <path d="M 40 170 C 120 170, 160 110, 240 105 L 380 55" fill="none" stroke="#2c5e4f" strokeWidth="4" strokeLinecap="round" className="route-dash" />
            {showNaiveOverlay && (
              <path d="M 40 170 L 210 140 L 380 55" fill="none" stroke="#b86b35" strokeWidth="2.5" strokeDasharray="6 5" />
            )}
            <circle cx="40" cy="170" r="7" fill="#fcfbf8" stroke="#2c5e4f" strokeWidth="3" />
            <circle cx="380" cy="55" r="7" fill="#252726" stroke="#fcfbf8" strokeWidth="2.5" />
          </svg>
        </div>
      )}

      {/* Non-overlapping top bar for Breadcrumb + Optional Police Overlay Pill */}
      <div className="console-top-bar">
        <div className="console-breadcrumb frosted-pill">
          {(simulation?.route_breadcrumb ?? ["Origin", "GTFS Hub", "Nearest ER"]).join(" → ")}
        </div>

        {policePing && policeOverlay?.active && (
          <div
            className="frosted-pill"
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span className="badge-simulated">SIMULATED PATROL #A9F2</span>
            <span>{policeOverlay.display_name ?? policeOverlay.corridor_segment ?? "Active Corridor"} · 0 Persistent IDs</span>
          </div>
        )}
      </div>

      {/* Bottom-Right Operational Cards + Collapsible Map Layers */}
      <div className="console-right-stack">
        <div className="frosted-panel" style={{ borderRadius: 16, padding: 10, fontSize: 12 }}>
          <button
            type="button"
            onClick={() => setLayersOpen(!layersOpen)}
            aria-expanded={layersOpen}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 0,
              fontSize: 12,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Layers size={14} /> Map Layers
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{layersOpen ? "Hide" : "Show"}</span>
          </button>
          {layersOpen && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 5, fontSize: 11.5 }}>
              {(
                [
                  ["unlit", "Unlit Night Stretches"],
                  ["stairs", "Stepped Stairs"],
                  ["transit", "GTFS / Bus Corridors"],
                  ["disrupted", "Disrupted / Blocked"],
                  ["naive", "Naive GPS Overlay"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={layers[key]}
                    onChange={(e) => setLayers((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="frosted-panel" style={{ borderRadius: 16, padding: 10, fontSize: 12 }}>
          <span className="badge-simulated">SIMULATED ER Pre-Alert</span>
          <div style={{ marginTop: 4, fontWeight: 700 }}>
            {erOverlay?.hospital_name ?? "Central Trauma ER"} · {erEtaText}
          </div>
        </div>

        {topRoi && (
          <div className="frosted-panel" style={{ borderRadius: 16, padding: 10, fontSize: 12 }}>
            <span className="badge-simulated">SIMULATED #1 Repair ROI</span>
            <div style={{ marginTop: 4, fontWeight: 700 }}>
              {topRoi.display_name} (+{topRoi.delta_access_pp}pp)
            </div>
            <button
              type="button"
              className={`btn ${previewRepairId === topRoi.repair_id ? "btn-primary" : ""}`}
              style={{ width: "100%", marginTop: 8, padding: "5px 10px", fontSize: 11.5, borderRadius: 10 }}
              onClick={() =>
                setPreviewRepairId(previewRepairId === topRoi.repair_id ? null : topRoi.repair_id)
              }
            >
              {previewRepairId === topRoi.repair_id ? "Repair Preview Active" : "Preview Repair"}
            </button>
          </div>
        )}
      </div>

      <EdgeClickPopover />
    </div>
  );
};
