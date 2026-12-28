export type HeroHookState = "naive_gps" | "path_rakshak" | "culvert_repaired";

export interface HeroScenarioSnapshot {
  id: HeroHookState;
  tabLabel: string;
  headline: string;
  exactSubline: string;
  accessibleWards: number;
  totalWards: number;
  isolatedWards: number;
  accessPct: number;
  avgTravelMin: number;
  erMin: number;
  litPct: number;
  stepFreePct: number;
  maxLoadRatio: number;
  routeBadge: string;
}

/**
 * Exact verified synthetic_pilot @ 44.8% flood cut numbers from README.md (lines 175-184).
 * Zero network calls required so Landing renders in 0 ms even if Render cold-sleeps.
 */
export const HERO_PILOT_SNAPSHOT: Record<HeroHookState, HeroScenarioSnapshot> = {
  naive_gps: {
    id: "naive_gps",
    tabLabel: "Normal GPS",
    headline: "3 of 6 neighborhoods cut off. Hospital trip: 36 min.",
    exactSubline: "50.0% access · 35.61m ER · 34.84m avg · 84.1% lit · 56.5% step-free · 1.63× load",
    accessibleWards: 3,
    totalWards: 6,
    isolatedWards: 3,
    accessPct: 50.0,
    avgTravelMin: 34.84,
    erMin: 35.61,
    litPct: 84.1,
    stepFreePct: 56.5,
    maxLoadRatio: 1.63,
    routeBadge: "Hits flooded underpass & dark lanes",
  },
  path_rakshak: {
    id: "path_rakshak",
    tabLabel: "Path Rakshak",
    headline: "5 of 6 reach help — bright & step-free. Hospital trip: 25 min.",
    exactSubline: "83.3% access · 24.54m ER · 26.27m avg · 100.0% lit · 100.0% step-free · 0.99× load",
    accessibleWards: 5,
    totalWards: 6,
    isolatedWards: 1,
    accessPct: 83.3,
    avgTravelMin: 26.27,
    erMin: 24.54,
    litPct: 100.0,
    stepFreePct: 100.0,
    maxLoadRatio: 0.99,
    routeBadge: "High-ground bridge + bus · Lit · Step-free",
  },
  culvert_repaired: {
    id: "culvert_repaired",
    tabLabel: "Fix 1 Culvert",
    headline: "6 of 6 reach help (100%). Hospital trip drops to 19 min.",
    exactSubline: "100.0% access · 19.18m ER · 20.82m avg · 100.0% lit · 100.0% step-free · 1.19× load (B4_SouthEast_Culvert)",
    accessibleWards: 6,
    totalWards: 6,
    isolatedWards: 0,
    accessPct: 100.0,
    avgTravelMin: 20.82,
    erMin: 19.18,
    litPct: 100.0,
    stepFreePct: 100.0,
    maxLoadRatio: 1.19,
    routeBadge: "South-East Culvert reopened · 0 cut off",
  },
};

export const HERO_REPAIR_ID = "B4_SouthEast_Culvert";
export const HERO_CUT_PCT = 44.8;
