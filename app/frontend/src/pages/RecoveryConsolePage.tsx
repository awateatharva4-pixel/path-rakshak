import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import { ControlPanel } from "../components/console/ControlPanel";
import { MapCanvas } from "../components/map/MapCanvas";
import { RouteStepsDrawer } from "../components/map/RouteStepsDrawer";
import { useApp } from "../state/AppContext";
import type { CityId, PolicyMode } from "../types/api";

const VALID_MODES: ReadonlySet<PolicyMode> = new Set([
  "combined",
  "safe_lit",
  "step_free",
  "fastest_msa",
]);

const VALID_CITIES: ReadonlySet<CityId> = new Set([
  "synthetic_pilot",
  "bengaluru",
  "pune",
  "kolhapur",
  "custom_venue",
]);

export const RecoveryConsolePage: React.FC = () => {
  const [stepsOpen, setStepsOpen] = useState<boolean>(false);
  const [unmatchedNotice, setUnmatchedNotice] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    cityId,
    setCityId,
    cities,
    baseMap,
    setPolicyMode,
    setSeverityPct,
    setQueryKind,
    setOriginWard,
    setDestinationId,
    setPreviewRepairId,
    healthResolved,
    forceMock,
    simulation,
    loadingSim,
    simError,
    runSimulation,
  } = useApp();

  useEffect(() => {
    if ((healthResolved || forceMock) && !simulation && !loadingSim && !simError) {
      void runSimulation();
    }
  }, [healthResolved, forceMock, simulation, loadingSim, simError, runSimulation]);

  useEffect(() => {
    const cityParam = searchParams.get("city");
    const modeParam = searchParams.get("mode");
    const cutParam = searchParams.get("cut");
    const sosParam = searchParams.get("sos");
    const repairParam = searchParams.get("repair");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");

    if (
      !cityParam &&
      !modeParam &&
      !cutParam &&
      !sosParam &&
      !repairParam &&
      !fromParam &&
      !toParam
    ) {
      return;
    }

    // Switch city first before applying city-dependent params so setCityId reset doesn't wipe them
    if (cityParam) {
      const normalizedCity = cityParam.trim() as CityId;
      const isKnownAvailable =
        cities.length > 0
          ? cities.some((c) => c.city_id === normalizedCity && c.available)
          : VALID_CITIES.has(normalizedCity);

      if (isKnownAvailable && normalizedCity !== cityId) {
        setCityId(normalizedCity);
        return;
      }
    }

    let changedParams = false;
    const next = new URLSearchParams(searchParams);

    if (cityParam) {
      next.delete("city");
      changedParams = true;
    }

    if (modeParam) {
      if (VALID_MODES.has(modeParam as PolicyMode)) {
        setPolicyMode(modeParam as PolicyMode);
      }
      next.delete("mode");
      changedParams = true;
    }

    if (cutParam !== null) {
      const parsedCut = Number(cutParam);
      if (Number.isFinite(parsedCut) && parsedCut >= 0 && parsedCut <= 50) {
        setSeverityPct(parsedCut);
      }
      next.delete("cut");
      changedParams = true;
    }

    if (sosParam === "1") {
      setQueryKind("nearest_er");
      setStepsOpen(true);
      next.delete("sos");
      changedParams = true;
    } else if (sosParam !== null) {
      next.delete("sos");
      changedParams = true;
    }

    const mapReadyForCity = Boolean(baseMap && baseMap.city_id === cityId);

    if ((repairParam || fromParam || toParam) && mapReadyForCity && baseMap) {
      if (repairParam) {
        const needle = repairParam.trim().toLowerCase();
        const matchedRepair =
          baseMap.repairs.find((r) => r.repair_id.toLowerCase() === needle) ??
          baseMap.repairs.find((r) => r.primary_corridor.toLowerCase() === needle) ??
          (repairParam === "B4_SouthEast_Culvert" && baseMap.repairs.length > 0
            ? baseMap.repairs[0]
            : undefined);
        if (matchedRepair) {
          setPreviewRepairId(matchedRepair.repair_id);
        }
        next.delete("repair");
        changedParams = true;
      }

      const missing: string[] = [];

      if (fromParam) {
        const needle = fromParam.trim().toLowerCase();
        const matchedWard = baseMap.wards.find(
          (w) =>
            w.ward_id.toLowerCase() === needle ||
            w.ward_name.toLowerCase().includes(needle)
        );
        if (matchedWard) {
          setOriginWard(matchedWard.ward_id);
        } else {
          missing.push(fromParam.trim());
        }
        next.delete("from");
        changedParams = true;
      }

      if (toParam) {
        const needle = toParam.trim().toLowerCase();
        const matchedPoi = baseMap.pois.find(
          (p) =>
            p.poi_id.toLowerCase() === needle ||
            p.poi_name.toLowerCase().includes(needle)
        );
        const matchedWard = matchedPoi
          ? undefined
          : baseMap.wards.find(
              (w) =>
                w.ward_id.toLowerCase() === needle ||
                w.ward_name.toLowerCase().includes(needle)
            );
        if (matchedPoi) {
          setDestinationId(matchedPoi.poi_id);
          setQueryKind("custom_od");
        } else if (matchedWard) {
          setDestinationId(matchedWard.ward_id);
          setQueryKind("custom_od");
        } else {
          missing.push(toParam.trim());
          if (sosParam !== "1") {
            setDestinationId(null);
            setQueryKind("city_sweep");
          }
        }
        next.delete("to");
        changedParams = true;
      }

      if (missing.length > 0) {
        setUnmatchedNotice(
          `Couldn't find '${missing.join("', '")}' — showing whole city`
        );
      }
    }

    if (changedParams) {
      setSearchParams(next, { replace: true });
    }
  }, [
    baseMap,
    cities,
    cityId,
    searchParams,
    setCityId,
    setDestinationId,
    setOriginWard,
    setPolicyMode,
    setPreviewRepairId,
    setQueryKind,
    setSearchParams,
    setSeverityPct,
  ]);

  return (
    <div className="console-layout">
      <MapCanvas />
      {unmatchedNotice && (
        <div
          role="status"
          className="frosted-panel"
          style={{
            position: "absolute",
            top: 62,
            left: "50%",
            transform: "translateX(-50%)",
            width: "min(440px, calc(100% - 24px))",
            zIndex: 28,
            borderRadius: 14,
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          <span>{unmatchedNotice}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setUnmatchedNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <ControlPanel onOpenSteps={() => setStepsOpen(true)} />
      <RouteStepsDrawer open={stepsOpen} onClose={() => setStepsOpen(false)} />
    </div>
  );
};
