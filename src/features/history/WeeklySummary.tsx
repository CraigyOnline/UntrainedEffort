import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { getDb, type Routine, type WeighIn, type Workout } from "@/lib/db";
import { getExercise } from "@/lib/exercises";
import { describeSuggestionEvidence } from "@/features/workout/workoutHelpers";
import { addCalendarDays } from "@/lib/format";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";
import { formatVolume, formatWeight, getWeightUnit } from "@/lib/units";
import { roundKg } from "@/lib/weighIns";
import {
  computeWeeklySummary,
  getWeeklyReviewDay,
  REVIEW_DAY_NAMES,
  type PeriodTotals,
} from "@/lib/weeklySummary";

function formatHoursMinutes(sec: number): string {
  const totalMin = Math.round(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function formatShortDate(t: number): string {
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "+1 vs last week", "same as last week", or nothing when there is no
 *  previous week to compare with. */
function deltaText(current: number, previous: number, format: (n: number) => string): string {
  if (previous === 0) return "";
  const diff = current - previous;
  if (diff === 0) return "Same as last week";
  return `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))} vs last week`;
}

interface StatProps {
  label: string;
  value: string;
  delta: string;
}

function Stat({ label, value, delta }: StatProps) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-xl font-bold">{value}</p>
      {delta && <p className="mt-0.5 text-xs text-muted-foreground">{delta}</p>}
    </div>
  );
}

function weightDelta(
  currentKg: number,
  previousKg: number | null,
  unit: ReturnType<typeof getWeightUnit>,
): string {
  if (previousKg === null) return "";
  const diff = roundKg(currentKg) - roundKg(previousKg);
  if (Math.abs(diff) < 0.05) return "Same as last week";
  return `${diff > 0 ? "+" : "−"}${formatWeight(roundKg(Math.abs(diff)), unit)} vs last week`;
}

function totalsRows(
  current: PeriodTotals,
  previous: PeriodTotals,
  weightUnit: ReturnType<typeof getWeightUnit>,
) {
  return [
    {
      label: "Sessions",
      value: String(current.sessions),
      delta: deltaText(current.sessions, previous.sessions, String),
    },
    {
      label: "Training time",
      value: formatHoursMinutes(current.trainingSec),
      delta: deltaText(current.trainingSec, previous.trainingSec, formatHoursMinutes),
    },
    {
      label: "Sets completed",
      value: String(current.completedSets),
      delta: deltaText(current.completedSets, previous.completedSets, String),
    },
    {
      label: "Volume lifted",
      value: formatVolume(Math.round(current.volumeKg), weightUnit),
      delta: deltaText(current.volumeKg, previous.volumeKg, (n) =>
        formatVolume(Math.round(n), weightUnit),
      ),
    },
  ];
}

interface WeeklySummaryProps {
  workouts: Workout[];
}

/**
 * The last seven days ending on the person's review day: how much they
 * trained, how that compares with the week before, and which lifts moved
 * up. Computed from logged workouts only — see lib/weeklySummary.ts.
 */
export function WeeklySummary({ workouts }: WeeklySummaryProps) {
  const [reviewDay] = useState(getWeeklyReviewDay);
  const weightUnit = getWeightUnit();
  const weighIns = useLiveQuery(
    () =>
      typeof window === "undefined" ? Promise.resolve<WeighIn[]>([]) : getDb().weighIns.toArray(),
    [],
  );
  const summary = useMemo(
    () => computeWeeklySummary(workouts, Date.now(), reviewDay, weighIns ?? []),
    [workouts, reviewDay, weighIns],
  );
  const { currentKg, previousKg } = summary.weight;
  const weightStat: StatProps | null =
    currentKg === null
      ? null
      : {
          label: "Average weight",
          value: formatWeight(roundKg(currentKg), weightUnit),
          delta: weightDelta(currentKg, previousKg, weightUnit),
        };

  // Lifts the app already thinks are ready for more weight, from the
  // suggestions waiting on Overview — one row per exercise.
  const routines = useLiveQuery(
    () =>
      typeof window === "undefined" ? Promise.resolve<Routine[]>([]) : getDb().routines.toArray(),
    [],
  );
  const readyToGoUp = useMemo(() => {
    const byExercise = new Map<string, ProgressionSuggestion>();
    for (const routine of routines ?? []) {
      for (const exercise of routine.exercises) {
        const suggestion = exercise.pendingSuggestion;
        if (suggestion?.kind === "add-weight" && !byExercise.has(exercise.exerciseId)) {
          byExercise.set(exercise.exerciseId, suggestion);
        }
      }
    }
    return [...byExercise.values()];
  }, [routines]);

  const lastDay = addCalendarDays(summary.window.end, -1);
  const days = summary.trainedDays.map((trained, i) => {
    const day = addCalendarDays(summary.window.start, i);
    return {
      trained,
      label: new Date(day).toLocaleDateString(undefined, { weekday: "short" }),
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-semibold">
          {formatShortDate(summary.window.start)} – {formatShortDate(lastDay)}
        </p>
        <p className="text-xs text-muted-foreground">
          Seven days ending {REVIEW_DAY_NAMES[reviewDay]}. Change the day in Settings.
        </p>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {days.map((d, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <div
              className={`h-8 w-full rounded-lg ${d.trained ? "bg-primary" : "bg-secondary/60"}`}
              aria-label={`${d.label}: ${d.trained ? "trained" : "rest"}`}
            />
            <span className="text-[10px] text-muted-foreground">{d.label}</span>
          </div>
        ))}
      </div>

      {summary.current.sessions === 0 && (
        <p className="text-sm text-muted-foreground">No workouts logged in this week.</p>
      )}
      {(summary.current.sessions > 0 || weightStat) && (
        <div className="grid grid-cols-2 gap-2">
          {summary.current.sessions > 0 &&
            totalsRows(summary.current, summary.previous, weightUnit).map((row) => (
              <Stat key={row.label} {...row} />
            ))}
          {weightStat && <Stat {...weightStat} />}
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Lifts that moved up
        </p>
        {summary.improved.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No lift beat its last session this week. Steady weeks count too.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {summary.improved.map((lift) => (
              <div
                key={lift.exerciseId}
                className="flex items-baseline justify-between gap-2 rounded-2xl bg-card p-3"
              >
                <p className="min-w-0 truncate text-sm font-medium">{lift.exerciseName}</p>
                <p className="shrink-0 text-xs" style={{ color: "var(--color-success)" }}>
                  {formatWeight(lift.from.weight, weightUnit)} × {lift.from.reps} →{" "}
                  {formatWeight(lift.to.weight, weightUnit)} × {lift.to.reps}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {readyToGoUp.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Ready to go up
          </p>
          <div className="flex flex-col gap-2">
            {readyToGoUp.map((suggestion) => (
              <div key={suggestion.exerciseId} className="rounded-2xl bg-card p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-medium">
                    {getExercise(suggestion.exerciseId)?.name ?? suggestion.exerciseId}
                  </p>
                  <p className="shrink-0 text-xs" style={{ color: "var(--color-success)" }}>
                    {formatWeight(suggestion.currentWeight, weightUnit)} →{" "}
                    {formatWeight(suggestion.proposedWeight, weightUnit)}
                  </p>
                </div>
                {describeSuggestionEvidence(suggestion) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {describeSuggestionEvidence(suggestion)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
