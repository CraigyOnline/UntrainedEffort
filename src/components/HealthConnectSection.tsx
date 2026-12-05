import { useEffect, useState } from "react";
import { HeartPulse } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  connectHealthConnect,
  isHealthConnectPlatform,
  readLatestWeight,
  type HealthConnectResult,
} from "@/lib/healthConnect";
import { formatRelativeDate } from "@/lib/format";
import { formatWeight, getWeightUnit } from "@/lib/units";
import { roundKg, syncWeighIns } from "@/lib/weighIns";

/**
 * Settings card for connecting to Android's Health Connect. Android only —
 * renders nothing on the web or any other platform. For now it connects
 * (read-only, weight) and shows the latest weigh-in as proof it works.
 */
export function HealthConnectSection() {
  const [supported] = useState(isHealthConnectPlatform);
  const [result, setResult] = useState<HealthConnectResult | null>(null);
  const [busy, setBusy] = useState(false);

  // Quietly check on open whether access was already granted earlier.
  useEffect(() => {
    if (!supported) return;
    void readLatestWeight().then((r) => {
      if (r.ok) setResult(r);
    });
  }, [supported]);

  if (!supported) return null;

  async function handleConnect() {
    setBusy(true);
    const connection = await connectHealthConnect();
    setResult(connection);
    // Copy the readings into the app straight away rather than waiting
    // for the next launch.
    if (connection.ok) await syncWeighIns({ force: true });
    setBusy(false);
  }

  const connected = result?.ok === true;

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-5">
      <div className="mb-4 flex items-center gap-2">
        <HeartPulse className="h-4 w-4 text-primary" />
        <h2 className="text-base font-semibold">Health Connect</h2>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm">{connected ? "Connected" : "Body weight from your scales"}</p>
          <p className="text-xs text-muted-foreground">
            {result?.ok
              ? result.latestWeight
                ? `Latest weigh-in: ${formatWeight(roundKg(result.latestWeight.kg), getWeightUnit())} · ${formatRelativeDate(result.latestWeight.at)}`
                : "Connected, but no weigh-ins found in the last 30 days."
              : result
                ? result.reason
                : "Read-only. The app only reads your weight and never writes to Health Connect."}
          </p>
        </div>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConnect()}>
          {busy ? "Connecting…" : connected ? "Refresh" : "Connect"}
        </Button>
      </div>
      {result && !result.ok && result.trace.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground">
          {result.trace.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
