import type {
  BaseMapResponse,
  CityId,
  CitySummary,
  GeoJsonFeatureCollection,
  HealthResponse,
  SimulateRequest,
  SimulateResponse,
} from "../types/api";

export const MOCK_CITIES: CitySummary[] = [
  {
    city_id: "synthetic_pilot",
    display_name: "Synthetic 6-Ward Pilot",
    available: true,
    center: [74.2433, 16.705],
    zoom: 13.2,
    corridor_count: 29,
    has_full_gtfs: true,
    has_pmtiles: false,
  },
  {
    city_id: "bengaluru",
    display_name: "Bengaluru (Central Option B)",
    available: true,
    center: [77.5946, 12.9716],
    zoom: 12.2,
    corridor_count: 14376,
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
  rss_mb: 64,
  rss_method: "mock_offline",
  memory_limit_mb: 512,
  loaded_city: "synthetic_pilot",
  available_cities: MOCK_CITIES,
  nodes_count: 31,
  edges_count: 58,
  raw_edge_count: 58,
  corridors_count: 29,
  dead_corridors: 0,
  fault_version: 1,
  lit_osm_pct: 82.8,
  step_osm_pct: 86.2,
  pii_stored_bytes: 0,
};

export function getMockGeoJson(cityId: CityId): GeoJsonFeatureCollection {
  const isBlr = cityId === "bengaluru";
  if (isBlr) {
    return {
      type: "FeatureCollection",
      features: [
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
            id: "C_770_Kanakapura_Road",
            name: "Kanakapura Rd Corridor",
            mode: "road",
            lit: true,
            lit_source: "official_gis",
            step_free: true,
            step_source: "osm_tag",
            static_caution_tier: 1,
            dynamic_gate_tag: "B8_Kanakapura_Road_5of5",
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
            id: "C_Victoria_Link",
            name: "Victoria Hospital Approach",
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
          id: "C_Namma_Green",
          geometry: {
            type: "LineString",
            coordinates: [
              [77.575, 12.935],
              [77.595, 12.965],
            ],
          },
          properties: {
            id: "C_Namma_Green",
            name: "Namma Metro Green Line",
            mode: "bus",
            lit: true,
            lit_source: "assumed_transit",
            step_free: true,
            step_source: "assumed_transit",
            static_caution_tier: 0,
            dynamic_gate_tag: null,
          },
        },
      ],
    };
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
          id: "C_North_Main",
          name: "North Arterial Ave",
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
        id: "S8_South_Underpass",
        geometry: {
          type: "LineString",
          coordinates: [
            [74.225, 16.695],
            [74.245, 16.695],
          ],
        },
        properties: {
          id: "S8_South_Underpass",
          name: "South Underpass",
          mode: "road",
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
          id: "B4_SouthEast_Culvert",
          name: "SouthEast Culvert Bridge",
          mode: "bridge",
          lit: true,
          lit_source: "osm_tag",
          step_free: true,
          step_source: "osm_tag",
          static_caution_tier: 2,
          dynamic_gate_tag: null,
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
          id: "GTFS_Loop",
          name: "City Bus Rapid Loop",
          mode: "bus",
          lit: true,
          lit_source: "assumed_transit",
          step_free: true,
          step_source: "assumed_transit",
          static_caution_tier: 0,
          dynamic_gate_tag: null,
        },
      },
    ],
  };
}

