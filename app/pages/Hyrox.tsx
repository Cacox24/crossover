// Hyrox: both plans side by side, crossed off by what our devices recorded (or a tap),
// how every sport we do feeds Hyrox fitness, the daily squats + push-ups, and the sessions we do together.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { CaretLeft, CaretRight, Check, X, Users } from "@phosphor-icons/react";
import type { Capacity, SessionSport } from "../../engine/types";
import { hyroxFitness, type Activity, type MatchedItem } from "../../engine/hyrox";
import { addDays, dayDiff, mondayOf, dayKey } from "../../engine/time";
import { PEOPLE, type PersonId } from "../../people";
import { useAllData } from "../data";
import { usePerson } from "../person";
import { useTicks } from "../ticks";
import { CAPACITY_NAME, SOURCE_ORDER, SPORT_META } from "../sports";
import { weekday, dayMonth, DASH } from "../format";
import { FATIGUE_NAME } from "../components/fatigue";
import { DarkPage, type DarkTheme } from "../components/DarkPage";
import { SportGlyph } from "../components/ui";
import { useHyrox, useDaily, streak, HP, PLANS, RACE, TZ, nameOf, partnerOf } from "../hyrox/model";
import "./progression-page.css";
import "./hyrox.css";

const MONO: DarkTheme = { page: "#050505", mesh: ["#5E5E5E", "#2C2C2C", "#8A8A8A", "#161616"] };
const CAPS: Capacity[] = ["engine", "legs", "pull", "speed"];
const DAILY_DAYS = 14;
const PLAN_START = PLANS.can[0].date < PLANS.efe[0].date ? PLANS.can[0].date : PLANS.efe[0].date;

