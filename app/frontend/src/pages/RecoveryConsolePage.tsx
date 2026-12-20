import React, { useState } from "react";
import { ControlPanel } from "../components/console/ControlPanel";
import { MapCanvas } from "../components/map/MapCanvas";
import { RouteStepsDrawer } from "../components/map/RouteStepsDrawer";

export const RecoveryConsolePage: React.FC = () => {
  const [stepsOpen, setStepsOpen] = useState<boolean>(false);

  return (
    <div className="console-layout">
      <MapCanvas />
      <ControlPanel onOpenSteps={() => setStepsOpen(true)} />
      <RouteStepsDrawer open={stepsOpen} onClose={() => setStepsOpen(false)} />
    </div>
  );
};
