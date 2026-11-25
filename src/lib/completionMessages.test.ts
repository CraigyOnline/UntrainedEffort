// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getDb, type Workout } from "@/lib/db";
import {
  completionMessagePools,
  selectCompletionMessage,
  timeAwareMessages,
} from "@/lib/completionMessages";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

beforeEach(async () => {
  const db = getDb();
  await db.workouts.clear();
  await db.activeWorkout.clear();
  await db.routines.clear();
  await db.prHistory.clear();
  await db.exerciseSettings.clear();
  localStorage.clear();
});

type WorkoutInput = Omit<Workout, "id">;

function workoutInput(overrides: Partial<WorkoutInput> = {}): WorkoutInput {
  return {
    name: "Workout",
    startedAt: 0,
    endedAt: 0,
    durationSec: 0,
    exercises: [],
    ...overrides,
  };
}

/** Adds a workout to the fake db and returns it with its assigned id. */
async function seedWorkout(overrides: Partial<WorkoutInput> = {}): Promise<Workout> {
  const db = getDb();
  const input = workoutInput(overrides);
  const id = await db.workouts.add(input);
  return { ...input, id };
}

describe("selectCompletionMessage", () => {
  it("returns the PR message immediately, without consulting history", async () => {
    const justFinished = await seedWorkout({ startedAt: 1000, endedAt: 2000 });
    const result = await selectCompletionMessage(justFinished, true);
    expect(result).toEqual({ headline: "New Personal Best!", kind: "pr" });
  });

  it("falls back to the universal pool for a first-ever workout with no history", async () => {
    const justFinished = await seedWorkout({ startedAt: 1_000_000, endedAt: 1_001_000 });
    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("universal");
    expect(result.headline.length).toBeGreaterThan(0);
  });

  it("recognizes a 3-week consecutive streak", async () => {
    const base = 100_000 * WEEK_MS; // an arbitrary whole-week-aligned anchor
    await seedWorkout({ startedAt: base - 2 * WEEK_MS, endedAt: base - 2 * WEEK_MS });
    await seedWorkout({ startedAt: base - WEEK_MS, endedAt: base - WEEK_MS });
    const justFinished = await seedWorkout({ startedAt: base, endedAt: base });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("streak");
    expect(result.headline).toContain("3"); // the streak count itself
  });

  it("breaks the streak on a skipped week and falls through toward welcome-back", async () => {
    const base = 100_000 * WEEK_MS;
    // week N-2 has a workout, week N-1 is skipped, week N is justFinished —
    // not a consecutive streak, and the resulting 2-week gap since the
    // last workout reads as a genuine return.
    await seedWorkout({ startedAt: base - 2 * WEEK_MS, endedAt: base - 2 * WEEK_MS });
    const justFinished = await seedWorkout({ startedAt: base, endedAt: base });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("welcome-back");
  });

  it("recognizes 3+ workouts within the trailing week when there's no streak", async () => {
    const base = 200_000 * WEEK_MS;
    await seedWorkout({ startedAt: base - 2 * DAY_MS, endedAt: base - 2 * DAY_MS });
    await seedWorkout({ startedAt: base - DAY_MS, endedAt: base - DAY_MS });
    const justFinished = await seedWorkout({ startedAt: base, endedAt: base });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("weekly-frequency");
  });

  it("recognizes a return after a week or more away", async () => {
    const base = 300_000 * WEEK_MS;
    await seedWorkout({ startedAt: base - 10 * DAY_MS, endedAt: base - 10 * DAY_MS });
    const justFinished = await seedWorkout({ startedAt: base, endedAt: base });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("welcome-back");
  });

  it("recognizes the longest session of the calendar month", async () => {
    const monthStart = Date.UTC(2026, 7, 1); // Aug 2026
    await seedWorkout({
      startedAt: monthStart + 12 * DAY_MS,
      endedAt: monthStart + 12 * DAY_MS + 1000,
      durationSec: 1800,
    });
    const justFinished = await seedWorkout({
      startedAt: monthStart + 15 * DAY_MS,
      endedAt: monthStart + 15 * DAY_MS + 1000,
      durationSec: 3600, // longer than the earlier session this month
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("longest-session");
  });

  it("recognizes more total volume than the last comparable session", async () => {
    const prevMonthDay = Date.UTC(2026, 6, 30); // July 30 2026 — a different month
    await seedWorkout({
      startedAt: prevMonthDay,
      endedAt: prevMonthDay,
      exercises: [
        { exerciseId: "bench-press", sets: [{ weight: 10, reps: 5, completed: true }] }, // 50
      ],
    });
    const justFinished = await seedWorkout({
      startedAt: prevMonthDay + 4 * DAY_MS, // Aug 3 — different month, gap < a week
      endedAt: prevMonthDay + 4 * DAY_MS,
      exercises: [
        { exerciseId: "bench-press", sets: [{ weight: 20, reps: 5, completed: true }] }, // 100
      ],
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("more-volume");
  });

  /** Seeds one workout a week from day 0 through `lastDay` (inclusive of any
   *  multiple of 7 up to it), anchored so day 0 is the very first workout. */
  async function seedWeekly(anchor: number, lastDay: number) {
    const db = getDb();
    for (let day = 0; day <= lastDay; day += 7) {
      await db.workouts.add(
        workoutInput({ startedAt: anchor + day * DAY_MS, endedAt: anchor + day * DAY_MS }),
      );
    }
  }

  it("recognizes the three-month tenure milestone on the first session after crossing it", async () => {
    const anchor = 400_000 * WEEK_MS;
    await seedWeekly(anchor, 84);
    // Day 91 is the three-month mark: the previous session (day 89) is before
    // it and the one just finished (day 92) is after it.
    await seedWorkout({ startedAt: anchor + 89 * DAY_MS, endedAt: anchor + 89 * DAY_MS });
    const justFinished = await seedWorkout({
      startedAt: anchor + 92 * DAY_MS,
      endedAt: anchor + 92 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("tenure");
  });

  it("names the real number of months at a later milestone", async () => {
    const anchor = 410_000 * WEEK_MS;
    await seedWeekly(anchor, 119);
    // Day 122 is the four-month mark; the previous session is still before it.
    const justFinished = await seedWorkout({
      startedAt: anchor + 123 * DAY_MS,
      endedAt: anchor + 123 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("tenure");
    expect(result.headline).toContain("Four months");
  });

  it("does not repeat the tenure line on the sessions between milestones", async () => {
    const anchor = 420_000 * WEEK_MS;
    await seedWeekly(anchor, 91);
    // Both the previous session (day 95) and this one (day 98) are past the
    // three-month mark and well short of four months — no milestone crossed.
    await seedWorkout({ startedAt: anchor + 95 * DAY_MS, endedAt: anchor + 95 * DAY_MS });
    const justFinished = await seedWorkout({
      startedAt: anchor + 98 * DAY_MS,
      endedAt: anchor + 98 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).not.toBe("tenure");
  });

  it("recognizes a full year with the year wording", async () => {
    const anchor = 430_000 * WEEK_MS;
    await seedWeekly(anchor, 364);
    const justFinished = await seedWorkout({
      startedAt: anchor + 366 * DAY_MS,
      endedAt: anchor + 366 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("tenure");
    expect(result.headline).toContain("A year");
  });

  it("prefers welcome-back over tenure when there's a real gap since the last workout", async () => {
    const anchor = 500_000 * WEEK_MS;
    const tenureDays = 100;
    // Nearest prior workout lands 10 days before justFinished — comfortably
    // past the "no active gap" week-long window tenure requires.
    for (let day = 0; day <= tenureDays - 10; day += 10) {
      await getDb().workouts.add(
        workoutInput({ startedAt: anchor + day * DAY_MS, endedAt: anchor + day * DAY_MS }),
      );
    }
    const justFinished = await seedWorkout({
      startedAt: anchor + tenureDays * DAY_MS,
      endedAt: anchor + tenureDays * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("welcome-back");
  });

  it("recognizes the 25th workout overall", async () => {
    const base = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 24; day += 1) {
      await seedWorkout({ startedAt: base + day * DAY_MS, endedAt: base + day * DAY_MS });
    }
    const justFinished = await seedWorkout({
      startedAt: base + 24 * DAY_MS,
      endedAt: base + 24 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("workout-count");
    expect(result.headline).toContain("25");
  });

  it("recognizes the 10th time through a routine, without its weekday prefix", async () => {
    const base = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 9; i += 1) {
      await seedWorkout({
        startedAt: base + i * 5 * DAY_MS,
        endedAt: base + i * 5 * DAY_MS,
        routineId: 7,
      });
    }
    const justFinished = await seedWorkout({
      name: "Monday - Upper body pull",
      startedAt: base + 9 * 5 * DAY_MS,
      endedAt: base + 9 * 5 * DAY_MS,
      routineId: 7,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("routine-count");
    expect(result.headline).toContain("Upper body pull");
    expect(result.headline).not.toContain("Monday");
  });

  it("recognizes the 10th workout of the calendar month", async () => {
    const monthStart = Date.UTC(2026, 7, 1); // Aug 2026
    for (let day = 0; day < 9; day += 1) {
      await seedWorkout({
        startedAt: monthStart + day * DAY_MS,
        endedAt: monthStart + day * DAY_MS,
      });
    }
    const justFinished = await seedWorkout({
      startedAt: monthStart + 9 * DAY_MS,
      endedAt: monthStart + 9 * DAY_MS,
    });

    const result = await selectCompletionMessage(justFinished, false);
    expect(result.kind).toBe("monthly-count");
    expect(result.headline).toContain("10");
  });

  it("never shows the same kind of message twice in a row when several apply", async () => {
    // Daily workouts across four weeks: both a streak and 3+ sessions this
    // week apply on every call, so the kind has to alternate between them.
    const base = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 21; day += 1) {
      await seedWorkout({ startedAt: base + day * DAY_MS, endedAt: base + day * DAY_MS });
    }
    const justFinished = await seedWorkout({
      startedAt: base + 21 * DAY_MS,
      endedAt: base + 21 * DAY_MS,
    });

    const kinds: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      kinds.push((await selectCompletionMessage(justFinished, false)).kind);
    }
    for (let i = 1; i < kinds.length; i += 1) {
      expect(kinds[i]).not.toBe(kinds[i - 1]);
    }
    expect(new Set(kinds)).toEqual(new Set(["streak", "weekly-frequency"]));
  });

  it("doesn't repeat a recent headline from the universal pool", async () => {
    const justFinished = await seedWorkout({ startedAt: 1_000_000, endedAt: 1_001_000 });

    const headlines: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      headlines.push((await selectCompletionMessage(justFinished, false)).headline);
    }
    for (let i = 1; i < headlines.length; i += 1) {
      expect(headlines.slice(Math.max(0, i - 15), i)).not.toContain(headlines[i]);
    }
  });

  it("adds time-of-day and day-of-week lines to the universal pool", () => {
    const tuesdayMorning = new Date(2026, 0, 6, 7, 30).getTime();
    const tuesdayEvening = new Date(2026, 0, 6, 19, 0).getTime();
    expect(timeAwareMessages(tuesdayMorning)).toEqual(completionMessagePools.morning);
    expect(timeAwareMessages(tuesdayEvening)).toEqual(completionMessagePools.evening);

    const mondayAfternoon = new Date(2026, 0, 5, 12, 0).getTime();
    expect(timeAwareMessages(mondayAfternoon)).toEqual([
      ...completionMessagePools.afternoon,
      ...completionMessagePools.monday,
    ]);

    const saturdayLate = new Date(2026, 0, 3, 23, 30).getTime();
    expect(timeAwareMessages(saturdayLate)).toEqual([
      ...completionMessagePools.late,
      ...completionMessagePools.weekend,
    ]);
  });

  it("has no empty or duplicated lines in any fixed message pool", () => {
    for (const [name, pool] of Object.entries(completionMessagePools)) {
      expect(pool.length, name).toBeGreaterThan(0);
      expect(new Set(pool).size, `${name} has duplicates`).toBe(pool.length);
    }
  });
});
