import type { Routine, Workout } from "@/lib/db";
import { getExercise, type MuscleGroup } from "@/lib/exercises";
import { addCalendarDays, getCalendarWeekStart } from "@/lib/format";
import { computeMuscleScores } from "@/lib/muscles";
import { buildWeekPlan } from "@/lib/weekPlan";

/**
 * The numbers behind the Overview: how far training has come, not just
 * what happened this week. Everything here compares a recent window with
 * an earlier one, or the first logged value of a lift with the latest.
 */

export type OverviewRange = "30d" | "90d" | "all";

const DAY_MS = 86_400_000;

/** Days in each range; null means everything. */
export const RANGE_DAYS: Record<OverviewRange, number | null> = {
  "30d": 30,
  "90d": 90,
  all: null,
};

export const RANGE_LABELS: Record<OverviewRange, string> = {
  "30d": "30 days",
  "90d": "3 months",
  all: "All time",
};

function inRange(workouts: readonly Workout[], from: number, to: number): Workout[] {
  return workouts.filter((w) => w.startedAt >= from && w.startedAt < to);
}

/** The workouts inside a range ending now. */
export function workoutsInRange(
  workouts: readonly Workout[],
  range: OverviewRange,
  now: number = Date.now(),
): Workout[] {
  const days = RANGE_DAYS[range];
  return days == null ? [...workouts] : inRange(workouts, now - days * DAY_MS, now + 1);
}

export interface MuscleChange {
  muscle: MuscleGroup;
  /** Weighted completed sets in the range (see computeMuscleScores). */
  score: number;
  /** The same figure for the equal-length range just before. */
  previous: number;
  /** Whole-number percentage change against the earlier range; null when
   *  there is nothing to compare with (no earlier work, or "all time"). */
  changePct: number | null;
}

/**
 * Work done per muscle in the range, and how it compares with the range
 * before it. "All time" has no earlier range, so it carries no change.
 */
