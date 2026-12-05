/**
 * Equipment hints — when a dumbbell pair's next step is too big (or there
 * is none), what would fix it: buy a set of plates, or change another pair
 * so it frees the plates this one needs.
 *
 * Pure functions over an EquipmentConfig, like equipment.ts.
 */

import {
  ENDS_PER_PAIR,
  nextLoadableAbove,
  pairWeightKg,
  planLoad,
  roundKg,
  type EquipmentConfig,
} from "@/lib/equipment";

/** The biggest jump that still counts as a normal progression step. */
export const COMFORTABLE_STEP_KG = 2.5;

/** Plate weights worth suggesting even if none are owned yet. */
const COMMON_PLATES_KG = [0.25, 0.5, 1.25, 2.5, 5];

export type UnlockOption =
  | {
      kind: "buy";
      plateKg: number;
      /** How many to buy: one full set for a pair (two dumbbells, two ends). */
      count: number;
      /** The next step up once bought. */
      unlocksKg: number;
    }
  | {
      kind: "free-up";
      /** Another pair that, once it moves up a step, frees the plates. */
      pairName: string;
      pairNextKg: number;
      unlocksKg: number;
    };

export interface PairStepHint {
  pairId: string;
  currentKg: number;
  /** The next loadable weight now; undefined when nothing heavier fits. */
  nextKg: number | undefined;
  options: UnlockOption[];
}

function isBigStep(currentKg: number, nextKg: number | undefined): boolean {
  return nextKg === undefined || nextKg - currentKg > COMFORTABLE_STEP_KG + 1e-6;
}

/** A smaller step than `old`, but still a real step up and not too big. */
function improves(currentKg: number, old: number | undefined, next: number | undefined): boolean {
  if (next === undefined || next - currentKg > COMFORTABLE_STEP_KG + 1e-6) return false;
  return old === undefined || next < old - 1e-6;
}

function withExtraPlates(config: EquipmentConfig, plateKg: number, count: number): EquipmentConfig {
  const has = config.plates.some((p) => p.weightKg === plateKg);
  return {
    ...config,
    plates: has
      ? config.plates.map((p) => (p.weightKg === plateKg ? { ...p, count: p.count + count } : p))
      : [...config.plates, { weightKg: plateKg, count }],
  };
}

/**
 * Hints for one pair: empty `options` means either the pair's next step is
 * already comfortable, or nothing on the list would help. Buy options
 * come first, the step closest to the comfortable size leading.
 */
export function stepHint(config: EquipmentConfig, pairId: string): PairStepHint | undefined {
  const pair = config.pairs.find((p) => p.id === pairId);
  const currentKg = pair ? pairWeightKg(config, pair) : undefined;
  if (!pair || currentKg === undefined) return undefined;

  const nextKg = nextLoadableAbove(config, pairId, currentKg);
  const hint: PairStepHint = { pairId, currentKg, nextKg, options: [] };
  if (!isBigStep(currentKg, nextKg)) return hint;

  const candidates = new Set([...config.plates.map((p) => p.weightKg), ...COMMON_PLATES_KG]);
  const buys: Array<Extract<UnlockOption, { kind: "buy" }>> = [];
  for (const plateKg of candidates) {
    const bought = withExtraPlates(config, plateKg, ENDS_PER_PAIR);
    const unlocksKg = nextLoadableAbove(bought, pairId, currentKg);
    if (improves(currentKg, nextKg, unlocksKg)) {
      buys.push({ kind: "buy", plateKg, count: ENDS_PER_PAIR, unlocksKg: unlocksKg! });
    }
  }
  // Closest to a normal step first; of equals, the lighter (cheaper) plate.
  buys.sort((a, b) => b.unlocksKg - a.unlocksKg || a.plateKg - b.plateKg);
  hint.options.push(...buys.slice(0, 2));

  // Another pair moving up one step may hand back the plates needed here.
  for (const other of config.pairs) {
    if (other.id === pairId) continue;
    const otherKg = pairWeightKg(config, other);
    if (otherKg === undefined) continue;
    const otherNext = nextLoadableAbove(config, other.id, otherKg);
    if (otherNext === undefined) continue;
    const plan = planLoad(config, other.id, otherNext);
    if (!plan) continue;
    const rebuilt: EquipmentConfig = {
      ...config,
      pairs: config.pairs.map((p) =>
        p.id === other.id ? { ...p, platesPerEnd: plan.platesPerEnd } : p,
      ),
    };
    const unlocksKg = nextLoadableAbove(rebuilt, pairId, currentKg);
    if (improves(currentKg, nextKg, unlocksKg)) {
      hint.options.push({
        kind: "free-up",
        pairName: other.name,
        pairNextKg: roundKg(otherNext),
        unlocksKg: unlocksKg!,
      });
    }
  }
  return hint;
}

export function describeUnlock(option: UnlockOption): string {
  return option.kind === "buy"
    ? `Buy ${option.count} × ${option.plateKg} kg plates to go up to ${option.unlocksKg} kg.`
    : `When ${option.pairName} goes up to ${option.pairNextKg} kg it frees plates, so this pair can go up to ${option.unlocksKg} kg.`;
}
