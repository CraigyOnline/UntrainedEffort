import { useState } from "react";
import {
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  RECENT_ROUTINE_WINDOW_DAYS,
  describeProposedValue,
  type OtherRoutineOption,
} from "@/features/workout/workoutHelpers";
import type { SharedPairInfo, SharedPairOption } from "@/features/equipment/sharedPair";
import type { ProgressionSuggestion } from "@/lib/progressionSuggestions";
import { formatWeight, getWeightUnit } from "@/lib/units";

/**
 * Shown after a progression suggestion is accepted (from either the
 * post-workout dialog or the Overview page) when the same exercise also
 * has a routine-defined target in other routines. Only ever raised when
 * `options` is non-empty — see findOtherRoutinesForExercise, which is
 * also what already excluded the routine the suggestion came from.
 *
 * Routines untouched for more than RECENT_ROUTINE_WINDOW_DAYS start
 * tucked behind "show excluded routines" so a routine that's fallen out
 * of rotation doesn't clutter the list — but stay reachable, since the
 * exercise is still technically there and someone might pick it back up.
 * Unchecked is the default and the safe choice for every row here, same
 * as the main suggestions dialog.
 */
export function UpdateOtherRoutinesDialog({
  exerciseName,
  suggestion,
  options,
  shared = null,
  onResolve,
}: {
  exerciseName: string;
  suggestion: ProgressionSuggestion;
  options: OtherRoutineOption[];
  /** Other exercises on the same dumbbell pair, offered the same weight. */
  shared?: SharedPairInfo | null;
  onResolve: (selectedRoutineIds: number[], selectedShared: SharedPairOption[]) => void;
}) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [checkedShared, setCheckedShared] = useState<Set<string>>(new Set());
  const [showExcluded, setShowExcluded] = useState(false);

  const recent = options.filter(
    (o) => o.daysSinceLastUsed != null && o.daysSinceLastUsed <= RECENT_ROUTINE_WINDOW_DAYS,
  );
  const excluded = options.filter(
    (o) => !(o.daysSinceLastUsed != null && o.daysSinceLastUsed <= RECENT_ROUTINE_WINDOW_DAYS),
  );

  function toggle(routineId: number | undefined) {
    if (routineId == null) return;
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(routineId)) next.delete(routineId);
      else next.add(routineId);
      return next;
    });
  }

  function toggleShared(key: string) {
    setCheckedShared((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const sharedOptions = shared?.options ?? [];
  const totalChecked = checked.size + checkedShared.size;

  function renderRow(option: OtherRoutineOption) {
    const routineId = option.routine.id;
    if (routineId == null) return null;
    const isRecent =
      option.daysSinceLastUsed != null && option.daysSinceLastUsed <= RECENT_ROUTINE_WINDOW_DAYS;
    return (
      <label
        key={routineId}
        className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/50 p-3"
      >
        <Checkbox
          className="mt-0.5"
          checked={checked.has(routineId)}
          onCheckedChange={() => toggle(routineId)}
        />
        <div className="min-w-0">
          <p className="text-sm font-medium">{option.routine.name}</p>
          <p className="text-xs text-muted-foreground">
            {isRecent
              ? `Currently ${formatWeight(option.currentWeight, getWeightUnit())} × ${option.currentReps} reps`
              : option.daysSinceLastUsed == null
                ? "Never used"
                : `Last used ${option.daysSinceLastUsed} days ago`}
          </p>
        </div>
      </label>
    );
  }

  return (
    <AlertDialogContent className="flex max-h-[85vh] flex-col">
      <AlertDialogHeader>
        <AlertDialogTitle>
          {options.length > 0 ? "Update your other routines?" : "Move the shared dumbbells too?"}
        </AlertDialogTitle>
        <AlertDialogDescription>
          This updates {exerciseName} to {describeProposedValue(suggestion)}.
          {options.length > 0 &&
            " It's also in these routines — leave any unchecked to keep them as they are."}
          {sharedOptions.length > 0 &&
            ` ${shared?.pairName} dumbbells are also used by the exercises below. Once you've changed them they'll be ${formatWeight(suggestion.proposedWeight, getWeightUnit())} too, so tick any you want moved with them.`}
        </AlertDialogDescription>
      </AlertDialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto py-1">
        {recent.length > 0 && (
          <p className="ml-0.5 text-[11px] text-muted-foreground">Recently used routines</p>
        )}
        {recent.map(renderRow)}
        {showExcluded && excluded.map(renderRow)}
        {sharedOptions.length > 0 && (
          <p className="ml-0.5 mt-1 text-[11px] text-muted-foreground">
            Same dumbbells ({shared?.pairName})
          </p>
        )}
        {sharedOptions.map((option) => (
          <label
            key={option.key}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/50 p-3"
          >
            <Checkbox
              className="mt-0.5"
              checked={checkedShared.has(option.key)}
              onCheckedChange={() => toggleShared(option.key)}
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">{option.exerciseName}</p>
              <p className="text-xs text-muted-foreground">
                {option.routine.name} · currently{" "}
                {formatWeight(option.currentWeight, getWeightUnit())} × {option.currentReps} reps
              </p>
            </div>
          </label>
        ))}
      </div>

      {excluded.length > 0 && (
        <button
          type="button"
          className="py-1.5 text-center text-xs font-medium text-primary"
          onClick={() => setShowExcluded((s) => !s)}
        >
          {showExcluded ? "Hide excluded routines" : `Show excluded routines (${excluded.length})`}
        </button>
      )}

      <AlertDialogFooter>
        <AlertDialogAction
          onClick={() =>
            onResolve(
              [...checked],
              sharedOptions.filter((o) => checkedShared.has(o.key)),
            )
          }
        >
          {totalChecked === 0
            ? "Keep as they are"
            : `Apply to ${totalChecked} ${totalChecked === 1 ? "item" : "items"}`}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
