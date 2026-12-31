import type {
  CorridorRuntimeState,
  FaultCardItem,
  FaultCategory,
  ItineraryStep,
  QuorumStatus,
} from "../types/api";

export interface PracticeFaultEntry {
  corridor_id: string;
  display_name: string;
  category: FaultCategory;
  created_at: number;
}

export type HazardTier = "on_path" | "avoided_detour" | "near_path";

export interface RouteHazardWarning {
  corridor_id: string;
  display_name: string;
  category: FaultCategory;
  tier: HazardTier;
  distance_m: number;
  confirmations: number;
  quorum_threshold: number;
  quorum_status: QuorumStatus;
  is_practice: boolean;
  coords: number[][] | null;
  detail: string;
}

const COS_BLR_LAT = Math.cos((12.97 * Math.PI) / 180);
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = M_PER_DEG_LAT * COS_BLR_LAT;

function pointToSegmentMeters(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const pax = (px - ax) * M_PER_DEG_LON;
  const pay = (py - ay) * M_PER_DEG_LAT;
  const bax = (bx - ax) * M_PER_DEG_LON;
  const bay = (by - ay) * M_PER_DEG_LAT;
  const len2 = bax * bax + bay * bay;
  let t = 0;
  if (len2 > 1e-6) {
    t = (pax * bax + pay * bay) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const dx = pax - t * bax;
  const dy = pay - t * bay;
  return Math.hypot(dx, dy);
}

function minPolylineDistanceMeters(a: number[][], b: number[][]): number {
  let best = Infinity;
  // Subsample long polylines gently so worst-case comparison stays sub-millisecond
  const stepA = a.length > 80 ? Math.ceil(a.length / 80) : 1;
  const stepB = b.length > 60 ? Math.ceil(b.length / 60) : 1;

  for (let i = 0; i < a.length; i += stepA) {
    const pt = a[i];
    if (!pt || pt.length < 2) continue;
    for (let j = 0; j < b.length - 1; j += stepB) {
      const p1 = b[j];
      const p2 = b[Math.min(b.length - 1, j + stepB)];
      if (!p1 || !p2) continue;
      const d = pointToSegmentMeters(pt[0], pt[1], p1[0], p1[1], p2[0], p2[1]);
      if (d < best) {
        best = d;
        if (best <= 5) return best;
      }
    }
  }
  return best;
}

const TIER_RANK: Record<HazardTier, number> = {
  on_path: 0,
  avoided_detour: 1,
  near_path: 2,
};

export function classifyRouteHazards(params: {
  activeSteps: ItineraryStep[];
  activeRouteCoords: number[][];
  corridorStates: Record<string, CorridorRuntimeState> | undefined;
  liveFaults: FaultCardItem[];
  practiceFaults: Record<string, PracticeFaultEntry>;
  corridorCoordsMap: Map<string, number[][]>;
  thresholdM?: number;
  maxWarnings?: number;
}): RouteHazardWarning[] {
  const {
    activeSteps,
    activeRouteCoords,
    corridorStates,
    liveFaults,
    practiceFaults,
    corridorCoordsMap,
    thresholdM = 400,
    maxWarnings = 5,
  } = params;

  const onPathSet = new Set<string>();
  const floodedOnPath = new Map<string, ItineraryStep>();
  for (let i = 0; i < activeSteps.length; i += 1) {
    const s = activeSteps[i];
    onPathSet.add(s.corridor_id);
    if (s.flooded) floodedOnPath.set(s.corridor_id, s);
  }

  // Merge live faults + isolated city-scoped practice faults (practice wins only if live is not already EDGE_BLOCK)
  const merged = new Map<
    string,
    {
      corridor_id: string;
      display_name: string;
      category: FaultCategory;
      confirmations: number;
      quorum_threshold: number;
      quorum_status: QuorumStatus;
      is_practice: boolean;
    }
  >();

  for (const f of liveFaults) {
    merged.set(f.corridor_id, {
      corridor_id: f.corridor_id,
      display_name: f.display_name,
      category: f.category,
      confirmations: f.unique_ephemeral_sessions,
      quorum_threshold: f.quorum_threshold || 5,
      quorum_status: f.status,
      is_practice: false,
    });
  }

  for (const pf of Object.values(practiceFaults)) {
    const existing = merged.get(pf.corridor_id);
    if (existing && existing.quorum_status === "EDGE_BLOCK") continue;
    merged.set(pf.corridor_id, {
      corridor_id: pf.corridor_id,
      display_name: pf.display_name,
      category: pf.category,
      confirmations: 5,
      quorum_threshold: 5,
      quorum_status: "EDGE_BLOCK",
      is_practice: true,
    });
  }

  const out: RouteHazardWarning[] = [];

  for (const h of merged.values()) {
    const coords = corridorCoordsMap.get(h.corridor_id) ?? null;
    const cState = corridorStates?.[h.corridor_id];
    const isOnActive = onPathSet.has(h.corridor_id) || Boolean(cState?.on_active_route);

    let tier: HazardTier | null = null;
    let distM = Infinity;
    let detail = "";

    if (isOnActive) {
      tier = "on_path";
      distM = 0;
      detail = "On your route";
    } else if (
      cState?.on_naive_route === true ||
      (h.is_practice && cState?.status === "quorum_blocked")
    ) {
      tier = "avoided_detour";
      distM =
        coords && activeRouteCoords.length >= 2
          ? minPolylineDistanceMeters(coords, activeRouteCoords)
          : 0;
      detail = h.is_practice
        ? "Avoided — route detoured around this (Practice Preview)"
        : "Avoided — route detoured around this";
    } else if (coords && activeRouteCoords.length >= 2) {
      distM = minPolylineDistanceMeters(coords, activeRouteCoords);
      if (distM <= thresholdM) {
        tier = "near_path";
        detail = `~${Math.max(10, Math.round(distM / 10) * 10)} m from your route`;
      }
    }

    if (!tier) continue;
    out.push({
      corridor_id: h.corridor_id,
      display_name: h.display_name,
      category: h.category,
      tier,
      distance_m: Number.isFinite(distM) ? Math.round(distM) : 0,
      confirmations: h.confirmations,
      quorum_threshold: h.quorum_threshold,
      quorum_status: h.quorum_status,
      is_practice: h.is_practice,
      coords,
      detail,
    });
  }

  // Also surface flooded crossings on emergency fallback routes if not already listed
  for (const [cid, step] of floodedOnPath.entries()) {
    if (out.some((w) => w.corridor_id === cid)) continue;
    out.push({
      corridor_id: cid,
      display_name: step.display_name,
      category: "waterlogging",
      tier: "on_path",
      distance_m: 0,
      confirmations: 0,
      quorum_threshold: 5,
      quorum_status: "CLEAR",
      is_practice: false,
      coords: step.segment_coords ?? corridorCoordsMap.get(cid) ?? null,
      detail: "Flooded crossing on emergency detour",
    });
  }

  out.sort((a, b) => {
    const tr = TIER_RANK[a.tier] - TIER_RANK[b.tier];
    if (tr !== 0) return tr;
    if (b.confirmations !== a.confirmations) return b.confirmations - a.confirmations;
    if (a.distance_m !== b.distance_m) return a.distance_m - b.distance_m;
    return a.corridor_id.localeCompare(b.corridor_id);
  });

  return out.slice(0, maxWarnings);
}
