import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiClient } from "../api/client";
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
  SimulateResponse,
} from "../types/api";

function makeEphemeralNonce(): string {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  return (
    "eph_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

interface AppContextValue {
  cityId: CityId;
  setCityId: (id: CityId) => void;
  policyMode: PolicyMode;
  setPolicyMode: (m: PolicyMode) => void;
  gtfsMode: GtfsMode;
  setGtfsMode: (m: GtfsMode) => void;
  severityPct: number;
  setSeverityPct: (pct: number) => void;
  showNaiveOverlay: boolean;
  setShowNaiveOverlay: (v: boolean) => void;
  policePing: boolean;
  setPolicePing: (v: boolean) => void;
  previewRepairId: string | null;
  setPreviewRepairId: (id: string | null) => void;
  ephemeralNonce: string;
  rotateNonce: () => void;
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  forceMock: boolean;
  setForceMock: (v: boolean) => void;
  isOfflineMock: boolean;
  health: HealthResponse | null;
  cities: CitySummary[];
  baseMap: BaseMapResponse | null;
  baseGeoJson: GeoJsonFeatureCollection | null;
  simulation: SimulateResponse | null;
  loadingMap: boolean;
  loadingSim: boolean;
  selectedEdge: GeoJsonCorridorProps | null;
  setSelectedEdge: (edge: GeoJsonCorridorProps | null) => void;
  faultModalOpen: boolean;
  faultModalCorridorId: string;
  faultModalDefaultType: FaultCategory;
  openFaultModal: (corridorId?: string, defaultType?: FaultCategory) => void;
  closeFaultModal: () => void;
  refreshAll: () => Promise<void>;
  runSimulation: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cityId, setCityId] = useState<CityId>("synthetic_pilot");
  const [policyMode, setPolicyMode] = useState<PolicyMode>("combined");
  const [gtfsMode, setGtfsMode] = useState<GtfsMode>("full_gtfs");
  const [severityPct, setSeverityPct] = useState<number>(44.8);
  const [showNaiveOverlay, setShowNaiveOverlay] = useState<boolean>(true);
  const [policePing, setPolicePing] = useState<boolean>(false);
  const [previewRepairId, setPreviewRepairId] = useState<string | null>(null);
  const [ephemeralNonce, setEphemeralNonce] = useState<string>(makeEphemeralNonce);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>("");
  const [forceMock, setForceMock] = useState<boolean>(false);
  const [isOfflineMock, setIsOfflineMock] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cities, setCities] = useState<CitySummary[]>([]);
  const [baseMap, setBaseMap] = useState<BaseMapResponse | null>(null);
  const [baseGeoJson, setBaseGeoJson] = useState<GeoJsonFeatureCollection | null>(null);
  const [simulation, setSimulation] = useState<SimulateResponse | null>(null);
  const [loadingMap, setLoadingMap] = useState<boolean>(false);
  const [loadingSim, setLoadingSim] = useState<boolean>(false);

  const [selectedEdge, setSelectedEdge] = useState<GeoJsonCorridorProps | null>(null);
  const [faultModalOpen, setFaultModalOpen] = useState<boolean>(false);
  const [faultModalCorridorId, setFaultModalCorridorId] = useState<string>("");
  const [faultModalDefaultType, setFaultModalDefaultType] =
    useState<FaultCategory>("waterlogging");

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
    setLoadingMap(true);
    const [healthRes, citiesRes, mapRes] = await Promise.all([
      apiClient.getHealth(apiBaseUrl, forceMock),
      apiClient.getCities(apiBaseUrl, forceMock),
      apiClient.getBaseMap(cityId, apiBaseUrl, forceMock),
    ]);
    setHealth(healthRes.data);
    setCities(citiesRes.data.cities);
    setBaseMap(mapRes.data);
    setBaseGeoJson(mapRes.geojson);
    setIsOfflineMock(healthRes.isMock || mapRes.isMock);
    setLoadingMap(false);
  }, [apiBaseUrl, cityId, forceMock]);

  const runSimulation = useCallback(async () => {
    setLoadingSim(true);
    const res = await apiClient.simulate(
      {
        city_id: cityId,
        mode: policyMode,
        gtfs_mode: gtfsMode,
        severity_pct: severityPct,
        compare_naive_gps: showNaiveOverlay,
        police_opt_in: policePing,
        ephemeral_nonce: ephemeralNonce,
        preview_repair_id: previewRepairId,
      },
      apiBaseUrl,
      forceMock
    );
    setSimulation(res.data);
    if (res.isMock) setIsOfflineMock(true);
    setLoadingSim(false);
  }, [apiBaseUrl, cityId, ephemeralNonce, forceMock, gtfsMode, policePing, policyMode, previewRepairId, severityPct, showNaiveOverlay]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    void runSimulation();
  }, [runSimulation]);

  return (
    <AppContext.Provider
      value={{
        cityId,
        setCityId,
        policyMode,
        setPolicyMode,
        gtfsMode,
        setGtfsMode,
        severityPct,
        setSeverityPct,
        showNaiveOverlay,
        setShowNaiveOverlay,
        policePing,
        setPolicePing,
        previewRepairId,
        setPreviewRepairId,
        ephemeralNonce,
        rotateNonce,
        apiBaseUrl,
        setApiBaseUrl,
        forceMock,
        setForceMock,
        isOfflineMock,
        health,
        cities,
        baseMap,
        baseGeoJson,
        simulation,
        loadingMap,
        loadingSim,
        selectedEdge,
        setSelectedEdge,
        faultModalOpen,
        faultModalCorridorId,
        faultModalDefaultType,
        openFaultModal,
        closeFaultModal,
        refreshAll,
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
