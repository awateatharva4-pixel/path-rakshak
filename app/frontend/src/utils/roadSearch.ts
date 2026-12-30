import type { CorridorMeta } from "../types/api";

export type RoadModeFilter = "all" | "road" | "bridge" | "bus";

interface NameGroup {
  nameLower: string;
  compact: string;
  tokenIds: number[];
  corridors: CorridorMeta[];
  idLowers: string[];
  hasMode: {
    road: boolean;
    bridge: boolean;
    bus: boolean;
  };
}

export interface RoadSearchIndex {
  groups: NameGroup[];
  uniqueTokens: string[];
  tokenIdf: Float32Array;
  allCorridors: CorridorMeta[];
  counts: {
    all: number;
    road: number;
    bridge: number;
    bus: number;
  };
}

const DP_STRIDE = 128;
const DP_BUF = new Int32Array(3 * DP_STRIDE);

function tokenize(text: string): string[] {
  const out: string[] = [];
  let start = -1;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    const isAlnum =
      (ch >= 48 && ch <= 57) || // 0-9
      (ch >= 97 && ch <= 122) || // a-z
      (ch >= 65 && ch <= 90); // A-Z
    if (isAlnum) {
      if (start === -1) start = i;
    } else if (start !== -1) {
      out.push(text.slice(start, i).toLowerCase());
      start = -1;
    }
  }
  if (start !== -1) {
    out.push(text.slice(start).toLowerCase());
  }
  return out;
}

/**
 * Optimal string alignment (Damerau-Levenshtein) prefix distance:
 * min over all prefixes target[0..j] (0 <= j <= target.length) of DL(query, target[0..j]).
 * Uses one preallocated flat Int32Array scratch buffer (zero per-call heap allocations).
 */
