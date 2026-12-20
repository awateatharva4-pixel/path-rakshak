export * from "./api.generated";

import type { AttrSource, UiMode } from "./api.generated";

export interface GeoJsonCorridorProps {
  id: string;
  name: string;
  mode: UiMode;
  lit: boolean;
  lit_source: AttrSource;
  step_free: boolean;
  step_source: AttrSource;
  static_caution_tier: number;
  dynamic_gate_tag: string | null;
}

export interface GeoJsonFeature {
  type: "Feature";
  id: string | number;
  geometry: {
    type: "LineString" | "Point" | "Polygon";
    coordinates: unknown;
  };
  properties: GeoJsonCorridorProps;
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}
