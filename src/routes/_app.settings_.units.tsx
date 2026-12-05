import { createFileRoute } from "@tanstack/react-router";
import { UnitsSettings } from "@/features/settings/UnitsSettings";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/units")({
  head: () => ({
    meta: [{ title: "Units & display · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage
      title="Units & display"
      subtitle="How weights, distances and the muscle map are shown"
    >
      <UnitsSettings />
    </SettingsSubPage>
  );
}
