import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const outDir = process.env.PR_UTILS_OUT_DIR || process.argv[2];
if (!outDir) {
  console.error("Set PR_UTILS_OUT_DIR=<compiled-utils-dir>");
  process.exit(1);
}

const loadMod = (rel) => import(pathToFileURL(path.resolve(outDir, rel)).href);
const { getCorridorCoordsMap } = await loadMod("corridorCoords.js");
const { createCorridorLabelResolver } = await loadMod("corridorLabels.js");
const { classifyRouteHazards } = await loadMod("routeHazards.js");

const wards = [
  { ward_id: "W1", ward_name: "Ittamadu Zone", centroid_idx: 1, population: 100, peak_demand: 10, lon: 77.55, lat: 12.92 },
  { ward_id: "W2", ward_name: "Sarakki Zone", centroid_idx: 2, population: 100, peak_demand: 10, lon: 77.58, lat: 12.91 },
  { ward_id: "W3", ward_name: "Shivajinagar Zone", centroid_idx: 3, population: 100, peak_demand: 10, lon: 77.60, lat: 12.99 },
];

const corridors = [
  { corridor_idx: 0, corridor_id: "C_0_80_Feet_Road", display_name: "80 Feet Road", ui_mode: "road", lit: true, lit_source: "official_gis", step_free: true, step_source: "highway_proxy", disruption_tier: 0, cut_rank_pct: 999 },
  { corridor_idx: 1, corridor_id: "C_1_80_Feet_Road", display_name: "80 Feet Road", ui_mode: "road", lit: true, lit_source: "official_gis", step_free: true, step_source: "highway_proxy", disruption_tier: 0, cut_rank_pct: 999 },
  { corridor_idx: 2, corridor_id: "C_2_Res", display_name: "Residential Corridor", ui_mode: "road", lit: true, lit_source: "official_gis", step_free: true, step_source: "highway_proxy", disruption_tier: 0, cut_rank_pct: 999 },
  { corridor_idx: 3, corridor_id: "GTFS_LONG", display_name: "Bus Link: 500", ui_mode: "bus", lit: true, lit_source: "assumed_transit", step_free: true, step_source: "assumed_transit", disruption_tier: 0, cut_rank_pct: 999 },
];

const baseGeoJson = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", id: "C_0_80_Feet_Road", properties: { feature_kind: "corridor", corridor_id: "C_0_80_Feet_Road" }, geometry: { type: "LineString", coordinates: [[77.550, 12.920], [77.552, 12.921]] } },
    { type: "Feature", id: "C_1_80_Feet_Road", properties: { feature_kind: "corridor", corridor_id: "C_1_80_Feet_Road" }, geometry: { type: "LineString", coordinates: [[77.551, 12.920], [77.553, 12.921]] } },
    { type: "Feature", id: "C_2_Res", properties: { feature_kind: "corridor", corridor_id: "C_2_Res" }, geometry: { type: "LineString", coordinates: [[77.580, 12.910], [77.581, 12.911]] } },
    { type: "Feature", id: "GTFS_LONG", properties: { feature_kind: "corridor", corridor_id: "GTFS_LONG" }, geometry: { type: "LineString", coordinates: [[77.550, 12.920], [77.600, 12.990]] } },
  ],
};

test("corridorCoords weak-map caches cleanly", () => {
  const m1 = getCorridorCoordsMap(baseGeoJson);
  const m2 = getCorridorCoordsMap(baseGeoJson);
  assert.equal(m1, m2);
  assert.equal(m1.size, 4);
});

test("corridorLabels disambiguates duplicates deterministically and handles bus links honestly", () => {
  const res = createCorridorLabelResolver(corridors, wards, baseGeoJson);
  const l0 = res.getLabel("C_0_80_Feet_Road", false);
  const l1 = res.getLabel("C_1_80_Feet_Road", false);
  assert.equal(l0.title, "80 Feet Road");
  assert.match(l0.subtitle, /Ittamadu.*seg\. 1/);
  assert.match(l1.subtitle, /Ittamadu.*seg\. 2/);

  const lr = res.getLabel("C_2_Res", false);
  assert.equal(lr.title, "Side Street");
  assert.equal(res.getLabel("C_2_Res", true).title, "Residential Corridor");

  const lb = res.getLabel("GTFS_LONG", false);
  assert.equal(lb.subtitle, "Ittamadu → Shivajinagar");
});

test("routeHazards classifies on_path, avoided_detour, and near_path (<=400m) accurately", () => {
  const cmap = getCorridorCoordsMap(baseGeoJson);
  const routeCoords = [[77.550, 12.920], [77.555, 12.920]];
  const warnings = classifyRouteHazards({
    activeSteps: [{ step_idx: 1, corridor_id: "C_0_80_Feet_Road", display_name: "80 Feet Road", mode: "road", minutes: 1, lit: true, lit_source: "official_gis", step_free: true, step_source: "highway_proxy", load_ratio: 0.2, flooded: false }],
    activeRouteCoords: routeCoords,
    corridorStates: {
      C_1_80_Feet_Road: { status: "quorum_blocked", load_ratio: 0, on_active_route: false, on_naive_route: false, quorum_count: 0, quorum_status: "CLEAR" },
    },
    liveFaults: [
      { corridor_id: "C_0_80_Feet_Road", display_name: "80 Feet Road", category: "lane_cut", raw_confirmations: 2, unique_ephemeral_sessions: 2, quorum_threshold: 5, status: "CAUTION", notes: [], updated_at: 1 },
      { corridor_id: "C_2_Res", display_name: "Residential Corridor", category: "waterlogging", raw_confirmations: 1, unique_ephemeral_sessions: 1, quorum_threshold: 5, status: "UNVERIFIED_LOGGED", notes: [], updated_at: 1 },
    ],
    practiceFaults: {
      C_1_80_Feet_Road: { corridor_id: "C_1_80_Feet_Road", display_name: "80 Feet Road", category: "waterlogging", created_at: 1 },
    },
    corridorCoordsMap: cmap,
    thresholdM: 400,
  });

  // C_2_Res is ~3.5 km away so must NOT appear; on_path + avoided_detour MUST appear in order
  assert.equal(warnings.length, 2);
  assert.equal(warnings[0].corridor_id, "C_0_80_Feet_Road");
  assert.equal(warnings[0].tier, "on_path");
  assert.equal(warnings[1].corridor_id, "C_1_80_Feet_Road");
  assert.equal(warnings[1].tier, "avoided_detour");
  assert.equal(warnings[1].is_practice, true);
});
