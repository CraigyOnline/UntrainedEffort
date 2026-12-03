/**
 * Weekly summary — what the last seven days looked like, computed purely
 * from logged workouts.
 *
 * The week is not the calendar week: it is the seven days ending on the
 * person's chosen review day (default Sunday), so someone who reviews on
 * a Wednesday sees Thursday-to-Wednesday. On the review day itself the
 * window includes today; on any other day it covers the seven days ending
 * on the most recent review day, so the summary never changes underneath
 * you mid-week.
 *
 * Everything here is a pure function of its arguments (apart from the
 * review-day setting) so it can be tested without a database.
 */

import type { WeighIn, Workout } from "@/lib/db";
import { getExercise, setPerformances } from "@/lib/exercises";
import { addCalendarDays } from "@/lib/format";
import { averageKg } from "@/lib/weighIns";
import { computeWorkoutStats } from "@/lib/workoutStats";

/** 0 = Monday … 6 = Sunday, matching the app's Monday-start weeks. */
export type ReviewDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const DEFAULT_REVIEW_DAY: ReviewDay = 6;

export const REVIEW_DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const STORAGE_KEY = "ue:weeklyReviewDay";

function isReviewDay(n: number): n is ReviewDay {
  return Number.isInteger(n) && n >= 0 && n <= 6;
}

export function getWeeklyReviewDay(): ReviewDay {
  try {
    if (typeof window === "undefined") return DEFAULT_REVIEW_DAY;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_REVIEW_DAY;
    const n = Number(raw);
    return isReviewDay(n) ? n : DEFAULT_REVIEW_DAY;
  } catch {
    return DEFAULT_REVIEW_DAY;
  }
}

export function setWeeklyReviewDay(day: ReviewDay): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, String(day));
  } catch {
    // Storage unavailable — the default simply applies.
  }
}

/** Monday = 0 … Sunday = 6 for the day containing `t`. */
function weekdayIndex(t: number): ReviewDay {
  return ((new Date(t).getDay() + 6) % 7) as ReviewDay;
}

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface ReviewWindow {
  /** Local midnight of the first day of the window (inclusive). */
  start: number;
  /** Local midnight after the review day (exclusive). */
  end: number;
  /** Local midnight of the first day of the previous seven-day window. */
  prevStart: number;
}

/**
 * The seven-day window ending on the most recent review day (today
 * counts). Calendar arithmetic throughout, so daylight-saving changes
 * can't push a boundary an hour off midnight.
 */
export function getReviewWindow(now: number, reviewDay: ReviewDay): ReviewWindow {
  const today = startOfDay(now);
  const daysSinceReview = (weekdayIndex(today) - reviewDay + 7) % 7;
  const reviewDayStart = addCalendarDays(today, -daysSinceReview);
  const end = addCalendarDays(reviewDayStart, 1);
  const start = addCalendarDays(end, -7);
  return { start, end, prevStart: addCalendarDays(start, -7) };
}

export function isReviewDayToday(now: number, reviewDay: ReviewDay): boolean {
  return weekdayIndex(startOfDay(now)) === reviewDay;
}

/** Whole days since the most recent review day: 0 on the day itself. */
export function daysSinceReviewDay(now: number, reviewDay: ReviewDay): number {
  return (weekdayIndex(startOfDay(now)) - reviewDay + 7) % 7;
}

export interface PeriodTotals {
  sessions: number;
  /** Time spent in logged workouts, in seconds. */
  trainingSec: number;
  completedSets: number;
  /** Weight x reps across completed weighted sets, in kg. */
  volumeKg: number;
}

export interface ImprovedLift {
  exerciseId: string;
  exerciseName: string;
  kind: "weight" | "reps";
  /** Top set before this week and the top set this week. */
  from: { weight: number; reps: number };
  to: { weight: number; reps: number };
}

export interface WeeklySummary {
  window: ReviewWindow;
  current: PeriodTotals;
  previous: PeriodTotals;
  /** One flag per day of the window, oldest first. */
  trainedDays: boolean[];
  improved: ImprovedLift[];
  /** Average body weight this week and the week before, in kg; null for a
   *  week with no weigh-ins. */
  weight: { currentKg: number | null; previousKg: number | null };
}

function emptyTotals(): PeriodTotals {
  return { sessions: 0, trainingSec: 0, completedSets: 0, volumeKg: 0 };
}

