import type {
  AssistantAction,
  AssistantFallbackReason,
  AssistantResponse,
  AssistantUiActionKind,
  BaseMapResponse,
  FaultCategory,
  GtfsMode,
  HealthResponse,
  PolicyMode,
  QueryKind,
  SimulateResponse,
  TravelMode,
} from "../types/api";
import { cleanPoiName, cleanWardZoneName, FAULT_LABELS, severityPresetName } from "./plainLabels";

export interface LocalParserContext {
  baseMap: BaseMapResponse | null;
  simulation: SimulateResponse | null;
  health: HealthResponse | null;
  policyMode: PolicyMode;
  gtfsMode: GtfsMode;
  queryKind: QueryKind;
  originWard: string;
  destinationId: string | null;
  severityPct: number;
  travelMode: TravelMode;
  engineerView: boolean;
}

function normalizeLookup(value: string): string {
  return value
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/&/g, "and")
    .replace(/[.,/()'"!?-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_TAIL_RE =
  /\s+(?:by|via|on|in|with|using|mode|at|for|pe|se|madhe|ne)\s+(?:walk(?:ing)?|paidal|foot|scooty|scooter|activa|moped|motorbike|motorcycle|bike|car|gaadi|gadi|drive|driving|cab|auto|night|raat|safe|bright|lit|step\s*free|no\s*stairs|wheelchair|fastest|jaldi|balanced|normal|rain|flood|heavy|major|minor|halka|baarish|barish|paani|pur|mahapur).*$/i;

const LEADING_VERBS_RE =
  /^(?:please\s+|can you\s+|could you\s+|show me\s+|take me\s+|route\s+|navigate\s+|go\s+|find\s+|path\s+|rasta\s+|jaana hai\s+|from\s+)/i;

function stripRouteDecorators(raw: string): string {
  let out = raw.replace(STOP_TAIL_RE, "").trim();
  // Remove trailing Hinglish/English filler phrases
  out = out
    .replace(/\s+(?:jaana\s+hai|jana\s+hai|jaana|jana|chalo|jaao|jau|go|please|now|fast|jaldi|safely|safe|route|trip|way)$/i, "")
    .trim();
  // Remove leading articles/verbs
  out = out.replace(LEADING_VERBS_RE, "").trim();
  out = out.replace(/^(?:the\s+|from\s+)/i, "").trim();
  return out;
}

interface CandidateMatch {
  id: string;
  display: string;
  score: number;
}

function scoreNameMatch(queryNorm: string, candidates: Array<{ id: string; raw: string; cleaned: string }>): CandidateMatch | null {
  if (!queryNorm || queryNorm.length < 2) return null;
  const qTokens = queryNorm.split(" ").filter((t) => t.length >= 2);
  let best: CandidateMatch | null = null;

  for (const c of candidates) {
    const idNorm = normalizeLookup(c.id);
    const cleanNorm = normalizeLookup(c.cleaned);
    const rawNorm = normalizeLookup(c.raw);

    let score = 0;
    if (queryNorm === idNorm || queryNorm === cleanNorm || queryNorm === rawNorm) {
      score = 100;
    } else if (
      cleanNorm.startsWith(queryNorm + " ") ||
      cleanNorm === `${queryNorm} zone` ||
      cleanNorm === `${queryNorm} hospital`
    ) {
      score = 92;
    } else if (cleanNorm.includes(queryNorm) && queryNorm.length >= 3) {
      score = 80;
    } else if (queryNorm.includes(cleanNorm) && cleanNorm.length >= 4) {
      score = 74;
    } else if (qTokens.length > 0) {
      const cTokens = cleanNorm.split(" ").filter((t) => t.length >= 2 && t !== "zone" && t !== "ward" && t !== "hospital");
      const hits = qTokens.filter((qt) =>
        cTokens.some((ct) => ct === qt || (qt.length >= 4 && ct.startsWith(qt)))
      );
      if (hits.length > 0) {
        score = Math.round((hits.length / Math.max(qTokens.length, 1)) * 68);
        if (hits.length === cTokens.length && cTokens.length > 0) score += 8;
      }
    }

    if (score >= 52 && (!best || score > best.score)) {
      best = { id: c.id, display: c.cleaned, score };
    }
  }
  return best;
}

function resolveWard(raw: string, baseMap: BaseMapResponse | null): CandidateMatch | null {
  if (!baseMap) return null;
  const norm = normalizeLookup(raw);
  const candidates = baseMap.wards.map((w) => ({
    id: w.ward_id,
    raw: w.ward_name,
    cleaned: cleanWardZoneName(w.ward_name, true),
  }));
  return scoreNameMatch(norm, candidates);
}

function resolvePoi(raw: string, baseMap: BaseMapResponse | null): CandidateMatch | null {
  if (!baseMap) return null;
  const norm = normalizeLookup(raw);
  const candidates = baseMap.pois.map((p) => ({
    id: p.poi_id,
    raw: p.poi_name,
    cleaned: cleanPoiName(p.poi_name),
  }));
  return scoreNameMatch(norm, candidates);
}

function sampleWardNames(baseMap: BaseMapResponse | null): string {
  if (!baseMap || baseMap.wards.length === 0) return "the loaded city wards";
  const pick = [
    baseMap.wards[0],
    baseMap.wards[Math.min(6, baseMap.wards.length - 1)],
    baseMap.wards[baseMap.wards.length - 1],
  ];
  const unique = Array.from(new Set(pick.map((w) => cleanWardZoneName(w.ward_name, true))));
  return unique.join(", ");
}

function sampleHospitalNames(baseMap: BaseMapResponse | null): string {
  if (!baseMap) return "a loaded hospital";
  const hospitals = baseMap.pois.filter((p) => p.poi_type === "hospital").slice(0, 3);
  if (hospitals.length === 0) return "a loaded hospital";
  return hospitals.map((h) => cleanPoiName(h.poi_name)).join(", ");
}

function hasAnyKeyword(norm: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(norm));
}

function parseSeverity(norm: string): { value: number; label: string } | null {
  if (
    hasAnyKeyword(norm, [
      /\bmajor\s+flood\b/,
      /\bsevere\s+flood\b/,
      /\bmahapur\b/,
      /\bpur\b/,
      /\bbadh\b/,
      /\bbahut\s+baarish\b/,
      /\bbahut\s+barish\b/,
      /\bband\b/,
      /\b44\.8\b/,
      /\b45\s*%?\b/,
    ])
  ) {
    return { value: 44.8, label: "Major Flood (45%)" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bbridge\s+out\b/,
      /\bbridge\s+broken\b/,
      /\bpul\s+tuta\b/,
      /\bbaarish\b/,
      /\bbarish\b/,
      /\bpaani\b/,
      /\bwaterlog(?:ged|ging)?\b/,
      /\bflood(?:ed|ing)?\b/,
      /\b27\.6\b/,
      /\b28\s*%?\b/,
    ])
  ) {
    return { value: 27.6, label: "Bridge Out (28%)" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bhalka\b/,
      /\blight\s+rain\b/,
      /\bheavy\s+rain\b/,
      /\bdrizzle\b/,
      /\bthoda\s+paani\b/,
      /\brain\b/,
      /\b10\.3\b/,
      /\b10\s*%?\b/,
    ])
  ) {
    return { value: 10.3, label: "Heavy Rain (10%)" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bno\s+rain\b/,
      /\bdry\b/,
      /\bsaaf\b/,
      /\bclear\s+(?:weather|roads|day)\b/,
      /\bnormal\s+(?:weather|day|conditions|roads)\b/,
      /\b0\s*%/,
    ])
  ) {
    return { value: 0, label: "Normal (0%)" };
  }
  return null;
}

