import { afterEach, describe, expect, it, vi } from "vitest";
import { latestWeightFromSamples, withTimeout } from "@/lib/healthConnect";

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

describe("withTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes through a result that arrives in time", async () => {
    await expect(withTimeout(Promise.resolve(42), 1000)).resolves.toBe(42);
  });

  it("passes through an error that arrives in time", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 1000)).rejects.toThrow("boom");
  });

  it("rejects when the promise never settles", async () => {
    vi.useFakeTimers();
    const pending = withTimeout(new Promise<never>(() => {}), 1000);
    const assertion = expect(pending).rejects.toBeInstanceOf(Error);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });
});

describe("plugin proxies", () => {
  it("hang a promise that resolves with them, but not one resolved with a wrapper", async () => {
    // Stand-in for a Capacitor plugin: answers to every property, `then`
    // included, and never calls back.
    const plugin = new Proxy({} as Record<string, unknown>, {
      get: () => () => new Promise<never>(() => {}),
    });
    const direct = (async () => plugin)();
    await expect(withTimeout(direct, 50)).rejects.toBeInstanceOf(Error);

    const wrapped = (async () => ({ plugin }))();
    await expect(withTimeout(wrapped, 50)).resolves.toHaveProperty("plugin");
  });
});
