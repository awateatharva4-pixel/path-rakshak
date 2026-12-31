"""Path Rakshak (SC-1) frozen Pydantic v2 API contract (Single Source of Truth)."""
from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Canonical Enum Literals (locked across Baker v5, Backend, and Frontend)
# ---------------------------------------------------------------------------
CityId = Literal["synthetic_pilot", "bengaluru", "pune", "kolhapur", "custom_venue"]
PolicyMode = Literal["combined", "safe_lit", "step_free", "fastest_msa"]
GtfsMode = Literal["full_gtfs", "osm_bus_fallback", "road_only"]
QueryKind = Literal["city_sweep", "custom_od", "nearest_er"]
UiMode = Literal["road", "bridge", "bus"]
AttrSource = Literal["official_gis", "osm_tag", "highway_proxy", "assumed_transit"]
FaultCategory = Literal["broken_bridge", "waterlogging", "dark_street", "blocked_stairs", "lane_cut"]
QuorumStatus = Literal["CLEAR", "UNVERIFIED_LOGGED", "CAUTION", "EDGE_BLOCK"]
IsolateReason = Literal["none", "physical_cut", "accessibility_barrier", "dark_only"]
CorridorStatus = Literal["active", "disrupted", "quorum_blocked", "repaired"]
PoiType = Literal["hospital", "school", "market"]
SimSource = Literal["preset_cache", "lru_cache", "live_csr_solver", "live_custom_od"]
AssistantSource = Literal["gemini", "local_fallback"]
AssistantFallbackReason = Literal[
    "no_api_key", "timeout", "rate_limited", "upstream_error", "invalid_tool_output"
]
TravelMode = Literal["walk", "bike", "scooty", "car"]
AssistantUiActionKind = Literal[
    "open_steps",
    "open_tracker",
    "open_reports",
    "open_safety",
    "open_planner",
    "open_benchmarks",
    "open_settings",
    "toggle_dev_mode",
]
AssistantToolName = Literal[
    "set_route",
    "set_conditions",
    "reset_scenario",
    "open_ui_action",
    "prepare_road_report",
]


# ---------------------------------------------------------------------------
# Cities & Health
# ---------------------------------------------------------------------------
class CitySummary(BaseModel):
    city_id: str
    display_name: str
    center: list[float] = Field(..., min_length=2, max_length=2, description="[lon, lat]")
    zoom: float
    has_full_gtfs: bool
    has_pmtiles: bool = False
    corridor_count: Optional[int] = None
    baked_at_iso: Optional[str] = None
    available: bool


class CitiesResponse(BaseModel):
    default_city: str
    cities: list[CitySummary]


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    rss_mb: float
    rss_method: str
    memory_limit_mb: int = 512
    loaded_city: str
    available_cities: list[CitySummary]
    nodes_count: int
    edges_count: int
    raw_edge_count: int
    corridors_count: int
    dead_corridors: int
    lit_osm_pct: float
    step_osm_pct: float
    benchmark_50k_ms: Optional[float] = None
    fault_version: int = 0
    pii_stored_bytes: Literal[0] = 0


# ---------------------------------------------------------------------------
# Fault Guard (Zero-PII Ephemeral 5-Confirm Quorum)
# ---------------------------------------------------------------------------
class FaultCardItem(BaseModel):
    corridor_id: str
    display_name: str
    category: FaultCategory
    raw_confirmations: int = Field(..., ge=0)
    unique_ephemeral_sessions: int = Field(..., ge=0)
    quorum_threshold: int = Field(..., ge=2, le=10)
    status: QuorumStatus
    notes: list[str] = Field(default_factory=list)
    updated_at: float


class FaultSummary(BaseModel):
    total_tracked: int = 0
    unverified_count: int = 0
    caution_count: int = 0
    blocked_count: int = 0
    fault_version: int = 0
    gate_overridden: bool = False
    pii_stored_bytes: Literal[0] = 0


