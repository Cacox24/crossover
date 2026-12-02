// Device history that no sync fetches any more (Efe's Whoop), kept in the repo as history/<person>-<source>.json.
// The repo is public, so the file is encrypted (AES-256-GCM) with <PREFIX>HISTORY_KEY, which only .env and
// GitHub secrets hold. Without the key the file is skipped.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { writeJson } from "./lib";

interface Box { v: 1; iv: string; tag: string; data: string }
export const historyFile = (person: string, source: string) => `history/${person}-${source}.json`;
const key = (hex: string) => Buffer.from(hex, "hex");
export const newKey = () => randomBytes(32).toString("hex");

export function saveHistory(file: string, keyHex: string, value: unknown) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(keyHex), iv);
  const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  writeJson(file, { v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") } satisfies Box, true);
}

export function loadHistory<T>(file: string, keyHex?: string): T | undefined {
  if (!keyHex || !existsSync(file)) return undefined;
  const box = JSON.parse(readFileSync(file, "utf8")) as Box;
  const d = createDecipheriv("aes-256-gcm", key(keyHex), Buffer.from(box.iv, "base64"));
  d.setAuthTag(Buffer.from(box.tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, "base64")), d.final()]).toString("utf8")) as T;
}
