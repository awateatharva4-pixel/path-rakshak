/**
 * Speech text cleanup and ranked browser voice selection for RouteAssistant TTS.
 * Pure client-side helpers — zero dependencies, zero PII persistence.
 */

const MAX_SPOKEN_CHARS = 240;

/**
 * Clean UI reply text into natural spoken text before sending to TTS or speechSynthesis.
 * - "44.8%" -> "45 percent"
 * - "→" / "->" -> " to "
 * - Drops ward suffix tags like "(7w)" / "(11w)" and bare IDs like "W20", "W11", "H1_"
 */
export function cleanSpokenText(raw: string): string {
  if (!raw) return "";
  let s = raw
    // Convert percentages (round decimals cleanly for spoken cadence)
    .replace(/(\d+(?:\.\d+)?)\s*%/g, (_, numStr: string) => {
      const n = Number.parseFloat(numStr);
      if (!Number.isFinite(n)) return `${numStr} percent`;
      return `${Math.round(n)} percent`;
    })
    // Convert directional arrows to natural preposition
    .replace(/\s*(?:→|->|=>)\s*/g, " to ")
    // Drop ward count tags like (7w), (11w)
    .replace(/\(\s*\d+\s*w\s*\)/gi, "")
    // Drop bare internal IDs like W20, W1, H1_Victoria -> Victoria
    .replace(/\bH\d+_/g, "")
    .replace(/\b[WSMP]\d+\b[:\-]?\s*/g, "")
    // Replace visual bullets/separators with short pauses
    .replace(/\s*[·|•]\s*/g, ". ")
    // Strip markdown decoration
    .replace(/[*_`~#]+/g, "")
    // Replace underscores with spaces
    .replace(/_/g, " ")
    // Clean orphaned punctuation & collapse whitespace
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .trim();

  if (s.length > MAX_SPOKEN_CHARS) {
    const slice = s.slice(0, MAX_SPOKEN_CHARS);
    const lastSpace = slice.lastIndexOf(" ");
    s = (lastSpace > 120 ? slice.slice(0, lastSpace) : slice).replace(/[,;:\s]+$/, "").trim();
  }
  return s;
}

function voiceScore(v: SpeechSynthesisVoice): number {
  const name = (v.name || "").toLowerCase();
  const lang = (v.lang || "").toLowerCase();
  const isEnIn = lang === "en-in" || lang.startsWith("en-in");
  const isEn = lang === "en" || lang.startsWith("en-");
  const isNatural = /\b(natural|neural)\b/.test(name);
  const isGoogle = /\bgoogle\b/.test(name);
  const isEnhanced = /\b(enhanced|premium|siri|microsoft)\b/.test(name);

  if (isEnIn && isNatural) return 100;
  if (isEn && isNatural) return 90;
  if (isEnIn && isGoogle) return 82;
  if (isEn && isGoogle) return 75;
  if (isEnIn && isEnhanced) return 68;
  if (isEn && isEnhanced) return 60;
  if (isEnIn) return 50;
  if (isEn) return 30;
  return 0;
}

/**
 * Pick the least robotic available browser SpeechSynthesisVoice:
 * Natural/Neural -> Google -> Enhanced/Premium -> en-IN -> en-*
 */
export function pickBestBrowserVoice(
  voices: readonly SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = 0;
  for (const v of voices) {
    const score = voiceScore(v);
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}