class ReportFaultRequest(BaseModel):
    city_id: str = Field(default="synthetic_pilot", max_length=128)
    corridor_id: str = Field(..., max_length=128)
    category: FaultCategory
    ephemeral_nonce: str = Field(..., min_length=4, max_length=128)
    note: Optional[str] = Field(default=None, max_length=80)
    session_burst: int = Field(default=1, ge=1, le=10)
    quorum_threshold: int = Field(default=5, ge=2, le=10)


class ReportFaultResponse(BaseModel):
    corridor_id: str
    display_name: str
    category: FaultCategory
    raw_confirmations: int
    unique_ephemeral_sessions: int
    quorum_threshold: int
    status: QuorumStatus
    all_faults: list[FaultCardItem]
    summary: FaultSummary
    fault_version: int
    pii_stored_bytes: Literal[0] = 0


class ResetFaultsRequest(BaseModel):
    city_id: str = Field(default="synthetic_pilot", max_length=128)
    restore_auto_gate: bool = True


class ResetFaultsResponse(BaseModel):
    status: Literal["ok"] = "ok"
    city_id: str
    all_faults: list[FaultCardItem] = Field(default_factory=list)
    summary: FaultSummary
    fault_version: int
    pii_stored_bytes: Literal[0] = 0


# ---------------------------------------------------------------------------
# Base Map Metadata & Static Geometry Lists
# ---------------------------------------------------------------------------
class WardMeta(BaseModel):
    ward_id: str
    ward_name: str
    centroid_idx: int
    population: int
    peak_demand: float
    lon: Optional[float] = None
    lat: Optional[float] = None


class PoiMeta(BaseModel):
    poi_id: str
    poi_name: str
    poi_type: PoiType
    node_idx: int
    er_capacity: int = 0
    lon: float
    lat: float


class IntersectionMeta(BaseModel):
    node_idx: int
    node_id: str
    node_type: str
    lon: float
    lat: float


class CorridorMeta(BaseModel):
    corridor_idx: int
    corridor_id: str
    display_name: str
    ui_mode: UiMode
    lit: bool
    lit_source: AttrSource
    step_free: bool
    step_source: AttrSource
    disruption_tier: int = Field(..., ge=0, le=3)
    cut_rank_pct: float
    static_caution_tier: int = Field(default=0, ge=0, le=3)
    repair_candidate: Optional[str] = None
    dynamic_gate_tag: Optional[str] = None
    default_fault_type: FaultCategory = "lane_cut"


class RepairCandidateMeta(BaseModel):
    repair_idx: int
    repair_id: str
    display_name: str
    primary_corridor: str
    est_cost_tier: str
    lon: float
    lat: float


class BaseMapResponse(BaseModel):
    city_id: str
    display_name: str
    center: list[float] = Field(..., min_length=2, max_length=2)
    zoom: float
    has_full_gtfs: bool
    has_pmtiles: bool = False
    pmtiles_url: Optional[str] = None
    geojson_url: str = Field(..., description="Pre-compressed .gz GeoJSON stream endpoint")
    baked_at_iso: Optional[str] = None
    corridors_total: int
    nodes_count: int
    edges_count: int
    raw_edge_count: int
    lit_osm_pct: float
    step_osm_pct: float
    dynamic_gate_tag: Optional[str] = None
    dynamic_gate_corridor_id: Optional[str] = None
    dynamic_gate_repair_id: Optional[str] = None
    wards: list[WardMeta]
    pois: list[PoiMeta]
    intersections: list[IntersectionMeta]
    corridors: list[CorridorMeta]
    repairs: list[RepairCandidateMeta]
    active_faults: list[FaultCardItem]
    fault_summary: FaultSummary
    base_map_geojson: Optional[dict[str, Any]] = Field(
        default=None,
        description="Included only when include_geojson=true; otherwise stream geojson_url for 0-RAM overhead",
    )


