import {
  findSharedPairExercises,
  followUpUpdates,
  type SharedPairOption,
} from "@/features/equipment/sharedPair";
import { adviceForSuggestion } from "@/features/equipment/loadAdvice";
import { LoadAdviceText } from "@/features/equipment/LoadAdviceText";
import {
  MilestoneTiles,
  MuscleChangePanel,
  RangeSwitch,
  ThenAndNow,
  TodayDock,
} from "@/features/overview/ProgressSections";
import { createFileRoute } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { getDb, type Routine } from "@/lib/db";
import { getExercise } from "@/lib/exercises";
import { computeAggregateMuscleIntensity } from "@/lib/muscles";
import {
  computeLiftGains,
  computeMuscleChanges,
  headlineText,
  nextPrMilestone,
  nextWorkoutMilestone,
  spanLead,
  trainingSpan,
  weeksOnPlan,
  winLine,
  workoutsInRange,
  type OverviewRange,
} from "@/lib/overviewProgress";
import { buildWeekPlan } from "@/lib/weekPlan";
import { PageHeader } from "@/components/PageHeader";
import { AlertDialog } from "@/components/ui/alert-dialog";
import {
  describeProposedValue,
  describeSuggestionEvidence,
  findOtherRoutinesForExercise,
  withProgressionSuggestionApplied,
  withProgressionSuggestionSnoozed,
} from "@/features/workout/workoutHelpers";
import { UpdateOtherRoutinesDialog } from "@/features/workout/UpdateOtherRoutinesDialog";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";

export const Route = createFileRoute("/_app/overview")({
  head: () => ({
    meta: [
      { title: "Overview · Untrained Effort" },
      { name: "description", content: "How far your training has come." },
    ],
  }),
  component: OverviewPage,
});

/** Recommendations shown before the list collapses behind a "+N more"
 *  toggle. Exercises shared across routines can each independently hit
 *  their progression ceiling, so this list can grow past a couple of
 *  cards without anything having gone wrong. */
const DEFAULT_VISIBLE_SUGGESTIONS = 2;

