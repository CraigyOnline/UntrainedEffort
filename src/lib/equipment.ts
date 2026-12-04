/**
 * Equipment model — which handles and plates the person owns, and how
 * they are currently built into dumbbell pairs.
 *
 * Everything is in kilograms. A "pair" is two matching dumbbells, so each
 * plate listed under `platesPerEnd` physically exists four times (two
 * dumbbells x two ends). A pair's weight is the weight of ONE dumbbell:
 * the handle (collars included) plus both ends.
 *
 * The functions here are pure so the maths can be tested without a
 * browser; only get/setEquipment touch localStorage (`ue:` prefix, with
 * try/catch like the other small settings).
 */

export interface Handle {
  id: string;
  label: string;
  /** Weight of one handle including its collars. */
  weightKg: number;
  /** How many of this handle are owned. A pair uses two. */
  count: number;
}

export interface PlateStock {
  weightKg: number;
  /** How many plates of this weight are owned in total. */
  count: number;
}

export interface DumbbellPair {
  id: string;
  name: string;
  handleId: string;
  /** Plates on each end of each dumbbell, e.g. [5, 2.5] = a 5 kg and a
   *  2.5 kg plate on every end. */
  platesPerEnd: number[];
}

export interface EquipmentConfig {
  handles: Handle[];
  plates: PlateStock[];
  pairs: DumbbellPair[];
}

export const EMPTY_EQUIPMENT: EquipmentConfig = { handles: [], plates: [], pairs: [] };

/** Plates of one weight consumed by a pair: every end of both dumbbells. */
export const ENDS_PER_PAIR = 4;

const STORAGE_KEY = "ue:equipment";

/** Floating-point-safe rounding; plates come in 0.25 kg steps at finest. */
export function roundKg(kg: number): number {
  return Math.round(kg * 100) / 100;
}

export function findHandle(config: EquipmentConfig, id: string): Handle | undefined {
  return config.handles.find((h) => h.id === id);
}

/** Weight of one dumbbell in the pair; undefined if its handle is gone. */
export function pairWeightKg(config: EquipmentConfig, pair: DumbbellPair): number | undefined {
  const handle = findHandle(config, pair.handleId);
  if (!handle) return undefined;
  const perEnd = pair.platesPerEnd.reduce((sum, p) => sum + p, 0);
  return roundKg(handle.weightKg + 2 * perEnd);
}

/** plate weight -> how many plates the pairs are using right now. */
export function plateUsage(config: EquipmentConfig, exceptPairId?: string): Map<number, number> {
  const used = new Map<number, number>();
  for (const pair of config.pairs) {
    if (pair.id === exceptPairId) continue;
    for (const p of pair.platesPerEnd) {
      used.set(p, (used.get(p) ?? 0) + ENDS_PER_PAIR);
    }
  }
  return used;
}

export interface PlateBalance {
  weightKg: number;
  owned: number;
  used: number;
  /** Negative when the pairs are built from more plates than are owned. */
  spare: number;
}

/** Owned / used / spare for every plate weight, heaviest first. Plates
 *  that are used but not listed as owned show up with owned = 0. */
export function plateBalances(config: EquipmentConfig): PlateBalance[] {
  const used = plateUsage(config);
  const weights = new Set<number>([...config.plates.map((p) => p.weightKg), ...used.keys()]);
  return [...weights]
    .sort((a, b) => b - a)
    .map((weightKg) => {
      const owned = config.plates.find((p) => p.weightKg === weightKg)?.count ?? 0;
      const u = used.get(weightKg) ?? 0;
      return { weightKg, owned, used: u, spare: owned - u };
    });
}

/** Problems with how the config is built, in plain words. */
export function configProblems(config: EquipmentConfig): string[] {
  const problems: string[] = [];
  for (const b of plateBalances(config)) {
    if (b.spare < 0) {
      problems.push(
        `The pairs use ${b.used} x ${b.weightKg} kg plates but only ${b.owned} are listed.`,
      );
    }
  }
  const handlesUsed = new Map<string, number>();
  for (const pair of config.pairs) {
    if (!findHandle(config, pair.handleId)) {
      problems.push(`${pair.name} uses a handle that is no longer listed.`);
      continue;
    }
    handlesUsed.set(pair.handleId, (handlesUsed.get(pair.handleId) ?? 0) + 2);
  }
  for (const [id, n] of handlesUsed) {
    const handle = findHandle(config, id);
    if (handle && n > handle.count) {
      problems.push(`The pairs use ${n} x ${handle.label} but only ${handle.count} are listed.`);
    }
  }
  return problems;
}

