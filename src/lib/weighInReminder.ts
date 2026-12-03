/**
 * Daily weigh-in reminder, as local notifications the phone fires on its
 * own — no server, and it works with the app closed.
 *
 * Android can't skip a repeating notification on a day you've already
 * weighed, so instead the next two weeks of one-off reminders are
 * (re)scheduled every time the app runs, leaving out today's if there's
 * already a weigh-in. Opening the app at least once a fortnight keeps the
 * reminders going; training days alone do that.
 */
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { getDb } from "@/lib/db";
import { addCalendarDays } from "@/lib/format";

export interface WeighInReminderSettings {
  enabled: boolean;
  /** Local time of day, 24-hour. */
  hour: number;
  minute: number;
}

export const DEFAULT_REMINDER: WeighInReminderSettings = { enabled: false, hour: 7, minute: 30 };

const STORAGE_KEY = "ue:weighInReminder";
/** Notification ids used by this feature: BASE .. BASE + DAYS_AHEAD - 1. */
const NOTIFICATION_ID_BASE = 91_000;
const DAYS_AHEAD = 14;

function isValid(s: unknown): s is WeighInReminderSettings {
  if (typeof s !== "object" || s === null) return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.enabled === "boolean" &&
    Number.isInteger(o.hour) &&
    (o.hour as number) >= 0 &&
    (o.hour as number) <= 23 &&
    Number.isInteger(o.minute) &&
    (o.minute as number) >= 0 &&
    (o.minute as number) <= 59
  );
}

export function getReminderSettings(): WeighInReminderSettings {
  try {
    if (typeof window === "undefined") return DEFAULT_REMINDER;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : DEFAULT_REMINDER;
  } catch {
    return DEFAULT_REMINDER;
  }
}

export function setReminderSettings(settings: WeighInReminderSettings): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable — the defaults simply apply.
  }
}

/** "07:30" for an <input type="time">. */
export function formatReminderTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Parses an <input type="time"> value; null if it isn't a valid time. */
export function parseReminderTime(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

/**
 * When the next reminders should fire: the chosen time on each of the
 * next `days` days, leaving out any already in the past and — if there's
 * already a weigh-in today — today's. Set in local time per calendar day,
 * so a clock change doesn't shift the reminder by an hour.
 */
export function reminderTimes(
  now: number,
  settings: Pick<WeighInReminderSettings, "hour" | "minute">,
  weighedToday: boolean,
  days = DAYS_AHEAD,
): number[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const times: number[] = [];
  for (let i = 0; i < days; i++) {
    if (i === 0 && weighedToday) continue;
    const at = new Date(addCalendarDays(today.getTime(), i));
    at.setHours(settings.hour, settings.minute, 0, 0);
    if (at.getTime() > now) times.push(at.getTime());
  }
  return times;
}

export function isReminderSupported(): boolean {
  return Capacitor.isNativePlatform();
}

/** Asks Android for notification permission if needed; true if granted. */
export async function requestReminderPermission(): Promise<boolean> {
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === "granted") return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === "granted";
  } catch (e) {
    console.error("Notification permission request failed", e);
    return false;
  }
}

/**
 * Makes the phone's scheduled reminders match the settings and whether
 * today's weigh-in is done. Safe to call as often as you like; never
 * throws, never prompts for permission (that's only done when the person
 * switches the reminder on).
 */
export async function refreshWeighInReminder(): Promise<void> {
  if (!isReminderSupported()) return;
  try {
    const ids = Array.from({ length: DAYS_AHEAD }, (_, i) => ({ id: NOTIFICATION_ID_BASE + i }));
    await LocalNotifications.cancel({ notifications: ids });

    const settings = getReminderSettings();
    if (!settings.enabled) return;
    const permission = await LocalNotifications.checkPermissions();
    if (permission.display !== "granted") return;

    const now = Date.now();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const weighedToday =
      (await getDb().weighIns.where("at").aboveOrEqual(startOfToday.getTime()).count()) > 0;

    const times = reminderTimes(now, settings, weighedToday);
    if (times.length === 0) return;
    await LocalNotifications.schedule({
      notifications: times.map((at, i) => ({
        id: NOTIFICATION_ID_BASE + i,
        title: "Time to weigh in",
        body: "First thing, after the toilet and before eating or drinking.",
        schedule: { at: new Date(at), allowWhileIdle: true },
      })),
    });
  } catch (e) {
    console.error("Failed to refresh weigh-in reminder", e);
  }
}
