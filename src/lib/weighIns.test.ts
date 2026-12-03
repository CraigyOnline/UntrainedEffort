import { describe, expect, it } from "vitest";
import type { WeighIn } from "@/lib/db";
import { averageKg, roundKg, weeklyWeights } from "@/lib/weighIns";

const at = (month: number, day: number, hour = 7) => new Date(2026, month - 1, day, hour).getTime();
const w = (t: number, kg: number): WeighIn => ({ at: t, kg, source: "health-connect" });
const midnight = (month: number, day: number) => new Date(2026, month - 1, day).getTime();

describe("averageKg", () => {
  it("averages the readings inside the window and ignores the rest", () => {
    const readings = [w(at(11, 23), 73.0), w(at(11, 25), 74.0), w(at(11, 30), 90)];
    expect(averageKg(readings, midnight(11, 23), midnight(11, 30))).toBeCloseTo(73.5);
  });

  it("treats the end as exclusive and the start as inclusive", () => {
    const readings = [w(midnight(11, 23), 72), w(midnight(11, 30), 80)];
    expect(averageKg(readings, midnight(11, 23), midnight(11, 30))).toBe(72);
  });

  it("returns null when nothing falls in the window", () => {
    expect(averageKg([w(at(11, 1), 73)], midnight(11, 23), midnight(11, 30))).toBeNull();
    expect(averageKg([], 0, 1)).toBeNull();
  });
});

describe("weeklyWeights", () => {
  it("returns consecutive seven-day averages, oldest first", () => {
    const readings = [
      w(at(11, 17), 74.0), // week 16-22 Nov
      w(at(11, 20), 73.8),
      w(at(11, 24), 73.4), // week 23-29 Nov
      w(at(11, 28), 73.0),
    ];
    const weeks = weeklyWeights(readings, midnight(11, 30), 2);
    expect(weeks.map((x) => x.start)).toEqual([midnight(11, 16), midnight(11, 23)]);
    expect(weeks[0].averageKg).toBeCloseTo(73.9);
    expect(weeks[1].averageKg).toBeCloseTo(73.2);
    expect(weeks.map((x) => x.count)).toEqual([2, 2]);
  });

  it("reports a week with no readings as null rather than zero", () => {
    const weeks = weeklyWeights([w(at(11, 28), 73)], midnight(11, 30), 2);
    expect(weeks[0]).toMatchObject({ averageKg: null, count: 0 });
    expect(weeks[1].averageKg).toBe(73);
  });
});

describe("roundKg", () => {
  it("rounds to one decimal", () => {
    expect(roundKg(73.24)).toBe(73.2);
    expect(roundKg(73.25)).toBe(73.3);
  });
});
