import type {
  BaseMapResponse,
  CitiesResponse,
  CityId,
  FaultCardItem,
  FaultCategory,
  FaultSummary,
  GeoJsonCorridorProps,
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  HealthResponse,
  QuorumStatus,
  ReportFaultRequest,
  ReportFaultResponse,
  ResetFaultsResponse,
  SimulateRequest,
  SimulateResponse,
  SplitBaseGeoJson,
} from "../types/api";
import {
  getMockBaseMap,
  getMockGeoJson,
  getMockSimulation,
  MOCK_CITIES,
  MOCK_HEALTH,
} from "./mockData";

export const DEFAULT_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export function normalizeBaseUrl(baseUrl?: string): string {
  return (baseUrl ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
}

export class ApiHttpError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail || `HTTP ${status}`);
    this.name = "ApiHttpError";
    this.status = status;
    this.detail = detail || `HTTP ${status}`;
  }
}

function extractErrorDetail(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;
  const rec = body as { detail?: unknown };
  if (typeof rec.detail === "string" && rec.detail.trim()) return rec.detail.trim();
  if (Array.isArray(rec.detail) && rec.detail.length > 0) {
    const msgs = rec.detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return String(item);
      })
      .filter(Boolean);
    if (msgs.length > 0) return msgs.join("; ");
  }
  return fallback;
}

