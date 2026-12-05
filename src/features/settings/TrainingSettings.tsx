import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { StepperInput } from "@/components/forms/NumberInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  getBarWeightKg,
  setBarWeightKg,
  getAvailablePlatesKg,
  setAvailablePlatesKg,
  DEFAULT_PLATE_OPTIONS,
} from "@/lib/plateCalculator";
import {
  getProgressionSuggestionsEnabled,
  setProgressionSuggestionsEnabled,
} from "@/lib/progressionSuggestions";
import {
  displayWeightToKg,
  getWeightStepperConfig,
  getWeightUnit,
  kgToDisplayWeight,
  type WeightUnit,
} from "@/lib/units";
import {
  DEFAULT_REVIEW_DAY,
  getWeeklyReviewDay,
  REVIEW_DAY_NAMES,
  setWeeklyReviewDay,
  type ReviewDay,
} from "@/lib/weeklySummary";

export function TrainingSettings() {
  // Read-only here: the unit itself is chosen under Units & display, and
  // this page reads it again each time it opens.
  const [weightUnit, setWeightUnitState] = useState<WeightUnit>("kg");
  useEffect(() => {
    setWeightUnitState(getWeightUnit());
  }, []);

  // ── Progression suggestions ──────────────────────────────────────────
  const [progressionSuggestionsEnabled, setProgressionSuggestionsEnabledState] = useState(true);
  useEffect(() => {
    setProgressionSuggestionsEnabledState(getProgressionSuggestionsEnabled());
  }, []);

  function handleProgressionSuggestionsChange(checked: boolean) {
    setProgressionSuggestionsEnabledState(checked);
    setProgressionSuggestionsEnabled(checked);
  }

  // ── Weekly review day ────────────────────────────────────────────────
  const [weeklyReviewDay, setWeeklyReviewDayState] = useState<ReviewDay>(DEFAULT_REVIEW_DAY);
  useEffect(() => {
    setWeeklyReviewDayState(getWeeklyReviewDay());
  }, []);

  function handleWeeklyReviewDayChange(value: string) {
    const day = Number(value) as ReviewDay;
    setWeeklyReviewDayState(day);
    setWeeklyReviewDay(day);
  }

  // ── Plate calculator (bar weight + available plates) ────────────────
  const [barWeightKg, setBarWeightKgState] = useState<number>(20);
  useEffect(() => {
    setBarWeightKgState(getBarWeightKg());
  }, []);

  function handleBarWeightChange(displayValue: number) {
    const kg = displayWeightToKg(displayValue, weightUnit);
    setBarWeightKgState(kg);
    setBarWeightKg(kg);
  }

  const [availablePlatesKg, setAvailablePlatesKgState] = useState<number[]>([]);
  useEffect(() => {
    setAvailablePlatesKgState(getAvailablePlatesKg());
  }, []);

  function isPlateSelected(displayValue: number): boolean {
    const kg = displayWeightToKg(displayValue, weightUnit);
    return availablePlatesKg.some((p) => Math.abs(p - kg) < 0.01);
  }

  function togglePlate(displayValue: number) {
    const kg = displayWeightToKg(displayValue, weightUnit);
    const isSelected = isPlateSelected(displayValue);
    const next = isSelected
      ? availablePlatesKg.filter((p) => Math.abs(p - kg) >= 0.01)
      : [...availablePlatesKg, kg];
    setAvailablePlatesKgState(next);
    setAvailablePlatesKg(next);
  }

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm">Progression suggestions</p>
          <p className="text-xs text-muted-foreground">
            After a workout, occasionally suggest adding a rep or a bit of weight — or easing off —
            based on how the last couple of sessions went.
          </p>
        </div>
        <Switch
          checked={progressionSuggestionsEnabled}
          onCheckedChange={handleProgressionSuggestionsChange}
        />
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
        <div className="min-w-0">
          <p className="text-sm">Weekly review day</p>
          <p className="text-xs text-muted-foreground">
            The weekly summary covers the seven days ending on this day, and shows on Overview that
            day and the next.
          </p>
        </div>
        <Select value={String(weeklyReviewDay)} onValueChange={handleWeeklyReviewDayChange}>
          <SelectTrigger className="w-32 shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {REVIEW_DAY_NAMES.map((name, i) => (
              <SelectItem key={name} value={String(i)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
        <div className="min-w-0">
          <p className="text-sm">Bar weight</p>
          <p className="text-xs text-muted-foreground">
            Used by the calculator on barbell exercises to work out plates per side.
          </p>
        </div>
        <StepperInput
          value={kgToDisplayWeight(barWeightKg, weightUnit)}
          onCommit={handleBarWeightChange}
          {...getWeightStepperConfig(weightUnit)}
          min={0}
          size="compact"
          // The sibling text block above is min-w-0 (free to shrink), so
          // without this the flex row squeezes the stepper and its
          // overflow-hidden clips the "+" button.
          className="shrink-0"
        />
      </div>

      <div className="mt-4 border-t border-border/50 pt-4">
        <p className="text-sm">Available plates</p>
        <p className="text-xs text-muted-foreground">
          Which plates the calculator assumes you have an unlimited supply of.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {DEFAULT_PLATE_OPTIONS[weightUnit].map((displayValue) => {
            const selected = isPlateSelected(displayValue);
            return (
              <button
                key={displayValue}
                type="button"
                onClick={() => togglePlate(displayValue)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-muted-foreground active:bg-secondary/70"
                }`}
              >
                {displayValue}
              </button>
            );
          })}
        </div>
      </div>

      <Link
        to="/settings/equipment"
        className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4 active:opacity-70"
      >
        <div className="min-w-0">
          <p className="text-sm">Equipment</p>
          <p className="text-xs text-muted-foreground">
            Your plates, handles and dumbbell pairs, so weight changes are ones you can load
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </section>
  );
}
