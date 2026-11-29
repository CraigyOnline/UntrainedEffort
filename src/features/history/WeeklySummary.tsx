import { useMemo, useState } from "react";
import type { Workout } from "@/lib/db";
import { addCalendarDays } from "@/lib/format";
import { formatVolume, formatWeight, getWeightUnit } from "@/lib/units";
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
  const summary = useMemo(
    () => computeWeeklySummary(workouts, Date.now(), reviewDay),
    [workouts, reviewDay],
  );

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

      {summary.current.sessions === 0 ? (
        <p className="text-sm text-muted-foreground">No workouts logged in this week.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {totalsRows(summary.current, summary.previous, weightUnit).map((row) => (
            <Stat key={row.label} {...row} />
          ))}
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
                <p className="shrink-0 text-xs" style={{ color: "var(--color-primary)" }}>
                  {formatWeight(lift.from.weight, weightUnit)} × {lift.from.reps} →{" "}
                  {formatWeight(lift.to.weight, weightUnit)} × {lift.to.reps}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
