import { describe, expect, it } from "vitest";
import {
  findSharedPairExercises,
  followUpUpdates,
  withSharedPairWeightApplied,
} from "@/features/equipment/sharedPair";
import type { Routine, RoutineExercise } from "@/lib/db";
import type { EquipmentConfig } from "@/lib/equipment";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";

const equipment: EquipmentConfig = {
  handles: [
    { id: "h14", label: '14" handle', weightKg: 1.5, count: 4 },
    { id: "h16", label: '16" handle', weightKg: 2, count: 2 },
  ],
  plates: [
    { weightKg: 5, count: 8 },
    { weightKg: 2.5, count: 8 },
    { weightKg: 1.25, count: 8 },
    { weightKg: 0.5, count: 8 },
  ],
  pairs: [
    { id: "light", name: "Light", handleId: "h14", platesPerEnd: [1.25, 0.5] },
    { id: "medium", name: "Medium", handleId: "h14", platesPerEnd: [5] },
    { id: "heavy", name: "Heavy", handleId: "h16", platesPerEnd: [5, 2.5, 1.25, 0.5] },
  ],
};

function entry(exerciseId: string, weight: number, reps = 10): RoutineExercise {
  return {
    exerciseId,
    sets: [
      { targetWeight: weight, targetReps: reps },
      { targetWeight: weight, targetReps: reps },
    ],
  };
}

function routine(id: number, exercises: RoutineExercise[]): Routine {
  return { id, name: `Routine ${id}`, createdAt: 0, exercises };
}

const suggestion: ProgressionSuggestion = {
  exerciseId: "db-row",
  kind: "add-weight",
  currentWeight: 20.5,
  currentReps: 10,
  proposedWeight: 22,
  proposedReps: 10,
  nextState: { weight: 22, repFloor: 10, lastPromptedReps: 10, lastPromptedAt: 0 },
};

describe("findSharedPairExercises", () => {
  it("finds other dumbbell exercises at the same weight, in any routine", () => {
    const routines = [
      routine(1, [entry("db-row", 20.5), entry("goblet-squat", 20.5), entry("bench-press", 20.5)]),
      routine(2, [
        entry("db-row", 20.5),
        entry("db-bench-press", 20.5),
        entry("goblet-squat", 11.5),
      ]),
    ];
    const info = findSharedPairExercises(suggestion, routines, equipment);
    expect(info?.pairName).toBe("Heavy");
    expect(info?.options.map((o) => o.key)).toEqual(["1:goblet-squat", "2:db-bench-press"]);
  });

  it("is null when nothing else shares the pair", () => {
    const routines = [routine(1, [entry("db-row", 20.5), entry("goblet-squat", 11.5)])];
    expect(findSharedPairExercises(suggestion, routines, equipment)).toBeNull();
  });

  it("is null for reps suggestions and non-dumbbell exercises", () => {
    const routines = [routine(1, [entry("db-row", 20.5), entry("goblet-squat", 20.5)])];
    expect(
      findSharedPairExercises({ ...suggestion, kind: "add-reps" }, routines, equipment),
    ).toBeNull();
    expect(
      findSharedPairExercises({ ...suggestion, exerciseId: "bench-press" }, routines, equipment),
    ).toBeNull();
  });

  it("is null when no pair is known for the weight", () => {
    const routines = [routine(1, [entry("db-row", 13.3), entry("goblet-squat", 13.3)])];
    expect(
      findSharedPairExercises({ ...suggestion, currentWeight: 13.3 }, routines, equipment),
    ).toBeNull();
  });
});

describe("withSharedPairWeightApplied", () => {
  it("moves matching sets only, keeping reps, and drops a stale pending suggestion", () => {
    const exercises: RoutineExercise[] = [
      {
        ...entry("goblet-squat", 20.5, 12),
        sets: [
          { targetWeight: 10, targetReps: 12 },
          { targetWeight: 20.5, targetReps: 12 },
        ],
        pendingSuggestion: suggestion,
      },
      entry("db-row", 20.5),
    ];
    const [squat, row] = withSharedPairWeightApplied(exercises, "goblet-squat", 20.5, 22);
    expect(squat.sets).toEqual([
      { targetWeight: 10, targetReps: 12 },
      { targetWeight: 22, targetReps: 12 },
    ]);
    expect(squat.pendingSuggestion).toBeUndefined();
    expect(row.sets[0].targetWeight).toBe(20.5);
  });
});

describe("followUpUpdates", () => {
  it("applies both kinds to a routine that has both, writing it once", () => {
    const routines = [
      routine(1, [entry("db-row", 20.5)]),
      routine(2, [entry("db-row", 20.5), entry("goblet-squat", 20.5)]),
    ];
    const info = findSharedPairExercises(suggestion, routines, equipment)!;
    const updates = followUpUpdates(routines, suggestion, [2], info.options);

    expect([...updates.keys()]).toEqual([2]);
    const [row, squat] = updates.get(2)!;
    expect(row.sets[0]).toMatchObject({ targetWeight: 22, targetReps: 10 });
    expect(row.progressionState).toEqual(suggestion.nextState);
    expect(squat.sets[0]).toMatchObject({ targetWeight: 22, targetReps: 10 });
  });

  it("changes nothing when nothing is selected", () => {
    const routines = [routine(1, [entry("db-row", 20.5), entry("goblet-squat", 20.5)])];
    expect(followUpUpdates(routines, suggestion, [], []).size).toBe(0);
  });
});
