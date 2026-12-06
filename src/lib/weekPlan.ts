import type { Routine, Workout } from "@/lib/db";
import { addCalendarDays, getCalendarWeekStart } from "@/lib/format";

/**
 * The week as a fixed plan: a routine whose name starts with a weekday
 * ("Wednesday - Full body strength") belongs to that day. This is what lets
 * the Overview say "today is Thursday's routine" and notice a missed day
 * that is being made up at the weekend, without a schedule setting.
 *
 * Weekdays are 0 = Monday … 6 = Sunday, the same as getCalendarWeekStart.
 */

const WEEKDAY_PREFIXES: [RegExp, number][] = [
  [/^mon(day)?\b/i, 0],
  [/^tue(s|sday)?\b/i, 1],
  [/^wed(nesday)?\b/i, 2],
  [/^thu(r|rs|rsday)?\b/i, 3],
  [/^fri(day)?\b/i, 4],
  [/^sat(urday)?\b/i, 5],
  [/^sun(day)?\b/i, 6],
];

export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

/** The weekday a routine name starts with, or null if it doesn't. */
export function weekdayFromName(name: string): number | null {
  const trimmed = name.trim();
  for (const [pattern, weekday] of WEEKDAY_PREFIXES) {
    if (pattern.test(trimmed)) return weekday;
  }
  return null;
}

export type SlotStatus = "done" | "missed" | "today" | "upcoming" | "extra" | "empty";

export interface WeekSlot {
  weekday: number;
  /** The routine planned for this weekday, if the plan has one. */
  routine: Routine | null;
  /** done: this week's session happened (on any day, so a weekend
   *  make-up fills its original slot). missed: planned day has passed
   *  without it. today / upcoming: not done yet. extra: an unplanned
   *  workout on a day with no routine. empty: nothing planned or done. */
  status: SlotStatus;
}

export interface NextUp {
  routine: Routine;
  /** The weekday the routine belongs to (not necessarily today). */
  weekday: number;
  /** today: it's this routine's day. missed: an earlier day's session
   *  hasn't happened yet. upcoming: the next planned day. */
  reason: "today" | "missed" | "upcoming";
}

export interface WeekPlan {
  weekStart: number;
  slots: WeekSlot[];
  planned: number;
  done: number;
  /** Every planned session this week has been done. */
  complete: boolean;
  nextUp: NextUp | null;
}

/** The weekday (0 = Monday) containing `t`. */
function weekdayOf(t: number): number {
  return (new Date(t).getDay() + 6) % 7;
}

/**
 * Builds this calendar week's plan from the routines (in their list order;
 * if two routines share a weekday the first wins) and the workouts done
 * since Monday. Returns null when no routine name starts with a weekday,
 * so a user who doesn't plan this way simply doesn't get the feature.
 */
export function buildWeekPlan(
  routines: readonly Routine[],
  workouts: readonly Workout[],
  now: number = Date.now(),
): WeekPlan | null {
  const byWeekday = new Map<number, Routine>();
  for (const routine of routines) {
    const weekday = weekdayFromName(routine.name);
    if (weekday != null && !byWeekday.has(weekday)) byWeekday.set(weekday, routine);
  }
  if (byWeekday.size === 0) return null;

  const weekStart = getCalendarWeekStart(now);
  const weekEnd = addCalendarDays(weekStart, 7);
  const thisWeek = workouts.filter((w) => w.startedAt >= weekStart && w.startedAt < weekEnd);
  const today = weekdayOf(now);

  const plannedIds = new Set<number>();
  for (const routine of byWeekday.values()) if (routine.id != null) plannedIds.add(routine.id);

  const wasDone = (routine: Routine) =>
    thisWeek.some((w) =>
      w.routineId != null ? w.routineId === routine.id : w.name === routine.name,
    );

  // A workout counts as "extra" on its own day only when it isn't one of
  // the planned routines — a Saturday make-up belongs to its original slot.
  const extraDays = new Set<number>();
  for (const w of thisWeek) {
    const isPlanned =
      (w.routineId != null && plannedIds.has(w.routineId)) ||
      (w.routineId == null && [...byWeekday.values()].some((r) => r.name === w.name));
    if (!isPlanned) extraDays.add(weekdayOf(w.startedAt));
  }

  const slots: WeekSlot[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const routine = byWeekday.get(weekday) ?? null;
    let status: SlotStatus;
    if (routine) {
      if (wasDone(routine)) status = "done";
      else if (weekday < today) status = "missed";
      else if (weekday === today) status = "today";
      else status = "upcoming";
    } else {
      status = extraDays.has(weekday) ? "extra" : "empty";
    }
    slots.push({ weekday, routine, status });
  }

  const planned = slots.filter((s) => s.routine).length;
  const done = slots.filter((s) => s.status === "done").length;

  const pick = (status: SlotStatus, reason: NextUp["reason"]): NextUp | null => {
    const slot = slots.find((s) => s.status === status && s.routine);
    return slot?.routine ? { routine: slot.routine, weekday: slot.weekday, reason } : null;
  };

  let nextUp = pick("today", "today") ?? pick("missed", "missed") ?? pick("upcoming", "upcoming");
  if (!nextUp) {
    // Everything this week is done: the next thing is next week's first day.
    const first = slots.find((s) => s.routine);
    if (first?.routine) {
      nextUp = { routine: first.routine, weekday: first.weekday, reason: "upcoming" };
    }
  }

  return { weekStart, slots, planned, done, complete: done === planned, nextUp };
}
