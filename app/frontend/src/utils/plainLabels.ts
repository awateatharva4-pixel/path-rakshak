import type {
  AttrSource,
  FaultCategory,
  GtfsMode,
  IsolateReason,
  PolicyMode,
  PrunedCandidateItem,
  QueryKind,
  QuorumStatus,
  SimSource,
  UiMode,
} from "../types/api";

export function cityPlainName(cityId: string | undefined, fallback?: string): string {
  if (cityId === "bengaluru") return "Bengaluru";
  if (cityId === "synthetic_pilot") return "6-Ward Demo";
  if (cityId === "pune") return "Pune (Coming Soon)";
  if (cityId === "kolhapur") return "Kolhapur (Coming Soon)";
  return fallback ?? cityId ?? "Bengaluru";
}

export function cityShortLabel(cityId: string | undefined, fallback?: string): string {
  if (cityId === "bengaluru") return "Bengaluru";
  if (cityId === "synthetic_pilot") return "6-Ward Demo";
  if (cityId === "pune") return "Pune";
  if (cityId === "kolhapur") return "Kolhapur";
  return fallback ?? cityId ?? "Bengaluru";
}

export function cleanPoiName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .replace(/\u2019/g, "'")
    .replace(/,\s*Bengaluru\s+Urban\b/gi, "")
    .replace(/\bSt\.?\s*John's\b/gi, "St. John's")
    .replace(/\bSt\.?\s*Marthas\b/gi, "St. Martha's")
    .replace(/\bSt\.?\s*Josephs\b/gi, "St. Joseph's")
    .replace(/\bSt\.?\s*Anne's\b/gi, "St. Anne's")
    .replace(/\bSt\.?\s*Francis\b/gi, "St. Francis")
    .replace(/\bKormangala\b/gi, "Koramangala")
    .replace(/\bMaharashi\b/gi, "Maharshi")
    .replace(/\bRussel\s+Market\b/gi, "Russell Market")
    .replace(/\bJanatha\s+Bazaar\b/gi, "Janata Bazaar")
    .replace(/\bOf\s+Cardiology\b/g, "of Cardiology")
    .replace(/\bPre-university\b/g, "Pre-University")
    .replace(/\b9th Block market\b/g, "9th Block Market")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanWardZoneName(name: string | null | undefined, stripWardCount = true): string {
  if (!name) return "";
  let out = name
    .replace(/\bWard\s+Zone\b/gi, "Zone")
    .replace(/\s+Ward$/i, "")
    .trim();
  if (stripWardCount) {
    out = out.replace(/\s*\(\d+w\)\s*$/i, "").trim();
  }
  return out;
}

export function formatBusLinkLabel(name: string | null | undefined): string {
  if (!name) return "";
  const cleaned = cleanPoiName(name);
  const m = /^(Bus Link):\s*(\d.*)$/i.exec(cleaned);
  if (m) return `${m[1]} · Route ${m[2]}`;
  return cleaned;
}

export function formatCrowdingLabel(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return "—";
  if (ratio <= 1.0) return "Light";
  if (ratio <= 1.35) return "Moderate";
  return "Busy";
}

export function formatPoiTypeLabel(poiType: string | null | undefined): string {
  if (poiType === "hospital") return "Hospital";
  if (poiType === "school") return "School";
  if (poiType === "market") return "Market";
  if (poiType === "transit_hub") return "Transit Hub";
  return poiType ? poiType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "";
}

export const POLICY_LABELS: Record<
  PolicyMode,
  { label: string; hint: string; engineerLabel: string }
> = {
  combined: {
    label: "Balanced",
    hint: "Safe, bright & flat",
    engineerLabel: "combined (Lit + Step-Free + MSA)",
  },
  safe_lit: {
    label: "Safe at Night",
    hint: "Bright streets & bus hubs",
    engineerLabel: "safe_lit (4.0×bt night penalty)",
  },
  step_free: {
    label: "No Stairs",
    hint: "Wheelchair & knee-friendly",
    engineerLabel: "step_free (accessible corridors)",
  },
  fastest_msa: {
    label: "Fastest",
    hint: "Quickest open route",
    engineerLabel: "fastest_msa (crowding equilibrium)",
  },
};

const EXTRA_BENCHMARK_MODE_LABELS: Record<string, string> = {
  naive_gps: "Normal GPS",
  fastest: "Fastest",
};

export function policyModePlainLabel(mode: string, engineerView = false): string {
  const entry = POLICY_LABELS[mode as PolicyMode];
  const label = entry?.label ?? EXTRA_BENCHMARK_MODE_LABELS[mode];
  if (!label) {
    const humanized = mode.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return engineerView ? `${humanized} (${mode})` : humanized;
  }
  return engineerView ? `${label} (${mode})` : label;
}

export const GTFS_LABELS: Record<GtfsMode, { label: string; engineerLabel: string }> = {
  full_gtfs: { label: "All Buses & Metro", engineerLabel: "full_gtfs" },
  osm_bus_fallback: { label: "Basic Bus Map", engineerLabel: "osm_bus_fallback" },
  road_only: { label: "Roads Only", engineerLabel: "road_only" },
};

export const QUERY_LABELS: Record<QueryKind, { label: string; engineerLabel: string }> = {
  city_sweep: { label: "Whole City", engineerLabel: "city_sweep" },
  custom_od: { label: "My Trip", engineerLabel: "custom_od" },
  nearest_er: { label: "Hospital", engineerLabel: "nearest_er" },
};

export const SEVERITY_PRESETS: ReadonlyArray<{
  cut: number;
  label: string;
  shortPct: string;
}> = [
  { cut: 0, label: "Normal", shortPct: "0%" },
  { cut: 10.3, label: "Heavy Rain", shortPct: "10%" },
  { cut: 27.6, label: "Bridge Out", shortPct: "28%" },
  { cut: 44.8, label: "Major Flood", shortPct: "45%" },
];

export function severityPresetName(severityPct: number): string {
  if (severityPct < 5) return "Normal";
  if (severityPct < 18) return "Heavy Rain";
  if (severityPct < 36) return "Bridge Out";
  return "Major Flood";
}

export function sourcePlainInfo(source: AttrSource | string | undefined): {
  cls: string;
  plain: string;
  detail: string;
  raw: string;
} {
  if (source === "official_gis") {
    return {
      cls: "badge-verified",
      plain: "City data",
      detail: "Matched to Karnataka GIS municipal survey",
      raw: "official_gis",
    };
  }
  if (source === "osm_tag") {
    return {
      cls: "badge-verified",
      plain: "Map tag",
      detail: "Tagged directly on OpenStreetMap",
      raw: "osm_tag",
    };
  }
  if (source === "assumed_transit") {
    return {
      cls: "badge-proxy",
      plain: "Bus rule",
      detail: "Standard bus & metro hub assumption",
      raw: "assumed_transit",
    };
  }
  return {
    cls: "badge-proxy",
    plain: "Best guess",
    detail: "Estimated from road type (not yet ground-checked)",
    raw: source ?? "highway_proxy",
  };
}

export const FAULT_LABELS: Record<
  FaultCategory,
  { label: string; hint: string; engineerLabel: string }
> = {
  broken_bridge: {
    label: "Broken Bridge",
    hint: "Bridge or culvert blocked",
    engineerLabel: "broken_bridge",
  },
  waterlogging: {
    label: "Flooded Road",
    hint: "Deep water or submerged underpass",
    engineerLabel: "waterlogging",
  },
  dark_street: {
    label: "Dark Street",
    hint: "Streetlights out or unlit lane",
    engineerLabel: "dark_street",
  },
  blocked_stairs: {
    label: "Blocked Stairs",
    hint: "Steps or ramp blocked",
    engineerLabel: "blocked_stairs",
  },
  lane_cut: {
    label: "Road Narrowed",
    hint: "Fallen tree, debris, or lane cut",
    engineerLabel: "lane_cut",
  },
};

export function uiModePlain(mode: UiMode | string | undefined): string {
  if (mode === "bridge") return "Bridge";
  if (mode === "bus") return "Bus / Metro";
  return "Road";
}

export function quorumPlainLabel(status: QuorumStatus | string | undefined): string {
  if (status === "EDGE_BLOCK") return "Closed by 5+ neighbors";
  if (status === "CAUTION") return "Warning (2–4 people)";
  if (status === "UNVERIFIED_LOGGED") return "Noted (1 person)";
  return "Open";
}

export function isolateReasonPlain(reason: IsolateReason | string | undefined): string {
  if (reason === "physical_cut") {
    return "All roads and buses into this neighborhood are blocked by the flood.";
  }
  if (reason === "accessibility_barrier") {
    return "Only stairs remain open — blocked when No Stairs mode is on.";
  }
  if (reason === "dark_only") {
    return "Only unlit lanes remain open — avoided in Safe at Night mode.";
  }
  return "Connected to hospitals, schools, and markets.";
}

export function prunedReasonPlain(reason: PrunedCandidateItem["reason"] | string): string {
  if (reason === "non_step_free") {
    return "Skipped — still has stairs (not wheelchair or stroller friendly)";
  }
  if (reason === "zero_static_gain") {
    return "Skipped — does not reconnect any cut-off neighborhood";
  }
  if (reason === "capped_low_relief") {
    return "Skipped — saves much less travel time than the top 3 fixes";
  }
  if (reason === "not_disrupted") {
    return "Skipped — road is already open";
  }
  return reason;
}

export function simSourcePlain(source: SimSource | string | undefined): string {
  if (source === "preset_cache") return "Pre-baked snapshot";
  if (source === "lru_cache") return "Cached result";
  if (source === "live_custom_od") return "Custom trip (live)";
  if (source === "live_csr_solver") return "Live calculation";
  return "Live calculation";
}
