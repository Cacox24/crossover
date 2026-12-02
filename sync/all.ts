// Full sync for everyone: per person fetch Garmin and Fitbit (plus any imported history) and normalise, then build every data file.
// Run: npx tsx sync/all.ts   (npm run sync)
// A person whose fetch fails keeps their last committed data file; the run fails only if nobody synced.
// Someone with no device connected yet (no raw files) keeps their committed file if there is one.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { PEOPLE } from "../people";
import { historyFile } from "./history";

const run = (script: string, env: Record<string, string>) =>
  spawnSync("npx", ["tsx", script], { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

const failed: string[] = [], skip: string[] = [];
for (const P of PEOPLE) {
  const ok = run("sync/garmin.ts", { PERSON: P.id }) && run("sync/google.ts", { PERSON: P.id });
  if (!ok) { console.error(`✗ ${P.name}: fetch failed, keeping the last data file`); failed.push(P.id); continue; }
  const anyRaw = ["garmin/activities_all.json", "fitbit/exercise_all.json"].some((f) => existsSync(`${P.raw}/${f}`)) || existsSync(historyFile(P.id, "whoop"));
  if (!anyRaw && existsSync(`public/${P.file}`)) { console.log(`· ${P.name}: no device data, keeping public/${P.file}`); skip.push(P.id); continue; }
  if (!run("sync/normalise.ts", { PERSON: P.id })) { console.error(`✗ ${P.name}: normalise failed`); failed.push(P.id); }
}
if (failed.length === PEOPLE.length) process.exit(1);
const b = spawnSync("npx", ["tsx", "sync/build.ts"], { stdio: "inherit", env: { ...process.env, SKIP_PEOPLE: [...failed, ...skip].join(",") } });
process.exit(b.status ?? 1);
