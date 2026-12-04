import { describe, expect, it } from "vitest";
import {
  equipmentEntryCount,
  isBackupPayload,
  remapRoutineId,
  routineFingerprint,
  sanitizeWeighIns,
  splitNewWorkouts,
  workoutFingerprint,
} from "@/lib/backup";

function validPayload() {
  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    routines: [],
    workouts: [],
    prHistory: [],
    exerciseSettings: [],
    customExercises: [],
  };
}

describe("isBackupPayload", () => {
  it("accepts a well-formed payload", () => {
    expect(isBackupPayload(validPayload())).toBe(true);
  });

  it("accepts a payload with exerciseSettings omitted (pre-field backups)", () => {
    const { exerciseSettings: _exerciseSettings, ...rest } = validPayload();
    expect(isBackupPayload(rest)).toBe(true);
  });

  it("rejects a payload where exerciseSettings is present but not an array", () => {
    expect(isBackupPayload({ ...validPayload(), exerciseSettings: "nope" })).toBe(false);
  });

  it("accepts a payload with customExercises omitted (pre-field backups)", () => {
    const { customExercises: _customExercises, ...rest } = validPayload();
    expect(isBackupPayload(rest)).toBe(true);
  });

  it("rejects a payload where customExercises is present but not an array", () => {
    expect(isBackupPayload({ ...validPayload(), customExercises: "nope" })).toBe(false);
  });

  it("rejects a payload missing a required array field", () => {
    const { routines: _routines, ...rest } = validPayload();
    expect(isBackupPayload(rest)).toBe(false);
  });

  it("rejects a payload where a required field is the wrong type", () => {
    expect(isBackupPayload({ ...validPayload(), workouts: "not an array" })).toBe(false);
    expect(isBackupPayload({ ...validPayload(), schemaVersion: "1" })).toBe(false);
  });

  it("rejects non-object input", () => {
    expect(isBackupPayload(null)).toBe(false);
    expect(isBackupPayload(undefined)).toBe(false);
    expect(isBackupPayload("a backup")).toBe(false);
    expect(isBackupPayload(42)).toBe(false);
    expect(isBackupPayload([])).toBe(false);
  });

  it("accepts a payload carrying extra unrecognized fields", () => {
    expect(isBackupPayload({ ...validPayload(), futureField: "whatever" })).toBe(true);
  });
});

describe("remapRoutineId", () => {
  it("leaves an already-absent routineId as undefined", () => {
    expect(remapRoutineId(undefined, new Map())).toBeUndefined();
  });

  it("translates an old routine id to its newly-assigned id", () => {
    const idMap = new Map([[3, 7]]);
    expect(remapRoutineId(3, idMap)).toBe(7);
  });

  it("clears a routineId that has no entry in the map", () => {
    // e.g. the workout's routine wasn't part of this import.
    const idMap = new Map([[1, 5]]);
    expect(remapRoutineId(3, idMap)).toBeUndefined();
  });

  it("clears every routineId when the map is empty", () => {
    // e.g. "Routines" wasn't a selected import category at all, so there
    // is nothing a source routineId could correctly translate to.
    expect(remapRoutineId(3, new Map())).toBeUndefined();
  });
});

describe("workoutFingerprint", () => {
  it("is the same for the same session and differs when any part differs", () => {
    const a = { startedAt: 1000, name: "Monday", durationSec: 3000 };
    expect(workoutFingerprint(a)).toBe(workoutFingerprint({ ...a }));
    expect(workoutFingerprint(a)).not.toBe(workoutFingerprint({ ...a, startedAt: 1001 }));
    expect(workoutFingerprint(a)).not.toBe(workoutFingerprint({ ...a, name: "Tuesday" }));
    expect(workoutFingerprint(a)).not.toBe(workoutFingerprint({ ...a, durationSec: 3001 }));
  });
});

describe("splitNewWorkouts", () => {
  const mon = { startedAt: 1000, name: "Monday", durationSec: 3000 };
  const tue = { startedAt: 2000, name: "Tuesday", durationSec: 2000 };
  const wed = { startedAt: 3000, name: "Wednesday", durationSec: 3300 };

  it("skips sessions already in the app", () => {
    const { fresh, skipped } = splitNewWorkouts([mon, tue], [mon, tue, wed]);
    expect(fresh).toEqual([wed]);
    expect(skipped).toBe(2);
  });

  it("skips repeats within the file itself", () => {
    const { fresh, skipped } = splitNewWorkouts([], [mon, { ...mon }, tue, { ...mon }]);
    expect(fresh).toEqual([mon, tue]);
    expect(skipped).toBe(2);
  });

  it("imports everything into an empty app", () => {
    const { fresh, skipped } = splitNewWorkouts([], [mon, tue, wed]);
    expect(fresh).toHaveLength(3);
    expect(skipped).toBe(0);
  });
});

describe("routineFingerprint", () => {
  const sets = [{ targetWeight: 20.5, targetReps: 12 }];
  const base = { name: "Wednesday", exercises: [{ exerciseId: "goblet-squat", sets }] };

  it("ignores saved progression state and pending suggestions", () => {
    const withState = {
      name: "Wednesday",
      exercises: [
        {
          exerciseId: "goblet-squat",
          sets,
          progressionState: { weight: 18, repFloor: 10, lastPromptedReps: 12, lastPromptedAt: 1 },
        },
      ],
    };
    expect(routineFingerprint(withState)).toBe(routineFingerprint(base));
  });

  it("differs when the plan differs", () => {
    const heavier = {
      ...base,
      exercises: [{ exerciseId: "goblet-squat", sets: [{ targetWeight: 22.5, targetReps: 12 }] }],
    };
    expect(routineFingerprint(heavier)).not.toBe(routineFingerprint(base));
    expect(routineFingerprint({ ...base, name: "Thursday" })).not.toBe(routineFingerprint(base));
  });
});

describe("weigh-ins and equipment in a backup", () => {
  it("accepts files with or without the new fields", () => {
    expect(isBackupPayload(validPayload())).toBe(true);
    expect(
      isBackupPayload({
        ...validPayload(),
        weighIns: [{ at: 1, kg: 73, source: "health-connect" }],
        equipment: { handles: [], plates: [], pairs: [] },
      }),
    ).toBe(true);
  });

  it("rejects malformed new fields", () => {
    expect(isBackupPayload({ ...validPayload(), weighIns: "nope" })).toBe(false);
    expect(isBackupPayload({ ...validPayload(), equipment: "nope" })).toBe(false);
    expect(isBackupPayload({ ...validPayload(), equipment: null })).toBe(false);
  });

  it("keeps only usable weigh-ins", () => {
    expect(
      sanitizeWeighIns([
        { at: 1000, kg: 73.2, source: "health-connect" },
        { at: "x", kg: 70 },
        { at: 2000, kg: -5 },
        null,
      ]),
    ).toEqual([{ at: 1000, kg: 73.2, source: "health-connect" }]);
    expect(sanitizeWeighIns(undefined)).toEqual([]);
  });

  it("counts equipment entries and treats junk as empty", () => {
    expect(equipmentEntryCount(undefined)).toBe(0);
    expect(
      equipmentEntryCount({
        handles: [{ id: "h", label: "H", weightKg: 1.5, count: 2 }],
        plates: [{ weightKg: 5, count: 4 }],
        pairs: [],
      }),
    ).toBe(2);
  });
});
