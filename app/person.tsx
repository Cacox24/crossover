// Whose app this is right now: Can or Efe. Remembered per browser; ?p=efe in the URL picks Efe.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { PEOPLE, type PersonId } from "../people";

const KEY = "crossover.person";
const isId = (x: unknown): x is PersonId => PEOPLE.some((p) => p.id === x);

function initial(): PersonId {
  const q = new URLSearchParams(location.search).get("p");
  if (isId(q)) return q;
  try { const s = localStorage.getItem(KEY); if (isId(s)) return s; } catch { /* storage off */ }
  return PEOPLE[0].id;
}

const Ctx = createContext<[PersonId, (p: PersonId) => void]>([PEOPLE[0].id, () => {}]);

export function PersonProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<PersonId>(initial);
  const set = useCallback((p: PersonId) => setId(p), []);
  useEffect(() => { try { localStorage.setItem(KEY, id); } catch { /* storage off */ } }, [id]);
  return <Ctx.Provider value={[id, set]}>{children}</Ctx.Provider>;
}

export const usePerson = () => useContext(Ctx);
