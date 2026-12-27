import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ControlPanel } from "../components/console/ControlPanel";
import { MapCanvas } from "../components/map/MapCanvas";
import { RouteStepsDrawer } from "../components/map/RouteStepsDrawer";
import { useApp } from "../state/AppContext";

export const RecoveryConsolePage: React.FC = () => {
  const [stepsOpen, setStepsOpen] = useState<boolean>(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const { baseMap, setQueryKind, setOriginWard, setDestinationId, setPreviewRepairId } = useApp();

  useEffect(() => {
    const sosParam = searchParams.get("sos");
    const repairParam = searchParams.get("repair");
    const fromParam = searchParams.get("from");
    const toParam = searchParams.get("to");

    if (!sosParam && !repairParam && !fromParam && !toParam) return;

    let handledAll = true;
    const next = new URLSearchParams(searchParams);

    if (sosParam === "1") {
      setQueryKind("nearest_er");
      setStepsOpen(true);
      next.delete("sos");
    }

    if (repairParam) {
      setPreviewRepairId(repairParam);
      next.delete("repair");
    }

    if (fromParam || toParam) {
      if (!baseMap) {
        handledAll = false;
      } else {
        if (fromParam) {
          const needle = fromParam.trim().toLowerCase();
          const matchedWard = baseMap.wards.find(
            (w) =>
              w.ward_id.toLowerCase() === needle ||
              w.ward_name.toLowerCase().includes(needle)
          );
          if (matchedWard) setOriginWard(matchedWard.ward_id);
          next.delete("from");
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
          }
          next.delete("to");
        }
      }
    }

    if (handledAll || sosParam === "1" || repairParam) {
      setSearchParams(next, { replace: true });
    }
  }, [
    baseMap,
    searchParams,
    setDestinationId,
    setOriginWard,
    setPreviewRepairId,
    setQueryKind,
    setSearchParams,
  ]);

  return (
    <div className="console-layout">
      <MapCanvas />
      <ControlPanel onOpenSteps={() => setStepsOpen(true)} />
      <RouteStepsDrawer open={stepsOpen} onClose={() => setStepsOpen(false)} />
    </div>
  );
};
