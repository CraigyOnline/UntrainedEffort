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
  /** `trace` lists the steps that completed before the failure, so a
   *  hang or error can be pinned to the exact call that caused it. */
  | { ok: false; reason: string; trace: string[] };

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

/** How long a quick call to the plugin gets before it's treated as hung. */
const QUICK_CALL_MS = 8_000;
/** The permission request waits on the person tapping through Android's
 *  own screen, so it gets much longer. */
const PERMISSION_CALL_MS = 90_000;

class StepTimeout extends Error {}

/** Rejects with a StepTimeout if `promise` hasn't settled within `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Every usable weigh-in in `samples`, newest first. */
export function weightsFromSamples(samples: WeightSample[]): LatestWeight[] {
  const out: LatestWeight[] = [];
  for (const s of samples) {
    const at = Date.parse(s.endDate);
    if (!Number.isFinite(s.value) || s.value <= 0 || !Number.isFinite(at)) continue;
    out.push({ kg: s.value, at });
  }
  return out.sort((a, b) => b.at - a.at);
}

/**
 * Resolves with the plugin's *module*, never the plugin itself. A Capacitor
 * plugin is a proxy that answers to every property name, including `then`,
 * so a promise resolved with one treats it as a thenable, calls a native
 * method called "then", and waits for it forever. Callers take `Health`
 * out of the module synchronously instead.
 */
function loadHealth() {
  return import("@capgo/capacitor-health");
}

function errorText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "string" && e) return e;
  return "Something went wrong talking to Health Connect.";
}

/**
 * Runs one named step, recording it in `trace`. A step that errors or
 * hangs ends the whole attempt with a failure naming that step.
 */
async function step<T>(
  trace: string[],
  label: string,
  run: () => Promise<T>,
  ms = QUICK_CALL_MS,
): Promise<T> {
  try {
    const value = await withTimeout(run(), ms);
    trace.push(`${label}: ok`);
    return value;
  } catch (e) {
    const detail =
      e instanceof StepTimeout ? `no reply after ${Math.round(ms / 1000)}s` : errorText(e);
    trace.push(`${label}: ${detail}`);
    throw new StepFailure(`${label}: ${detail}`);
  }
}

class StepFailure extends Error {}

type HealthApi = Awaited<ReturnType<typeof loadHealth>>["Health"];

async function isWeightAuthorized(Health: HealthApi, trace: string[], label: string) {
  const status = await step(trace, label, () => Health.checkAuthorization({ read: ["weight"] }));
  return status.readAuthorized.includes("weight");
}

async function readWeightSamples(
  Health: HealthApi,
  trace: string[],
  days: number,
): Promise<LatestWeight[]> {
  const now = Date.now();
  const { samples } = await step(trace, "Read weight", () =>
    Health.readSamples({
      dataType: "weight",
      startDate: new Date(now - days * 86_400_000).toISOString(),
      endDate: new Date(now).toISOString(),
      limit: 500,
      ascending: false,
    }),
  );
  return weightsFromSamples(samples);
}

function failure(trace: string[], e: unknown, fallback?: string): HealthConnectResult {
  const reason = fallback ?? (e instanceof StepFailure ? e.message : errorText(e));
  return { ok: false, reason, trace };
}

/** Reads the most recent weigh-in if access was already granted;
 *  otherwise reports "Not connected yet". */
export async function readLatestWeight(): Promise<HealthConnectResult> {
  const trace: string[] = [];
  try {
    const { Health } = await step(trace, "Load plugin", loadHealth);
    if (!(await isWeightAuthorized(Health, trace, "Check access"))) {
      return failure(trace, null, "Not connected yet.");
    }
    return {
      ok: true,
      latestWeight: (await readWeightSamples(Health, trace, LOOKBACK_DAYS))[0] ?? null,
    };
  } catch (e) {
    return failure(trace, e);
  }
}

/** Asks for read access to weight (showing Android's own permission
 *  screen) and, if granted, reads the latest weigh-in. If Android never
 *  reports back, access is re-checked in case it was granted anyway. */
export async function connectHealthConnect(): Promise<HealthConnectResult> {
  const trace: string[] = [];
  try {
    const { Health } = await step(trace, "Load plugin", loadHealth);
    const availability = await step(trace, "Check availability", () => Health.isAvailable());
    if (!availability.available) {
      return failure(
        trace,
        null,
        availability.reason ?? "Health Connect isn't available on this phone.",
      );
    }

    let authorized = await isWeightAuthorized(Health, trace, "Check access");
    if (!authorized) {
      try {
        const status = await step(
          trace,
          "Ask for access",
          () => Health.requestAuthorization({ read: ["weight"] }),
          PERMISSION_CALL_MS,
        );
        authorized = status.readAuthorized.includes("weight");
      } catch (e) {
        // The reply from Android's permission screen can get lost even
        // when the permission was granted, so look again before giving up.
        authorized = await isWeightAuthorized(Health, trace, "Re-check access");
        if (!authorized) throw e;
      }
    }
    if (!authorized) {
      return failure(
        trace,
        null,
        "Weight access wasn't allowed. You can allow it in Health Connect's app permissions.",
      );
    }
    return {
      ok: true,
      latestWeight: (await readWeightSamples(Health, trace, LOOKBACK_DAYS))[0] ?? null,
    };
  } catch (e) {
    return failure(trace, e);
  }
}

/** Every weigh-in from the last `days` days, newest first, if access was
 *  already granted. Used to keep the app's own copy up to date. */
export async function readWeighIns(
  days = 90,
): Promise<{ ok: true; weighIns: LatestWeight[] } | { ok: false; reason: string }> {
  const trace: string[] = [];
  try {
    const { Health } = await step(trace, "Load plugin", loadHealth);
    if (!(await isWeightAuthorized(Health, trace, "Check access"))) {
      return { ok: false, reason: "Not connected yet." };
    }
    return { ok: true, weighIns: await readWeightSamples(Health, trace, days) };
  } catch (e) {
    return { ok: false, reason: e instanceof StepFailure ? e.message : errorText(e) };
  }
}
