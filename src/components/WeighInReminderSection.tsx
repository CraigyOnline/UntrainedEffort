import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_REMINDER,
  formatReminderTime,
  getReminderSettings,
  isReminderSupported,
  parseReminderTime,
  refreshWeighInReminder,
  requestReminderPermission,
  setReminderSettings,
  type WeighInReminderSettings,
} from "@/lib/weighInReminder";

/**
 * Settings card for the daily weigh-in reminder. Needs the Android app
 * (the reminder is a notification the phone fires itself), so it renders
 * nothing on the web.
 */
export function WeighInReminderSection() {
  const [supported] = useState(isReminderSupported);
  const [settings, setSettings] = useState<WeighInReminderSettings>(DEFAULT_REMINDER);
  const [blocked, setBlocked] = useState(false);

  // Saved settings live in localStorage, so they're read after mount.
  useEffect(() => {
    setSettings(getReminderSettings());
  }, []);

  if (!supported) return null;

  async function save(next: WeighInReminderSettings) {
    setSettings(next);
    setReminderSettings(next);
    await refreshWeighInReminder();
  }

  async function handleToggle(enabled: boolean) {
    if (enabled) {
      const granted = await requestReminderPermission();
      setBlocked(!granted);
      if (!granted) return;
    } else {
      setBlocked(false);
    }
    await save({ ...settings, enabled });
  }

  async function handleTimeChange(value: string) {
    const time = parseReminderTime(value);
    if (time) await save({ ...settings, ...time });
  }

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-5">
      <div className="mb-4 flex items-center gap-2">
        <BellRing className="h-4 w-4 text-primary" />
        <h2 className="text-base font-semibold">Weigh-in reminder</h2>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm">Remind me to weigh in</p>
          <p className="text-xs text-muted-foreground">
            A notification each day at this time. It's skipped on days you've already weighed in.
          </p>
        </div>
        <Switch checked={settings.enabled} onCheckedChange={(v) => void handleToggle(v)} />
      </div>
      {settings.enabled && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <p className="text-sm">Time</p>
          <input
            type="time"
            value={formatReminderTime(settings.hour, settings.minute)}
            onChange={(e) => void handleTimeChange(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-sm"
          />
        </div>
      )}
      {blocked && (
        <p className="mt-3 text-xs text-destructive">
          Notifications are blocked for this app. Allow them in Android Settings → Apps → Untrained
          Effort → Notifications, then switch this on again.
        </p>
      )}
    </section>
  );
}
