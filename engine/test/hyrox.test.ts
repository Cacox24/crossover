// Hyrox plan matching, daily check and Hyrox fitness (PROGRESSION_LOGIC §13).
// Run: npx tsx --test engine/test/hyrox.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import params from "../params.json";
import type { Params } from "../types";
import { matchPlan, applyMoves, completion, dailyDone, hyroxFitness, type Activity, type PlanItem, type HyroxParams } from "../hyrox";
import { runEngine } from "../index";
import can from "../../hyrox/can.json";
import efe from "../../hyrox/efe.json";

const HP = params.hyrox as HyroxParams;
const TZ = "Europe/London";
const item = (id: string, date: string, kind: PlanItem["kind"], extra: Partial<PlanItem> = {}): PlanItem => ({ id, date, title: id, kind, phase: "Base", ...extra });
const act = (start: string, sport: Activity["sport"], durationMin = 45, extra: Partial<Activity> = {}): Activity => ({ start, sport, durationMin, ...extra });

test("same-day matching by kind; runs go to run items before hyrox items take them", () => {
  const plan = [item("hx", "2026-12-07", "hyrox"), item("run", "2026-12-07", "run"), item("str", "2026-12-08", "strength")];
  const acts = [act("2026-12-07T08:00:00Z", "running", 40), act("2026-12-07T18:00:00Z", "other", 50, { hyrox: true }), act("2026-12-08T18:00:00Z", "gym", 60)];
  const { items } = matchPlan(plan, acts, {}, "2026-12-09", TZ, HP);
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(by.run.activity?.sport, "running");
  assert.equal(by.hx.activity?.hyrox, true);
  assert.equal(by.str.status, "done");
});

test("short or wrong-sport activities don't count; extras are reported; past unmatched = missed", () => {
  const plan = [item("b", "2026-12-02", "bouldering")];
  const acts = [act("2026-12-02T18:00:00Z", "bouldering", 10), act("2026-12-02T19:00:00Z", "football", 60)];
  const { items, days } = matchPlan(plan, acts, {}, "2026-12-03", TZ, HP);
  assert.equal(items[0].status, "missed");
  assert.equal(days.get("2026-12-02")!.extra.length, 1);
});

test("manual ticks override the device both ways", () => {
  const plan = [item("a", "2026-12-01", "run"), item("b", "2026-12-02", "run")];
  const acts = [act("2026-12-01T07:00:00Z", "running")];
  const { items } = matchPlan(plan, acts, { a: false, b: true }, "2026-12-03", TZ, HP);
  assert.equal(items[0].status, "missed");
  assert.equal(items[0].deviceMatch, true);
  assert.deepEqual([items[1].status, items[1].how], ["done", "manual"]);
});

test("local day: a late-evening UTC activity counts on the London day", () => {
  const { items } = matchPlan([item("a", "2027-01-05", "run")], [act("2027-01-05T23:30:00Z", "running")], {}, "2027-01-06", TZ, HP);
  assert.equal(items[0].status, "done"); // London is UTC+0 in winter, so same day
});

test("completion ignores rest and undone optional items", () => {
  const plan = [item("r", "2026-12-01", "rest"), item("o", "2026-12-01", "bouldering", { optional: true }), item("x", "2026-12-01", "run")];
  const { items } = matchPlan(plan, [act("2026-12-01T07:00:00Z", "running")], {}, "2026-12-02", TZ, HP);
  assert.deepEqual(completion(items, "2026-12-02"), { done: 1, due: 1, total: 1, rate: 1 });
});

test("daily squats + push-ups from Garmin strength exercises, or by hand", () => {
  const acts = [act("2026-12-02T07:00:00Z", "gym", 12, { exercises: ["SQUAT", "PUSH_UP"] })];
  assert.deepEqual(dailyDone("2026-12-02", acts, undefined, TZ, HP), { done: true, how: "device" });
  assert.deepEqual(dailyDone("2026-12-02", acts, false, TZ, HP), { done: false });
  assert.deepEqual(dailyDone("2026-12-03", acts, true, TZ, HP), { done: true, how: "manual" });
  assert.equal(dailyDone("2026-12-03", [act("2026-12-03T07:00:00Z", "gym", 30, { exercises: ["SQUAT"] })], undefined, TZ, HP).done, false);
});

test("hyrox fitness: weighted capacity index; sport shares sum to 1", () => {
  const caps = {
    engine: { fitIndex: 80, fitChange28d: 0, fitBySport: { running: 0.8, football: 0.2 } },
    speed: { fitIndex: 40, fitChange28d: 0, fitBySport: { football: 1 } },
    legs: { fitIndex: 60, fitChange28d: 0, fitBySport: { running: 0.5, gym: 0.5 } },
    pull: { fitIndex: 50, fitChange28d: 0, fitBySport: { bouldering: 1 } },
  };
  const f = hyroxFitness(caps, HP);
  assert.equal(f.index, Math.round(0.5 * 80 + 0.05 * 40 + 0.3 * 60 + 0.15 * 50));
  assert.ok(Math.abs(Object.values(f.bySport).reduce((s, x) => s + x!, 0) - 1) < 1e-9);
  assert.ok(f.bySport.running! > f.bySport.bouldering!);
});

test("both plans: dated, unique ids, race on 4 Feb 2027, duo sessions present", () => {
  for (const plan of [can, efe] as PlanItem[][]) {
    assert.equal(new Set(plan.map((i) => i.id)).size, plan.length);
    assert.equal(plan.at(-1)!.date, "2027-02-04");
    assert.equal(plan.at(-1)!.kind, "race");
    assert.ok(plan.some((i) => i.duo && i.kind === "hyrox"));
  }
});

test("engine runs with no device data (Efe before his first sync)", () => {
  const d = runEngine({ sessions: [], nights: [], hrMax: (params as Params).hrmax_default, tz: TZ, today: "2026-12-02", params: params as Params });
  assert.equal(d.sessions.length, 0);
  assert.equal(d.capacities.engine.fitIndex, 0);
});

test("moves: an item matched on its new day, keeps its id and remembers the plan date", () => {
  const plan = applyMoves([item("a", "2026-12-08", "run"), item("b", "2026-12-09", "strength")], { a: "2026-12-10", b: "2026-12-09" });
  assert.deepEqual([plan[0].date, plan[0].movedFrom, plan[0].id], ["2026-12-10", "2026-12-08", "a"]);
  assert.equal(plan[1].movedFrom, undefined); // moved to its own date = not moved
  const { items } = matchPlan(plan, [act("2026-12-10T07:00:00Z", "running")], {}, "2026-12-11", TZ, HP);
  assert.equal(items[0].status, "done");
});

test("sessions together share a date in both plans", () => {
  const duo = (p: PlanItem[]) => p.filter((i) => i.duo).map((i) => `${i.date} ${i.title}`);
  assert.deepEqual(duo(can as PlanItem[]), duo(efe as PlanItem[]));
});
