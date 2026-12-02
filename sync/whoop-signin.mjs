// Whoop sign-in, once per person: opens the browser, saves a refresh token to <secrets>/whoop_refresh_token.
// Run from the repo root: PERSON=efe node sync/whoop-signin.mjs
// Needs EFE_WHOOP_CLIENT_ID and EFE_WHOOP_CLIENT_SECRET in .env (no prefix for Can), from your app at
// developer-dashboard.whoop.com, with redirect URL http://localhost:8735/callback. Never prints tokens.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { exec } from "node:child_process";

const efe = process.env.PERSON === "efe";
const prefix = efe ? "EFE_" : "";
const dir = efe ? "secrets/efe" : "secrets";
const env = existsSync(".env") ? Object.fromEntries(readFileSync(".env", "utf8").split("\n").filter((l) => l.includes("=") && !l.startsWith("#"))
  .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])) : {};
const id = env[`${prefix}WHOOP_CLIENT_ID`], secret = env[`${prefix}WHOOP_CLIENT_SECRET`];
if (!id || !secret) { console.log(`✗ add ${prefix}WHOOP_CLIENT_ID and ${prefix}WHOOP_CLIENT_SECRET to .env first`); process.exit(1); }

const PORT = 8735, REDIRECT = `http://localhost:${PORT}/callback`;
const SCOPE = "offline read:workout read:recovery read:sleep read:cycles";
const state = randomBytes(12).toString("hex");
const auth = new URL("https://api.prod.whoop.com/oauth/oauth2/auth");
auth.search = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: REDIRECT, scope: SCOPE, state }).toString();

const code = await new Promise((resolve, reject) => {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, REDIRECT);
    if (u.pathname !== "/callback") { res.end(); return; }
    const ok = u.searchParams.get("state") === state && u.searchParams.get("code");
    res.end(ok ? "Signed in. You can close this tab." : `Sign-in failed: ${u.searchParams.get("error") ?? "state mismatch"}`);
    srv.close();
    ok ? resolve(u.searchParams.get("code")) : reject(new Error(u.searchParams.get("error") ?? "state mismatch"));
  }).listen(PORT, () => {
    console.log("Opening Whoop sign-in in your browser…");
    exec(`${process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open"} "${auth}"`);
  });
});

const r = await fetch("https://api.prod.whoop.com/oauth/oauth2/token", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: id, client_secret: secret, redirect_uri: REDIRECT }),
});
const t = await r.json();
if (!r.ok || !t.refresh_token) { console.log(`✗ token HTTP ${r.status}: ${t.error ?? "no refresh token (is 'offline' allowed for the app?)"}`); process.exit(1); }
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/whoop_refresh_token`, t.refresh_token, { mode: 0o600 });
console.log(`✓ saved ${dir}/whoop_refresh_token`);
console.log(`Next: gh secret set ${prefix}WHOOP_REFRESH_TOKEN < ${dir}/whoop_refresh_token`);
console.log("Don't run the Whoop sync on this laptop: GitHub's next sync uses this token and replaces it.");
