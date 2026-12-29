import type {
  BaseMapResponse,
  BenchmarkRow,
  CityId,
  CitySummary,
  CorridorRuntimeState,
  FaultCardItem,
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  HealthResponse,
  SimulateRequest,
  SimulateResponse,
  WardMeta,
} from "../types/api";

export const PILOT_CORRIDORS_TOTAL = 49;
export const BLR_CORRIDORS_TOTAL = 14376;

export const MOCK_CITIES: CitySummary[] = [
  {
    city_id: "synthetic_pilot",
    display_name: "Synthetic 6-Ward Pilot",
    available: true,
    center: [74.24, 16.701],
    zoom: 13.2,
    corridor_count: PILOT_CORRIDORS_TOTAL,
    has_full_gtfs: true,
    has_pmtiles: false,
  },
  {
    city_id: "bengaluru",
    display_name: "Bengaluru (Central Option B)",
    available: true,
    center: [77.5946, 12.9716],
    zoom: 12.2,
    corridor_count: BLR_CORRIDORS_TOTAL,
    has_full_gtfs: true,
    has_pmtiles: false,
  },
  {
    city_id: "pune",
    display_name: "Pune Baked Graph",
    available: false,
    center: [73.8567, 18.5204],
    zoom: 12.0,
    corridor_count: 0,
    has_full_gtfs: false,
    has_pmtiles: false,
  },
  {
    city_id: "kolhapur",
    display_name: "Kolhapur Baked Graph",
    available: false,
    center: [74.2433, 16.705],
    zoom: 12.5,
    corridor_count: 0,
    has_full_gtfs: false,
    has_pmtiles: false,
  },
];

export const MOCK_HEALTH: HealthResponse = {
  status: "ok",
  rss_mb: 55,
  rss_method: "mock_offline",
  memory_limit_mb: 512,
  loaded_city: "synthetic_pilot",
  available_cities: MOCK_CITIES,
  nodes_count: 31,
  edges_count: 98,
  raw_edge_count: 98,
  corridors_count: PILOT_CORRIDORS_TOTAL,
  dead_corridors: 0,
  fault_version: 1,
  lit_osm_pct: 84.1,
  step_osm_pct: 86.2,
  pii_stored_bytes: 0,
  benchmark_50k_ms: 42.5,
};

const BLR_WARD_NAMES: string[] = [
  "Chickpet / KR Market",
  "Jayanagar",
  "Basavanagudi",
  "Malleshwaram",
  "Shivajinagar",
  "Indiranagar",
  "Koramangala",
  "Shanthinagar",
  "Gandhi Nagar",
  "Chamarajpet",
  "Majestic / Kempegowda",
  "Vasanth Nagar",
  "Ulsoor",
  "Frazer Town",
  "Rajajinagar",
  "Seshadripuram",
  "Wilson Garden",
  "BTM Layout",
  "JP Nagar",
  "Richmond Town",
];

function buildMockBlrWards(): WardMeta[] {
  return BLR_WARD_NAMES.map((ward_name, idx) => {
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    return {
      ward_id: `W${idx + 1}`,
      ward_name,
      centroid_idx: idx + 1,
      lat: Number((12.93 + row * 0.022).toFixed(4)),
      lon: Number((77.565 + col * 0.018).toFixed(4)),
      peak_demand: 260 + (idx % 6) * 45,
      population: 32000 + (idx % 5) * 4200,
    };
  });
}

function squarePolygon(lon: number, lat: number, d = 0.004): number[][][] {
  return [
    [
      [lon - d, lat - d],
      [lon + d, lat - d],
      [lon + d, lat + d],
      [lon - d, lat + d],
      [lon - d, lat - d],
    ],
  ];
}

