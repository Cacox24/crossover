import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { DataJson } from "../engine/index";
import { PEOPLE, type PersonId } from "../people";
import { usePerson } from "./person";

type State = { status: "loading" } | { status: "error"; synced?: string } | { status: "ready"; data: DataJson };
type All = Partial<Record<PersonId, DataJson>>;

const Ctx = createContext<State>({ status: "loading" });
const AllCtx = createContext<All>({});
const ReloadCtx = createContext<() => Promise<DataJson | null>>(async () => null);
const fixture = () => new URLSearchParams(location.search).has("fixture");
const fileOf = (id: PersonId) => (fixture() ? "data.fixture.json" : PEOPLE.find((p) => p.id === id)!.file);

async function load(id: PersonId, fresh = false): Promise<DataJson | null> {
  try {
    const r = await fetch(fresh ? `${fileOf(id)}?t=${Date.now()}` : fileOf(id), fresh ? { cache: "no-store" } : undefined);
    return r.ok ? ((await r.json()) as DataJson) : null;
  } catch { return null; }
}

/** Loads every person's data file (/data.json, /data.efe.json), or /data.fixture.json for both with ?fixture.
 *  useData() is the selected person's; useAllData() has everyone's. reload() fetches again, skipping caches. */
export function DataProvider({ children }: { children: ReactNode }) {
  const [person] = usePerson();
  const [all, setAll] = useState<All>({});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all(PEOPLE.map((p) => load(p.id))).then((xs) => {
      const next: All = {};
      PEOPLE.forEach((p, i) => { if (xs[i]) next[p.id] = xs[i]!; });
      setAll(next);
      if (!next[PEOPLE[0].id]) setFailed(true);
    });
  }, []);
  const reload = useCallback(async () => {
    const xs = await Promise.all(PEOPLE.map((p) => load(p.id, true)));
    const next: All = {};
    PEOPLE.forEach((p, i) => { if (xs[i]) next[p.id] = xs[i]!; });
    setAll((a) => ({ ...a, ...next }));
    return next[person] ?? null;
  }, [person]);
  const data = all[person];
  const state: State = data ? { status: "ready", data } : failed || (Object.keys(all).length && !data) ? { status: "error" } : { status: "loading" };
  return <ReloadCtx.Provider value={reload}><AllCtx.Provider value={all}><Ctx.Provider value={state}>{children}</Ctx.Provider></AllCtx.Provider></ReloadCtx.Provider>;
}

export const useDataState = () => useContext(Ctx);
export const useAllData = () => useContext(AllCtx);
export const useReload = () => useContext(ReloadCtx);
export function useData(): DataJson {
  const s = useContext(Ctx);
  if (s.status !== "ready") throw new Error("data not ready");
  return s.data;
}
