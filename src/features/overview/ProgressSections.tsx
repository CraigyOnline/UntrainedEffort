import { MuscleMap } from "@/components/MuscleMap";
import { getExercise, type MuscleGroup } from "@/lib/exercises";
import { formatMuscleGroup } from "@/lib/muscles";
import {
  RANGE_LABELS,
  type LiftGain,
  type MuscleChange,
  type OverviewRange,
} from "@/lib/overviewProgress";
import { formatWeight, getWeightUnit } from "@/lib/units";
import type { Routine } from "@/lib/db";
import { WEEKDAY_NAMES, type WeekPlan } from "@/lib/weekPlan";

const RANGES: OverviewRange[] = ["30d", "90d", "all"];

export function RangeSwitch({
  value,
  onChange,
}: {
  value: OverviewRange;
  onChange: (range: OverviewRange) => void;
}) {
  return (
    <div role="tablist" aria-label="Time range" className="flex rounded-full bg-card p-1">
      {RANGES.map((range) => (
        <button
          key={range}
          type="button"
          role="tab"
          aria-selected={value === range}
          onClick={() => onChange(range)}
          className={`flex-1 rounded-full py-1.5 text-sm font-medium transition-colors ${
            value === range ? "bg-primary text-primary-foreground" : "text-muted-foreground"
          }`}
        >
          {RANGE_LABELS[range]}
        </button>
      ))}
    </div>
  );
}

/** How much each muscle was trained in the range (shading), with the
 *  change against the range before as chips underneath. */
export function MuscleChangePanel({
  intensity,
  changes,
  range,
}: {
  intensity: Partial<Record<MuscleGroup, number>>;
  changes: MuscleChange[];
  range: OverviewRange;
}) {
  const movers = changes
    .filter((c) => c.changePct != null && c.changePct !== 0)
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))
    .slice(0, 6);

  return (
    <section aria-label="Muscle work">
      <MuscleMap intensity={intensity} height={230} />
      {movers.length > 0 ? (
        <ul className="mt-2 flex flex-wrap justify-center gap-1.5">
          {movers.map((m) => {
            const up = (m.changePct ?? 0) > 0;
            return (
              <li
                key={m.muscle}
                className="rounded-full border border-border bg-card px-2.5 py-1 text-xs"
              >
                {formatMuscleGroup(m.muscle)}{" "}
                <span className={`font-semibold ${up ? "text-success" : "text-caution"}`}>
                  {up ? "▲" : "▼"} {Math.min(Math.abs(m.changePct ?? 0), 200)}%
                  {Math.abs(m.changePct ?? 0) > 200 ? "+" : ""}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="mt-2 text-center text-xs text-muted-foreground">
        {range === "all"
          ? "Shading shows how much work each muscle has had."
          : "Shading shows how much you trained each muscle. Arrows compare with the same period before."}
      </p>
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 80},${26 - ((v - min) / span) * 22}`)
    .join(" ");
  const last = points.split(" ").pop()!.split(",");
  return (
    <svg width="84" height="30" viewBox="-2 -2 86 32" aria-hidden className="shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r="3" fill="var(--color-primary)" />
    </svg>
  );
}

const monthYear = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: "short", year: "numeric" });

export function ThenAndNow({ gains, range }: { gains: LiftGain[]; range: OverviewRange }) {
  if (gains.length === 0) return null;
  const unit = getWeightUnit();
  const since = range === "30d" ? "a month ago" : null;
  return (
    <section>
      <h2 className="text-lg font-semibold">Then and now</h2>
      <p className="text-xs text-muted-foreground">
        Where each lift started, and where it is today
      </p>
      <ul className="mt-1">
        {gains.map((g) => (
          <li key={g.exerciseId} className="flex items-center gap-3 border-t border-border py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{g.name}</p>
              <p className="text-xs text-muted-foreground">
                {formatWeight(g.then, unit)} {since ? since : `in ${monthYear(g.thenAt)}`},{" "}
                {formatWeight(g.now, unit)} now
              </p>
            </div>
            <Spark values={g.series} />
            <p className="w-12 shrink-0 text-right text-sm font-semibold text-success">+{g.pct}%</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MilestoneTiles({ tiles }: { tiles: { value: string; label: string }[] }) {
  return (
    <ul className="grid grid-cols-3 gap-2.5">
      {tiles.map((t) => (
        <li key={t.label} className="rounded-2xl bg-card p-3">
          <p className="text-2xl font-extrabold text-primary">{t.value}</p>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{t.label}</p>
        </li>
      ))}
    </ul>
  );
}

/** The routine's main muscles, e.g. "Shoulders, chest, triceps". */
function musclesOf(routine: Routine): string {
  const counts = new Map<MuscleGroup, number>();
  for (const e of routine.exercises) {
    const muscle = getExercise(e.exerciseId)?.muscle;
    if (muscle && muscle !== "Cardio") counts.set(muscle, (counts.get(muscle) ?? 0) + 1);
  }
  const names = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => formatMuscleGroup(m).toLowerCase());
  if (names.length === 0) return "";
  return names.join(", ").replace(/^./, (c) => c.toUpperCase());
}

/** The routine name without its leading "Wednesday - ". */
function routineTitle(name: string): string {
  return name.replace(/^\s*[A-Za-z]+\s*[-–—:]\s*/, "") || name;
}

const SEGMENT: Record<string, string> = {
  done: "bg-primary",
  today: "border-2 border-primary",
  missed: "border-2 border-caution",
  upcoming: "bg-secondary",
};

/** Today's routine and the week so far. Information only: starting a
 *  workout happens on the Workout tab. */
export function TodayDock({ plan }: { plan: WeekPlan }) {
  const { nextUp } = plan;
  if (!nextUp) return null;
  const title = routineTitle(nextUp.routine.name);
  const lead =
    nextUp.reason === "today"
      ? "Today"
      : nextUp.reason === "missed"
        ? `Missed ${WEEKDAY_NAMES[nextUp.weekday]}`
        : plan.complete
          ? `Week complete. Next, ${WEEKDAY_NAMES[nextUp.weekday]}`
          : `Next, ${WEEKDAY_NAMES[nextUp.weekday]}`;
  const muscles = musclesOf(nextUp.routine);
  const slots = plan.slots.filter((s) => s.routine);

  return (
    <section className="rounded-2xl border border-border bg-secondary p-4">
      <p className="text-lg font-semibold">
        {lead}: {title}
      </p>
      {muscles && <p className="mt-0.5 text-sm text-muted-foreground">{muscles}</p>}
      <div className="mt-3 flex gap-1.5" aria-hidden>
        {slots.map((s) => (
          <span key={s.weekday} className={`h-2 flex-1 rounded-full ${SEGMENT[s.status] ?? ""}`} />
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {plan.done} of {plan.planned} sessions done this week
      </p>
    </section>
  );
}