export function HyroxPage() {
  const [me] = usePerson();
  const partner = partnerOf(me);
  const order: PersonId[] = [me, partner];
  const all = useAllData();
  const { today, people } = useHyrox();
  const { set } = useTicks();
  const toRace = dayDiff(today, RACE.day);

  const firstWeek = mondayOf(PLAN_START), lastWeek = mondayOf(RACE.day);
  const [week, setWeek] = useState(() => {
    const w = mondayOf(today);
    return w < firstWeek ? firstWeek : w > lastWeek ? lastWeek : w;
  });
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  const fit = useMemo(() => {
    const d = all[me];
    return d?.hasData === false || !d ? null : { ...hyroxFitness(d.capacities, HP), caps: d.capacities };
  }, [all, me]);

  const tap = (p: PersonId, it: MatchedItem) => {
    if (it.kind === "rest" || drag.justDropped()) return;
    const want = it.status !== "done";
    set(p, "plan", it.id, want === it.deviceMatch ? null : want);
  };

  // Drag and drop to reschedule. A session done together moves for both of us.
  const move = useCallback((p: PersonId, it: MatchedItem, day: string) => {
    if (day === it.date) return;
    const shift = (who: PersonId, x: MatchedItem) => set(who, "move", x.id, day === (x.movedFrom ?? x.date) ? null : day);
    shift(p, it);
    if (it.duo) {
      const twin = people[partnerOf(p)].items.find((x) => x.duo && x.date === it.date);
      if (twin) shift(partnerOf(p), twin);
    }
  }, [people, set]);
  const drag = useDragMove(move, (dir) => setWeek((w) => {
    const n = addDays(w, 7 * dir);
    return n < firstWeek || n > lastWeek ? w : n;
  }));

  const phases = (p: PersonId) => {
    const out: { name: string; from: string; to: string; done: number; due: number; total: number }[] = [];
    for (const it of people[p].items) {
      const planDay = it.movedFrom ?? it.date; // phases follow the plan, not moves
      let ph = out.at(-1);
      if (!ph || ph.name !== it.phase) out.push((ph = { name: it.phase, from: planDay, to: planDay, done: 0, due: 0, total: 0 }));
      ph.to = planDay;
      if (it.kind === "rest" || (it.optional && it.status !== "done")) continue;
      ph.total++;
      if (it.date <= today) { ph.due++; if (it.status === "done") ph.done++; }
    }
    return out;
  };

  const together = useMemo(() => {
    const byDay = new Map<string, Partial<Record<PersonId, MatchedItem>>>();
    for (const p of PEOPLE) for (const it of people[p.id].items) if (it.duo) (byDay.get(it.date) ?? byDay.set(it.date, {}).get(it.date)!)[p.id] = it;
    return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [people]);

  return (
    <div className="hx">
      <DarkPage theme={MONO} />
      <header className="hx-head">
        <div>
          <span className="t-eyebrow">Men's doubles · {RACE.place} · {weekday(RACE.day)} {dayMonth(RACE.day)}</span>
          <h1 className="hx-title">Hyrox</h1>
        </div>
        <div className="hx-figs">
          <Fig label="Days to race" value={toRace >= 0 ? toRace : DASH} />
          {order.map((p) => {
            const c = people[p].done;
            return <Fig key={p} label={`${nameOf(p)} plan`} value={c.due ? `${c.done}/${c.due}` : DASH} sub={c.rate != null ? `${Math.round(100 * c.rate)}%` : undefined} />;
          })}
          <Fig label="Hyrox fitness" value={fit ? fit.index : DASH} sub={fit ? arrow(fit.change28d) : undefined} />
        </div>
      </header>

      <div className="hx-grid">
        <section className="card hx-week" aria-label="Week">
          <div className="hx-week-head">
            <span className="t-eyebrow">{dayMonth(days[0])} – {dayMonth(days[6])}</span>
            <span className="hx-phase">{[...new Set(order.map((p) => people[p].items.find((i) => i.date >= week)?.phase).filter(Boolean))].join(" · ")}</span>
            <span className="hx-nav">
              <button type="button" className="hx-icon" data-weeknav="-1" onClick={() => setWeek(addDays(week, -7))} disabled={week <= firstWeek} aria-label="Previous week"><CaretLeft size={16} weight="bold" /></button>
              <button type="button" className="hx-today" onClick={() => setWeek(mondayOf(today))} disabled={week === mondayOf(today)}>Today</button>
              <button type="button" className="hx-icon" data-weeknav="1" onClick={() => setWeek(addDays(week, 7))} disabled={week >= lastWeek} aria-label="Next week"><CaretRight size={16} weight="bold" /></button>
            </span>
          </div>
          <div className="hx-row hx-row-head">
            <span />
            {order.map((p) => <span key={p} className={`hx-who ${p === me ? "is-me" : ""}`}>{nameOf(p)}</span>)}
          </div>
          {days.map((day) => (
            <div key={day} className={`hx-row ${day === today ? "is-today" : ""} ${day === RACE.day ? "is-race" : ""}`}>
              <span className="hx-day"><b>{weekday(day)}</b><small>{dayMonth(day)}</small></span>
              {order.map((p) => {
                const v = people[p].days.get(day);
                const over = drag.state && drag.state.person === p && drag.state.over === day;
                return (
                  <div key={p} className={`hx-cell ${over ? "is-over" : ""} ${drag.state && drag.state.person === p ? "is-target" : ""}`} data-drop-day={day} data-drop-person={p}>
                    {v?.items.map((it) => <Item key={it.id} it={it} onTap={() => tap(p, it)} onGrab={(e) => drag.grab(e, p, it)} dragging={drag.state?.item.id === it.id} />)}
                    {v?.extra.map((a, i) => <Extra key={i} a={a} />)}
                    {!v && <span className="hx-none">{DASH}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </section>
        {drag.state?.active && createPortal( // on body: the page's entry transform would offset a fixed element
          <div className="hx-ghost" style={{ left: drag.state.x, top: drag.state.y }} aria-hidden>
            <SportGlyph sport={glyphFor(drag.state.item)} size={15} />{drag.state.item.title}
            {drag.state.over && <small>{weekday(drag.state.over)} {dayMonth(drag.state.over)}</small>}
          </div>, document.body)}

        <div className="hx-side">
          <section className="card hx-built" aria-label="Hyrox fitness built by">
            <div className="hx-card-head"><span className="t-eyebrow">Built by</span><span className="hx-muted">{nameOf(me)}</span></div>
            {fit ? (
              <>
                <div className="hx-stack" role="img" aria-label="Share of Hyrox fitness by sport">
                  {SOURCE_ORDER.filter((s) => (fit.bySport[s] ?? 0) > 0.005).map((s) => (
                    <span key={s} style={{ flexGrow: fit.bySport[s], background: SPORT_META[s].color }} title={`${SPORT_META[s].name} ${Math.round(100 * fit.bySport[s]!)}%`} />
                  ))}
                </div>
                <ul className="hx-sports">
                  {SOURCE_ORDER.filter((s) => (fit.bySport[s] ?? 0) > 0.005).sort((a, b) => fit.bySport[b]! - fit.bySport[a]!).map((s) => (
                    <li key={s}><SportGlyph sport={s as SessionSport} size={18} /><span>{SPORT_META[s].name}</span><b>{Math.round(100 * fit.bySport[s]!)}<small>%</small></b></li>
                  ))}
                </ul>
                <ul className="hx-caps">
                  {CAPS.map((c) => {
                    const v = fit.caps[c];
                    return (
                      <li key={c}>
                        <span>{CAPACITY_NAME[c]}<small>{Math.round(100 * HP.weights[c])}%</small></span>
                        <span className="hx-bar"><i style={{ width: `${Math.min(100, v.fitIndex)}%` }} /></span>
                        <b>{v.fitIndex}</b>
                        <small className={v.fatStep >= 3 ? "is-tired" : ""}>{FATIGUE_NAME[v.fatStep] ?? DASH}</small>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : <NoDevice />}
          </section>

          <section className="card hx-daily" aria-label="Squats and push-ups">
            <div className="hx-card-head"><span className="t-eyebrow">Squats + push-ups</span><span className="hx-muted">Daily</span></div>
            {order.map((p) => <DailyRow key={p} person={p} today={today} />)}
          </section>
        </div>

        <section className="card hx-together" aria-label="Together">
          <div className="hx-card-head"><span className="t-eyebrow"><Users size={14} weight="bold" /> Together</span></div>
          <ul>
            {together.map(([day, by]) => {
              const both = by.can && by.efe;
              const doneBoth = PEOPLE.every((p) => by[p.id]?.status === "done");
              return (
                <li key={day} className={`${day < today ? "is-past" : ""} ${day === today ? "is-today" : ""}`}>
                  <span className="hx-day"><b>{weekday(day)}</b><small>{dayMonth(day)}</small></span>
                  <span className="hx-tg-title">{(by[me] ?? by[partner])!.title}{!both && <small> · {nameOf(by.can ? "can" : "efe")}'s plan</small>}</span>
                  <span className={`hx-mark is-${doneBoth ? "done" : day < today ? "missed" : "upcoming"}`}>{doneBoth ? <Check size={12} weight="bold" /> : day < today ? <X size={12} weight="bold" /> : null}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card hx-phases" aria-label="Plan by phase">
          <div className="hx-card-head"><span className="t-eyebrow">Plan</span></div>
          <div className="hx-ph-cols">
            {order.map((p) => (
              <div key={p}>
                <span className={`hx-who ${p === me ? "is-me" : ""}`}>{nameOf(p)}</span>
                <ul>
                  {phases(p).map((ph) => (
                    <li key={ph.name + ph.from} className={ph.from <= today && today <= ph.to ? "is-now" : ""}>
                      <span>{ph.name}<small>{dayMonth(ph.from)} – {dayMonth(ph.to)}</small></span>
                      <span className="hx-bar"><i style={{ width: ph.total ? `${(100 * ph.done) / ph.total}%` : 0 }} /><em style={{ width: ph.total ? `${(100 * (ph.due - ph.done)) / ph.total}%` : 0 }} /></span>
                      <b>{ph.done}/{ph.total}</b>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

const arrow = (x: number) => (Math.abs(x) < 0.005 ? "0%" : `${x > 0 ? "↑" : "↓"} ${Math.round(Math.abs(100 * x))}%`);

function Fig({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return <div className="hx-fig"><span className="t-eyebrow">{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>;
}

const glyphFor = (it: MatchedItem): SessionSport =>
  it.kind === "run" ? "running" : it.kind === "football" ? "football" : it.kind === "bouldering" ? "bouldering" : it.kind === "strength" ? "gym" : "other";

function Item({ it, onTap, onGrab, dragging }: { it: MatchedItem; onTap: () => void; onGrab: (e: RPointerEvent) => void; dragging: boolean }) {
  if (it.kind === "rest") return <span className="hx-item is-rest">{it.title}</span>;
  const tip = [it.detail, it.alt && `Home: ${it.alt}`].filter(Boolean).join("\n\n");
  const movable = it.kind !== "race";
  return (
    <button type="button" className={`hx-item is-${it.status} ${it.optional ? "is-optional" : ""} ${movable ? "is-movable" : ""} ${dragging ? "is-dragging" : ""}`}
      onClick={onTap} onPointerDown={movable ? onGrab : undefined} title={tip || undefined}
      aria-pressed={it.status === "done"} aria-label={`${it.title}, ${it.status}`}>
      <span className={`hx-mark is-${it.status}`}>{it.status === "done" ? <Check size={12} weight="bold" /> : it.status === "missed" ? <X size={12} weight="bold" /> : null}</span>
      <span className="hx-item-body">
        <span className="hx-item-title">
          <SportGlyph sport={glyphFor(it)} size={15} />{it.title}{it.duo && <Users size={13} weight="bold" className="hx-duo" aria-label="Together" />}
        </span>
        {it.activity
          ? <small>{SPORT_META[it.activity.sport].name} · {Math.round(it.activity.durationMin)} min{it.activity.km ? ` · ${it.activity.km.toFixed(1)} km` : ""}</small>
          : it.status === "done" && it.how === "manual" ? <small>Ticked</small>
          : it.detail ? <small className="hx-detail">{it.detail}</small> : null}
        {it.movedFrom && <small className="hx-moved">From {weekday(it.movedFrom)} {dayMonth(it.movedFrom)}</small>}
      </span>
    </button>
  );
}

function Extra({ a }: { a: Activity }) {
  return (
    <span className="hx-extra" title={dayKey(a.start, TZ)}>
      <SportGlyph sport={a.sport} size={14} />+ {SPORT_META[a.sport].name} · {Math.round(a.durationMin)} min
    </span>
  );
}

function DailyRow({ person, today }: { person: PersonId; today: string }) {
  const { status, toggle } = useDaily(person);
  const days = Array.from({ length: DAILY_DAYS }, (_, i) => addDays(today, i - DAILY_DAYS + 1));
  const n = streak(status, today);
  return (
    <div className="hx-dr">
      <span className="hx-who">{nameOf(person)}</span>
      <span className="hx-dots">
        {days.map((d) => {
          const s = status(d);
          return (
            <button key={d} type="button" className={`hx-dot ${s.done ? "is-done" : ""} ${d === today ? "is-today" : ""}`} onClick={() => toggle(d)}
              aria-pressed={s.done} aria-label={`${nameOf(person)} ${weekday(d)} ${dayMonth(d)}`} title={`${weekday(d)} ${dayMonth(d)}`}>
              {s.done && <Check size={10} weight="bold" />}
            </button>
          );
        })}
      </span>
      <b className="hx-streak">{n}<small>d</small></b>
    </div>
  );
}

function NoDevice() {
  return <span className="hx-muted">No device synced</span>;
}

interface DragState { person: PersonId; item: MatchedItem; x: number; y: number; over: string | null; active: boolean }

/**
 * Pointer-based drag (mouse, pen and touch). Mouse/pen: drag after moving 6 px.
 * Touch: hold 350 ms first, so a swipe still scrolls the page. Hovering a week arrow while dragging turns the week.
 */
function useDragMove(onDrop: (p: PersonId, it: MatchedItem, day: string) => void, onWeek: (dir: number) => void) {
  const [state, setState] = useState<DragState | null>(null);
  const ref = useRef<DragState | null>(null);
  const dropped = useRef(0);
  const cleanup = useRef<() => void>(() => {});
  const cb = useRef({ onDrop, onWeek });
  cb.current = { onDrop, onWeek };
  useEffect(() => () => cleanup.current(), []);

  const grab = useCallback((e: RPointerEvent, person: PersonId, item: MatchedItem) => {
    if (e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType === "touch";
    let hold: ReturnType<typeof setTimeout> | undefined, flip: ReturnType<typeof setTimeout> | undefined, flipDir = 0;
    const put = (s: DragState | null) => { ref.current = s; setState(s); };
    const start = (x: number, y: number) => { put({ person, item, x, y, over: null, active: true }); navigator.vibrate?.(10); };
    if (touch) hold = setTimeout(() => start(x0, y0), 350);

    const onMove = (ev: PointerEvent) => {
      const d = Math.hypot(ev.clientX - x0, ev.clientY - y0);
      if (!ref.current) {
        if (touch) { if (d > 8) end(); return; }
        if (d < 6) return;
        start(ev.clientX, ev.clientY);
      }
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const cell = el?.closest<HTMLElement>("[data-drop-day]");
      const over = cell && cell.dataset.dropPerson === person ? cell.dataset.dropDay! : null;
      const nav = el?.closest<HTMLElement>("[data-weeknav]");
      const dir = nav && !(nav as HTMLButtonElement).disabled ? Number(nav.dataset.weeknav) : 0;
      if (dir !== flipDir) {
        clearTimeout(flip); flipDir = dir;
        if (dir) flip = setTimeout(function again() { cb.current.onWeek(dir); flip = setTimeout(again, 1200); }, 500);
      }
      put({ ...ref.current!, x: ev.clientX, y: ev.clientY, over });
    };
    const noScroll = (ev: TouchEvent) => { if (ref.current) ev.preventDefault(); };
    const onUp = () => {
      const s = ref.current;
      if (s) { dropped.current = Date.now(); if (s.over) cb.current.onDrop(s.person, s.item, s.over); }
      end();
    };
    const end = () => {
      clearTimeout(hold); clearTimeout(flip);
      removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", end);
      removeEventListener("touchmove", noScroll);
      put(null);
      cleanup.current = () => {};
    };
    addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", end);
    addEventListener("touchmove", noScroll, { passive: false });
    cleanup.current = end;
  }, []);

  /** True right after a drop, so the click that follows a drag doesn't also tick the item. */
  const justDropped = () => Date.now() - dropped.current < 300;
  return { state, grab, justDropped };
}
