import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getDb, type Routine, type Workout } from "@/lib/db";
import { setCustomExercisesSnapshot } from "@/lib/customExercisesStore";
import { getEquipment, sanitizeEquipment, setEquipment } from "@/lib/equipment";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { HealthConnectSection } from "@/components/HealthConnectSection";
import { WeighInReminderSection } from "@/components/WeighInReminderSection";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_REVIEW_DAY,
  getWeeklyReviewDay,
  REVIEW_DAY_NAMES,
  setWeeklyReviewDay,
  type ReviewDay,
} from "@/lib/weeklySummary";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Download,
  Upload,
  Info,
  FileText,
  Database,
  Wrench,
  MonitorSmartphone,
  ChevronRight,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { getKeepAwakeDefault, setKeepAwakeDefault } from "@/lib/keepAwake";
import { getHapticsEnabled, setHapticsEnabled } from "@/lib/haptics";
import { getRestSoundEnabled, setRestSoundEnabled } from "@/lib/restSound";
import { getBodyType, setBodyType, type BodyType } from "@/lib/bodyType";
import {
  getWeightUnit,
  setWeightUnit,
  getDistanceSystem,
  setDistanceSystem,
  displayWeightToKg,
  kgToDisplayWeight,
  getWeightStepperConfig,
  type WeightUnit,
  type DistanceSystem,
} from "@/lib/units";
import {
  getBarWeightKg,
  setBarWeightKg,
  getAvailablePlatesKg,
  setAvailablePlatesKg,
  DEFAULT_PLATE_OPTIONS,
} from "@/lib/plateCalculator";
import { StepperInput } from "@/components/forms/NumberInput";
import {
  getRoutineUpdatePromptEnabled,
  setRoutineUpdatePromptEnabled,
} from "@/lib/routineUpdatePrompt";
import {
  getProgressionSuggestionsEnabled,
  setProgressionSuggestionsEnabled,
} from "@/lib/progressionSuggestions";
import { useDatabaseStats } from "@/hooks/useDatabaseStats";
import {
  exportBackup,
  equipmentEntryCount,
  isBackupPayload,
  sanitizeWeighIns,
  remapRoutineId,
  SCHEMA_VERSION,
  type BackupPayload,
  routineFingerprint,
  splitNewWorkouts,
} from "@/lib/backup";
import { formatDate, formatBytes } from "@/lib/format";
import { syncWorkoutIntegrity } from "@/lib/workoutIntegrity";

const APP_VERSION = "1.0.0";

export const Route = createFileRoute("/_app/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Untrained Effort" },
      { name: "description", content: "App settings, backup, restore and licenses." },
    ],
  }),
  component: SettingsPage,
});

type Category =
  | "routines"
  | "workouts"
  | "prHistory"
  | "exerciseSettings"
  | "customExercises"
  | "weighIns"
  | "equipment";

// PR Records is deliberately excluded from import: Personal Records are
// always fully recalculated from whichever workouts exist after an import
// (see runImport below), never written from a backup's prHistory data, so
// it was never a real, independent selection to begin with. Export keeps
// the full Category list — prHistory there genuinely is written to the
// file and is a meaningful thing to include or leave out.
type ImportCategory = Exclude<Category, "prHistory">;

function categoryLabel(c: Category): string {
  if (c === "routines") return "Routines";
  if (c === "workouts") return "Workout History";
  if (c === "prHistory") return "PR Records";
  if (c === "customExercises") return "Custom Exercises";
  if (c === "weighIns") return "Weigh-ins";
  if (c === "equipment") return "Equipment";
  return "Exercise Rest Times";
}

function importCategoryCount(payload: BackupPayload, c: Category): number {
  if (c === "routines") return payload.routines.length;
  if (c === "workouts") return payload.workouts.length;
  if (c === "prHistory") return payload.prHistory.length;
  if (c === "customExercises") return payload.customExercises?.length ?? 0;
  if (c === "weighIns") return payload.weighIns?.length ?? 0;
  if (c === "equipment") return equipmentEntryCount(payload.equipment);
  // Absent on backups taken before this field existed — same as empty.
  return payload.exerciseSettings?.length ?? 0;
}