function fuzzyPrefixDist(query: string, target: string, maxDist: number): number {
  const m = query.length;
  const n = target.length;
  if (m === 0) return 0;
  if (n === 0 || m >= DP_STRIDE || n >= DP_STRIDE) return maxDist + 1;
  if (m - n > maxDist) return maxDist + 1;

  const cap = maxDist + 1;
  let rPrev2 = 0;
  let rPrev = DP_STRIDE;
  let rCur = 2 * DP_STRIDE;

  for (let j = 0; j <= n; j += 1) {
    DP_BUF[rPrev + j] = j;
  }

  let best = cap;
  for (let i = 1; i <= m; i += 1) {
    DP_BUF[rCur] = i;
    let rowMin = i;
    const qc = query.charCodeAt(i - 1);
    const qcPrev = i > 1 ? query.charCodeAt(i - 2) : -1;

    for (let j = 1; j <= n; j += 1) {
      const tc = target.charCodeAt(j - 1);
      const cost = qc === tc ? 0 : 1;
      let val = DP_BUF[rPrev + j] + 1; // deletion
      const ins = DP_BUF[rCur + j - 1] + 1; // insertion
      if (ins < val) val = ins;
      const sub = DP_BUF[rPrev + j - 1] + cost; // substitution
      if (sub < val) val = sub;
      if (i > 1 && j > 1 && qc === target.charCodeAt(j - 2) && qcPrev === tc) {
        const tr = DP_BUF[rPrev2 + j - 2] + 1;
        if (tr < val) val = tr;
      }
      DP_BUF[rCur + j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) {
      return cap;
    }

    // Rotate rows in O(1)
    const tmp = rPrev2;
    rPrev2 = rPrev;
    rPrev = rCur;
    rCur = tmp;
  }

  for (let j = 0; j <= n; j += 1) {
    const v = DP_BUF[rPrev + j];
    if (v < best) best = v;
  }
  return best;
}

export function buildRoadSearchIndex(corridors: CorridorMeta[]): RoadSearchIndex {
  const groupMap = new Map<string, NameGroup>();
  const tokenToId = new Map<string, number>();
  const uniqueTokens: string[] = [];
  const tokenDf: number[] = [];

  const counts = { all: corridors.length, road: 0, bridge: 0, bus: 0 };

  for (let i = 0; i < corridors.length; i += 1) {
    const c = corridors[i];
    if (c.ui_mode === "road") counts.road += 1;
    else if (c.ui_mode === "bridge") counts.bridge += 1;
    else if (c.ui_mode === "bus") counts.bus += 1;

    const nameLower = c.display_name.toLowerCase();
    let grp = groupMap.get(nameLower);
    if (!grp) {
      const toks = tokenize(nameLower);
      const compact = toks.join("");
      const seenTok = new Set<number>();
      const tokenIds: number[] = [];
      for (let t = 0; t < toks.length; t += 1) {
        const tok = toks[t];
        let tid = tokenToId.get(tok);
        if (tid === undefined) {
          tid = uniqueTokens.length;
          tokenToId.set(tok, tid);
          uniqueTokens.push(tok);
          tokenDf.push(0);
        }
        if (!seenTok.has(tid)) {
          seenTok.add(tid);
          tokenIds.push(tid);
          tokenDf[tid] += 1;
        }
      }
      grp = {
        nameLower,
        compact,
        tokenIds,
        corridors: [],
        idLowers: [],
        hasMode: { road: false, bridge: false, bus: false },
      };
      groupMap.set(nameLower, grp);
    }
    grp.corridors.push(c);
    grp.idLowers.push(c.corridor_id.toLowerCase());
    if (c.ui_mode === "road") grp.hasMode.road = true;
    else if (c.ui_mode === "bridge") grp.hasMode.bridge = true;
    else if (c.ui_mode === "bus") grp.hasMode.bus = true;
  }

  const groups = Array.from(groupMap.values());
  const gn = groups.length;
  const tokenIdf = new Float32Array(uniqueTokens.length);
  for (let u = 0; u < uniqueTokens.length; u += 1) {
    tokenIdf[u] = Math.log2(1 + gn / (1 + tokenDf[u]));
  }

  return { groups, uniqueTokens, tokenIdf, allCorridors: corridors, counts };
}

function groupMatchesMode(grp: NameGroup, mode: RoadModeFilter): boolean {
  if (mode === "all") return true;
  if (mode === "road") return grp.hasMode.road;
  if (mode === "bridge") return grp.hasMode.bridge;
  return grp.hasMode.bus;
}

export function searchCorridors(
  index: RoadSearchIndex,
  rawQuery: string,
  modeFilter: RoadModeFilter = "all"
): CorridorMeta[] {
  const ql = rawQuery.trim().toLowerCase();
  if (!ql) {
    if (modeFilter === "all") return index.allCorridors;
    return index.allCorridors.filter((c) => c.ui_mode === modeFilter);
  }

  const qTokens = tokenize(ql);
  const qCompact = qTokens.join("");
  const numQt = qTokens.length;
  const U = index.uniqueTokens.length;
  const { groups, uniqueTokens, tokenIdf } = index;

  // Score each unique token ONCE per query token
  const tokScoreByQt: Float32Array[] = [];
  for (let qi = 0; qi < numQt; qi += 1) {
    const qt = qTokens[qi];
    const qLen = qt.length;
    const maxD = qLen >= 6 ? 2 : qLen >= 4 ? 1 : 0;
    const scores = new Float32Array(U);
    for (let u = 0; u < U; u += 1) {
      const t = uniqueTokens[u];
      const idf = tokenIdf[u];
      if (t === qt) {
        scores[u] = 3.0 * idf;
      } else if (t.startsWith(qt)) {
        scores[u] = 2.4 * idf;
      } else if (maxD > 0) {
        const d = fuzzyPrefixDist(qt, t, maxD);
        if (d <= maxD) {
          const tightBonus = Math.abs(t.length - qLen) <= 2 ? 1.6 : 1.0;
          scores[u] = (1.9 - 0.55 * d) * idf * tightBonus;
        }
      }
    }
    tokScoreByQt.push(scores);
  }

  // Compact-joined fuzzy-prefix match across unique tokens (catches "chamraj peth" -> "chamarajapet")
  let compactScores: Float32Array | null = null;
  if (numQt >= 2 && qCompact.length >= 6) {
    compactScores = new Float32Array(U);
    const maxD = qCompact.length >= 10 ? 3 : 2;
    const qcLen = qCompact.length;
    for (let u = 0; u < U; u += 1) {
      const t = uniqueTokens[u];
      if (Math.abs(t.length - qcLen) > maxD + 1) continue;
      const idf = tokenIdf[u];
      if (t === qCompact) {
        compactScores[u] = 16.0 * idf;
      } else if (t.startsWith(qCompact)) {
        compactScores[u] = 14.0 * idf;
      } else {
        const d = fuzzyPrefixDist(qCompact, t, maxD);
        if (d <= maxD) {
          compactScores[u] = (14.5 - 2.6 * d) * idf;
        }
      }
    }
  }

  const scored: Array<{ c: CorridorMeta; score: number }> = [];
  for (let gi = 0; gi < groups.length; gi += 1) {
    const grp = groups[gi];
    if (!groupMatchesMode(grp, modeFilter)) continue;

    let bestScore = 0;
    if (grp.nameLower.startsWith(ql)) {
      bestScore = 1000;
    } else if (grp.nameLower.includes(ql)) {
      bestScore = 800;
    }

    const tids = grp.tokenIds;
    if (compactScores !== null) {
      let cBest = 0;
      for (let k = 0; k < tids.length; k += 1) {
        const s = compactScores[tids[k]];
        if (s > cBest) cBest = s;
      }
      if (cBest > 0) {
        bestScore += cBest;
      } else if (qCompact.length >= 6 && grp.compact.includes(qCompact)) {
        bestScore += 650;
      }
    }

    if (numQt > 0) {
      let sum = 0;
      let matched = 0;
      for (let qi = 0; qi < numQt; qi += 1) {
        const row = tokScoreByQt[qi];
        let qBest = 0;
        for (let k = 0; k < tids.length; k += 1) {
          const s = row[tids[k]];
          if (s > qBest) qBest = s;
        }
        if (qBest > 0) {
          matched += 1;
          sum += qBest;
        }
      }
      if (matched > 0) {
        const allBonus = matched === numQt ? 20 : 0;
        const tokScore = sum + allBonus;
        if (tokScore > bestScore && bestScore < 600) {
          bestScore = tokScore;
        } else if (bestScore >= 600) {
          bestScore += sum * 0.5;
        }
      }
    }

    if (bestScore > 0) {
      const mem = grp.corridors;
      for (let m = 0; m < mem.length; m += 1) {
        const c = mem[m];
        if (modeFilter === "all" || c.ui_mode === modeFilter) {
          scored.push({ c, score: bestScore });
        }
      }
    } else {
      // Corridor ID fallback only for unmatched groups
      const ids = grp.idLowers;
      const mem = grp.corridors;
      for (let m = 0; m < mem.length; m += 1) {
        const c = mem[m];
        if ((modeFilter === "all" || c.ui_mode === modeFilter) && ids[m].includes(ql)) {
          scored.push({ c, score: 600 });
        }
      }
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const nc = a.c.display_name.localeCompare(b.c.display_name);
    if (nc !== 0) return nc;
    return a.c.corridor_id.localeCompare(b.c.corridor_id);
  });

  const out = new Array<CorridorMeta>(scored.length);
  for (let i = 0; i < scored.length; i += 1) {
    out[i] = scored[i].c;
  }
  return out;
}
