/**
 * Linear-time client-side PII guard synced with backend quorum_guard.py.
 * Rejects emails (plain or obfuscated) and phone numbers (digit or spelled-out).
 */

const TLD_SET = new Set(["com", "org", "net", "in", "edu", "gov", "io", "co", "ai", "tech"]);
const KNOWN_MAIL_DOMAINS = new Set([
  "gmail",
  "yahoo",
  "outlook",
  "hotmail",
  "proton",
  "protonmail",
  "icloud",
  "rediffmail",
  "live",
  "msn",
  "ymail",
  "gmx",
  "aol",
  "zoho",
]);

const EMAIL_RE = /[\w+-]+(?:\s*\.\s*[\w+-]+)*\s*@\s*[\w-]+(?:\s*\.\s*[\w-]+)+/i;
const AT_SPLIT_RE = /(\[at\]|\(at\)|\{at\}|\bat\b)/gi;
const DOT_SPLIT_RE = /(\[dot\]|\(dot\)|\{dot\}|\s+dot\s+|\.)/i;
const WS_RE = /\s+/g;
const ENDS_IDENT_RE = /[\w+-]$/;
const LEAD_LABEL_RE = /^[\w-]+/;
const DOMAIN_LABEL_RE = /^[\w-]+$/;
const DOTTED_LOCAL_END_RE =
  /[\w+-]+(?:\s*(?:\[dot\]|\(dot\)|\{dot\}|\.)\s*|\s+dot\s+)[\w+-]+$/i;
const PHONE_CANDIDATE_RE = /\+?[\d(][\d\s()./_,:+\-\u2010-\u2015\u2212]{7,}\d/g;
const DIGIT_WORD = "(?:zero|one|two|three|four|five|six|seven|eight|nine|oh)";
const SPELLED_PHONE_RE = new RegExp(
  `\\b${DIGIT_WORD}(?:[\\s,./_\\-\\u2010-\\u2015\\u2212]+${DIGIT_WORD}){6,}\\b`,
  "i"
);
const FORMAT_CHARS_RE = /\p{Cf}/gu;

function containsObfuscatedEmail(text: string): boolean {
  AT_SPLIT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = AT_SPLIT_RE.exec(text)) !== null) {
    const token = match[1];
    const isBracketedAt = token[0] === "[" || token[0] === "(" || token[0] === "{";
    const left = text.slice(0, match.index).trimEnd();
    if (!left || !ENDS_IDENT_RE.test(left)) continue;

    const right = text.slice(match.index + token.length).trimStart();
    const dm = DOT_SPLIT_RE.exec(right);
    if (!dm) continue;

    const rawLabel = right.slice(0, dm.index).trim();
    if (!rawLabel) continue;
    const dotIsObf = dm[1] !== ".";
    const afterDot = right.slice(dm.index + dm[1].length).trimStart();
    const nm = LEAD_LABEL_RE.exec(afterDot);
    if (!nm) continue;

    const nextTok = nm[0].toLowerCase();
    const collapsedLabel = rawLabel.replace(WS_RE, "").toLowerCase();
    const validSingleLabel = DOMAIN_LABEL_RE.test(rawLabel);

    if (isBracketedAt) {
      if (validSingleLabel || KNOWN_MAIL_DOMAINS.has(collapsedLabel)) return true;
      continue;
    }
    if (KNOWN_MAIL_DOMAINS.has(collapsedLabel) && TLD_SET.has(nextTok)) return true;
    if (dotIsObf && validSingleLabel && TLD_SET.has(nextTok)) return true;
    if (validSingleLabel && DOTTED_LOCAL_END_RE.test(left)) {
      if (TLD_SET.has(nextTok)) return true;
      let tail = afterDot.slice(nm[0].length).trimStart();
      for (let i = 0; i < 3; i += 1) {
        const tm = DOT_SPLIT_RE.exec(tail);
        if (!tm || tm.index !== 0) break;
        tail = tail.slice(tm[1].length).trimStart();
        const lm = LEAD_LABEL_RE.exec(tail);
        if (!lm) break;
        if (TLD_SET.has(lm[0].toLowerCase())) return true;
        tail = tail.slice(lm[0].length).trimStart();
      }
    }
  }
  return false;
}

export function detectPiiNote(text: string): { hasPii: boolean; reason: string | null } {
  if (!text) return { hasPii: false, reason: null };
  const normalized = text.normalize("NFKC").replace(FORMAT_CHARS_RE, "");
  if (!normalized.trim()) return { hasPii: false, reason: null };

  if ((normalized.includes("@") && EMAIL_RE.test(normalized)) || containsObfuscatedEmail(normalized)) {
    return {
      hasPii: true,
      reason: "Please remove email addresses — we never save personal contact info.",
    };
  }

  PHONE_CANDIDATE_RE.lastIndex = 0;
  let pm: RegExpExecArray | null;
  while ((pm = PHONE_CANDIDATE_RE.exec(normalized)) !== null) {
    let digits = 0;
    for (let i = 0; i < pm[0].length; i += 1) {
      const code = pm[0].charCodeAt(i);
      if (code >= 48 && code <= 57) digits += 1;
    }
    if (digits >= 10) {
      return {
        hasPii: true,
        reason: "Please remove phone numbers — we never save personal contact info.",
      };
    }
  }

  if (SPELLED_PHONE_RE.test(normalized)) {
    return {
      hasPii: true,
      reason: "Please remove phone numbers — we never save personal contact info.",
    };
  }

  return { hasPii: false, reason: null };
}
