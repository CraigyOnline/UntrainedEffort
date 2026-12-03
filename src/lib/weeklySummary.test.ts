// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { WeighIn, Workout, WorkoutSet } from "@/lib/db";
import {
  computeWeeklySummary,
  DEFAULT_REVIEW_DAY,
  getReviewWindow,
  getWeeklyReviewDay,
  isReviewDayToday,
  setWeeklyReviewDay,
} from "@/lib/weeklySummary";

// Local-time constructors throughout, so nothing here depends on the
// timezone the tests run in. 29 Nov 2026 is a Sunday.
const at = (month: number, day: number, hour = 18) =>
  new Date(2026, month - 1, day, hour).getTime();
const midnight = (month: number, day: number) => new Date(2026, month - 1, day).getTime();

function set(weight: number, reps: number, completed = true): WorkoutSet {
  return { weight, reps, completed };
}

function workout(
  startedAt: number,
  exercises: Array<[string, WorkoutSet[]]>,
  durationSec = 3000,
): Workout {
  return {
    name: "Test",
    startedAt,
    endedAt: startedAt + durationSec * 1000,
    durationSec,
    exercises: exercises.map(([exerciseId, sets]) => ({ exerciseId, sets })),
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("review day setting", () => {
  it("defaults to Sunday and ignores junk", () => {
    expect(getWeeklyReviewDay()).toBe(DEFAULT_REVIEW_DAY);
    window.localStorage.setItem("ue:weeklyReviewDay", "banana");
    expect(getWeeklyReviewDay()).toBe(DEFAULT_REVIEW_DAY);
    window.localStorage.setItem("ue:weeklyReviewDay", "9");
    expect(getWeeklyReviewDay()).toBe(DEFAULT_REVIEW_DAY);
  });

  it("round-trips a chosen day", () => {
    setWeeklyReviewDay(2);
    expect(getWeeklyReviewDay()).toBe(2);
  });
});

describe("getReviewWindow", () => {
  it("includes today when today is the review day", () => {
    const w = getReviewWindow(at(11, 29, 20), 6);
    expect(w.start).toBe(midnight(11, 23));
    expect(w.end).toBe(midnight(11, 30));
    expect(w.prevStart).toBe(midnight(11, 16));
  });

  it("stays on the most recent review day on other days", () => {
    expect(getReviewWindow(at(11, 30), 6).end).toBe(midnight(11, 30));
    expect(getReviewWindow(at(12, 2), 6).start).toBe(midnight(11, 23));
    expect(getReviewWindow(at(12, 5), 6).start).toBe(midnight(11, 23));
  });

  it("moves with the chosen day", () => {
    // Wednesday review: Thu 19 Nov - Wed 25 Nov, viewed on Sun 29 Nov.
    const w = getReviewWindow(at(11, 29), 2);
    expect(w.start).toBe(midnight(11, 19));
    expect(w.end).toBe(midnight(11, 26));
  });

  it("keeps every boundary on local midnight across the October clock change", () => {
    // UK clocks went back on Sun 25 Oct 2026.
    const w = getReviewWindow(at(11, 1), 6);
    for (const t of [w.start, w.end, w.prevStart]) {
      expect(new Date(t).getHours()).toBe(0);
    }
    expect(w.prevStart).toBe(midnight(10, 19));
  });

  it("knows when today is the review day", () => {
    expect(isReviewDayToday(at(11, 29), 6)).toBe(true);
    expect(isReviewDayToday(at(11, 28), 6)).toBe(false);
  });
});

describe("computeWeeklySummary", () => {
  const now = at(11, 29, 20);

  it("totals this week and last week separately", () => {
    const workouts = [
      workout(at(11, 24), [["goblet-squat", [set(18, 12), set(18, 12), set(18, 12)]]], 3000),
      workout(at(11, 26), [["goblet-squat", [set(18, 12), set(18, 12, false)]]], 2400),
      workout(at(11, 17), [["goblet-squat", [set(17.5, 12)]]], 1800),
      workout(at(11, 1), [["goblet-squat", [set(17.5, 12)]]], 1800),
    ];
    const s = computeWeeklySummary(workouts, now, 6);
    expect(s.current.sessions).toBe(2);
    expect(s.current.trainingSec).toBe(5400);
    expect(s.current.completedSets).toBe(4); // the incomplete set is ignored
    expect(s.current.volumeKg).toBe(18 * 12 * 4);
    expect(s.previous.sessions).toBe(1);
    expect(s.previous.volumeKg).toBe(17.5 * 12);
  });

  it("marks the days that had a workout, oldest first", () => {
    const workouts = [
      workout(at(11, 23), [["goblet-squat", [set(18, 12)]]]), // Mon
      workout(at(11, 25), [["goblet-squat", [set(18, 12)]]]), // Wed
    ];
    const s = computeWeeklySummary(workouts, now, 6);
    expect(s.trainedDays).toEqual([true, false, true, false, false, false, false]);
  });

  it("excludes workouts after the review day", () => {
    const workouts = [workout(at(11, 30), [["goblet-squat", [set(18, 12)]]])];
    const s = computeWeeklySummary(workouts, at(12, 2), 6);
    expect(s.current.sessions).toBe(0);
  });

  it("reports an empty week without crashing", () => {
    const s = computeWeeklySummary([], now, 6);
    expect(s.current).toEqual({ sessions: 0, trainingSec: 0, completedSets: 0, volumeKg: 0 });
    expect(s.improved).toEqual([]);
  });
});

describe("improved lifts", () => {
  const now = at(11, 29, 20);

  it("flags a heavier top weight", () => {
    const workouts = [
      workout(at(11, 17), [["goblet-squat", [set(17.5, 12), set(17.5, 12)]]]),
      workout(at(11, 24), [["goblet-squat", [set(18, 10), set(18, 10)]]]),
    ];
    const [lift] = computeWeeklySummary(workouts, now, 6).improved;
    expect(lift).toMatchObject({
      exerciseId: "goblet-squat",
      kind: "weight",
      from: { weight: 17.5, reps: 12 },
      to: { weight: 18, reps: 10 },
    });
  });

  it("flags more reps at the same weight", () => {
    const workouts = [
      workout(at(11, 17), [["goblet-squat", [set(18, 10)]]]),
      workout(at(11, 24), [["goblet-squat", [set(18, 12)]]]),
    ];
    const [lift] = computeWeeklySummary(workouts, now, 6).improved;
    expect(lift.kind).toBe("reps");
  });

  it("stays quiet for a repeat of the same top set", () => {
    const workouts = [
      workout(at(11, 17), [["goblet-squat", [set(18, 12)]]]),
      workout(at(11, 24), [["goblet-squat", [set(18, 12)]]]),
    ];
    expect(computeWeeklySummary(workouts, now, 6).improved).toEqual([]);
  });

  it("does not count an exercise with nothing earlier to beat", () => {
    const workouts = [workout(at(11, 24), [["goblet-squat", [set(18, 12)]]])];
    expect(computeWeeklySummary(workouts, now, 6).improved).toEqual([]);
  });

  it("compares with the last earlier session even if it was weeks ago", () => {
    const workouts = [
      workout(at(10, 20), [["goblet-squat", [set(15, 12)]]]),
      workout(at(11, 24), [["goblet-squat", [set(18, 12)]]]),
    ];
    expect(computeWeeklySummary(workouts, now, 6).improved).toHaveLength(1);
  });

  it("ignores sets that were not completed", () => {
    const workouts = [
      workout(at(11, 17), [["goblet-squat", [set(17.5, 12)]]]),
      workout(at(11, 24), [["goblet-squat", [set(20, 12, false), set(17.5, 12)]]]),
    ];
    expect(computeWeeklySummary(workouts, now, 6).improved).toEqual([]);
  });

  it("lists weight gains before rep gains", () => {
    const workouts = [
      workout(at(11, 17), [
        ["goblet-squat", [set(18, 10)]],
        ["romanian-deadlift", [set(17.5, 12)]],
      ]),
      workout(at(11, 24), [
        ["goblet-squat", [set(18, 12)]],
        ["romanian-deadlift", [set(18, 12)]],
      ]),
    ];
    const kinds = computeWeeklySummary(workouts, now, 6).improved.map((l) => l.kind);
    expect(kinds).toEqual(["weight", "reps"]);
  });
});

describe("weekly weight average", () => {
  const now = at(11, 29, 20);
  const weighIn = (t: number, kg: number): WeighIn => ({ at: t, kg, source: "health-connect" });

  it("averages this week and last week separately", () => {
    const weighIns = [
      weighIn(at(11, 17, 7), 74.0),
      weighIn(at(11, 19, 7), 73.6),
      weighIn(at(11, 24, 7), 73.4),
      weighIn(at(11, 28, 7), 73.0),
    ];
    const { weight } = computeWeeklySummary([], now, 6, weighIns);
    expect(weight.currentKg).toBeCloseTo(73.2);
    expect(weight.previousKg).toBeCloseTo(73.8);
  });

  it("is null for weeks without weigh-ins, and when none are passed", () => {
    expect(computeWeeklySummary([], now, 6).weight).toEqual({ currentKg: null, previousKg: null });
  });
});
