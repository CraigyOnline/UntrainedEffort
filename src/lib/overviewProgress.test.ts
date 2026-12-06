import { describe, expect, it } from "vitest";
import type { Routine, Workout } from "@/lib/db";
import {
  computeLiftGains,
  computeMuscleChanges,
  headlineText,
  nextMilestone,
  spanLead,
  trainingSpan,
  weeksOnPlan,
  winLine,
  workoutsInRange,
} from "@/lib/overviewProgress";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 5, 19).getTime(); // Sat 5 Dec 2026

function workout(
  daysAgo: number,
  exerciseId: string,
  weight: number,
  extra: Partial<Workout> = {},
): Workout {
  const t = NOW - daysAgo * DAY;
  return {
    id: Math.round(t / 1000),
    name: "w",
    startedAt: t,
    endedAt: t + 3_000_000,
    durationSec: 3000,
    exercises: [
      {
        exerciseId,
        sets: [1, 2, 3].map(() => ({ weight, reps: 10, completed: true })),
      },
    ],
    ...extra,
  };
}

describe("computeLiftGains", () => {
  it("compares the first and latest top weight in the range", () => {
    const ws = [
      workout(80, "db-shoulder-press", 10),
      workout(50, "db-shoulder-press", 10),
      workout(20, "db-shoulder-press", 11.5),
      workout(2, "db-shoulder-press", 11.5),
    ];
    const [gain] = computeLiftGains(ws, "all", NOW);
    expect(gain).toMatchObject({ then: 10, now: 11.5, pct: 15 });
    expect(gain.series).toEqual([10, 10, 11.5, 11.5]);
  });

  it("limits the baseline to the chosen range", () => {
    const ws = [
      workout(80, "db-shoulder-press", 7.5),
      workout(20, "db-shoulder-press", 10),
      workout(2, "db-shoulder-press", 11.5),
    ];
    expect(computeLiftGains(ws, "30d", NOW)[0]).toMatchObject({ then: 10, now: 11.5, pct: 15 });
    expect(computeLiftGains(ws, "all", NOW)[0]).toMatchObject({ then: 7.5, now: 11.5, pct: 53 });
  });

  it("ignores lifts that haven't moved or have a single session", () => {
    const ws = [
      workout(20, "db-shoulder-press", 10),
      workout(2, "db-shoulder-press", 10),
      workout(2, "bench-press", 40),
    ];
    expect(computeLiftGains(ws, "30d", NOW)).toEqual([]);
  });

  it("orders by biggest percentage and honours the limit", () => {
    const ws = [
      workout(20, "db-shoulder-press", 10),
      workout(2, "db-shoulder-press", 11.5),
      workout(20, "bench-press", 40),
      workout(2, "bench-press", 60),
    ];
    const gains = computeLiftGains(ws, "30d", NOW, 1);
    expect(gains).toHaveLength(1);
    expect(gains[0].exerciseId).toBe("bench-press");
  });
});

describe("computeMuscleChanges", () => {
  it("compares the range with the equal range before it", () => {
    const ws = [
      workout(10, "bench-press", 40), // current 30 days
      workout(12, "bench-press", 40),
      workout(40, "bench-press", 40), // the 30 days before
    ];
    const chest = computeMuscleChanges(ws, "30d", NOW).find((m) => m.muscle === "Chest")!;
    expect(chest.score).toBe(6);
    expect(chest.previous).toBe(3);
    expect(chest.changePct).toBe(100);
  });

  it("has no change figure with nothing earlier, or for all time", () => {
    const ws = [workout(10, "bench-press", 40)];
    expect(
      computeMuscleChanges(ws, "30d", NOW).find((m) => m.muscle === "Chest")!.changePct,
    ).toBeNull();
    expect(
      computeMuscleChanges(ws, "all", NOW).find((m) => m.muscle === "Chest")!.changePct,
    ).toBeNull();
  });
});

