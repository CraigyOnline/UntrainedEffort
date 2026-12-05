import { createFileRoute } from "@tanstack/react-router";
import { TrainingSettings } from "@/features/settings/TrainingSettings";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/training")({
  head: () => ({
    meta: [{ title: "Progression & equipment · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage
      title="Progression & equipment"
      subtitle="Suggestions, weekly review, plates and dumbbells"
    >
      <TrainingSettings />
    </SettingsSubPage>
  );
}
