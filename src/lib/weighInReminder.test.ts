// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_REMINDER,
  formatReminderTime,
  getReminderSettings,
  parseReminderTime,
  reminderTimes,
  setReminderSettings,
} from "@/lib/weighInReminder";

// Local-time constructors, so nothing depends on the timezone tests run in.
const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime();

afterEach(() => {
  window.localStorage.clear();
});

describe("reminderTimes", () => {
  const settings = { hour: 7, minute: 30 };

  it("includes today when the time is still ahead and nothing is logged yet", () => {
    const times = reminderTimes(at(12, 4, 6), settings, false, 3);
    expect(times).toEqual([at(12, 4, 7, 30), at(12, 5, 7, 30), at(12, 6, 7, 30)]);
  });

  it("skips today once a weigh-in is already logged", () => {
    const times = reminderTimes(at(12, 4, 6), settings, true, 3);
    expect(times).toEqual([at(12, 5, 7, 30), at(12, 6, 7, 30)]);
  });

  it("starts tomorrow when today's time has already passed", () => {
    const times = reminderTimes(at(12, 4, 9), settings, false, 3);
    expect(times).toEqual([at(12, 5, 7, 30), at(12, 6, 7, 30)]);
  });

  it("keeps the wall-clock time across the March clock change", () => {
    // UK clocks go forward on Sun 29 Mar 2027.
    const now = new Date(2027, 2, 27, 12).getTime();
    const times = reminderTimes(now, settings, false, 4);
    for (const t of times) {
      expect(new Date(t).getHours()).toBe(7);
      expect(new Date(t).getMinutes()).toBe(30);
    }
  });

  it("defaults to two weeks ahead", () => {
    expect(reminderTimes(at(12, 4, 6), settings, false)).toHaveLength(14);
  });
});

describe("reminder settings", () => {
  it("defaults to off at 07:30 and ignores junk", () => {
    expect(getReminderSettings()).toEqual(DEFAULT_REMINDER);
    window.localStorage.setItem("ue:weighInReminder", "not json");
    expect(getReminderSettings()).toEqual(DEFAULT_REMINDER);
    window.localStorage.setItem(
      "ue:weighInReminder",
      JSON.stringify({ enabled: true, hour: 31, minute: 0 }),
    );
    expect(getReminderSettings()).toEqual(DEFAULT_REMINDER);
  });

  it("round-trips a chosen time", () => {
    setReminderSettings({ enabled: true, hour: 6, minute: 45 });
    expect(getReminderSettings()).toEqual({ enabled: true, hour: 6, minute: 45 });
  });
});

describe("time input helpers", () => {
  it("formats and parses HH:MM", () => {
    expect(formatReminderTime(7, 5)).toBe("07:05");
    expect(parseReminderTime("06:45")).toEqual({ hour: 6, minute: 45 });
  });

  it("rejects values that are not a valid time", () => {
    expect(parseReminderTime("")).toBeNull();
    expect(parseReminderTime("25:00")).toBeNull();
    expect(parseReminderTime("7:30")).toBeNull();
  });
});
