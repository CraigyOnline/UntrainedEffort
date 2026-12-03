import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDb, type WeighIn } from "@/lib/db";
import { addCalendarDays, formatRelativeDate } from "@/lib/format";
import { isHealthConnectPlatform } from "@/lib/healthConnect";
import { formatWeight, getWeightUnit } from "@/lib/units";
import { roundKg, weeklyWeights } from "@/lib/weighIns";

const CHART_DAYS = 60;
const WEEKS_LISTED = 8;

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function formatShortDate(t: number): string {
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * Body-weight trend from the weigh-ins the app has copied from Health
 * Connect: the latest reading, a daily chart, and weekly averages — the
 * averages are what to watch, since single readings swing with water.
 */
export function BodySection() {
  const weighIns = useLiveQuery(
    () =>
      typeof window === "undefined"
        ? Promise.resolve<WeighIn[]>([])
        : getDb().weighIns.orderBy("at").toArray(),
    [],
  );
  const unit = getWeightUnit();

  const { daily, weeks, latest } = useMemo(() => {
    const all = weighIns ?? [];
    const todayEnd = addCalendarDays(startOfDay(Date.now()), 1);
    const chartStart = addCalendarDays(todayEnd, -CHART_DAYS);

    // One point per local day (the day's average), so two weigh-ins in a
    // day don't draw a zig-zag.
    const byDay = new Map<number, { sum: number; n: number }>();
    for (const w of all) {
      if (w.at < chartStart) continue;
      const day = startOfDay(w.at);
      const entry = byDay.get(day) ?? { sum: 0, n: 0 };
      entry.sum += w.kg;
      entry.n += 1;
      byDay.set(day, entry);
    }
    const daily = [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([day, { sum, n }]) => ({ label: formatShortDate(day), kg: roundKg(sum / n) }));

    const weeks = weeklyWeights(all, todayEnd, WEEKS_LISTED)
      .filter((w) => w.averageKg !== null)
      .reverse();

    return { daily, weeks, latest: all.length ? all[all.length - 1] : null };
  }, [weighIns]);

  if (weighIns === undefined) return null;

  if (!latest) {
    return (
      <p className="text-sm text-muted-foreground">
        {isHealthConnectPlatform()
          ? "No weigh-ins yet. Connect Health Connect in Settings, then weigh yourself on your scales and open the app again."
          : "Weigh-ins come from Health Connect, which is only available in the Android app."}
      </p>
    );
  }

  const kgs = daily.map((d) => d.kg);
  const yMin = Math.floor(Math.min(...kgs) - 0.5);
  const yMax = Math.ceil(Math.max(...kgs) + 0.5);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl bg-card p-3">
        <p className="text-xs text-muted-foreground">Latest weigh-in</p>
        <p className="mt-0.5 text-xl font-bold">{formatWeight(roundKg(latest.kg), unit)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{formatRelativeDate(latest.at)}</p>
      </div>

      {daily.length >= 2 && (
        <div className="h-40 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={daily} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                width={32}
                domain={[yMin, yMax]}
              />
              <Tooltip
                formatter={(value: number) => [formatWeight(value, unit), "Weight"]}
                contentStyle={{
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="kg"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 2, fill: "var(--primary)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Weekly averages
        </p>
        <div className="flex flex-col gap-2">
          {weeks.map((w, i) => {
            const older = weeks[i + 1]?.averageKg ?? null;
            const diff = older === null ? null : roundKg(w.averageKg!) - roundKg(older);
            return (
              <div
                key={w.start}
                className="flex items-baseline justify-between gap-2 rounded-2xl bg-card p-3"
              >
                <p className="text-sm">
                  Week ending {formatShortDate(addCalendarDays(w.start, 6))}
                </p>
                <p className="text-sm font-medium">
                  {formatWeight(roundKg(w.averageKg!), unit)}
                  {diff !== null && Math.abs(diff) >= 0.05 && (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {diff > 0 ? "+" : "−"}
                      {formatWeight(roundKg(Math.abs(diff)), unit)}
                    </span>
                  )}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
