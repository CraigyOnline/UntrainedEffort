import { createFileRoute } from "@tanstack/react-router";
import { WorkoutSettings } from "@/features/settings/WorkoutSettings";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/workout")({
  head: () => ({
    meta: [{ title: "Workout · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage title="Workout" subtitle="Screen, haptics, sounds and rest times">
      <WorkoutSettings />
    </SettingsSubPage>
  );
}
