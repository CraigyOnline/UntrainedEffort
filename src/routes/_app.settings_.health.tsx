import { createFileRoute } from "@tanstack/react-router";
import { HealthConnectSection } from "@/components/HealthConnectSection";
import { WeighInReminderSection } from "@/components/WeighInReminderSection";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/health")({
  head: () => ({
    meta: [{ title: "Health & body · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage
      title="Health & body"
      subtitle="Weigh-ins from Health Connect and your reminder"
    >
      <HealthConnectSection />
      <WeighInReminderSection />
    </SettingsSubPage>
  );
}
