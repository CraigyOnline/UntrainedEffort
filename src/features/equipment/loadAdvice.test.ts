import { describe, expect, it } from "vitest";
import { adviceForSuggestion } from "@/features/equipment/loadAdvice";
import type { Routine } from "@/lib/db";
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

function suggestion(
  exerciseId: string,
  kind: ProgressionSuggestion["kind"],
  currentWeight: number,
  proposedWeight: number,
): ProgressionSuggestion {
  return {
    exerciseId,
    kind,
    currentWeight,
    currentReps: 10,
    proposedWeight,
    proposedReps: 10,
    nextState: { weight: currentWeight, repFloor: 10, lastPromptedReps: 10, lastPromptedAt: 0 },
  };
}

function routine(exercises: Array<[string, number]>): Routine {
  return {
    id: 1,
    name: "R",
    createdAt: 0,
    exercises: exercises.map(([exerciseId, w]) => ({
      exerciseId,
      sets: [{ targetWeight: w, targetReps: 10 }],
    })),
  };
}

describe("adviceForSuggestion", () => {
  it("says what to add to each end", () => {
    const advice = adviceForSuggestion(suggestion("db-row", "add-weight", 20.5, 22), [], equipment);
    expect(advice?.pairName).toBe("Heavy");
    expect(advice?.instruction).toBe(
      "Heavy dumbbells: take 1.25 kg + 0.5 kg off each end, then add 2.5 kg to each end (5 + 2.5 + 2.5 kg on each end).",
    );
  });

  it("describes swapping plates when the step needs it", () => {
    const advice = adviceForSuggestion(
      suggestion("goblet-squat", "add-weight", 5, 6.5),
      [],
      equipment,
    );
    expect(advice?.instruction).toBe(
      "Light dumbbells: take 1.25 kg + 0.5 kg off each end, then add 2.5 kg to each end (2.5 kg on each end).",
    );
  });

  it("covers easing off too", () => {
    const advice = adviceForSuggestion(suggestion("db-row", "ease-off", 20.5, 19.5), [], equipment);
    expect(advice?.pairName).toBe("Heavy");
    expect(advice?.instruction).toMatch(/^Heavy dumbbells: /);
  });

  it("lists other dumbbell exercises on the same weight, not this one", () => {
    const routines = [
      routine([
        ["db-row", 20.5],
        ["goblet-squat", 20.5],
        ["bench-press", 20.5],
        ["db-bench-press", 11.5],
      ]),
    ];
    const advice = adviceForSuggestion(
      suggestion("db-row", "add-weight", 20.5, 22),
      routines,
      equipment,
    );
    expect(advice?.sharedWith).toEqual(["Goblet Squat"]);
  });

  it("gives the whole build when the equipment screen is out of date", () => {
    // Already lifting 22 kg, but the pair is still recorded at 20.5.
    const advice = adviceForSuggestion(suggestion("db-row", "add-weight", 22, 23), [], equipment);
    expect(advice?.instruction).toMatch(/for 23 kg/);
  });

  it("points at plates to buy when the step is a big jump", () => {
    const advice = adviceForSuggestion(
      suggestion("db-bench-press", "add-weight", 11.5, 16.5),
      [],
      equipment,
    );
    expect(advice?.unlockNotes[0]).toBe("Buy 4 × 1.25 kg plates to go up to 14 kg.");
    const small = adviceForSuggestion(suggestion("db-row", "add-weight", 20.5, 22), [], equipment);
    expect(small?.unlockNotes).toEqual([]);
  });

  it("is silent for reps suggestions, other equipment and unknown weights", () => {
    expect(
      adviceForSuggestion(suggestion("db-row", "add-reps", 20.5, 20.5), [], equipment),
    ).toBeNull();
    expect(
      adviceForSuggestion(suggestion("bench-press", "add-weight", 20, 22.5), [], equipment),
    ).toBeNull();
    expect(
      adviceForSuggestion(suggestion("db-row", "add-weight", 13.3, 15.8), [], equipment),
    ).toBeNull();
  });
});
