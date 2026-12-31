import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  FaultCardItem,
  GeoJsonCorridorProps,
  GeoJsonFeature,
  ItineraryStep,
} from "../src/types/api.ts";
import {
  BLOCKED_BYPASSED_METERS,
  NEAR_ROUTE_METERS,
  ON_ROUTE_METERS,
  collectRouteLines,
  computeCorridorBounds,
  computeRouteAlerts,
  extractCorridorId,
  indexCorridorLines,
  minPointToLinesMeters,
  type LonLat,
} from "../src/utils/routeAlerts.ts";

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const BASE_LON = 77.5946;
const BASE_LAT = 12.9716;

function metersToLatDeg(meters: number): number {
  return meters / (DEG_TO_RAD * EARTH_RADIUS_M);
}

function makeProps(
  id: string,
  overrides: Partial<GeoJsonCorridorProps> = {}
): GeoJsonCorridorProps {
  return {
    id,
    name: overrides.name ?? `Road ${id}`,
    mode: "road",
    lit: true,
    lit_source: "osm_tag",
    step_free: true,
    step_source: "osm_tag",
    static_caution_tier: 0,
    dynamic_gate_tag: null,
    ...overrides,
  };
}

function makeCorridorFeature(
  id: string,
  coordinates: unknown,
  geometryType: "LineString" | "MultiLineString" = "LineString",
  propOverrides: Partial<GeoJsonCorridorProps> = {},
  featureId: string | number = id
): GeoJsonFeature {
  return {
    type: "Feature",
    id: featureId,
    geometry: {
      type: geometryType,
      coordinates,
    },
    properties: makeProps(id, propOverrides),
  };
}

function makeRouteGeoJson(
  geometries: ReadonlyArray<{ type: "LineString" | "MultiLineString"; coordinates: unknown } | null>
): Record<string, unknown> {
  return {
    type: "FeatureCollection",
    features: geometries.map((geometry, idx) => ({
      type: "Feature",
      id: `route-${idx}`,
      geometry,
      properties: {},
    })),
  };
}

function makeFault(
  overrides: Partial<FaultCardItem> & Pick<FaultCardItem, "corridor_id">
): FaultCardItem {
  return {
    category: "waterlogging",
    display_name: `Road ${overrides.corridor_id}`,
    notes: [],
    quorum_threshold: 5,
    raw_confirmations: 5,
    status: "EDGE_BLOCK",
    unique_ephemeral_sessions: 5,
    updated_at: 1735600000,
    ...overrides,
  };
}

function makeStep(
  overrides: Partial<ItineraryStep> & Pick<ItineraryStep, "corridor_id">
): ItineraryStep {
  return {
    display_name: `Road ${overrides.corridor_id}`,
    lit: true,
    lit_source: "osm_tag",
    load_ratio: 0.4,
    minutes: 2,
    mode: "road",
    segment_coords: null,
    step_free: true,
    step_idx: 0,
    step_source: "osm_tag",
    ...overrides,
  };
}

describe("extractCorridorId", () => {
  it("resolves properties.id before properties.corridor_id and feat.id", () => {
    assert.equal(
      extractCorridorId({
        id: "feat-id",
        properties: { id: "prop-id", corridor_id: "corridor-id" },
      }),
      "prop-id"
    );
    assert.equal(
      extractCorridorId({
        id: "feat-id",
        properties: { corridor_id: "corridor-id" },
      }),
      "corridor-id"
    );
    assert.equal(extractCorridorId({ id: 42, properties: null }), "42");
    assert.equal(extractCorridorId({ properties: {} }), "");
  });
});

