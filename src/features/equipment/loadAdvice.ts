import type { Routine } from "@/lib/db";
import { COMFORTABLE_STEP_KG, describeUnlock, stepHint } from "@/lib/equipmentHints";
import {
  describePlan,
  getEquipment,
  loadableSteps,
  pairWeightKg,
  planLoad,
  roundKg,
  type EquipmentConfig,
} from "@/lib/equipment";
import { getExercise } from "@/lib/exercises";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";

export interface LoadAdvice {
  pairName: string;
  /** What to do to the dumbbells, e.g. "Heavy dumbbells: add 2.5 kg to each end." */
  instruction: string;
  /** Other dumbbell exercises currently at the same weight, so they sit on
   *  the same pair and will feel the change too. */
  sharedWith: string[];
  /** For a big jump up: what would allow a smaller step. */
  unlockNotes: string[];
}

function plateList(plates: number[]): string {
  return plates.length === 0 ? "handle only" : `${plates.join(" + ")} kg on each end`;
}

/**
 * How to physically get from the current dumbbell weight to the one a
 * suggestion proposes, and which other exercises ride on the same pair.
 * Null when the suggestion isn't a dumbbell weight change, no pair is
 * known for it, or the proposed weight can't be built.
 */
export function adviceForSuggestion(
  suggestion: ProgressionSuggestion,
  routines: readonly Routine[] = [],
  equipment: EquipmentConfig = getEquipment(),
): LoadAdvice | null {
  if (suggestion.kind === "add-reps") return null;
  if (getExercise(suggestion.exerciseId)?.equipment !== "Dumbbell") return null;

  const steps = loadableSteps(equipment, suggestion.currentWeight);
  if (!steps) return null;
  const { pair } = steps;
  const plan = planLoad(equipment, pair.id, suggestion.proposedWeight);
  if (!plan) return null;

  // If the equipment screen doesn't match what the person is lifting (they
  // rebuilt the pair since), a "change from here" wouldn't be right — give
  // the whole build instead.
  const configured = pairWeightKg(equipment, pair);
  const inSync = configured !== undefined && Math.abs(configured - suggestion.currentWeight) < 1e-6;
  const instruction = inSync
    ? `${pair.name} dumbbells: ${describePlan(plan).toLowerCase()} (${plateList(plan.platesPerEnd)}).`
    : `${pair.name} dumbbells: ${plateList(plan.platesPerEnd)} for ${roundKg(suggestion.proposedWeight)} kg.`;

  const names = new Set<string>();
  for (const routine of routines) {
    for (const e of routine.exercises) {
      if (e.exerciseId === suggestion.exerciseId) continue;
      if (getExercise(e.exerciseId)?.equipment !== "Dumbbell") continue;
      if (Math.abs((e.sets[0]?.targetWeight ?? 0) - suggestion.currentWeight) > 1e-6) continue;
      names.add(getExercise(e.exerciseId)?.name ?? e.exerciseId);
    }
  }
  const bigJump =
    suggestion.kind === "add-weight" &&
    suggestion.proposedWeight - suggestion.currentWeight > COMFORTABLE_STEP_KG + 1e-6;
  const unlockNotes = bigJump
    ? (stepHint(equipment, pair.id)?.options ?? []).map(describeUnlock)
    : [];
  return { pairName: pair.name, instruction, sharedWith: [...names].sort(), unlockNotes };
}