# ---------------------------------------------------------------------------
# Simulation Request & Response
# ---------------------------------------------------------------------------
class SimulateRequest(BaseModel):
    city_id: str = Field(default="synthetic_pilot", max_length=128)
    mode: PolicyMode = "combined"
    gtfs_mode: GtfsMode = "full_gtfs"
    severity_pct: float = Field(default=44.8, ge=0.0, le=50.0, allow_inf_nan=False)
    query_kind: QueryKind = "city_sweep"
    origin_ward: str = Field(default="W1", max_length=128)
    destination_id: Optional[str] = Field(default=None, max_length=128)
    police_opt_in: bool = True
    compare_naive_gps: bool = True
    use_crowding: bool = True
    use_caution: bool = True
    preview_repair_id: Optional[str] = Field(default=None, max_length=128)
    preview_blocked_corridor_ids: list[str] = Field(
        default_factory=list,
        max_length=5,
        description="Stateless per-request corridor IDs temporarily treated as 5/5 blocked for Practice Preview only (never mutates QuorumGuard).",
    )
    msa_iters: int = Field(default=4, ge=1, le=8)
    quorum_threshold: int = Field(default=5, ge=2, le=10)
    disconnected_penalty_min: float = Field(default=60.0, ge=10.0, le=300.0, allow_inf_nan=False)
    ephemeral_nonce: Optional[str] = Field(default=None, max_length=128)


class SolverConfigEcho(BaseModel):
    msa_iters_used: int
    roi_msa_iters_used: int
    dark_penalty_time_mult: float
    disconnected_penalty_min: float
    quorum_threshold: int
    use_crowding: bool
    use_caution: bool


class SimulationKpis(BaseModel):
    essential_access_pct: float
    naive_access_pct: Optional[float] = None
    hospital_access_pct: float
    school_access_pct: float
    market_access_pct: float
    full_access_wards: int
    isolated_wards: int
    naive_isolated_wards: Optional[int] = None
    reachable_pairs: str
    avg_reachable_min: float
    effective_travel_min: float
    naive_travel_min: Optional[float] = None
    avg_er_reachable_min: float
    effective_er_min: float
    naive_er_min: Optional[float] = None
    safe_lit_share_pct: float
    naive_lit_share_pct: Optional[float] = None
    step_free_share_pct: float
    naive_step_free_share_pct: Optional[float] = None
    max_edge_load_ratio: float
    naive_load_ratio: Optional[float] = None
    overloaded_edges_count: int = 0
    naive_overloaded_edges_count: Optional[int] = None


class CorridorRuntimeState(BaseModel):
    status: CorridorStatus
    load_ratio: float
    on_active_route: bool = False
    on_naive_route: bool = False
    quorum_count: int = 0
    quorum_status: QuorumStatus = "CLEAR"


class WardRuntimeState(BaseModel):
    ward_id: str
    ward_name: str
    reachable: bool
    isolate_reason: IsolateReason
    best_er_id: Optional[str] = None
    best_er_name: Optional[str] = None
    er_eta_min: Optional[float] = None
    naive_er_eta_min: Optional[float] = None


class ItineraryStep(BaseModel):
    step_idx: int
    corridor_id: str
    display_name: str
    mode: str
    minutes: float
    lit: bool
    lit_source: AttrSource
    step_free: bool
    step_source: AttrSource
    load_ratio: float
    segment_coords: Optional[list[list[float]]] = None
    flooded: bool = False


FallbackCutReason = Literal[
    "physical_cut",
    "accessibility_barrier",
    "dark_only",
    "quorum_blocked",
]
FallbackKind = Literal[
    "transit_same_dest",
    "transit_nearest_hospital",
    "osm_bus_same_dest",
    "osm_bus_nearest_hospital",
    "emergency_road_nearest_hospital",
    "emergency_road_same_dest",
]
FallbackVerdict = Literal["recommended", "caution", "high_risk"]