function parsePolicyMode(norm: string): { value: PolicyMode; label: string } | null {
  if (
    hasAnyKeyword(norm, [
      /\bsafe\s+at\s+night\b/,
      /\bsafe_lit\b/,
      /\braat\b/,
      /\bnight\b/,
      /\bsurakshit\b/,
      /\bbright\b/,
      /\blit\b/,
      /\bandhera\b/,
      /\bwomen\s+safety\b/,
    ])
  ) {
    return { value: "safe_lit", label: "Safe at Night" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bno\s+stairs\b/,
      /\bstep\s*free\b/,
      /\bstep_free\b/,
      /\bwheelchair\b/,
      /\bsidhi\s+nahi\b/,
      /\bstroller\b/,
      /\belderly\b/,
      /\bramp\b/,
      /\bstairs\b/,
    ])
  ) {
    return { value: "step_free", label: "No Stairs" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bfastest\b/,
      /\bquickest\b/,
      /\bjaldi\b/,
      /\bfastest_msa\b/,
      /\bfast\s+route\b/,
    ])
  ) {
    return { value: "fastest_msa", label: "Fastest" };
  }
  if (hasAnyKeyword(norm, [/\bbalanced\b/, /\bcombined\b/, /\bdefault\s+mode\b/])) {
    return { value: "combined", label: "Balanced" };
  }
  return null;
}