function OverviewPage() {
  const workouts = useLiveQuery(async () => {
    if (typeof window === "undefined") return [];
    return getDb().workouts.orderBy("startedAt").reverse().toArray();
  }, []);

  const prRecords = useLiveQuery(async () => {
    if (typeof window === "undefined") return [];
    return getDb().prHistory.toArray();
  }, []);

  const routines = useLiveQuery(async () => {
    if (typeof window === "undefined") return [];
    return getDb().routines.orderBy("sortOrder").toArray();
  }, []);

  const [range, setRange] = useState<OverviewRange>("90d");

  // Same routineId → most-recent-startedAt map _app.workout.tsx builds,
  // needed here too since accepting a recommendation can also offer to
  // update the exercise's other routines — see findOtherRoutinesForExercise.
  const lastUsedByRoutine = useMemo(() => {
    const map = new Map<number, number>();
    for (const w of workouts ?? []) {
      if (w.routineId != null && !map.has(w.routineId)) {
        map.set(w.routineId, w.startedAt);
      }
    }
    return map;
  }, [workouts]);

  // Every routine-exercise still carrying a suggestion that wasn't
  // accepted in the post-workout dialog — see pendingSuggestion in
  // db.ts. Flattened across all routines since the same exercise can
  // have an independent outstanding suggestion in more than one.
  const pendingSuggestions = useMemo(() => {
    const rows: {
      routine: Routine;
      exerciseId: string;
      exerciseName: string;
      suggestion: ProgressionSuggestion;
    }[] = [];
    for (const routine of routines ?? []) {
      for (const exercise of routine.exercises) {
        if (exercise.pendingSuggestion) {
          rows.push({
            routine,
            exerciseId: exercise.exerciseId,
            exerciseName: getExercise(exercise.exerciseId)?.name ?? exercise.exerciseId,
            suggestion: exercise.pendingSuggestion,
          });
        }
      }
    }
    return rows;
  }, [routines]);

  const [activeRoutineUpdate, setActiveRoutineUpdate] = useState<{
    suggestion: ProgressionSuggestion;
    sourceRoutineId: number;
  } | null>(null);

  const [suggestionsExpanded, setSuggestionsExpanded] = useState(false);

  async function handleAcceptSuggestion(routine: Routine, suggestion: ProgressionSuggestion) {
    if (routine.id == null) return;
    const exercises = withProgressionSuggestionApplied(routine.exercises, suggestion);
    await getDb().routines.update(routine.id, { exercises });

    const others = findOtherRoutinesForExercise(
      suggestion.exerciseId,
      routine.id,
      routines ?? [],
      lastUsedByRoutine,
    );
    if (others.length > 0 || findSharedPairExercises(suggestion, routines ?? [])) {
      setActiveRoutineUpdate({ suggestion, sourceRoutineId: routine.id });
    }
  }

  async function handleDismissSuggestion(routine: Routine, suggestion: ProgressionSuggestion) {
    if (routine.id == null) return;
    const exercises = withProgressionSuggestionSnoozed(routine.exercises, suggestion, false);
    await getDb().routines.update(routine.id, { exercises });
  }

  async function resolveActiveRoutineUpdate(
    selectedRoutineIds: number[],
    selectedShared: SharedPairOption[] = [],
  ) {
    const item = activeRoutineUpdate;
    setActiveRoutineUpdate(null);
    if (!item) return;
    const updates = followUpUpdates(
      routines ?? [],
      item.suggestion,
      selectedRoutineIds,
      selectedShared,
    );
    for (const [routineId, exercises] of updates) {
      await getDb().routines.update(routineId, { exercises });
    }
  }

  const all = useMemo(() => workouts ?? [], [workouts]);
  const hasWorkouts = all.length > 0;

  const progress = useMemo(() => {
    const now = Date.now();
    const rangeWorkouts = workoutsInRange(all, range, now);
    const weeks = weeksOnPlan(routines ?? [], all, now);
    return {
      weeks,
      rangeWorkouts,
      intensity: computeAggregateMuscleIntensity(rangeWorkouts),
      changes: computeMuscleChanges(all, range, now),
      gains: computeLiftGains(all, range, now),
      win: winLine(computeLiftGains(all, "30d", now), weeks),
      span: trainingSpan(all, now),
      plan: buildWeekPlan(routines ?? [], all, now),
    };
  }, [all, routines, range]);

  const prCount = prRecords?.length ?? 0;
  const workoutMilestone = nextWorkoutMilestone(all.length);
  const prMilestone = nextPrMilestone(prCount);
  const tiles = [
    {
      value: String(workoutMilestone.remaining),
      label: `workouts to your ${workoutMilestone.target}th`,
    },
    ...(prCount > 0
      ? [{ value: String(prMilestone.remaining), label: `PRs to reach ${prMilestone.target}` }]
      : []),
    ...(progress.weeks > 0
      ? [
          {
            value: String(progress.weeks),
            label: progress.weeks === 1 ? "week on plan" : "weeks on plan in a row",
          },
        ]
      : []),
  ];

  const visibleSuggestions = suggestionsExpanded
    ? pendingSuggestions
    : pendingSuggestions.slice(0, DEFAULT_VISIBLE_SUGGESTIONS);
  const hiddenSuggestionsCount = pendingSuggestions.length - DEFAULT_VISIBLE_SUGGESTIONS;

  return (
    <div className="flex flex-col gap-6 px-4 pt-6 pb-8">
      <PageHeader eyebrow="Overview">
        {hasWorkouts ? (
          <>
            <h1 className="text-2xl leading-tight font-extrabold">
              {spanLead(progress.span)}
              {headlineText(all.length, prCount)}
            </h1>
            {progress.win && (
              <p className="text-sm leading-snug text-muted-foreground">{progress.win}</p>
            )}
          </>
        ) : (
          <p className="text-lg leading-snug font-semibold">
            Your progress will build up here as you log workouts.
          </p>
        )}
      </PageHeader>

      {hasWorkouts && (
        <>
          <RangeSwitch value={range} onChange={setRange} />

          {progress.rangeWorkouts.length > 0 && (
            <MuscleChangePanel
              intensity={progress.intensity}
              changes={progress.changes}
              range={range}
            />
          )}

          <ThenAndNow gains={progress.gains} range={range} />
        </>
      )}

      {hasWorkouts && pendingSuggestions.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Ready to go up</h2>
          <div className="flex flex-col gap-2">
            {visibleSuggestions.map(({ routine, exerciseId, exerciseName, suggestion }) => (
              <div
                key={`${routine.id}-${exerciseId}`}
                className="rounded-2xl border border-border bg-card p-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{exerciseName}</p>
                    <p className="truncate text-xs text-muted-foreground">{routine.name}</p>
                  </div>
                  <p className="shrink-0 text-xs font-semibold text-success">
                    {describeProposedValue(suggestion)}
                  </p>
                </div>
                {describeSuggestionEvidence(suggestion) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {describeSuggestionEvidence(suggestion)}
                  </p>
                )}
                <LoadAdviceText advice={adviceForSuggestion(suggestion, routines ?? [])} />
                <div className="mt-2.5 flex gap-2">
                  <button
                    onClick={() => handleDismissSuggestion(routine, suggestion)}
                    className="flex-1 rounded-lg border border-border py-1.5 text-xs font-medium active:opacity-70"
                  >
                    Not now
                  </button>
                  <button
                    onClick={() => handleAcceptSuggestion(routine, suggestion)}
                    className="flex-1 rounded-lg bg-primary py-1.5 text-xs font-medium text-primary-foreground active:opacity-90"
                  >
                    Update
                  </button>
                </div>
              </div>
            ))}
          </div>
          {hiddenSuggestionsCount > 0 && (
            <button
              onClick={() => setSuggestionsExpanded((expanded) => !expanded)}
              className="mt-2 text-xs font-medium text-primary active:opacity-70"
            >
              {suggestionsExpanded ? "Show less" : `+${hiddenSuggestionsCount} more`}
            </button>
          )}
        </section>
      )}

      {hasWorkouts && <MilestoneTiles tiles={tiles} />}

      {hasWorkouts && progress.plan && <TodayDock plan={progress.plan} />}

      <AlertDialog
        open={!!activeRoutineUpdate}
        onOpenChange={(open) => !open && resolveActiveRoutineUpdate([])}
      >
        {activeRoutineUpdate && (
          <UpdateOtherRoutinesDialog
            exerciseName={
              getExercise(activeRoutineUpdate.suggestion.exerciseId)?.name ??
              activeRoutineUpdate.suggestion.exerciseId
            }
            suggestion={activeRoutineUpdate.suggestion}
            options={findOtherRoutinesForExercise(
              activeRoutineUpdate.suggestion.exerciseId,
              activeRoutineUpdate.sourceRoutineId,
              routines ?? [],
              lastUsedByRoutine,
            )}
            shared={findSharedPairExercises(activeRoutineUpdate.suggestion, routines ?? [])}
            onResolve={resolveActiveRoutineUpdate}
          />
        )}
      </AlertDialog>
    </div>
  );
}
