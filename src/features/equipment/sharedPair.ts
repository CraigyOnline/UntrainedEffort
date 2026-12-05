import { withProgressionSuggestionApplied } from "@/features/workout/workoutHelpers";
import type { Routine, RoutineExercise } from "@/lib/db";
import { getEquipment, loadableSteps, type EquipmentConfig } from "@/lib/equipment";
import { getExercise } from "@/lib/exercises";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";

/** A different dumbbell exercise, in some routine, sitting on the same pair
 *  (same weight) as the one a suggestion is about. */
export interface SharedPairOption {
  /** `${routineId}:${exerciseId}`, unique across the list. */
  key: string;
  routine: Routine;
  exerciseId: string;
  exerciseName: string;
  currentWeight: number;
  currentReps: number;
}

export interface SharedPairInfo {
  pairName: string;
  options: SharedPairOption[];
}

const sameKg = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Other dumbbell exercises that ride on the same pair as an accepted
 * weight change. Once the pair is rebuilt they are at the new weight
 * whether or not their own targets say so, so the person is offered the
 * chance to move them. Null when the suggestion isn't a dumbbell weight
 * change, no pair is known for it, or nothing else shares it.
 */
export function findSharedPairExercises(
  suggestion: ProgressionSuggestion,
  allRoutines: readonly Routine[],
  equipment: EquipmentConfig = getEquipment(),
): SharedPairInfo | null {
  if (suggestion.kind === "add-reps") return null;
  if (getExercise(suggestion.exerciseId)?.equipment !== "Dumbbell") return null;
  const steps = loadableSteps(equipment, suggestion.currentWeight);
  if (!steps) return null;

  const options: SharedPairOption[] = [];
  for (const routine of allRoutines) {
    if (routine.id == null) continue;
    for (const e of routine.exercises) {
      if (e.exerciseId === suggestion.exerciseId) continue; // the other-routines list covers it
      const exercise = getExercise(e.exerciseId);
      if (exercise?.equipment !== "Dumbbell") continue;
      const target = e.sets[0];
      if (!target?.targetWeight || !target.targetReps) continue;
      if (!sameKg(target.targetWeight, suggestion.currentWeight)) continue;
      options.push({
        key: `${routine.id}:${e.exerciseId}`,
        routine,
        exerciseId: e.exerciseId,
        exerciseName: exercise.name,
        currentWeight: target.targetWeight,
        currentReps: target.targetReps,
      });
    }
  }
  return options.length > 0 ? { pairName: steps.pair.name, options } : null;
}

/** Moves one exercise's sets that sit at `fromKg` to `toKg`, leaving reps
 *  and any other sets alone. A suggestion still pending against the old
 *  weight is dropped, since it no longer describes anything real. */
export function withSharedPairWeightApplied(
  exercises: RoutineExercise[],
  exerciseId: string,
  fromKg: number,
  toKg: number,
): RoutineExercise[] {
  return exercises.map((e) =>
    e.exerciseId === exerciseId
      ? {
          ...e,
          sets: e.sets.map((s) =>
            s.targetWeight !== undefined && sameKg(s.targetWeight, fromKg)
              ? { ...s, targetWeight: toKg }
              : s,
          ),
          pendingSuggestion: undefined,
        }
      : e,
  );
}

/**
 * The new exercise lists for every routine touched by the follow-up
 * dialog: the same exercise copied into other routines, and other
 * exercises moved along with the shared pair. Merged per routine so a
 * routine in both lists is written once from one consistent copy.
 */
export function followUpUpdates(
  routines: readonly Routine[],
  suggestion: ProgressionSuggestion,
  selectedRoutineIds: readonly number[],
  selectedShared: readonly SharedPairOption[],
): Map<number, RoutineExercise[]> {
  const updated = new Map<number, RoutineExercise[]>();
  const current = (routine: Routine) => updated.get(routine.id as number) ?? routine.exercises;

  for (const routineId of selectedRoutineIds) {
    const routine = routines.find((r) => r.id === routineId);
    if (!routine || routine.id == null) continue;
    updated.set(routine.id, withProgressionSuggestionApplied(current(routine), suggestion));
  }
  for (const option of selectedShared) {
    const routine = routines.find((r) => r.id === option.routine.id);
    if (!routine || routine.id == null) continue;
    updated.set(
      routine.id,
      withSharedPairWeightApplied(
        current(routine),
        option.exerciseId,
        suggestion.currentWeight,
        suggestion.proposedWeight,
      ),
    );
  }
  return updated;
}
