import { describe, expect, it } from "vitest";
import type { EquipmentConfig } from "@/lib/equipment";
import { describeUnlock, stepHint } from "@/lib/equipmentHints";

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

describe("stepHint", () => {
  it("has nothing to say when the next step is comfortable", () => {
    const hint = stepHint(homeSet(), "heavy");
    expect(hint).toMatchObject({ currentKg: 20.5, nextKg: 22, options: [] });
    expect(stepHint(homeSet(), "light")?.options).toEqual([]);
  });

  it("explains a big step on the medium pair and how to fix it", () => {
    const hint = stepHint(homeSet(), "medium");
    expect(hint).toMatchObject({ currentKg: 11.5, nextKg: 16.5 });
    // Four more 1.25 kg plates give 14 kg (the closest to a normal step);
    // four more 0.5 kg plates give 12.5 kg.
    expect(hint?.options[0]).toEqual({ kind: "buy", plateKg: 1.25, count: 4, unlocksKg: 14 });
    expect(hint?.options[1]).toMatchObject({ kind: "buy", plateKg: 0.5, unlocksKg: 12.5 });
  });

  it("notices that moving the light pair up would free plates", () => {
    // Light going to 6.5 kg hands back its 1.25 and 0.5 kg plates, which lets
    // Medium go up by 1 kg (a 0.5 kg plate per end) — and 2.5 kg with the 1.25s.
    const free = stepHint(homeSet(), "medium")?.options.find((o) => o.kind === "free-up");
    expect(free).toEqual({ kind: "free-up", pairName: "Light", pairNextKg: 6.5, unlocksKg: 12.5 });
  });

  it("suggests plates when a pair has nothing heavier at all", () => {
    const set = homeSet();
    set.plates = [{ weightKg: 5, count: 4 }];
    set.pairs = [{ id: "m", name: "Medium", handleId: "h14", platesPerEnd: [5] }];
    const hint = stepHint(set, "m");
    expect(hint?.nextKg).toBeUndefined();
    expect(hint?.options[0]).toMatchObject({ kind: "buy", plateKg: 1.25, unlocksKg: 14 });
  });

  it("is undefined for an unknown pair", () => {
    expect(stepHint(homeSet(), "nope")).toBeUndefined();
  });
});

describe("describeUnlock", () => {
  it("words both kinds", () => {
    expect(describeUnlock({ kind: "buy", plateKg: 1.25, count: 4, unlocksKg: 14 })).toBe(
      "Buy 4 × 1.25 kg plates to go up to 14 kg.",
    );
    expect(
      describeUnlock({ kind: "free-up", pairName: "Light", pairNextKg: 6.5, unlocksKg: 14 }),
    ).toMatch(/^When Light goes up to 6.5 kg/);
  });
});