function parseGtfsMode(norm: string): { value: GtfsMode; label: string } | null {
  if (
    hasAnyKeyword(norm, [
      /\broads?\s+only\b/,
      /\bno\s+bus\b/,
      /\bno\s+metro\b/,
      /\bsirf\s+road\b/,
      /\broad_only\b/,
    ])
  ) {
    return { value: "road_only", label: "Roads Only" };
  }
  if (hasAnyKeyword(norm, [/\bbasic\s+bus\b/, /\bosm\s+bus\b/, /\bosm_bus_fallback\b/])) {
    return { value: "osm_bus_fallback", label: "Basic Bus Map" };
  }
  if (
    hasAnyKeyword(norm, [
      /\ball\s+buses\b/,
      /\bfull\s+gtfs\b/,
      /\bfull_gtfs\b/,
      /\bwith\s+(?:bus|metro|transit)\b/,
    ])
  ) {
    return { value: "full_gtfs", label: "All Buses & Metro" };
  }
  return null;
}

function parseTravelMode(norm: string): { value: TravelMode; label: string } | null {
  if (hasAnyKeyword(norm, [/\bscooty\b/, /\bscooter\b/, /\bactiva\b/, /\bmoped\b/])) {
    return { value: "scooty", label: "Scooty" };
  }
  if (hasAnyKeyword(norm, [/\bmotorbike\b/, /\bmotorcycle\b/, /\bbike\b/])) {
    return { value: "bike", label: "Motorbike" };
  }
  if (
    hasAnyKeyword(norm, [
      /\bpaidal\b/,
      /\bwalking\b/,
      /\bwalk\b/,
      /\bon\s+foot\b/,
    ])
  ) {
    return { value: "walk", label: "Walk" };
  }
  if (hasAnyKeyword(norm, [/\bcar\b/, /\bgaadi\b/, /\bgadi\b/, /\bdriving\b/, /\bdrive\b/, /\bcab\b/])) {
    return { value: "car", label: "Car" };
  }
  return null;
}

const VEHICLE_TAIL_RE =
  /\b(?:scooty|scooter|activa|moped|motorbike|motorcycle|bike|car|gaadi|gadi|bus|metro|auto|walk(?:ing)?|paidal)$/i;