describe("computeCorridorBounds and minPointToLinesMeters", () => {
  it("computes bounds across lines while skipping non-finite coordinates", () => {
    assert.equal(computeCorridorBounds([]), null);
    assert.equal(computeCorridorBounds([[[Number.NaN, 12.97]]]), null);

    const bounds = computeCorridorBounds([
      [
        [77.59, 12.97],
        [77.61, 12.98],
      ],
      [
        [77.58, 12.99],
        [Number.POSITIVE_INFINITY, 13.0],
      ],
    ]);
    assert.deepEqual(bounds, [
      [77.58, 12.97],
      [77.61, 12.99],
    ]);
  });

  it("returns Infinity for non-finite points or empty lines", () => {
    assert.equal(
      minPointToLinesMeters(
        [Number.NaN, BASE_LAT],
        [[[BASE_LON, BASE_LAT], [BASE_LON + 0.001, BASE_LAT]]]
      ),
      Infinity
    );
    assert.equal(minPointToLinesMeters([BASE_LON, BASE_LAT], []), Infinity);
    assert.equal(minPointToLinesMeters([BASE_LON, BASE_LAT], [[[BASE_LON, BASE_LAT]]]), Infinity);
  });
});

describe("indexCorridorLines", () => {
  it("appends split same-ID features, populates propsById once, and skips ward/poi features", () => {
    const seg1: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.001, BASE_LAT],
    ];
    const seg2: LonLat[] = [
      [BASE_LON + 0.002, BASE_LAT],
      [BASE_LON + 0.003, BASE_LAT],
    ];

    const wardFeat: GeoJsonFeature = {
      type: "Feature",
      id: "ward-1",
      geometry: { type: "LineString", coordinates: seg1 },
      properties: makeProps("ward-1", { feature_kind: "ward" }),
    };
    const poiFeat: GeoJsonFeature = {
      type: "Feature",
      id: "poi-1",
      geometry: { type: "LineString", coordinates: seg1 },
      properties: makeProps("poi-1", { feature_kind: "poi" }),
    };

    const propsById = new Map<string, GeoJsonCorridorProps>();
    const index = indexCorridorLines(
      [
        wardFeat,
        poiFeat,
        makeCorridorFeature("split-road", seg1, "LineString", { name: "First Split" }),
        makeCorridorFeature("split-road", seg2, "LineString", { name: "Second Split" }),
        makeCorridorFeature("bad-road", [[BASE_LON, BASE_LAT]], "LineString"),
      ],
      propsById
    );

    assert.equal(index.linesById.has("ward-1"), false);
    assert.equal(index.linesById.has("poi-1"), false);
    assert.equal(index.linesById.has("bad-road"), false);

    const splitLines = index.linesById.get("split-road");
    assert.ok(splitLines);
    assert.equal(splitLines.length, 2);
    assert.deepEqual(splitLines[0], seg1);
    assert.deepEqual(splitLines[1], seg2);
    assert.equal(propsById.get("split-road")?.name, "First Split");
    assert.equal(propsById.has("ward-1"), false);
    assert.equal(propsById.has("poi-1"), false);
  });

  it("supports MultiLineString corridors and retains alerts matching the second split segment", () => {
    const multiPart1: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.001, BASE_LAT],
    ];
    const multiPart2: LonLat[] = [
      [BASE_LON + 0.005, BASE_LAT],
      [BASE_LON + 0.006, BASE_LAT],
    ];
    const splitSecondPart: LonLat[] = [
      [BASE_LON + 0.01, BASE_LAT],
      [BASE_LON + 0.011, BASE_LAT],
    ];

    const index = indexCorridorLines([
      makeCorridorFeature("multi-road", [multiPart1, multiPart2], "MultiLineString"),
      makeCorridorFeature("multi-road", splitSecondPart, "LineString"),
    ]);

    const route = makeRouteGeoJson([
      {
        type: "MultiLineString",
        coordinates: [
          [
            [BASE_LON + 0.0102, BASE_LAT - metersToLatDeg(10)],
            [BASE_LON + 0.0108, BASE_LAT + metersToLatDeg(10)],
          ],
        ],
      },
    ]);

    const alerts = computeRouteAlerts({
      activeFaults: [makeFault({ corridor_id: "multi-road" })],
      routesGeoJson: route,
      showNaiveOverlay: false,
      corridorIndex: index,
    });

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].corridorId, "multi-road");
    assert.equal(alerts[0].relation, "on_route");
    assert.equal(alerts[0].distanceMeters, 0);
    const corridorLines = index.linesById.get("multi-road") ?? [];
    assert.ok(minPointToLinesMeters(alerts[0].lngLat, corridorLines) <= 0.5);
  });
});

