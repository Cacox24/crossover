// Whoop refresh tokens rotate: each refresh returns a new one and the old one stops working.
// So the sync keeps the latest one in whoop/<person>.json, committed by the workflow, encrypted
// (AES-256-GCM) with a key derived from that person's Whoop client secret, which only GitHub secrets hold.
// The refresh token from sign-in (secret <PREFIX>WHOOP_REFRESH_TOKEN) is used when there is no file yet,
// or when it has changed since the file was written (after a new sign-in).
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeJson } from "./lib";

interface Box { v: 1; seed: string; iv: string; tag: string; data: string }

const keyOf = (clientSecret: string) => createHash("sha256").update(`crossover-whoop:${clientSecret}`).digest();
export const seedOf = (bootstrap: string) => createHash("sha256").update(bootstrap).digest("hex").slice(0, 16);

export function loadToken(file: string, clientSecret: string, bootstrap?: string): string | undefined {
  if (existsSync(file)) {
    const box = JSON.parse(readFileSync(file, "utf8")) as Box;
    if (!bootstrap || box.seed === seedOf(bootstrap)) {
      try {
        const d = createDecipheriv("aes-256-gcm", keyOf(clientSecret), Buffer.from(box.iv, "base64"));
        d.setAuthTag(Buffer.from(box.tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8");
      } catch { /* wrong key (client secret changed): fall back to the sign-in token */ }
    }
  }
  return bootstrap;
}

export function saveToken(file: string, clientSecret: string, token: string, bootstrap = "") {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyOf(clientSecret), iv);
  const data = Buffer.concat([c.update(token, "utf8"), c.final()]);
  writeJson(file, { v: 1, seed: seedOf(bootstrap), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") } satisfies Box, true);
}
