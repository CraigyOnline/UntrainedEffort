import { describe, expect, it } from "vitest";
import { latestWeightFromSamples } from "@/lib/healthConnect";

describe("latestWeightFromSamples", () => {
  it("returns the newest weigh-in whatever order the samples come in", () => {
    const result = latestWeightFromSamples([
      { value: 73.4, endDate: "2026-11-29T07:10:00.000Z" },
      { value: 73.0, endDate: "2026-11-30T07:05:00.000Z" },
      { value: 73.8, endDate: "2026-11-28T07:00:00.000Z" },
    ]);
    expect(result).toEqual({ kg: 73.0, at: Date.parse("2026-11-30T07:05:00.000Z") });
  });

  it("ignores zero, negative, non-numeric and undated samples", () => {
    const result = latestWeightFromSamples([
      { value: 0, endDate: "2026-11-30T07:00:00.000Z" },
      { value: -5, endDate: "2026-11-30T07:01:00.000Z" },
      { value: Number.NaN, endDate: "2026-11-30T07:02:00.000Z" },
      { value: 73.2, endDate: "not a date" },
      { value: 73.5, endDate: "2026-11-29T07:00:00.000Z" },
    ]);
    expect(result?.kg).toBe(73.5);
  });

  it("returns null when there is nothing usable", () => {
    expect(latestWeightFromSamples([])).toBeNull();
  });
});
