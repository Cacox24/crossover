// Hand ticks shared by both of us (daily squats + push-ups, Hyrox plan items), kept by api/state.ts.
// Optimistic: a tick shows at once, then saves. Without the API (local dev) ticks stay in this browser.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { PersonId } from "../people";
import type { TickState, TickType } from "../api/state";

export type { TickType };
type Value = boolean | string | null;
const LOCAL = "crossover.ticks";
const empty = (): TickState => ({ daily: { can: {}, efe: {} }, plan: { can: {}, efe: {} }, moves: { can: {}, efe: {} } });

function readLocal(): TickState {
  try { const e = empty(), s = JSON.parse(localStorage.getItem(LOCAL) ?? "{}"); return { daily: { ...e.daily, ...s.daily }, plan: { ...e.plan, ...s.plan }, moves: { ...e.moves, ...s.moves } }; } catch { return empty(); }
}
const writeLocal = (s: TickState) => { try { localStorage.setItem(LOCAL, JSON.stringify(s)); } catch { /* storage off */ } };

function apply(s: TickState, person: PersonId, type: TickType, key: string, value: Value): TickState {
  const field = type === "move" ? "moves" : type;
  const bucket: Record<string, unknown> = { ...s[field][person] };
  if (value === null) delete bucket[key]; else bucket[key] = value;
  return { ...s, [field]: { ...s[field], [person]: bucket } };
}

interface Ticks { state: TickState; shared: boolean; saving: boolean; set: (person: PersonId, type: TickType, key: string, value: Value) => void }
const Ctx = createContext<Ticks>({ state: empty(), shared: false, saving: false, set: () => {} });

export function TicksProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TickState>(readLocal);
  const [shared, setShared] = useState(false);
  const [pending, setPending] = useState(0);
  const sharedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    const pull = () => fetch("api/state", { cache: "no-store" })
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null))
      .then((s: TickState | null) => { if (alive && s) { sharedRef.current = true; setShared(true); const n = { ...empty(), ...s }; setState(n); writeLocal(n); } })
      .catch(() => {});
    pull();
    const onFocus = () => document.visibilityState === "visible" && pull(); // see the other person's ticks
    document.addEventListener("visibilitychange", onFocus);
    return () => { alive = false; document.removeEventListener("visibilitychange", onFocus); };
  }, []);

  const set = useCallback((person: PersonId, type: TickType, key: string, value: Value) => {
    setState((s) => { const n = apply(s, person, type, key, value); writeLocal(n); return n; });
    if (!sharedRef.current) return;
    setPending((n) => n + 1);
    fetch("api/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ person, type, key, value }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: TickState | null) => { if (s) { setState(s); writeLocal(s); } })
      .catch(() => {})
      .finally(() => setPending((n) => n - 1));
  }, []);

  return <Ctx.Provider value={{ state, shared, saving: pending > 0, set }}>{children}</Ctx.Provider>;
}

export const useTicks = () => useContext(Ctx);