function SettingsPage() {
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Export dialog state ─────────────────────────────────────────────
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSelected, setExportSelected] = useState<Record<Category, boolean>>({
    routines: true,
    workouts: true,
    prHistory: true,
    exerciseSettings: true,
    customExercises: true,
    weighIns: true,
    equipment: true,
  });
  const [exportCounts, setExportCounts] = useState<Record<Category, number> | null>(null);

  // ── Import dialog state ─────────────────────────────────────────────
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [importPayload, setImportPayload] = useState<BackupPayload | null>(null);
  const [importSelected, setImportSelected] = useState<Record<ImportCategory, boolean>>({
    routines: true,
    workouts: true,
    exerciseSettings: true,
    customExercises: true,
    weighIns: true,
    equipment: true,
  });
  const [replaceConfirmOpen, setReplaceConfirmOpen] = useState(false);

  // ── Database statistics (shared with the Database Maintenance screen) ──
  const stats = useDatabaseStats();

  // ── Keep screen awake default ───────────────────────────────────────
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(false);
  useEffect(() => {
    setKeepAwakeEnabled(getKeepAwakeDefault());
  }, []);

  function handleKeepAwakeChange(checked: boolean) {
    setKeepAwakeEnabled(checked);
    setKeepAwakeDefault(checked);
  }

  // ── Haptic feedback ──────────────────────────────────────────────────
  const [hapticsEnabled, setHapticsEnabledState] = useState(true);
  useEffect(() => {
    setHapticsEnabledState(getHapticsEnabled());
  }, []);

  function handleHapticsChange(checked: boolean) {
    setHapticsEnabledState(checked);
    setHapticsEnabled(checked);
  }

  // ── Rest timer sound ─────────────────────────────────────────────────
  const [restSoundEnabled, setRestSoundEnabledState] = useState(true);
  useEffect(() => {
    setRestSoundEnabledState(getRestSoundEnabled());
  }, []);

  function handleRestSoundChange(checked: boolean) {
    setRestSoundEnabledState(checked);
    setRestSoundEnabled(checked);
  }

  // ── Muscle map body type ─────────────────────────────────────────────
  const [bodyType, setBodyTypeState] = useState<BodyType>("male");
  useEffect(() => {
    setBodyTypeState(getBodyType());
  }, []);

  function handleBodyTypeChange(value: string) {
    const next = value as BodyType;
    setBodyTypeState(next);
    setBodyType(next);
  }

  // ── Weight unit ──────────────────────────────────────────────────────
  const [weightUnit, setWeightUnitState] = useState<WeightUnit>("kg");
  useEffect(() => {
    setWeightUnitState(getWeightUnit());
  }, []);

  function handleWeightUnitChange(value: string) {
    const next = value as WeightUnit;
    setWeightUnitState(next);
    setWeightUnit(next);
  }

  // ── Distance unit (cardio: running/cycling only — see units.ts) ────────
  const [distanceSystem, setDistanceSystemState] = useState<DistanceSystem>("km");
  useEffect(() => {
    setDistanceSystemState(getDistanceSystem());
  }, []);

  function handleDistanceSystemChange(value: string) {
    const next = value as DistanceSystem;
    setDistanceSystemState(next);
    setDistanceSystem(next);
  }

  // ── "Update Routine?" prompt ──────────────────────────────────────────
  const [routineUpdatePromptEnabled, setRoutineUpdatePromptEnabledState] = useState(true);
  useEffect(() => {
    setRoutineUpdatePromptEnabledState(getRoutineUpdatePromptEnabled());
  }, []);

  function handleRoutineUpdatePromptChange(checked: boolean) {
    setRoutineUpdatePromptEnabledState(checked);
    setRoutineUpdatePromptEnabled(checked);
  }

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

  // ── Export flow ──────────────────────────────────────────────────────

  async function openExportDialog() {
    const db = getDb();
    const [routines, workouts, prHistory, exerciseSettings, customExercises, weighIns] =
      await Promise.all([
        db.routines.count(),
        db.workouts.count(),
        db.prHistory.count(),
        db.exerciseSettings.count(),
        db.customExercises.count(),
        db.weighIns.count(),
      ]);
    setExportCounts({
      routines,
      workouts,
      prHistory,
      exerciseSettings,
      customExercises,
      weighIns,
      equipment: equipmentEntryCount(getEquipment()),
    });
    setExportSelected({
      routines: true,
      workouts: true,
      prHistory: true,
      exerciseSettings: true,
      customExercises: true,
      weighIns: true,
      equipment: true,
    });
    setExportOpen(true);
  }

  async function confirmExport() {
    const anySelected = Object.values(exportSelected).some(Boolean);
    if (!anySelected) {
      toast.error("Select at least one category to export", { duration: 4000 });
      return;
    }
    const ok = await exportBackup(exportSelected);
    if (ok) setExportOpen(false);
  }

  // ── Import flow ──────────────────────────────────────────────────────

  function triggerFilePick() {
    fileRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!isBackupPayload(parsed)) {
        toast.error("Invalid backup file", { duration: 4000 });
        return;
      }
      if (parsed.schemaVersion !== SCHEMA_VERSION) {
        toast.error(`Unsupported schema version: ${parsed.schemaVersion}`, { duration: 4000 });
        return;
      }

      setImportPayload(parsed);
      setImportMode("merge");
      // Only pre-select categories that actually contain data in this file.
      setImportSelected({
        routines: parsed.routines.length > 0,
        workouts: parsed.workouts.length > 0,
        exerciseSettings: (parsed.exerciseSettings?.length ?? 0) > 0,
        customExercises: (parsed.customExercises?.length ?? 0) > 0,
        weighIns: (parsed.weighIns?.length ?? 0) > 0,
        equipment: equipmentEntryCount(parsed.equipment) > 0,
      });
    } catch (err) {
      console.error(err);
      toast.error("Could not read backup file", { duration: 4000 });
    }
  }

  function startImport() {
    if (!importPayload) return;
    const anySelected = Object.values(importSelected).some(Boolean);
    if (!anySelected) {
      toast.error("Select at least one category to import", { duration: 4000 });
      return;
    }
    if (importMode === "replace") {
      setReplaceConfirmOpen(true);
    } else {
      runImport();
    }
  }

  async function runImport() {
    if (!importPayload) return;
    const payload = importPayload;
    const selected = importSelected;
    const mode = importMode;

    // Sessions and routines already in the app are skipped rather than
    // added again, so importing the same backup twice can't double them.
    let skippedRoutines = 0;
    let skippedWorkouts = 0;

    try {
      const db = getDb();
      await db.transaction(
        "rw",
        [
          db.routines,
          db.workouts,
          db.prHistory,
          db.exerciseSettings,
          db.customExercises,
          db.weighIns,
        ],
        async () => {
          if (mode === "replace") {
            if (selected.routines) await db.routines.clear();
            if (selected.workouts) await db.workouts.clear();
            if (selected.exerciseSettings) await db.exerciseSettings.clear();
            if (selected.customExercises) await db.customExercises.clear();
            if (selected.weighIns) await db.weighIns.clear();
          }

          // Old routine id (as it was in the backup) → new id assigned by
          // this import. Routines are always re-added with a fresh
          // auto-increment key (see remapRoutineId's doc comment for why
          // their old id can never be preserved), so any imported
          // workout's routineId has to be translated through this map
          // rather than carried over verbatim — otherwise it either points
          // at nothing, or worse, at an unrelated routine that now
          // happens to occupy that old number.
          const routineIdMap = new Map<number, number>();

          if (selected.routines) {
            // sortOrder is assigned by each routine's position within the
            // imported list rather than copied from the payload directly.
            // This isn't a compatibility concern — even a current-schema
            // backup's routines carry sortOrder values from a different
            // database, so in merge mode they'd collide with existing
            // routines' values if copied verbatim. Offsetting by the current
            // max makes imported routines append cleanly after existing ones.
            let nextSortOrder = 0;
            if (mode === "merge") {
              const last = await db.routines.orderBy("sortOrder").last();
              nextSortOrder = (last?.sortOrder ?? -1) + 1;
            }
            // A routine already present with the same name and exercise
            // plan (or an identical one earlier in the file) isn't added
            // again; its imported workouts are pointed at the existing copy.
            const idByFingerprint = new Map<string, number>();
            for (const existing of await db.routines.toArray()) {
              if (existing.id !== undefined) {
                idByFingerprint.set(routineFingerprint(existing), existing.id);
              }
            }
            for (const r of payload.routines) {
              const { id: oldId, sortOrder: _sortOrder, ...rest } = r;
              const print = routineFingerprint(r);
              const existingId = idByFingerprint.get(print);
              if (existingId !== undefined) {
                if (oldId !== undefined) routineIdMap.set(oldId, existingId);
                skippedRoutines++;
                continue;
              }
              const newId = await db.routines.add({
                ...rest,
                sortOrder: nextSortOrder,
              } as Routine);
              idByFingerprint.set(print, newId);
              if (oldId !== undefined) routineIdMap.set(oldId, newId);
              nextSortOrder++;
            }
          }
          if (selected.workouts) {
            const { fresh, skipped } = splitNewWorkouts(
              await db.workouts.toArray(),
              payload.workouts,
            );
            skippedWorkouts = skipped;
            for (const w of fresh) {
              const { id: _id, routineId, ...rest } = w;
              await db.workouts.add({
                ...rest,
                routineId: remapRoutineId(routineId, routineIdMap),
              } as Workout);
            }
          }
          if (selected.exerciseSettings) {
            // Unlike routines/workouts (auto-increment ids, stripped and
            // reassigned above so merge mode can't collide), exerciseSettings
            // is keyed by exerciseId itself — a stable, natural key shared
            // between databases. put() is correct for both modes: replace
            // mode already cleared the table above, and merge mode
            // overwriting an existing override with the imported one is the
            // sensible reading of "merge" for a settings table (as opposed
            // to appending a duplicate, which doesn't make sense for a
            // one-row-per-exercise table).
            for (const s of payload.exerciseSettings ?? []) {
              await db.exerciseSettings.put(s);
            }
          }

          if (selected.customExercises) {
            // Same reasoning as exerciseSettings above: id is a stable,
            // self-contained key (see createCustomExercise in
            // customExercises.ts) that already uniquely identifies a given
            // custom exercise across databases, unlike routines/workouts'
            // auto-increment ids — put() overwriting an existing row with
            // the imported one is correct for merge mode (this is that
            // same exercise, not a duplicate to append), and replace mode
            // already cleared the table above.
            for (const ce of payload.customExercises ?? []) {
              await db.customExercises.put(ce);
            }
            // customExercisesStore's snapshot is normally refreshed by
            // CustomExercisesLoader's live query, which only re-fires once
            // this transaction commits — too late for syncWorkoutIntegrity
            // just below, which calls getExercise for every workout's
            // exercises while computing PRs and needs a just-imported
            // custom exercise resolvable immediately. Re-reading the table
            // (rather than merging payload.customExercises into the old
            // snapshot by hand) is correct regardless of merge vs. replace,
            // since it reflects exactly what the writes above just did.
            setCustomExercisesSnapshot(await db.customExercises.toArray());
          }

          if (selected.weighIns) {
            // Keyed by the time of the reading, so put() makes importing
            // the same backup twice harmless in either mode.
            await db.weighIns.bulkPut(sanitizeWeighIns(payload.weighIns));
          }

          // Personal Records are fully derived from workout history — an
          // imported backup's PR rows reference workoutIds from the old
          // database and can never line up with the fresh ids Dexie assigns
          // on import, so writing them directly would just recreate the
          // orphaned-PR bug this replaces. Rebuilding from whatever workouts
          // now exist is correct regardless of import mode or selection.
          await syncWorkoutIntegrity();
        },
      );

      if (selected.equipment) {
        // Not in the database, so outside the transaction above. There is
        // no sensible way to merge two equipment set-ups (which plates are
        // on which dumbbells can't be combined), so the imported one
        // replaces the current one in both modes.
        setEquipment(sanitizeEquipment(payload.equipment));
      }

      const parts: string[] = [];
      const skipNote = (skipped: number) =>
        skipped > 0 ? ` (${skipped} already there, skipped)` : "";
      if (selected.routines) {
        parts.push(
          `${payload.routines.length - skippedRoutines} routines${skipNote(skippedRoutines)}`,
        );
      }
      if (selected.workouts) {
        parts.push(
          `${payload.workouts.length - skippedWorkouts} workouts${skipNote(skippedWorkouts)}`,
        );
      }
      if (selected.exerciseSettings) {
        parts.push(`${payload.exerciseSettings?.length ?? 0} exercise rest times`);
      }
      if (selected.customExercises) {
        parts.push(`${payload.customExercises?.length ?? 0} custom exercises`);
      }
      if (selected.weighIns) {
        parts.push(`${sanitizeWeighIns(payload.weighIns).length} weigh-ins`);
      }
      if (selected.equipment) parts.push("equipment set-up");
      toast.success(
        `${mode === "replace" ? "Replaced" : "Imported"} ${parts.join(", ")}. Personal Records recalculated.`,
        { duration: 4000 },
      );
    } catch (err) {
      console.error(err);
      toast.error(mode === "replace" ? "Replace import failed" : "Import failed", {
        duration: 4000,
      });
    } finally {
      setImportPayload(null);
      setReplaceConfirmOpen(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-4 pt-6 pb-8">
      <PageHeader eyebrow="Settings">
        <p className="text-lg font-semibold leading-snug">App management &amp; data ownership</p>
      </PageHeader>

      {/* Workout */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <MonitorSmartphone className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">Workout</h2>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">Keep screen awake during workouts</p>
            <p className="text-xs text-muted-foreground">
              Applies by default whenever a workout starts. Can be overridden per workout.
            </p>
          </div>
          <Switch checked={keepAwakeEnabled} onCheckedChange={handleKeepAwakeChange} />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Haptic feedback</p>
            <p className="text-xs text-muted-foreground">
              Vibration on key actions — completing a set, finishing a workout, deleting.
            </p>
          </div>
          <Switch checked={hapticsEnabled} onCheckedChange={handleHapticsChange} />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Rest timer sound</p>
            <p className="text-xs text-muted-foreground">
              Plays a sound when a rest ends while the app is open. Follows your phone's silent
              mode.
            </p>
          </div>
          <Switch checked={restSoundEnabled} onCheckedChange={handleRestSoundChange} />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Prompt to update routine</p>
            <p className="text-xs text-muted-foreground">
              After finishing a workout that changed a routine's exercises, ask whether to save
              those changes back to it.
            </p>
          </div>
          <Switch
            checked={routineUpdatePromptEnabled}
            onCheckedChange={handleRoutineUpdatePromptChange}
          />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Muscle map body type</p>
            <p className="text-xs text-muted-foreground">
              Which body is shown on the muscle map (Overview, workout summaries, and the live HUD).
              Purely visual — doesn't affect exercise data.
            </p>
          </div>
          <RadioGroup
            value={bodyType}
            onValueChange={handleBodyTypeChange}
            className="flex shrink-0 gap-3"
          >
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="male" />
              Male
            </label>
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="female" />
              Female
            </label>
          </RadioGroup>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Weight unit</p>
            <p className="text-xs text-muted-foreground">
              Used for logging weight and viewing your history. Nothing already logged is changed —
              only how it's displayed.
            </p>
          </div>
          <RadioGroup
            value={weightUnit}
            onValueChange={handleWeightUnitChange}
            className="flex shrink-0 gap-3"
          >
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="kg" />
              Kg
            </label>
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="lb" />
              Lb
            </label>
          </RadioGroup>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Distance unit</p>
            <p className="text-xs text-muted-foreground">
              For running and cycling. Rowing, swimming and Stair Climber keep the units their
              machines actually show (metres, floors) regardless of this setting.
            </p>
          </div>
          <RadioGroup
            value={distanceSystem}
            onValueChange={handleDistanceSystemChange}
            className="flex shrink-0 gap-3"
          >
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="km" />
              Km
            </label>
            <label className="flex items-center gap-1.5 text-sm">
              <RadioGroupItem value="mi" />
              Mi
            </label>
          </RadioGroup>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
          <div className="min-w-0">
            <p className="text-sm">Progression suggestions</p>
            <p className="text-xs text-muted-foreground">
              After a workout, occasionally suggest adding a rep or a bit of weight — or easing off
              — based on how the last couple of sessions went.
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
              The weekly summary covers the seven days ending on this day, and shows on Overview
              that day and the next.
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

        <Link
          to="/settings/rest-times"
          className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4 active:opacity-70"
        >
          <div className="min-w-0">
            <p className="text-sm">Exercise Rest Times</p>
            <p className="text-xs text-muted-foreground">
              Override the automatic rest duration for specific exercises
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      </section>

      <HealthConnectSection />
      <WeighInReminderSection />

      {/* Database Management */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">Database Management</h2>
        </div>
        <dl className="space-y-2 text-sm">
          <Row
            label="Estimated database size"
            value={
              !stats.storageEstimateSupported
                ? "Not available"
                : stats.estimatedBytes === null
                  ? "Calculating…"
                  : formatBytes(stats.estimatedBytes)
            }
          />
          <Row label="Workouts" value={String(stats.workoutCount ?? 0)} />
          <Row label="Routines" value={String(stats.routineCount ?? 0)} />
          <Row label="Personal Records" value={String(stats.prCount ?? 0)} />
          <Row label="Exercises" value={String(stats.exerciseCount)} />
          <Row label="Custom exercises" value={String(stats.customExerciseCount)} />
          <Row label="Oldest Workout" value={formatDate(stats.oldestWorkout)} />
          <Row label="Latest Workout" value={formatDate(stats.latestWorkout)} />
        </dl>
        <Link
          to="/settings/database"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary/40 py-3 text-sm font-medium text-foreground/80 active:bg-secondary/70"
        >
          <Wrench className="h-4 w-4" />
          Manage Database
        </Link>
      </section>

      {/* Backup & Restore */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <Download className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">Backup & Restore</h2>
        </div>
        <p className="mb-4 text-xs text-muted-foreground">
          Export all your data to a JSON file, or restore from a previous backup.
        </p>

        <div className="flex flex-col gap-2">
          <button
            onClick={openExportDialog}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-medium text-primary-foreground active:scale-[0.99]"
          >
            <Download className="h-4 w-4" />
            Export Backup
          </button>

          <button
            onClick={triggerFilePick}
            className="flex items-center justify-center gap-2 rounded-xl bg-secondary py-3 text-sm font-medium active:scale-[0.99]"
          >
            <Upload className="h-4 w-4" />
            Import Backup
          </button>

          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </section>

      {/* App Info */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <Info className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">App Information</h2>
        </div>
        <dl className="space-y-2 text-sm">
          <Row label="App version" value={APP_VERSION} />
          <Row label="Schema version" value={String(SCHEMA_VERSION)} />
        </dl>
      </section>

      {/* License */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">License</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Untrained Effort is licensed under the{" "}
          <a
            href="https://www.gnu.org/licenses/gpl-3.0.html"
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            GNU General Public License v3.0
          </a>{" "}
          (GPL-3.0).
        </p>
      </section>

      {/* Export selection dialog */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What do you want to export?</DialogTitle>
            <DialogDescription>Choose which data to include in the backup file.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2">
            {(
              [
                "routines",
                "workouts",
                "prHistory",
                "exerciseSettings",
                "customExercises",
                "weighIns",
                "equipment",
              ] as Category[]
            ).map((c) => (
              <label key={c} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={exportSelected[c]}
                    onCheckedChange={(v) => setExportSelected((s) => ({ ...s, [c]: v === true }))}
                  />
                  {categoryLabel(c)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {exportCounts ? exportCounts[c] : "…"}
                </span>
              </label>
            ))}
          </div>

          <DialogFooter>
            <Button
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setExportOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={confirmExport}>Export</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import selection dialog */}
      <Dialog open={!!importPayload} onOpenChange={(open) => !open && setImportPayload(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What do you want to import?</DialogTitle>
            <DialogDescription>
              {importPayload
                ? `Backup from ${new Date(importPayload.exportedAt).toLocaleDateString()}. Choose which data to bring in and how.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {importPayload && (
            <>
              <div className="flex flex-col gap-3 py-2">
                {(
                  [
                    "routines",
                    "workouts",
                    "exerciseSettings",
                    "customExercises",
                    "weighIns",
                    "equipment",
                  ] as ImportCategory[]
                ).map((c) => {
                  const count = importCategoryCount(importPayload, c);
                  return (
                    <label key={c} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={importSelected[c]}
                          disabled={count === 0}
                          onCheckedChange={(v) =>
                            setImportSelected((s) => ({ ...s, [c]: v === true }))
                          }
                        />
                        {categoryLabel(c)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {count} {count === 0 ? "(empty)" : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Personal Records are recalculated automatically from imported workout history.
              </p>

              <div className="flex gap-2 rounded-lg bg-secondary/50 p-1">
                <button
                  onClick={() => setImportMode("merge")}
                  className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                    importMode === "merge"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  Merge
                </button>
                <button
                  onClick={() => setImportMode("replace")}
                  className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                    importMode === "replace"
                      ? "bg-destructive text-destructive-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  Replace
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                {importMode === "merge"
                  ? "Adds the selected data alongside what you already have."
                  : "Deletes your existing data in the selected categories first, then imports. Categories left unchecked are not affected."}
              </p>
            </>
          )}

          <DialogFooter>
            <Button
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setImportPayload(null)}
            >
              Cancel
            </Button>
            <Button
              variant={importMode === "replace" ? "destructive" : "default"}
              onClick={startImport}
            >
              {importMode === "replace" ? "Replace" : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Replace confirmation */}
      <AlertDialog open={replaceConfirmOpen} onOpenChange={setReplaceConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace selected data?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes your current data in the selected categories and replaces it
              with the contents of the backup. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={runImport}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-border/30 py-1 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