function parseFromTo(raw: string): { fromRaw: string | null; toRaw: string } | null {
  const cleaned = raw.replace(/[?!.]+$/g, "").trim();
  // Match "<from> to <to>", "<from> se <to>", "<from> pasun <to>"
  const m =
    /^(?:please\s+|route\s+|take\s+me\s+|show\s+me\s+|go\s+|navigate\s+|find\s+|path\s+)?(?:from\s+)?(.+?)\s+(to|se|pasun)\s+(.+)$/i.exec(
      cleaned
    );
  if (!m) return null;
  const prep = m[2].toLowerCase();
  const fromPart = stripRouteDecorators(m[1]);
  const toPart = stripRouteDecorators(m[3]);
  if (!toPart) return null;
  const skipTo = /^(?:night|safe|bright|lit|stairs|step|fastest|balanced|normal|rain|flood|reset|clear|dev|settings|reports|safety|repairs|proof|benchmarks)$/i;
  if (skipTo.test(toPart.split(/\s+/)[0] ?? "")) return null;
  // Hinglish "<vehicle> se <dest>": e.g. "scooty se Victoria jaana hai" -> destination-only using current origin
  if (prep === "se" && VEHICLE_TAIL_RE.test(fromPart)) {
    return { fromRaw: null, toRaw: toPart };
  }
  if (!fromPart) return null;
  // Avoid false positives like "compare to normal gps" or "switch to safe at night"
  const skipFrom = /^(?:switch|change|set|go|compare|back|turn|reset|open|show|move)$/i;
  if (skipFrom.test(fromPart)) return null;
  return { fromRaw: fromPart, toRaw: toPart };
}

function buildFaqReply(norm: string, ctx: LocalParserContext): string | null {
  const kpis = ctx.simulation?.kpis;
  const scen = ctx.simulation?.scenario;
  const bm = ctx.baseMap;
  const health = ctx.health;

  if (
    hasAnyKeyword(norm, [
      /\bisolated\b/,
      /\bcut\s+off\b/,
      /\breach\b/,
      /\baccess\b/,
      /\bpercent\b/,
      /\bkitne\b/,
      /\bhow\s+many\s+wards\b/,
    ])
  ) {
    if (!kpis || !scen) {
      return "The live simulation is still loading — once ready, ask again for exact reachability and isolated zone counts.";
    }
    const totalWards = bm?.wards.length ?? 0;
    const sevLabel = severityPresetName(scen.severity_pct);
    return (
      `At ${sevLabel} (${scen.severity_pct.toFixed(1)}% cut), ${kpis.essential_access_pct.toFixed(1)}% of essential access is preserved` +
      (totalWards > 0
        ? ` across ${totalWards} loaded zones, with ${kpis.isolated_wards} isolated.`
        : `, with ${kpis.isolated_wards} isolated zones.`) +
      (kpis.naive_access_pct != null
        ? ` Normal GPS keeps ${kpis.naive_access_pct.toFixed(1)}%.`
        : "")
    );
  }

  if (
    hasAnyKeyword(norm, [
      /\bhow\s+long\b/,
      /\beta\b/,
      /\bhospital\s+time\b/,
      /\ber\s+time\b/,
      /\bcompare\b/,
      /\bnaive\b/,
      /\bbetter\b/,
    ])
  ) {
    if (!kpis) {
      return "Live trip times aren't loaded yet — wait a moment for the map simulation to finish.";
    }
    const erPart = `Effective hospital time is ${kpis.effective_er_min.toFixed(1)} min`;
    const naivePart =
      kpis.naive_er_min != null ? ` vs ${kpis.naive_er_min.toFixed(1)} min on normal GPS` : "";
    const accessPart = ` (${kpis.essential_access_pct.toFixed(1)}% access).`;
    return erPart + naivePart + accessPart;
  }

  if (
    hasAnyKeyword(norm, [
      /\bfaults?\b/,
      /\bhazards?\b/,
      /\breported\b/,
      /\bblocked\s+roads?\b/,
      /\bcrowd\b/,
    ])
  ) {
    if (!bm) return "City map metadata is still loading — check the Reports tab in a moment.";
    const active = bm.active_faults.length;
    const blocked = bm.fault_summary.blocked_count;
    const caution = bm.fault_summary.caution_count;
    return `There are ${active} tracked community report${active === 1 ? "" : "s"} (${blocked} blocked by 5+ neighbor quorum, ${caution} caution). Zero personal data is stored.`;
  }

  if (
    hasAnyKeyword(norm, [
      /\bprivacy\b/,
      /\bpii\b/,
      /\bstore\b/,
      /\bdata\s+saved\b/,
      /\btrack\s+me\b/,
    ])
  ) {
    return "Path Rakshak stores 0 bytes of personal data (no sign-in, no chat history saved to disk, no IP logging). Optional Gemini calls use store: false.";
  }

  if (
    hasAnyKeyword(norm, [
      /\bnodes?\b/,
      /\bedges?\b/,
      /\bmemory\b/,
      /\brss\b/,
      /\bcity\s+stats\b/,
      /\bhow\s+many\s+hospitals\b/,
      /\bhow\s+many\s+pois\b/,
      /\bspeed\b/,
      /\blatency\b/,
    ])
  ) {
    if (!bm && !health) return "Live backend stats are not loaded yet.";
    const wards = bm?.wards.length ?? 0;
    const hospitals = bm ? bm.pois.filter((p) => p.poi_type === "hospital").length : 0;
    const schools = bm ? bm.pois.filter((p) => p.poi_type === "school").length : 0;
    const markets = bm ? bm.pois.filter((p) => p.poi_type === "market").length : 0;
    const parts: string[] = [];
    if (bm) {
      parts.push(
        `${bm.display_name} has ${bm.nodes_count.toLocaleString()} intersections, ${bm.edges_count.toLocaleString()} edges, ${wards} zones, and ${bm.pois.length} POIs (${hospitals} hospitals, ${schools} schools, ${markets} markets).`
      );
    }
    if (health) {
      parts.push(`Backend RAM: ${health.rss_mb.toFixed(1)} MB.`);
    }
    if (ctx.simulation) {
      parts.push(`Last solve: ${ctx.simulation.solve_latency_ms.toFixed(1)} ms (${ctx.simulation.source}).`);
    }
    return parts.join(" ");
  }

  return null;
}