function totalsFor(workouts: Workout[], start: number, end: number): PeriodTotals {
  const totals = emptyTotals();
  for (const w of workouts) {
    if (w.startedAt < start || w.startedAt >= end) continue;
    const stats = computeWorkoutStats(w.exercises);
    totals.sessions += 1;
    totals.trainingSec += w.durationSec;
    totals.completedSets += stats.totalSets;
    totals.volumeKg += stats.totalVolume;
  }
  return totals;
}

interface TopSet {
  weight: number;
  reps: number;
}

/**
 * The heaviest completed set an exercise had in one workout (most reps
 * at that weight if tied). Undefined when nothing countable was logged.
 * Timed holds and cardio carry no reps, so they never produce one.
 */
function topSetOf(workout: Workout, exerciseId: string): TopSet | undefined {
  let best: TopSet | undefined;
  for (const log of workout.exercises) {
    if (log.exerciseId !== exerciseId) continue;
    for (const set of log.sets) {
      if (!set.completed) continue;
      for (const perf of setPerformances(set)) {
        if (perf.reps <= 0) continue;
        if (
          !best ||
          perf.weight > best.weight ||
          (perf.weight === best.weight && perf.reps > best.reps)
        ) {
          best = { weight: perf.weight, reps: perf.reps };
        }
      }
    }
  }
  return best;
}

/**
 * Lifts whose top set this week beat their most recent session before
 * the window: a heavier top weight, or more reps at the same weight.
 * Compared against the last earlier session of the same exercise rather
 * than a fixed previous week, so an exercise only done fortnightly still
 * gets a fair comparison. An exercise with no earlier session isn't
 * "improved" — there is nothing to improve on.
 */
function computeImproved(workouts: Workout[], window: ReviewWindow): ImprovedLift[] {
  const inWindow = workouts.filter((w) => w.startedAt >= window.start && w.startedAt < window.end);
  const before = workouts
    .filter((w) => w.startedAt < window.start)
    .sort((a, b) => b.startedAt - a.startedAt);

  const thisWeekBest = new Map<string, TopSet>();
  for (const w of inWindow) {
    for (const log of w.exercises) {
      const top = topSetOf(w, log.exerciseId);
      if (!top) continue;
      const current = thisWeekBest.get(log.exerciseId);
      if (
        !current ||
        top.weight > current.weight ||
        (top.weight === current.weight && top.reps > current.reps)
      ) {
        thisWeekBest.set(log.exerciseId, top);
      }
    }
  }

  const improved: ImprovedLift[] = [];
  for (const [exerciseId, to] of thisWeekBest) {
    let from: TopSet | undefined;
    for (const w of before) {
      from = topSetOf(w, exerciseId);
      if (from) break;
    }
    if (!from) continue;
    const kind: ImprovedLift["kind"] | null =
      to.weight > from.weight
        ? "weight"
        : to.weight === from.weight && to.reps > from.reps
          ? "reps"
          : null;
    if (!kind) continue;
    improved.push({
      exerciseId,
      exerciseName: getExercise(exerciseId)?.name ?? exerciseId,
      kind,
      from,
      to,
    });
  }

  // Weight gains first, then the most reps added, then by name so the
  // order is stable.
  return improved.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "weight" ? -1 : 1;
    return a.exerciseName.localeCompare(b.exerciseName);
  });
}

export function computeWeeklySummary(
  workouts: Workout[],
  now: number,
  reviewDay: ReviewDay,
  weighIns: readonly WeighIn[] = [],
): WeeklySummary {
  const window = getReviewWindow(now, reviewDay);
  const trainedDays: boolean[] = [];
  for (let i = 0; i < 7; i++) {
    const dayStart = addCalendarDays(window.start, i);
    const dayEnd = addCalendarDays(window.start, i + 1);
    trainedDays.push(workouts.some((w) => w.startedAt >= dayStart && w.startedAt < dayEnd));
  }
  return {
    window,
    current: totalsFor(workouts, window.start, window.end),
    previous: totalsFor(workouts, window.prevStart, window.start),
    trainedDays,
    improved: computeImproved(workouts, window),
    weight: {
      currentKg: averageKg(weighIns, window.start, window.end),
      previousKg: averageKg(weighIns, window.prevStart, window.start),
    },
  };
}
