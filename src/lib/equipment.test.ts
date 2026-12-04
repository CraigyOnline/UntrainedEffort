// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  configProblems,
  describePlan,
  EMPTY_EQUIPMENT,
  getEquipment,
  loadableSteps,
  loadableWeights,
  nextLoadableAbove,
  nextLoadableBelow,
  pairForWeight,
  pairWeightKg,
  planLoad,
  plateBalances,
  sanitizeEquipment,
  setEquipment,
  type EquipmentConfig,
} from "@/lib/equipment";

/** A realistic home set: three pairs built from one shared pool of plates. */
function homeSet(): EquipmentConfig {
  return {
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
}

afterEach(() => {
  window.localStorage.clear();
});

describe("pair weights and spares", () => {
  it("weighs one dumbbell: handle plus both ends", () => {
    const set = homeSet();
    expect(set.pairs.map((p) => pairWeightKg(set, p))).toEqual([5, 11.5, 20.5]);
  });

  it("has no weight for a pair whose handle is missing", () => {
    const set = homeSet();
    set.handles = [];
    expect(pairWeightKg(set, set.pairs[0])).toBeUndefined();
  });

  it("counts four plates per plate listed on an end", () => {
    const balances = plateBalances(homeSet());
    const spare = Object.fromEntries(balances.map((b) => [b.weightKg, b.spare]));
    expect(spare).toEqual({ 5: 0, 2.5: 4, 1.25: 0, 0.5: 0 });
  });

  it("reports over-allocation as a problem", () => {
    const set = homeSet();
    set.plates[0].count = 4;
    expect(configProblems(set)[0]).toMatch(/8 x 5 kg plates but only 4/);
    expect(configProblems(homeSet())).toEqual([]);
  });

  it("flags more handles used than owned", () => {
    const set = homeSet();
    set.handles[1].count = 1;
    expect(configProblems(set).join(" ")).toMatch(/16" handle but only 1/);
  });
});

describe("loadable weights", () => {
  it("limits each pair to the plates the other pairs are not holding", () => {
    const set = homeSet();
    expect(loadableWeights(set, "light")).toEqual([1.5, 2.5, 4, 5, 6.5, 7.5, 9, 10]);
  });

  it("finds the next step up and down", () => {
    const set = homeSet();
    expect(nextLoadableAbove(set, "light", 5)).toBe(6.5);
    expect(nextLoadableBelow(set, "light", 5)).toBe(4);
    expect(nextLoadableAbove(set, "light", 10)).toBeUndefined();
    expect(nextLoadableBelow(set, "light", 1.5)).toBeUndefined();
  });

  it("shows that the medium pair cannot make +2.5 without spare 1.25s", () => {
    const set = homeSet();
    expect(nextLoadableAbove(set, "medium", 11.5)).toBe(16.5);
    expect(loadableWeights(set, "medium")).not.toContain(14);
  });

  it("opens up smaller steps once 1.25 kg plates are owned", () => {
    const set = homeSet();
    set.plates[2].count = 12;
    expect(loadableWeights(set, "medium")).toContain(14);
    expect(nextLoadableAbove(set, "medium", 11.5)).toBe(14);
  });

  it("returns nothing for an unknown pair", () => {
    expect(loadableWeights(homeSet(), "nope")).toEqual([]);
    expect(loadableWeights(EMPTY_EQUIPMENT, "light")).toEqual([]);
  });
});

describe("pairForWeight and loadableSteps", () => {
  it("finds the pair a weight belongs to", () => {
    const set = homeSet();
    expect(pairForWeight(set, 11.5)?.id).toBe("medium");
    expect(pairForWeight(set, 20.5)?.id).toBe("heavy");
    expect(pairForWeight(set, 5)?.id).toBe("light");
  });

  it("recognises a weight the pair can make but is not set to yet", () => {
    // Heavy has been rebuilt to 22 kg but the equipment screen still says 20.5.
    expect(pairForWeight(homeSet(), 22)?.id).toBe("heavy");
  });

  it("gives no pair for a weight nothing can make", () => {
    expect(pairForWeight(homeSet(), 13.3)).toBeUndefined();
    expect(loadableSteps(homeSet(), 13.3)).toBeUndefined();
  });

  it("gives the neighbouring loadable weights", () => {
    const steps = loadableSteps(homeSet(), 5);
    expect(steps).toMatchObject({ up: 6.5, down: 4 });
    expect(steps?.pair.id).toBe("light");
  });
});

describe("planLoad", () => {
  it("says what to add to each end", () => {
    const set = homeSet();
    const plan = planLoad(set, "light", 6.5);
    expect(plan?.platesPerEnd).toEqual([2.5]);
    expect(plan?.addPerEnd).toEqual([2.5]);
    expect(plan?.removePerEnd).toEqual([1.25, 0.5]);
    expect(describePlan(plan!)).toBe(
      "Take 1.25 kg + 0.5 kg off each end, then add 2.5 kg to each end",
    );
  });

  it("prefers the build closest to the current one", () => {
    const set = homeSet();
    // 7.5 = 3.0 per end: 2.5 + 0.5 keeps the 0.5 already on.
    const plan = planLoad(set, "light", 7.5);
    expect(plan?.platesPerEnd).toEqual([2.5, 0.5]);
    expect(plan?.addPerEnd).toEqual([2.5]);
    expect(plan?.removePerEnd).toEqual([1.25]);
  });

  it("reports a pair that is already at the target", () => {
    const plan = planLoad(homeSet(), "medium", 11.5);
    expect(describePlan(plan!)).toBe("Already set up");
  });

  it("returns undefined for a weight that can't be built", () => {
    expect(planLoad(homeSet(), "light", 6)).toBeUndefined();
  });
});

describe("storage", () => {
  it("round-trips a config", () => {
    setEquipment(homeSet());
    expect(getEquipment()).toEqual(homeSet());
  });

  it("starts empty and survives junk", () => {
    expect(getEquipment()).toEqual(EMPTY_EQUIPMENT);
    window.localStorage.setItem("ue:equipment", "{not json");
    expect(getEquipment()).toEqual(EMPTY_EQUIPMENT);
    expect(sanitizeEquipment(42)).toEqual(EMPTY_EQUIPMENT);
  });

  it("drops malformed entries but keeps good ones", () => {
    const clean = sanitizeEquipment({
      handles: [{ id: "a", label: "A", weightKg: 1.5, count: 2 }, { id: "b" }],
      plates: [
        { weightKg: 5, count: 4 },
        { weightKg: -1, count: 2 },
        { weightKg: 2, count: 1.5 },
      ],
      pairs: [{ id: "p", name: "P", handleId: "a", platesPerEnd: [1, 5, "x"] }],
    });
    expect(clean.handles).toHaveLength(1);
    expect(clean.plates).toEqual([{ weightKg: 5, count: 4 }]);
    expect(clean.pairs[0].platesPerEnd).toEqual([5, 1]);
  });
});
