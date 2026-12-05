import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { getKeepAwakeDefault, setKeepAwakeDefault } from "@/lib/keepAwake";
import { getHapticsEnabled, setHapticsEnabled } from "@/lib/haptics";
import { getRestSoundEnabled, setRestSoundEnabled } from "@/lib/restSound";
import {
  getRoutineUpdatePromptEnabled,
  setRoutineUpdatePromptEnabled,
} from "@/lib/routineUpdatePrompt";

export function WorkoutSettings() {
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

  // ── "Update Routine?" prompt ──────────────────────────────────────────
  const [routineUpdatePromptEnabled, setRoutineUpdatePromptEnabledState] = useState(true);
  useEffect(() => {
    setRoutineUpdatePromptEnabledState(getRoutineUpdatePromptEnabled());
  }, []);

  function handleRoutineUpdatePromptChange(checked: boolean) {
    setRoutineUpdatePromptEnabledState(checked);
    setRoutineUpdatePromptEnabled(checked);
  }

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-5">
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
            Plays a sound when a rest ends while the app is open. Follows your phone's silent mode.
          </p>
        </div>
        <Switch checked={restSoundEnabled} onCheckedChange={handleRestSoundChange} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/50 pt-4">
        <div className="min-w-0">
          <p className="text-sm">Prompt to update routine</p>
          <p className="text-xs text-muted-foreground">
            After finishing a workout that changed a routine's exercises, ask whether to save those
            changes back to it.
          </p>
        </div>
        <Switch
          checked={routineUpdatePromptEnabled}
          onCheckedChange={handleRoutineUpdatePromptChange}
        />
      </div>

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
  );
}
