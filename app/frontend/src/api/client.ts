import type {
  BaseMapResponse,
  CitiesResponse,
  CityId,
  GeoJsonCorridorProps,
  GeoJsonFeature,
  GeoJsonFeatureCollection,
  HealthResponse,
  ReportFaultRequest,
  ReportFaultResponse,
  ResetFaultsResponse,
  SimulateRequest,
  SimulateResponse,
} from "../types/api";
import {
  getMockBaseMap,
  getMockGeoJson,
  getMockSimulation,
  MOCK_CITIES,
  MOCK_HEALTH,
} from "./mockData";

const DEFAULT_BASE_URL = "";

async function fetchWithTimeout<T>(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export function normalizeGeoJsonFeature(feature: GeoJsonFeature): GeoJsonFeature {
  const props: Partial<GeoJsonCorridorProps> = feature.properties ?? {};
  return {
    ...feature,
    properties: {
      id: String(props.id ?? feature.id),
      name: String(props.name ?? `Corridor ${feature.id}`),
      mode: props.mode ?? "road",
      lit: Boolean(props.lit ?? false),
      lit_source: props.lit_source ?? "highway_proxy",
      step_free: Boolean(props.step_free ?? true),
      step_source: props.step_source ?? "osm_tag",
      static_caution_tier: props.static_caution_tier ?? 0,
      dynamic_gate_tag: props.dynamic_gate_tag ?? null,
    },
  };
}

export function isVerifiedSource(source?: string): boolean {
  return source === "official_gis" || source === "osm_tag";
}

export const apiClient = {
  async getHealth(baseUrl = DEFAULT_BASE_URL, forceMock = false): Promise<{ data: HealthResponse; isMock: boolean }> {
    if (forceMock) return { data: MOCK_HEALTH, isMock: true };
    try {
      const data = await fetchWithTimeout<HealthResponse>(`${baseUrl}/api/health`, { method: "GET" }, 5000);
      return { data, isMock: false };
    } catch {
      return { data: MOCK_HEALTH, isMock: true };
    }
  },

  async getCities(baseUrl = DEFAULT_BASE_URL, forceMock = false): Promise<{ data: CitiesResponse; isMock: boolean }> {
    if (forceMock) return { data: { default_city: "synthetic_pilot", cities: MOCK_CITIES }, isMock: true };
    try {
      const data = await fetchWithTimeout<CitiesResponse>(`${baseUrl}/api/cities`, { method: "GET" }, 5000);
      return { data, isMock: false };
    } catch {
      return { data: { default_city: "synthetic_pilot", cities: MOCK_CITIES }, isMock: true };
    }
  },

  async getBaseMap(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: BaseMapResponse; geojson: GeoJsonFeatureCollection; isMock: boolean }> {
    if (forceMock) {
      return { data: getMockBaseMap(cityId), geojson: getMockGeoJson(cityId), isMock: true };
    }
    try {
      const raw = await fetchWithTimeout<BaseMapResponse>(
        `${baseUrl}/api/base-map?city_id=${encodeURIComponent(cityId)}&include_geojson=false`,
        { method: "GET" },
        15000
      );
      const geoUrl = raw.geojson_url.startsWith("http")
        ? raw.geojson_url
        : `${baseUrl}${raw.geojson_url}`;
      const rawGeo = await fetchWithTimeout<GeoJsonFeatureCollection>(
        geoUrl,
        { method: "GET" },
        15000
      );
      return {
        data: raw,
        geojson: {
          ...rawGeo,
          features: rawGeo.features.map(normalizeGeoJsonFeature),
        },
        isMock: false,
      };
    } catch {
      return { data: getMockBaseMap(cityId), geojson: getMockGeoJson(cityId), isMock: true };
    }
  },

  async simulate(
    req: SimulateRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: SimulateResponse; isMock: boolean }> {
    if (forceMock) return { data: getMockSimulation(req), isMock: true };
    try {
      const data = await fetchWithTimeout<SimulateResponse>(
        `${baseUrl}/api/simulate`,
        { method: "POST", body: JSON.stringify(req) },
        8000
      );
      return { data, isMock: false };
    } catch {
      return { data: getMockSimulation(req), isMock: true };
    }
  },

  async reportFault(
    req: ReportFaultRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: ReportFaultResponse; isMock: boolean }> {
    if (forceMock) {
      return {
        data: {
          all_faults: [],
          category: req.category,
          corridor_id: req.corridor_id,
          display_name: req.corridor_id,
          fault_version: 2,
          pii_stored_bytes: 0,
          quorum_threshold: req.quorum_threshold ?? 5,
          raw_confirmations: req.session_burst ?? 1,
          status: (req.session_burst ?? 1) >= 5 ? "EDGE_BLOCK" : "UNVERIFIED_LOGGED",
          summary: {
            total_tracked: 1,
            blocked_count: (req.session_burst ?? 1) >= 5 ? 1 : 0,
            caution_count: 0,
            unverified_count: (req.session_burst ?? 1) === 1 ? 1 : 0,
            fault_version: 2,
            gate_overridden: false,
            pii_stored_bytes: 0,
          },
          unique_ephemeral_sessions: req.session_burst ?? 1,
        },
        isMock: true,
      };
    }
    try {
      const data = await fetchWithTimeout<ReportFaultResponse>(
        `${baseUrl}/api/report-fault`,
        { method: "POST", body: JSON.stringify(req) },
        6000
      );
      return { data, isMock: false };
    } catch {
      return {
        data: {
          all_faults: [],
          category: req.category,
          corridor_id: req.corridor_id,
          display_name: req.corridor_id,
          fault_version: 2,
          pii_stored_bytes: 0,
          quorum_threshold: req.quorum_threshold ?? 5,
          raw_confirmations: req.session_burst ?? 1,
          status: (req.session_burst ?? 1) >= 5 ? "EDGE_BLOCK" : "UNVERIFIED_LOGGED",
          summary: {
            total_tracked: 1,
            blocked_count: (req.session_burst ?? 1) >= 5 ? 1 : 0,
            caution_count: 0,
            unverified_count: (req.session_burst ?? 1) === 1 ? 1 : 0,
            fault_version: 2,
            gate_overridden: false,
            pii_stored_bytes: 0,
          },
          unique_ephemeral_sessions: req.session_burst ?? 1,
        },
        isMock: true,
      };
    }
  },

  async resetFaults(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<ResetFaultsResponse | null> {
    if (forceMock) {
      return {
        all_faults: [],
        city_id: cityId,
        fault_version: 1,
        pii_stored_bytes: 0,
        status: "ok",
        summary: {
          total_tracked: 0,
          blocked_count: 0,
          caution_count: 0,
          unverified_count: 0,
          fault_version: 1,
          gate_overridden: true,
          pii_stored_bytes: 0,
        },
      };
    }
    try {
      return await fetchWithTimeout<ResetFaultsResponse>(
        `${baseUrl}/api/reset-faults`,
        { method: "POST", body: JSON.stringify({ city_id: cityId }) },
        6000
      );
    } catch {
      return null;
    }
  },
};