export function getMockGeoJson(cityId: CityId): GeoJsonFeatureCollection {
  const isBlr = cityId === "bengaluru";
  if (isBlr) {
    const corridors: GeoJsonFeature[] = [
      {
        type: "Feature",
        id: "C_770_Kanakapura_Road",
        geometry: {
          type: "LineString",
          coordinates: [
            [77.575, 12.935],
            [77.585, 12.955],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "C_770_Kanakapura_Road",
          corridor_id: "C_770_Kanakapura_Road",
          name: "Kanakapura Rd Corridor",
          display_name: "Kanakapura Rd Corridor",
          mode: "road",
          ui_mode: "road",
          default_fault_type: "waterlogging",
          lit: false,
          lit_source: "highway_proxy",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 1,
          dynamic_gate_tag: "DYNAMIC_5OF5_GATE",
          repair_id: "REP_BLR_1",
        },
      },
      {
        type: "Feature",
        id: "C_Victoria_Link",
        geometry: {
          type: "LineString",
          coordinates: [
            [77.585, 12.955],
            [77.595, 12.965],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "C_Victoria_Link",
          corridor_id: "C_Victoria_Link",
          name: "Victoria Hospital Approach",
          display_name: "Victoria Hospital Approach",
          mode: "road",
          ui_mode: "road",
          default_fault_type: "lane_cut",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "C_Namma_Green",
        geometry: {
          type: "LineString",
          coordinates: [
            [77.575, 12.935],
            [77.595, 12.965],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "C_Namma_Green",
          corridor_id: "C_Namma_Green",
          name: "Namma Metro Green Line",
          display_name: "Namma Metro Green Line",
          mode: "bus",
          ui_mode: "bus",
          default_fault_type: "lane_cut",
          lit: true,
          lit_source: "assumed_transit",
          step_free: true,
          step_source: "assumed_transit",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
    ];

    const wards: GeoJsonFeature[] = buildMockBlrWards()
      .slice(0, 6)
      .map((w) => ({
        type: "Feature",
        id: w.ward_id,
        geometry: {
          type: "Polygon",
          coordinates: squarePolygon(w.lon ?? 77.5946, w.lat ?? 12.9716, 0.008),
        },
        properties: {
          feature_kind: "ward",
          id: w.ward_id,
          ward_id: w.ward_id,
          ward_name: w.ward_name,
          name: w.ward_name,
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      }));

    const pois: GeoJsonFeature[] = [
      {
        type: "Feature",
        id: "H_VICTORIA",
        geometry: { type: "Point", coordinates: [77.574, 12.963] },
        properties: {
          feature_kind: "poi",
          id: "H_VICTORIA",
          poi_id: "H_VICTORIA",
          poi_name: "Victoria Hospital ER",
          poi_type: "hospital",
          er_capacity: 120,
          name: "Victoria Hospital ER",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
    ];

    return { type: "FeatureCollection", features: [...corridors, ...wards, ...pois] };
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: "C_North_Main",
        geometry: {
          type: "LineString",
          coordinates: [
            [74.225, 16.715],
            [74.245, 16.715],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "C_North_Main",
          corridor_id: "C_North_Main",
          name: "North Arterial Ave",
          display_name: "North Arterial Ave",
          mode: "road",
          ui_mode: "road",
          default_fault_type: "lane_cut",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "S8_South_Underpass",
        geometry: {
          type: "LineString",
          coordinates: [
            [74.225, 16.695],
            [74.245, 16.695],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "S8_South_Underpass",
          corridor_id: "S8_South_Underpass",
          name: "South Underpass",
          display_name: "South Underpass",
          mode: "road",
          ui_mode: "road",
          default_fault_type: "waterlogging",
          lit: false,
          lit_source: "highway_proxy",
          step_free: false,
          step_source: "osm_tag",
          static_caution_tier: 1,
          dynamic_gate_tag: "DYNAMIC_5OF5_GATE",
        },
      },
      {
        type: "Feature",
        id: "B4_SouthEast_Culvert",
        geometry: {
          type: "LineString",
          coordinates: [
            [74.245, 16.695],
            [74.26, 16.705],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "B4_SouthEast_Culvert",
          corridor_id: "B4_SouthEast_Culvert",
          name: "SouthEast Culvert Bridge",
          display_name: "SouthEast Culvert Bridge",
          mode: "bridge",
          ui_mode: "bridge",
          default_fault_type: "broken_bridge",
          lit: true,
          lit_source: "osm_tag",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 2,
          dynamic_gate_tag: null,
          repair_id: "REP_1",
        },
      },
      {
        type: "Feature",
        id: "GTFS_Loop",
        geometry: {
          type: "LineString",
          coordinates: [
            [74.225, 16.715],
            [74.26, 16.705],
          ],
        },
        properties: {
          feature_kind: "corridor",
          id: "GTFS_Loop",
          corridor_id: "GTFS_Loop",
          name: "City Bus Rapid Loop",
          display_name: "City Bus Rapid Loop",
          mode: "bus",
          ui_mode: "bus",
          default_fault_type: "lane_cut",
          lit: true,
          lit_source: "assumed_transit",
          step_free: true,
          step_source: "assumed_transit",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "W1",
        geometry: { type: "Polygon", coordinates: squarePolygon(74.225, 16.712, 0.005) },
        properties: {
          feature_kind: "ward",
          id: "W1",
          ward_id: "W1",
          ward_name: "Ward 1 North",
          name: "Ward 1 North",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "W6",
        geometry: { type: "Polygon", coordinates: squarePolygon(74.26, 16.695, 0.005) },
        properties: {
          feature_kind: "ward",
          id: "W6",
          ward_id: "W6",
          ward_name: "Ward 6 Outer SE",
          name: "Ward 6 Outer SE",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "H1_Central_ER",
        geometry: { type: "Point", coordinates: [74.26, 16.705] },
        properties: {
          feature_kind: "poi",
          id: "H1_Central_ER",
          poi_id: "H1_Central_ER",
          poi_name: "Central Trauma ER",
          poi_type: "hospital",
          er_capacity: 120,
          name: "Central Trauma ER",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "S1_City_School",
        geometry: { type: "Point", coordinates: [74.245, 16.715] },
        properties: {
          feature_kind: "poi",
          id: "S1_City_School",
          poi_id: "S1_City_School",
          poi_name: "Municipal High School",
          poi_type: "school",
          name: "Municipal High School",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
      {
        type: "Feature",
        id: "M1_Central_Market",
        geometry: { type: "Point", coordinates: [74.236, 16.702] },
        properties: {
          feature_kind: "poi",
          id: "M1_Central_Market",
          poi_id: "M1_Central_Market",
          poi_name: "Central Public Market",
          poi_type: "market",
          name: "Central Public Market",
          mode: "road",
          lit: true,
          lit_source: "official_gis",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
    ],
  };
}

export function getMockBaseMap(
  cityId: CityId,
  activeFaultsOverride?: FaultCardItem[],
  faultVersion = 1,
  gateOverridden = false
): BaseMapResponse {
  const isBlr = cityId === "bengaluru";
  const geojson = getMockGeoJson(cityId);
  const corridorFeatures = geojson.features.filter(
    (f) => !f.properties.feature_kind || f.properties.feature_kind === "corridor"
  );

  const activeFaults = activeFaultsOverride ?? [];
  const blockedCount = activeFaults.filter((f) => f.status === "EDGE_BLOCK").length;
  const cautionCount = activeFaults.filter((f) => f.status === "CAUTION").length;
  const unverifiedCount = activeFaults.filter((f) => f.status === "UNVERIFIED_LOGGED").length;

  return {
    city_id: cityId,
    display_name: isBlr ? "Bengaluru (Central Option B)" : "Synthetic 6-Ward Pilot",
    center: isBlr ? [77.5946, 12.9716] : [74.24, 16.701],
    zoom: isBlr ? 12.2 : 13.2,
    has_full_gtfs: true,
    has_pmtiles: false,
    geojson_url: `/api/base-map/geojson?city_id=${cityId}`,
    base_map_geojson: geojson as unknown as Record<string, unknown>,
    dynamic_gate_tag: "DYNAMIC_5OF5_GATE",
    dynamic_gate_corridor_id: isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass",
    dynamic_gate_repair_id: isBlr ? "REP_BLR_1" : "REP_1",
    corridors_total: isBlr ? BLR_CORRIDORS_TOTAL : PILOT_CORRIDORS_TOTAL,
    nodes_count: isBlr ? 12100 : 31,
    edges_count: isBlr ? 28752 : 98,
    raw_edge_count: isBlr ? 28752 : 98,
    lit_osm_pct: isBlr ? 91.2 : 84.1,
    step_osm_pct: isBlr ? 98.5 : 86.2,
    intersections: [],
    wards: isBlr
      ? buildMockBlrWards()
      : [
          { ward_id: "W1", ward_name: "Ward 1 North", centroid_idx: 1, lat: 16.712, lon: 74.225, peak_demand: 120, population: 12000 },
          { ward_id: "W6", ward_name: "Ward 6 Outer SE", centroid_idx: 6, lat: 16.695, lon: 74.26, peak_demand: 95, population: 9500 },
        ],
    pois: isBlr
      ? [{ poi_id: "H_VICTORIA", poi_name: "Victoria Hospital ER", lat: 12.963, lon: 77.574, node_idx: 1, poi_type: "hospital", er_capacity: 120 }]
      : [
          { poi_id: "H1_Central_ER", poi_name: "Central Trauma ER", lat: 16.705, lon: 74.26, node_idx: 5, poi_type: "hospital", er_capacity: 120 },
          { poi_id: "S1_City_School", poi_name: "Municipal High School", lat: 16.715, lon: 74.245, node_idx: 3, poi_type: "school" },
          { poi_id: "M1_Central_Market", poi_name: "Central Public Market", lat: 16.702, lon: 74.236, node_idx: 4, poi_type: "market" },
        ],
    corridors: corridorFeatures.map((f, idx) => ({
      corridor_id: f.properties.id,
      corridor_idx: idx,
      cut_rank_pct: idx * 10,
      default_fault_type: f.properties.default_fault_type ?? (f.properties.mode === "bridge" ? "broken_bridge" : "waterlogging"),
      display_name: f.properties.name,
      disruption_tier: f.properties.static_caution_tier,
      dynamic_gate_tag: f.properties.dynamic_gate_tag,
      lit: f.properties.lit,
      lit_source: f.properties.lit_source,
      repair_candidate: f.properties.repair_id ?? null,
      static_caution_tier: f.properties.static_caution_tier,
      step_free: f.properties.step_free,
      step_source: f.properties.step_source,
      ui_mode: f.properties.mode,
    })),
    repairs: isBlr
      ? [
          {
            repair_id: "REP_BLR_1",
            repair_idx: 0,
            display_name: "Kanakapura Rd Drain Culvert",
            primary_corridor: "C_770_Kanakapura_Road",
            est_cost_tier: "Medium",
            lat: 12.945,
            lon: 77.58,
          },
        ]
      : [
          {
            repair_id: "REP_1",
            repair_idx: 0,
            display_name: "SouthEast Culvert Bridge",
            primary_corridor: "B4_SouthEast_Culvert",
            est_cost_tier: "Low",
            lat: 16.698,
            lon: 74.252,
          },
        ],
    active_faults: activeFaults,
    fault_summary: {
      total_tracked: activeFaults.length,
      blocked_count: blockedCount,
      caution_count: cautionCount,
      unverified_count: unverifiedCount,
      fault_version: faultVersion,
      gate_overridden: gateOverridden,
      pii_stored_bytes: 0,
    },
  };
}

const MOCK_BENCHMARK_ROWS: BenchmarkRow[] = [
  {
    sweep_key: "0.0",
    severity_pct: 0,
    mode: "combined",
    gtfs_mode: "full_gtfs",
    repair_id: "none",
    use_caution: true,
    use_crowding: true,
    essential_access_pct: 100.0,
    isolated_wards: 0,
    effective_travel_min: 13.7,
    effective_er_min: 13.7,
    max_edge_load_ratio: 1.04,
    safe_lit_share_pct: 100.0,
    step_free_share_pct: 100.0,
  },
  {
    sweep_key: "10.3",
    severity_pct: 10.3,
    mode: "combined",
    gtfs_mode: "full_gtfs",
    repair_id: "none",
    use_caution: true,
    use_crowding: true,
    essential_access_pct: 100.0,
    isolated_wards: 0,
    effective_travel_min: 14.5,
    effective_er_min: 14.5,
    max_edge_load_ratio: 1.08,
    safe_lit_share_pct: 100.0,
    step_free_share_pct: 100.0,
  },
  {
    sweep_key: "27.6",
    severity_pct: 27.6,
    mode: "combined",
    gtfs_mode: "full_gtfs",
    repair_id: "none",
    use_caution: true,
    use_crowding: true,
    essential_access_pct: 100.0,
    isolated_wards: 0,
    effective_travel_min: 16.4,
    effective_er_min: 16.15,
    max_edge_load_ratio: 0.95,
    safe_lit_share_pct: 100.0,
    step_free_share_pct: 100.0,
  },
  {
    sweep_key: "44.8",
    severity_pct: 44.8,
    mode: "combined",
    gtfs_mode: "full_gtfs",
    repair_id: "none",
    use_caution: true,
    use_crowding: true,
    essential_access_pct: 83.3,
    isolated_wards: 1,
    effective_travel_min: 26.27,
    effective_er_min: 24.54,
    max_edge_load_ratio: 0.99,
    safe_lit_share_pct: 100.0,
    step_free_share_pct: 100.0,
  },
];

export function getMockSimulation(
  req: SimulateRequest,
  activeFaultsOverride?: FaultCardItem[],
  faultVersion = 1,
  gateOverridden = false
): SimulateResponse {
  const cityId = (req.city_id ?? "synthetic_pilot") as CityId;
  const isBlr = cityId === "bengaluru";
  const sev = req.severity_pct ?? 44.8;
  const isSevere = sev >= 27.6;
  const isMod = sev >= 10.3 && sev < 27.6;
  const isRoadOnly = req.gtfs_mode === "road_only";
  const repairBoost = req.preview_repair_id ? 16.7 : 0;
  const roadOnlyAccessPenalty = isRoadOnly && isSevere ? -8.3 : 0;
  const accessPct = Math.max(
    0,
    Math.min(100, (isSevere ? 83.3 : 100.0) + repairBoost + roadOnlyAccessPenalty)
  );
  const totalCorridors = isBlr ? BLR_CORRIDORS_TOTAL : PILOT_CORRIDORS_TOTAL;

  const gateId = isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass";
  const repairCorridorId = isBlr ? "C_770_Kanakapura_Road" : "B4_SouthEast_Culvert";
  const faultMap = new Map((activeFaultsOverride ?? []).map((f) => [f.corridor_id, f]));
  const gateFault = faultMap.get(gateId);
  const gateStatus =
    gateFault?.status ??
    (gateOverridden
      ? "CLEAR"
      : sev >= 27.6
        ? "EDGE_BLOCK"
        : sev >= 10.3
          ? "CAUTION"
          : "CLEAR");
  const gateCount =
    gateFault?.unique_ephemeral_sessions ??
    (gateOverridden ? 0 : sev >= 27.6 ? 5 : sev >= 10.3 ? 3 : 0);
  const blockedQuorumCount = (activeFaultsOverride ?? []).filter((f) => f.status === "EDGE_BLOCK").length;
  const floodCut = Math.round((sev / 100) * totalCorridors);

  const baseErMin = isSevere ? 24.54 : isMod ? 16.15 : 13.7;
  const erMin = isRoadOnly ? Number((baseErMin + (isSevere ? 3.2 : 1.1)).toFixed(2)) : baseErMin;
  const naiveErMin = isSevere ? 35.61 : isMod ? 26.8 : 14.2;
  const deltaMin = Number((erMin - naiveErMin).toFixed(2));

  const corridorStates: Record<string, CorridorRuntimeState> = isBlr
    ? {
        C_770_Kanakapura_Road: {
          status:
            req.preview_repair_id === "REP_BLR_1"
              ? "repaired"
              : gateStatus === "EDGE_BLOCK"
                ? "quorum_blocked"
                : "active",
          quorum_status: gateStatus,
          quorum_count: gateCount,
          load_ratio: isSevere ? 0.99 : 0.86,
          on_active_route: false,
          on_naive_route: true,
        },
        C_Victoria_Link: {
          status: "active",
          quorum_status: "CLEAR",
          quorum_count: 0,
          load_ratio: 0.91,
          on_active_route: true,
          on_naive_route: true,
        },
        C_Namma_Green: {
          status: "active",
          quorum_status: "CLEAR",
          quorum_count: 0,
          load_ratio: 0.84,
          on_active_route: req.gtfs_mode !== "road_only",
          on_naive_route: false,
        },
      }
    : {
        C_North_Main: {
          status: faultMap.get("C_North_Main")?.status === "EDGE_BLOCK" ? "quorum_blocked" : "active",
          quorum_status: faultMap.get("C_North_Main")?.status ?? "CLEAR",
          quorum_count: faultMap.get("C_North_Main")?.unique_ephemeral_sessions ?? 0,
          load_ratio: 0.92,
          on_active_route: true,
          on_naive_route: false,
        },
        S8_South_Underpass: {
          status: gateStatus === "EDGE_BLOCK" ? "quorum_blocked" : isSevere ? "disrupted" : "active",
          quorum_status: gateStatus,
          quorum_count: gateCount,
          load_ratio: isSevere ? 1.63 : 0.88,
          on_active_route: false,
          on_naive_route: true,
        },
        B4_SouthEast_Culvert: {
          status: req.preview_repair_id === "REP_1" ? "repaired" : isSevere ? "disrupted" : "active",
          quorum_status: faultMap.get("B4_SouthEast_Culvert")?.status ?? "CLEAR",
          quorum_count: faultMap.get("B4_SouthEast_Culvert")?.unique_ephemeral_sessions ?? 0,
          load_ratio: 0.78,
          on_active_route: Boolean(req.preview_repair_id === "REP_1"),
          on_naive_route: false,
        },
        GTFS_Loop: {
          status: "active",
          quorum_status: faultMap.get("GTFS_Loop")?.status ?? "CLEAR",
          quorum_count: faultMap.get("GTFS_Loop")?.unique_ephemeral_sessions ?? 0,
          load_ratio: 0.88,
          on_active_route: req.gtfs_mode !== "road_only",
          on_naive_route: false,
        },
      };

  const activeCoords = isBlr
    ? [
        [77.575, 12.935],
        [77.585, 12.955],
        [77.595, 12.965],
      ]
    : [
        [74.225, 16.715],
        [74.245, 16.715],
        [74.26, 16.705],
      ];

  const naiveCoords = isBlr
    ? [
        [77.575, 12.935],
        [77.574, 12.963],
      ]
    : [
        [74.225, 16.695],
        [74.245, 16.695],
        [74.26, 16.705],
      ];

  return {
    city_id: cityId,
    solve_latency_ms: isBlr ? 312 : 18,
    fault_version: faultVersion,
    pii_stored_bytes: 0,
    source: "preset_cache",
    scenario: {
      corridors_blocked_quorum: blockedQuorumCount,
      corridors_cut: Math.min(totalCorridors, floodCut + blockedQuorumCount),
      corridors_total: totalCorridors,
      dynamic_gate_status: gateStatus,
      fault_version: faultVersion,
      gtfs_mode: req.gtfs_mode ?? "full_gtfs",
      mode: req.mode ?? "combined",
      preview_repair_id: req.preview_repair_id ?? null,
      severity_pct: sev,
    },
    solver_config: {
      dark_penalty_time_mult: 4.0,
      disconnected_penalty_min: 60,
      msa_iters_used: 4,
      quorum_threshold: req.quorum_threshold ?? 5,
      roi_msa_iters_used: 2,
      use_caution: req.use_caution ?? true,
      use_crowding: req.use_crowding ?? true,
    },
    kpis: {
      avg_er_reachable_min: erMin,
      avg_reachable_min: isSevere ? 26.27 : erMin,
      effective_er_min: erMin,
      effective_travel_min: isSevere ? 26.27 : erMin,
      essential_access_pct: Number(accessPct.toFixed(1)),
      full_access_wards: req.preview_repair_id ? 6 : isSevere ? 5 : 6,
      hospital_access_pct: Number(accessPct.toFixed(1)),
      isolated_wards: req.preview_repair_id ? 0 : isSevere ? 1 : 0,
      market_access_pct: Number(accessPct.toFixed(1)),
      max_edge_load_ratio: isRoadOnly
        ? Number(((isSevere ? 0.99 : isMod ? 0.95 : 1.04) + 0.14).toFixed(2))
        : isSevere
          ? 0.99
          : isMod
            ? 0.95
            : 1.04,
      naive_access_pct: isSevere ? 50.0 : isMod ? 83.3 : 100.0,
      naive_travel_min: isSevere ? 34.84 : isMod ? 26.2 : 14.2,
      naive_er_min: naiveErMin,
      naive_isolated_wards: isSevere ? 3 : isMod ? 1 : 0,
      naive_lit_share_pct: 84.1,
      naive_load_ratio: isSevere ? 1.63 : 1.24,
      naive_step_free_share_pct: 56.5,
      overloaded_edges_count: 0,
      reachable_pairs: isSevere ? "5/6" : "6/6",
      safe_lit_share_pct: req.mode === "fastest_msa" ? 84.2 : 100.0,
      school_access_pct: Number(accessPct.toFixed(1)),
      step_free_share_pct: req.mode === "fastest_msa" ? 78.0 : 100.0,
    },
    corridor_states: corridorStates,
    ward_states: [
      {
        ward_id: "W1",
        ward_name: isBlr ? "Chickpet / KR Market" : "Ward 1 North",
        reachable: true,
        er_eta_min: 11.2,
        naive_er_eta_min: 14.2,
        isolate_reason: "none",
      },
      {
        ward_id: isBlr ? "W2" : "W6",
        ward_name: isBlr ? "Jayanagar" : "Ward 6 Outer SE",
        reachable: !isSevere || Boolean(req.preview_repair_id),
        er_eta_min: !isSevere || req.preview_repair_id ? erMin : null,
        naive_er_eta_min: isSevere ? null : naiveErMin,
        isolate_reason: isSevere && !req.preview_repair_id ? "physical_cut" : "none",
      },
    ],
    route_breadcrumb:
      req.gtfs_mode === "road_only"
        ? [req.origin_ward ?? "W1", "Main Bypass", isBlr ? "Victoria Hospital ER" : "Central ER"]
        : [req.origin_ward ?? "W1", "GTFS Hub A", "Bus Rapid Loop", isBlr ? "Victoria Hospital ER" : "Central ER"],
    routes_geojson: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { kind: "active_route", mode: req.gtfs_mode === "road_only" ? "road" : "bus" },
          geometry: { type: "LineString", coordinates: activeCoords },
        },
      ],
    },
    naive_routes_geojson: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { kind: "naive_route" },
          geometry: { type: "LineString", coordinates: naiveCoords },
        },
      ],
    },
    disrupted_geojson: isSevere
      ? {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { corridor_id: repairCorridorId },
              geometry: {
                type: "LineString",
                coordinates: isBlr
                  ? [
                      [77.575, 12.935],
                      [77.585, 12.955],
                    ]
                  : [
                      [74.225, 16.695],
                      [74.245, 16.695],
                    ],
              },
            },
          ],
        }
      : { type: "FeatureCollection", features: [] },
    itinerary_steps: isRoadOnly
      ? [
          {
            corridor_id: isBlr ? "C_Victoria_Link" : "C_North_Main",
            display_name: isBlr ? "Victoria Hospital Approach" : "North Arterial Ave",
            lit: true,
            lit_source: "official_gis",
            step_free: true,
            step_source: "osm_tag",
            minutes: erMin,
            mode: "road",
            load_ratio: 1.06,
            step_idx: 0,
          },
        ]
      : [
          {
            corridor_id: isBlr ? "C_Victoria_Link" : "C_North_Main",
            display_name: isBlr ? "Victoria Hospital Approach" : "North Arterial Ave",
            lit: true,
            lit_source: "official_gis",
            step_free: true,
            step_source: "osm_tag",
            minutes: 4.5,
            mode: "road",
            load_ratio: 0.92,
            step_idx: 0,
          },
          {
            corridor_id: isBlr ? "C_Namma_Green" : "GTFS_Loop",
            display_name: isBlr ? "Namma Metro Green Line" : "City Bus Rapid Loop",
            lit: true,
            lit_source: "assumed_transit",
            step_free: true,
            step_source: "assumed_transit",
            minutes: 9.2,
            mode: "bus",
            load_ratio: 0.88,
            step_idx: 1,
          },
        ],
    overlays: {
      simulated_police_a9f2: {
        active: Boolean(req.police_opt_in),
        label: "SIMULATED",
        patrol_unit: "SIMULATED_PATROL_A9F2",
        corridor_segment: isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass",
        display_name: isBlr ? "Kanakapura Rd Corridor" : "South Underpass",
        commuter_identity: null,
        persistent_id: null,
        dark_corridors_in_city: isBlr
          ? [
              {
                corridor_id: "C_770_Kanakapura_Road",
                display_name: "Kanakapura Rd Corridor",
                lit_source: "highway_proxy",
                on_active_route: false,
              },
            ]
          : [
              {
                corridor_id: "S8_South_Underpass",
                display_name: "South Underpass",
                lit_source: "highway_proxy",
                on_active_route: false,
              },
            ],
      },
      simulated_er_pre_alert: {
        active: true,
        label: "SIMULATED",
        hospital_name: isBlr ? "Victoria Hospital ER" : "Central Trauma ER",
        eta_min: erMin,
        naive_eta_min: naiveErMin,
        persistent_ids: 0,
        er_triage_rows: [
          {
            ward_id: "W1",
            ward_name: isBlr ? "Chickpet / KR Market" : "Ward 1 North",
            hospital_name: isBlr ? "Victoria Hospital ER" : "Central Trauma ER",
            reachable: true,
            eta_min: erMin,
            naive_eta_min: naiveErMin,
            delta_min: deltaMin,
          },
          {
            ward_id: isBlr ? "W2" : "W6",
            ward_name: isBlr ? "Jayanagar" : "Ward 6 Outer SE",
            hospital_name: isBlr ? "Victoria Hospital ER" : "Central Trauma ER",
            reachable: !isSevere || Boolean(req.preview_repair_id),
            eta_min: !isSevere || req.preview_repair_id ? erMin : null,
            naive_eta_min: isSevere ? null : naiveErMin,
            delta_min: !isSevere || req.preview_repair_id ? deltaMin : null,
          },
        ],
      },
      simulated_planning_roi: {
        label: "SIMULATED",
        pruning_method: "static_prescreen_cap_4_warm_msa",
        shortlist_evaluated_with_msa: 1,
        total_disrupted_candidates: 2,
        top3: [
          {
            rank: 1,
            repair_id: isBlr ? "REP_BLR_1" : "REP_1",
            display_name: isBlr ? "Kanakapura Rd Drain Culvert" : "SouthEast Culvert Bridge",
            primary_corridor: repairCorridorId,
            delta_access_pp: 16.7,
            delta_effective_time_min: 14.2,
            delta_isolated_wards: 1,
            post_access_pct: 100.0,
            est_cost_tier: "Low",
          },
        ],
        pruned_candidates: [
          {
            repair_id: "REP_DECOY",
            display_name: "South Underpass Pump",
            reason: "non_step_free",
          },
        ],
      },
    },
    benchmark_rows: isBlr ? [] : MOCK_BENCHMARK_ROWS,
  };
}
