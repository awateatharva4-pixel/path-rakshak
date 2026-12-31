import type {
  AssistantRequest,
  AssistantResponse,
  BaseMapResponse,
  BenchmarkRow,
  CitiesResponse,
  CityId,
  CorridorRuntimeState,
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
import { detectPiiNote } from "../utils/piiGuard";

export const DEFAULT_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

export function normalizeBaseUrl(baseUrl?: string): string {
  const raw = (baseUrl ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return parsed.origin + parsed.pathname.replace(/\/+$/, "");
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.origin + parsed.pathname.replace(/\/+$/, "");
    }
    return "";
  } catch {
    return "";
  }
}

export class ApiHttpError extends Error {
  status: number;
  detail: string;
  retryAfterSec?: number;

  constructor(status: number, detail: string, retryAfterSec?: number) {
    super(detail || `HTTP ${status}`);
    this.name = "ApiHttpError";
    this.status = status;
    this.detail = detail || `HTTP ${status}`;
    this.retryAfterSec = retryAfterSec;
  }
}

export class ApiTimeoutError extends Error {
  timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    this.name = "TimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

function parseRetryAfterSec(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return asSeconds;
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, (asDate - Date.now()) / 1000);
  }
  return undefined;
}

function logFallbackWarning(endpoint: string, err: unknown, fallbackLabel: string): void {
  if (
    err instanceof ApiHttpError &&
    (err.status === 429 || err.status === 503 || err.status === 404)
  ) {
    console.warn(
      `[api] ${endpoint} returned HTTP ${err.status} (${err.detail}), falling back to ${fallbackLabel}.`
    );
    return;
  }
  console.warn(`[api] ${endpoint} unreachable, falling back to ${fallbackLabel}:`, err);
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
      const retryAfterSec = parseRetryAfterSec(res.headers.get("Retry-After"));
      throw new ApiHttpError(res.status, detail, retryAfterSec);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (timedOut && err instanceof Error && err.name === "AbortError") {
      throw new ApiTimeoutError(timeoutMs);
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
// Sparse ?sparse=1 hydration helpers & per-city benchmark_rows cache
// ---------------------------------------------------------------------------

export const DEFAULT_ACTIVE_CORRIDOR_STATE: CorridorRuntimeState = {
  status: "active",
  load_ratio: 0,
  on_active_route: false,
  on_naive_route: false,
  quorum_count: 0,
  quorum_status: "CLEAR",
};

export function getCorridorState(
  simulation: SimulateResponse | null | undefined,
  corridorId: string
): CorridorRuntimeState {
  const existing = simulation?.corridor_states?.[corridorId];
  return existing ?? DEFAULT_ACTIVE_CORRIDOR_STATE;
}

const benchmarkRowsCache = new Map<string, BenchmarkRow[]>();
const geoJsonCache = new Map<string, GeoJsonFeatureCollection>();
const hasConnectedLiveBases = new Set<string>();
const healthInFlight = new Map<string, Promise<{ data: HealthResponse; isMock: boolean }>>();
const citiesInFlight = new Map<string, Promise<{ data: CitiesResponse; isMock: boolean }>>();
const baseMapMetaInFlight = new Map<string, Promise<{ data: BaseMapResponse; isMock: boolean }>>();
const geoJsonInFlight = new Map<string, Promise<GeoJsonFeatureCollection>>();

function benchmarkCacheKey(cleanBase: string, cityId: string): string {
  return `${cleanBase}::${cityId}`;
}

function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

function hydrateSparseSimulation(
  data: SimulateResponse,
  cleanBase: string,
  cityId: string
): SimulateResponse {
  const key = benchmarkCacheKey(cleanBase, cityId);
  const incomingRows = Array.isArray(data.benchmark_rows) ? data.benchmark_rows : [];
  if (incomingRows.length > 0) {
    if (!benchmarkRowsCache.has(key) && benchmarkRowsCache.size >= 4) {
      const firstKey = benchmarkRowsCache.keys().next().value;
      if (firstKey !== undefined) benchmarkRowsCache.delete(firstKey);
    }
    benchmarkRowsCache.set(key, incomingRows);
  }
  const cachedRows = benchmarkRowsCache.get(key);
  const hydratedRows =
    incomingRows.length > 0 ? incomingRows : (cachedRows ?? []);
  const disrupted =
    data.disrupted_geojson && typeof data.disrupted_geojson === "object"
      ? data.disrupted_geojson
      : { type: "FeatureCollection", features: [] };
  const corridorStates =
    data.corridor_states && typeof data.corridor_states === "object"
      ? data.corridor_states
      : {};

  return {
    ...data,
    corridor_states: corridorStates,
    disrupted_geojson: disrupted,
    benchmark_rows: hydratedRows,
    emergency_fallback: data.emergency_fallback ?? null,
  };
}

// ---------------------------------------------------------------------------
// Stateful offline mock fault store (aligned 1:1 with app/backend/quorum_guard.py)
// ---------------------------------------------------------------------------

const MOCK_FORMAT_CHARS_RE = /\p{Cf}/gu;

function replaceControlChars(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? " " : input[i];
  }
  return out;
}

function scrubOrRejectMockPii(note: string | null | undefined): string | null {
  if (note == null) return null;
  const normalized = note.normalize("NFKC");
  const compact = normalized.replace(MOCK_FORMAT_CHARS_RE, "");
  if (!replaceControlChars(compact).trim()) return null;

  const piiCheck = detectPiiNote(compact);
  if (piiCheck.hasPii) {
    throw new ApiHttpError(
      400,
      piiCheck.reason ?? "PII rejected: personal contact info detected in note"
    );
  }

  const cleaned = replaceControlChars(compact).replace(/\s+/g, " ").trim().slice(0, 80).trimEnd();
  return cleaned || null;
}

interface MockFaultEntry {
  corridor_id: string;
  display_name: string;
  category: FaultCategory;
  nonces: Set<string>;
  raw_confirmations: number;
  quorum_threshold: number;
  updated_at: number;
  notes: string[];
  burst_seq: number;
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

function createInitialMockStore(): MockCityFaultStore {
  return {
    faultVersion: 0,
    gateOverridden: false,
    entries: new Map<string, MockFaultEntry>(),
  };
}

function getOrCreateMockStore(cityId: string): MockCityFaultStore {
  let store = mockStores.get(cityId);
  if (!store) {
    store = createInitialMockStore();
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
    .sort((a, b) =>
      b.unique_ephemeral_sessions !== a.unique_ephemeral_sessions
        ? b.unique_ephemeral_sessions - a.unique_ephemeral_sessions
        : b.updated_at - a.updated_at
    );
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
  // Match backend quorum_guard.py: reject PII with HTTP 400 before mutating state
  const cleanedNote = scrubOrRejectMockPii(req.note);
  const cityId = (req.city_id ?? "bengaluru") as CityId;
  const store = getOrCreateMockStore(cityId);
  const requestedThreshold = req.quorum_threshold ?? 5;
  const burst = Math.max(1, req.session_burst ?? 1);
  const existing = store.entries.get(req.corridor_id);
  const displayName =
    existing?.display_name ??
    getMockBaseMap(cityId).corridors.find((c) => c.corridor_id === req.corridor_id)
      ?.display_name ??
    req.corridor_id;

  const entry: MockFaultEntry = existing ?? {
    corridor_id: req.corridor_id,
    display_name: displayName,
    category: req.category,
    nonces: new Set<string>(),
    raw_confirmations: 0,
    quorum_threshold: requestedThreshold,
    updated_at: Math.floor(Date.now() / 1000),
    notes: [],
    burst_seq: 0,
  };

  entry.category = req.category;
  // Lock quorum_threshold at creation (prevents downgrade attacks, matching quorum_guard.py)
  entry.raw_confirmations += burst;
  entry.updated_at = Math.floor(Date.now() / 1000);

  if (burst === 1) {
    entry.nonces.add(req.ephemeral_nonce);
  } else {
    for (let i = 0; i < burst; i += 1) {
      entry.nonces.add(`${req.ephemeral_nonce}:b:${entry.burst_seq}`);
      entry.burst_seq += 1;
    }
  }

  if (cleanedNote !== null && !entry.notes.includes(cleanedNote)) {
    entry.notes = [...entry.notes, cleanedNote].slice(-3);
  }

  store.entries.set(req.corridor_id, entry);
  store.faultVersion += 1;
  // Do NOT flip gateOverridden on report submission (matches quorum_guard.py).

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
  const prevVersion = mockStores.get(cityId)?.faultVersion ?? 0;
  const next: MockCityFaultStore = {
    faultVersion: prevVersion + 1,
    gateOverridden: !restoreAutoGate,
    entries: new Map<string, MockFaultEntry>(),
  };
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
  const cityId = (req.city_id ?? "bengaluru") as CityId;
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
    const existing = healthInFlight.get(cleanBase);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const data = await fetchWithTimeout<HealthResponse>(
          `${cleanBase}/api/health`,
          { method: "GET" },
          35000
        );
        hasConnectedLiveBases.add(cleanBase);
        return { data, isMock: false };
      } catch (err) {
        logFallbackWarning("/api/health", err, "mock data");
        return { data: MOCK_HEALTH, isMock: true };
      } finally {
        healthInFlight.delete(cleanBase);
      }
    })();

    healthInFlight.set(cleanBase, promise);
    return promise;
  },

  async getCities(
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false
  ): Promise<{ data: CitiesResponse; isMock: boolean }> {
    if (forceMock) {
      return { data: { default_city: "bengaluru", cities: MOCK_CITIES }, isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    const existing = citiesInFlight.get(cleanBase);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const data = await fetchWithTimeout<CitiesResponse>(
          `${cleanBase}/api/cities`,
          { method: "GET" },
          35000
        );
        hasConnectedLiveBases.add(cleanBase);
        return { data, isMock: false };
      } catch (err) {
        logFallbackWarning("/api/cities", err, "mock data");
        return { data: { default_city: "bengaluru", cities: MOCK_CITIES }, isMock: true };
      } finally {
        citiesInFlight.delete(cleanBase);
      }
    })();

    citiesInFlight.set(cleanBase, promise);
    return promise;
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
    const key = benchmarkCacheKey(cleanBase, cityId);
    let promise = baseMapMetaInFlight.get(key);
    if (!promise) {
      promise = (async () => {
        try {
          const data = await fetchWithTimeout<BaseMapResponse>(
            `${cleanBase}/api/base-map?city_id=${encodeURIComponent(cityId)}&include_geojson=false`,
            { method: "GET" },
            35000
          );
          hasConnectedLiveBases.add(cleanBase);
          return { data, isMock: false };
        } catch (err) {
          logFallbackWarning("/api/base-map metadata", err, "mock data");
          return { data: buildMockBaseMapWithStore(cityId), isMock: true };
        } finally {
          baseMapMetaInFlight.delete(key);
        }
      })();
      baseMapMetaInFlight.set(key, promise);
    }
    return raceWithSignal(promise, signal);
  },

  async getBaseMap(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<{ data: BaseMapResponse; geojson: GeoJsonFeatureCollection; isMock: boolean }> {
    if (forceMock) {
      return {
        data: buildMockBaseMapWithStore(cityId),
        geojson: getMockGeoJson(cityId),
        isMock: true,
      };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    const key = benchmarkCacheKey(cleanBase, cityId);

    const promise = (async (): Promise<{
      data: BaseMapResponse;
      geojson: GeoJsonFeatureCollection;
      isMock: boolean;
    }> => {
      const metaRes = await this.getBaseMapMetadata(cityId, cleanBase, false);
      if (metaRes.isMock) {
        return {
          data: metaRes.data,
          geojson: getMockGeoJson(cityId),
          isMock: true,
        };
      }

      const cachedGeo = geoJsonCache.get(key);
      if (cachedGeo) {
        return {
          data: metaRes.data,
          geojson: cachedGeo,
          isMock: false,
        };
      }

      const rawGeoUrl = metaRes.data.geojson_url;
      let geoUrl = `${cleanBase}${rawGeoUrl.startsWith("/") ? rawGeoUrl : `/${rawGeoUrl}`}`;
      if (rawGeoUrl.startsWith("http")) {
        try {
          const parsed = new URL(rawGeoUrl);
          const expectedOrigin = cleanBase ? new URL(cleanBase).origin : window.location.origin;
          if (parsed.origin === expectedOrigin) geoUrl = parsed.toString();
        } catch {
          geoUrl = `${cleanBase}/api/base-map/geojson?city_id=${encodeURIComponent(cityId)}`;
        }
      }

      let geoPromise = geoJsonInFlight.get(key);
      if (!geoPromise) {
        geoPromise = fetchWithTimeout<GeoJsonFeatureCollection>(
          geoUrl,
          { method: "GET" },
          35000
        )
          .then((rawGeo) => {
            geoJsonCache.set(key, rawGeo);
            hasConnectedLiveBases.add(cleanBase);
            return rawGeo;
          })
          .finally(() => {
            geoJsonInFlight.delete(key);
          });
        geoJsonInFlight.set(key, geoPromise);
      }

      try {
        const rawGeo = await geoPromise;
        return {
          data: metaRes.data,
          geojson: rawGeo,
          isMock: false,
        };
      } catch (err) {
        logFallbackWarning("/api/base-map/geojson", err, "mock GeoJSON (keeping live metadata)");
        return {
          data: metaRes.data,
          geojson: getMockGeoJson(cityId),
          isMock: true,
        };
      }
    })();

    return raceWithSignal(promise, signal);
  },

  async simulate(
    req: SimulateRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal,
    options?: { sparse?: boolean }
  ): Promise<{ data: SimulateResponse; isMock: boolean }> {
    const cityId = (req.city_id ?? "bengaluru") as CityId;
    if (forceMock) return { data: buildMockSimWithStore(req), isMock: true };
    const cleanBase = normalizeBaseUrl(baseUrl);
    const sparse = options?.sparse ?? true;
    const query = sparse ? "?sparse=1" : "?sparse=0";
    try {
      const raw = await fetchWithTimeout<SimulateResponse>(
        `${cleanBase}/api/simulate${query}`,
        { method: "POST", body: JSON.stringify(req) },
        30000,
        signal
      );
      hasConnectedLiveBases.add(cleanBase);
      return { data: hydrateSparseSimulation(raw, cleanBase, cityId), isMock: false };
    } catch (err) {
      if (err instanceof ApiHttpError) throw err;
      if (err instanceof ApiTimeoutError) throw err;
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (hasConnectedLiveBases.has(cleanBase)) throw err;
      return { data: buildMockSimWithStore(req), isMock: true };
    }
  },

  async fetchFullBenchmarks(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<{ rows: BenchmarkRow[]; isMock: boolean }> {
    if (forceMock) {
      const mockSim = buildMockSimWithStore({
        city_id: cityId,
        mode: "combined",
        gtfs_mode: "full_gtfs",
        severity_pct: 44.8,
        compare_naive_gps: false,
      });
      return { rows: mockSim.benchmark_rows, isMock: true };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    const key = benchmarkCacheKey(cleanBase, cityId);
    const cached = benchmarkRowsCache.get(key);
    if (cached && cached.length > 0) {
      return { rows: cached, isMock: false };
    }
    try {
      const res = await fetchWithTimeout<{ city_id: string; benchmark_rows: BenchmarkRow[] }>(
        `${cleanBase}/api/benchmarks?city_id=${encodeURIComponent(cityId)}`,
        { method: "GET" },
        20000,
        signal
      );
      hasConnectedLiveBases.add(cleanBase);
      const rows = Array.isArray(res.benchmark_rows) ? res.benchmark_rows : [];
      if (rows.length > 0) {
        if (benchmarkRowsCache.size >= 4) {
          const firstKey = benchmarkRowsCache.keys().next().value;
          if (firstKey !== undefined) benchmarkRowsCache.delete(firstKey);
        }
        benchmarkRowsCache.set(key, rows);
      }
      return { rows, isMock: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (err instanceof ApiHttpError) throw err;
      if (err instanceof ApiTimeoutError) throw err;
      if (hasConnectedLiveBases.has(cleanBase)) throw err;
      const mockSim = buildMockSimWithStore({
        city_id: cityId,
        mode: "combined",
        gtfs_mode: "full_gtfs",
        severity_pct: 44.8,
        compare_naive_gps: false,
      });
      return { rows: mockSim.benchmark_rows, isMock: true };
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
        20000
      );
      hasConnectedLiveBases.add(cleanBase);
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (err instanceof ApiHttpError) throw err;
      if (err instanceof ApiTimeoutError) throw err;
      if (hasConnectedLiveBases.has(cleanBase)) throw err;
      return { data: applyMockReportFault(req), isMock: true };
    }
  },

  async resetFaults(
    cityId: CityId,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    restoreAutoGate = true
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
        20000
      );
      hasConnectedLiveBases.add(cleanBase);
      return { data, isMock: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (err instanceof ApiHttpError) throw err;
      if (err instanceof ApiTimeoutError) throw err;
      if (hasConnectedLiveBases.has(cleanBase)) throw err;
      return { data: applyMockResetFaults(cityId, restoreAutoGate), isMock: true };
    }
  },

  async askAssistant(
    req: AssistantRequest,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<AssistantResponse> {
    if (forceMock) {
      return {
        source: "local_fallback",
        reply: "",
        actions: [],
        fallback_reason: "no_api_key",
        pii_stored_bytes: 0,
      };
    }
    const cleanBase = normalizeBaseUrl(baseUrl);
    try {
      return await fetchWithTimeout<AssistantResponse>(
        `${cleanBase}/api/assistant`,
        { method: "POST", body: JSON.stringify(req) },
        4500,
        signal
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (err instanceof ApiHttpError && err.status === 400) throw err;
      if (err instanceof ApiTimeoutError) {
        return {
          source: "local_fallback",
          reply: "",
          actions: [],
          fallback_reason: "timeout",
          pii_stored_bytes: 0,
        };
      }
      if (err instanceof ApiHttpError && err.status === 429) {
        return {
          source: "local_fallback",
          reply: "",
          actions: [],
          fallback_reason: "rate_limited",
          pii_stored_bytes: 0,
        };
      }
      return {
        source: "local_fallback",
        reply: "",
        actions: [],
        fallback_reason: "upstream_error",
        pii_stored_bytes: 0,
      };
    }
  },

  async synthesizeSpeech(
    text: string,
    cityId: string | null,
    baseUrl = DEFAULT_BASE_URL,
    forceMock = false,
    signal?: AbortSignal
  ): Promise<Blob | null> {
    if (forceMock || !text.trim()) return null;
    const cleanBase = normalizeBaseUrl(baseUrl);
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 4000);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        window.clearTimeout(timer);
        throw new DOMException("Aborted", "AbortError");
      }
      signal.addEventListener("abort", onExternalAbort, { once: true });
    }
    try {
      const res = await fetch(`${cleanBase}/api/assistant/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text.slice(0, 240),
          ...(cityId ? { city_id: cityId } : {}),
        }),
        signal: controller.signal,
      });
      if (res.status !== 200) return null;
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!contentType.startsWith("audio/")) return null;
      const blob = await res.blob();
      return blob.size > 0 ? blob : null;
    } catch (err) {
      if (!timedOut && err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      return null;
    } finally {
      window.clearTimeout(timer);
      if (signal) {
        signal.removeEventListener("abort", onExternalAbort);
      }
    }
  },
};
