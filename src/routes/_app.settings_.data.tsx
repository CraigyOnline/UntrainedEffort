import { createFileRoute } from "@tanstack/react-router";
import { DataSettings } from "@/features/settings/DataSettings";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/data")({
  head: () => ({
    meta: [{ title: "Data & backup · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage title="Data & backup" subtitle="Database size, backup and restore">
      <DataSettings />
    </SettingsSubPage>
  );
}
