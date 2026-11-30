/**
 * Health Connect (Android) — reading body weight from the phone's shared
 * health store, where the Renpho scale app and others write their data.
 *
 * Read-only: the app never writes to Health Connect, and the Android
 * build strips every permission except the ones read here (see
 * scripts/configure-android-health-connect.py). Nothing is stored by the
 * app yet — this only connects and reads the latest weight.
 *
 * The plugin is imported lazily so the web build and tests never load it.
 */
import { Capacitor } from "@capacitor/core";

export interface LatestWeight {
  kg: number;
  /** When the weigh-in was recorded, in ms since the epoch. */
  at: number;
}

export type HealthConnectResult =
  | { ok: true; latestWeight: LatestWeight | null }
  | { ok: false; reason: string };

/** How far back to look for a weigh-in. Health Connect only shares the
 *  last 30 days before access was granted by default anyway. */
const LOOKBACK_DAYS = 30;

export function isHealthConnectPlatform(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

interface WeightSample {
  value: number;
  endDate: string;
}

/** The newest usable weigh-in in `samples`, or null. Ignores samples with
 *  a non-positive or non-numeric weight or an unreadable date. */
export function latestWeightFromSamples(samples: WeightSample[]): LatestWeight | null {
  let best: LatestWeight | null = null;
  for (const s of samples) {
    const at = Date.parse(s.endDate);
    if (!Number.isFinite(s.value) || s.value <= 0 || !Number.isFinite(at)) continue;
    if (!best || at > best.at) best = { kg: s.value, at };
  }
  return best;
}

async function loadHealth() {
  const { Health } = await import("@capgo/capacitor-health");
  return Health;
}

function errorReason(e: unknown): string {
  return e instanceof Error && e.message
    ? e.message
    : "Something went wrong talking to Health Connect.";
}

/** Reads the most recent weigh-in, assuming access was already granted. */
export async function readLatestWeight(): Promise<HealthConnectResult> {
  try {
    const Health = await loadHealth();
    const status = await Health.checkAuthorization({ read: ["weight"] });
    if (!status.readAuthorized.includes("weight")) {
      return { ok: false, reason: "Not connected yet." };
    }
    const now = Date.now();
    const { samples } = await Health.readSamples({
      dataType: "weight",
      startDate: new Date(now - LOOKBACK_DAYS * 86_400_000).toISOString(),
      endDate: new Date(now).toISOString(),
      limit: 50,
      ascending: false,
    });
    return { ok: true, latestWeight: latestWeightFromSamples(samples) };
  } catch (e) {
    return { ok: false, reason: errorReason(e) };
  }
}

/** Asks for read access to weight (showing Android's own permission
 *  screen) and, if granted, reads the latest weigh-in. */
export async function connectHealthConnect(): Promise<HealthConnectResult> {
  try {
    const Health = await loadHealth();
    const availability = await Health.isAvailable();
    if (!availability.available) {
      return {
        ok: false,
        reason: availability.reason ?? "Health Connect isn't available on this phone.",
      };
    }
    const status = await Health.requestAuthorization({ read: ["weight"] });
    if (!status.readAuthorized.includes("weight")) {
      return {
        ok: false,
        reason:
          "Weight access wasn't allowed. You can allow it in Health Connect's app permissions.",
      };
    }
    return readLatestWeight();
  } catch (e) {
    return { ok: false, reason: errorReason(e) };
  }
}
