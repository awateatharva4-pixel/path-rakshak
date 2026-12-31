import React, { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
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

const VALID_TRAVEL_MODES: ReadonlySet<string> = new Set([
  "walk",
  "bike",
  "scooty",
  "car",
]);

const VALID_CITIES: ReadonlySet<CityId> = new Set(["bengaluru", "synthetic_pilot"]);

function normalizeLookup(value: string): string {
  return value
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/&/g, "and")
    .replace(/[.,/()'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const RecoveryConsolePage: React.FC = () => {
  const [unmatchedNotice, setUnmatchedNotice] = useState<string | null>(null);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const lastConsumedFocusKeyRef = useRef<string | null>(null);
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
    requestFocusCorridor,
    stepsDrawerOpen,
    setStepsDrawerOpen,
  } = useApp();

  useEffect(() => {
    const cityParam = searchParams.get("city");
    const modeParam = searchParams.get("mode");
    const travelParam = searchParams.get("travel");
    const cutParam = searchParams.get("cut");
    const sosParam = searchParams.get("sos");
    const repairParam = searchParams.get("repair");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");
    const focusParam = searchParams.get("focus");

    if (
      !cityParam &&
      !modeParam &&
      !travelParam &&
      !cutParam &&
      !sosParam &&
      !repairParam &&
      !fromParam &&
      !toParam &&
      focusParam === null
    ) {
      return;
    }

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
    const notices: string[] = [];

    if (cityParam) {
      const normalizedCity = cityParam.trim() as CityId;
      const isKnownAvailable =
        cities.length > 0
          ? cities.some((c) => c.city_id === normalizedCity && c.available)
          : VALID_CITIES.has(normalizedCity);
      if (!isKnownAvailable) {
        notices.push(`City '${normalizedCity}' not available — showing Bengaluru`);
        if (cityId !== "bengaluru") {
          setCityId("bengaluru");
        }
      }
      next.delete("city");
      changedParams = true;
    }

    if (modeParam) {
      if (VALID_MODES.has(modeParam as PolicyMode)) {
        setPolicyMode(modeParam as PolicyMode);
      } else {
        notices.push(`Unknown mode '${modeParam}' ignored`);
      }
      next.delete("mode");
      changedParams = true;
    }

    if (travelParam) {
      const normalizedTravel = travelParam.trim().toLowerCase();
      if (VALID_TRAVEL_MODES.has(normalizedTravel)) {
        try {
          window.sessionStorage.setItem("pr_travel_mode", normalizedTravel);
        } catch {
          // Ignore storage access errors in restricted contexts
        }
      } else {
        notices.push(`Unknown travel mode '${travelParam}' ignored`);
      }
      next.delete("travel");
      changedParams = true;
    }

    if (cutParam !== null) {
      const parsedCut = Number(cutParam);
      if (Number.isFinite(parsedCut) && parsedCut >= 0 && parsedCut <= 50) {
        // Use immediate=true so the debounced timer never wipes previewRepairId 150ms later!
        setSeverityPct(parsedCut, true);
      } else {
        notices.push(`Flood level '${cutParam}' out of range (0–50)`);
      }
      next.delete("cut");
      changedParams = true;
    }

    const sosActive = sosParam === "1";
    if (sosActive) {
      setQueryKind("nearest_er");
      setStepsDrawerOpen(true);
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
          (cityId === "synthetic_pilot" &&
          repairParam === "B4_SouthEast_Culvert" &&
          baseMap.repairs.length > 0
            ? baseMap.repairs[0]
            : undefined);
        if (matchedRepair) {
          setPreviewRepairId(matchedRepair.repair_id);
        } else {
          notices.push(`Repair '${repairParam.trim()}' not found`);
        }
        next.delete("repair");
        changedParams = true;
      }

      let fromMatched = false;
      let toMatched = false;
      let missingFrom: string | null = null;
      let missingTo: string | null = null;

      if (fromParam) {
        const raw = fromParam.trim().toLowerCase();
        const norm = normalizeLookup(fromParam);
        const matchedWard = baseMap.wards.find(
          (w) =>
            w.ward_id.toLowerCase() === raw ||
            normalizeLookup(w.ward_name).includes(norm)
        );
        if (matchedWard) {
          setOriginWard(matchedWard.ward_id);
          fromMatched = true;
        } else {
          missingFrom = fromParam.trim();
        }
        next.delete("from");
        changedParams = true;
      }

      if (toParam && !sosActive) {
        const raw = toParam.trim().toLowerCase();
        const norm = normalizeLookup(toParam);
        const matchedPoi = baseMap.pois.find(
          (p) =>
            p.poi_id.toLowerCase() === raw ||
            normalizeLookup(p.poi_name).includes(norm)
        );
        const matchedWard = matchedPoi
          ? undefined
          : baseMap.wards.find(
              (w) =>
                w.ward_id.toLowerCase() === raw ||
                normalizeLookup(w.ward_name).includes(norm)
            );
        if (matchedPoi) {
          setDestinationId(matchedPoi.poi_id);
          setQueryKind("custom_od");
          toMatched = true;
        } else if (matchedWard) {
          setDestinationId(matchedWard.ward_id);
          setQueryKind("custom_od");
          toMatched = true;
        } else {
          missingTo = toParam.trim();
          setDestinationId(null);
          setQueryKind("city_sweep");
        }
        next.delete("to");
        changedParams = true;
      } else if (toParam && sosActive) {
        // Keep nearest_er when ?sos=1 is requested.
        next.delete("to");
        changedParams = true;
      }

      if (missingFrom && missingTo) {
        notices.push(`Couldn't find '${missingFrom}' or '${missingTo}' — showing whole city`);
      } else if (missingFrom && toMatched) {
        notices.push(`Couldn't find starting area '${missingFrom}' — using default start to your destination`);
      } else if (missingFrom) {
        notices.push(`Couldn't find starting area '${missingFrom}' — using default start`);
      } else if (missingTo) {
        notices.push(`Couldn't find destination '${missingTo}' — showing whole city`);
      }
      void fromMatched;
    }

    if (focusParam !== null && mapReadyForCity && baseMap) {
      const trimmedFocus = focusParam.trim();
      const focusKey = `${cityId}:${trimmedFocus}:${location.key}`;
      if (trimmedFocus && lastConsumedFocusKeyRef.current !== focusKey) {
        lastConsumedFocusKeyRef.current = focusKey;
        const known =
          baseMap.corridors.some((c) => c.corridor_id === trimmedFocus) ||
          baseMap.active_faults.some((f) => f.corridor_id === trimmedFocus);
        if (known) {
          requestFocusCorridor(trimmedFocus);
        } else {
          notices.push(`Road '${trimmedFocus}' not found`);
        }
      }
      next.delete("focus");
      changedParams = true;
    }

    if (notices.length > 0) {
      setUnmatchedNotice(notices.join(" · "));
    }

    if (changedParams) {
      setSearchParams(next, { replace: true });
    }
  }, [
    baseMap,
    cities,
    cityId,
    location.key,
    requestFocusCorridor,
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
          aria-live="polite"
          className="frosted-panel console-notice-toast"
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
      <ControlPanel onOpenSteps={() => setStepsDrawerOpen(true)} />
      <RouteStepsDrawer open={stepsDrawerOpen} onClose={() => setStepsDrawerOpen(false)} />
    </div>
  );
};
