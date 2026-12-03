import { useEffect } from "react";
import { syncWeighIns } from "@/lib/weighIns";

/**
 * Keeps the app's weigh-in history up to date from Health Connect: once
 * on launch and again whenever the app comes back to the foreground (the
 * sync itself rate-limits). Renders nothing, and does nothing off Android.
 */
export function WeighInSync() {
  useEffect(() => {
    void syncWeighIns();
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncWeighIns();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return null;
}