function parseFaultCategory(norm: string): FaultCategory | null {
  if (hasAnyKeyword(norm, [/\bwaterlog/, /\bflood/, /\bpaani\b/, /\bpani\b/, /\bbadh\b/, /\bsubmerged\b/, /\bdrowned\b/])) {
    return "waterlogging";
  }
  if (hasAnyKeyword(norm, [/\bbroken\s+bridge\b/, /\bbridge\s+(?:out|broken|collapsed|down)\b/, /\bpul\s+tuta\b/, /\bculvert\b/])) {
    return "broken_bridge";
  }
  if (hasAnyKeyword(norm, [/\bdark\b/, /\bno\s+(?:street)?lights?\b/, /\bandhera\b/, /\blight\s+(?:off|gone|broken)\b/])) {
    return "dark_street";
  }
  if (hasAnyKeyword(norm, [/\bstairs?\b/, /\blift\b/, /\belevator\b/, /\bsidhi\b/, /\bramp\s+blocked\b/])) {
    return "blocked_stairs";
  }
  if (hasAnyKeyword(norm, [/\bblocked\b/, /\btree\b/, /\blandslide\b/, /\baccident\b/, /\bclosed\b/, /\blane\s+cut\b/, /\bbarricade\b/, /\bpothole\b/, /\bband\b/])) {
    return "lane_cut";
  }
  return null;
}