describe("computeRouteAlerts invariants", () => {
  it("fast-paths to [] when activeFaults is empty and excludes CLEAR faults", () => {
    const seg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];
    const corridorIndex = indexCorridorLines([makeCorridorFeature("c-clear", seg)]);
    const routesGeoJson = makeRouteGeoJson([{ type: "LineString", coordinates: seg }]);

    assert.deepEqual(
      computeRouteAlerts({
        activeFaults: [],
        routesGeoJson,
        showNaiveOverlay: true,
        steps: [makeStep({ corridor_id: "c-clear", segment_coords: seg })],
        corridorIndex,
      }),
      []
    );

    const clearAlerts = computeRouteAlerts({
      activeFaults: [makeFault({ corridor_id: "c-clear", status: "CLEAR" })],
      routesGeoJson,
      showNaiveOverlay: true,
      steps: [makeStep({ corridor_id: "c-clear", segment_coords: seg })],
      corridorIndex,
    });
    assert.deepEqual(clearAlerts, []);
  });

  it("keys strictly by corridor_id so duplicate road names never leak alerts", () => {
    const routeSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];
    const farSeg: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(400)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(400)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("80ft-id-a", routeSeg, "LineString", { name: "80 Feet Road" }),
      makeCorridorFeature("80ft-id-b", farSeg, "LineString", { name: "80 Feet Road" }),
    ]);

    const alerts = computeRouteAlerts({
      activeFaults: [
        makeFault({ corridor_id: "80ft-id-a", display_name: "80 Feet Road" }),
        makeFault({ corridor_id: "80ft-id-b", display_name: "80 Feet Road" }),
      ],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: routeSeg }]),
      showNaiveOverlay: false,
      corridorIndex,
    });

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].corridorId, "80ft-id-a");
    assert.equal(alerts[0].displayName, "80 Feet Road");

    // Flip: fault only on ID-B must not match route on ID-A even with identical display_name.
    const reversedAlerts = computeRouteAlerts({
      activeFaults: [makeFault({ corridor_id: "80ft-id-b", display_name: "80 Feet Road" })],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: routeSeg }]),
      steps: [
        makeStep({ corridor_id: "80ft-id-a", display_name: "80 Feet Road", segment_coords: routeSeg }),
      ],
      showNaiveOverlay: false,
      corridorIndex,
    });
    assert.deepEqual(reversedAlerts, []);
  });

  it("falls back to steps[].segment_coords when routesGeoJson is empty and skips when both are missing", () => {
    const stepSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];

    assert.deepEqual(
      collectRouteLines({ type: "FeatureCollection", features: [] }, [
        makeStep({ corridor_id: "step-only", segment_coords: stepSeg }),
      ]),
      [stepSeg]
    );
    assert.deepEqual(collectRouteLines(null, []), []);

    // Corridor missing from corridorIndex, active route missing from routesGeoJson -> step fallback resolves both.
    const alerts = computeRouteAlerts({
      activeFaults: [
        makeFault({ corridor_id: "step-only" }),
        makeFault({ corridor_id: "ghost-corridor" }),
      ],
      routesGeoJson: { type: "FeatureCollection", features: [] },
      showNaiveOverlay: false,
      steps: [makeStep({ corridor_id: "step-only", segment_coords: stepSeg })],
      corridorIndex: { linesById: new Map() },
    });

    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].corridorId, "step-only");
    assert.equal(alerts[0].relation, "on_route");
    assert.equal(alerts[0].distanceMeters, 0);
    assert.ok(minPointToLinesMeters(alerts[0].lngLat, [stepSeg]) <= 0.5);

    // When both routesGeoJson and steps[].segment_coords are missing, returns [].
    assert.deepEqual(
      computeRouteAlerts({
        activeFaults: [makeFault({ corridor_id: "ghost-corridor" })],
        routesGeoJson: null,
        showNaiveOverlay: false,
        steps: [makeStep({ corridor_id: "ghost-corridor", segment_coords: null })],
        corridorIndex: { linesById: new Map() },
      }),
      []
    );
  });

  it("anchors X-shape crossings at the intersection and collinear overlaps at the overlap midpoint", () => {
    const crossCorridor: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT + 0.002],
    ];
    const crossRoute: LonLat[] = [
      [BASE_LON, BASE_LAT + 0.002],
      [BASE_LON + 0.002, BASE_LAT],
    ];

    const overlapLat = BASE_LAT + 0.01;
    const collinearCorridor: LonLat[] = [
      [BASE_LON, overlapLat],
      [BASE_LON + 0.004, overlapLat],
    ];
    const collinearRoute: LonLat[] = [
      [BASE_LON + 0.002, overlapLat],
      [BASE_LON + 0.006, overlapLat],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("x-cross", crossCorridor),
      makeCorridorFeature("collinear", collinearCorridor),
    ]);

    const crossAlerts = computeRouteAlerts({
      activeFaults: [makeFault({ corridor_id: "x-cross" })],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: crossRoute }]),
      showNaiveOverlay: false,
      corridorIndex,
    });

    assert.equal(crossAlerts.length, 1);
    assert.equal(crossAlerts[0].relation, "on_route");
    assert.equal(crossAlerts[0].distanceMeters, 0);
    assert.ok(Math.abs(crossAlerts[0].lngLat[0] - (BASE_LON + 0.001)) < 1e-6);
    assert.ok(Math.abs(crossAlerts[0].lngLat[1] - (BASE_LAT + 0.001)) < 1e-6);
    assert.ok(minPointToLinesMeters(crossAlerts[0].lngLat, [crossCorridor]) <= 0.5);

    const collinearAlerts = computeRouteAlerts({
      activeFaults: [makeFault({ corridor_id: "collinear" })],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: collinearRoute }]),
      showNaiveOverlay: false,
      corridorIndex,
    });

    assert.equal(collinearAlerts.length, 1);
    assert.equal(collinearAlerts[0].relation, "on_route");
    assert.equal(collinearAlerts[0].distanceMeters, 0);
    // Overlap interval is [BASE_LON + 0.002, BASE_LON + 0.004]; midpoint is BASE_LON + 0.003.
    assert.ok(Math.abs(collinearAlerts[0].lngLat[0] - (BASE_LON + 0.003)) < 1e-6);
    assert.ok(Math.abs(collinearAlerts[0].lngLat[1] - overlapLat) < 1e-6);
    assert.ok(minPointToLinesMeters(collinearAlerts[0].lngLat, [collinearCorridor]) <= 0.5);
  });

  it("classifies 20m -> on_route, 80m -> near_route, and excludes 200m", () => {
    assert.equal(ON_ROUTE_METERS, 25);
    assert.equal(NEAR_ROUTE_METERS, 150);

    const routeSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];
    const seg20m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(20)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(20)],
    ];
    const seg80m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(80)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(80)],
    ];
    const seg200m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(200)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(200)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("c-20", seg20m),
      makeCorridorFeature("c-80", seg80m),
      makeCorridorFeature("c-200", seg200m),
    ]);

    const alerts = computeRouteAlerts({
      activeFaults: [
        makeFault({ corridor_id: "c-200" }),
        makeFault({ corridor_id: "c-80" }),
        makeFault({ corridor_id: "c-20" }),
      ],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: routeSeg }]),
      showNaiveOverlay: false,
      corridorIndex,
    });

    assert.equal(alerts.length, 2);
    assert.equal(alerts[0].corridorId, "c-20");
    assert.equal(alerts[0].relation, "on_route");
    assert.ok(Math.abs(alerts[0].distanceMeters - 20) < 0.1);

    assert.equal(alerts[1].corridorId, "c-80");
    assert.equal(alerts[1].relation, "near_route");
    assert.ok(Math.abs(alerts[1].distanceMeters - 80) < 0.1);
  });

  it("handles 3-tier blocked_bypassed only for EDGE_BLOCK within 35m of naive route when showNaiveOverlay is true", () => {
    assert.equal(BLOCKED_BYPASSED_METERS, 35);

    const activeSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];
    const naiveSeg: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(500)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(500)],
    ];

    const block25m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(525)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(525)],
    ];
    const block45m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(545)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(545)],
    ];
    const caution10m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(510)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(510)],
    ];
    const unverified10m: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(490)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(490)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("naive-block-25", block25m),
      makeCorridorFeature("naive-block-45", block45m),
      makeCorridorFeature("naive-caution", caution10m),
      makeCorridorFeature("naive-unverified", unverified10m),
    ]);

    const faults: FaultCardItem[] = [
      makeFault({ corridor_id: "naive-block-25", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "naive-block-45", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "naive-caution", status: "CAUTION", unique_ephemeral_sessions: 3 }),
      makeFault({
        corridor_id: "naive-unverified",
        status: "UNVERIFIED_LOGGED",
        unique_ephemeral_sessions: 1,
      }),
    ];

    const activeGeo = makeRouteGeoJson([{ type: "LineString", coordinates: activeSeg }]);
    const naiveGeo = makeRouteGeoJson([{ type: "LineString", coordinates: naiveSeg }]);

    const shownAlerts = computeRouteAlerts({
      activeFaults: faults,
      routesGeoJson: activeGeo,
      naiveRoutesGeoJson: naiveGeo,
      showNaiveOverlay: true,
      corridorIndex,
    });

    assert.equal(shownAlerts.length, 1);
    assert.equal(shownAlerts[0].corridorId, "naive-block-25");
    assert.equal(shownAlerts[0].relation, "blocked_bypassed");
    assert.ok(Math.abs(shownAlerts[0].distanceMeters - 25) < 0.1);
    assert.ok(minPointToLinesMeters(shownAlerts[0].lngLat, [block25m]) <= 0.5);

    const hiddenAlerts = computeRouteAlerts({
      activeFaults: faults,
      routesGeoJson: activeGeo,
      naiveRoutesGeoJson: naiveGeo,
      showNaiveOverlay: false,
      corridorIndex,
    });
    assert.deepEqual(hiddenAlerts, []);
  });

  it("enforces zero-spider-web invariant so lngLat always lies on the reported corridor", () => {
    const routeSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.004, BASE_LAT],
    ];
    // Skewed two-segment corridor whose closest endpoint is 60m from the route,
    // plus an activeStepIds-matched corridor 300m away from the polyline geometry.
    const skewedLines: LonLat[][] = [
      [
        [BASE_LON + 0.001, BASE_LAT + metersToLatDeg(120)],
        [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(60)],
      ],
      [
        [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(60)],
        [BASE_LON + 0.003, BASE_LAT + metersToLatDeg(140)],
      ],
    ];
    const stepMatchedFarLine: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(300)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(300)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("skewed", skewedLines, "MultiLineString"),
      makeCorridorFeature("step-far", stepMatchedFarLine),
    ]);

    const alerts = computeRouteAlerts({
      activeFaults: [
        makeFault({ corridor_id: "skewed", status: "CAUTION", unique_ephemeral_sessions: 2 }),
        makeFault({ corridor_id: "step-far", status: "EDGE_BLOCK" }),
      ],
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: routeSeg }]),
      steps: [makeStep({ corridor_id: "step-far" })],
      showNaiveOverlay: false,
      corridorIndex,
    });

    assert.equal(alerts.length, 2);
    for (const alert of alerts) {
      const lines = corridorIndex.linesById.get(alert.corridorId) ?? [];
      const distToOwnCorridor = minPointToLinesMeters(alert.lngLat, lines);
      assert.ok(
        distToOwnCorridor <= 0.5,
        `expected lngLat on ${alert.corridorId}, got ${distToOwnCorridor}m`
      );
    }

    const skewedAlert = alerts.find((a) => a.corridorId === "skewed");
    assert.ok(skewedAlert);
    assert.equal(skewedAlert.relation, "near_route");
    assert.ok(Math.abs(skewedAlert.lngLat[1] - (BASE_LAT + metersToLatDeg(60))) < 1e-6);

    const stepFarAlert = alerts.find((a) => a.corridorId === "step-far");
    assert.ok(stepFarAlert);
    assert.equal(stepFarAlert.relation, "on_route");
  });

  it("updates alerts when switching fallback detour options", () => {
    const detourA: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.002, BASE_LAT],
    ];
    const detourB: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(400)],
      [BASE_LON + 0.002, BASE_LAT + metersToLatDeg(400)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("cor-a", detourA),
      makeCorridorFeature("cor-b", detourB),
    ]);

    const activeFaults: FaultCardItem[] = [
      makeFault({ corridor_id: "cor-a", status: "CAUTION", unique_ephemeral_sessions: 2 }),
      makeFault({ corridor_id: "cor-b", status: "EDGE_BLOCK" }),
    ];

    const optionAAlerts = computeRouteAlerts({
      activeFaults,
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: detourA }]),
      steps: [makeStep({ corridor_id: "cor-a", segment_coords: detourA })],
      showNaiveOverlay: false,
      corridorIndex,
    });
    assert.deepEqual(
      optionAAlerts.map((a) => a.corridorId),
      ["cor-a"]
    );

    const optionBAlerts = computeRouteAlerts({
      activeFaults,
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: detourB }]),
      steps: [makeStep({ corridor_id: "cor-b", segment_coords: detourB })],
      showNaiveOverlay: false,
      corridorIndex,
    });
    assert.deepEqual(
      optionBAlerts.map((a) => a.corridorId),
      ["cor-b"]
    );
    assert.equal(optionBAlerts[0].status, "EDGE_BLOCK");
    assert.equal(optionBAlerts[0].relation, "on_route");
  });

  it("sorts deterministically by severity, relation, distanceMeters, then corridorId", () => {
    const activeSeg: LonLat[] = [
      [BASE_LON, BASE_LAT],
      [BASE_LON + 0.003, BASE_LAT],
    ];
    const naiveSeg: LonLat[] = [
      [BASE_LON, BASE_LAT + metersToLatDeg(600)],
      [BASE_LON + 0.003, BASE_LAT + metersToLatDeg(600)],
    ];

    const lineAt = (offsetMeters: number): LonLat[] => [
      [BASE_LON, BASE_LAT + metersToLatDeg(offsetMeters)],
      [BASE_LON + 0.003, BASE_LAT + metersToLatDeg(offsetMeters)],
    ];

    const corridorIndex = indexCorridorLines([
      makeCorridorFeature("eb-on-10", lineAt(10)),
      makeCorridorFeature("eb-near-40-a", lineAt(40)),
      makeCorridorFeature("eb-near-40-b", lineAt(-40)),
      makeCorridorFeature("eb-near-90", lineAt(90)),
      makeCorridorFeature("eb-bypass-15", lineAt(615)),
      makeCorridorFeature("ca-on-5", lineAt(5)),
      makeCorridorFeature("ca-near-50", lineAt(50)),
      makeCorridorFeature("un-on-2", lineAt(2)),
    ]);

    const faultsInScrambledOrder: FaultCardItem[] = [
      makeFault({
        corridor_id: "un-on-2",
        status: "UNVERIFIED_LOGGED",
        unique_ephemeral_sessions: 1,
      }),
      makeFault({ corridor_id: "eb-bypass-15", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "ca-near-50", status: "CAUTION", unique_ephemeral_sessions: 3 }),
      makeFault({ corridor_id: "eb-near-90", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "eb-near-40-b", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "ca-on-5", status: "CAUTION", unique_ephemeral_sessions: 2 }),
      makeFault({ corridor_id: "eb-near-40-a", status: "EDGE_BLOCK" }),
      makeFault({ corridor_id: "eb-on-10", status: "EDGE_BLOCK" }),
    ];

    const alerts = computeRouteAlerts({
      activeFaults: faultsInScrambledOrder,
      routesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: activeSeg }]),
      naiveRoutesGeoJson: makeRouteGeoJson([{ type: "LineString", coordinates: naiveSeg }]),
      showNaiveOverlay: true,
      corridorIndex,
    });

    assert.deepEqual(
      alerts.map((a) => a.corridorId),
      [
        "eb-on-10",
        "eb-near-40-a",
        "eb-near-40-b",
        "eb-near-90",
        "eb-bypass-15",
        "ca-on-5",
        "ca-near-50",
        "un-on-2",
      ]
    );
  });
});
