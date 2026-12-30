import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import path from "node:path";

const compiledPath = process.argv[2];
if (!compiledPath) {
  console.error("Usage: node scripts/verify_road_search.mjs <compiled-roadSearch.js>");
  process.exit(1);
}

const { buildRoadSearchIndex, searchCorridors } = await import(
  pathToFileURL(path.resolve(compiledPath)).href
);

// Export all 14,376 corridors directly from SQLite using the repo's Python stdlib
const pyBin = path.resolve(".venv/python.exe");
const rawJson = execFileSync(
  pyBin,
  [
    "-c",
    "import json, sqlite3; c=sqlite3.connect('app/data/bengaluru/city_graph.sqlite'); " +
      "rows=c.execute('SELECT corridor_idx, corridor_id, display_name, ui_mode, lit, step_free FROM corridors ORDER BY corridor_idx').fetchall(); " +
      "print(json.dumps([{'corridor_idx':r[0],'corridor_id':r[1],'display_name':r[2],'ui_mode':r[3],'lit':bool(r[4]),'step_free':bool(r[5])} for r in rows]))",
  ],
  { maxBuffer: 64 * 1024 * 1024 }
).toString("utf-8");

const corridors = JSON.parse(rawJson);
if (corridors.length !== 14376) {
  throw new Error(`Expected 14376 Bengaluru corridors, got ${corridors.length}`);
}

const tIdx0 = performance.now();
const index = buildRoadSearchIndex(corridors);
const idxMs = performance.now() - tIdx0;
console.log(
  `Index built in ${idxMs.toFixed(2)} ms (${index.groups.length} unique names, ${index.uniqueTokens.length} unique tokens)`
);

const cases = [
  { q: "chamraj peth", expectTopIncludes: "chamarajapet", minHits: 2 },
  { q: "majestic circle", expectTopIncludes: "majestic", minHits: 2 },
  { q: "rajkmar", expectTopIncludes: "rajkumar", minHits: 1 },
  { q: "kanakpura", expectTopIncludes: "kanakapura", minHits: 1 },
  { q: "zzzzzz", expectTopIncludes: null, minHits: 0, expectExactHits: 0 },
];

for (const tc of cases) {
  // Warmup once
  searchCorridors(index, tc.q, "all");
  const times = [];
  let res = [];
  for (let i = 0; i < 7; i += 1) {
    const t0 = performance.now();
    res = searchCorridors(index, tc.q, "all");
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const med = times[Math.floor(times.length / 2)];
  const max = times[times.length - 1];
  const top1 = res[0]?.display_name ?? "";
  console.log(
    `  "${tc.q}" -> ${res.length} hits | med=${med.toFixed(2)} ms (max=${max.toFixed(2)} ms) | #1=${top1 || "(empty)"}`
  );
  if (med >= 25.0) {
    throw new Error(`Query "${tc.q}" median ${med.toFixed(2)} ms exceeded 25 ms budget!`);
  }
  if (tc.expectExactHits !== undefined && res.length !== tc.expectExactHits) {
    throw new Error(`Query "${tc.q}" expected ${tc.expectExactHits} hits, got ${res.length}`);
  }
  if (res.length < tc.minHits) {
    throw new Error(`Query "${tc.q}" expected >= ${tc.minHits} hits, got ${res.length}`);
  }
  if (tc.expectTopIncludes && !top1.toLowerCase().includes(tc.expectTopIncludes)) {
    throw new Error(
      `Query "${tc.q}" expected #1 to contain "${tc.expectTopIncludes}", got "${top1}"`
    );
  }
}

console.log("ALL 5 REAL BENGALURU FUZZY SEARCH ASSERTIONS + <25ms BUDGET PASSED.");