export function getMockBaseMap(cityId: CityId): BaseMapResponse {
  const isBlr = cityId === "bengaluru";
  const geojson = getMockGeoJson(cityId);

  return {
    city_id: cityId,
    display_name: isBlr ? "Bengaluru (Central Option B)" : "Synthetic 6-Ward Pilot",
    center: isBlr ? [77.5946, 12.9716] : [74.2433, 16.705],
    zoom: isBlr ? 12.2 : 13.2,
    has_full_gtfs: true,
    has_pmtiles: false,
    geojson_url: `/api/base-map/geojson?city_id=${cityId}`,
    base_map_geojson: geojson as unknown as Record<string, unknown>,
    dynamic_gate_tag: isBlr ? "B8_Kanakapura_Road_5of5" : "DYNAMIC_5OF5_GATE",
    dynamic_gate_corridor_id: isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass",
    dynamic_gate_repair_id: isBlr ? "REP_BLR_1" : "REP_1",
    corridors_total: isBlr ? 14376 : 29,
    nodes_count: isBlr ? 12100 : 31,
    edges_count: isBlr ? 28752 : 58,
    raw_edge_count: isBlr ? 28752 : 58,
    lit_osm_pct: isBlr ? 91.2 : 82.8,
    step_osm_pct: isBlr ? 98.5 : 86.2,
    intersections: [],
    wards: isBlr
      ? [
          { ward_id: "W_BLR_1", ward_name: "Chickpet / KR Market", centroid_idx: 1, lat: 12.965, lon: 77.575, peak_demand: 420, population: 42000 },
          { ward_id: "W_BLR_2", ward_name: "Jayanagar", centroid_idx: 2, lat: 12.93, lon: 77.583, peak_demand: 380, population: 38000 },
        ]
      : [
          { ward_id: "W1", ward_name: "Ward 1 North", centroid_idx: 1, lat: 16.715, lon: 74.225, peak_demand: 120, population: 12000 },
          { ward_id: "W6", ward_name: "Ward 6 Outer SE", centroid_idx: 6, lat: 16.692, lon: 74.268, peak_demand: 95, population: 9500 },
        ],
    pois: isBlr
      ? [{ poi_id: "H_VICTORIA", poi_name: "Victoria Hospital ER", lat: 12.963, lon: 77.574, node_idx: 1, poi_type: "hospital", er_capacity: 120 }]
      : [{ poi_id: "H1_Central_ER", poi_name: "Central Trauma ER", lat: 16.705, lon: 74.26, node_idx: 5, poi_type: "hospital", er_capacity: 120 }],
    corridors: geojson.features.map((f, idx) => ({
      corridor_id: f.properties.id,
      corridor_idx: idx,
      cut_rank_pct: idx * 10,
      default_fault_type: f.properties.mode === "bridge" ? "broken_bridge" : "waterlogging",
      display_name: f.properties.name,
      disruption_tier: f.properties.static_caution_tier,
      dynamic_gate_tag: f.properties.dynamic_gate_tag,
      lit: f.properties.lit,
      lit_source: f.properties.lit_source,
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
    active_faults: [
      {
        corridor_id: isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass",
        display_name: isBlr ? "Kanakapura Rd Corridor" : "South Underpass",
        category: "waterlogging",
        status: "CAUTION",
        raw_confirmations: 3,
        unique_ephemeral_sessions: 3,
        quorum_threshold: 5,
        updated_at: Date.now(),
        notes: ["Pre-seeded caution corridor"],
      },
    ],
    fault_summary: {
      total_tracked: isBlr ? 14376 : 29,
      blocked_count: 0,
      caution_count: 1,
      unverified_count: 0,
      fault_version: 1,
      gate_overridden: false,
      pii_stored_bytes: 0,
    },
  };
}

export function getMockSimulation(req: SimulateRequest): SimulateResponse {
  const cityId = (req.city_id ?? "synthetic_pilot") as CityId;
  const sev = req.severity_pct ?? 44.8;
  const isSevere = sev >= 40;
  const isMod = sev >= 20 && sev < 40;
  const repairBoost = req.preview_repair_id ? 16.7 : 0;
  const accessPct = Math.min(100, (isSevere ? 83.3 : 100.0) + repairBoost);
  const totalCorridors = cityId === "bengaluru" ? 14376 : 29;

  return {
    city_id: cityId,
    solve_latency_ms: cityId === "bengaluru" ? 312 : 18,
    fault_version: 1,
    pii_stored_bytes: 0,
    source: "preset_cache",
    scenario: {
      corridors_blocked_quorum: 0,
      corridors_cut: Math.round((sev / 100) * totalCorridors),
      corridors_total: totalCorridors,
      dynamic_gate_status: "CAUTION",
      fault_version: 1,
      gtfs_mode: req.gtfs_mode ?? "full_gtfs",
      mode: req.mode ?? "combined",
      preview_repair_id: req.preview_repair_id ?? null,
      severity_pct: sev,
    },
    solver_config: {
      dark_penalty_time_mult: 4.0,
      disconnected_penalty_min: 60,
      msa_iters_used: 4,
      quorum_threshold: 5,
      roi_msa_iters_used: 2,
      use_caution: true,
      use_crowding: true,
    },
    kpis: {
      avg_er_reachable_min: isSevere ? 24.54 : 13.7,
      avg_reachable_min: isSevere ? 26.27 : 13.7,
      effective_er_min: isSevere ? 24.54 : 13.7,
      effective_travel_min: isSevere ? 26.27 : 13.7,
      essential_access_pct: Number(accessPct.toFixed(1)),
      full_access_wards: req.preview_repair_id ? 6 : isSevere ? 5 : 6,
      hospital_access_pct: Number(accessPct.toFixed(1)),
      isolated_wards: req.preview_repair_id ? 0 : isSevere ? 1 : 0,
      market_access_pct: Number(accessPct.toFixed(1)),
      max_edge_load_ratio: isSevere ? 0.99 : 0.92,
      naive_access_pct: isSevere ? 50.0 : isMod ? 83.3 : 100.0,
      naive_er_min: isSevere ? 45.42 : isMod ? 26.8 : 14.2,
      naive_isolated_wards: isSevere ? 3 : isMod ? 1 : 0,
      naive_lit_share_pct: 77.5,
      naive_load_ratio: isSevere ? 1.63 : 1.24,
      naive_step_free_share_pct: 56.5,
      overloaded_edges_count: isSevere ? 0 : 0,
      reachable_pairs: isSevere ? "5/6" : "6/6",
      safe_lit_share_pct: req.mode === "fastest_msa" ? 84.2 : 100.0,
      school_access_pct: Number(accessPct.toFixed(1)),
      step_free_share_pct: req.mode === "fastest_msa" ? 78.0 : 100.0,
    },
    corridor_states: {},
    ward_states: [
      {
        ward_id: "W1",
        ward_name: "Ward 1 North",
        reachable: true,
        er_eta_min: 11.2,
        naive_er_eta_min: 14.2,
        isolate_reason: "none",
      },
      {
        ward_id: "W6",
        ward_name: "Ward 6 Outer SE",
        reachable: !isSevere || Boolean(req.preview_repair_id),
        er_eta_min: 24.54,
        naive_er_eta_min: 45.42,
        isolate_reason: isSevere && !req.preview_repair_id ? "physical_cut" : "none",
      },
    ],
    route_breadcrumb:
      req.gtfs_mode === "road_only"
        ? ["Origin", "Main Bypass", "Central ER"]
        : ["Origin", "GTFS Hub A", "Bus Rapid Loop", "Central ER"],
    routes_geojson: { type: "FeatureCollection", features: [] },
    disrupted_geojson: { type: "FeatureCollection", features: [] },
    itinerary_steps: [
      {
        corridor_id: "C_North_Main",
        display_name: "North Arterial Ave",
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
        corridor_id: "GTFS_Loop",
        display_name: "City Bus Rapid Loop",
        lit: true,
        lit_source: "assumed_transit",
        step_free: true,
        step_source: "assumed_transit",
        minutes: 9.2,
        mode: req.gtfs_mode === "road_only" ? "road" : "bus",
        load_ratio: 0.88,
        step_idx: 1,
      },
    ],
    overlays: {
      simulated_police_a9f2: {
        active: Boolean(req.police_opt_in),
        label: "SIMULATED",
        patrol_unit: "SIMULATED_PATROL_A9F2",
        corridor_segment: cityId === "bengaluru" ? "C_770_Kanakapura_Road" : "C_North_Main",
        display_name: cityId === "bengaluru" ? "Kanakapura Rd Corridor" : "North Arterial Ave",
        commuter_identity: null,
        persistent_id: null,
        dark_corridors_in_city: [],
      },
      simulated_er_pre_alert: {
        active: true,
        label: "SIMULATED",
        hospital_name: cityId === "bengaluru" ? "Victoria Hospital ER" : "Central Trauma ER",
        eta_min: isSevere ? 24.54 : 13.7,
        naive_eta_min: isSevere ? 45.42 : 14.2,
        persistent_ids: 0,
        er_triage_rows: [
          {
            ward_id: "W1",
            ward_name: "Ward 1 North",
            hospital_name: cityId === "bengaluru" ? "Victoria Hospital ER" : "Central Trauma ER",
            reachable: true,
            eta_min: isSevere ? 24.54 : 13.7,
            naive_eta_min: isSevere ? 45.42 : 14.2,
            delta_min: isSevere ? 20.88 : 0.5,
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
            repair_id: cityId === "bengaluru" ? "REP_BLR_1" : "REP_1",
            display_name: cityId === "bengaluru" ? "Kanakapura Rd Drain Culvert" : "SouthEast Culvert Bridge",
            primary_corridor: cityId === "bengaluru" ? "C_770_Kanakapura_Road" : "B4_SouthEast_Culvert",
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
    benchmark_rows: [],
  };
}
