import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ApiHttpError, apiClient } from "../../api/client";
import { useApp } from "../../state/AppContext";
import type {
  AssistantAction,
  AssistantSource,
  AssistantUiContext,
  FaultCategory,
  GtfsMode,
  PolicyMode,
  QueryKind,
  TravelMode,
} from "../../types/api";
import { runLocalAssistantParser } from "../../utils/assistantParser";
import { detectPiiNote } from "../../utils/piiGuard";
import { cleanSpokenText, pickBestBrowserVoice } from "../../utils/speechText";
import {
  cleanPoiName,
  cleanWardZoneName,
  FAULT_LABELS,
  GTFS_LABELS,
  POLICY_LABELS,
  severityPresetName,
} from "../../utils/plainLabels";

// --- Local Web Speech API TS interfaces (zero external dependencies) ---

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface PendingReportDraft {
  corridorId: string;
  corridorLabel: string;
  category: FaultCategory;
  note: string | null;
  status: "pending" | "submitting" | "submitted_live" | "submitted_practice" | "cancelled" | "error";
  statusMessage?: string;
}

interface ChatTurn {
  id: number;
  prompt: string;
  reply: string;
  source: AssistantSource;
  executedChips: string[];
  pendingReport?: PendingReportDraft;
}

const STARTER_CHIPS: readonly string[] = [
  "Major flood + Safe at night",
  "Sarakki to Victoria by scooty",
  "Nearest hospital emergency",
];

const VALID_POLICY_MODES = new Set<PolicyMode>([
  "combined",
  "safe_lit",
  "step_free",
  "fastest_msa",
]);
const VALID_GTFS_MODES = new Set<GtfsMode>([
  "full_gtfs",
  "osm_bus_fallback",
  "road_only",
]);
const VALID_QUERY_KINDS = new Set<QueryKind>([
  "city_sweep",
  "custom_od",
  "nearest_er",
]);
const VALID_TRAVEL_MODES = new Set<TravelMode>(["walk", "bike", "scooty", "car"]);

const ACTION_ORDER: Record<AssistantAction["tool"], number> = {
  reset_scenario: 0,
  set_conditions: 1,
  set_route: 2,
  open_ui_action: 3,
  prepare_road_report: 4,
};

const VALID_FAULT_CATEGORIES = new Set<FaultCategory>([
  "broken_bridge",
  "waterlogging",
  "dark_street",
  "blocked_stairs",
  "lane_cut",
]);

const MAX_TURNS = 4;
const MAX_TTS_CACHE = 8;

export interface RouteAssistantProps {
  triggerPortalTarget: HTMLElement | null;
  variant: "desktop" | "mobile";
}