/** Plates per end as a sorted (heaviest first) copy, for stable comparison. */
function sortedPlates(plates: readonly number[]): number[] {
  return [...plates].sort((a, b) => b - a);
}

/**
 * Every per-end plate combination a pair could be built with, given the
 * plates not locked into the OTHER pairs. Each end holds the same plates
 * as the others, so a combination needing n plates of a weight needs
 * 4n of them. Sorted lightest total first; always includes "no plates".
 */
export function possibleLoads(
  config: EquipmentConfig,
  pairId: string,
): Array<{ weightKg: number; platesPerEnd: number[] }> {
  const pair = config.pairs.find((p) => p.id === pairId);
  const handle = pair ? findHandle(config, pair.handleId) : undefined;
  if (!pair || !handle) return [];

  const lockedElsewhere = plateUsage(config, pairId);
  const pool = config.plates
    .map((p) => ({
      weightKg: p.weightKg,
      maxPerEnd: Math.max(
        0,
        Math.floor((p.count - (lockedElsewhere.get(p.weightKg) ?? 0)) / ENDS_PER_PAIR),
      ),
    }))
    .filter((p) => p.maxPerEnd > 0)
    .sort((a, b) => b.weightKg - a.weightKg);

  const loads: Array<{ weightKg: number; platesPerEnd: number[] }> = [];
  const walk = (index: number, chosen: number[], perEndKg: number) => {
    if (index === pool.length) {
      loads.push({ weightKg: roundKg(handle.weightKg + 2 * perEndKg), platesPerEnd: chosen });
      return;
    }
    const { weightKg, maxPerEnd } = pool[index];
    for (let n = 0; n <= maxPerEnd; n++) {
      walk(index + 1, [...chosen, ...Array<number>(n).fill(weightKg)], perEndKg + n * weightKg);
    }
  };
  walk(0, [], 0);
  return loads.sort((a, b) => a.weightKg - b.weightKg);
}

/**
 * Every dumbbell weight the pair can be set to, lightest first, assuming
 * the other pairs stay as they are. Two pairs can't both claim the same
 * spare plates, so compare these lists one pair at a time.
 */
export function loadableWeights(config: EquipmentConfig, pairId: string): number[] {
  return [...new Set(possibleLoads(config, pairId).map((l) => l.weightKg))];
}

/** The smallest loadable weight above `kg`, or undefined at the top. */
export function nextLoadableAbove(
  config: EquipmentConfig,
  pairId: string,
  kg: number,
): number | undefined {
  return loadableWeights(config, pairId).find((w) => w > kg + 1e-6);
}

/** The largest loadable weight below `kg`, or undefined at the bottom. */
export function nextLoadableBelow(
  config: EquipmentConfig,
  pairId: string,
  kg: number,
): number | undefined {
  const lower = loadableWeights(config, pairId).filter((w) => w < kg - 1e-6);
  return lower.length ? lower[lower.length - 1] : undefined;
}

/**
 * The pair a dumbbell exercise at `kg` is most likely using: one that can
 * be set to that weight, preferring the one set closest to it right now.
 * Looking at what a pair CAN be set to (not just what it is set to) keeps
 * this working after the dumbbells have been rebuilt but the equipment
 * screen hasn't been updated yet.
 */
export function pairForWeight(config: EquipmentConfig, kg: number): DumbbellPair | undefined {
  let best: { pair: DumbbellPair; distance: number } | undefined;
  for (const pair of config.pairs) {
    if (!loadableWeights(config, pair.id).some((w) => Math.abs(w - kg) < 1e-6)) continue;
    const distance = Math.abs((pairWeightKg(config, pair) ?? Infinity) - kg);
    if (!best || distance < best.distance) best = { pair, distance };
  }
  return best?.pair;
}

/** The loadable weights just above and below `kg` on its pair, or
 *  undefined when no pair is known to handle that weight. */
export function loadableSteps(
  config: EquipmentConfig,
  kg: number,
): { pair: DumbbellPair; up: number | undefined; down: number | undefined } | undefined {
  const pair = pairForWeight(config, kg);
  if (!pair) return undefined;
  return {
    pair,
    up: nextLoadableAbove(config, pair.id, kg),
    down: nextLoadableBelow(config, pair.id, kg),
  };
}

export interface LoadPlan {
  pairId: string;
  targetKg: number;
  /** The plates each end should end up with, heaviest first. */
  platesPerEnd: number[];
  /** Plates to put on EVERY end (so four of each go onto the pair). */
  addPerEnd: number[];
  /** Plates to take off EVERY end. */
  removePerEnd: number[];
}

