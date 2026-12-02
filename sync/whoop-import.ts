// One-off import of a Whoop data export (Whoop app → More → App settings → Data export → the emailed .zip).
// Reads workouts.csv, sleeps.csv and physiological_cycles.csv (not the journal), keeps only the fields the app
// uses, and saves them encrypted to history/<person>-whoop.json (sync/history.ts).
// Run from the repo root: PERSON=efe npx tsx sync/whoop-import.ts ~/Downloads/my_whoop_data_2026_11_24.zip
// Creates <PREFIX>HISTORY_KEY in .env if missing; that key then goes into the GitHub secret of the same name.
import { appendFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readEnv, envFor, P } from "./lib";
import { saveHistory, historyFile, newKey } from "./history";

const src = process.argv[2];
if (!src || !existsSync(src)) { console.log("✗ give the export .zip (or its unzipped folder): PERSON=efe npx tsx sync/whoop-import.ts <path>"); process.exit(1); }
const read = (name: string) => statSync(src).isDirectory() ? readFileSync(join(src, name), "utf8") : execFileSync("unzip", ["-p", src, name], { encoding: "utf8", maxBuffer: 64 << 20 });

/** Minimal CSV parser (quoted fields, commas and newlines inside quotes). */
function csv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ""));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// Export times are local, in the row's "Cycle timezone": "UTCZ", "UTC+01:00", "UTC-04:00".
const offsetOf = (tz: string) => { const m = /UTC([+-])(\d\d):(\d\d)/.exec(tz); return m ? `${m[1]}${m[2]}:${m[3]}` : "+00:00"; };
const iso = (local: string, tz: string) => (local ? new Date(`${local.replace(" ", "T")}${offsetOf(tz)}`).toISOString() : "");
const num = (x: string) => (x === "" ? undefined : Number(x));
const ms = (min: string) => (min === "" ? undefined : Math.round(Number(min) * 60000));

const workouts = csv(read("workouts.csv")).filter((r) => r["Workout start time"] && r["Workout end time"]).map((r) => ({
  id: iso(r["Workout start time"], r["Cycle timezone"]),
  sport_name: r["Activity name"],
  start: iso(r["Workout start time"], r["Cycle timezone"]), end: iso(r["Workout end time"], r["Cycle timezone"]),
  score_state: "SCORED",
  score: { average_heart_rate: num(r["Average HR (bpm)"]), max_heart_rate: num(r["Max HR (bpm)"]) },
}));
const sleep = csv(read("sleeps.csv")).filter((r) => r["Sleep onset"] && r["Wake onset"]).map((r) => ({
  id: iso(r["Sleep onset"], r["Cycle timezone"]),
  start: iso(r["Sleep onset"], r["Cycle timezone"]), end: iso(r["Wake onset"], r["Cycle timezone"]),
  timezone_offset: offsetOf(r["Cycle timezone"]), nap: r["Nap"] === "true", score_state: "SCORED",
  score: { stage_summary: {
    total_light_sleep_time_milli: ms(r["Light sleep duration (min)"]), total_slow_wave_sleep_time_milli: ms(r["Deep (SWS) duration (min)"]),
    total_rem_sleep_time_milli: ms(r["REM duration (min)"]),
  } },
}));
const recovery = csv(read("physiological_cycles.csv")).filter((r) => r["Sleep onset"]).map((r) => ({
  sleep_id: iso(r["Sleep onset"], r["Cycle timezone"]), score_state: "SCORED",
  score: { resting_heart_rate: num(r["Resting heart rate (bpm)"]), hrv_rmssd_milli: num(r["Heart rate variability (ms)"]) },
}));

const env = readEnv();
let keyHex = envFor(env, "HISTORY_KEY");
if (!keyHex) { keyHex = newKey(); appendFileSync(".env", `\n${P.envPrefix}HISTORY_KEY=${keyHex}\n`); console.log(`✓ new ${P.envPrefix}HISTORY_KEY saved to .env`); }
const file = historyFile(P.id, "whoop");
saveHistory(file, keyHex, { importedAt: new Date().toISOString(), workouts, sleep, recovery });
const span = workouts.map((w) => w.start).sort();
console.log(`✓ ${workouts.length} workouts, ${sleep.length} sleeps, ${recovery.length} recovery days (${span[0]?.slice(0, 10)} → ${span.at(-1)?.slice(0, 10)})`);
console.log(`✓ saved ${file} (encrypted)`);
console.log(`Next: gh secret set ${P.envPrefix}HISTORY_KEY   (paste the ${P.envPrefix}HISTORY_KEY value from .env)`);
console.log(`      git add ${file} && git commit -m "Efe's Whoop history" && git push`);
