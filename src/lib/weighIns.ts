/**
 * Body-weight readings: the app keeps its own copy of what Health Connect
 * reports, so history doesn't depend on Health Connect's window, and the
 * weekly summary and Insights can use it without waiting on the phone.
 */
import { getDb, type WeighIn } from "@/lib/db";
import { isHealthConnectPlatform, readWeighIns } from "@/lib/healthConnect";
import { addCalendarDays } from "@/lib/format";

/** How far back each sync asks Health Connect for readings. */
const SYNC_DAYS = 90;

/** Mean weight of the readings in [start, end), or null with none. */
export function averageKg(weighIns: readonly WeighIn[], start: number, end: number): number | null {
  let sum = 0;
  let count = 0;
  for (const w of weighIns) {
    if (w.at >= start && w.at < end) {
      sum += w.kg;
      count += 1;
    }
  }
  return count === 0 ? null : sum / count;
}

export interface WeeklyWeight {
  /** Local midnight of the first day of the week. */
  start: number;
  /** Null for a week with no readings. */
  averageKg: number | null;
  count: number;
}

/**
 * Average weight for each of the last `weeks` seven-day windows ending at
 * `windowEnd` (exclusive), oldest first. Calendar arithmetic, so a clock
 * change can't skew a week's edges.
 */
export function weeklyWeights(
  weighIns: readonly WeighIn[],
  windowEnd: number,
  weeks: number,
): WeeklyWeight[] {
  const out: WeeklyWeight[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const end = addCalendarDays(windowEnd, -7 * i);
    const start = addCalendarDays(end, -7);
    const inWeek = weighIns.filter((w) => w.at >= start && w.at < end);
    out.push({ start, averageKg: averageKg(inWeek, start, end), count: inWeek.length });
  }
  return out;
}

/** Rounds to one decimal place for display ("73.2"). */
export function roundKg(kg: number): number {
  return Math.round(kg * 10) / 10;
}

let lastSyncAt = 0;
const MIN_SYNC_GAP_MS = 5 * 60_000;

/**
 * Copies recent readings from Health Connect into the app. Quiet by
 * design: does nothing off Android or before access is granted, never
 * throws, and won't run more than once every few minutes unless forced.
 * Returns how many readings it wrote.
 */
export async function syncWeighIns(options: { force?: boolean } = {}): Promise<number> {
  if (!isHealthConnectPlatform()) return 0;
  const now = Date.now();
  if (!options.force && now - lastSyncAt < MIN_SYNC_GAP_MS) return 0;
  lastSyncAt = now;
  try {
    const result = await readWeighIns(SYNC_DAYS);
    if (!result.ok || result.weighIns.length === 0) return 0;
    const rows: WeighIn[] = result.weighIns.map((w) => ({
      at: w.at,
      kg: w.kg,
      source: "health-connect",
    }));
    await getDb().weighIns.bulkPut(rows);
    return rows.length;
  } catch (e) {
    console.error("Weigh-in sync failed", e);
    return 0;
  }
}
