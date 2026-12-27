export * from "./api.generated";

import type { AttrSource, FaultCategory, PoiType, UiMode } from "./api.generated";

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
  // Optional raw baked GeoJSON properties (corridor / ward / poi)
  feature_kind?: string;
  corridor_id?: string;
  display_name?: string;
  ui_mode?: UiMode;
  default_fault_type?: FaultCategory;
  repair_id?: string | null;
  disruption_tier?: number;
  cut_rank_pct?: number;
  ward_id?: string;
  ward_name?: string;
  poi_id?: string;
  poi_name?: string;
  poi_type?: PoiType;
  er_capacity?: number;
}

export interface GeoJsonFeature {
  type: "Feature";
  id: string | number;
  geometry: {
    type: "LineString" | "MultiLineString" | "Point" | "Polygon" | "MultiPolygon";
    coordinates: unknown;
  };
  properties: GeoJsonCorridorProps;
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

export interface SplitBaseGeoJson {
  corridors: GeoJsonFeatureCollection;
  wards: GeoJsonFeatureCollection;
  pois: GeoJsonFeatureCollection;
}