export const RouteAssistant: React.FC<RouteAssistantProps> = ({
  triggerPortalTarget,
  variant,
}) => {
  const {
    cityId,
    policyMode,
    setPolicyMode,
    gtfsMode,
    setGtfsMode,
    queryKind,
    setQueryKind,
    originWard,
    setOriginWard,
    destinationId,
    setDestinationId,
    severityPct,
    setSeverityImmediate,
    setShowNaiveOverlay,
    setPolicePing,
    setPreviewRepairId,
    engineerView,
    setEngineerView,
    travelMode,
    setTravelMode,
    setTrackerOpen,
    setStepsDrawerOpen,
    baseMap,
    simulation,
    health,
    apiBaseUrl,
    forceMock,
    ephemeralNonce,
    addPracticeFault,
    refreshMetadata,
    requestFocusCorridor,
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();

  const [open, setOpen] = useState<boolean>(false);
  const [input, setInput] = useState<string>("");
  const [interimText, setInterimText] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [listening, setListening] = useState<boolean>(false);
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(false); // OFF by default
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const ttsSeqRef = useRef<number>(0);
  const bestVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const turnSeqRef = useRef<number>(1);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef<boolean>(true);

  const speechSupported = getSpeechRecognitionCtor() !== null;
  const synthesisSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const ttsSupported = typeof window !== "undefined" && (synthesisSupported || typeof Audio !== "undefined");

  // Keep ranked browser fallback voice fresh across async voiceschanged events
  useEffect(() => {
    if (!synthesisSupported) return;
    const refreshVoices = () => {
      try {
        bestVoiceRef.current = pickBestBrowserVoice(window.speechSynthesis.getVoices());
      } catch {
        bestVoiceRef.current = null;
      }
    };
    refreshVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === "function") {
      synth.addEventListener("voiceschanged", refreshVoices);
      return () => synth.removeEventListener("voiceschanged", refreshVoices);
    }
    return undefined;
  }, [synthesisSupported]);

  const stopSpeechOutput = useCallback(() => {
    ttsSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = "";
      } catch {
        // Ignore audio teardown errors
      }
      audioRef.current = null;
    }
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore synthesis errors
    }
  }, []);

  const stopRecognition = useCallback((abort = true) => {
    const rec = recognitionRef.current;
    if (rec) {
      if (abort) {
        recognitionRef.current = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          rec.abort();
        } catch {
          // Ignore already-stopped recognition errors
        }
        setListening(false);
        setInterimText("");
      } else {
        try {
          rec.stop();
        } catch {
          recognitionRef.current = null;
          rec.onresult = null;
          rec.onerror = null;
          rec.onend = null;
          setListening(false);
          setInterimText("");
        }
      }
    } else {
      setListening(false);
      setInterimText("");
    }
  }, []);

  const speakWithBrowserFallback = useCallback(
    (cleaned: string) => {
      if (!synthesisSupported || !cleaned) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleaned);
        const voice = bestVoiceRef.current ?? pickBestBrowserVoice(window.speechSynthesis.getVoices());
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang || "en-IN";
        } else {
          utter.lang = "en-IN";
        }
        utter.rate = 0.96;
        utter.pitch = 1.0;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore synthesis errors
      }
    },
    [synthesisSupported]
  );

  const cacheTtsBlobUrl = useCallback((key: string, url: string) => {
    const cache = ttsCacheRef.current;
    if (cache.has(key)) {
      const prev = cache.get(key)!;
      if (prev !== url) URL.revokeObjectURL(prev);
      cache.delete(key);
    }
    cache.set(key, url);
    while (cache.size > MAX_TTS_CACHE) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestUrl = cache.get(oldestKey);
      cache.delete(oldestKey);
      if (oldestUrl) URL.revokeObjectURL(oldestUrl);
    }
  }, []);

  const playAudioUrl = useCallback(
    async (url: string, seq: number): Promise<boolean> => {
      if (seq !== ttsSeqRef.current) return true;
      try {
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          if (audioRef.current === audio) audioRef.current = null;
        };
        await audio.play();
        return true;
      } catch {
        if (audioRef.current) {
          audioRef.current = null;
        }
        return false;
      }
    },
    []
  );

  const speakReply = useCallback(
    (rawText: string) => {
      if (!ttsEnabled || !ttsSupported) return;
      const cleaned = cleanSpokenText(rawText);
      if (!cleaned) return;

      stopSpeechOutput();
      const mySeq = ttsSeqRef.current;

      // Fast path: LRU RAM blob cache hit (last 8 replies)
      const cachedUrl = ttsCacheRef.current.get(cleaned);
      if (cachedUrl) {
        // Refresh LRU recency
        ttsCacheRef.current.delete(cleaned);
        ttsCacheRef.current.set(cleaned, cachedUrl);
        void playAudioUrl(cachedUrl, mySeq).then((ok) => {
          if (!ok && mySeq === ttsSeqRef.current) {
            speakWithBrowserFallback(cleaned);
          }
        });
        return;
      }

      // Async backend Gemini TTS (never blocks text render or map updates)
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      void apiClient
        .synthesizeSpeech(cleaned, cityId, apiBaseUrl, forceMock, controller.signal)
        .then(async (blob) => {
          if (mySeq !== ttsSeqRef.current) return;
          if (!blob) {
            speakWithBrowserFallback(cleaned);
            return;
          }
          const url = URL.createObjectURL(blob);
          cacheTtsBlobUrl(cleaned, url);
          const ok = await playAudioUrl(url, mySeq);
          if (!ok && mySeq === ttsSeqRef.current) {
            speakWithBrowserFallback(cleaned);
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (mySeq === ttsSeqRef.current) {
            speakWithBrowserFallback(cleaned);
          }
        })
        .finally(() => {
          if (ttsAbortRef.current === controller) {
            ttsAbortRef.current = null;
          }
        });
    },
    [
      apiBaseUrl,
      cacheTtsBlobUrl,
      cityId,
      forceMock,
      playAudioUrl,
      speakWithBrowserFallback,
      stopSpeechOutput,
      ttsEnabled,
      ttsSupported,
    ]
  );

  const closePanel = useCallback(
    (restoreFocus = true) => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
        setBusy(false);
      }
      stopRecognition(true);
      stopSpeechOutput();
      setOpen(false);
      if (restoreFocus) {
        window.requestAnimationFrame(() => triggerRef.current?.focus());
      }
    },
    [stopRecognition, stopSpeechOutput]
  );

  // Focus input on open
  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  // Escape (capture phase so topmost assistant wins over MapCanvas listeners) & outside pointerdown
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closePanel(true);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      closePanel(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [closePanel, open]);

  // Scroll latest turn into view
  useEffect(() => {
    if (open && turns.length > 0) {
      feedEndRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [open, turns]);

  // Cleanup on unmount (revoke all cached TTS blob URLs)
  useEffect(() => {
    mountedRef.current = true;
    const cache = ttsCacheRef.current;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      stopRecognition(true);
      stopSpeechOutput();
      for (const url of cache.values()) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }
      cache.clear();
    };
  }, [stopRecognition, stopSpeechOutput]);

  const executeActions = useCallback(
    (rawActions: AssistantAction[]): { chips: string[]; pendingReport?: PendingReportDraft } => {
      const ordered = [...rawActions]
        .slice(0, 4)
        .sort((a, b) => (ACTION_ORDER[a.tool] ?? 9) - (ACTION_ORDER[b.tool] ?? 9));

      const chips: string[] = [];
      let pendingReport: PendingReportDraft | undefined;
      let shouldGoConsole = false;
      let shouldNavigateAway = false;
      let wantsSteps = false;
      let wantsTracker = false;

      for (const act of ordered) {
        if (act.tool === "reset_scenario") {
          setSeverityImmediate(0);
          setPolicyMode("combined");
          setGtfsMode("full_gtfs");
          setQueryKind("city_sweep");
          setDestinationId(null);
          setPreviewRepairId(null);
          setTravelMode("walk");
          setStepsDrawerOpen(false);
          setTrackerOpen(false);
          setShowNaiveOverlay(true);
          setPolicePing(false);
          chips.push("Reset scenario");
          shouldGoConsole = true;
          continue;
        }

        if (act.tool === "set_conditions") {
          const condParts: string[] = [];
          if (typeof act.severity_pct === "number" && Number.isFinite(act.severity_pct)) {
            const clamped = Math.max(0, Math.min(45, act.severity_pct));
            setSeverityImmediate(clamped);
            condParts.push(`${severityPresetName(clamped)} (${Math.round(clamped)}%)`);
          }
          if (
            typeof act.policy_mode === "string" &&
            VALID_POLICY_MODES.has(act.policy_mode)
          ) {
            setPolicyMode(act.policy_mode);
            condParts.push(POLICY_LABELS[act.policy_mode].label);
          }
          if (
            typeof act.gtfs_mode === "string" &&
            VALID_GTFS_MODES.has(act.gtfs_mode)
          ) {
            setGtfsMode(act.gtfs_mode);
            condParts.push(GTFS_LABELS[act.gtfs_mode].label);
          }
          if (typeof act.show_naive_overlay === "boolean") {
            setShowNaiveOverlay(act.show_naive_overlay);
            condParts.push(act.show_naive_overlay ? "Compare GPS ON" : "Compare GPS OFF");
          }
          if (condParts.length > 0) {
            chips.push(condParts.join(" · "));
            shouldGoConsole = true;
          }
          continue;
        }

        if (act.tool === "set_route") {
          const validTravel =
            typeof act.travel_mode === "string" &&
            VALID_TRAVEL_MODES.has(act.travel_mode)
              ? act.travel_mode
              : null;
          if (validTravel) setTravelMode(validTravel);

          const validKind =
            typeof act.query_kind === "string" &&
            VALID_QUERY_KINDS.has(act.query_kind)
              ? act.query_kind
              : null;

          const wardArg =
            typeof act.origin_ward_id === "string" &&
            (!baseMap || baseMap.wards.some((w) => w.ward_id === act.origin_ward_id))
              ? act.origin_ward_id
              : null;

          const destArg =
            typeof act.destination_id === "string" &&
            (!baseMap ||
              baseMap.pois.some((p) => p.poi_id === act.destination_id) ||
              baseMap.wards.some((w) => w.ward_id === act.destination_id))
              ? act.destination_id
              : null;

          if (validKind === "custom_od") {
            if (wardArg) setOriginWard(wardArg);
            if (destArg) {
              setDestinationId(destArg);
              setQueryKind("custom_od");
            }
          } else if (validKind === "nearest_er") {
            if (wardArg) setOriginWard(wardArg);
            setDestinationId(null);
            setQueryKind("nearest_er");
          } else if (validKind === "city_sweep") {
            setDestinationId(null);
            setQueryKind("city_sweep");
          } else {
            if (wardArg) setOriginWard(wardArg);
            if (destArg) {
              setDestinationId(destArg);
              setQueryKind("custom_od");
            }
          }

          if (validTravel || validKind || wardArg || destArg) {
            const vehicleSuffix = validTravel ? ` (${validTravel})` : "";
            if ((validKind === "custom_od" || !validKind) && (wardArg || destArg)) {
              const effWard = wardArg ?? originWard;
              const wObj = baseMap?.wards.find((w) => w.ward_id === effWard);
              const pObj = destArg ? baseMap?.pois.find((p) => p.poi_id === destArg) : undefined;
              const destWardObj = destArg
                ? baseMap?.wards.find((w) => w.ward_id === destArg)
                : undefined;
              const wName = wObj ? cleanWardZoneName(wObj.ward_name, true) : effWard;
              const dName = pObj
                ? cleanPoiName(pObj.poi_name)
                : destWardObj
                  ? cleanWardZoneName(destWardObj.ward_name, true)
                  : destArg;
              if (dName) {
                chips.push(`${wName} → ${dName}${vehicleSuffix}`);
              } else {
                chips.push(`Start: ${wName}${vehicleSuffix}`);
              }
            } else if (validKind === "nearest_er") {
              chips.push(`Nearest Hospital${vehicleSuffix}`);
            } else if (validKind === "city_sweep") {
              chips.push(`Whole City${vehicleSuffix}`);
            } else if (validTravel) {
              chips.push(`Mode: ${validTravel}`);
            }
            shouldGoConsole = true;
          }
          continue;
        }

        if (act.tool === "open_ui_action") {
          switch (act.action) {
            case "open_steps":
              wantsSteps = true;
              shouldGoConsole = true;
              chips.push("Open steps");
              break;
            case "open_tracker":
              wantsTracker = true;
              shouldGoConsole = true;
              chips.push("Open tracker");
              break;
            case "open_reports":
              shouldNavigateAway = true;
              navigate("/reports");
              chips.push("Reports");
              break;
            case "open_safety":
              shouldNavigateAway = true;
              navigate("/safety");
              chips.push("Night Safety");
              break;
            case "open_planner":
              shouldNavigateAway = true;
              navigate("/planner");
              chips.push("Repairs");
              break;
            case "open_benchmarks":
              shouldNavigateAway = true;
              navigate("/benchmarks");
              chips.push("Proof & Speed");
              break;
            case "open_settings":
              shouldNavigateAway = true;
              navigate("/settings");
              chips.push("Settings");
              break;
            case "toggle_dev_mode":
              setEngineerView(!engineerView);
              chips.push(engineerView ? "Dev Mode OFF" : "Dev Mode ON");
              break;
            default:
              break;
          }
          continue;
        }

        if (
          act.tool === "prepare_road_report" &&
          typeof act.corridor_id === "string" &&
          act.corridor_id.trim() &&
          typeof act.fault_category === "string" &&
          VALID_FAULT_CATEGORIES.has(act.fault_category)
        ) {
          const matched = baseMap?.corridors.find((c) => c.corridor_id === act.corridor_id);
          if (baseMap && !matched) continue;
          const label = matched?.display_name ?? act.corridor_label ?? act.corridor_id;
          pendingReport = {
            corridorId: act.corridor_id,
            corridorLabel: label,
            category: act.fault_category,
            note: act.report_note ? act.report_note.slice(0, 80) : null,
            status: "pending",
          };
          chips.push(`Draft: ${label}`);
        }
      }

      if (shouldGoConsole && !shouldNavigateAway && location.pathname !== "/console") {
        // Navigate with NO query string so RecoveryConsolePage never overwrites actions
        navigate("/console", { replace: true });
      }
      if (wantsSteps) setStepsDrawerOpen(true);
      if (wantsTracker) setTrackerOpen(true);

      return { chips, pendingReport };
    },
    [
      baseMap,
      engineerView,
      location.pathname,
      navigate,
      setDestinationId,
      setEngineerView,
      setGtfsMode,
      setOriginWard,
      setPolicePing,
      setPolicyMode,
      setPreviewRepairId,
      setQueryKind,
      setSeverityImmediate,
      setShowNaiveOverlay,
      setStepsDrawerOpen,
      setTrackerOpen,
      setTravelMode,
    ]
  );

  const submitMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim().slice(0, 240);
      if (!trimmed || busy) return;

      stopRecognition(true);
      setErrorMsg(null);
      setVoiceNote(null);

      // Client-side PII pre-flight guard before ANY network or parser call
      const pii = detectPiiNote(trimmed);
      if (pii.hasPii) {
        setErrorMsg(
          pii.reason ?? "Please remove personal contact details — zero PII is allowed."
        );
        return;
      }

      setBusy(true);
      setInput("");

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const totalWards = baseMap?.wards.length ?? null;
      const isolatedWards = simulation?.kpis.isolated_wards ?? null;
      const reachableWards =
        totalWards !== null && isolatedWards !== null
          ? Math.max(0, totalWards - isolatedWards)
          : null;

      const uiContext: AssistantUiContext = {
        query_kind: queryKind,
        origin_ward: originWard,
        destination_id: destinationId,
        policy_mode: policyMode,
        gtfs_mode: gtfsMode,
        severity_pct: Math.max(0, Math.min(50, severityPct)),
        travel_mode: travelMode,
        reachable_wards: reachableWards,
        total_wards: totalWards,
        er_avg_min: simulation?.kpis.effective_er_min ?? null,
        corridors_cut: simulation?.scenario.corridors_cut ?? null,
      };

      const localCtx = {
        baseMap,
        simulation,
        health,
        policyMode,
        gtfsMode,
        queryKind,
        originWard,
        destinationId,
        severityPct,
        travelMode,
        engineerView,
      };

      try {
        const res = await apiClient.askAssistant(
          { city_id: cityId, message: trimmed, context: uiContext },
          apiBaseUrl,
          forceMock,
          controller.signal
        );

        if (controller.signal.aborted || !mountedRef.current || abortRef.current !== controller) {
          return;
        }

        let finalSource: AssistantSource = res.source;
        let finalReply = res.reply;
        let finalActions = res.actions;

        if (res.source === "local_fallback" || !res.reply.trim()) {
          const local = runLocalAssistantParser(
            trimmed,
            localCtx,
            res.fallback_reason ?? "upstream_error"
          );
          finalSource = "local_fallback";
          finalReply = local.reply;
          finalActions = local.actions;
        }

        const { chips: executedChips, pendingReport } = executeActions(finalActions);
        const turn: ChatTurn = {
          id: turnSeqRef.current++,
          prompt: trimmed,
          reply: finalReply,
          source: finalSource,
          executedChips,
          pendingReport,
        };
        setTurns((prev) => [...prev, turn].slice(-MAX_TURNS));
        speakReply(finalReply);
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          controller.signal.aborted ||
          !mountedRef.current ||
          abortRef.current !== controller
        ) {
          return;
        }
        if (err instanceof ApiHttpError && err.status === 400) {
          setInput(trimmed);
          setErrorMsg(
            err.detail || "Please remove personal contact details — zero PII is stored."
          );
          return;
        }
        const local = runLocalAssistantParser(trimmed, localCtx, "upstream_error");
        const { chips: executedChips, pendingReport } = executeActions(local.actions);
        const turn: ChatTurn = {
          id: turnSeqRef.current++,
          prompt: trimmed,
          reply: local.reply,
          source: "local_fallback",
          executedChips,
          pendingReport,
        };
        setTurns((prev) => [...prev, turn].slice(-MAX_TURNS));
        speakReply(local.reply);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          if (mountedRef.current) setBusy(false);
        }
      }
    },
    [
      apiBaseUrl,
      baseMap,
      busy,
      cityId,
      destinationId,
      engineerView,
      executeActions,
      forceMock,
      gtfsMode,
      health,
      originWard,
      policyMode,
      queryKind,
      severityPct,
      simulation,
      speakReply,
      stopRecognition,
      travelMode,
    ]
  );

  const updateTurnReport = useCallback(
    (turnId: number, patch: Partial<PendingReportDraft>) => {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId && t.pendingReport
            ? { ...t, pendingReport: { ...t.pendingReport, ...patch } }
            : t
        )
      );
    },
    []
  );

  const handleConfirmReport = useCallback(
    async (turnId: number, draft: PendingReportDraft) => {
      updateTurnReport(turnId, { status: "submitting", statusMessage: undefined });
      try {
        const res = await apiClient.reportFault(
          {
            city_id: cityId,
            corridor_id: draft.corridorId,
            category: draft.category,
            ephemeral_nonce: ephemeralNonce,
            note: draft.note ?? undefined,
          },
          apiBaseUrl,
          forceMock
        );
        await refreshMetadata();
        requestFocusCorridor(draft.corridorId);
        updateTurnReport(turnId, {
          status: "submitted_live",
          statusMessage: res.isMock
            ? "Saved in offline practice mode."
            : `Reported (${res.data.unique_ephemeral_sessions}/${res.data.quorum_threshold} confirmations).`,
        });
      } catch (err) {
        const msg =
          err instanceof ApiHttpError && err.detail
            ? err.detail
            : "Couldn't submit right now. Try Practice Preview instead.";
        updateTurnReport(turnId, { status: "error", statusMessage: msg });
      }
    },
    [apiBaseUrl, cityId, ephemeralNonce, forceMock, refreshMetadata, requestFocusCorridor, updateTurnReport]
  );

  const handlePracticeReport = useCallback(
    (turnId: number, draft: PendingReportDraft) => {
      const added = addPracticeFault({
        corridor_id: draft.corridorId,
        display_name: draft.corridorLabel,
        category: draft.category,
        created_at: Date.now(),
      });
      if (!added.ok) {
        updateTurnReport(turnId, {
          status: "error",
          statusMessage: added.reason ?? "Practice Preview limit reached (5 roads max).",
        });
        return;
      }
      requestFocusCorridor(draft.corridorId);
      if (location.pathname !== "/console") {
        navigate("/console", { replace: true });
      }
      updateTurnReport(turnId, {
        status: "submitted_practice",
        statusMessage: "Preview active (5/5 blocked for this tab only).",
      });
    },
    [addPracticeFault, location.pathname, navigate, requestFocusCorridor, updateTurnReport]
  );

  const handleCancelReport = useCallback(
    (turnId: number) => {
      updateTurnReport(turnId, { status: "cancelled", statusMessage: "Cancelled — nothing submitted." });
    },
    [updateTurnReport]
  );

  const submitMessageRef = useRef(submitMessage);
  useEffect(() => {
    submitMessageRef.current = submitMessage;
  }, [submitMessage]);

  const toggleMic = useCallback(() => {
    setVoiceNote(null);
    setErrorMsg(null);

    if (listening) {
      stopRecognition(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote("Voice input isn't supported in this browser — type your request below.");
      return;
    }

    stopSpeechOutput();
    try {
      const rec = new Ctor();
      rec.lang = "en-IN";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      let finalTranscript = "";
      let latestInterim = "";
      rec.onresult = (ev) => {
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item[0]?.transcript ?? "";
          if (item.isFinal) finalTranscript += text;
          else interim += text;
        }
        latestInterim = interim.trim() || latestInterim;
        setInterimText(interim);
        if (finalTranscript.trim()) {
          latestInterim = "";
          setInput(finalTranscript.trim().slice(0, 240));
          setInterimText("");
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setVoiceNote("Microphone permission denied — you can still type below.");
        } else if (ev.error === "no-speech") {
          setVoiceNote("Didn't hear anything — tap the mic and try again.");
        } else if (ev.error === "network") {
          const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
          setVoiceNote(
            isOffline
              ? "Voice input needs internet — type your command below (local mode works offline)."
              : "Browser speech service couldn't connect (works best in Google Chrome). Type your command below."
          );
        } else if (ev.error !== "aborted") {
          setVoiceNote("Voice input stopped — you can type your request below.");
        }
        stopRecognition(true);
      };
      rec.onend = () => {
        const captured = (finalTranscript.trim() || latestInterim.trim()).slice(0, 240);
        recognitionRef.current = null;
        setListening(false);
        setInterimText("");
        if (captured) {
          void submitMessageRef.current(captured);
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      stopRecognition(true);
      setVoiceNote("Couldn't start microphone — type your request below.");
    }
  }, [listening, stopRecognition, stopSpeechOutput]);

  const toggleTts = useCallback(() => {
    setTtsEnabled((prev) => {
      if (prev) stopSpeechOutput();
      return !prev;
    });
  }, [stopSpeechOutput]);

  const triggerNode = (
    <button
      ref={triggerRef}
      type="button"
      className={variant === "mobile" ? "assistant-trigger-mobile" : "nav-item assistant-trigger-desktop"}
      onClick={() => {
        if (open) {
          closePanel(true);
        } else {
          if (typeof window !== "undefined" && window.innerWidth <= 1024) {
            setStepsDrawerOpen(false);
          }
          setOpen(true);
        }
      }}
      aria-expanded={open}
      aria-controls="route-assistant-panel"
      aria-label="Ask AI Route Assistant"
      title="Ask AI Route Assistant"
      data-tour="ai-trigger"
    >
      {variant === "mobile" ? (
        <Sparkles size={18} aria-hidden="true" />
      ) : (
        <>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sparkles size={15} color="var(--accent-sage)" aria-hidden="true" />
            <span>Ask AI</span>
          </span>
          <span className="assistant-trigger-hint">Beta</span>
        </>
      )}
    </button>
  );

  return (
    <>
      {triggerPortalTarget ? createPortal(triggerNode, triggerPortalTarget) : null}

      {open && (
        <div
          id="route-assistant-panel"
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-label="Path Rakshak Route Assistant"
          data-tour="ai-panel"
          data-turns={turns.length}
          className="assistant-panel frosted-panel"
        >
          <div className="assistant-header">
            <div className="assistant-header-title">
              <Sparkles size={15} color="var(--accent-sage)" aria-hidden="true" />
              <span>Route Assistant</span>
            </div>
            <div className="assistant-header-actions">
              {ttsSupported && (
                <button
                  type="button"
                  className={`assistant-icon-btn ${ttsEnabled ? "is-active" : ""}`}
                  onClick={toggleTts}
                  aria-pressed={ttsEnabled}
                  aria-label={ttsEnabled ? "Turn voice reply off" : "Turn voice reply on"}
                  title={ttsEnabled ? "Voice reply ON" : "Voice reply OFF"}
                  data-tour="ai-tts-toggle"
                >
                  {ttsEnabled ? (
                    <Volume2 size={15} aria-hidden="true" />
                  ) : (
                    <VolumeX size={15} aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                className="assistant-icon-btn"
                onClick={() => closePanel(true)}
                aria-label="Close Route Assistant"
                title="Close (Esc)"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="assistant-body">
            {turns.length === 0 && (
              <div className="assistant-empty">
                <p className="assistant-empty-copy">
                  Ask to switch conditions, route to a hospital, or check live zone stats.
                </p>
                <div className="assistant-chips" data-tour="ai-chips" role="group" aria-label="Quick prompts">
                  {STARTER_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="assistant-chip"
                      disabled={busy}
                      onClick={() => void submitMessage(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.length > 0 && (
              <div className="assistant-turns" aria-live="polite">
                {turns.map((turn) => (
                  <div key={turn.id} className="assistant-turn">
                    <div className="assistant-user-msg">{turn.prompt}</div>
                    <div className="assistant-bot-msg">
                      <span
                        className={
                          turn.source === "gemini"
                            ? "assistant-source-badge is-gemini"
                            : "assistant-source-badge is-local"
                        }
                      >
                        {turn.source === "gemini"
                          ? "GEMINI AI · 0 PII STORED"
                          : "INSTANT LOCAL · OFFLINE SAFE"}
                      </span>
                      <p className="assistant-reply-text">{turn.reply}</p>
                      {turn.executedChips.length > 0 && (
                        <div className="assistant-executed-chips">
                          {turn.executedChips.map((chip, idx) => (
                            <span key={`${turn.id}-${idx}`} className="assistant-exec-chip">
                              <Check size={11} aria-hidden="true" />
                              {chip}
                            </span>
                          ))}
                        </div>
                      )}
                      {turn.pendingReport && (
                        <div
                          className="assistant-report-card"
                          role="group"
                          aria-label={`Confirm hazard report for ${turn.pendingReport.corridorLabel}`}
                        >
                          <div className="assistant-report-head">
                            <AlertTriangle size={13} aria-hidden="true" />
                            <span>{turn.pendingReport.corridorLabel}</span>
                          </div>
                          <div className="assistant-report-meta">
                            <span>{FAULT_LABELS[turn.pendingReport.category].label}</span>
                            {turn.pendingReport.note ? ` · ${turn.pendingReport.note}` : ""}
                          </div>
                          {turn.pendingReport.status === "pending" ||
                          turn.pendingReport.status === "error" ||
                          turn.pendingReport.status === "submitting" ? (
                            <>
                              {turn.pendingReport.statusMessage && (
                                <p className="assistant-report-status is-error" role="alert">
                                  {turn.pendingReport.statusMessage}
                                </p>
                              )}
                              <div className="assistant-report-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary assistant-report-btn"
                                  disabled={turn.pendingReport.status === "submitting"}
                                  onClick={() =>
                                    turn.pendingReport &&
                                    void handleConfirmReport(turn.id, turn.pendingReport)
                                  }
                                >
                                  {turn.pendingReport.status === "submitting"
                                    ? "Sending…"
                                    : "Confirm Report"}
                                </button>
                                <button
                                  type="button"
                                  className="btn assistant-report-btn"
                                  disabled={turn.pendingReport.status === "submitting"}
                                  onClick={() =>
                                    turn.pendingReport &&
                                    handlePracticeReport(turn.id, turn.pendingReport)
                                  }
                                >
                                  Practice Preview
                                </button>
                                <button
                                  type="button"
                                  className="btn assistant-report-btn"
                                  disabled={turn.pendingReport.status === "submitting"}
                                  onClick={() => handleCancelReport(turn.id)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </>
                          ) : (
                            <p
                              className={`assistant-report-status ${
                                turn.pendingReport.status === "cancelled" ? "is-muted" : "is-done"
                              }`}
                              role="status"
                            >
                              {turn.pendingReport.statusMessage}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={feedEndRef} />
              </div>
            )}

            {voiceNote && (
              <div className="assistant-voice-note" role="status">
                {voiceNote}
              </div>
            )}
            {listening && (
              <div className="assistant-listening" role="status">
                <span className="assistant-mic-dot" aria-hidden="true" />
                <span>{interimText ? `“${interimText}”` : "Listening (en-IN)…"}</span>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="error-alert assistant-alert" role="alert">
              {errorMsg}
            </div>
          )}

          <form
            className="assistant-form"
            data-tour="ai-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void submitMessage(input);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="pr-input assistant-input"
              value={input}
              maxLength={240}
              onChange={(e) => {
                setInput(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="e.g. Major flood + Safe at night"
              aria-label="Ask the route assistant"
              disabled={busy}
            />
            <button
              type="button"
              className={`assistant-icon-btn assistant-mic-btn ${listening ? "is-listening" : ""}`}
              onClick={toggleMic}
              aria-pressed={listening}
              aria-label={listening ? "Stop voice input" : "Start voice input (en-IN)"}
              title={
                speechSupported
                  ? listening
                    ? "Stop listening"
                    : "Speak (English / Hinglish / Marathi)"
                  : "Voice input not supported in this browser"
              }
            >
              {listening ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            </button>
            <button
              type="submit"
              className="btn btn-primary assistant-send-btn"
              disabled={busy || !input.trim()}
              aria-label="Send message"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </form>

          <p className="assistant-disclosure">
            Optional AI uses Gemini (no PII stored, never retains chats). Instant local mode works offline.
          </p>
        </div>
      )}
    </>
  );
};