function resolveCorridor(raw: string, baseMap: BaseMapResponse | null): CandidateMatch | null {
  if (!baseMap || !baseMap.corridors.length) return null;
  const cleaned = normalizeLookup(raw)
    .replace(/\b(?:please|report|mark|flag|log|add|a|an|the|as|is|has|pe|par|on|at|in|road|near|waterlogged|waterlogging|flooded|flooding|flood|blocked|closed|dark|unlit|broken|bridge|stairs|lane|cut|paani|pani|bhar|gaya|hai|karo|kar|do|tree|fallen|accident)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const candidates = baseMap.corridors.map((c) => ({
    id: c.corridor_id,
    raw: c.display_name,
    cleaned: c.display_name,
  }));
  // Try full cleaned query first, then raw stripped of "report"
  const rawStripped = normalizeLookup(raw)
    .replace(/^(?:please\s+)?(?:report|mark|flag|log)\s+/i, "")
    .replace(/\s+(?:as\s+)?(?:flooded|waterlogged|blocked|closed|dark|broken|paani.*|report.*|karo.*)$/i, "")
    .trim();
  return (
    (rawStripped.length >= 3 ? scoreNameMatch(rawStripped, candidates) : null) ??
    (cleaned.length >= 3 ? scoreNameMatch(cleaned, candidates) : null)
  );
}

export function runLocalAssistantParser(
  message: string,
  ctx: LocalParserContext,
  fallbackReason: AssistantFallbackReason | null = null
): AssistantResponse {
  const raw = message.trim();
  const norm = normalizeLookup(raw);
  const actions: AssistantAction[] = [];
  const replyParts: string[] = [];

  if (!norm) {
    return {
      source: "local_fallback",
      reply: `Try asking for a condition (like "Major flood + Safe at night"), a route (like "${sampleWardNames(ctx.baseMap).split(",")[0] ?? "Sarakki"} to Victoria by scooty"), or "Nearest hospital emergency".`,
      actions: [],
      fallback_reason: fallbackReason,
      pii_stored_bytes: 0,
    };
  }

  // 1. Reset scenario
  if (
    hasAnyKeyword(norm, [
      /\breset\b/,
      /\bsab\s+clear\b/,
      /\bclear\s+all\b/,
      /\bstart\s+over\b/,
      /\bdefault\s+state\b/,
    ])
  ) {
    return {
      source: "local_fallback",
      reply: "Resetting scenario back to Normal (0%), Balanced mode, Whole City overview, and Walk.",
      actions: [{ tool: "reset_scenario" }],
      fallback_reason: fallbackReason,
      pii_stored_bytes: 0,
    };
  }

  // 1b. Draft road hazard report (never auto-submits — shows in-chat confirmation card)
  const wantsReport = hasAnyKeyword(norm, [
    /\breport\b/,
    /\bmark\b.*\b(?:flooded|waterlogged|blocked|closed|dark|broken)\b/,
    /\bflag\b/,
    /\bpaani\s+bhar\b/,
    /\bpani\s+bhar\b/,
    /\bshika?yat\b/,
    /\bcomplaint\b/,
  ]);
  if (wantsReport && !hasAnyKeyword(norm, [/\bopen\s+reports\b/, /\bshow\s+reports\b/, /\bcommunity\s+reports\b/, /\bhazards?\s+page\b/])) {
    const faultCat = parseFaultCategory(norm) ?? "waterlogging";
    const corrMatch = resolveCorridor(raw, ctx.baseMap);
    if (corrMatch) {
      return {
        source: "local_fallback",
        reply: `Ready to report ${corrMatch.display} as ${FAULT_LABELS[faultCat].label} — please confirm below.`,
        actions: [
          {
            tool: "prepare_road_report",
            corridor_id: corrMatch.id,
            corridor_label: corrMatch.display,
            fault_category: faultCat,
            report_note: raw.slice(0, 80),
          },
        ],
        fallback_reason: fallbackReason,
        pii_stored_bytes: 0,
      };
    }
  }

  // 2. Conditions (severity, policy_mode, gtfs_mode, compare_naive_gps)
  const sev = parseSeverity(norm);
  const mode = parsePolicyMode(norm);
  const gtfs = parseGtfsMode(norm);
  const compareNaive = hasAnyKeyword(norm, [
    /\bcompare\s+gps\b/,
    /\bnaive\s+gps\b/,
    /\bnormal\s+gps\b/,
    /\bshow\s+gps\b/,
  ]);

  const condAction: AssistantAction = { tool: "set_conditions" };
  const condSummary: string[] = [];
  if (sev) {
    condAction.severity_pct = sev.value;
    condSummary.push(sev.label);
  }
  if (mode) {
    condAction.policy_mode = mode.value;
    condSummary.push(mode.label);
  }
  if (gtfs) {
    condAction.gtfs_mode = gtfs.value;
    condSummary.push(gtfs.label);
  }
  if (compareNaive) {
    condAction.show_naive_overlay = true;
    condSummary.push("Compare GPS ON");
  }
  if (condSummary.length > 0) {
    actions.push(condAction);
    replyParts.push(`Updated map to ${condSummary.join(", ")}.`);
  }

  // 3. Route & vehicle
  const vehicle = parseTravelMode(norm);
  const fromTo = parseFromTo(raw);
  const wantsNearestEr = hasAnyKeyword(norm, [
    /\bnearest\s+hospital\b/,
    /\bnearest\s+er\b/,
    /\bsos\b/,
    /\bdavakhana\b/,
    /\bemergency\s+hospital\b/,
    /\bemergency\b/,
    /\bambulance\b/,
    /\bhospital\s+near\b/,
  ]);
  const wantsWholeCity = hasAnyKeyword(norm, [
    /\bwhole\s+city\b/,
    /\ball\s+wards\b/,
    /\bcity\s+sweep\b/,
    /\bpoora\s+shahar\b/,
    /\bcity\s+overview\b/,
  ]);

  let unmatchedRouteNotice: string | null = null;

  if (fromTo) {
    const destMatch =
      resolvePoi(fromTo.toRaw, ctx.baseMap) ?? resolveWard(fromTo.toRaw, ctx.baseMap);
    const currentOriginWard =
      ctx.baseMap?.wards.find((w) => w.ward_id === ctx.originWard) ?? null;
    const originMatch =
      fromTo.fromRaw !== null
        ? resolveWard(fromTo.fromRaw, ctx.baseMap)
        : currentOriginWard
          ? {
              id: currentOriginWard.ward_id,
              display: cleanWardZoneName(currentOriginWard.ward_name, true),
              score: 100,
            }
          : null;

    if (!ctx.baseMap) {
      unmatchedRouteNotice =
        "The city map zones aren't loaded yet, so I couldn't match those places. Wait a second and try again.";
    } else if (!originMatch || !destMatch) {
      const missing: string[] = [];
      if (!originMatch && fromTo.fromRaw) missing.push(`"${fromTo.fromRaw}"`);
      if (!destMatch) missing.push(`"${fromTo.toRaw}"`);
      if (missing.length > 0) {
        unmatchedRouteNotice = `I couldn't find ${missing.join(" or ")} in ${ctx.baseMap.display_name}'s loaded map. Try zones like ${sampleWardNames(ctx.baseMap)} and destinations like ${sampleHospitalNames(ctx.baseMap)}.`;
      }
    } else {
      const routeAction: AssistantAction = {
        tool: "set_route",
        query_kind: "custom_od",
        origin_ward_id: originMatch.id,
        destination_id: destMatch.id,
      };
      if (vehicle) routeAction.travel_mode = vehicle.value;
      actions.push(routeAction);
      replyParts.push(
        fromTo.fromRaw !== null
          ? `Routing from ${originMatch.display} to ${destMatch.display}${vehicle ? ` by ${vehicle.label}` : ""}.`
          : `Routing to ${destMatch.display}${vehicle ? ` by ${vehicle.label}` : ""}.`
      );
    }
  } else if (wantsNearestEr) {
    const routeAction: AssistantAction = {
      tool: "set_route",
      query_kind: "nearest_er",
    };
    if (vehicle) routeAction.travel_mode = vehicle.value;
    actions.push(routeAction);
    replyParts.push(`Switching to nearest reachable hospital${vehicle ? ` by ${vehicle.label}` : ""}.`);
  } else if (wantsWholeCity) {
    const routeAction: AssistantAction = {
      tool: "set_route",
      query_kind: "city_sweep",
    };
    if (vehicle) routeAction.travel_mode = vehicle.value;
    actions.push(routeAction);
    replyParts.push("Showing Whole City overview.");
  } else if (vehicle) {
    actions.push({
      tool: "set_route",
      travel_mode: vehicle.value,
    });
    replyParts.push(`Travel mode set to ${vehicle.label}.`);
  }

  // 4. UI navigation / drawer actions
  const uiChecks: Array<{ patterns: RegExp[]; action: AssistantUiActionKind; msg: string }> = [
    {
      patterns: [/\bshow\s+steps\b/, /\broute\s+steps\b/, /\brasta\s+dikhao\b/, /\bdirections\b/, /\bturn\s+by\s+turn\b/],
      action: "open_steps",
      msg: "Opened route steps.",
    },
    {
      patterns: [/\btrack\s+trip\b/, /\btrack\s+it\b/, /\bstart\s+tracking\b/, /\bplay\s+route\b/, /\bsimulate\s+trip\b/],
      action: "open_tracker",
      msg: "Opened the live trip tracker.",
    },
    {
      patterns: [/\breports\b/, /\bcommunity\s+reports\b/, /\bhazards?\s+page\b/],
      action: "open_reports",
      msg: "Navigating to Community Reports.",
    },
    {
      patterns: [/\bsafety\s+page\b/, /\bnight\s+safety\b/, /\bpatrol\b/, /\bpolice\b/, /\bopen\s+safety\b/],
      action: "open_safety",
      msg: "Navigating to Night Safety.",
    },
    {
      patterns: [/\brepairs?\b/, /\bplanner\b/, /\broi\b/, /\bfix\s+first\b/],
      action: "open_planner",
      msg: "Navigating to Repairs & Hospitals.",
    },
    {
      patterns: [/\bproof\b/, /\bbenchmarks?\b/, /\bspeed\s+page\b/],
      action: "open_benchmarks",
      msg: "Navigating to Proof & Speed.",
    },
    {
      patterns: [/\bsettings\b/, /\bopen\s+settings\b/, /\boffline\s+settings\b/],
      action: "open_settings",
      msg: "Navigating to Settings.",
    },
    {
      patterns: [/\bdev\s+mode\b/, /\bengineer\s+view\b/],
      action: "toggle_dev_mode",
      msg: ctx.engineerView ? "Switched to everyday view." : "Switched to Dev Mode.",
    },
  ];

  // Skip page-nav regex if user already matched a pure FAQ question about "speed" or "reports"
  const isQuestion = /\?|\b(?:how|what|why|where|when|kitne|kitna|tell\s+me)\b/i.test(raw);
  for (const check of uiChecks) {
    if (actions.length >= 4) break;
    if (isQuestion && (check.action === "open_reports" || check.action === "open_benchmarks" || check.action === "open_safety")) {
      continue;
    }
    if (hasAnyKeyword(norm, check.patterns)) {
      actions.push({
        tool: "open_ui_action",
        action: check.action,
      });
      replyParts.push(check.msg);
    }
  }

  // 5. Grounded FAQ fallback
  if (unmatchedRouteNotice) {
    replyParts.push(unmatchedRouteNotice);
  }

  if (actions.length === 0 && replyParts.length === 0) {
    const faq = buildFaqReply(norm, ctx);
    if (faq) {
      return {
        source: "local_fallback",
        reply: faq,
        actions: [],
        fallback_reason: fallbackReason,
        pii_stored_bytes: 0,
      };
    }
    return {
      source: "local_fallback",
      reply: `I work offline with map commands and live stats. Try "Major flood + Safe at night", "Sarakki to Victoria by scooty", "Nearest hospital emergency", or ask "How many wards are isolated?".`,
      actions: [],
      fallback_reason: fallbackReason,
      pii_stored_bytes: 0,
    };
  }

  // Append a grounded FAQ snippet if the user also asked a question alongside an action
  if (isQuestion && !unmatchedRouteNotice) {
    const faq = buildFaqReply(norm, ctx);
    if (faq) replyParts.push(faq);
  }

  return {
    source: "local_fallback",
    reply: replyParts.join(" "),
    actions: actions.slice(0, 4),
    fallback_reason: fallbackReason,
    pii_stored_bytes: 0,
  };
}
