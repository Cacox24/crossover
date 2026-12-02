// Hyrox page data: both plans matched against each person's synced activities and hand ticks.
import { useMemo } from "react";
import params from "../../engine/params.json";
import { matchPlan, applyMoves, completion, dailyDone, type Activity, type PlanItem, type HyroxParams } from "../../engine/hyrox";
import { dayKey } from "../../engine/time";
import type { DataJson } from "../../engine/index";
import { PEOPLE, type PersonId } from "../../people";
import { useAllData } from "../data";
import { useTicks } from "../ticks";
import canPlan from "../../hyrox/can.json";
import efePlan from "../../hyrox/efe.json";

export const HP = params.hyrox as HyroxParams;
export const TZ = "Europe/London";
export const RACE = { day: "2027-02-04", place: "Toulouse" };
export const PLANS: Record<PersonId, PlanItem[]> = { can: canPlan as PlanItem[], efe: efePlan as PlanItem[] };
export const partnerOf = (p: PersonId): PersonId => (p === "can" ? "efe" : "can");
export const nameOf = (p: PersonId) => PEOPLE.find((x) => x.id === p)!.name;

/** Real today, not the sync date: ticks are about now. */
export const todayLocal = () => dayKey(Date.now(), TZ);

/** Activities from the data file; older files without them fall back to the engine's session list. */
export function activitiesOf(d?: DataJson): Activity[] {
  if (!d) return [];
  if (d.activities) return d.activities;
  return d.sessions.map((s) => ({ start: s.start, durationMin: s.durationMin, sport: s.sport, km: s.km }));
}

export function useHyrox() {
  const all = useAllData();
  const { state } = useTicks();
  const today = todayLocal();
  return useMemo(() => {
    const out = {} as Record<PersonId, ReturnType<typeof matchPlan> & { done: ReturnType<typeof completion>; acts: Activity[] }>;
    for (const p of PEOPLE) {
      const acts = activitiesOf(all[p.id]);
      const m = matchPlan(applyMoves(PLANS[p.id], state.moves?.[p.id]), acts, state.plan[p.id] ?? {}, today, TZ, HP);
      out[p.id] = { ...m, done: completion(m.items, today), acts };
    }
    return { today, people: out };
  }, [all, state.plan, state.moves, today]);
}

export function useDaily(person: PersonId) {
  const all = useAllData();
  const { state, set } = useTicks();
  const acts = useMemo(() => activitiesOf(all[person]), [all, person]);
  const status = (day: string) => dailyDone(day, acts, state.daily[person]?.[day], TZ, HP);
  // One tap always flips what you see. A hand tick that agrees with the device is cleared instead of stored.
  const toggle = (day: string) => {
    const device = dailyDone(day, acts, undefined, TZ, HP).done;
    const want = !status(day).done;
    set(person, "daily", day, want === device ? null : want);
  };
  return { status, toggle };
}

export function streak(status: (day: string) => { done: boolean }, today: string) {
  let n = 0;
  let d = status(today).done ? today : prev(today); // today not done yet doesn't break the streak
  while (status(d).done && n < 999) { n++; d = prev(d); }
  return n;
}
const prev = (day: string) => new Date(Date.parse(day + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
