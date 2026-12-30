import type {
  EmergencyFallbackBundle,
  EmergencyFallbackOption,
  ItineraryStep,
  SimulateResponse,
} from "../types/api";

export interface ActiveRouteView {
  isFallback: boolean;
  isCautionOrRisk: boolean;
  fallbackBundle: EmergencyFallbackBundle | null;
  activeOption: EmergencyFallbackOption | null;
  routesGeoJson: Record<string, unknown> | null;
  steps: ItineraryStep[];
  breadcrumb: string[];
  etaMin: number | null;
  destinationId: string | null;
  destinationName: string | null;
  usesTransit: boolean;
}

export function resolveActiveRouteView(
  simulation: SimulateResponse | null,
  activeFallbackOptionId: string | null
): ActiveRouteView {
  if (!simulation) {
    return {
      isFallback: false,
      isCautionOrRisk: false,
      fallbackBundle: null,
      activeOption: null,
      routesGeoJson: null,
      steps: [],
      breadcrumb: [],
      etaMin: null,
      destinationId: null,
      destinationName: null,
      usesTransit: false,
    };
  }

  const primarySteps = simulation.itinerary_steps ?? [];
  const fb = simulation.emergency_fallback ?? null;

  if (primarySteps.length === 0 && fb && fb.options.length > 0) {
    const picked =
      (activeFallbackOptionId
        ? fb.options.find((o) => o.option_id === activeFallbackOptionId)
        : undefined) ??
      (fb.recommended_option_id
        ? fb.options.find((o) => o.option_id === fb.recommended_option_id)
        : undefined) ??
      fb.options[0];
    return {
      isFallback: true,
      isCautionOrRisk: picked.verdict !== "recommended" || picked.flooded_crossings > 0,
      fallbackBundle: fb,
      activeOption: picked,
      routesGeoJson: picked.routes_geojson ?? null,
      steps: picked.itinerary_steps ?? [],
      breadcrumb: picked.route_breadcrumb ?? [],
      etaMin: picked.eta_min,
      destinationId: picked.destination_id ?? null,
      destinationName: picked.destination_name,
      usesTransit: picked.uses_transit,
    };
  }

  const routeFeatures = (
    simulation.routes_geojson as
      | { features?: Array<{ properties?: { travel_min?: number | null } }> }
      | undefined
  )?.features;
  const propsTravel = Array.isArray(routeFeatures) ? routeFeatures[0]?.properties?.travel_min : null;
  const usesTransit = primarySteps.some(
    (s) => s.mode.includes("bus") || s.mode.includes("gtfs") || s.mode.includes("metro")
  );

  return {
    isFallback: false,
    isCautionOrRisk: false,
    fallbackBundle: fb,
    activeOption: null,
    routesGeoJson: simulation.routes_geojson ?? null,
    steps: primarySteps,
    breadcrumb: simulation.route_breadcrumb ?? [],
    etaMin:
      propsTravel != null && Number.isFinite(propsTravel)
        ? Number(propsTravel)
        : null,
    destinationId: null,
    destinationName: null,
    usesTransit,
  };
}
