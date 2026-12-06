import { describe, expect, it } from "vitest";
import type { Routine, Workout } from "@/lib/db";
import { buildWeekPlan, weekdayFromName } from "@/lib/weekPlan";

const NAMES = [
  "Monday - Lower body",
  "Tuesday - Rowing intervals and core",
  "Wednesday - Full body strength",
  "Thursday - Upper body push",
  "Friday - Active recovery",
];

const routines: Routine[] = NAMES.map((name, i) => ({
  id: i + 1,
  name,
  exercises: [],
  createdAt: 0,
  sortOrder: i,
}));

// Week of Monday 30 Nov 2026 (local time).
const day = (d: number, hour = 18) => new Date(2026, 10, 30 + d, hour).getTime();
const MON = 0;
const TUE = 1;
const WED = 2;
const THU = 3;
const FRI = 4;
const SAT = 5;
const SUN = 6;

function did(routineIndex: number | null, on: number): Workout {
  return {
    id: routineIndex ?? 99,
    routineId: routineIndex == null ? undefined : routineIndex + 1,
    name: routineIndex == null ? "Quick workout" : NAMES[routineIndex],
    startedAt: day(on),
    endedAt: day(on) + 3_600_000,
    durationSec: 3600,
    exercises: [],
  };
}

describe("weekdayFromName", () => {
  it("reads full and short weekday prefixes", () => {
    expect(weekdayFromName("Monday - Lower body")).toBe(0);
    expect(weekdayFromName("  tues rowing")).toBe(1);
    expect(weekdayFromName("Wed")).toBe(2);
    expect(weekdayFromName("Thurs push")).toBe(3);
    expect(weekdayFromName("Friday")).toBe(4);
    expect(weekdayFromName("Saturday long row")).toBe(5);
    expect(weekdayFromName("Sun")).toBe(6);
  });

  it("ignores names that don't start with a weekday", () => {
    expect(weekdayFromName("Upper body")).toBeNull();
    expect(weekdayFromName("Monster legs")).toBeNull();
    expect(weekdayFromName("Push day Monday")).toBeNull();
  });
});

describe("buildWeekPlan", () => {
  it("returns null when no routine is named for a weekday", () => {
    const plain: Routine[] = [{ id: 1, name: "Upper", exercises: [], createdAt: 0 }];
    expect(buildWeekPlan(plain, [], day(WED))).toBeNull();
  });

  it("makes today's routine next when it's not done", () => {
    const plan = buildWeekPlan(routines, [did(0, MON), did(1, TUE)], day(WED, 9))!;
    expect(plan.nextUp).toMatchObject({ reason: "today", weekday: WED });
    expect(plan.nextUp?.routine.name).toBe(NAMES[2]);
    expect(plan.done).toBe(2);
    expect(plan.planned).toBe(5);
    expect(plan.slots.map((s) => s.status)).toEqual([
      "done",
      "done",
      "today",
      "upcoming",
      "upcoming",
      "empty",
      "empty",
    ]);
  });

  it("prefers today's routine over an earlier missed one", () => {
    const plan = buildWeekPlan(routines, [did(1, TUE)], day(WED))!;
    expect(plan.nextUp).toMatchObject({ reason: "today", weekday: WED });
    expect(plan.slots[0].status).toBe("missed");
  });

  it("offers the missed day at the weekend", () => {
    const done = [did(0, MON), did(1, TUE), did(3, THU), did(4, FRI)];
    const plan = buildWeekPlan(routines, done, day(SAT))!;
    expect(plan.nextUp).toMatchObject({ reason: "missed", weekday: WED });
    expect(plan.complete).toBe(false);
  });

  it("fills the original slot when a missed day is made up at the weekend", () => {
    const done = [did(0, MON), did(1, TUE), did(3, THU), did(4, FRI), did(2, SAT)];
    const plan = buildWeekPlan(routines, done, day(SUN))!;
    expect(plan.slots[WED].status).toBe("done");
    expect(plan.slots[SAT].status).toBe("empty");
    expect(plan.complete).toBe(true);
  });

  it("points at Monday's routine once the week is complete", () => {
    const done = [0, 1, 2, 3, 4].map((i) => did(i, i));
    const plan = buildWeekPlan(routines, done, day(SAT))!;
    expect(plan.complete).toBe(true);
    expect(plan.nextUp).toMatchObject({ reason: "upcoming", weekday: MON });
  });

  it("points at tomorrow's routine when today's is done", () => {
    const plan = buildWeekPlan(routines, [did(0, MON), did(1, TUE)], day(TUE, 20))!;
    expect(plan.nextUp).toMatchObject({ reason: "upcoming", weekday: WED });
  });

  it("marks an unplanned workout as extra on its day", () => {
    const plan = buildWeekPlan(routines, [did(null, SAT)], day(SAT, 20))!;
    expect(plan.slots[SAT].status).toBe("extra");
  });

  it("ignores workouts from earlier weeks", () => {
    const lastWeek = { ...did(0, MON), startedAt: day(-7) };
    const plan = buildWeekPlan(routines, [lastWeek], day(TUE))!;
    expect(plan.done).toBe(0);
    expect(plan.slots[MON].status).toBe("missed");
  });
});