export function computeMuscleChanges(
  workouts: readonly Workout[],
  range: OverviewRange,
  now: number = Date.now(),
): MuscleChange[] {
  const days = RANGE_DAYS[range];
  const current = computeMuscleScores(workoutsInRange(workouts, range, now));
  const earlier =
    days == null
      ? {}
      : computeMuscleScores(inRange(workouts, now - 2 * days * DAY_MS, now - days * DAY_MS));

  const muscles = new Set<MuscleGroup>([
    ...(Object.keys(current) as MuscleGroup[]),
    ...(Object.keys(earlier) as MuscleGroup[]),
  ]);
  const out: MuscleChange[] = [];
  for (const muscle of muscles) {
    const score = current[muscle] ?? 0;
    const previous = earlier[muscle] ?? 0;
    if (score === 0 && previous === 0) continue;
    out.push({
      muscle,
      score,
      previous,
      changePct:
        days != null && previous > 0 ? Math.round(((score - previous) / previous) * 100) : null,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

export interface LiftGain {
  exerciseId: string;
  name: string;
  /** Heaviest completed set in the first session in the range. */
  then: number;
  /** Heaviest completed set in the latest session. */
  now: number;
  thenAt: number;
  /** Whole-number percentage the top weight has risen. */
  pct: number;
  /** Top weight of each session in the range, oldest first (for a trend). */
  series: number[];
}

/** The heaviest completed, loaded set in a workout for one exercise. */
function topWeight(workout: Workout, exerciseId: string): number | null {
  let top: number | null = null;
  for (const log of workout.exercises) {
    if (log.exerciseId !== exerciseId) continue;
    for (const set of log.sets) {
      if (set.completed && set.weight > 0 && set.reps > 0 && (top == null || set.weight > top)) {
        top = set.weight;
      }
    }
  }
  return top;
}

/**
 * The lifts whose top weight has risen most over the range, biggest first.
 * A lift needs at least two sessions in the range and a real increase to
 * appear, so a lift that hasn't moved never shows up as a "gain".
 */
export function computeLiftGains(
  workouts: readonly Workout[],
  range: OverviewRange,
  now: number = Date.now(),
  limit = 4,
): LiftGain[] {
  const inWindow = workoutsInRange(workouts, range, now).sort((a, b) => a.startedAt - b.startedAt);
  const sessions = new Map<string, { at: number; top: number }[]>();
  for (const workout of inWindow) {
    const ids = new Set(workout.exercises.map((e) => e.exerciseId));
    for (const exerciseId of ids) {
      const def = getExercise(exerciseId);
      if (!def || def.muscle === "Cardio") continue;
      const top = topWeight(workout, exerciseId);
      if (top == null) continue;
      const list = sessions.get(exerciseId) ?? [];
      list.push({ at: workout.startedAt, top });
      sessions.set(exerciseId, list);
    }
  }

  const gains: LiftGain[] = [];
  for (const [exerciseId, list] of sessions) {
    if (list.length < 2) continue;
    const first = list[0];
    const last = list[list.length - 1];
    if (last.top <= first.top) continue;
    gains.push({
      exerciseId,
      name: getExercise(exerciseId)?.name ?? exerciseId,
      then: first.top,
      now: last.top,
      thenAt: first.at,
      pct: Math.round(((last.top - first.top) / first.top) * 100),
      series: list.slice(-12).map((s) => s.top),
    });
  }
  return gains.sort((a, b) => b.pct - a.pct).slice(0, limit);
}

const WORKOUT_MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000];
const PR_MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000];

export const nextWorkoutMilestone = (count: number) => nextMilestone(count, WORKOUT_MILESTONES);
export const nextPrMilestone = (count: number) => nextMilestone(count, PR_MILESTONES);

/** The next round number above `count`, and how far away it is. */
export function nextMilestone(
  count: number,
  list: readonly number[],
): { target: number; remaining: number } {
  const target = list.find((m) => m > count) ?? Math.ceil((count + 1) / 500) * 500;
  return { target, remaining: target - count };
}

/**
 * Consecutive calendar weeks (Monday to Sunday) in which every planned
 * routine was done, counting back from this week. This week counts only if
 * it is already complete; an unfinished current week doesn't break the run.
 * Zero when no routine is named for a weekday.
 */
export function weeksOnPlan(
  routines: readonly Routine[],
  workouts: readonly Workout[],
  now: number = Date.now(),
): number {
  const thisWeek = getCalendarWeekStart(now);
  let streak = 0;
  for (let back = 0; back < 520; back++) {
    const weekStart = addCalendarDays(thisWeek, -7 * back);
    // Evaluate each week as it stood at its end, so a past week's
    // unfinished days read as missed.
    const at = back === 0 ? now : addCalendarDays(weekStart, 6) + 12 * 3_600_000;
    const plan = buildWeekPlan(routines, workouts, at);
    if (!plan) return 0;
    if (plan.complete) streak++;
    else if (back > 0) break;
  }
  return streak;
}

/** Whole months, then weeks, since the first workout. */
export function trainingSpan(
  workouts: readonly Workout[],
  now: number = Date.now(),
): { months: number; weeks: number } | null {
  if (workouts.length === 0) return null;
  const first = Math.min(...workouts.map((w) => w.startedAt));
  const days = Math.max(0, (now - first) / DAY_MS);
  return { months: Math.floor(days / 30.44), weeks: Math.floor(days / 7) };
}

export function headlineText(workoutCount: number, prCount: number): string {
  const workouts = `${workoutCount} ${workoutCount === 1 ? "workout" : "workouts"}`;
  const prs = prCount > 0 ? `, ${prCount} ${prCount === 1 ? "PR" : "PRs"}` : "";
  return `${workouts}${prs}.`;
}

export function spanLead(span: { months: number; weeks: number } | null): string {
  if (!span) return "";
  if (span.months >= 1) return `${span.months} ${span.months === 1 ? "month" : "months"} in, `;
  if (span.weeks >= 1) return `${span.weeks} ${span.weeks === 1 ? "week" : "weeks"} in, `;
  return "";
}

/**
 * One true sentence about recent progress, or null when there is nothing
 * worth saying. Built only from the numbers passed in: the best lift gain
 * of the last month and the weeks-on-plan streak.
 */
export function winLine(monthGains: readonly LiftGain[], weeks: number): string | null {
  const best = monthGains.find((g) => g.pct >= 5);
  const streak = weeks >= 2 ? `you've hit your plan ${weeks} weeks running` : null;
  if (best && streak)
    return `Your ${best.name.toLowerCase()} is up ${best.pct}% in a month, and ${streak}.`;
  if (best) return `Your ${best.name.toLowerCase()} is up ${best.pct}% in a month.`;
  if (streak) return `You've hit your plan ${weeks} weeks running.`;
  return null;
}
