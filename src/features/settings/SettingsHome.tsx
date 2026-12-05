import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChevronRight,
  HeartPulse,
  Info,
  Database,
  MonitorSmartphone,
  Ruler,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { APP_VERSION } from "@/features/settings/appInfo";
import { getDb, type WeighIn } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { getHapticsEnabled } from "@/lib/haptics";
import { getKeepAwakeDefault } from "@/lib/keepAwake";
import { getProgressionSuggestionsEnabled } from "@/lib/progressionSuggestions";
import { formatReminderTime, getReminderSettings } from "@/lib/weighInReminder";
import { roundKg } from "@/lib/weighIns";
import { formatWeight, getDistanceSystem, getWeightUnit } from "@/lib/units";
import { getWeeklyReviewDay, REVIEW_DAY_NAMES } from "@/lib/weeklySummary";
import { useDatabaseStats } from "@/hooks/useDatabaseStats";

const onOff = (on: boolean) => (on ? "on" : "off");

interface Summaries {
  workout: string;
  units: string;
  training: string;
  reminder: string;
}

/** Everything here lives in localStorage, so it is read after mount. */
function readSummaries(): Summaries {
  const reminder = getReminderSettings();
  return {
    workout: `Keep awake ${onOff(getKeepAwakeDefault())} · Haptics ${onOff(getHapticsEnabled())}`,
    units: `${getWeightUnit() === "kg" ? "Kg" : "Lb"} · ${getDistanceSystem() === "km" ? "Km" : "Mi"}`,
    training: `Suggestions ${onOff(getProgressionSuggestionsEnabled())} · Review on ${REVIEW_DAY_NAMES[getWeeklyReviewDay()]}`,
    reminder: reminder.enabled
      ? `Reminder ${formatReminderTime(reminder.hour, reminder.minute)}`
      : "Reminder off",
  };
}

interface GroupRow {
  to:
    | "/settings/workout"
    | "/settings/units"
    | "/settings/training"
    | "/settings/health"
    | "/settings/data"
    | "/settings/about";
  icon: LucideIcon;
  title: string;
  summary: string;
}

export function SettingsHome() {
  const [summaries, setSummaries] = useState<Summaries | null>(null);
  useEffect(() => {
    setSummaries(readSummaries());
  }, []);

  const stats = useDatabaseStats();
  const latest = useLiveQuery(
    () =>
      typeof window === "undefined"
        ? Promise.resolve<WeighIn | undefined>(undefined)
        : getDb().weighIns.orderBy("at").last(),
    [],
  );

  const dataSummary = [
    stats.workoutCount === undefined ? null : `${stats.workoutCount} workouts`,
    stats.estimatedBytes === null ? null : formatBytes(stats.estimatedBytes),
  ]
    .filter(Boolean)
    .join(" · ");
  const healthSummary = [
    latest ? formatWeight(roundKg(latest.kg), getWeightUnit()) : "Body weight",
    summaries?.reminder,
  ]
    .filter(Boolean)
    .join(" · ");

  const rows: GroupRow[] = [
    {
      to: "/settings/workout",
      icon: MonitorSmartphone,
      title: "Workout",
      summary: summaries?.workout ?? "",
    },
    {
      to: "/settings/units",
      icon: Ruler,
      title: "Units & display",
      summary: summaries?.units ?? "",
    },
    {
      to: "/settings/training",
      icon: TrendingUp,
      title: "Progression & equipment",
      summary: summaries?.training ?? "",
    },
    { to: "/settings/health", icon: HeartPulse, title: "Health & body", summary: healthSummary },
    { to: "/settings/data", icon: Database, title: "Data & backup", summary: dataSummary },
    {
      to: "/settings/about",
      icon: Info,
      title: "About",
      summary: `Version ${APP_VERSION} · Licence`,
    },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-card">
      {rows.map((row, i) => (
        <Link
          key={row.to}
          to={row.to}
          className={`flex items-center gap-3 px-5 py-4 active:bg-secondary/50 ${
            i > 0 ? "border-t border-border/50" : ""
          }`}
        >
          <row.icon className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{row.title}</p>
            <p className="truncate text-xs text-muted-foreground">{row.summary || " "}</p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}
    </div>
  );
}
