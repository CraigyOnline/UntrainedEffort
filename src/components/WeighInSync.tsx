import { useEffect } from "react";
import { syncWeighIns } from "@/lib/weighIns";
import { refreshWeighInReminder } from "@/lib/weighInReminder";

/**
 * Keeps the app's weigh-in history up to date from Health Connect, and the
 * daily reminder in step with it: once on launch and again whenever the app
 * comes back to the foreground (the sync itself rate-limits). Renders
 * nothing, and does nothing off Android.
 */
export function WeighInSync() {
  useEffect(() => {
    // Sync first so the reminder knows whether today's weigh-in is done.
    const run = async () => {
      await syncWeighIns();
      await refreshWeighInReminder();
    };
    void run();
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return null;
}