class EmergencyFallbackOption(BaseModel):
    option_id: str
    kind: FallbackKind
    label: str
    verdict: FallbackVerdict
    verdict_reason: str
    destination_id: Optional[str] = None
    destination_name: str
    destination_type: Optional[PoiType] = None
    eta_min: float
    is_uncrowded_estimate: bool = True
    flooded_crossings: int = Field(..., ge=0)
    unlit_segments: int = Field(..., ge=0)
    stairs_segments: int = Field(..., ge=0)
    edge_count: int = Field(..., ge=0)
    uses_transit: bool
    gtfs_mode_used: GtfsMode
    is_same_dest: bool = False
    routes_geojson: dict[str, Any]
    itinerary_steps: list[ItineraryStep] = Field(default_factory=list)
    route_breadcrumb: list[str] = Field(default_factory=list)


class EmergencyFallbackBundle(BaseModel):
    label: Literal["SIMULATED"] = "SIMULATED"
    primary_cut_reason: FallbackCutReason
    quorum_blocked_avoided: int = Field(default=0, ge=0)
    recommended_option_id: Optional[str] = None
    flood_penalty_note: str
    options: list[EmergencyFallbackOption] = Field(default_factory=list)


class PrunedCandidateItem(BaseModel):
    repair_id: str
    display_name: str
    reason: Literal["non_step_free", "zero_static_gain", "capped_low_relief", "not_disrupted"]


class RoiCandidateItem(BaseModel):
    rank: int
    repair_id: str
    display_name: str
    primary_corridor: str
    est_cost_tier: str
    post_access_pct: float
    delta_access_pp: float
    delta_isolated_wards: int
    delta_effective_time_min: float
    post_er_min: Optional[float] = None


class ErTriageRow(BaseModel):
    ward_id: str
    ward_name: str
    nearest_hospital_id: Optional[str] = None
    hospital_name: Optional[str] = None
    eta_min: Optional[float] = None
    naive_eta_min: Optional[float] = None
    delta_min: Optional[float] = None
    reachable: bool


class DarkCorridorSummary(BaseModel):
    corridor_id: str
    display_name: str
    lit_source: AttrSource
    on_active_route: bool = False


class SimulatedPoliceOverlay(BaseModel):
    label: Literal["SIMULATED"] = "SIMULATED"
    active: bool
    patrol_unit: Literal["SIMULATED_PATROL_A9F2"] = "SIMULATED_PATROL_A9F2"
    corridor_segment: Optional[str] = None
    display_name: Optional[str] = None
    commuter_identity: None = None
    persistent_id: None = None
    dark_corridors_in_city: list[DarkCorridorSummary] = Field(default_factory=list)


class SimulatedErOverlay(BaseModel):
    label: Literal["SIMULATED"] = "SIMULATED"
    active: bool
    nearest_hospital_id: Optional[str] = None
    hospital_name: Optional[str] = None
    eta_min: Optional[float] = None
    naive_eta_min: Optional[float] = None
    er_triage_rows: list[ErTriageRow] = Field(default_factory=list)
    persistent_ids: Literal[0] = 0


class SimulatedPlanningOverlay(BaseModel):
    label: Literal["SIMULATED"] = "SIMULATED"
    top3: list[RoiCandidateItem] = Field(default_factory=list)
    pruned_candidates: list[PrunedCandidateItem] = Field(default_factory=list)
    total_disrupted_candidates: int = 0
    shortlist_evaluated_with_msa: int = 0
    pruning_method: str = "static_reachability_prescreen_then_delta_msa"


class OperationalOverlays(BaseModel):
    simulated_police_a9f2: SimulatedPoliceOverlay
    simulated_er_pre_alert: SimulatedErOverlay
    simulated_planning_roi: SimulatedPlanningOverlay


class BenchmarkRow(BaseModel):
    sweep_key: str
    mode: str
    gtfs_mode: str
    severity_pct: float
    use_crowding: bool
    use_caution: bool
    repair_id: str
    essential_access_pct: float
    isolated_wards: int
    effective_travel_min: float
    effective_er_min: float
    safe_lit_share_pct: float
    step_free_share_pct: float
    max_edge_load_ratio: float