async function fetchWithTimeout<T>(
  url: string,
  options: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      const abortErr = new DOMException("Aborted", "AbortError");
      throw abortErr;
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (options.headers) {
      const incoming = new Headers(options.headers);
      incoming.forEach((value, key) => {
        headers[key] = value;
      });
    }

    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      const detail = extractErrorDetail(errBody, res.statusText || `HTTP ${res.status}`);
      throw new ApiHttpError(res.status, detail);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (timedOut && err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export function normalizeGeoJsonFeature(feature: GeoJsonFeature): GeoJsonFeature {
  const props: Partial<GeoJsonCorridorProps> = feature.properties ?? {};
  const id = String(props.id ?? props.corridor_id ?? feature.id ?? "");
  return {
    ...feature,
    id,
    properties: {
      id,
      name: String(props.name ?? props.display_name ?? `Corridor ${id}`),
      mode: props.mode ?? props.ui_mode ?? "road",
      lit: Boolean(props.lit ?? false),
      lit_source: props.lit_source ?? "highway_proxy",
      step_free: Boolean(props.step_free ?? true),
      step_source: props.step_source ?? "osm_tag",
      static_caution_tier: props.static_caution_tier ?? 0,
      dynamic_gate_tag: props.dynamic_gate_tag ?? null,
      feature_kind: "corridor",
      default_fault_type: props.default_fault_type,
      disruption_tier: props.disruption_tier,
      cut_rank_pct: props.cut_rank_pct,
      repair_id: props.repair_id ?? null,
    },
  };
}

export function splitBaseGeoJson(
  raw: GeoJsonFeatureCollection | null | undefined
): SplitBaseGeoJson {
  const corridors: GeoJsonFeature[] = [];
  const wards: GeoJsonFeature[] = [];
  const pois: GeoJsonFeature[] = [];

  for (const feature of raw?.features ?? []) {
    const props: Partial<GeoJsonCorridorProps> = feature.properties ?? {};
    const kind = props.feature_kind;
    if (kind === "ward") {
      const wardId = String(props.ward_id ?? props.id ?? feature.id ?? "");
      wards.push({
        ...feature,
        id: wardId,
        properties: {
          ...props,
          id: wardId,
          ward_id: wardId,
          name: String(props.ward_name ?? props.name ?? props.display_name ?? wardId),
          mode: props.mode ?? "road",
          lit: Boolean(props.lit ?? true),
          lit_source: props.lit_source ?? "official_gis",
          step_free: Boolean(props.step_free ?? true),
          step_source: props.step_source ?? "osm_tag",
          static_caution_tier: props.static_caution_tier ?? 0,
          dynamic_gate_tag: props.dynamic_gate_tag ?? null,
          feature_kind: "ward",
        },
      });
    } else if (kind === "poi") {
      const poiId = String(props.poi_id ?? props.id ?? feature.id ?? "");
      pois.push({
        ...feature,
        id: poiId,
        properties: {
          ...props,
          id: poiId,
          poi_id: poiId,
          name: String(props.poi_name ?? props.name ?? props.display_name ?? poiId),
          mode: props.mode ?? "road",
          lit: Boolean(props.lit ?? true),
          lit_source: props.lit_source ?? "official_gis",
          step_free: Boolean(props.step_free ?? true),
          step_source: props.step_source ?? "osm_tag",
          static_caution_tier: props.static_caution_tier ?? 0,
          dynamic_gate_tag: props.dynamic_gate_tag ?? null,
          feature_kind: "poi",
        },
      });
    } else {
      corridors.push(normalizeGeoJsonFeature(feature));
    }
  }

  return {
    corridors: { type: "FeatureCollection", features: corridors },
    wards: { type: "FeatureCollection", features: wards },
    pois: { type: "FeatureCollection", features: pois },
  };
}

export function isVerifiedSource(source?: string): boolean {
  return source === "official_gis" || source === "osm_tag";
}

// ---------------------------------------------------------------------------
// Stateful offline mock fault store (per city, nonce-deduplicated)
// ---------------------------------------------------------------------------

interface MockFaultEntry {
  corridor_id: string;
  display_name: string;
  category: FaultCategory;
  nonces: Set<string>;
  raw_confirmations: number;
  quorum_threshold: number;
  updated_at: number;
  notes: string[];
}

interface MockCityFaultStore {
  faultVersion: number;
  gateOverridden: boolean;
  entries: Map<string, MockFaultEntry>;
}

const mockStores = new Map<string, MockCityFaultStore>();

function computeQuorumStatus(count: number, threshold: number): QuorumStatus {
  if (count <= 0) return "CLEAR";
  if (count === 1) return "UNVERIFIED_LOGGED";
  if (count < threshold) return "CAUTION";
  return "EDGE_BLOCK";
}

function createInitialMockStore(cityId: string): MockCityFaultStore {
  const isBlr = cityId === "bengaluru";
  const gateId = isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass";
  const gateName = isBlr ? "Kanakapura Rd Corridor" : "South Underpass";
  const entries = new Map<string, MockFaultEntry>();
  entries.set(gateId, {
    corridor_id: gateId,
    display_name: gateName,
    category: "waterlogging",
    nonces: new Set(["seed_1", "seed_2", "seed_3"]),
    raw_confirmations: 3,
    quorum_threshold: 5,
    updated_at: Math.floor(Date.now() / 1000),
    notes: ["Pre-seeded caution corridor"],
  });
  return {
    faultVersion: 1,
    gateOverridden: false,
    entries,
  };
}

function getOrCreateMockStore(cityId: string): MockCityFaultStore {
  let store = mockStores.get(cityId);
  if (!store) {
    store = createInitialMockStore(cityId);
    mockStores.set(cityId, store);
  }
  return store;
}

function serializeMockFaults(store: MockCityFaultStore): FaultCardItem[] {
  return Array.from(store.entries.values())
    .map((e) => ({
      corridor_id: e.corridor_id,
      display_name: e.display_name,
      category: e.category,
      status: computeQuorumStatus(e.nonces.size, e.quorum_threshold),
      raw_confirmations: e.raw_confirmations,
      unique_ephemeral_sessions: e.nonces.size,
      quorum_threshold: e.quorum_threshold,
      updated_at: e.updated_at,
      notes: [...e.notes],
    }))
    .sort((a, b) => b.updated_at - a.updated_at);
}

function buildMockSummary(store: MockCityFaultStore, faults: FaultCardItem[]): FaultSummary {
  return {
    total_tracked: faults.length,
    blocked_count: faults.filter((f) => f.status === "EDGE_BLOCK").length,
    caution_count: faults.filter((f) => f.status === "CAUTION").length,
    unverified_count: faults.filter((f) => f.status === "UNVERIFIED_LOGGED").length,
    fault_version: store.faultVersion,
    gate_overridden: store.gateOverridden,
    pii_stored_bytes: 0,
  };
}

function applyMockReportFault(req: ReportFaultRequest): ReportFaultResponse {
  const cityId = req.city_id ?? "synthetic_pilot";
  const store = getOrCreateMockStore(cityId);
  const threshold = req.quorum_threshold ?? 5;
  const burst = Math.max(1, req.session_burst ?? 1);
  const existing = store.entries.get(req.corridor_id);

  const entry: MockFaultEntry = existing ?? {
    corridor_id: req.corridor_id,
    display_name: req.corridor_id,
    category: req.category,
    nonces: new Set<string>(),
    raw_confirmations: 0,
    quorum_threshold: threshold,
    updated_at: Math.floor(Date.now() / 1000),
    notes: [],
  };

  entry.category = req.category;
  entry.quorum_threshold = threshold;
  entry.raw_confirmations += burst;
  entry.updated_at = Math.floor(Date.now() / 1000);

  if (burst === 1) {
    entry.nonces.add(req.ephemeral_nonce);
  } else {
    for (let i = 0; i < burst; i += 1) {
      entry.nonces.add(`${req.ephemeral_nonce}_b${i}_${Date.now()}`);
    }
  }

  if (req.note && req.note.trim()) {
    entry.notes = [req.note.trim().slice(0, 80), ...entry.notes].slice(0, 3);
  }

  store.entries.set(req.corridor_id, entry);
  store.faultVersion += 1;

  const isBlr = cityId === "bengaluru";
  const gateId = isBlr ? "C_770_Kanakapura_Road" : "S8_South_Underpass";
  if (req.corridor_id === gateId) {
    store.gateOverridden = true;
  }

  const allFaults = serializeMockFaults(store);
  const summary = buildMockSummary(store, allFaults);
  const status = computeQuorumStatus(entry.nonces.size, entry.quorum_threshold);

  return {
    all_faults: allFaults,
    category: entry.category,
    corridor_id: entry.corridor_id,
    display_name: entry.display_name,
    fault_version: store.faultVersion,
    pii_stored_bytes: 0,
    quorum_threshold: entry.quorum_threshold,
    raw_confirmations: entry.raw_confirmations,
    status,
    summary,
    unique_ephemeral_sessions: entry.nonces.size,
  };
}

function applyMockResetFaults(cityId: CityId, restoreAutoGate: boolean): ResetFaultsResponse {
  const next = restoreAutoGate
    ? createInitialMockStore(cityId)
    : {
        faultVersion: (mockStores.get(cityId)?.faultVersion ?? 1) + 1,
        gateOverridden: true,
        entries: new Map<string, MockFaultEntry>(),
      };
  if (restoreAutoGate) {
    next.faultVersion = (mockStores.get(cityId)?.faultVersion ?? 1) + 1;
  }
  mockStores.set(cityId, next);
  const allFaults = serializeMockFaults(next);
  return {
    all_faults: allFaults,
    city_id: cityId,
    fault_version: next.faultVersion,
    pii_stored_bytes: 0,
    status: "ok",
    summary: buildMockSummary(next, allFaults),
  };
}

function buildMockBaseMapWithStore(cityId: CityId): BaseMapResponse {
  const store = getOrCreateMockStore(cityId);
  return getMockBaseMap(cityId, serializeMockFaults(store), store.faultVersion, store.gateOverridden);
}

function buildMockSimWithStore(req: SimulateRequest): SimulateResponse {
  const cityId = (req.city_id ?? "synthetic_pilot") as CityId;
  const store = getOrCreateMockStore(cityId);
  return getMockSimulation(req, serializeMockFaults(store), store.faultVersion, store.gateOverridden);
}

export const apiClient = {
  async getHealth(
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: HealthResponse; isMock: boolean }> {
    if (forceMock) return { data: MOCK_HEALTH, isMock: true };
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<HealthResponse>(
        `${cleanBase}/api/health`,
        { method: "GET" },
        15000
      );
      return { data, isMock: false };
    } catch {
      return { data: MOCK_HEALTH, isMock: true };
    }
  },

  async getCities(
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: CitiesResponse; isMock: boolean }> {
    if (forceMock) {
      return { data: { default_city: "synthetic_pilot", cities: MOCK_CITIES }, isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<CitiesResponse>(
        `${cleanBase}/api/cities`,
        { method: "GET" },
        15000
      );
      return { data, isMock: false };
    } catch {
      return { data: { default_city: "synthetic_pilot", cities: MOCK_CITIES }, isMock: true };
    }
  },

  async getBaseMapMetadata(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<{ data: BaseMapResponse; isMock: boolean }> {
    if (forceMock) {
      return { data: buildMockBaseMapWithStore(cityId), isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<BaseMapResponse>(
        `${cleanBase}/api/base-map?city_id=${encodeURIComponent(cityId)}&include_geojson=false`,
        { method: "GET" },
        15000,
        signal
      );
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      return { data: buildMockBaseMapWithStore(cityId), isMock: true };
    }
  },

  async getBaseMap(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<{ data: BaseMapResponse; geojson: GeoJsonFeatureCollection; isMock: boolean }> {
    if (forceMock) {
      const rawGeo = getMockGeoJson(cityId);
      const split = splitBaseGeoJson(rawGeo);
      return {
        data: buildMockBaseMapWithStore(cityId),
        geojson: {
          type: "FeatureCollection",
          features: [...split.corridors.features, ...split.wards.features, ...split.pois.features],
        },
        isMock: true,
      };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const raw = await fetchWithTimeout<BaseMapResponse>(
        `${cleanBase}/api/base-map?city_id=${encodeURIComponent(cityId)}&include_geojson=false`,
        { method: "GET" },
        15000,
        signal
      );
      const geoUrl = raw.geojson_url.startsWith("http")
        ? raw.geojson_url
        : `${cleanBase}${raw.geojson_url}`;
      const rawGeo = await fetchWithTimeout<GeoJsonFeatureCollection>(
        geoUrl,
        { method: "GET" },
        15000,
        signal
      );
      const split = splitBaseGeoJson(rawGeo);
      return {
        data: raw,
        geojson: {
          type: "FeatureCollection",
          features: [...split.corridors.features, ...split.wards.features, ...split.pois.features],
        },
        isMock: false,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      const rawGeo = getMockGeoJson(cityId);
      const split = splitBaseGeoJson(rawGeo);
      return {
        data: buildMockBaseMapWithStore(cityId),
        geojson: {
          type: "FeatureCollection",
          features: [...split.corridors.features, ...split.wards.features, ...split.pois.features],
        },
        isMock: true,
      };
    }
  },

  async simulate(
    req: SimulateRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<{ data: SimulateResponse; isMock: boolean }> {
    if (forceMock) return { data: buildMockSimWithStore(req), isMock: true };
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<SimulateResponse>(
        `${cleanBase}/api/simulate`,
        { method: "POST", body: JSON.stringify(req) },
        12000,
        signal
      );
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof ApiHttpError) throw err;
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      return { data: buildMockSimWithStore(req), isMock: true };
    }
  },

  async reportFault(
    req: ReportFaultRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: ReportFaultResponse; isMock: boolean }> {
    if (forceMock) {
      return { data: applyMockReportFault(req), isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<ReportFaultResponse>(
        `${cleanBase}/api/report-fault`,
        { method: "POST", body: JSON.stringify(req) },
        10000
      );
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof ApiHttpError) throw err;
      return { data: applyMockReportFault(req), isMock: true };
    }
  },

  async resetFaults(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    restoreAutoGate = false
  ): Promise<{ data: ResetFaultsResponse; isMock: boolean }> {
    if (forceMock) {
      return { data: applyMockResetFaults(cityId, restoreAutoGate), isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      const data = await fetchWithTimeout<ResetFaultsResponse>(
        `${cleanBase}/api/reset-faults`,
        {
          method: "POST",
          body: JSON.stringify({ city_id: cityId, restore_auto_gate: restoreAutoGate }),
        },
        10000
      );
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof ApiHttpError) throw err;
      return { data: applyMockResetFaults(cityId, restoreAutoGate), isMock: true };
    }
  },
};