function multisetDiff(from: number[], to: number[]): { added: number[]; removed: number[] } {
  const remaining = [...from];
  const added: number[] = [];
  for (const p of to) {
    const i = remaining.indexOf(p);
    if (i >= 0) remaining.splice(i, 1);
    else added.push(p);
  }
  return { added: sortedPlates(added), removed: sortedPlates(remaining) };
}

/**
 * How to turn the pair into `targetKg`: the combination with the fewest
 * changes from how it is now (ties: fewest plates). Undefined if that
 * weight can't be built from the plates available to the pair.
 */
export function planLoad(
  config: EquipmentConfig,
  pairId: string,
  targetKg: number,
): LoadPlan | undefined {
  const pair = config.pairs.find((p) => p.id === pairId);
  if (!pair) return undefined;
  const candidates = possibleLoads(config, pairId).filter(
    (l) => Math.abs(l.weightKg - targetKg) < 1e-6,
  );
  if (candidates.length === 0) return undefined;

  let best: { plan: LoadPlan; changes: number; plates: number } | undefined;
  for (const c of candidates) {
    const platesPerEnd = sortedPlates(c.platesPerEnd);
    const { added, removed } = multisetDiff(pair.platesPerEnd, platesPerEnd);
    const changes = added.length + removed.length;
    if (
      !best ||
      changes < best.changes ||
      (changes === best.changes && platesPerEnd.length < best.plates)
    ) {
      best = {
        plan: { pairId, targetKg, platesPerEnd, addPerEnd: added, removePerEnd: removed },
        changes,
        plates: platesPerEnd.length,
      };
    }
  }
  return best?.plan;
}

/** "Put a 2.5 kg and a 1.25 kg plate on each end" style wording. */
export function describePlan(plan: LoadPlan): string {
  const group = (plates: number[]) => {
    const counts = new Map<number, number>();
    for (const p of plates) counts.set(p, (counts.get(p) ?? 0) + 1);
    return [...counts]
      .sort((a, b) => b[0] - a[0])
      .map(([kg, n]) => (n > 1 ? `${n} x ${kg} kg` : `${kg} kg`))
      .join(" + ");
  };
  const parts: string[] = [];
  if (plan.removePerEnd.length) parts.push(`take ${group(plan.removePerEnd)} off each end`);
  if (plan.addPerEnd.length) parts.push(`add ${group(plan.addPerEnd)} to each end`);
  if (parts.length === 0) return "Already set up";
  const text = parts.join(", then ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------- storage ----------

function isPositive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function isCount(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

/** Keeps only well-formed entries, so a damaged value can't crash the app. */
export function sanitizeEquipment(raw: unknown): EquipmentConfig {
  if (typeof raw !== "object" || raw === null) return EMPTY_EQUIPMENT;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

  const handles: Handle[] = [];
  for (const h of list(r.handles)) {
    const o = h as Partial<Handle> | null;
    if (o && typeof o.id === "string" && typeof o.label === "string") {
      if (isPositive(o.weightKg) && isCount(o.count)) {
        handles.push({ id: o.id, label: o.label, weightKg: o.weightKg, count: o.count });
      }
    }
  }
  const plates: PlateStock[] = [];
  for (const p of list(r.plates)) {
    const o = p as Partial<PlateStock> | null;
    if (o && isPositive(o.weightKg) && isCount(o.count)) {
      plates.push({ weightKg: o.weightKg, count: o.count });
    }
  }
  const pairs: DumbbellPair[] = [];
  for (const p of list(r.pairs)) {
    const o = p as Partial<DumbbellPair> | null;
    if (o && typeof o.id === "string" && typeof o.name === "string") {
      if (typeof o.handleId === "string" && Array.isArray(o.platesPerEnd)) {
        pairs.push({
          id: o.id,
          name: o.name,
          handleId: o.handleId,
          platesPerEnd: sortedPlates(o.platesPerEnd.filter(isPositive)),
        });
      }
    }
  }
  return { handles, plates, pairs };
}

export function getEquipment(): EquipmentConfig {
  try {
    if (typeof window === "undefined") return EMPTY_EQUIPMENT;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === null ? EMPTY_EQUIPMENT : sanitizeEquipment(JSON.parse(raw));
  } catch {
    return EMPTY_EQUIPMENT;
  }
}

export function setEquipment(config: EquipmentConfig): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage unavailable — the change simply isn't kept.
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