class BenchmarksResponse(BaseModel):
    city_id: str
    benchmark_rows: list[BenchmarkRow] = Field(default_factory=list)


class ScenarioEcho(BaseModel):
    mode: PolicyMode
    gtfs_mode: GtfsMode
    severity_pct: float
    corridors_cut: int
    corridors_total: int
    corridors_blocked_quorum: int
    dynamic_gate_status: QuorumStatus
    preview_repair_id: Optional[str] = None
    fault_version: int


class SimulateResponse(BaseModel):
    city_id: str
    solve_latency_ms: float
    source: SimSource
    fault_version: int
    solver_config: SolverConfigEcho
    scenario: ScenarioEcho
    kpis: SimulationKpis
    corridor_states: dict[str, CorridorRuntimeState]
    ward_states: list[WardRuntimeState]
    route_breadcrumb: list[str] = Field(default_factory=list)
    routes_geojson: dict[str, Any]
    naive_routes_geojson: Optional[dict[str, Any]] = None
    disrupted_geojson: dict[str, Any]
    itinerary_steps: list[ItineraryStep] = Field(default_factory=list)
    overlays: OperationalOverlays
    benchmark_rows: list[BenchmarkRow] = Field(default_factory=list)
    emergency_fallback: Optional[EmergencyFallbackBundle] = None
    pii_stored_bytes: Literal[0] = 0


# ---------------------------------------------------------------------------
# AI Route Assistant (Zero-PII Gemini Interactions API + Local Fallback)
# ---------------------------------------------------------------------------
class AssistantUiContext(BaseModel):
    query_kind: Optional[QueryKind] = None
    origin_ward: Optional[str] = Field(default=None, max_length=128)
    destination_id: Optional[str] = Field(default=None, max_length=128)
    policy_mode: Optional[PolicyMode] = None
    gtfs_mode: Optional[GtfsMode] = None
    severity_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0, allow_inf_nan=False)
    travel_mode: Optional[TravelMode] = None
    reachable_wards: Optional[int] = Field(default=None, ge=0)
    total_wards: Optional[int] = Field(default=None, ge=0)
    er_avg_min: Optional[float] = Field(default=None, ge=0.0, allow_inf_nan=False)
    corridors_cut: Optional[int] = Field(default=None, ge=0)


class AssistantAction(BaseModel):
    tool: AssistantToolName
    query_kind: Optional[QueryKind] = None
    origin_ward_id: Optional[str] = Field(default=None, max_length=128)
    destination_id: Optional[str] = Field(default=None, max_length=128)
    travel_mode: Optional[TravelMode] = None
    severity_pct: Optional[float] = Field(default=None, ge=0.0, le=45.0, allow_inf_nan=False)
    policy_mode: Optional[PolicyMode] = None
    gtfs_mode: Optional[GtfsMode] = None
    show_naive_overlay: Optional[bool] = None
    action: Optional[AssistantUiActionKind] = None
    corridor_id: Optional[str] = Field(default=None, max_length=128)
    corridor_label: Optional[str] = Field(default=None, max_length=160)
    fault_category: Optional[FaultCategory] = None
    report_note: Optional[str] = Field(default=None, max_length=80)


class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=240)
    city_id: str = Field(default="bengaluru", max_length=128)
    context: AssistantUiContext = Field(default_factory=AssistantUiContext)


class AssistantResponse(BaseModel):
    source: AssistantSource
    reply: str = Field(..., min_length=1, max_length=400)
    actions: list[AssistantAction] = Field(default_factory=list, max_length=4)
    fallback_reason: Optional[AssistantFallbackReason] = None
    pii_stored_bytes: Literal[0] = 0


class AssistantTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=240)
    city_id: Optional[str] = Field(default=None, max_length=128)
