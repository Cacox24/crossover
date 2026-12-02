// Hyrox: plan matching, daily squats + push-ups, and how every sport feeds Hyrox fitness.
// PROGRESSION_LOGIC §13. Pure: no I/O. Used by sync/ (types) and the browser (Hyrox page, daily check).
import type { Capacity, SessionSport } from "./types";
import { CAPACITIES } from "./types";
import { dayKey } from "./time";

/** One recorded activity, light (built by sync/normalise.ts, all mapped sports). */
export interface Activity {
  start: string;                 // ISO, UTC
  durationMin: number;
  sport: SessionSport;
  hyrox?: boolean;               // circuit / HIIT / erg type on the device
  km?: number;
  exercises?: string[];          // Garmin strength exercise categories, e.g. SQUAT, PUSH_UP
}

export type PlanKind = "run" | "strength" | "hyrox" | "bouldering" | "football" | "race" | "rest" | "other";

export interface PlanItem {
  id: string;
  date: string;                  // local day
  title: string;
  kind: PlanKind;
  phase: string;
  detail?: string;
  alt?: string;                  // home option
  duo?: boolean;                 // done together
  optional?: boolean;
  movedFrom?: string;            // set by applyMoves: the plan's own date
}

/** Rescheduled items (drag and drop): id → new date. The item keeps its id; movedFrom keeps the plan's date. */
export function applyMoves(plan: PlanItem[], moves: Record<string, string> = {}): PlanItem[] {
  return plan.map((it) => (moves[it.id] && moves[it.id] !== it.date ? { ...it, date: moves[it.id], movedFrom: it.date } : it));
}

/** What a recorded activity counts as for the plan. */
export type ActCat = "run" | "gym" | "hyrox" | "bouldering" | "football" | "tennis" | "other";
export const catOf = (a: Activity): ActCat =>
  a.hyrox ? "hyrox" : a.sport === "running" ? "run" : a.sport === "other" ? "other" : a.sport;

/** Which activity categories complete a plan item of each kind (PROGRESSION_LOGIC §13.1). */
export const ACCEPTS: Record<PlanKind, ActCat[]> = {
  run: ["run"],
  strength: ["gym", "hyrox"],
  hyrox: ["hyrox", "gym", "run"],
  bouldering: ["bouldering"],
  football: ["football"],
  race: ["hyrox", "run", "gym", "other"],
  rest: [],
  other: ["run", "gym", "hyrox", "bouldering", "football", "tennis", "other"],
};

export interface HyroxParams { weights: Record<Capacity, number>; match_min_minutes: number; daily_exercises: string[][] }

export type ItemStatus = "done" | "missed" | "today" | "upcoming" | "rest";
export interface MatchedItem extends PlanItem {
  status: ItemStatus;
  how?: "device" | "manual";
  activity?: Activity;
  deviceMatch: boolean;          // a device activity matches, whatever the hand tick says
}

export interface DayView { day: string; items: MatchedItem[]; extra: Activity[] }

/**
 * Each plan item takes the longest unused activity on the same local day whose category it accepts
 * and that lasted at least match_min_minutes. A manual tick (true / false) overrides the device.
 * Activities nobody's plan claimed that day are returned as `extra`.
 */
export function matchPlan(plan: PlanItem[], acts: Activity[], manual: Record<string, boolean>, today: string, tz: string, p: HyroxParams) {
  const byDay = new Map<string, Activity[]>();
  for (const a of acts) {
    if (a.durationMin < p.match_min_minutes) continue;
    const d = dayKey(a.start, tz);
    (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(a);
  }
  const used = new Set<Activity>();
  // Specific kinds pick first so a run doesn't get taken by a "hyrox" item that also accepts runs.
  const order = (k: PlanKind) => ACCEPTS[k].length;
  const items = new Map<string, MatchedItem>();
  for (const it of [...plan].sort((a, b) => order(a.kind) - order(b.kind))) {
    let activity: Activity | undefined;
    if (it.kind !== "rest") {
      activity = (byDay.get(it.date) ?? [])
        .filter((a) => !used.has(a) && ACCEPTS[it.kind].includes(catOf(a)))
        .sort((a, b) => b.durationMin - a.durationMin)[0];
      if (activity) used.add(activity);
    }
    const m = manual[it.id];
    let status: ItemStatus; let how: MatchedItem["how"];
    if (it.kind === "rest") status = "rest";
    else if (m === true) { status = "done"; how = "manual"; }
    else if (m !== false && activity) { status = "done"; how = "device"; }
    else status = it.date < today ? "missed" : it.date === today ? "today" : "upcoming";
    items.set(it.id, { ...it, status, how, activity: m === false ? undefined : activity, deviceMatch: !!activity });
  }
  const matched = plan.map((it) => items.get(it.id)!);
  const days = new Map<string, DayView>();
  for (const it of matched) (days.get(it.date) ?? days.set(it.date, { day: it.date, items: [], extra: [] }).get(it.date)!).items.push(it);
  for (const [d, list] of byDay) {
    const extra = list.filter((a) => !used.has(a));
    if (!extra.length) continue;
    (days.get(d) ?? days.set(d, { day: d, items: [], extra: [] }).get(d)!).extra.push(...extra);
  }
  return { items: matched, days };
}

/** Done / due so far (rest and optional items don't count; optional ones count when done). */
export function completion(items: MatchedItem[], today: string) {
  const counted = items.filter((i) => i.kind !== "rest" && (!i.optional || i.status === "done"));
  const due = counted.filter((i) => i.date <= today);
  const done = due.filter((i) => i.status === "done").length;
  return { done, due: due.length, total: counted.length, rate: due.length ? done / due.length : null };
}

/** Daily squats + push-ups: a manual tick, or a device strength session that day containing every exercise in one group. */
export function dailyDone(day: string, acts: Activity[], manual: boolean | undefined, tz: string, p: HyroxParams): { done: boolean; how?: "device" | "manual" } {
  if (manual === true) return { done: true, how: "manual" };
  if (manual === false) return { done: false };
  const ex = new Set(acts.filter((a) => a.exercises && dayKey(a.start, tz) === day).flatMap((a) => a.exercises!));
  return p.daily_exercises.some((g) => g.every((e) => ex.has(e))) ? { done: true, how: "device" } : { done: false };
}

/**
 * Hyrox fitness: capacity fitness indices weighted by what a Hyrox race demands (§13.2),
 * and the share of it each sport built (each capacity's fitBySport, weighted the same way).
 */
export function hyroxFitness(caps: Record<Capacity, { fitIndex: number; fitChange28d: number; fitBySport: Partial<Record<SessionSport, number>> }>, p: HyroxParams) {
  const wSum = CAPACITIES.reduce((s, c) => s + p.weights[c], 0);
  let index = 0, prev = 0;
  const bySport: Partial<Record<SessionSport, number>> = {};
  for (const c of CAPACITIES) {
    const w = p.weights[c] / wSum, v = caps[c];
    index += w * v.fitIndex;
    prev += w * v.fitIndex / (1 + v.fitChange28d || 1);
    const tot = Object.values(v.fitBySport).reduce((s, x) => s + (x ?? 0), 0) || 1;
    for (const [s, x] of Object.entries(v.fitBySport) as [SessionSport, number][]) bySport[s] = (bySport[s] ?? 0) + w * v.fitIndex * (x / tot);
  }
  const total = Object.values(bySport).reduce((s, x) => s + (x ?? 0), 0) || 1;
  for (const s of Object.keys(bySport) as SessionSport[]) bySport[s] = bySport[s]! / total;
  return { index: Math.round(index), change28d: prev ? index / prev - 1 : 0, bySport };
}
