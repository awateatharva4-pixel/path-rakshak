import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ApiHttpError,
  ApiTimeoutError,
  apiClient,
  DEFAULT_BASE_URL,
  normalizeBaseUrl,
} from "../api/client";
import type {
  BaseMapResponse,
  CityId,
  CitySummary,
  FaultCategory,
  GeoJsonCorridorProps,
  GeoJsonFeatureCollection,
  GtfsMode,
  HealthResponse,
  PolicyMode,
  QueryKind,
  SimulateResponse,
} from "../types/api";

function makeEphemeralNonce(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return (
    "eph_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

function readSessionFlag(key: string): boolean {
  try {
    const val = window.sessionStorage.getItem(key);
    return val === "true" || val === "1";
  } catch {
    return false;
  }
}

const INITIAL_VALID_CITIES: ReadonlySet<CityId> = new Set([
  "synthetic_pilot",
  "bengaluru",
  "pune",
  "kolhapur",
  "custom_venue",
]);

function readInitialCityId(): CityId {
  try {
    const param = new URLSearchParams(window.location.search).get("city")?.trim() as
      | CityId
      | undefined;
    if (param && INITIAL_VALID_CITIES.has(param)) return param;
  } catch {
    // Ignore URL parsing errors
  }
  return "synthetic_pilot";
}

function writeSessionFlag(key: string, value: boolean): void {
  try {
    window.sessionStorage.setItem(key, value ? "true" : "false");
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

interface AppContextValue {
  cityId: CityId;
  setCityId: (id: CityId) => void;
  policyMode: PolicyMode;
  setPolicyMode: (m: PolicyMode) => void;
  gtfsMode: GtfsMode;
  setGtfsMode: (m: GtfsMode) => void;
  queryKind: QueryKind;
  setQueryKind: (q: QueryKind) => void;
  originWard: string;
  setOriginWard: (w: string) => void;
  destinationId: string | null;
  setDestinationId: (id: string | null) => void;
  severityPct: number;
  setSeverityPct: (pct: number, immediate?: boolean) => void;
  setSeverityImmediate: (pct: number) => void;
  showNaiveOverlay: boolean;
  setShowNaiveOverlay: (v: boolean) => void;
  policePing: boolean;
  setPolicePing: (v: boolean) => void;
  previewRepairId: string | null;
  setPreviewRepairId: (id: string | null) => void;
  engineerView: boolean;
  setEngineerView: (v: boolean) => void;
  firstHintDismissed: boolean;
  dismissFirstHint: () => void;
  ephemeralNonce: string;
  rotateNonce: () => void;
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  forceMock: boolean;
  setForceMock: (v: boolean) => void;
  isOfflineMock: boolean;
  healthResolved: boolean;
  health: HealthResponse | null;
  cities: CitySummary[];
  baseMap: BaseMapResponse | null;
  baseGeoJson: GeoJsonFeatureCollection | null;
  simulation: SimulateResponse | null;
  loadingMap: boolean;
  loadingSim: boolean;
  simError: string | null;
  selectedEdge: GeoJsonCorridorProps | null;
  setSelectedEdge: (edge: GeoJsonCorridorProps | null) => void;
  faultModalOpen: boolean;
  faultModalCorridorId: string;
  faultModalDefaultType: FaultCategory;
  openFaultModal: (corridorId?: string, defaultType?: FaultCategory) => void;
  closeFaultModal: () => void;
  refreshAll: () => Promise<void>;
  refreshMetadata: () => Promise<void>;
  runSimulation: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cityId, setCityIdState] = useState<CityId>(readInitialCityId);
  const [policyMode, setPolicyMode] = useState<PolicyMode>("combined");
  const [gtfsMode, setGtfsMode] = useState<GtfsMode>("full_gtfs");
  const [queryKind, setQueryKind] = useState<QueryKind>("city_sweep");
  const [originWard, setOriginWard] = useState<string>("W1");
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [severityPct, setSeverityPctState] = useState<number>(44.8);
  const [debouncedSeverityPct, setDebouncedSeverityPct] = useState<number>(44.8);
  const [showNaiveOverlay, setShowNaiveOverlay] = useState<boolean>(true);
  const [policePing, setPolicePing] = useState<boolean>(false);
  const [previewRepairId, setPreviewRepairId] = useState<string | null>(null);
  const [engineerView, setEngineerViewState] = useState<boolean>(() =>
    readSessionFlag("pr_engineer_view")
  );
  const [firstHintDismissed, setFirstHintDismissed] = useState<boolean>(() =>
    readSessionFlag("pr_first_hint_dismissed")
  );
  const [ephemeralNonce, setEphemeralNonce] = useState<string>(makeEphemeralNonce);
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(DEFAULT_BASE_URL);
  const [forceMock, setForceMock] = useState<boolean>(false);
  const [isOfflineMock, setIsOfflineMock] = useState<boolean>(false);
  const [healthResolved, setHealthResolved] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cities, setCities] = useState<CitySummary[]>([]);
  const [baseMap, setBaseMap] = useState<BaseMapResponse | null>(null);
  const [baseGeoJson, setBaseGeoJson] = useState<GeoJsonFeatureCollection | null>(null);
  const [simulation, setSimulation] = useState<SimulateResponse | null>(null);
  const [loadingMap, setLoadingMap] = useState<boolean>(false);
  const [loadingSim, setLoadingSim] = useState<boolean>(false);
  const [simError, setSimError] = useState<string | null>(null);

  const [selectedEdge, setSelectedEdge] = useState<GeoJsonCorridorProps | null>(null);
  const [faultModalOpen, setFaultModalOpen] = useState<boolean>(false);
  const [faultModalCorridorId, setFaultModalCorridorId] = useState<string>("");
  const [faultModalDefaultType, setFaultModalDefaultType] =
    useState<FaultCategory>("waterlogging");

  const simReqIdRef = useRef<number>(0);
  const mapReqIdRef = useRef<number>(0);
  const metaReqIdRef = useRef<number>(0);
  const cityIdRef = useRef<CityId>(cityId);
  const simAbortRef = useRef<AbortController | null>(null);
  const mapAbortRef = useRef<AbortController | null>(null);
  const lastMapKeyRef = useRef<string | null>(null);
  const mountedRef = useRef<boolean>(true);
  const nonceRef = useRef<string>(ephemeralNonce);
  const policePingRef = useRef<boolean>(policePing);
  const severityDebounceRef = useRef<number | null>(null);
  const mapIsMockRef = useRef<boolean>(false);
  const wasOfflineMockRef = useRef<boolean>(false);
  const runSimulationRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    cityIdRef.current = cityId;
  }, [cityId]);

  useEffect(() => {
    nonceRef.current = ephemeralNonce;
  }, [ephemeralNonce]);

  useEffect(() => {
    policePingRef.current = policePing;
  }, [policePing]);

  const setApiBaseUrl = useCallback((url: string) => {
    setApiBaseUrlState(normalizeBaseUrl(url));
  }, []);

  const setSeverityPct = useCallback((pct: number, immediate = false) => {
    if (severityDebounceRef.current !== null) {
      window.clearTimeout(severityDebounceRef.current);
      severityDebounceRef.current = null;
    }
    setSeverityPctState(pct);
    if (immediate) {
      setDebouncedSeverityPct(pct);
      setPreviewRepairId(null);
    } else {
      severityDebounceRef.current = window.setTimeout(() => {
        severityDebounceRef.current = null;
        setDebouncedSeverityPct(pct);
        setPreviewRepairId(null);
      }, 150);
    }
  }, []);

  const setSeverityImmediate = useCallback(
    (pct: number) => {
      setSeverityPct(pct, true);
    },
    [setSeverityPct]
  );

  const setCityId = useCallback((id: CityId) => {
    if (cityIdRef.current === id) return;
    cityIdRef.current = id;
    setCityIdState(id);
    setSelectedEdge(null);
    setPreviewRepairId(null);
    setFaultModalOpen(false);
    setFaultModalCorridorId("");
    setBaseMap(null);
    setSimulation(null);
    setBaseGeoJson(null);
    setQueryKind("city_sweep");
    setOriginWard("W1");
    setDestinationId(null);
    setSimError(null);
  }, []);

  const setEngineerView = useCallback((v: boolean) => {
    setEngineerViewState(v);
    writeSessionFlag("pr_engineer_view", v);
  }, []);

  const dismissFirstHint = useCallback(() => {
    setFirstHintDismissed(true);
    writeSessionFlag("pr_first_hint_dismissed", true);
  }, []);

  const rotateNonce = useCallback(() => {
    setEphemeralNonce(makeEphemeralNonce());
  }, []);

  const openFaultModal = useCallback(
    (corridorId = "", defaultType: FaultCategory = "waterlogging") => {
      setFaultModalCorridorId(corridorId);
      setFaultModalDefaultType(defaultType);
      setFaultModalOpen(true);
    },
    []
  );

  const closeFaultModal = useCallback(() => {
    setFaultModalOpen(false);
  }, []);

  const refreshAll = useCallback(async () => {
    const mapKey = `${normalizeBaseUrl(apiBaseUrl)}::${cityId}::${forceMock}`;
    const keyChanged = lastMapKeyRef.current !== null && lastMapKeyRef.current !== mapKey;
    if (keyChanged) {
      mapAbortRef.current?.abort();
    }
    lastMapKeyRef.current = mapKey;
    const controller = new AbortController();
    if (keyChanged || !mapAbortRef.current) {
      mapAbortRef.current = controller;
    }
    const activeSignal = keyChanged ? controller.signal : mapAbortRef.current.signal;
    const reqId = ++mapReqIdRef.current;

    setLoadingMap(true);
    setSimError(null);
    try {
      const [healthRes, citiesRes, mapRes] = await Promise.all([
        apiClient.getHealth(apiBaseUrl, forceMock),
        apiClient.getCities(apiBaseUrl, forceMock),
        apiClient.getBaseMap(cityId, apiBaseUrl, forceMock, activeSignal),
      ]);
      if (!mountedRef.current || reqId !== mapReqIdRef.current) return;
      const offline = healthRes.isMock || citiesRes.isMock || mapRes.isMock;
      const recoveredFromOffline = wasOfflineMockRef.current && !offline && !forceMock;
      wasOfflineMockRef.current = offline;
      mapIsMockRef.current = offline;
      setHealth(healthRes.data);
      setCities(citiesRes.data.cities);
      setBaseMap(mapRes.data);
      setBaseGeoJson(mapRes.geojson);
      if (mapRes.data.wards.length > 0) {
        setOriginWard((prev) =>
          mapRes.data.wards.some((w) => w.ward_id === prev)
            ? prev
            : mapRes.data.wards[0].ward_id
        );
      }
      setIsOfflineMock(offline);
      setHealthResolved(true);
      if (recoveredFromOffline) {
        void runSimulationRef.current();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    } finally {
      if (mountedRef.current && reqId === mapReqIdRef.current) {
        setLoadingMap(false);
      }
    }
  }, [apiBaseUrl, cityId, forceMock]);

  const refreshMetadata = useCallback(async () => {
    const reqId = ++metaReqIdRef.current;
    const requestedCity = cityIdRef.current;
    try {
      const metaRes = await apiClient.getBaseMapMetadata(requestedCity, apiBaseUrl, forceMock);
      if (reqId !== metaReqIdRef.current || requestedCity !== cityIdRef.current) return;
      setBaseMap(metaRes.data);
      mapIsMockRef.current = metaRes.isMock;
      if (metaRes.isMock) setIsOfflineMock(true);
      else if (!forceMock) setIsOfflineMock(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
  }, [apiBaseUrl, forceMock]);

  const runSimulation = useCallback(async () => {
    // Guard against custom_od with null destination_id (prevents HTTP 404 on backend)
    if (queryKind === "custom_od" && !destinationId) {
      return;
    }

    simAbortRef.current?.abort();
    const controller = new AbortController();
    simAbortRef.current = controller;
    const reqId = ++simReqIdRef.current;

    setLoadingSim(true);
    setSimError(null);
    try {
      const maxRetries = 2;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        try {
          const res = await apiClient.simulate(
            {
              city_id: cityId,
              mode: policyMode,
              gtfs_mode: gtfsMode,
              query_kind: queryKind,
              origin_ward: originWard,
              destination_id: queryKind === "custom_od" ? destinationId : null,
              severity_pct: debouncedSeverityPct,
              compare_naive_gps: true,
              police_opt_in: policePingRef.current,
              ephemeral_nonce: nonceRef.current,
              preview_repair_id: previewRepairId,
            },
            apiBaseUrl,
            forceMock,
            controller.signal,
            { sparse: true }
          );
          if (reqId !== simReqIdRef.current) return;
          setSimulation(res.data);
          if (res.isMock) {
            wasOfflineMockRef.current = true;
            setIsOfflineMock(true);
          } else if (!forceMock && !mapIsMockRef.current) {
            wasOfflineMockRef.current = false;
            setIsOfflineMock(false);
          }
          lastErr = null;
          break;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (reqId !== simReqIdRef.current) return;
          lastErr = err;
          const retryable =
            err instanceof ApiHttpError && (err.status === 503 || err.status === 429);
          if (retryable && attempt < maxRetries) {
            const suggestedMs =
              err.retryAfterSec !== undefined
                ? err.retryAfterSec * 1000
                : 1000 * (attempt + 1);
            const delayMs = Math.min(3000, Math.max(250, suggestedMs));
            await abortableDelay(delayMs, controller.signal);
            if (reqId !== simReqIdRef.current) return;
            continue;
          }
          break;
        }
      }
      if (lastErr !== null && reqId === simReqIdRef.current) {
        if (lastErr instanceof ApiHttpError) {
          setSimError(`HTTP ${lastErr.status}: ${lastErr.detail}`);
        } else if (lastErr instanceof ApiTimeoutError) {
          setSimError(lastErr.message);
        } else if (lastErr instanceof Error) {
          setSimError(lastErr.message);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (reqId !== simReqIdRef.current) return;
      if (err instanceof ApiHttpError) {
        setSimError(`HTTP ${err.status}: ${err.detail}`);
      } else if (err instanceof ApiTimeoutError) {
        setSimError(err.message);
      } else if (err instanceof Error) {
        setSimError(err.message);
      }
    } finally {
      if (reqId === simReqIdRef.current) {
        setLoadingSim(false);
      }
    }
  }, [
    apiBaseUrl,
    cityId,
    debouncedSeverityPct,
    destinationId,
    forceMock,
    gtfsMode,
    originWard,
    policyMode,
    previewRepairId,
    queryKind,
  ]);

  useEffect(() => {
    runSimulationRef.current = runSimulation;
  }, [runSimulation]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (severityDebounceRef.current !== null) {
        window.clearTimeout(severityDebounceRef.current);
        severityDebounceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    // Avoid firing a wasted POST /api/simulate while health is still waking up,
    // wait for the active city's baseMap (and valid originWard) before solving,
    // and skip auto-simulating on `/` when the backend is offline/sleeping.
    if (!healthResolved && !forceMock) return;
    if (!forceMock && baseMap?.city_id !== cityId) return;
    const onLanding = typeof window !== "undefined" && window.location.pathname === "/";
    if (onLanding && mapIsMockRef.current) return;
    void runSimulation();
  }, [healthResolved, forceMock, baseMap?.city_id, cityId, runSimulation]);

  return (
    <AppContext.Provider
      value={{
        cityId,
        setCityId,
        policyMode,
        setPolicyMode,
        gtfsMode,
        setGtfsMode,
        queryKind,
        setQueryKind,
        originWard,
        setOriginWard,
        destinationId,
        setDestinationId,
        severityPct,
        setSeverityPct,
        setSeverityImmediate,
        showNaiveOverlay,
        setShowNaiveOverlay,
        policePing,
        setPolicePing,
        previewRepairId,
        setPreviewRepairId,
        engineerView,
        setEngineerView,
        firstHintDismissed,
        dismissFirstHint,
        ephemeralNonce,
        rotateNonce,
        apiBaseUrl,
        setApiBaseUrl,
        forceMock,
        setForceMock,
        isOfflineMock,
        healthResolved,
        health,
        cities,
        baseMap,
        baseGeoJson,
        simulation,
        loadingMap,
        loadingSim,
        simError,
        selectedEdge,
        setSelectedEdge,
        faultModalOpen,
        faultModalCorridorId,
        faultModalDefaultType,
        openFaultModal,
        closeFaultModal,
        refreshAll,
        refreshMetadata,
        runSimulation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
