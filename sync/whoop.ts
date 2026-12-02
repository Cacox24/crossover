// Whoop (API v2): workouts, sleep and recovery (HRV, resting HR) → <raw>/whoop/*.json.
// Run: PERSON=efe npx tsx sync/whoop.ts. Needs <PREFIX>WHOOP_CLIENT_ID, <PREFIX>WHOOP_CLIENT_SECRET and
// <PREFIX>WHOOP_REFRESH_TOKEN (from sync/whoop-signin.mjs). Never prints tokens.
// Runs on GitHub only (the token rotates; a local run would break the one GitHub holds). WHOOP_LOCAL=1 overrides.
import { readEnv, writeJson, stripGps, envFor, P } from "./lib";
import { loadToken, saveToken } from "./whoop-token";

const env = readEnv();
const id = envFor(env, "WHOOP_CLIENT_ID"), secret = envFor(env, "WHOOP_CLIENT_SECRET"), bootstrap = envFor(env, "WHOOP_REFRESH_TOKEN");
if (!id || !secret || !bootstrap) { console.log(`· ${P.name}: no Whoop sign-in, skipped`); process.exit(0); }
if (!process.env.GITHUB_ACTIONS && !process.env.WHOOP_LOCAL) { console.log(`· ${P.name}: Whoop syncs on GitHub only, skipped`); process.exit(0); }

const FROM = "2026-08-01T00:00:00.000Z"; // same window as Fitbit exercise
const BASE = "https://api.prod.whoop.com/developer/v2";
const TOKEN_FILE = `whoop/${P.id}.json`;
const SCOPE = "offline read:workout read:recovery read:sleep read:cycles";

const refresh = loadToken(TOKEN_FILE, secret, bootstrap)!;
const tr = await fetch("https://api.prod.whoop.com/oauth/oauth2/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: id, client_secret: secret, scope: SCOPE }),
});
const tb = await tr.json().catch(() => ({}));
if (!tr.ok || !tb.access_token) { console.error(`✗ ${P.name}: whoop token HTTP ${tr.status}: ${tb.error ?? ""} (sign in again: PERSON=${P.id} node sync/whoop-signin.mjs)`); process.exit(1); }
// Save the new refresh token at once: the old one is already spent.
if (tb.refresh_token) saveToken(TOKEN_FILE, secret, tb.refresh_token, bootstrap);
const access: string = tb.access_token;
console.log(`✓ ${P.name}: whoop token`);

async function all(path: string) {
  const out: any[] = [];
  let next: string | undefined;
  do {
    const u = new URL(`${BASE}${path}`);
    u.search = new URLSearchParams({ limit: "25", start: FROM, ...(next ? { nextToken: next } : {}) }).toString();
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(u, { headers: { Authorization: `Bearer ${access}` } });
      if (r.status === 429 && attempt < 5) { await new Promise((res) => setTimeout(res, 2000 * (attempt + 1))); continue; }
      const b = await r.json().catch(() => null);
      if (!r.ok || !b) throw new Error(`${path} HTTP ${r.status}`);
      out.push(...(b.records ?? []));
      next = b.next_token ?? undefined;
      break;
    }
  } while (next);
  return out;
}

for (const [path, file] of [["/activity/workout", "workouts.json"], ["/activity/sleep", "sleep.json"], ["/recovery", "recovery.json"]] as const) {
  const recs = stripGps(await all(path));
  writeJson(`${P.raw}/whoop/${file}`, recs);
  console.log(`✓ ${P.name}: whoop ${file.replace(".json", "")} ${recs.length}`);
}
