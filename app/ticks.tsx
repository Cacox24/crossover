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

interface Op { person: PersonId; type: TickType; key: string; value: Value }

/**
 * Every tap is queued until the server has saved it, and saves go one at a time in tap order.
 * Whatever the server sends back (or a fresh pull) gets the still-unsaved taps applied on top,
 * so a tap made before the first pull arrives, or while a save is in flight, is never lost.
 */
export function TicksProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TickState>(readLocal);
  const [shared, setShared] = useState(false);
  const [pending, setPending] = useState(0);
  const sharedRef = useRef(false);
  const queue = useRef<Op[]>([]);
  const sending = useRef(false);
  const localOnly = useRef(false);

  const show = useCallback((server: TickState) => {
    const n = queue.current.reduce((s, o) => apply(s, o.person, o.type, o.key, o.value), { ...empty(), ...server });
    setState(n); writeLocal(n);
  }, []);

  const flush = useCallback(async () => {
    if (sending.current || !sharedRef.current) return;
    sending.current = true;
    while (queue.current.length) {
      const op = queue.current[0];
      const s: TickState | null = await fetch("api/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(op) })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!s) break; // keep it queued; the next pull retries
      queue.current.shift();
      show(s);
    }
    setPending(queue.current.length);
    sending.current = false;
  }, [show]);

  useEffect(() => {
    let alive = true;
    const pull = () => fetch("api/state", { cache: "no-store" })
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null))
      .then((s: TickState | null) => {
        if (!alive) return;
        if (!s) { if (!sharedRef.current) { localOnly.current = true; queue.current = []; setPending(0); } return; } // no API (local dev): ticks stay in this browser
        localOnly.current = false;
        sharedRef.current = true; setShared(true);
        show(s);
        flush();
      })
      .catch(() => {});
    pull();
    const onFocus = () => document.visibilityState === "visible" && pull(); // see the other person's ticks
    document.addEventListener("visibilitychange", onFocus);
    return () => { alive = false; document.removeEventListener("visibilitychange", onFocus); };
  }, [show, flush]);

  const set = useCallback((person: PersonId, type: TickType, key: string, value: Value) => {
    if (!localOnly.current) { queue.current.push({ person, type, key, value }); setPending(queue.current.length); }
    setState((s) => { const n = apply(s, person, type, key, value); writeLocal(n); return n; });
    flush();
  }, [flush]);

  return <Ctx.Provider value={{ state, shared, saving: pending > 0, set }}>{children}</Ctx.Provider>;
}

export const useTicks = () => useContext(Ctx);