describe("workoutsInRange", () => {
  it("keeps only workouts inside the range", () => {
    const ws = [workout(5, "bench-press", 40), workout(45, "bench-press", 40)];
    expect(workoutsInRange(ws, "30d", NOW)).toHaveLength(1);
    expect(workoutsInRange(ws, "all", NOW)).toHaveLength(2);
  });
});

describe("nextMilestone", () => {
  it("finds the next round number", () => {
    expect(nextMilestone(98, [10, 25, 50, 100, 150])).toEqual({ target: 100, remaining: 2 });
    expect(nextMilestone(100, [10, 25, 50, 100, 150])).toEqual({ target: 150, remaining: 50 });
    expect(nextMilestone(2100, [10, 25, 50, 100, 150])).toEqual({ target: 2500, remaining: 400 });
  });
});

describe("trainingSpan and headline copy", () => {
  it("counts whole months and weeks since the first workout", () => {
    expect(trainingSpan([workout(125, "bench-press", 40)], NOW)).toEqual({ months: 4, weeks: 17 });
    expect(trainingSpan([], NOW)).toBeNull();
  });

  it("writes the headline", () => {
    expect(spanLead({ months: 4, weeks: 17 }) + headlineText(98, 143)).toBe(
      "4 months in, 98 workouts, 143 PRs.",
    );
    expect(spanLead({ months: 0, weeks: 2 }) + headlineText(1, 0)).toBe("2 weeks in, 1 workout.");
    expect(spanLead({ months: 0, weeks: 0 }) + headlineText(1, 1)).toBe("1 workout, 1 PR.");
  });
});

describe("winLine", () => {
  const gain = {
    exerciseId: "x",
    name: "Dumbbell Shoulder Press",
    then: 10,
    now: 11.5,
    thenAt: 0,
    pct: 15,
    series: [],
  };

  it("combines the best gain and the streak", () => {
    expect(winLine([gain], 11)).toBe(
      "Your dumbbell shoulder press is up 15% in a month, and you've hit your plan 11 weeks running.",
    );
  });

  it("says only what's true", () => {
    expect(winLine([gain], 1)).toBe("Your dumbbell shoulder press is up 15% in a month.");
    expect(winLine([], 4)).toBe("You've hit your plan 4 weeks running.");
    expect(winLine([{ ...gain, pct: 2 }], 0)).toBeNull();
  });
});

describe("weeksOnPlan", () => {
  const names = ["Monday - A", "Tuesday - B", "Wednesday - C"];
  const routines: Routine[] = names.map((name, i) => ({
    id: i + 1,
    name,
    exercises: [],
    createdAt: 0,
    sortOrder: i,
  }));
  const monday = (weeksBack: number) =>
    new Date(2026, 11, 7 - 7 * (weeksBack + 1) + 0, 18).getTime();

  function week(weeksBack: number, skip: number[] = []): Workout[] {
    return [0, 1, 2]
      .filter((i) => !skip.includes(i))
      .map((i) => ({
        id: weeksBack * 10 + i,
        routineId: i + 1,
        name: names[i],
        startedAt: monday(weeksBack) + i * DAY,
        endedAt: monday(weeksBack) + i * DAY + 1000,
        durationSec: 1000,
        exercises: [],
      }));
  }

  it("counts consecutive complete weeks, this week included when done", () => {
    const ws = [...week(0), ...week(1), ...week(2), ...week(4)];
    expect(weeksOnPlan(routines, ws, NOW)).toBe(3);
  });

  it("doesn't let an unfinished current week break the run", () => {
    const ws = [...week(0, [2]), ...week(1), ...week(2)];
    expect(weeksOnPlan(routines, ws, NOW)).toBe(2);
  });

  it("is zero without weekday-named routines", () => {
    const plain: Routine[] = [{ id: 1, name: "Upper", exercises: [], createdAt: 0 }];
    expect(weeksOnPlan(plain, [], NOW)).toBe(0);
  });
});
