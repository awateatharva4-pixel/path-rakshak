import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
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
  TravelMode,
} from "../types/api";
import type { PracticeFaultEntry } from "../utils/routeHazards";

type PracticeFaultMap = Partial<Record<CityId, Record<string, PracticeFaultEntry>>>;
const PRACTICE_FAULTS_KEY = "pr_practice_faults_v1";

function readPracticeFaults(): PracticeFaultMap {
  try {
    const raw = window.sessionStorage.getItem(PRACTICE_FAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as PracticeFaultMap) : {};
  } catch {
    return {};
  }
}

function writePracticeFaults(next: PracticeFaultMap): void {
  try {
    window.sessionStorage.setItem(PRACTICE_FAULTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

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
  "bengaluru",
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
  return "bengaluru";
}

function readSavedTravelMode(): TravelMode {
  try {
    const val = window.sessionStorage.getItem("pr_travel_mode");
    if (val === "walk" || val === "bike" || val === "scooty" || val === "car") return val;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return "walk";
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
  focusedCorridor: { corridorId: string; requestId: number } | null;
  requestFocusCorridor: (corridorId: string) => void;
  clearFocusedCorridor: () => void;
  activeFallbackOptionId: string | null;
  setActiveFallbackOptionId: (id: string | null) => void;
  selectedStepIdx: number | null;
  setSelectedStepIdx: (idx: number | null) => void;
  selectedStepCoords: number[][] | null;
  setSelectedStepCoords: (coords: number[][] | null) => void;
  selectedStepFlooded: boolean;
  setSelectedStepFlooded: (flooded: boolean) => void;
  stepsDrawerOpen: boolean;
  setStepsDrawerOpen: (open: boolean) => void;
  travelMode: TravelMode;
  setTravelMode: (mode: TravelMode) => void;
  trackerOpen: boolean;
  setTrackerOpen: (open: boolean) => void;
  clearSelectedStep: () => void;
  practiceFaultsByCity: PracticeFaultMap;
  addPracticeFault: (entry: PracticeFaultEntry) => { ok: boolean; reason?: string };
  removePracticeFault: (corridorId: string) => void;
  clearPracticeFaults: (targetCityId?: CityId) => void;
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
  const location = useLocation();
  const isLandingRoute = location.pathname === "/";
  const [cityId, setCityIdState] = useState<CityId>(readInitialCityId);
  const [policyMode, setPolicyMode] = useState<PolicyMode>("combined");
  const [gtfsMode, setGtfsMode] = useState<GtfsMode>("full_gtfs");
  const [queryKind, setQueryKind] = useState<QueryKind>("custom_od");
  const [originWard, setOriginWard] = useState<string>("W1");
  const [destinationId, setDestinationId] = useState<string | null>(null);
  const [severityPct, setSeverityPctState] = useState<number>(0);
  const [debouncedSeverityPct, setDebouncedSeverityPct] = useState<number>(0);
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
  const [focusedCorridor, setFocusedCorridor] = useState<{
    corridorId: string;
    requestId: number;
  } | null>(null);
  const [activeFallbackOptionId, setActiveFallbackOptionId] = useState<string | null>(null);
  const [selectedStepIdx, setSelectedStepIdx] = useState<number | null>(null);
  const [selectedStepCoords, setSelectedStepCoords] = useState<number[][] | null>(null);
  const [selectedStepFlooded, setSelectedStepFlooded] = useState<boolean>(false);
  const [stepsDrawerOpen, setStepsDrawerOpen] = useState<boolean>(false);
  const [travelMode, setTravelModeState] = useState<TravelMode>(readSavedTravelMode);
  const [trackerOpen, setTrackerOpen] = useState<boolean>(false);
  const [practiceFaultsByCity, setPracticeFaultsByCity] = useState<PracticeFaultMap>(readPracticeFaults);
  const [faultModalOpen, setFaultModalOpen] = useState<boolean>(false);
  const cityIdRef = useRef<CityId>(cityId);

  const addPracticeFault = useCallback(
    (entry: PracticeFaultEntry): { ok: boolean; reason?: string } => {
      const curCity = practiceFaultsByCity[cityId] ?? {};
      if (!curCity[entry.corridor_id] && Object.keys(curCity).length >= 5) {
        return {
          ok: false,
          reason: "Practice Preview supports up to 5 roads at once. Reset or remove one first.",
        };
      }
      const next: PracticeFaultMap = {
        ...practiceFaultsByCity,
        [cityId]: {
          ...curCity,
          [entry.corridor_id]: entry,
        },
      };
      setPracticeFaultsByCity(next);
      writePracticeFaults(next);
      return { ok: true };
    },
    [cityId, practiceFaultsByCity]
  );

  const removePracticeFault = useCallback(
    (corridorId: string) => {
      setPracticeFaultsByCity((prev) => {
        const curCity = prev[cityId];
        if (!curCity || !(corridorId in curCity)) return prev;
        const copy = { ...curCity };
        delete copy[corridorId];
        const next: PracticeFaultMap = { ...prev, [cityId]: copy };
        writePracticeFaults(next);
        return next;
      });
    },
    [cityId]
  );

  const clearPracticeFaults = useCallback(
    (targetCityId?: CityId) => {
      setPracticeFaultsByCity((prev) => {
        const targetCity = targetCityId ?? cityId;
        if (!prev[targetCity]) return prev;
        const next: PracticeFaultMap = { ...prev, [targetCity]: {} };
        writePracticeFaults(next);
        return next;
      });
    },
    [cityId]
  );

  const setTravelMode = useCallback((mode: TravelMode) => {
    setTravelModeState(mode);
    try {
      window.sessionStorage.setItem("pr_travel_mode", mode);
    } catch {
      // Ignore storage access errors in restricted contexts
    }
  }, []);

  const clearSelectedStep = useCallback(() => {
    setSelectedStepIdx(null);
    setSelectedStepCoords(null);
    setSelectedStepFlooded(false);
  }, []);

  // Sync fallback selection when a new simulation arrives; clear stale step highlights on trip changes
  useEffect(() => {
    const recId = simulation?.emergency_fallback?.recommended_option_id ?? null;
    setActiveFallbackOptionId(recId);
    setSelectedStepIdx(null);
    setSelectedStepCoords(null);
    setSelectedStepFlooded(false);
  }, [simulation]);

  useEffect(() => {
    setSelectedStepIdx(null);
    setSelectedStepCoords(null);
    setSelectedStepFlooded(false);
  }, [activeFallbackOptionId, cityId, queryKind, originWard, destinationId, policyMode]);
  const [faultModalCorridorId, setFaultModalCorridorId] = useState<string>("");
  const [faultModalDefaultType, setFaultModalDefaultType] =
    useState<FaultCategory>("waterlogging");

  const simReqIdRef = useRef<number>(0);
  const mapReqIdRef = useRef<number>(0);
  const metaReqIdRef = useRef<number>(0);
  const simAbortRef = useRef<AbortController | null>(null);
  const mapAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);
  const nonceRef = useRef<string>(ephemeralNonce);
  const policePingRef = useRef<boolean>(policePing);
  const severityDebounceRef = useRef<number | null>(null);
  const mapIsMockRef = useRef<boolean>(false);
  const focusSeqRef = useRef<number>(0);
  const selectedEdgeRef = useRef<GeoJsonCorridorProps | null>(selectedEdge);
  const lastSyncedFaultVerRef = useRef<number | null>(null);

  useEffect(() => {
    selectedEdgeRef.current = selectedEdge;
  }, [selectedEdge]);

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
    setFocusedCorridor(null);
    lastSyncedFaultVerRef.current = null;
    setActiveFallbackOptionId(null);
    setSelectedStepIdx(null);
    setSelectedStepCoords(null);
    setSelectedStepFlooded(false);
    setStepsDrawerOpen(false);
    setTrackerOpen(false);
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
      setSelectedEdge(null);
      setSelectedStepIdx(null);
      setSelectedStepCoords(null);
      setSelectedStepFlooded(false);
      setFaultModalCorridorId(corridorId);
      setFaultModalDefaultType(defaultType);
      setFaultModalOpen(true);
    },
    []
  );

  const requestFocusCorridor = useCallback((corridorId: string) => {
    const trimmed = corridorId.trim();
    if (!trimmed) return;
    focusSeqRef.current += 1;
    setFocusedCorridor({ corridorId: trimmed, requestId: focusSeqRef.current });
  }, []);

  const clearFocusedCorridor = useCallback(() => {
    setFocusedCorridor(null);
  }, []);

  const closeFaultModal = useCallback(() => {
    setFaultModalOpen(false);
    if (selectedEdgeRef.current === null) {
      setFocusedCorridor(null);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    mapAbortRef.current?.abort();
    const controller = new AbortController();
    mapAbortRef.current = controller;
    const activeSignal = controller.signal;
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
      const offline = healthRes.isMock || mapRes.isMock;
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
      const defaultDest = mapRes.data.pois[0]?.poi_id ?? mapRes.data.wards[0]?.ward_id ?? null;
      if (defaultDest) {
        setDestinationId((prev) =>
          prev &&
          (mapRes.data.pois.some((p) => p.poi_id === prev) ||
            mapRes.data.wards.some((w) => w.ward_id === prev))
            ? prev
            : defaultDest
        );
      }
      setIsOfflineMock(offline);
      setHealthResolved(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (mountedRef.current && reqId === mapReqIdRef.current) {
        setSimError("Couldn't connect to the server. Please tap Retry.");
      }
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
      if (!mountedRef.current || reqId !== metaReqIdRef.current || requestedCity !== cityIdRef.current) return;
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
      const maxRetries = 3;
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
              police_opt_in: policePing,
              ephemeral_nonce: nonceRef.current,
              preview_repair_id: previewRepairId,
              preview_blocked_corridor_ids: Object.keys(
                practiceFaultsByCity[cityId] ?? {}
              ).slice(0, 5),
            },
            apiBaseUrl,
            forceMock,
            controller.signal,
            { sparse: true }
          );
          if (!mountedRef.current || reqId !== simReqIdRef.current) return;
          setSimulation(res.data);
          if (res.isMock) {
            setIsOfflineMock(true);
          } else if (!forceMock && !mapIsMockRef.current) {
            setIsOfflineMock(false);
          }
          lastErr = null;
          break;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (!mountedRef.current || reqId !== simReqIdRef.current) return;
          lastErr = err;
          const retryable =
            err instanceof ApiHttpError && (err.status === 503 || err.status === 429);
          if (retryable && attempt < maxRetries) {
            const baseMs =
              err.retryAfterSec !== undefined
                ? err.retryAfterSec * 1000
                : 1500 * Math.pow(2, attempt);
            const jitterMs = Math.floor(Math.random() * 400);
            const delayMs = Math.min(7000, Math.max(500, baseMs + jitterMs));
            await abortableDelay(delayMs, controller.signal);
            if (!mountedRef.current || reqId !== simReqIdRef.current) return;
            continue;
          }
          break;
        }
      }
      if (lastErr !== null && mountedRef.current && reqId === simReqIdRef.current) {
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
      if (!mountedRef.current || reqId !== simReqIdRef.current) return;
      if (err instanceof ApiHttpError) {
        setSimError(`HTTP ${err.status}: ${err.detail}`);
      } else if (err instanceof ApiTimeoutError) {
        setSimError(err.message);
      } else if (err instanceof Error) {
        setSimError(err.message);
      }
    } finally {
      if (mountedRef.current && reqId === simReqIdRef.current) {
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
    policePing,
    policyMode,
    previewRepairId,
    practiceFaultsByCity,
    queryKind,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      simAbortRef.current?.abort();
      mapAbortRef.current?.abort();
      if (severityDebounceRef.current !== null) {
        window.clearTimeout(severityDebounceRef.current);
        severityDebounceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isLandingRoute) return;
    void refreshAll();
  }, [isLandingRoute, refreshAll]);

  useEffect(() => {
    if (isLandingRoute) return;
    if (!healthResolved && !forceMock) return;
    if (!forceMock && baseMap?.city_id !== cityId) return;
    void runSimulation();
  }, [isLandingRoute, healthResolved, forceMock, baseMap?.city_id, cityId, runSimulation]);

  useEffect(() => {
    if (isLandingRoute) return;
    if (!simulation || !baseMap) return;
    if (simulation.city_id !== baseMap.city_id) return;
    const simVer = simulation.fault_version;
    const baseVer = baseMap.fault_summary.fault_version;
    if (simVer <= baseVer) {
      if (simVer === baseVer) lastSyncedFaultVerRef.current = null;
      return;
    }
    if (lastSyncedFaultVerRef.current !== simVer) {
      lastSyncedFaultVerRef.current = simVer;
      void refreshMetadata();
    }
  }, [isLandingRoute, simulation, baseMap, refreshMetadata]);

  const contextValue = useMemo<AppContextValue>(
    () => ({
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
      focusedCorridor,
      requestFocusCorridor,
      clearFocusedCorridor,
      activeFallbackOptionId,
      setActiveFallbackOptionId,
      selectedStepIdx,
      setSelectedStepIdx,
      selectedStepCoords,
      setSelectedStepCoords,
      selectedStepFlooded,
      setSelectedStepFlooded,
      stepsDrawerOpen,
      setStepsDrawerOpen,
      travelMode,
      setTravelMode,
      trackerOpen,
      setTrackerOpen,
      clearSelectedStep,
      practiceFaultsByCity,
      addPracticeFault,
      removePracticeFault,
      clearPracticeFaults,
      faultModalOpen,
      faultModalCorridorId,
      faultModalDefaultType,
      openFaultModal,
      closeFaultModal,
      refreshAll,
      refreshMetadata,
      runSimulation,
    }),
    [
      cityId,
      setCityId,
      policyMode,
      gtfsMode,
      queryKind,
      originWard,
      destinationId,
      severityPct,
      setSeverityPct,
      setSeverityImmediate,
      showNaiveOverlay,
      policePing,
      previewRepairId,
      engineerView,
      setEngineerView,
      firstHintDismissed,
      dismissFirstHint,
      ephemeralNonce,
      rotateNonce,
      apiBaseUrl,
      setApiBaseUrl,
      forceMock,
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
      focusedCorridor,
      requestFocusCorridor,
      clearFocusedCorridor,
      activeFallbackOptionId,
      selectedStepIdx,
      selectedStepCoords,
      selectedStepFlooded,
      stepsDrawerOpen,
      travelMode,
      setTravelMode,
      trackerOpen,
      clearSelectedStep,
      practiceFaultsByCity,
      addPracticeFault,
      removePracticeFault,
      clearPracticeFaults,
      faultModalOpen,
      faultModalCorridorId,
      faultModalDefaultType,
      openFaultModal,
      closeFaultModal,
      refreshAll,
      refreshMetadata,
      runSimulation,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
